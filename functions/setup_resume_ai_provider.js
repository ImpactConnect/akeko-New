/**
 * Setup Resume AI Provider Configuration
 * 
 * Run this script to configure the AI provider for Resume features:
 * node functions/setup_resume_ai_provider.js
 */

const admin = require('firebase-admin');

// Initialize Firebase Admin if not already initialized
if (!admin.apps.length) {
    admin.initializeApp();
}

async function setupResumeAI() {
    const db = admin.firestore();

    console.log('Setting up Resume AI configuration...\n');

    // Step 1: Set active provider
    await db.doc('resume_ai/model_config/items/active_provider').set({
        provider: 'openai',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    console.log('✅ Set active provider to: openai');

    // Step 2: Configure OpenAI provider
    await db.doc('resume_ai/ai_providers/items/openai').set({
        provider: 'openai',
        apiKey: 'ENV_VAR_REFERENCE', // Will use OPENAI_API_KEY environment variable
        model: 'gpt-4o-mini',
        temperature: 0.7,
        maxTokens: 2048,
        apiBase: 'https://api.openai.com/v1',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    console.log('✅ Configured OpenAI provider (will use OPENAI_API_KEY env var)');

    console.log('\n🎯 Resume AI setup complete!');
    console.log('\n📝 Next steps:');
    console.log('1. Set OPENAI_API_KEY environment variable in your Cloud Functions:');
    console.log('   firebase functions:config:set openai.api_key="YOUR_API_KEY"');
    console.log('2. Redeploy functions: firebase deploy --only functions:resumeChat');
    console.log('\nAlternatively, you can set the API key directly in Firestore:');
    console.log('   - Go to Firebase Console > Firestore');
    console.log('   - Navigate to resume_ai/ai_providers/items/openai');
    console.log('   - Update the apiKey field with your actual OpenAI API key');

    process.exit(0);
}

setupResumeAI().catch((error) => {
    console.error('Error setting up Resume AI:', error);
    process.exit(1);
});
