const functions = require('firebase-functions');
const admin = require('firebase-admin');

exports.seedResumePrompts = functions.https.onRequest(async (req, res) => {
  try {
    const db = admin.firestore();
    const prompts = [
      {
        id: 'generate_resume_v1',
        template: `You are a resume generator.\nReturn JSON with keys: summary, experience (array), education (array), skills (array).\nUse the following inputs.\nTitle: {{title}}\nTargetRoles: {{targetRoles}}\nSummary: {{summary}}\nEducation: {{education}}\nExperience: {{experience}}\nSkills: {{skills}}\nRespond ONLY with minified JSON.`,
      },
      {
        id: 'ats_score_v1',
        template: `Score this resume for ATS matching (0-100). Return {"score": number}.\nTargetRoles: {{targetRoles}}\nSummary: {{summary}}\nEducation: {{education}}\nExperience: {{experience}}\nSkills: {{skills}}`,
      },
      {
        id: 'rewrite_experience_v1',
        template: `You are an expert resume editor. Rewrite the responsibility and achievements to be ATS-friendly, quantified, and action-oriented.\nInputs:\nText: {{text}}\nJobTitle: {{jobTitle}}\nCompany: {{company}}\nTargetTitles: {{targetTitles}}\nIndustryKeywords: {{industryKeywords}}\nRequirements: {{requirements}}\nLevel: {{level}}\nInstructions:\n- Use strong verbs and metrics (numbers, percentages).\n- Highlight impact and scope relevant to target roles.\n- Insert relevant keywords naturally.\nReturn JSON: {"bullets": ["...","..."]}. Respond ONLY with minified JSON.`,
      },
      {
        id: 'rewrite_skills_v1',
        template: `You are an expert resume editor. Rephrase skills to reflect proficiency and context for target roles.\nInputs:\nText: {{text}}\nTargetTitles: {{targetTitles}}\nIndustryKeywords: {{industryKeywords}}\nLevel: {{level}}\nInstructions:\n- Group by category (technical, tools, soft).\n- Add proficiency levels and brief context (how used).\nReturn JSON: {"skills": [{"name":"","category":"","proficiency":"","context":""}...]}. Respond ONLY with minified JSON.`,
      },
      {
        id: 'optimize_existing_resume_v1',
        template: `You are a resume optimization engine. Given existing resume text and target preferences, output a tailored resume in JSON.\nInputs:\nExistingText: {{existingText}}\nTargetTitles: {{targetTitles}}\nIndustryKeywords: {{industryKeywords}}\nRequirements: {{requirements}}\nLevel: {{level}}\nTemplate: {{template}}\nOutput JSON keys: summary, experience (array of {title, company, start, end, bullets}), education (array), skills (grouped), certifications (array). Ensure ATS-friendly phrasing and relevant keywords. Respond ONLY with minified JSON.`,
      },
      {
        id: 'improve_section_for_ats_v1',
        template: `Improve the given resume section for ATS with keywords and clarity.\nInputs:\nSectionName: {{sectionName}}\nText: {{text}}\nTargetTitles: {{targetTitles}}\nIndustryKeywords: {{industryKeywords}}\nRequirements: {{requirements}}\nOutput: {"text":"improved text","notes":["keyword suggestion", "formatting hint"]}. Respond ONLY with minified JSON.`,
      },
      {
        id: 'generate_cover_letter_v1',
        template: `Write a concise, compelling cover letter tailored to the target role using resume data.\nInputs:\nSummary: {{summary}}\nExperience: {{experience}}\nSkills: {{skills}}\nTargetTitles: {{targetTitles}}\nIndustryKeywords: {{industryKeywords}}\nRequirements: {{requirements}}\nLevel: {{level}}\nOutput: {"coverLetter":"..."}. Respond ONLY with minified JSON.`,
      },
      {
        id: 'optimized_content_v1',
        template: `You are an expert resume writer. Using the provided experiences, education, skills, achievements, and ordering preferences, produce a tailored resume optimized for the specified job title, industry, requirements, and level.\nInputs:\nExperiences: {{experiences}}\nEducation: {{education}}\nSkills: {{skills}}\nAchievements: {{achievements}}\nOrder: {{order}}\nJobTitle: {{jobTitle}}\nIndustry: {{industry}}\nRequirements: {{requirements}}\nLevel: {{level}}\nOutput JSON keys: summary, experience (array of bullets), education (array), skills (grouped), certifications (array), ordering notes if any. Respond ONLY with minified JSON.`,
      },
      {
        id: 'optimize_resume_on_submit_v1',
        template: `You are a professional resume writer. Your goal is to rewrite the user's resume to perfectly match the target job requirements while maintaining truthfulness.\n\nTARGET JOB:\nTitle: {{targetTitles}}\nIndustry: {{industryKeywords}}\nLevel: {{level}}\nRequirements: {{requirements}}\n\nCURRENT RESUME DATA:\nSummary: {{summary}}\nExperience: {{experience}}\nSkills: {{skills}}\n\nINSTRUCTIONS:\n1. Rewrite the "Summary" to be a powerful elevator pitch for the target role.\n2. Rewrite each "Experience" entry. Focus on achievements and impact. Use strong action verbs. Quantify where possible. Align with target requirements.\n3. Reorganize and refine "Skills". Group them logically (Technical, Soft, Tools, etc.). Prioritize skills relevant to the target job.\n4. Return the result as a JSON object with the exact same structure as the input, but with optimized content.\n\nOUTPUT JSON STRUCTURE:\n{\n  "summary": "...",\n  "experience": [ { "title": "...", "company": "...", "start": "...", "end": "...", "responsibilities": "...", "achievements": "...", "metrics": "..." } ],\n  "skills": { "technical": [...], "soft": [...], "languages": [...] }\n}\n\nRespond ONLY with valid minified JSON. Do not include markdown formatting.`,
      },
    ];

    for (const p of prompts) {
      await db.doc(`resume_ai/ai_prompts/items/${p.id}`).set({
        id: p.id,
        template: p.template,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
    }
    return res.status(200).json({ ok: true, count: prompts.length });
  } catch (err) {
    console.error('[seedResumePrompts] Error', err);
    return res.status(500).json({ error: String(err && err.message || err) });
  }
});