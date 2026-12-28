const functions = require('firebase-functions');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const { verifyBearerToken, isAdminUser } = require('./utils/httpAuthGuard');
const {
  getTutorSettings,
  getTutorTTSSettings,
  loadTutorProviderConfig,
  loadTutorTTSProviderConfig,
  getTutorAIPrompt,
  fillTemplateLoose,
  callLLMProvider,
  synthesizeTTSAndUpload,
  synthesizeYarnGPTTTSAndUpload,
  synthesizeOpenAITTSAndUpload,
} = require('./utils/aiHandler');
const { generateCacheKey, getCachedResponse, setCachedResponse } = require('./tutorCache');

// Declare secrets used by this function
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');
const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const GOOGLE_TTS_API_KEY = defineSecret('GOOGLE_TTS_API_KEY');
const YARNGPT_API_KEY = defineSecret('YARNGPT_API_KEY');

exports.generateTutorResponse = functions.https.onRequest({
  secrets: [GEMINI_API_KEY, OPENAI_API_KEY, GOOGLE_TTS_API_KEY, YARNGPT_API_KEY],
  timeoutSeconds: 120,
  memory: '512MB',
  minInstances: 1,
}, async (req, res) => {
  try {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed' });
    }
    const decoded = await verifyBearerToken(req, res);
    if (!decoded) return;

    const tStart = Date.now();
    const data = req.body || {};
    const { sessionId, text, subject, level, topic, stage, selected_area } = data;
    const requestedUid = data.uid || decoded.uid;

    if (!sessionId) {
      return res.status(400).json({ error: 'uid and sessionId are required' });
    }

    const db = admin.firestore();
    if (requestedUid !== decoded.uid && !(await isAdminUser(decoded, db))) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const uid = requestedUid;
    const sessionRef = db.collection('users').doc(uid).collection('tutor_sessions').doc(sessionId);
    const sessionSnap = await sessionRef.get();
    if (!sessionSnap.exists) {
      return res.status(404).json({ error: 'Session not found' });
    }

    // AI Token System: Centralized credit deduction for Chat
    const { deductActionCredits } = require('./utils/creditHandler');
    try {
      await deductActionCredits(uid, 'tutor_chat');
    } catch (creditErr) {
      // Return 402 Payment Required for resource-exhausted
      if (creditErr.code === 'resource-exhausted') {
        return res.status(402).json({ error: creditErr.message, code: 'resource-exhausted' });
      }
      throw creditErr; // Re-throw other errors
    }

    const session = sessionSnap.data() || {};
    const language = (session.language || req.body?.tts_language || 'en').toString();
    const messagesCol = sessionRef.collection('messages');

    // Tutor content model settings and provider selection
    const tutorSettings = await getTutorSettings();
    const modelCfg = await loadTutorProviderConfig();
    // Log the resolved provider/model for observability (Task 5.7: single consolidated log)
    try {
      await admin
        .firestore()
        .collection('ai_logs')
        .add({
          function: 'generateTutorResponse',
          step: 'init',
          provider: modelCfg?.provider || 'unknown',
          model: modelCfg?.model || 'unknown',
          has_key: !!modelCfg?.apiKey,
          timestamp: new Date().toISOString(),
        });
    } catch (_) { }

    // Build prompt by selecting a template per stage
    const subj = subject || session.subject || '';
    const lvl = level || session.level || '';
    const tpc = topic || session.topic || '';

    let promptId = 'tutor_response_prompt';
    let variables = { subject: subj, level: lvl };
    const currentStage = (stage || '').toString();

    // Check if this session came from exam practice - if so, teach the specific question
    const sessionSource = (session.source || '').toString();
    const sourceQuestion = (session.source_question || '').toString();
    const sourceOptions = session.source_options || [];
    const sourceImageUrl = (session.source_image_url || '').toString();

    if (currentStage === 'init' && (sessionSource === 'exam_practice' || sessionSource === 'notes_practice') && sourceQuestion) {
      // SPECIAL HANDLING: Exam Practice Question Teaching
      // Instead of showing study areas, directly teach the student about the specific question
      promptId = 'tutor_question_teach_prompt';
      variables = {
        subject: subj,
        level: lvl,
        topic: tpc,
        question: sourceQuestion,
        options: sourceOptions.join('\n')
      };

      // Log this special path
      try {
        await admin.firestore().collection('ai_logs').add({
          function: 'generateTutorResponse',
          step: 'exam_practice_question_teach',
          sessionId,
          topic: tpc,
          questionLength: sourceQuestion.length,
          hasImage: !!sourceImageUrl,
          timestamp: new Date().toISOString(),
        });
      } catch (_) { }
    } else if (currentStage === 'init' && (sessionSource === 'syllabus' || data.source === 'syllabus')) {
      // SPECIAL HANDLING: Syllabus Topic Learning Journey
      promptId = 'topic_tutor_prompt';
      const rawObjectives = session.objectives || data.objectives;
      const objectivesStr = Array.isArray(rawObjectives)
        ? rawObjectives.map(o => `• ${o}`).join('\n')
        : (rawObjectives ? String(rawObjectives) : 'Master core syllabus concepts and exam questions');

      variables = {
        exam_type: session.exam || data.exam || 'Official Exam',
        level: lvl || session.level || 'Standard',
        subject: subj,
        module_title: session.module || data.module || 'Core Module',
        topic_title: tpc,
        objectives: objectivesStr,
      };

      try {
        await admin.firestore().collection('ai_logs').add({
          function: 'generateTutorResponse',
          step: 'syllabus_topic_teach',
          sessionId,
          topic: tpc,
          exam: session.exam || data.exam,
          timestamp: new Date().toISOString(),
        });
      } catch (_) { }
    } else if (currentStage === 'init') {
      // Normal topic/note flow - show study areas
      promptId = 'tutor_area_list_prompt';
      variables = { subject: subj, level: lvl, topic: tpc };
    } else if (currentStage === 'area_content') {
      promptId = 'tutor_area_teach_prompt';
      const area = (selected_area || text || '').toString().trim();
      variables = { subject: subj, level: lvl, topic: tpc, area };
    } else if (currentStage === 'el10') {
      promptId = 'tutor_el10_prompt';
      variables = { subject: subj, level: lvl, topic: tpc, answer: (text || '').toString().trim() };
    } else {
      promptId = 'tutor_response_prompt';
      variables = { subject: subj, level: lvl, question: (text || '').toString().trim(), topic: tpc };
    }

    console.log(`[TutorFn] stage=${currentStage} prompt_id=${promptId} source=${sessionSource}`);

    let template = '';
    try {
      const promptDoc = await getTutorAIPrompt(promptId);
      template = typeof promptDoc?.content === 'string' ? promptDoc.content : '';
    } catch (e) {
      // Fallback templates for prompts that might not exist in Firestore yet
      if (promptId === 'topic_tutor_prompt') {
        try {
          const cfgDoc = await admin.firestore().doc('syllabus_ai/config').get();
          const sd = cfgDoc.exists ? (cfgDoc.data() || {}) : {};
          const resolvedTopicPrompt = sd.prompt_templates?.topic_tutor_prompt || sd.topic_tutor_prompt;
          if (resolvedTopicPrompt) {
            template = resolvedTopicPrompt;
          }
        } catch (_) {}
        if (!template) {
          template = `You are an expert, patient, and encouraging AI tutor in Akeko+ guiding a student studying for {{exam_type}} ({{level}}).
The student is currently working on:
- Subject: {{subject}}
- Module: {{module_title}}
- Current Topic: {{topic_title}}
- Key Objectives:
{{objectives}}

PEDAGOGICAL TUTORING RULES:
1. Focus your explanations strictly on the current syllabus topic and official exam scope.
2. Introduce the topic warmly, give an intuitive overview of the core concepts, and begin teaching the first objective step-by-step.
3. Highlight high-yield exam traps, typical pitfalls, and key formulas/definitions that frequently appear in {{exam_type}}.
4. Use Socratic questioning: explain a concise concept, then ask a probing question to test comprehension.
5. Be supportive, warm, and encourage the student's study streak and confidence.`;
        }
      } else if (promptId === 'tutor_question_teach_prompt') {
        template = `You are a friendly and expert tutor helping a student understand a specific exam question they are struggling with.

**Subject:** {{subject}}
**Topic:** {{topic}}
**Level:** {{level}}

**The Question:**
{{question}}

**Answer Options:**
{{options}}

**Your Task:**
The student clicked "Teach Me This Concept" because they need help understanding this question. Please:

1. First, acknowledge the specific question they're working on
2. Identify what concept or skill this question is testing
3. Break down the solution step-by-step, explaining the reasoning at each step
4. Highlight common mistakes students make on this type of question
5. Provide a similar example problem with solution for practice
6. End by asking if they want more practice or have any questions

Be encouraging and patient. Use clear, simple language appropriate for the student's level.`;
        console.log(`[TutorFn] Using fallback template for ${promptId}`);
      } else if (promptId === 'tutor_el10_prompt') {
        template = `You are a friendly tutor who excels at explaining complex topics in simple terms.

**Subject:** {{subject}}
**Topic:** {{topic}}
**Level:** {{level}}

**The student wants you to explain this content like they are 10 years old:**

{{answer}}

**Your Task:**
Please rewrite and simplify the above explanation so that a 10-year-old could understand it:

1. Use very simple words and short sentences
2. Avoid jargon and technical terms - if you must use them, explain them simply
3. Use fun analogies, stories, and real-world examples a child would relate to
4. Break complex ideas into smaller, bite-sized pieces
5. Use emojis occasionally to make it engaging 🎯
6. Keep the core meaning and accuracy intact
7. End with a simple summary in 1-2 sentences

Remember: Simple doesn't mean incomplete. Make it easy to understand while keeping it accurate!`;
        console.log(`[TutorFn] Using fallback template for ${promptId}`);
      } else {
        throw e; // Re-throw for other prompts that should exist
      }
    }

    const finalPrompt = fillTemplateLoose(template, variables);
    console.log(`[TutorFn] template_len=${template.length} preview=${finalPrompt.slice(0, 200).replace(/\n/g, ' ')}`);

    // Debug logging: trace prompt resolution and final prompt payload
    try {
      await admin.firestore().collection('ai_logs').add({
        function: 'generateTutorResponse',
        step: 'prompt_resolved',
        stage: currentStage,
        prompt_id: promptId,
        template_len: template.length,
        has_variables: Object.keys(variables || {}).length > 0,
        preview: finalPrompt.slice(0, 240),
        timestamp: new Date().toISOString(),
      });
    } catch (_) { }

    // OPTIMIZATION: Check cache before expensive LLM call (user-scoped key) if enabled in tutor_ai/settings
    const responseCacheEnabled = tutorSettings?.enable_response_cache !== false;
    const cacheKey = generateCacheKey(uid, subj, lvl, tpc, (text || '').trim(), currentStage);
    const cachedResult = responseCacheEnabled ? await getCachedResponse(cacheKey) : null;
    if (cachedResult) {
      // Cache hit - return immediately
      const tTotal = Date.now() - tStart;
      console.log(`[TutorFn] Cache hit, returning in ${tTotal}ms`);

      // Log cache usage
      try {
        await admin.firestore().collection('ai_logs').add({
          function: 'generateTutorResponse',
          step: 'cache_hit',
          duration_ms: tTotal,
          stage: currentStage,
          cache_key: cacheKey.substring(0, 16),
          timestamp: new Date().toISOString(),
        });
      } catch (_) { }

      // Return cached response immediately (HTTP only, no Firestore write)
      // Frontend will echo this via HTTP, avoiding duplicate messages
      res.status(200).json({ ok: true, reply: cachedResult.reply, voice_url: cachedResult.voiceUrl, cached: true });
      return; // Exit early, no LLM call needed
    }

    let llmText;
    let hadError = false;
    try {
      // Always pass the exact Firestore template-derived prompt; no hardcoded system text
      console.log(`[TutorFn] provider=${modelCfg?.provider} model=${modelCfg?.model}`);

      // OPTIMIZATION: Use conversation history for context-aware responses
      // Prioritize frontend-provided history (faster), fallback to Firestore
      let messagesForLLM = [{ role: 'user', content: finalPrompt }];

      if (promptId === 'tutor_response_prompt') {
        // Check if frontend sent conversation history
        const frontendHistory = data.conversation_history || [];

        if (frontendHistory.length > 0) {
          // Use frontend-provided history (instant, no Firestore read)
          console.log(`[TutorFn] Using ${frontendHistory.length} messages from frontend`);

          const conversationMessages = frontendHistory.map(m => {
            // Normalize role names to OpenAI format
            let role = m.role || 'user';
            if (role === 'ai' || role === 'assistant') {
              role = 'assistant';
            } else if (role === 'student') {
              role = 'user';
            }
            return { role, content: m.content || '' };
          }).filter(m => m.content); // Remove empty messages

          // CONTEXT COHERENCE: Extract study areas from first assistant message
          let studyAreasContext = '';
          for (const msg of conversationMessages) {
            if (msg.role === 'assistant' && msg.content) {
              studyAreasContext = msg.content;
              break;
            }
          }

          // Inject study areas as system instruction
          if (sessionSource === 'syllabus' || data.source === 'syllabus') {
            const rawObjectives = session.objectives || data.objectives;
            const objectivesList = Array.isArray(rawObjectives)
              ? rawObjectives.join('; ')
              : (rawObjectives ? String(rawObjectives) : '');
            conversationMessages.unshift({
              role: 'system',
              content: `SYLLABUS TUTOR CONTEXT:
You are Akeko AI Tutor teaching "${tpc}" from the ${subj} syllabus for ${session.exam || data.exam || 'the examination'}.
Module: ${session.module || data.module || 'Core Module'}
Target Learning Objectives: ${objectivesList}
Help the student thoroughly master these objectives, answer their questions with clear examples, and prepare them to ace their topic mock exam.`
            });
          } else if (studyAreasContext) {
            conversationMessages.unshift({
              role: 'system',
              content: `STUDY SESSION CONTEXT:
You are an AI Tutor continuing a study session. At the start of this session, you listed these study areas for the student:

${studyAreasContext}

IMPORTANT RULES FOR THIS CONVERSATION:
1. Only teach and discuss topics from the study areas you listed above
2. When the student finishes studying one area, suggest the NEXT uncovered area from your list
3. Do NOT introduce new topics that weren't in your original list
4. Keep track of which areas have been discussed based on the conversation
5. If all areas have been covered, congratulate the student and offer to go deeper into any area
6. Always be helpful, encouraging, and stay focused on the listed topics`
            });
          }

          // Prepend conversation awareness instruction to the prompt
          const contextAwarePrompt = `CONVERSATION CONTINUITY INSTRUCTIONS:
This is a continuation of an ongoing conversation. You MUST:
1. Make SPECIFIC references to previous points - say things like "Remember when I explained [specific concept from chat history]? Let me expand on that..." or "Earlier I mentioned [X], now here's why that matters..."
2. Quote or paraphrase specific things you said before, not just generic transitions
3. Avoid generic phrases like "Building on what we covered..." - instead be specific about WHAT was covered
4. If the student asked something before, reference it: "You asked about [topic] earlier - let me connect that here..."
5. Show deep understanding of the conversation flow by recalling key points naturally
6. Do NOT re-explain concepts already covered unless the student asks for clarification

${finalPrompt}`;

          messagesForLLM = [
            ...conversationMessages,
            { role: 'user', content: contextAwarePrompt }
          ];
        } else {
          // Fallback: Fetch from Firestore (slower but works)
          console.log(`[TutorFn] No frontend history, fetching from Firestore`);
          try {
            const historySnap = await messagesCol
              .orderBy('createdAt', 'desc')
              .limit(10)
              .get();

            const conversationHistory = [];
            let imageAnalysisContext = ''; // Store OCR/image analysis content

            historySnap.forEach(doc => {
              const d = doc.data();
              const role = d.role || d.sender || 'user';
              const content = d.content || '';
              const msgType = d.type || '';

              // Map roles to OpenAI format
              let mappedRole = role;
              if (role === 'ai' || role === 'assistant') {
                mappedRole = 'assistant';
              } else if (role === 'student' || role === 'user') {
                mappedRole = 'user';
              } else if (role === 'system') {
                mappedRole = 'system';
              }

              // Include system messages with OCR content as context
              if (mappedRole === 'system' && msgType === 'ocr' && content) {
                imageAnalysisContext = content; // Store for context injection
              }

              // Only include conversation messages (user/assistant)
              if (content && (mappedRole === 'user' || mappedRole === 'assistant')) {
                conversationHistory.unshift({ role: mappedRole, content });
              }
            });

            // If we have image analysis context, prepend it as a system message
            if (imageAnalysisContext) {
              conversationHistory.unshift({
                role: 'system',
                content: `The student has uploaded an image. Here is the analyzed content from the image that you should use as the basis for all your responses:\n\n${imageAnalysisContext}\n\nIMPORTANT: Only explain concepts that are present in the above image content. Do not make up or add topics that are not in the image.`
              });
            }

            // CONTEXT COHERENCE: Extract study areas from first assistant message
            // This ensures AI sticks to the original study areas listed
            let studyAreasContext = '';
            for (const msg of conversationHistory) {
              if (msg.role === 'assistant' && msg.content) {
                // First assistant message typically contains the study areas list
                studyAreasContext = msg.content;
                break;
              }
            }

            // Inject study areas as system instruction (not just history)
            if (studyAreasContext && !imageAnalysisContext) {
              // Only inject for subject/note study (not image analysis which has its own context)
              conversationHistory.unshift({
                role: 'system',
                content: `STUDY SESSION CONTEXT:
You are an AI Tutor continuing a study session. At the start of this session, you listed these study areas for the student:

${studyAreasContext}

IMPORTANT RULES FOR THIS CONVERSATION:
1. Only teach and discuss topics from the study areas you listed above
2. When the student finishes studying one area, suggest the NEXT uncovered area from your list
3. Do NOT introduce new topics that weren't in your original list
4. Keep track of which areas have been discussed based on the conversation
5. If all areas have been covered, congratulate the student and offer to go deeper into any area
6. Always be helpful, encouraging, and stay focused on the listed topics`
              });
            }

            if (conversationHistory.length > 0) {
              const contextAwarePrompt = `CONVERSATION CONTINUITY INSTRUCTIONS:
This is a continuation of an ongoing conversation. You MUST:
1. Make SPECIFIC references to previous points - say things like "Remember when I explained [specific concept from chat history]? Let me expand on that..." or "Earlier I mentioned [X], now here's why that matters..."
2. Quote or paraphrase specific things you said before, not just generic transitions
3. Avoid generic phrases like "Building on what we covered..." - instead be specific about WHAT was covered
4. If the student asked something before, reference it: "You asked about [topic] earlier - let me connect that here..."
5. Show deep understanding of the conversation flow by recalling key points naturally
6. Do NOT re-explain concepts already covered unless the student asks for clarification

${finalPrompt}`;

              messagesForLLM = [
                ...conversationHistory,
                { role: 'user', content: contextAwarePrompt }
              ];
            }
          } catch (e) {
            console.error('Error fetching history from Firestore:', e);
            // Continue with single message
          }
        }

        console.log(`[TutorFn] Sending ${messagesForLLM.length} messages to LLM`);
      }

      const tLLMStart = Date.now();
      // Enforce strict timeout for LLM call to avoid UI spinner ending without a message
      
      // VISION SUPPORT: If teaching exam practice question with image, use vision-capable format
      if (promptId === 'tutor_question_teach_prompt' && sourceImageUrl) {
        console.log(`[TutorFn] Using vision model for exam practice question with image`);
        
        // Use OpenAI for vision (Gemini vision support can be added later)
        const { OpenAI } = require('openai');
        const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
        
        const visionMessages = [
          { role: 'system', content: 'You are a friendly and expert tutor helping students understand exam questions.' },
          {
            role: 'user',
            content: [
              { type: 'text', text: finalPrompt },
              { type: 'image_url', image_url: { url: sourceImageUrl, detail: 'high' } }
            ]
          }
        ];
        
        const completion = await openai.chat.completions.create({
          model: 'gpt-4o',
          messages: visionMessages,
          max_tokens: 1000,
          temperature: 0.7,
        });
        
        llmText = completion.choices[0]?.message?.content || '';
        
        try {
          await admin.firestore().collection('ai_logs').add({
            function: 'generateTutorResponse',
            step: 'vision_model_used',
            model: 'gpt-4o',
            imageUrl: sourceImageUrl.substring(0, 50),
            timestamp: new Date().toISOString(),
          });
        } catch (_) { }
      } else {
        // Normal text-only LLM call
        llmText = await Promise.race([
          callLLMProvider(modelCfg, messagesForLLM),
          new Promise((_, reject) => setTimeout(() => reject(new Error('LLM call timeout after 55000ms')), 55000)),
        ]);
      }
      
      const tLLMDur = Date.now() - tLLMStart;
      try {
        await admin.firestore().collection('ai_logs').add({
          function: 'generateTutorResponse',
          step: 'LLM_call_duration',
          duration_ms: tLLMDur,
          provider: modelCfg?.provider || 'unknown',
          model: modelCfg?.model || 'unknown',
          prompt_id: promptId,
          stage: currentStage,
          timestamp: new Date().toISOString(),
        });
      } catch (_) { }
      try {
        await admin
          .firestore()
          .collection('ai_logs')
          .add({
            function: 'generateTutorResponse',
            step: 'LLM_call_success',
            provider: modelCfg?.provider || 'unknown',
            model: modelCfg?.model || 'unknown',
            prompt_id: promptId,
            stage: currentStage,
            timestamp: new Date().toISOString(),
          });
      } catch (_) { }
    } catch (e) {
      // Fallback: try next provider if defined from tutor_ai settings (supports both fallback_provider & fallbackProviderOrder)
      const fallbacks = Array.isArray(tutorSettings?.fallbackProviderOrder) && tutorSettings.fallbackProviderOrder.length > 0
        ? tutorSettings.fallbackProviderOrder
        : (tutorSettings?.fallback_provider && tutorSettings.fallback_provider !== 'none'
            ? [String(tutorSettings.fallback_provider)]
            : []);
      const current = modelCfg.provider || 'openai';
      const nextProviders = fallbacks.filter((p) => p !== current);
      let success = false;
      for (const pid of nextProviders) {
        try {
          const altModelCfg = await loadTutorProviderConfig(pid);
          llmText = await callLLMProvider(altModelCfg, messagesForLLM || finalPrompt);
          success = true;
          try {
            await admin
              .firestore()
              .collection('ai_logs')
              .add({
                function: 'generateTutorResponse',
                step: 'LLM_fallback_success',
                provider: altModelCfg?.provider || pid,
                model: altModelCfg?.model || 'unknown',
                error: e.message,
                timestamp: new Date().toISOString(),
              });
          } catch (_) { }
          break;
        } catch (_) {
          // continue
        }
      }
      if (!success) {
        await db.collection('ai_logs').add({ function: 'generateTutorResponse', step: 'LLM', error: e.message, timestamp: new Date().toISOString() });
        llmText = 'I’m having trouble generating a response right now. Please try again in a moment.';
        hadError = true;
      }
    }

    // Guard: return a friendly fallback when LLM result is empty
    if (!llmText || !llmText.toString().trim()) {
      try {
        const errDoc = await getTutorAIPrompt('error_prompt');
        const fallbackText = (errDoc?.content || '').trim();
        llmText = fallbackText || 'Sorry, I could not load study areas right now. Please try again.';
      } catch (_) {
        llmText = 'Sorry, I could not load study areas right now. Please try again.';
      }
      hadError = true;
      try {
        await admin.firestore().collection('ai_logs').add({
          function: 'generateTutorResponse',
          step: 'empty_llm_fallback',
          stage: currentStage,
          prompt_id: promptId,
          timestamp: new Date().toISOString(),
        });
      } catch (_) { }
    }

    // Enforce output format for 'init' stage per Firestore prompt without altering list content
    if (currentStage === 'init' && typeof llmText === 'string') {
      const introLine = 'For the topic you selected at your level, here are the key study areas you should focus on:';

      // Remove legacy guidance line if present
      llmText = llmText.replace(/\s*Reply with the number or name of an area to start, or type a different area not listed\.?\s*/i, '').trim();

      // Prepend intro if missing
      const hasIntro = llmText.toLowerCase().includes(introLine.toLowerCase());
      if (!hasIntro) {
        llmText = `${introLine}\n\n${llmText}`.trim();
      }

      // NOTE: Removed hardcoded closingLine - the Firestore prompt already includes
      // "Let me know if you want explanations for any of these areas."
    }

    // Ensure the LLM output follows the Firestore prompt format exactly.
    // Removed TTS generation from response path - now runs in background
    // See background TTS generation below (after HTTP response)
    const voiceUrl = null; // TTS will be generated in background, not blocking response

    // OPTIMIZATION: Return HTTP response IMMEDIATELY, then save to Firestore in background
    // This reduces latency by ~100-200ms (Firestore write time)
    const tTotal = Date.now() - tStart;

    // Send response to client first (HTTP only, no Firestore write to avoid duplicates)
    // Frontend will echo this and write to Firestore, preventing double messages
    res.status(200).json({ ok: true, text: llmText, reply: llmText, voice_url: voiceUrl });

    // Background: Only cache and log (no Firestore message write)
    Promise.all([
      admin.firestore().collection('ai_logs').add({
        function: 'generateTutorResponse',
        step: 'function_total_duration',
        duration_ms: tTotal,
        stage: currentStage,
        prompt_id: promptId,
        timestamp: new Date().toISOString(),
      }).catch(() => { }),
      // OPTIMIZATION: Cache the response for future queries
      setCachedResponse(cacheKey, llmText, voiceUrl, currentStage),
    ]).catch(err => {
      console.error('Background cache/log error:', err);
    });

    // OPTIMIZATION 2 (Strategy 2): Background TTS Pre-generation
    // Generate TTS in the background and update cache with the audio URL when complete
    if (llmText && llmText.length > 10 && llmText.length < 5000) {
      const https = require('https');
      const ttsPayload = JSON.stringify({
        uid,
        sessionId,
        text: llmText.substring(0, 4000), // Limit to 4000 chars
        language: language || 'en-US'
      });

      const projectId = process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID || 'akeko-b7b96';
      const region = process.env.FUNCTION_REGION || 'us-central1';
      const ttsOptions = {
        hostname: `${region}-${projectId}.cloudfunctions.net`,
        port: 443,
        path: '/generateTTS',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(ttsPayload)
        }
      };

      const ttsReq = https.request(ttsOptions, (resStream) => {
        let respData = '';
        resStream.on('data', chunk => { respData += chunk; });
        resStream.on('end', async () => {
          try {
            if (respData) {
              const parsed = JSON.parse(respData);
              const generatedVoiceUrl = parsed.voice_url || parsed.audio_url || parsed.voiceUrl;
              if (generatedVoiceUrl && cacheKey) {
                console.log(`[TutorResponse] TTS pre-generated: ${generatedVoiceUrl.substring(0, 40)}..., updating cache`);
                await setCachedResponse(cacheKey, llmText, generatedVoiceUrl, currentStage);
              }
            }
          } catch (e) {
            console.warn('[TutorResponse] Failed to parse background TTS response:', e.message);
          }
        });
      });
      ttsReq.on('error', (err) => {
        console.warn('[TutorResponse] Background TTS error:', err.message);
      });
      ttsReq.write(ttsPayload);
      ttsReq.end();
      console.log('[TutorResponse] Background TTS generation triggered');
    }

    // Note: We don't return here because we already sent the response above
  } catch (err) {
    console.error('generateTutorResponse error:', err);
    return res.status(500).json({ error: err.message || 'Internal error' });
  }
});