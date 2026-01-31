const https = require('https');

const url = 'https://us-central1-akeko-b7b96.cloudfunctions.net/seedSmartLearningPrompts';

console.log(`Calling seeder: ${url}`);

https.get(url, (res) => {
    let data = '';
    res.on('data', (chunk) => data += chunk);
    res.on('end', () => {
        console.log(`Status: ${res.statusCode}`);
        console.log('Response:', data);
    });
}).on('error', (err) => {
    console.error('Error:', err.message);
});
