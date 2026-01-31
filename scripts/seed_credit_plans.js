/**
 * Seed Credit Plans
 * Run: node scripts/seed_credit_plans.js
 */

const admin = require('firebase-admin');

// Use application default credentials (set via `gcloud auth application-default login`)
// Or GOOGLE_APPLICATION_CREDENTIALS environment variable
admin.initializeApp({
    projectId: 'akeko-b7b96',
});

const db = admin.firestore();

async function seedCreditPlans() {
    console.log('Seeding credit plans...');

    // Standard Monthly Plan - ₦1,000
    const standardPlan = {
        name: 'Standard Monthly',
        price: 1000,
        credits: 2000,
        validity_days: 30,
        description: 'Full access to all AI features for 30 days',
        active: true,
        features: [
            'AI Tutor Chat - Unlimited conversations',
            'Exam Prep AI - Past questions practice',
            'Resume Builder & ATS Scoring',
            'Cover Letter Generator',
            'Career Assessment & Guidance',
            'Assignment Help',
            'Note Summary AI',
            'Mentorship Access',
            'Study Goals & Progress Tracking',
        ],
        created_at: admin.firestore.FieldValue.serverTimestamp(),
        updated_at: admin.firestore.FieldValue.serverTimestamp(),
    };

    await db.collection('credit_plans').doc('standard_monthly').set(standardPlan);
    console.log('✅ Created Standard Monthly plan');

    console.log('\n=== Credit Plans Seeded Successfully ===');
    process.exit(0);
}

seedCreditPlans().catch((err) => {
    console.error('Error seeding plans:', err);
    process.exit(1);
});
