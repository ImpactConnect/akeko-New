const admin = require('firebase-admin');

// Initialize Firebase Admin if not already initialized
if (!admin.apps.length) {
    admin.initializeApp();
}

async function checkResumeAIConfig() {
    console.log('=== Resume AI Configuration Check ===\n');

    try {
        const db = admin.firestore();

        // 1. Check active provider
        console.log('1. Checking active provider...');
        const activeProviderDoc = await db.doc('resume_ai/model_config/items/active_provider').get();
        if (!activeProviderDoc.exists) {
            console.error('❌ MISSING: resume_ai/model_config/items/active_provider');
            console.log('   Run seedResumeProviders to create this.');
            return;
        }

        const activeProviderData = activeProviderDoc.data();
        const providerId = activeProviderData.provider || 'openai';
        console.log(`✓ Active provider: ${providerId}`);

        // 2. Check provider config
        console.log('\n2. Checking provider configuration...');
        const providerDoc = await db.doc(`resume_ai/ai_providers/items/${providerId}`).get();
        if (!providerDoc.exists) {
            console.error(`❌ MISSING: resume_ai/ai_providers/items/${providerId}`);
            console.log('   Run seedResumeProviders to create this.');
            return;
        }

        const providerData = providerDoc.data();
        console.log(`✓ Provider: ${providerData.provider}`);
        console.log(`✓ Model: ${providerData.model}`);
        console.log(`✓ API Key in Firestore: ${providerData.apiKey || 'NOT SET'}`);

        // 3. Check environment variables
        console.log('\n3. Checking environment variables...');
        const envKeys = {
            'OPENAI_API_KEY': process.env.OPENAI_API_KEY,
            'GOOGLE_GENAI_API_KEY': process.env.GOOGLE_GENAI_API_KEY,
            'DEEPSEEK_API_KEY': process.env.DEEPSEEK_API_KEY,
        };

        Object.entries(envKeys).forEach(([key, value]) => {
            if (value) {
                console.log(`✓ ${key}: ${value.substring(0, 7)}...`);
            } else {
                console.log(`✗ ${key}: NOT SET`);
            }
        });

        // 4. Determine actual resolved key
        console.log('\n4. Resolved API key:');
        if (providerData.apiKey === 'ENV' || !providerData.apiKey) {
            const envKey = providerId === 'openai' ? process.env.OPENAI_API_KEY :
                providerId === 'gemini' ? process.env.GOOGLE_GENAI_API_KEY :
                    providerId === 'deepseek' ? process.env.DEEPSEEK_API_KEY : null;

            if (envKey) {
                console.log(`✓ Will use ${providerId.toUpperCase()}_API_KEY from environment`);
            } else {
                console.error(`❌ API key is set to 'ENV' but ${providerId.toUpperCase()}_API_KEY environment variable is NOT SET!`);
                console.log('\n   SOLUTION: Either:');
                console.log('   A) Set the environment variable, OR');
                console.log('   B) Update Firestore to use an actual API key:');
                console.log(`      firebase firestore:update resume_ai/ai_providers/items/${providerId} apiKey="sk-your-actual-key"`);
            }
        } else {
            console.log(`✓ Will use API key from Firestore: ${providerData.apiKey.substring(0, 7)}...`);
        }

        // 5. Check prompt exists
        console.log('\n5. Checking prompts...');
        const promptDoc = await db.doc('resume_ai/ai_prompts/items/optimize_resume_on_submit_v1').get();
        if (!promptDoc.exists) {
            console.error('❌ MISSING: resume_ai/ai_prompts/items/optimize_resume_on_submit_v1');
            console.log('   Run seedResumePrompts to create this.');
        } else {
            console.log('✓ Prompt exists');
        }

        console.log('\n=== Configuration Check Complete ===');

    } catch (error) {
        console.error('Error checking configuration:', error);
    }
}

checkResumeAIConfig()
    .then(() => process.exit(0))
    .catch(err => {
        console.error('Fatal error:', err);
        process.exit(1);
    });
