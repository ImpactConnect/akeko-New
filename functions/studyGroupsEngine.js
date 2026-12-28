/**
 * Akeko+ Study Groups & Peer Learning Engine (Node.js 22 2nd Gen Callables)
 *
 * Powers Study-Group-First Community Hub:
 *  - createStudyGroup            – Role-gated creation (Admin, Mentor, Sponsor, Institution, Parent) + beneficiary/class/family invites
 *  - joinStudyGroupByCode        – Join via Group Invite Code/Link OR Sponsor Code (auto-verifies redeemed sponsor codes)
 *  - manageStudyGroup            – Roster/beneficiary picker, add/remove members, rotate/revoke invite link, save Group Syllabus, create Timed Group CBT Test
 *  - verifyGroupDoubtWithAI      – AI Tutor fact-check & worked solution posted directly onto a group Doubt Q&A thread
 *  - getStudyGroupInvitePreview  – Safe invite preview for /community/join/[code]
 */

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const crypto = require('crypto');

const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');
const {
  loadExamProviderConfig,
  loadTutorProviderConfig,
  callLLMGeneric,
} = require('./utils/aiHandler');
const {
  matchAnswerToOptionLetter,
  assembleVerifiedMcq,
  verifyMcqBatchBlindly,
} = require('./utils/mcqIntegrity');

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

const PRIVILEGED_ROLES = new Set([
  'admin',
  'super_admin',
  'superadmin',
  'owner',
  'mentor',
  'tutor',
  'sponsor',
  'institution_admin',
  'teacher',
  'parent',
]);

function genInviteCode(prefix = 'SG') {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return `${prefix}${out}`;
}

function normalizeOwnerRole(rawRole) {
  const r = String(rawRole || '').toLowerCase();
  if (['admin', 'super_admin', 'superadmin', 'owner'].includes(r)) return 'admin';
  if (r === 'sponsor') return 'sponsor';
  if (['institution_admin', 'teacher'].includes(r)) return 'institution';
  if (r === 'parent') return 'parent';
  if (['mentor', 'tutor'].includes(r)) return 'mentor';
  return 'student';
}

async function resolveCallerRole(uid) {
  const [userSnap, adminSnap] = await Promise.all([
    db.collection('users').doc(uid).get(),
    db.collection('admins').doc(uid).get().catch(() => null),
  ]);
  const user = userSnap.exists ? userSnap.data() || {} : {};
  const isAdmin =
    Boolean(adminSnap && adminSnap.exists) ||
    ['admin', 'super_admin', 'superadmin', 'owner'].includes(String(user.role || '').toLowerCase());
  const role = isAdmin ? 'admin' : String(user.role || 'student').toLowerCase();
  const canCreate = isAdmin || PRIVILEGED_ROLES.has(role) || Boolean(user.isSponsor);
  return { user, role, isAdmin, canCreate, ownerRole: isAdmin ? 'admin' : normalizeOwnerRole(role) };
}

async function isGroupManager(hubId, uid, callerInfo) {
  if (callerInfo.isAdmin) return true;
  const hubSnap = await db.collection('communityHubs').doc(hubId).get();
  if (!hubSnap.exists) return false;
  const hub = hubSnap.data() || {};
  if (hub.creatorId === uid) return true;
  const memSnap = await db
    .collection('communityHubs')
    .doc(hubId)
    .collection('members')
    .doc(uid)
    .get();
  if (memSnap.exists && ['admin', 'owner', 'mentor', 'leader'].includes(String(memSnap.data()?.role || ''))) {
    return true;
  }
  return false;
}

async function notifyUsers(uids, payload) {
  const unique = Array.from(new Set(uids.filter(Boolean))).slice(0, 150);
  if (unique.length === 0) return;
  const batch = db.batch();
  unique.forEach((targetUid) => {
    const ref = db.collection('notifications').doc();
    batch.set(ref, {
      userId: targetUid,
      title: payload.title,
      body: payload.body,
      type: payload.type || 'study_group',
      route: payload.route || '/community',
      read: false,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  });
  await batch.commit().catch(() => {});
}

async function resolveSponsorBeneficiaries(sponsorCodes = []) {
  const cleanCodes = Array.from(
    new Set(sponsorCodes.map((c) => String(c || '').trim().toUpperCase()).filter(Boolean))
  );
  if (cleanCodes.length === 0) return [];

  const foundUids = new Set();

  // Fast O(1) path: read sponsor_codes/{code}/redemptions subcollection first
  await Promise.all(
    cleanCodes.map(async (code) => {
      const redSnap = await db
        .collection('sponsor_codes')
        .doc(code)
        .collection('redemptions')
        .limit(500)
        .get()
        .catch(() => null);
      if (redSnap && !redSnap.empty) {
        redSnap.docs.forEach((d) => foundUids.add(d.id));
      }
    })
  );

  if (foundUids.size > 0) {
    return Array.from(foundUids);
  }

  // Legacy fallback for pre-index redemptions
  const usersSnap = await db.collection('users').limit(300).get().catch(() => null);
  if (usersSnap) {
    await Promise.all(
      usersSnap.docs.map(async (uDoc) => {
        for (const code of cleanCodes) {
          const rSnap = await uDoc.ref.collection('redeemed_codes').doc(code).get().catch(() => null);
          if (rSnap && rSnap.exists) {
            foundUids.add(uDoc.id);
            break;
          }
        }
      })
    );
  }
  return Array.from(foundUids);
}

async function resolveLLMProvider(maxTokens = 2400, temperature = 0.45) {
  try {
    const examCfg = await loadExamProviderConfig();
    if (examCfg && examCfg.apiKey) {
      return {
        providerId: (examCfg.provider || 'openai').toLowerCase(),
        apiKey: examCfg.apiKey,
        apiBase: examCfg.apiBase,
        model: examCfg.model || 'gpt-4o-mini',
        temperature,
        maxTokens,
        extraHeaders: examCfg.extraHeaders,
      };
    }
  } catch (_) {}
  const tutorCfg = await loadTutorProviderConfig();
  return {
    providerId: (tutorCfg.providerId || tutorCfg.provider || 'openai').toLowerCase(),
    apiKey: tutorCfg.apiKey,
    apiBase: tutorCfg.apiBase,
    model: tutorCfg.model || 'gpt-4o-mini',
    temperature,
    maxTokens,
    extraHeaders: tutorCfg.extraHeaders,
  };
}

function cleanAndParseJson(rawText) {
  let cleaned = String(rawText || '').trim();
  if (cleaned.startsWith('```')) {
    const nl = cleaned.indexOf('\n');
    cleaned = nl !== -1 ? cleaned.slice(nl + 1) : cleaned.replace(/^```[a-zA-Z]*/, '');
  }
  if (cleaned.endsWith('```')) {
    cleaned = cleaned.slice(0, cleaned.lastIndexOf('```')).trim();
  }
  const firstBracket = cleaned.indexOf('[');
  const firstBrace = cleaned.indexOf('{');
  const start =
    firstBracket !== -1 && (firstBrace === -1 || firstBracket < firstBrace)
      ? firstBracket
      : firstBrace;
  const end = start === firstBracket ? cleaned.lastIndexOf(']') : cleaned.lastIndexOf('}');
  if (start !== -1 && end > start) {
    cleaned = cleaned.slice(start, end + 1);
  }
  return JSON.parse(cleaned);
}

// =========================================================================
// 1. createStudyGroup
// =========================================================================
exports.createStudyGroup = onCall(
  { region: 'us-central1', timeoutSeconds: 60 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Please sign in to create a Study Group.');
    }
    const uid = request.auth.uid;
    const caller = await resolveCallerRole(uid);
    if (!caller.canCreate) {
      throw new HttpsError(
        'permission-denied',
        'Only Admins, Mentors, Sponsors, Institutions, and Parents can create Study Groups.'
      );
    }

    const data = request.data || {};
    const name = String(data.name || '').trim();
    const description = String(data.description || '').trim();
    if (!name || name.length < 3) {
      throw new HttpsError('invalid-argument', 'Study Group name must be at least 3 characters.');
    }

    const ownerRole =
      caller.isAdmin && data.asRole && ['admin', 'sponsor', 'mentor', 'institution', 'parent'].includes(data.asRole)
        ? data.asRole
        : caller.ownerRole;

    const validAccessModes = new Set([
      'open',
      'sponsor_code',
      'sponsor_beneficiaries',
      'invite_only',
      'institution_class',
      'family_private',
    ]);
    let accessMode = validAccessModes.has(data.accessMode)
      ? data.accessMode
      : ownerRole === 'admin'
        ? 'open'
        : ownerRole === 'sponsor'
          ? 'sponsor_code'
          : ownerRole === 'parent'
            ? 'family_private'
            : ownerRole === 'institution'
              ? 'institution_class'
              : 'open';

    const isPrivate = accessMode !== 'open';
    const targetStage = ['jss', 'ss', 'undergraduate', 'graduate', 'all'].includes(data.targetStage)
      ? data.targetStage
      : 'all';
    const groupType = ['study_group', 'reading_group', 'cohort'].includes(data.groupType)
      ? data.groupType
      : 'study_group';
    const subject = String(data.subject || '').trim() || 'General Studies';
    const topics = Array.isArray(data.topics)
      ? data.topics.map((t) => String(t).trim()).filter(Boolean).slice(0, 10)
      : [subject];
    const linkedSponsorCodes = Array.isArray(data.linkedSponsorCodes)
      ? data.linkedSponsorCodes.map((c) => String(c).trim().toUpperCase()).filter(Boolean)
      : [];

    const inviteCode = genInviteCode(ownerRole === 'sponsor' ? 'SP' : 'SG');
    const creatorName = String(
      caller.user.fullName || caller.user.displayName || request.auth.token.name || 'Group Leader'
    ).trim();

    // Determine initial members to auto-enroll
    const autoAddUids = new Set([uid]);
    if (Array.isArray(data.invitedUids)) {
      data.invitedUids.forEach((id) => {
        if (id && typeof id === 'string') autoAddUids.add(id);
      });
    }

    if (
      (ownerRole === 'sponsor' || caller.isAdmin) &&
      Boolean(data.autoEnrollAllBeneficiaries) &&
      linkedSponsorCodes.length > 0
    ) {
      const beneficiaryUids = await resolveSponsorBeneficiaries(linkedSponsorCodes);
      beneficiaryUids.forEach((bUid) => autoAddUids.add(bUid));
    }

    if (ownerRole === 'parent' && Boolean(data.autoEnrollChildren)) {
      const linksSnap = await db
        .collection('parent_child_links')
        .where('parentUid', '==', uid)
        .where('status', '==', 'active')
        .get()
        .catch(() => null);
      if (linksSnap) {
        linksSnap.docs.forEach((d) => {
          const cid = d.data()?.childUid;
          if (cid) autoAddUids.add(String(cid));
        });
      }
    }

    if (ownerRole === 'institution' && data.institutionId && Boolean(data.autoEnrollClass)) {
      const instMembersSnap = await db
        .collection('institutions')
        .doc(String(data.institutionId))
        .collection('members')
        .where('status', '==', 'active')
        .get()
        .catch(() => null);
      if (instMembersSnap) {
        instMembersSnap.docs.forEach((d) => {
          const md = d.data() || {};
          if (md.role === 'student' && (!data.classId || md.classId === data.classId)) {
            autoAddUids.add(d.id);
          }
        });
      }
    }

    const hubRef = db.collection('communityHubs').doc();
    const memberUidList = Array.from(autoAddUids);

    const hubDoc = {
      id: hubRef.id,
      name,
      description:
        description ||
        `Collaborative ${groupType.replace('_', ' ')} for ${subject} hosted by ${creatorName}.`,
      category: subject,
      subject,
      topics,
      iconUrl: '',
      coverImageUrl: '',
      groupType,
      ownerRole,
      creatorId: uid,
      creatorName,
      organizationName: String(data.organizationName || '').trim() || null,
      institutionId: data.institutionId ? String(data.institutionId) : caller.user.institutionId || null,
      classId: data.classId ? String(data.classId) : null,
      accessMode,
      isPrivate,
      targetStage,
      linkedSponsorCodes,
      inviteCode,
      inviteRevoked: false,
      memberCount: memberUidList.length,
      syllabus: null,
      activeChallengeCode: null,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    const batch = db.batch();
    batch.set(hubRef, hubDoc);

    memberUidList.slice(0, 200).forEach((memberUid) => {
      const isLeader = memberUid === uid;
      batch.set(hubRef.collection('members').doc(memberUid), {
        uid: memberUid,
        role: isLeader ? 'admin' : 'member',
        joinedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      batch.set(db.collection('users').doc(memberUid).collection('joinedHubs').doc(hubRef.id), {
        hubId: hubRef.id,
        hubName: name,
        role: isLeader ? 'admin' : 'member',
        joinedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    });

    // Welcome post inside enclosed hub posts subcollection
    const welcomeRef = hubRef.collection('posts').doc();
    batch.set(welcomeRef, {
      authorId: uid,
      authorName: creatorName,
      authorRole: ownerRole,
      postKind: 'discussion',
      text: `Welcome to **${name}**! Share study topics, AI Tutor recaps, milestones, voice explanations, notes, or doubts here so we grow together.`,
      likeCount: 0,
      likedBy: [],
      commentCount: 0,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    await batch.commit();

    // Notify invited/auto-enrolled members (excluding creator)
    const invitedOthers = memberUidList.filter((m) => m !== uid);
    if (invitedOthers.length > 0) {
      await notifyUsers(invitedOthers, {
        title: `Added to Study Group: ${name}`,
        body: `${creatorName} added you to "${name}" (${subject}). Open the Study Room to join discussions, syllabuses, and timed CBT tests!`,
        type: 'study_group_invite',
        route: `/community?groupId=${hubRef.id}`,
      });
    }

    return {
      ok: true,
      hubId: hubRef.id,
      inviteCode,
      invitePath: `/community/join/${inviteCode}`,
      enrolledCount: memberUidList.length,
    };
  }
);

// =========================================================================
// 2. joinStudyGroupByCode (Group Invite Code OR Sponsor Code)
// =========================================================================
exports.joinStudyGroupByCode = onCall(
  { region: 'us-central1', timeoutSeconds: 45 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Please sign in to join a Study Group.');
    }
    const uid = request.auth.uid;
    const rawCode = String(request.data?.code || '').trim().toUpperCase();
    const targetHubId = request.data?.hubId ? String(request.data.hubId).trim() : null;

    if (!rawCode && !targetHubId) {
      throw new HttpsError('invalid-argument', 'Please enter a valid group invite code or sponsor code.');
    }

    let hubSnap = null;
    let matchedVia = 'invite_code';

    if (targetHubId) {
      const snap = await db.collection('communityHubs').doc(targetHubId).get();
      if (snap.exists) hubSnap = snap;
    }

    if (!hubSnap && rawCode) {
      // 1. Try direct inviteCode
      const byInvite = await db
        .collection('communityHubs')
        .where('inviteCode', '==', rawCode)
        .limit(1)
        .get();
      if (!byInvite.empty) {
        hubSnap = byInvite.docs[0];
        matchedVia = 'invite_code';
      } else {
        // 2. Try linkedSponsorCodes
        const bySponsor = await db
          .collection('communityHubs')
          .where('linkedSponsorCodes', 'array-contains', rawCode)
          .limit(1)
          .get();
        if (!bySponsor.empty) {
          hubSnap = bySponsor.docs[0];
          matchedVia = 'sponsor_code';
        }
      }
    }

    if (!hubSnap || !hubSnap.exists) {
      throw new HttpsError(
        'not-found',
        'No Study Group matches that invite or sponsor code. Double-check the code and try again.'
      );
    }

    const hub = hubSnap.data() || {};
    const hubId = hubSnap.id;

    // Check if already a member
    const existingMember = await hubSnap.ref.collection('members').doc(uid).get();
    if (existingMember.exists) {
      return { ok: true, hubId, hubName: hub.name || 'Study Group', alreadyMember: true };
    }

    // Validate access if joining a private group directly by targetHubId without invite code
    if (hub.isPrivate) {
      let authorized = false;
      if (matchedVia === 'invite_code' && rawCode && rawCode === hub.inviteCode && !hub.inviteRevoked) {
        authorized = true;
      } else if (
        rawCode &&
        Array.isArray(hub.linkedSponsorCodes) &&
        hub.linkedSponsorCodes.includes(rawCode)
      ) {
        authorized = true;
      } else if (Array.isArray(hub.linkedSponsorCodes) && hub.linkedSponsorCodes.length > 0) {
        // Auto-verify if the user ALREADY redeemed one of the group's sponsor codes!
        for (const sc of hub.linkedSponsorCodes) {
          const rSnap = await db
            .collection('users')
            .doc(uid)
            .collection('redeemed_codes')
            .doc(sc)
            .get()
            .catch(() => null);
          if (rSnap && rSnap.exists) {
            authorized = true;
            break;
          }
        }
      }

      if (!authorized) {
        throw new HttpsError(
          'permission-denied',
          hub.inviteRevoked
            ? 'This invite link has been revoked by the group leader.'
            : 'This Study Group is private. Enter a valid Sponsor Code or Group Invite Link to join.'
        );
      }
    }

    const userSnap = await db.collection('users').doc(uid).get().catch(() => null);
    const uData = userSnap && userSnap.exists ? userSnap.data() || {} : {};
    const displayName = String(uData.fullName || uData.displayName || 'Akeko Scholar');

    const batch = db.batch();
    batch.set(hubSnap.ref.collection('members').doc(uid), {
      uid,
      name: displayName,
      role: 'member',
      joinedVia: matchedVia,
      joinedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    batch.set(db.collection('users').doc(uid).collection('joinedHubs').doc(hubId), {
      hubId,
      hubName: hub.name || 'Study Group',
      role: 'member',
      joinedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    batch.update(hubSnap.ref, {
      memberCount: admin.firestore.FieldValue.increment(1),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    await batch.commit();

    return { ok: true, hubId, hubName: hub.name || 'Study Group', alreadyMember: false };
  }
);

// =========================================================================
// 3. manageStudyGroup (Beneficiaries, Invites, Group Syllabus, Group CBT Test)
// =========================================================================
exports.manageStudyGroup = onCall(
  { region: 'us-central1', timeoutSeconds: 120, memory: '512MiB', secrets: [OPENAI_API_KEY, GEMINI_API_KEY] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Sign in required.');
    }
    const uid = request.auth.uid;
    const caller = await resolveCallerRole(uid);
    const data = request.data || {};
    const action = String(data.action || '').trim();
    const hubId = data.hubId ? String(data.hubId).trim() : null;

    // Action: list_eligible_invitees (can run BEFORE group creation for sponsor/institution/parent/admin!)
    if (action === 'list_eligible_invitees') {
      if (!caller.canCreate) {
        throw new HttpsError('permission-denied', 'Not authorized to list invitees.');
      }
      const sponsorCodes = Array.isArray(data.sponsorCodes)
        ? data.sponsorCodes.map((c) => String(c).trim().toUpperCase()).filter(Boolean)
        : [];
      const results = [];
      const seen = new Set();

      const addUserItem = (docSnap, tag) => {
        if (!docSnap || !docSnap.exists || seen.has(docSnap.id) || docSnap.id === uid) return;
        seen.add(docSnap.id);
        const u = docSnap.data() || {};
        results.push({
          uid: docSnap.id,
          name: String(u.fullName || u.displayName || 'Scholar'),
          email: String(u.email || ''),
          level: String(u.currentClass || u.currentLevel || u.educationLevel || ''),
          tag,
        });
      };

      if (sponsorCodes.length > 0) {
        const bUids = await resolveSponsorBeneficiaries(sponsorCodes);
        await Promise.all(
          bUids.slice(0, 100).map(async (bUid) => {
            const snap = await db.collection('users').doc(bUid).get().catch(() => null);
            addUserItem(snap, 'Sponsor Beneficiary');
          })
        );
      } else if (caller.ownerRole === 'parent') {
        const linksSnap = await db
          .collection('parent_child_links')
          .where('parentUid', '==', uid)
          .where('status', '==', 'active')
          .get()
          .catch(() => null);
        if (linksSnap) {
          await Promise.all(
            linksSnap.docs.map(async (lDoc) => {
              const cid = lDoc.data()?.childUid;
              if (!cid) return;
              const snap = await db.collection('users').doc(String(cid)).get().catch(() => null);
              addUserItem(snap, 'Linked Child');
            })
          );
        }
      } else if (caller.ownerRole === 'institution' && (data.institutionId || caller.user.institutionId)) {
        const instId = String(data.institutionId || caller.user.institutionId);
        const mems = await db
          .collection('institutions')
          .doc(instId)
          .collection('members')
          .where('status', '==', 'active')
          .limit(100)
          .get()
          .catch(() => null);
        if (mems) {
          await Promise.all(
            mems.docs.map(async (mDoc) => {
              if (mDoc.data()?.role !== 'student') return;
              const snap = await db.collection('users').doc(mDoc.id).get().catch(() => null);
              addUserItem(snap, mDoc.data()?.className || 'School Student');
            })
          );
        }
      } else if (caller.isAdmin) {
        // Also return available sponsor_codes for Admin/Sponsor selection!
        const usersSnap = await db.collection('users').where('role', '==', 'student').limit(60).get().catch(() => null);
        if (usersSnap) {
          usersSnap.docs.forEach((d) => addUserItem(d, 'Student'));
        }
      }

      // Also list active sponsor_codes if caller is Admin or Sponsor
      let availableSponsorCodes = [];
      if (caller.isAdmin || caller.ownerRole === 'sponsor') {
        const scSnap = await db.collection('sponsor_codes').limit(40).get().catch(() => null);
        if (scSnap) {
          availableSponsorCodes = scSnap.docs.map((d) => {
            const sc = d.data() || {};
            return {
              code: d.id,
              sponsorName: String(sc.sponsor_name || sc.sponsorName || sc.description || d.id),
              usedCount: Number(sc.used_count || 0),
              maxUses: Number(sc.max_uses || 0),
              active: sc.active !== false,
            };
          });
        }
      }

      return { ok: true, invitees: results, sponsorCodes: availableSponsorCodes };
    }

    if (!hubId) {
      throw new HttpsError('invalid-argument', 'hubId is required.');
    }
    const allowed = await isGroupManager(hubId, uid, caller);
    if (!allowed) {
      throw new HttpsError('permission-denied', 'Only the Study Group leader or Admin can manage this group.');
    }

    const hubRef = db.collection('communityHubs').doc(hubId);
    const hubSnap = await hubRef.get();
    if (!hubSnap.exists) {
      throw new HttpsError('not-found', 'Study Group not found.');
    }
    const hub = hubSnap.data() || {};

    if (action === 'add_members') {
      const targetUids = Array.isArray(data.targetUids)
        ? data.targetUids.map(String).filter(Boolean)
        : [];
      if (targetUids.length === 0) {
        throw new HttpsError('invalid-argument', 'Select at least one member to add.');
      }

      let addedCount = 0;
      const batch = db.batch();
      for (const tUid of targetUids.slice(0, 100)) {
        const memRef = hubRef.collection('members').doc(tUid);
        const exists = await memRef.get();
        if (exists.exists) continue;
        addedCount++;
        batch.set(memRef, {
          uid: tUid,
          role: 'member',
          addedBy: uid,
          joinedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        batch.set(db.collection('users').doc(tUid).collection('joinedHubs').doc(hubId), {
          hubId,
          hubName: hub.name || 'Study Group',
          role: 'member',
          joinedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
      if (addedCount > 0) {
        batch.update(hubRef, {
          memberCount: admin.firestore.FieldValue.increment(addedCount),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        await batch.commit();
        await notifyUsers(targetUids, {
          title: `You've been added to ${hub.name}`,
          body: `Open the Study Group room to access shared topics, syllabuses, files, and timed CBT tests.`,
          type: 'study_group_invite',
          route: `/community?groupId=${hubId}`,
        });
      }
      return { ok: true, addedCount };
    }

    if (action === 'remove_member') {
      const targetUid = String(data.targetUid || '');
      if (!targetUid || targetUid === hub.creatorId) {
        throw new HttpsError('invalid-argument', 'Cannot remove the group creator.');
      }
      const batch = db.batch();
      batch.delete(hubRef.collection('members').doc(targetUid));
      batch.delete(db.collection('users').doc(targetUid).collection('joinedHubs').doc(hubId));
      batch.update(hubRef, { memberCount: admin.firestore.FieldValue.increment(-1) });
      await batch.commit();
      return { ok: true };
    }

    if (action === 'rotate_invite_code') {
      const nextCode = genInviteCode(hub.ownerRole === 'sponsor' ? 'SP' : 'SG');
      await hubRef.update({
        inviteCode: nextCode,
        inviteRevoked: false,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      return { ok: true, inviteCode: nextCode };
    }

    if (action === 'toggle_invite_revoke') {
      const revoked = Boolean(data.revoked);
      await hubRef.update({
        inviteRevoked: revoked,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      return { ok: true, inviteRevoked: revoked };
    }

    if (action === 'save_group_syllabus') {
      const syl = data.syllabus || {};
      const title = String(syl.title || '').trim();
      const subject = String(syl.subject || hub.subject || 'General Studies').trim();
      const topicsRaw = Array.isArray(syl.topics) ? syl.topics : [];
      if (!title || topicsRaw.length === 0) {
        throw new HttpsError('invalid-argument', 'Syllabus title and at least one topic are required.');
      }

      const normalizedTopics = topicsRaw.slice(0, 30).map((t, idx) => ({
        id: String(t.id || `topic_${idx + 1}`),
        week: Number(t.week || idx + 1),
        title: String(t.title || `Topic ${idx + 1}`).trim(),
        objectives: Array.isArray(t.objectives)
          ? t.objectives.map(String).filter(Boolean).slice(0, 6)
          : [],
      }));

      const syllabusPayload = {
        title,
        subject,
        level: String(syl.level || hub.targetStage || 'All Levels'),
        topics: normalizedTopics,
        updatedBy: uid,
        updatedAtIso: new Date().toISOString(),
      };

      await hubRef.update({
        syllabus: syllabusPayload,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      // Announce inside group stream
      const leaderName = String(caller.user.fullName || caller.user.displayName || 'Group Leader');
      await hubRef.collection('posts').add({
        authorId: uid,
        authorName: leaderName,
        authorRole: hub.ownerRole || caller.ownerRole,
        postKind: 'syllabus_update',
        text: `Published Group Syllabus: **${title}** (${normalizedTopics.length} topics in ${subject}). Open the **Syllabus** tab to track progress or adopt it into your AI Tutor & Study Planner!`,
        attachment: { syllabusTitle: title, subject, topicCount: normalizedTopics.length },
        likeCount: 0,
        likedBy: [],
        commentCount: 0,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      // Notify members
      const memSnap = await hubRef.collection('members').limit(150).get();
      const others = memSnap.docs.map((d) => d.id).filter((id) => id !== uid);
      await notifyUsers(others, {
        title: `New Study Syllabus in ${hub.name}`,
        body: `"${title}" (${normalizedTopics.length} topics) is now ready to study.`,
        type: 'study_group_syllabus',
        route: `/community?groupId=${hubId}`,
      });

      return { ok: true, syllabus: syllabusPayload };
    }

    if (action === 'create_group_cbt_test') {
      const testTitle = String(data.title || '').trim();
      const subject = String(data.subject || hub.subject || 'General').trim();
      const questionCount = Math.max(5, Math.min(40, Number(data.questionCount || 10)));
      const durationMinutes = Math.max(5, Math.min(120, Number(data.durationMinutes || 15)));
      const closingDateIso = String(data.closingDateIso || '').trim();
      const resultPostingMode =
        data.resultPostingMode === 'top10_private' ? 'top10_private' : 'full_public';
      const sourceKind = data.sourceKind === 'past_questions' ? 'past_questions' : 'ai_syllabus';
      const examType = String(data.examType || 'JAMB').trim();
      const focusTopics = Array.isArray(data.topics)
        ? data.topics.map(String).filter(Boolean)
        : Array.isArray(hub.syllabus?.topics)
          ? hub.syllabus.topics.slice(0, 6).map((t) => t.title)
          : [];

      if (!testTitle) {
        throw new HttpsError('invalid-argument', 'Test title is required.');
      }

      const closingDate = closingDateIso ? new Date(closingDateIso) : new Date(Date.now() + 7 * 86400000);
      if (Number.isNaN(closingDate.getTime()) || closingDate.getTime() <= Date.now()) {
        throw new HttpsError('invalid-argument', 'Closing date must be in the future.');
      }

      let questions = [];
      if (sourceKind === 'past_questions') {
        const pqSnap = await db
          .collection('past_questions')
          .doc(examType)
          .collection(subject)
          .limit(Math.max(30, questionCount * 2))
          .get()
          .catch(() => null);
        if (pqSnap && !pqSnap.empty) {
          const allDocs = pqSnap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .filter((q) => Array.isArray(q.options) && q.options.length >= 2);
          for (let i = allDocs.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [allDocs[i], allDocs[j]] = [allDocs[j], allDocs[i]];
          }
          questions = allDocs
            .slice(0, questionCount)
            .map((q, idx) => {
              const opts = q.options.map(String);
              const resolvedKey =
                matchAnswerToOptionLetter(
                  q.correctAnswer ?? q.correct_answer ?? q.answer ?? q.ai_resolved_answer,
                  opts
                ) || '';
              return {
                id: q.id || `gq_${idx + 1}`,
                question: String(q.question || q.text || ''),
                options: opts,
                correctAnswer: resolvedKey,
                explanation: String(q.explanation || q.ai_explanation || ''),
                topic: String(q.topic || subject),
                subject,
                type: 'mcq',
              };
            });
        }
      }

      if (questions.length < 5) {
        // Generate crisp, curriculum-aligned MCQ questions via AI from Group Subject & Syllabus Topics
        const provider = await resolveLLMProvider(3600, 0.35);
        const raw = await callLLMGeneric(provider, [
          {
            role: 'system',
            content:
              'You are Akeko+ Chief Examiner creating high-quality multiple-choice CBT questions. Solve every question before building options. Return STRICTLY valid JSON array of objects, no markdown fences.',
          },
          {
            role: 'user',
            content: `Create ${questionCount} rigorous MCQ questions for a timed Study Group CBT test.
Subject: ${subject}
Stage/Level: ${hub.targetStage || 'Secondary / Tertiary'}
Topics to cover: ${focusTopics.length > 0 ? focusTopics.join(', ') : subject}

SOLVE-FIRST RULES:
- First solve each question in "solutionSteps" to prove the exact answer.
- Set "correctOptionText" to the exact right answer (no "A."/"B." prefix).
- Set "distractors" to 3 distinct wrong options (no "A."/"B." prefix).
- Default to Nigerian Naira (₦) for financial problems; never wrap plain dollar amounts in $...$.

Return strictly valid JSON array:
[
  {
    "question": "Clear question text",
    "solutionSteps": "Worked steps proving the exact answer",
    "correctOptionText": "Exact right answer",
    "distractors": ["Wrong 1", "Wrong 2", "Wrong 3"],
    "topic": "Specific Topic",
    "explanation": "Concise 1-2 sentence explanation of why the correct option is right."
  }
]`,
          },
        ]);
        const parsed = cleanAndParseJson(raw);
        const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed.questions) ? parsed.questions : [];
        const assembledGroupQs = arr
          .slice(0, questionCount)
          .map((q, idx) => {
            const mcq = assembleVerifiedMcq(q, { maxOptions: 4, shuffle: true });
            if (!mcq) return null;
            return {
              id: `gq_${Date.now()}_${idx + 1}`,
              question: mcq.question,
              options: mcq.options,
              correctAnswer: mcq.correctAnswer,
              explanation: mcq.explanation,
              topic: String(q.topic || focusTopics[0] || subject),
              subject,
              type: 'mcq',
            };
          })
          .filter(Boolean);

        const { questions: verifiedGroupQs } = await verifyMcqBatchBlindly({
          questions: assembledGroupQs,
          providerCfg: provider,
          subject,
          examLabel: 'Study Group CBT',
          callLLMGeneric,
        });
        questions = verifiedGroupQs;
      }

      if (questions.length === 0) {
        throw new HttpsError('internal', 'Could not prepare questions for this timed CBT test.');
      }

      const memSnap = await hubRef.collection('members').limit(200).get();
      const memberUids = memSnap.docs.map((d) => d.id);
      const leaderName = String(caller.user.fullName || caller.user.displayName || 'Group Leader');
      const challengeCode = genInviteCode('GC');

      const challengePayload = {
        code: challengeCode,
        groupId: hubId,
        groupName: hub.name || 'Study Group',
        resultPostingMode,
        title: testTitle,
        subject,
        examType: sourceKind === 'past_questions' ? examType : 'GROUP CBT',
        durationMinutes,
        questionCount: questions.length,
        questions,
        creatorUid: uid,
        creatorName: leaderName,
        sourceType: hub.ownerRole === 'admin' ? 'admin' : 'institution',
        sourceId: hubId,
        sourceLabel: hub.name || leaderName,
        status: 'active',
        targetScope: 'selected',
        targetLabel: `Study Group: ${hub.name || 'Cohort'}`,
        targetUids: memberUids,
        invitedCount: memberUids.length,
        allowPublicCodeJoin: false,
        availableFrom: admin.firestore.FieldValue.serverTimestamp(),
        availableUntil: admin.firestore.Timestamp.fromDate(closingDate),
        rules: {
          pacingMode: 'timed_cbt',
          allowAiTools: false,
          maxAttempts: Math.max(1, Math.min(3, Number(data.maxAttempts || 1))),
          shuffleQuestions: true,
          shuffleOptions: true,
          enforceFocusMode: Boolean(data.enforceFocusMode),
          lockNavigation: false,
          showExplanationsAfter: true,
          showLeaderboard: true,
        },
        entries: {},
        activeParticipants: {},
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      };

      await db.collection('exam_challenges').doc(challengeCode).set(challengePayload);
      await hubRef.update({
        activeChallengeCode: challengeCode,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      // Announce in group stream
      await hubRef.collection('posts').add({
        authorId: uid,
        authorName: leaderName,
        authorRole: hub.ownerRole || caller.ownerRole,
        postKind: 'cbt_announcement',
        text: `Launched Timed Group CBT Test: **${testTitle}** (${questions.length} Qs · ${durationMinutes} mins). Closes **${closingDate.toLocaleString()}**. Take it before the deadline — results post automatically!`,
        attachment: {
          challengeCode,
          title: testTitle,
          subject,
          questionCount: questions.length,
          durationMinutes,
          closingDateIso: closingDate.toISOString(),
          resultPostingMode,
        },
        likeCount: 0,
        likedBy: [],
        commentCount: 0,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      // Notify members
      const others = memberUids.filter((id) => id !== uid);
      await notifyUsers(others, {
        title: `Timed CBT Test Open in ${hub.name}`,
        body: `"${testTitle}" (${questions.length} Qs, ${durationMinutes} min) closes ${closingDate.toLocaleDateString()}.`,
        type: 'group_cbt_test',
        route: `/exam-prep?challenge=${challengeCode}`,
      });

      return { ok: true, challengeCode, questionCount: questions.length };
    }

    if (action === 'delete_group') {
      await hubRef.delete();
      return { ok: true, deleted: true };
    }

    throw new HttpsError('invalid-argument', `Unknown manageStudyGroup action: ${action}`);
  }
);

// =========================================================================
// 4. verifyGroupDoubtWithAI
// =========================================================================
exports.verifyGroupDoubtWithAI = onCall(
  { region: 'us-central1', timeoutSeconds: 60, secrets: [OPENAI_API_KEY, GEMINI_API_KEY] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Please sign in to verify a doubt with AI Tutor.');
    }
    const { hubId, postId } = request.data || {};
    if (!hubId || !postId) {
      throw new HttpsError('invalid-argument', 'hubId and postId are required.');
    }

    const postRef = db.collection('communityHubs').doc(hubId).collection('posts').doc(postId);
    const postSnap = await postRef.get();
    if (!postSnap.exists) {
      throw new HttpsError('not-found', 'Post not found.');
    }
    const post = postSnap.data() || {};
    const commentsSnap = await postRef
      .collection('comments')
      .orderBy('createdAt', 'asc')
      .limit(10)
      .get()
      .catch(() => null);
    const peerReplies = commentsSnap
      ? commentsSnap.docs
          .map((d) => `${d.data()?.authorName || 'Peer'}: ${d.data()?.text || ''}`)
          .join('\n')
      : 'No peer answers yet.';

    const provider = await resolveLLMProvider(900, 0.35);
    const aiReply = await callLLMGeneric(provider, [
      {
        role: 'system',
        content:
          'You are Akeko+ AI Tutor verifying a student doubt inside a peer Study Group. Check any peer answers for accuracy, gently correct any misconception, and give a crystal-clear step-by-step verified solution (concise, well-formatted Markdown).',
      },
      {
        role: 'user',
        content: `Student Question / Doubt:\n${post.text || ''}\n\nSubject/Topic: ${
          post.attachment?.subject || post.attachment?.topic || 'General Studies'
        }\n\nPeer Replies So Far:\n${peerReplies}`,
      },
    ]);

    const commentRef = postRef.collection('comments').doc();
    await commentRef.set({
      authorId: 'akeko_ai_tutor',
      authorName: 'Akeko+ AI Tutor (Verified)',
      authorRole: 'ai_tutor',
      isAiVerified: true,
      text: aiReply || 'Verified explanation ready.',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    await postRef.update({
      commentCount: admin.firestore.FieldValue.increment(1),
      aiVerifiedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return { ok: true, commentId: commentRef.id, text: aiReply };
  }
);

// =========================================================================
// 5. getStudyGroupInvitePreview (For /community/join/[code])
// =========================================================================
exports.getStudyGroupInvitePreview = onCall(
  { region: 'us-central1', timeoutSeconds: 30 },
  async (request) => {
    const rawCode = String(request.data?.code || '').trim().toUpperCase();
    if (!rawCode) {
      throw new HttpsError('invalid-argument', 'Invite code is required.');
    }

    let snap = null;
    const byInvite = await db
      .collection('communityHubs')
      .where('inviteCode', '==', rawCode)
      .limit(1)
      .get();
    if (!byInvite.empty) {
      snap = byInvite.docs[0];
    } else {
      const bySponsor = await db
        .collection('communityHubs')
        .where('linkedSponsorCodes', 'array-contains', rawCode)
        .limit(1)
        .get();
      if (!bySponsor.empty) snap = bySponsor.docs[0];
    }

    if (!snap) {
      throw new HttpsError('not-found', 'This Study Group invite link is invalid or expired.');
    }

    const hub = snap.data() || {};
    if (hub.inviteRevoked && hub.inviteCode === rawCode) {
      throw new HttpsError('permission-denied', 'This invite link has been revoked by the group leader.');
    }

    let alreadyMember = false;
    if (request.auth?.uid) {
      const mem = await snap.ref.collection('members').doc(request.auth.uid).get();
      alreadyMember = mem.exists;
    }

    return {
      ok: true,
      group: {
        id: snap.id,
        name: String(hub.name || 'Study Group'),
        description: String(hub.description || ''),
        subject: String(hub.subject || hub.category || 'General'),
        ownerRole: String(hub.ownerRole || 'mentor'),
        creatorName: String(hub.creatorName || 'Group Leader'),
        organizationName: hub.organizationName ? String(hub.organizationName) : null,
        targetStage: String(hub.targetStage || 'all'),
        memberCount: Number(hub.memberCount || 0),
        isPrivate: Boolean(hub.isPrivate),
        accessMode: String(hub.accessMode || 'open'),
        alreadyMember,
      },
    };
  }
);
