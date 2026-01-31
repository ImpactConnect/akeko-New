// End-to-end smoke test for callable career functions using Firebase client SDK
// - Signs in with a custom token
// - Seeds a minimal assessment profile
// - Calls generateShortlist, generateCareerDetail, and chatCareerFollowup
// - Checks Firestore writes in users/* paths

const path = require('path');
const admin = require('firebase-admin');
const serviceAccount = require('../serviceAccount.json');

const { initializeApp: initClient } = require('firebase/app');
const { getAuth, signInWithCustomToken } = require('firebase/auth');
const { getFunctions, httpsCallable } = require('firebase/functions');

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

const firebaseConfig = {
  apiKey: 'AIzaSyBO4Z_Wd6zz2V6F3TXEz2EtIUXgGhbTz8A',
  authDomain: 'akeko-b7b96.firebaseapp.com',
  projectId: 'akeko-b7b96',
};

async function run() {
  const uid = `smoke_${Date.now()}`;
  console.log('Smoke UID:', uid);

  // Seed minimal assessment profile
  const db = admin.firestore();
  const profileRef = db.collection('users').doc(uid).collection('career_assessment').doc('profile');
  const sampleProfile = {
    name: 'Smoke Test User',
    interests: ['data', 'math', 'problem solving'],
    skills: ['python', 'statistics', 'critical thinking'],
    goals: 'Work in applied data science solving real-world problems.',
  };
  await profileRef.set(sampleProfile, { merge: true });
  console.log('Seeded assessment profile at', profileRef.path);

  // Client sign-in using custom token
  const token = await admin.auth().createCustomToken(uid);
  const clientApp = initClient(firebaseConfig);
  const auth = getAuth(clientApp);
  await signInWithCustomToken(auth, token);
  const functions = getFunctions(clientApp, 'us-central1');

  const callShortlist = httpsCallable(functions, 'generateShortlist');
  const callDetail = httpsCallable(functions, 'generateCareerDetail');
  const callFollowup = httpsCallable(functions, 'chatCareerFollowup');

  // 1) Shortlist
  let shortlistData = null;
  try {
    const resp = await callShortlist({ userId: uid, force: true });
    shortlistData = resp.data;
    console.log('Shortlist response:', shortlistData);
  } catch (e) {
    console.warn('Shortlist error:', e.message);
  }
  const shortlistDoc = await db.collection('users').doc(uid).collection('career_recommendations').doc('shortlist').get();
  console.log('Shortlist doc exists:', shortlistDoc.exists);

  // 2) Career Detail
  let reportId = null;
  try {
    const detailResp = await callDetail({ userId: uid, careerTitle: 'Data Scientist' });
    const detailData = detailResp.data || {};
    console.log('CareerDetail response:', detailData);
    reportId = detailData.report_id || detailData.reportId || null;
  } catch (e) {
    console.warn('CareerDetail error:', e.message);
  }
  // If reportId not returned, try to pick the latest report
  if (!reportId) {
    const reportsSnap = await db.collection('users').doc(uid).collection('career_reports').orderBy('generated_at', 'desc').limit(1).get();
    reportId = reportsSnap.docs[0]?.id || null;
  }
  console.log('Resolved reportId:', reportId);

  // 3) Follow-up Chat
  if (reportId) {
    try {
      const chatId = 'smoke_chat';
      const chatResp = await callFollowup({ chatId, reportId, message: 'What courses should I take next?' });
      console.log('FollowupChat response:', chatResp.data || chatResp);
      const chatDoc = await db.collection('users').doc(uid).collection('career_followup_chat').doc(chatId).get();
      console.log('Followup chat doc exists:', chatDoc.exists, 'messages count:', (chatDoc.data()?.messages || []).length);
    } catch (e) {
      console.warn('FollowupChat error:', e.message);
    }
  } else {
    console.warn('Skipping follow-up chat: no reportId');
  }

  console.log('Smoke callable test complete');
}

run().catch((e) => {
  console.error('Smoke callable test failed:', e);
  process.exit(1);
});