const admin = require('firebase-admin');
var serviceAccount = require('./serviceAccountKey.json');
admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});
const db = admin.firestore();
async function check() {
  const u1 = await db.collection('users').doc('LxvH1UKrh8dMVFmvQGDJzYdZSMv1').get();
  const u2 = await db.collection('users').doc('Z33EwAWG7Oe4ztaGNMR6A2QsV0o1').get();
  console.log('User 1 (Create Failed):', u1.exists ? u1.data().role : 'Not Found');
  console.log('User 2 (Fetch Failed):', u2.exists ? u2.data().role : 'Not Found');
}
check();
