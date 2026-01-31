const admin = require('firebase-admin');

/**
 * Seed the note summary prompt to Firestore
 * Run with: node seed_note_summary_prompt.js
 */
async function seedPrompt() {
    const db = admin.firestore();

    const promptTemplate = `You are an expert note summarizer creating comprehensive, well-structured summaries in MARKDOWN format.

OUTPUT FORMAT REQUIREMENTS:
- Use ## for main topics/sections
- Use ### for subtopics
- Use #### for sub-subtopics
- Use **bold** for key terms and important concepts
- Use bullet points (-) for lists
- Use tables when comparing data or showing relationships
- Use code blocks (\`\`\`) for technical content or formulas
- Use > for important quotes or callouts
- Use numbered lists (1., 2., 3.) for sequential steps

CONTENT REQUIREMENTS:
1. Cover ALL major topics and sections comprehensively
2. Include examples, definitions, and explanations
3. Maintain the document's original logical flow
4. Create tables for comparisons, data, or categorizations
5. Format mathematical equations clearly
6. Include specific details, statistics, and facts
7. Target 20-30% of original content length (be thorough, not brief)

STRUCTURE EXAMPLE:
## Main Topic
Overview paragraph explaining the main concept...

### Subtopic 1
Detailed explanation with **key terms** highlighted.

- Important point 1
- Important point 2
- Important point 3

### Subtopic 2: Comparison Table

| Feature | Option A | Option B |
|---------|----------|----------|
| Cost | Low | High |
| Quality | Medium | High |

### Key Takeaways
1. First major insight
2. Second major insight
3. Third major insight

---

DOCUMENT TO SUMMARIZE:
{noteText}

Create a comprehensive, well-structured markdown summary following ALL the above guidelines:`;

    await db.collection('ai_prompts').doc('note_summary').set({
        prompt_template: promptTemplate,
        version: '1.0.0',
        description: 'Comprehensive note summarization prompt with markdown formatting',
        last_updated: admin.firestore.FieldValue.serverTimestamp(),
        created_at: admin.firestore.FieldValue.serverTimestamp(),
    });

    console.log('✅ Note summary prompt seeded successfully!');
    console.log('📍 Path: ai_prompts/note_summary');
    console.log('\nYou can edit this prompt in Firebase Console:');
    console.log('https://console.firebase.google.com/project/akeko-b7b96/firestore/data/~2Fai_prompts~2Fnote_summary');

    process.exit(0);
}

// Initialize and run
if (!admin.apps.length) {
    admin.initializeApp();
}

seedPrompt().catch(console.error);
