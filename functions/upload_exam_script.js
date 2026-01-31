const functions = require('firebase-functions');
const admin = require('firebase-admin');

// Initialize if not already done
if (!admin.apps.length) {
    admin.initializeApp();
}

// Call the ingestExamPdf function
async function uploadExamPDF() {
    const ingestFunction = admin.functions().httpsCallable('ingestExamPdf');

    try {
        const result = await ingestFunction({
            file_url: 'YOUR_PDF_URL_HERE', // Upload PDF to Firebase Storage first, then paste URL here
            exam_type: 'JAMB',
            subject: 'Mathematics'
        });

        console.log('Success!', result.data);
        console.log(`Processed ${result.data.count} questions`);
    } catch (error) {
        console.error('Error:', error);
    }
}

uploadExamPDF();
