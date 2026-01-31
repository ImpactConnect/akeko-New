const admin = require('firebase-admin');

admin.initializeApp();

async function readLogs() {
    try {
        const snap = await admin.firestore().collection('ai_logs')
            .orderBy('timestamp', 'desc')
            .limit(5)
            .get();

        if (snap.empty) {
            console.log("No logs found.");
            return;
        }

        snap.docs.forEach(d => {
            console.log(JSON.stringify(d.data(), null, 2));
        });
    } catch (e) {
        console.error(e);
    }
}

readLogs();
