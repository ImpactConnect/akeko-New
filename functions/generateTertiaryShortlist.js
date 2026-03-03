const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require('firebase-admin');
const { getAIConfig, getPromptTemplate, fillTemplate, callLLMCareer } = require('./utils/aiHandler');

const openaiApiKey = defineSecret("OPENAI_API_KEY");

exports.generateTertiaryShortlist = onCall(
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
            if (assessmentId) {
                const doc = await db.collection('users').doc(userId).collection('career_assessments').doc(assessmentId).get();
                if (doc.exists) assessData = doc.data();
            }

            if (!assessData) throw new HttpsError('not-found', 'Assessment profile not found');

            const aiConfig = await getAIConfig();
            const promptDoc = await getPromptTemplate('tertiary_shortlist_prompt');

            // Map variables
            const join = (list) => Array.isArray(list) ? list.join(', ') : (list || 'None');

            const variables = {
                institution_name: assessData.institution_name || 'Unknown',
                institution_type: assessData.institution_type || 'Unknown',
                current_course: assessData.current_course || 'Unknown',
                current_level: assessData.current_level || 'Unknown',
                cgpa_range: assessData.cgpa_range || 'Unknown',
                core_courses: join(assessData.core_courses),
                enjoyed_courses: join(assessData.enjoyed_courses),
                hated_courses: join(assessData.hated_courses),
                high_grade_courses: join(assessData.high_grade_courses),
                low_grade_courses: join(assessData.low_grade_courses),
                intuitive_topics: join(assessData.intuitive_topics),
                confusing_topics: join(assessData.confusing_topics),

                voluntary_reading: join(assessData.voluntary_reading),
                projects_enjoyed: assessData.projects_enjoyed || 'None',
                curiosity_areas: join(assessData.curiosity_areas),
                problem_type_pref: assessData.problem_type_pref || 'Unknown',

                practical_experiences: join(assessData.practical_experiences),
                tools_used: join(assessData.tools_used),
                hands_on_comfort: assessData.hands_on_comfort || '5',

                known_careers: join(assessData.known_careers),
                considering_vs_unsure: assessData.considering_vs_unsure || 'None',
                pathway_pref: assessData.pathway_pref || 'Unknown',

                theory_vs_practical: assessData.theory_vs_practical || '5',
                structure_pref: assessData.structure_pref || 'Unknown',
                team_pref: assessData.team_pref || 'Unknown',

                access_resources: join(assessData.access_resources),
                financial_ability: assessData.financial_ability || 'Unknown',
                time_availability: assessData.time_availability || 'Unknown',

                upskill_willingness: assessData.upskill_willingness || 'Unknown',
                self_learn_comfort: assessData.self_learn_comfort || 'Unknown',
            };

            const prompt = fillTemplate(promptDoc.template, variables);
            const raw = await callLLMCareer(aiConfig, prompt);

            // Parse JSON response
            let careers = [];
            try {
                // Determine if the output is JSON code block or raw JSON
                let jsonStr = raw;
                if (raw.includes('```json')) {
                    jsonStr = raw.split('```json')[1].split('```')[0].trim();
                } else if (raw.includes('```')) {
                    jsonStr = raw.split('```')[1].split('```')[0].trim();
                }

                const parsed = JSON.parse(jsonStr);

                if (Array.isArray(parsed)) {
                    careers = parsed.map((c) => ({
                        title: c.title || 'Unknown',
                        shortSummary: c.shortSummary || '',
                        score: typeof c.matchScore === 'number' ? c.matchScore : 90,
                        reason_for_fit: c.reason_for_fit || '',
                        skills_to_start: c.skills_to_start || [],
                        certifications: c.certifications || [],
                        risks: c.risks || '',
                        mitigation: c.mitigation || '',
                        category: c.category || 'Specialization'
                    }));
                }
            } catch (_) {
                console.error('JSON Parse failed for tertiary shortlist:', raw);
                throw new HttpsError('internal', 'AI returned invalid format');
            }

            const payload = {
                generated_at: admin.firestore.Timestamp.now(),
                prompt_version: promptDoc.version ?? 1,
                source_model: aiConfig.model,
                careers,
                type: 'tertiary'
            };

            const cacheRef = db.collection('users').doc(userId).collection('career_recommendations').doc('tertiary_shortlist');
            await cacheRef.set(payload, { merge: true });

            if (assessmentId) {
                const sessionRef = db
                    .collection('users')
                    .doc(userId)
                    .collection('career_assessments')
                    .doc(assessmentId)
                    .collection('shortlist_sessions')
                    .doc();
                await sessionRef.set({ ...payload, assessmentId, type: 'tertiary' });
            }
            return payload;
        } catch (error) {
            if (error instanceof HttpsError) throw error;
            console.error('Internal Error:', error);
            throw new HttpsError('internal', 'Tertiary shortlist generation failed');
        }
    }
);
