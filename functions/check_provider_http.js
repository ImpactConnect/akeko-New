const fetch = require('node-fetch');

async function checkProviderConfig() {
    console.log('Checking current Resume AI provider configuration...\n');

    try {
        // First, let's just call the seed function to see what happens
        const seedUrl = 'https://us-central1-akeko-b7b96.cloudfunctions.net/seedResumeProviders';
        console.log(`Calling: ${seedUrl}`);

        const response = await fetch(seedUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
        });

        console.log(`Status: ${response.status}`);
        const data = await response.json();
        console.log('Response:', JSON.stringify(data, null, 2));

        if (data.success) {
            console.log('\n✓ Providers seeded successfully!');
            console.log('  This created/updated the configuration with default values.');
            console.log('  NOTE: API keys are set to "ENV" by default.');
            console.log('\n  To fix the API key issue, you need to either:');
            console.log('  A) Set environment variables in Cloud Functions, OR');
            console.log('  B) Update Firestore directly with actual API keys');
        }

    } catch (error) {
        console.error('Error:', error.message);
    }
}

checkProviderConfig();
