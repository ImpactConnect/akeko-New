try {
    const helpers = require('./examAIHelpers');
    console.log('Successfully required examAIHelpers');
    console.log('Exports:', Object.keys(helpers));
} catch (e) {
    console.error('Error requiring examAIHelpers:', e);
}
