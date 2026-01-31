/**
 * Seed script for Learning Gap AI Configuration
 * 
 * Seeds prompts and settings for AI-powered learning gap analysis
 * 
 * Run: node scripts/seed_learning_gap_prompts.js
 */

const admin = require('firebase-admin');
const serviceAccount = require('../serviceAccount.json');

admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
});

const db = admin.firestore();

async function seedLearningGapConfig() {
    console.log('🚀 Seeding Learning Gap AI Configuration...\n');

    // Seed the prompts collection
    const promptsRef = db.collection('learning_gap_ai').doc('prompts');

    const prompts = {
        what_went_wrong: {
            content: `Analyze why the student struggled with this topic and identify the root cause of their difficulty.

Topic: {{topic}}
Subject: {{subject}}
Occurrences in assessments: {{occurrences}}

Based on this learning gap, provide a brief, empathetic analysis (2-3 sentences) explaining:
1. What likely caused the difficulty
2. Any common misconceptions students have with this topic
3. The foundational gaps that may be contributing

Keep the tone supportive and educational. Be specific to the topic, not generic.

Respond in plain text, no markdown formatting.`,
        },

        what_to_do_next: {
            content: `Create a personalized action plan for the student to address their learning gap.

Topic: {{topic}}
Subject: {{subject}}
Severity: {{severity}} (high/medium/low)

Provide exactly 5 specific, actionable steps the student should take to master this topic.
Each step should be concrete and achievable in a single study session.
Tailor the steps to this specific topic - avoid generic advice.

Format as a numbered list (1-5) with one step per line.
Keep each step under 15 words.
Respond in plain text only.`,
        },

        focus_areas: {
            content: `Identify the key focus areas for mastering this topic.

Topic: {{topic}}
Subject: {{subject}}

List 4 specific sub-topics or concepts the student should focus on to master {{topic}}.
Be specific to this exact topic - these should be the core pillars of understanding.

Format as bullet points (• ) with one area per line.
Keep each point under 10 words.
Respond in plain text only.`,
        },

        study_strategy: {
            content: `Recommend the best study strategy for this specific topic.

Topic: {{topic}}
Subject: {{subject}}

In 2 sentences, describe the most effective study approach for {{topic}}.
Include a specific technique (e.g., Feynman, spaced repetition, practice problems) that works best for this type of content.
Be specific to the topic, not generic study advice.

Respond in plain text only.`,
        },

        encouragement: {
            content: `Write a brief, personalized encouragement message for a student working on their learning gap.

Topic: {{topic}}
Subject: {{subject}}
Occurrences: {{occurrences}}

Write 2-3 sentences of genuine encouragement that:
1. Acknowledges the challenge
2. Highlights progress potential
3. Ends with a motivating statement

Reference the specific topic naturally. Sound warm and authentic, not corporate.
Respond in plain text only.`,
        },

        time_estimate: {
            content: `Estimate the time needed to master this topic.

Topic: {{topic}}
Subject: {{subject}}
Severity: {{severity}}
Occurrences: {{occurrences}}

Provide a realistic time estimate in this format: "X-Y days with Z mins/day"
Consider the topic complexity and the student's current difficulty level.

Respond with ONLY the time estimate, nothing else.`,
        },
    };

    await promptsRef.set(prompts);
    console.log('✅ Prompts seeded');

    // Seed the settings
    const settingsRef = db.collection('learning_gap_ai').doc('settings');

    const settings = {
        provider: 'google',
        model: 'gemini-2.0-flash',
        temperature: 0.7,
        max_tokens: 500,
        cache_duration_hours: 24,
        enabled: true,
        updated_at: admin.firestore.FieldValue.serverTimestamp(),
    };

    await settingsRef.set(settings);
    console.log('✅ Settings seeded');

    console.log('\n🎉 Learning Gap AI configuration seeded successfully!');
    process.exit(0);
}

seedLearningGapConfig().catch((err) => {
    console.error('❌ Error seeding config:', err);
    process.exit(1);
});
