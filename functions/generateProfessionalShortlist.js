const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require('firebase-admin');
const { getAIConfig, getPromptTemplate, fillTemplate, callLLMCareer } = require('./utils/aiHandler');

const openaiApiKey = defineSecret("OPENAI_API_KEY");

exports.generateProfessionalShortlist = onCall(
    {
        region: "us-central1",
        secrets: [openaiApiKey],
        timeoutSeconds: 120,
    },
    async (request) => {
        try {
            const { userId, assessmentId, force = false } = request.data || {};
            if (!request.auth || request.auth.uid !== userId) {
                throw new HttpsError('unauthenticated', 'Must be authenticated as the owner');
            }

            const db = admin.firestore();
            // Read assessment
            let assessData = null;
            let assessDocId = assessmentId || null;
            if (assessmentId) {
                const doc = await db.collection('users').doc(userId).collection('career_assessments').doc(assessmentId).get();
                if (doc.exists) assessData = doc.data();
            }

            if (!assessData) throw new HttpsError('not-found', 'Assessment profile not found');

            const aiConfig = await getAIConfig();
            // Use successful professional prompt
            const promptDoc = await getPromptTemplate('professional_shortlist_prompt');

            const cacheRef = db.collection('users').doc(userId).collection('career_recommendations').doc('professional_shortlist');
            const cacheDoc = await cacheRef.get();

            if (cacheDoc.exists && !force) {
                const cachedPayload = { ...cacheDoc.data(), generated_at: admin.firestore.Timestamp.now() };
                if (assessDocId) {
                    const sessionRef = db
                        .collection('users')
                        .doc(userId)
                        .collection('career_assessments')
                        .doc(assessDocId)
                        .collection('shortlist_sessions')
                        .doc();
                    await sessionRef.set({ ...cachedPayload, assessmentId: assessDocId, type: 'professional' });
                }
                return cachedPayload;
            }

            const variables = {
                current_job: assessData.job_title || 'Unknown',
                industry_sector: assessData.industry_sector || 'Unknown',
                years_experience: assessData.years_experience || '0',
                qualification_field: assessData.qualification_field || '',
                qualification_level: assessData.qualification_level || '',
                tasks_performed: assessData.tasks_performed || 'Not specified',

                top_skills: (assessData.top_skills || []).join(', '),
                tools_known: assessData.tools_proficient || '',
                soft_skills: (assessData.soft_skills || []).join(', '),

                switch_reasons: (assessData.switch_reasons || []).join(', '),
                pain_points: assessData.pain_points || '',
                success_definition: assessData.success_definition || '',

                target_role: assessData.target_role || 'Undecided',
                target_knowledge: assessData.target_knowledge_level || '1',
                expectations_vs_reality: assessData.expectations_vs_reality || '',
                transition_type_preference: assessData.transition_type_preference || 'Lateral Pivot',
                target_industry: assessData.target_industry || 'Open',
                preferred_company_size: assessData.preferred_company_size || 'Open',
                work_environment_preference: assessData.work_environment_preference || 'Open',

                time_commitment: assessData.time_commitment || 'Open',
                budget_for_training: assessData.budget_for_training || 'Free',
                training_duration_commitment: assessData.training_duration_commitment || 'Flexible',
                willing_to_train: assessData.willing_to_train || 'Yes',
                willing_to_go_back_to_school: assessData.willing_to_go_back_to_school || 'Maybe',
                willing_to_take_online_course: assessData.willing_to_take_online_course || 'Yes',
                learning_style_preference: assessData.learning_style_preference || 'Flexible',

                willing_to_start_entry: assessData.willing_to_start_entry || 'No',
                willing_salary_cut: assessData.willing_salary_cut || 'No',

                remote_preference: assessData.remote_preference || 'Any',
                willing_to_relocate: assessData.willing_to_relocate || 'No',
            };
            const prompt = fillTemplate(promptDoc.template, variables);
            const raw = await callLLMCareer(aiConfig, prompt);

            // Parse JSON response
            let careers = [];
            try {
                // Strip markdown code fences if present
                let jsonStr = raw;
                if (raw.includes('```json')) {
                    jsonStr = raw.split('```json')[1].split('```')[0].trim();
                } else if (raw.includes('```')) {
                    jsonStr = raw.split('```')[1].split('```')[0].trim();
                }

                const parsed = JSON.parse(jsonStr);
                if (Array.isArray(parsed)) {
                    careers = parsed.map((c) => ({
                        title: c.title || c.name || c.career || '',
                        shortSummary: c.shortSummary || c.summary || c.description || '',
                        score: typeof c.score === 'number'
                            ? c.score
                            : (typeof c.matchScore === 'number' ? c.matchScore : null),
                        category: c.category || 'General',
                        entryPath: c.entryPath || '',
                        ...c,
                    }));
                }
            } catch (_) {
                const lines = raw.split('\n').filter(s => s.trim().length > 0);
                careers = lines.slice(0, 8).map(line => ({
                    title: line.replace(/^\d+\.\s*/, '').split(':')[0].trim(),
                    shortSummary: line.includes(':') ? line.split(':')[1].trim() : '',
                    score: 0.85
                }));
            }

            // Normalize scores
            const normalize = (val) => {
                if (typeof val !== 'number' || !isFinite(val)) return null;
                if (val <= 1 && val >= 0) return Math.round(val * 100);
                return Math.max(0, Math.min(100, Math.round(val)));
            };

            careers = careers.map((c, idx) => {
                const n = normalize(c.score);
                const score = n != null ? n : Math.max(0, 100 - idx * 10);
                return { ...c, score };
            });

            careers = careers.slice(0, 8);

            const payload = {
                generated_at: admin.firestore.Timestamp.now(),
                prompt_version: promptDoc.version ?? 1,
                source_model: aiConfig.model,
                careers,
                shortlist_text: raw,
                type: 'professional'
            };

            await cacheRef.set(payload, { merge: true });

            if (assessDocId) {
                const sessionRef = db
                    .collection('users')
                    .doc(userId)
                    .collection('career_assessments')
                    .doc(assessDocId)
                    .collection('shortlist_sessions')
                    .doc();
                await sessionRef.set({ ...payload, assessmentId: assessDocId });
            }
            return payload;
        } catch (error) {
            if (error instanceof HttpsError) throw error;
            await admin.firestore().collection('ai_logs').add({
                function: 'generateProfessionalShortlist',
                error: error.message,
                timestamp: new Date().toISOString(),
                input: request.data || null
            });
            throw new HttpsError('internal', 'Professional shortlist generation failed');
        }
    }
);
