#!/usr/bin/env node

/**
 * Standalone seeder - calls the deployed Cloud Function
 * Run with: node trigger_seed.js
 */

const https = require('https');

const PROJECT_ID = 'akeko-b7b96';
const REGION = 'us-central1';
const FUNCTION_NAME = 'seedCarouselData';

const url = `https://${REGION}-${PROJECT_ID}.cloudfunctions.net/${FUNCTION_NAME}`;

console.log('🚀 Triggering carousel seed function...');
console.log(`URL: ${url}\n`);

https.get(url, (res) => {
    let data = '';

    res.on('data', (chunk) => {
        data += chunk;
    });

    res.on('end', () => {
        try {
            const result = JSON.parse(data);
            console.log('\n✅ Response:');
            console.log(JSON.stringify(result, null, 2));

            if (result.success) {
                console.log(`\n🎉 Successfully seeded ${result.itemsCreated} carousel items!`);
                console.log('\nNext steps:');
                result.nextSteps.forEach((step, i) => console.log(`${i + 1}. ${step}`));
            }
        } catch (e) {
            console.log('\nRaw response:', data);
        }
    });
}).on('error', (err) => {
    console.error('❌ Error:', err.message);
});
