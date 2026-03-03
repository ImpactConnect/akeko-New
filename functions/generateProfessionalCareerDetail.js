const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require('firebase-admin');
const { getAIConfig, getPromptTemplate, fillTemplate, callLLMCareer } = require('./utils/aiHandler');

const openaiApiKey = defineSecret("OPENAI_API_KEY");

exports.generateProfessionalCareerDetail = onCall(
    {
        region: "us-central1",
        secrets: [openaiApiKey],
        timeoutSeconds: 120,
    },
    async (request) => {
        try {
            const { userId, assessmentId, careerTitle, force = false } = request.data || {};
            if (!request.auth || request.auth.uid !== userId) {
                throw new HttpsError('unauthenticated', 'Must be authenticated');
            }
            if (!careerTitle) throw new HttpsError('invalid-argument', 'careerTitle is required');

            const db = admin.firestore();

            // Check cache first (optional, standard pattern)
            const safeTitle = careerTitle.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
            const cacheRef = db
                .collection('users')
                .doc(userId)
                .collection('career_assessments')
                .doc(assessmentId)
                .collection('career_details')
                .doc(safeTitle);

            const cacheDoc = await cacheRef.get();
            if (cacheDoc.exists && !force) {
                return cacheDoc.data();
            }

            // Fetch Assessment Profile
            const doc = await db.collection('users').doc(userId).collection('career_assessments').doc(assessmentId).get();
            if (!doc.exists) throw new HttpsError('not-found', 'Assessment not found');
            const assessData = doc.data();

            const aiConfig = await getAIConfig();
            const promptDoc = await getPromptTemplate('professional_detail_prompt');

            const variables = {
                career_title: careerTitle,
                current_job: assessData.job_title || 'Professional',
                years_experience: assessData.years_experience || '',
                industry_sector: assessData.industry_sector || '',
                top_skills: (assessData.top_skills || []).join(', '),
                preferred_company_size: assessData.preferred_company_size || 'Flexible',
                work_environment_preference: assessData.work_environment_preference || 'Flexible',

                time_commitment: assessData.time_commitment || 'Flexible',
                training_duration_commitment: assessData.training_duration_commitment || 'Flexible',
                willing_to_train: assessData.willing_to_train || 'Yes',
                willing_to_go_back_to_school: assessData.willing_to_go_back_to_school || 'Maybe',
                willing_to_take_online_course: assessData.willing_to_take_online_course || 'Yes',
                learning_style_preference: assessData.learning_style_preference || 'Flexible',
                budget_for_training: assessData.budget_for_training || 'Free',

                willing_salary_cut: assessData.willing_salary_cut || 'No',
            };

            const prompt = fillTemplate(promptDoc.template, variables);
            const raw = await callLLMCareer(aiConfig, prompt);

            let result = {};
            try {
                result = JSON.parse(raw);
            } catch (_) {
                // Fallback weak parsing if JSON fails
                result = { roadmap_phases: [], raw_text: raw };
            }

            const payload = {
                id: safeTitle,
                careerTitle,
                generated_at: admin.firestore.Timestamp.now(),
                ...result,
                type: 'professional'
            };

            await cacheRef.set(payload);

            return payload;

        } catch (error) {
            console.error('generateProfessionalCareerDetail Error:', error);
            if (error instanceof HttpsError) throw error;
            throw new HttpsError('internal', error.message);
        }
    }
);
