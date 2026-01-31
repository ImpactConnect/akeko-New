const https = require('https');

const FUNCTIONS_BASE_URL = 'https://us-central1-akeko-b7b96.cloudfunctions.net';
const ENDPOINT = `${FUNCTIONS_BASE_URL}/generateTutorResponse`;

// Test configuration - use a real user ID from your Firebase
const TEST_CONFIG = {
    uid: 'TEST_UID_REPLACE_ME', // Replace with actual test user UID
    sessionId: 'smoke_test_' + Date.now(),
    subject: 'English',
    level: 'High School',
    topic: 'Noun',
};

console.log('⚠️  IMPORTANT: Replace TEST_UID_REPLACE_ME with a real user UID from Firebase\n');

async function makeRequest(payload) {
    return new Promise((resolve, reject) => {
        const data = JSON.stringify(payload);

        const options = {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': data.length
            },
            timeout: 70000, // 70 second timeout
        };

        const req = https.request(ENDPOINT, options, (res) => {
            let body = '';
            res.on('data', (chunk) => body += chunk);
            res.on('end', () => {
                try {
                    resolve({
                        statusCode: res.statusCode,
                        body: JSON.parse(body)
                    });
                } catch (e) {
                    resolve({
                        statusCode: res.statusCode,
                        body: body
                    });
                }
            });
        });

        req.on('error', reject);
        req.on('timeout', () => {
            req.destroy();
            reject(new Error('Request timeout'));
        });

        req.write(data);
        req.end();
    });
}

async function runSmokeTest() {
    console.log('=== AI Tutor Smoke Test ===\n');
    console.log('Test Config:', JSON.stringify(TEST_CONFIG, null, 2));
    console.log('\n--- Test 1: Initial Area List (init stage) ---');

    try {
        const startTime1 = Date.now();
        const resp1 = await makeRequest({
            ...TEST_CONFIG,
            text: '',
            stage: 'init',
            input_type: 'init'
        });
        const duration1 = Date.now() - startTime1;
        console.log('Status:', resp1.statusCode);
        console.log('Duration:', duration1 + 'ms');
        console.log('Reply length:', resp1.body.reply?.length || 0);
        console.log('Cached:', resp1.body.cached || false);
        console.log('Preview:', resp1.body.reply?.substring(0, 150) + '...\n');

        if (!resp1.body.reply || resp1.body.reply.trim().length === 0) {
            console.error('❌ FAILED: Empty reply on initial query');
            process.exit(1);
        }
        console.log('✅ PASSED: Initial query returned response\n');

        await new Promise(r => setTimeout(r, 2000));

        console.log('--- Test 2: Definition of Noun (qa stage) ---');
        const startTime2 = Date.now();
        const resp2 = await makeRequest({
            ...TEST_CONFIG,
            text: 'Definition of Noun',
            stage: 'qa',
            input_type: 'text'
        });
        const duration2 = Date.now() - startTime2;
        console.log('Status:', resp2.statusCode);
        console.log('Duration:', duration2 + 'ms');
        console.log('Reply length:', resp2.body.reply?.length || 0);
        console.log('Cached:', resp2.body.cached || false);
        console.log('Preview:', resp2.body.reply?.substring(0, 150) + '...\n');

        if (!resp2.body.reply || resp2.body.reply.trim().length === 0) {
            console.error('❌ FAILED: Empty reply on second query (Definition of Noun)');
            process.exit(1);
        }
        console.log('✅ PASSED: Second query returned response\n');

        await new Promise(r => setTimeout(r, 2000));

        console.log('--- Test 3: Types of Noun (qa stage) ---');
        const startTime3 = Date.now();
        const resp3 = await makeRequest({
            ...TEST_CONFIG,
            text: 'Types of Noun',
            stage: 'qa',
            input_type: 'text'
        });
        const duration3 = Date.now() - startTime3;
        console.log('Status:', resp3.statusCode);
        console.log('Duration:', duration3 + 'ms');
        console.log('Reply length:', resp3.body.reply?.length || 0);
        console.log('Cached:', resp3.body.cached || false);
        console.log('Preview:', resp3.body.reply?.substring(0, 150) + '...\n');

        if (!resp3.body.reply || resp3.body.reply.trim().length === 0) {
            console.error('❌ FAILED: Empty reply on third query (Types of Noun)');
            console.error('⚠️  THIS IS THE BUG - empty reply after 2 successful queries');
            process.exit(1);
        }
        console.log('✅ PASSED: Third query returned response\n');

        await new Promise(r => setTimeout(r, 2000));

        console.log('--- Test 4: Examples of Noun (qa stage) ---');
        const startTime4 = Date.now();
        const resp4 = await makeRequest({
            ...TEST_CONFIG,
            text: 'Examples of Noun',
            stage: 'qa',
            input_type: 'text'
        });
        const duration4 = Date.now() - startTime4;
        console.log('Status:', resp4.statusCode);
        console.log('Duration:', duration4 + 'ms');
        console.log('Reply length:', resp4.body.reply?.length || 0);
        console.log('Cached:', resp4.body.cached || false);
        console.log('Preview:', resp4.body.reply?.substring(0, 150) + '...\n');

        if (!resp4.body.reply || resp4.body.reply.trim().length === 0) {
            console.error('❌ FAILED: Empty reply on fourth query (Examples of Noun)');
            process.exit(1);
        }
        console.log('✅ PASSED: Fourth query returned response\n');

        console.log('=== ✅ ALL TESTS PASSED ===');
        process.exit(0);

    } catch (error) {
        console.error('❌ TEST ERROR:', error.message);
        console.error(error.stack);
        process.exit(1);
    }
}

// Run the test
runSmokeTest();
