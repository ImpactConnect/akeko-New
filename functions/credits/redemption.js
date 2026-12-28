/**
 * Sponsor / Scholarship / Voucher Code Redemption (Gen 2)
 * Supports:
 *  - `sponsored_seat` : Enrolls student into a Sponsor's paid cohort seat with plan entitlements & expiry
 *  - `credit_voucher` : One-time AI credits / voice turns / HD image grant (backward-compatible default)
 *  - `promo_discount` : Rejected here with clear instructions to apply during Paystack checkout
 */

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');

exports.redeemSponsorCode = onCall(
  {
    region: 'us-central1',
    timeoutSeconds: 60,
  },
  async (request) => {
    if (!request.auth || !request.auth.uid) {
      throw new HttpsError('unauthenticated', 'Authentication required');
    }

    const userId = request.auth.uid;
    const { code } = request.data || {};

    if (!code || typeof code !== 'string') {
      throw new HttpsError('invalid-argument', 'Valid code is required');
    }

    const normalizedCode = code.trim().toUpperCase();

    try {
      const db = admin.firestore();
      const codeRef = db.collection('sponsor_codes').doc(normalizedCode);
      const redeemedRef = db
        .collection('users')
        .doc(userId)
        .collection('redeemed_codes')
        .doc(normalizedCode);
      const userRef = db.collection('users').doc(userId);

      const result = await db.runTransaction(async (transaction) => {
        const [codeDoc, redeemedDoc, userDoc] = await Promise.all([
          transaction.get(codeRef),
          transaction.get(redeemedRef),
          transaction.get(userRef),
        ]);

        if (!codeDoc.exists) {
          throw new HttpsError('not-found', 'Invalid code: This code does not exist.');
        }

        const codeData = codeDoc.data() || {};
        if (!codeData.active) {
          throw new HttpsError('failed-precondition', 'This code is no longer active.');
        }

        if (codeData.code_type === 'promo_discount') {
          throw new HttpsError(
            'failed-precondition',
            'This is a checkout discount promo code. Enter it on the Subscription Checkout screen to claim your discount.'
          );
        }

        if (codeData.expiry_date && codeData.expiry_date.toDate() < new Date()) {
          throw new HttpsError('deadline-exceeded', 'This code has expired.');
        }

        const usedCount = Number(codeData.used_count || 0);
        const maxUses = Number(codeData.max_uses || 0);
        if (usedCount >= maxUses) {
          throw new HttpsError(
            'resource-exhausted',
            'This code has reached its maximum seat/usage limit.'
          );
        }

        if (redeemedDoc.exists) {
          throw new HttpsError('already-exists', 'You have already redeemed this code.');
        }

        if (!userDoc.exists) {
          throw new HttpsError('not-found', 'User profile not found.');
        }

        const userData = userDoc.data() || {};
        const currentCredits = Number(userData.ai_credits || 0);
        const currentOrgCredits = Number(userData.org_credits || 0);
        const currentVoiceAddon = Number(userData.voice_turns_addon || 0);
        const currentImgAddon = Number(userData.hd_images_addon || 0);

        const codeType = String(codeData.code_type || 'credit_voucher');
        const creditsToAdd = Number(codeData.credits || 0);
        const voiceTurnsToAdd = Number(codeData.voice_turns || 0);
        const hdImagesToAdd = Number(codeData.hd_images || 0);

        transaction.update(codeRef, {
          used_count: usedCount + 1,
          last_used: admin.firestore.FieldValue.serverTimestamp(),
        });

        transaction.set(redeemedRef, {
          redeemed_at: admin.firestore.FieldValue.serverTimestamp(),
          code_type: codeType,
          credits_received: creditsToAdd,
          voice_turns_received: voiceTurnsToAdd,
          hd_images_received: hdImagesToAdd,
          sponsor_id: codeData.sponsorId || null,
        });

        // O(1) Sponsor Beneficiary Index for Sponsor Portal & Study Groups
        const sponsorRedemptionRef = codeRef.collection('redemptions').doc(userId);
        transaction.set(sponsorRedemptionRef, {
          uid: userId,
          fullName: String(userData.fullName || userData.displayName || 'Scholar'),
          email: String(userData.email || ''),
          educationLevel: String(userData.educationLevel || ''),
          currentClass: String(userData.currentClass || userData.currentLevel || ''),
          code_type: codeType,
          credits_received: creditsToAdd,
          redeemed_at: admin.firestore.FieldValue.serverTimestamp(),
        });

        const userUpdates = {
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        };

        let seatExpiresIso = null;
        if (codeType === 'sponsored_seat') {
          const seatValidityDays = Math.max(1, Number(codeData.seat_validity_days || 90));
          const seatExpiresDate = codeData.seat_expires_at?.toDate
            ? codeData.seat_expires_at.toDate()
            : new Date(Date.now() + seatValidityDays * 24 * 60 * 60 * 1000);
          seatExpiresIso = seatExpiresDate.toISOString();

          const defaultSnapshot = {
            id: codeData.plan_id || 'sponsor_seat',
            name: String(codeData.sponsor_name || 'Sponsored Scholar Seat'),
            audience: 'sponsor',
            tier_level: Number(codeData.tier_level || 1),
            fair_use_unlimited_text: true,
            quotas: {
              monthly_ai_credits: creditsToAdd || 250,
              monthly_voice_turns: voiceTurnsToAdd || 30,
              daily_voice_turn_cap: 10,
              monthly_hd_images: hdImagesToAdd || 8,
              daily_hd_image_cap: 2,
              daily_text_turn_fair_use: 150,
              allow_credit_overage_for_voice: true,
              allow_credit_overage_for_images: true,
            },
            entitlements: {
              ai_tutor_text: true,
              ai_tutor_voice: true,
              hd_visual_illustrations: true,
              exam_prep_cbt: true,
              theory_ai_grading: true,
              study_planner: true,
              career_advisor: true,
              resume_studio_ai: true,
            },
          };

          userUpdates.sponsorSeat = {
            status: 'active',
            code: normalizedCode,
            sponsorId: codeData.sponsorId || null,
            sponsorName: String(codeData.sponsor_name || 'Akeko+ Sponsor'),
            planSnapshot: codeData.planSnapshot || defaultSnapshot,
            activatedAt: admin.firestore.FieldValue.serverTimestamp(),
            expiresAt: admin.firestore.Timestamp.fromDate(seatExpiresDate),
          };
          if (creditsToAdd > 0) {
            userUpdates.org_credits = currentOrgCredits + creditsToAdd;
          }
        } else {
          if (creditsToAdd > 0) userUpdates.ai_credits = currentCredits + creditsToAdd;
          if (voiceTurnsToAdd > 0) {
            userUpdates.voice_turns_addon = currentVoiceAddon + voiceTurnsToAdd;
          }
          if (hdImagesToAdd > 0) {
            userUpdates.hd_images_addon = currentImgAddon + hdImagesToAdd;
          }
        }

        transaction.update(userRef, userUpdates);

        const historyRef = userRef.collection('transaction_history').doc();
        transaction.set(historyRef, {
          type: codeType === 'sponsored_seat' ? 'sponsored_seat' : 'redemption',
          amount: creditsToAdd,
          voiceTurnsAdded: voiceTurnsToAdd,
          hdImagesAdded: hdImagesToAdd,
          description:
            codeType === 'sponsored_seat'
              ? `Activated Sponsored Seat (${codeData.sponsor_name || normalizedCode})`
              : `Redeemed code: ${normalizedCode}`,
          reference: normalizedCode,
          timestamp: admin.firestore.FieldValue.serverTimestamp(),
        });

        return {
          success: true,
          code_type: codeType,
          credits_added: creditsToAdd,
          voice_turns_added: voiceTurnsToAdd,
          hd_images_added: hdImagesToAdd,
          new_balance:
            codeType === 'sponsored_seat'
              ? currentCredits + currentOrgCredits + creditsToAdd
              : currentCredits + creditsToAdd,
          seat_expires_at: seatExpiresIso,
          sponsor_name: String(codeData.sponsor_name || ''),
          code: normalizedCode,
          message:
            codeType === 'sponsored_seat'
              ? `Welcome to ${codeData.sponsor_name || 'your Sponsor Cohort'}! Your Sponsored Scholar Seat is now active.`
              : `Redeemed ${normalizedCode} (+${creditsToAdd} AI Credits).`,
        };
      });

      return result;
    } catch (error) {
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError('internal', error.message || 'Failed to redeem code');
    }
  }
);

/**
 * Validates a single promo_discount code server-side without exposing sponsor_codes collection to clients.
 */
exports.validateCheckoutPromoCode = onCall(
  {
    region: 'us-central1',
    timeoutSeconds: 30,
  },
  async (request) => {
    if (!request.auth || !request.auth.uid) {
      throw new HttpsError('unauthenticated', 'Authentication required');
    }
    const rawCode = String(request.data?.code || '').trim().toUpperCase();
    if (!rawCode || rawCode.length > 48) {
      return { valid: false, discountPercent: 0, normalizedCode: rawCode, message: 'Enter a promo code.' };
    }

    const db = admin.firestore();
    const snap = await db.collection('sponsor_codes').doc(rawCode).get();
    if (!snap.exists) {
      return { valid: false, discountPercent: 0, normalizedCode: rawCode, message: 'Promo code not found.' };
    }
    const data = snap.data() || {};
    if (data.active === false) {
      return { valid: false, discountPercent: 0, normalizedCode: rawCode, message: 'This promo code is no longer active.' };
    }
    if (data.code_type !== 'promo_discount') {
      return {
        valid: false,
        discountPercent: 0,
        normalizedCode: rawCode,
        message: 'Use the Sponsor / Voucher redemption box for non-discount codes.',
      };
    }
    if (data.expiry_date && typeof data.expiry_date.toDate === 'function' && data.expiry_date.toDate() < new Date()) {
      return { valid: false, discountPercent: 0, normalizedCode: rawCode, message: 'This promo code has expired.' };
    }
    if (Number(data.used_count || 0) >= Number(data.max_uses || 1)) {
      return { valid: false, discountPercent: 0, normalizedCode: rawCode, message: 'Promo code usage limit reached.' };
    }
    const pct = Math.min(90, Math.max(0, Number(data.discount_percent || 0)));
    return {
      valid: pct > 0,
      discountPercent: pct,
      normalizedCode: rawCode,
      message: pct > 0 ? `${pct}% discount applied.` : 'No discount configured.',
    };
  }
);
