const admin = require('firebase-admin');
const fetch = require('node-fetch');

// Initialize Firebase Admin if not already initialized
if (!admin.apps.length) {
    admin.initializeApp();
}

async function testResumeOptimization() {
    console.log('=== Resume Optimization Smoke Test ===\n');

    try {
        const db = admin.firestore();

        // 1. Test: Check active provider
        console.log('1. Checking active provider...');
        const activeProviderDoc = await db.doc('resume_ai/model_config/items/active_provider').get();
        if (!activeProviderDoc.exists) {
            console.error('❌ FAIL: active_provider document not found');
            return false;
        }
        const activeProviderData = activeProviderDoc.data();
        console.log(`✓ Active provider: ${activeProviderData.provider}`);
        console.log(`✓ Fallback provider: ${activeProviderData.fallback_provider}`);

        // 2. Test: Check provider configuration
        console.log('\n2. Checking provider configuration...');
        const providerId = activeProviderData.provider || 'openai';
        const providerDoc = await db.doc(`resume_ai/ai_providers/items/${providerId}`).get();
        if (!providerDoc.exists) {
            console.error(`❌ FAIL: Provider config not found for ${providerId}`);
            return false;
        }
        const providerData = providerDoc.data();
        console.log(`✓ Provider: ${providerData.provider}`);
        console.log(`✓ Model: ${providerData.model}`);
        console.log(`✓ API Key: ${providerData.apiKey ? (providerData.apiKey === 'ENV' ? 'ENV (needs replacement)' : providerData.apiKey.substring(0, 7) + '...') : 'MISSING!'}`);

        if (!providerData.apiKey || providerData.apiKey === 'ENV') {
            console.error('❌ FAIL: API key is not set or is still "ENV". Please set actual API key in Firestore.');
            return false;
        }

        // 3. Test: Check prompt exists
        console.log('\n3. Checking resume prompt...');
        const promptDoc = await db.doc('resume_ai/ai_prompts/items/optimize_resume_on_submit_v1').get();
        if (!promptDoc.exists) {
            console.error('❌ FAIL: Prompt not found. Run seedResumePrompts first.');
            return false;
        }
        const promptData = promptDoc.data();
        console.log(`✓ Prompt ID: ${promptData.id}`);
        console.log(`✓ Prompt length: ${promptData.template?.length || 0} chars`);

        // 4. Test: Call the Cloud Function
        console.log('\n4. Testing Cloud Function call...');
        const functionUrl = 'https://us-central1-akeko-b7b96.cloudfunctions.net/optimizeResumeOnSubmit';

        const testPayload = {
            resumeData: {
                summary: 'Software developer with 2 years of experience in web development.',
                experience: [
                    {
                        title: 'Junior Developer',
                        company: 'Tech Corp',
                        start: '2022',
                        end: '2024',
                        responsibilities: 'Built web applications',
                    }
                ],
                skills: {
                    technical: ['JavaScript', 'React'],
                    soft: ['Communication'],
                    languages: ['English']
                }
            },
            targetJob: {
                titles: ['Senior Frontend Developer'],
                industryKeywords: ['React', 'TypeScript'],
                requirements: ['5+ years experience', 'React expertise'],
                seniority: 'senior'
            }
        };

        console.log('Sending request to Cloud Function...');
        const response = await fetch(functionUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(testPayload),
        });

        console.log(`Response status: ${response.status}`);

        if (!response.ok) {
            const errorText = await response.text();
            console.error(`❌ FAIL: Cloud Function returned error (${response.status})`);
            console.error(`Error details: ${errorText}`);
            return false;
        }

        const result = await response.json();
        console.log('✓ Cloud Function responded successfully');
        console.log('\nOptimized result:');
        console.log('- Summary length:', result.summary?.length || 0, 'chars');
        console.log('- Experience entries:', result.experience?.length || 0);
        console.log('- Technical skills:', result.skills?.technical?.length || 0);

        console.log('\n=== ✅ All Tests Passed! ===');
        return true;

    } catch (error) {
        console.error('\n❌ Test failed with error:', error.message);
        console.error('Stack trace:', error.stack);
        return false;
    }
}

// Run the test
testResumeOptimization()
    .then(success => {
        process.exit(success ? 0 : 1);
    })
    .catch(err => {
        console.error('Fatal error:', err);
        process.exit(1);
    });
