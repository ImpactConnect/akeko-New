const fetch = require('node-fetch');
const admin = require('firebase-admin');
const readline = require('readline');

// Initialize Firebase Admin
if (!admin.apps.length) {
    try {
        admin.initializeApp();
        console.log('✓ Firebase initialized with default credentials\n');
    } catch (error) {
        console.error('Error initializing Firebase:', error.message);
        console.log('\nPlease ensure you\'re logged in with: firebase login');
        process.exit(1);
    }
}

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

function question(prompt) {
    return new Promise((resolve) => {
        rl.question(prompt, resolve);
    });
}

async function updateApiKey() {
    console.log('=== Resume AI - API Key Setup ===\n');
    console.log('This will update the API key for Resume AI in Firestore.\n');

    try {
        const db = admin.firestore();

        // 1. Choose provider
        console.log('Available providers:');
        console.log('  1. OpenAI (GPT-4)');
        console.log('  2. Google Gemini');
        console.log('  3. DeepSeek\n');

        const choice = await question('Choose provider (1-3): ');

        const providerMap = {
            '1': { id: 'openai', name: 'OpenAI', model: 'gpt-4o' },
            '2': { id: 'gemini', name: 'Google Gemini', model: 'gemini-1.5-pro' },
            '3': { id: 'deepseek', name: 'DeepSeek', model: 'deepseek-chat' },
        };

        const provider = providerMap[choice];
        if (!provider) {
            console.error('Invalid choice');
            process.exit(1);
        }

        console.log(`\nSelected: ${provider.name}`);

        // 2. Get API key
        const apiKey = await question(`\nEnter your ${provider.name} API key: `);

        if (!apiKey || apiKey.trim().length < 10) {
            console.error('Invalid API key');
            process.exit(1);
        }

        // 3. Update Firestore
        console.log('\nUpdating Firestore...');

        // Update active provider
        await db.doc('resume_ai/model_config/items/active_provider').set({
            provider: provider.id,
            fallback_provider: 'gemini',
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        console.log('✓ Set active provider');

        // Update provider config
        await db.doc(`resume_ai/ai_providers/items/${provider.id}`).set({
            provider: provider.id,
            model: provider.model,
            apiKey: apiKey.trim(),
            temperature: 0.7,
            maxTokens: 4096,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
        console.log('✓ Updated provider configuration');

        console.log(`\n✅ SUCCESS! ${provider.name} is now configured for Resume AI.`);
        console.log('\nYou can now use the Regenerate button in your app.');

    } catch (error) {
        console.error('\n❌ Error:', error.message);
    } finally {
        rl.close();
        process.exit(0);
    }
}

updateApiKey();
