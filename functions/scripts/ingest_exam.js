const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');

// Parse arguments
const args = process.argv.slice(2);
const params = {};
args.forEach(arg => {
    const [key, value] = arg.split('=');
    if (key.startsWith('--')) {
        params[key.substring(2)] = value;
    }
});

const fileUrl = params.url;
const examType = params.exam;
const subject = params.subject;
const projectId = params.project || 'akeko-b7b96'; // Default from .firebaserc

if (!fileUrl || !examType || !subject) {
    console.error('Usage: node scripts/ingest_exam.js --url="<URL>" --exam="<TYPE>" --subject="<SUBJECT>" [--project="<ID>"]');
    process.exit(1);
}

const functionUrl = `https://us-central1-${projectId}.cloudfunctions.net/ingestExamPdf`;

console.log(`Triggering ingestion for ${examType} - ${subject}...`);
console.log(`Source: ${fileUrl}`);
console.log(`Endpoint: ${functionUrl}`);

async function ingest() {
    try {
        const response = await fetch(functionUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                data: {
                    file_url: fileUrl,
                    exam_type: examType,
                    subject: subject,
                }
            }),
        });

        if (!response.ok) {
            const text = await response.text();
            throw new Error(`HTTP ${response.status}: ${text}`);
        }

        const result = await response.json();
        console.log('Ingestion successful!');
        console.log('Result:', JSON.stringify(result, null, 2));

    } catch (error) {
        console.error('Ingestion failed:', error.message);
        process.exit(1);
    }
}

ingest();
