# Akeko+ AI Syllabus & Learning Journey — Development & Implementation Plan

---

## 1. Executive Summary & Architecture Vision

The **AI Syllabus / Curriculum Generator & Learning Journey** is a flagship feature for Akeko+ designed to transform unstructured study into a goal-oriented, personalized roadmap for exams like **JAMB, WAEC, NECO, POST-UTME, GCE, IGCSE**, and **University/Polytechnic courses**.

### Core Architecture Pillars:
1. **Zero New AI Engines**: Reuses the established AI infrastructure (`functions/utils/aiHandler.js` and `smartLearningAI.js`) that currently powers the AI Tutor. The engine automatically inherits the admin's active provider (Google Gemini, OpenAI, DeepSeek, or OpenRouter).
2. **Zero Hardcoded Settings**: All system prompts, temperature thresholds, model strings, token limits, supported exam types, question quantities, and pass marks are strictly loaded from Firestore and managed via the Admin Panel.
3. **Deep Integration with Existing Features**:
   - Direct one-tap launch into [ai_tutor_chat_page.dart](file:///mnt/newvolume/akeko_app/lib/screens/tutoring/ai_tutor_chat_page.dart) and [voice_tutor_page.dart](file:///mnt/newvolume/akeko_app/lib/screens/tutoring/voice_tutor_page.dart) with prepopulated syllabus context.
   - Topic-specific mock tests powered by existing exam question engines (`examGenerateQuestions` and the past question database).
4. **Home Feed Quick Action**: Seamless one-tap discovery placed in the 3x2 Quick Actions grid on the user's home screen.
5. **App Theme Alignment**: Matches Akeko+'s established clean LinkedIn-style theme (Primary Blue `#0A66C2`, Inter typography, light/dark mode support).

---

## 2. Zero-Hardcode Admin Configuration Schema

All settings are stored in Cloud Firestore under `syllabus_ai/` and managed through the Admin Panel.

### Firestore Configuration Structure
```
syllabus_ai/
  ├── config/
  │     ├── general: {
  │     │     active_provider: "google",              // "google" | "openai" | "deepseek" | "openrouter"
  │     │     model: "gemini-2.5-flash",              // Configurable per provider
  │     │     temperature: 0.5,                       // 0.0 - 1.0
  │     │     max_tokens: 3500,                       // Response length cap
  │     │     supported_exams: [                      // Admin can add/remove exams at will
  │     │       "JAMB", "WAEC", "NECO", "POST-UTME", 
  │     │       "GCE", "IGCSE", "SAT", "University / Custom"
  │     │     ],
  │     │     default_mock_questions_count: 10,       // Questions per topic quiz
  │     │     pass_mark_percentage: 70,               // Score to mark topic as "Mastered"
  │     │     enable_document_ocr: true,              // Feature toggle for syllabus photo/PDF upload
  │     │     enable_voice_tutor_shortcut: true,      // Feature toggle for voice tutor launch
  │     │     updated_at: Timestamp,
  │     │     updated_by: "admin_uid"
  │     │   }
  │     └── prompt_templates: {
  │           generate_syllabus: "...",               // Template with {{exam_type}}, {{level}}, {{subject}}, etc.
  │           topic_tutor_prompt: "...",              // Injected into AI Tutor when launching from a topic
  │           generate_topic_quiz: "..."              // Fallback quiz prompt for topics without bank questions
  │         }
  └── user_syllabuses/ {syllabusId}                  // User generated roadmaps
        ├── userId: String
        ├── examType: String
        ├── level: String
        ├── subject: String
        ├── targetExamDate: Timestamp?
        ├── totalTopics: int
        ├── masteredTopics: int
        ├── status: "active" | "completed" | "archived"
        ├── createdAt: Timestamp
        └── modules/ {moduleId}
              ├── title: String
              ├── order: int
              ├── estimatedHours: int
              └── topics/ {topicId}
                    ├── title: String
                    ├── order: int
                    ├── isHighYield: bool
                    ├── highYieldNote: String?
                    ├── objectives: List<String>
                    ├── status: "locked" | "ready" | "in_progress" | "mastered" | "needs_revision"
                    ├── mockScore: int?
                    ├── lastStudiedAt: Timestamp?
```

---

## 3. Detailed UI Design Specifications (Matching App Theme)

All screens adhere to [app_theme.dart](file:///mnt/newvolume/akeko_app/lib/theme/app_theme.dart) (`AppColors.primaryBlue #0A66C2`, `AppColors.white`, GoogleFonts `Inter`, 8–10px border radius).

### Screen 1: Quick Action Item (Home Feed)
* **File Location**: [lib/widgets/home/quick_actions_grid.dart](file:///mnt/newvolume/akeko_app/lib/widgets/home/quick_actions_grid.dart)
* **Design & Layout**:
  - Container card: Rounded rectangle (10px radius), border `1px solid Color(0xFFE2E8F0)` (dark: `Color(0xFF334155)`).
  - Background: `isDark ? AppColors.cardDark : Colors.white`.
  - Icon: `Icons.account_tree_rounded` inside a 40x40 circle with blue gradient `[#0A66C2, #004182]`.
  - Label: `"AI Syllabus\nJourney"` (Inter, 12px, font weight 600, color: `isDark ? Colors.white : AppColors.black`).
  - Subtitle: `"Exam prep"` (Inter, 10px, color: `AppColors.gray`).
  - On Tap: Checks if the user already has active syllabuses; if yes, navigates to the Journey view; otherwise opens the Generator Wizard.

---

### Screen 2: Syllabus Generator Wizard (`SyllabusWizardScreen`)
* **Scaffold**: Clean background, back button, Step progress bar (`1 of 3: Target Exam`, `2 of 3: Subject & Timeline`, `3 of 3: Preferences`).
* **Step 1 — Target Standard & Level**:
  - Heading: `"What are you preparing for?"`
  - Dynamic Choice Chips (populated from `syllabus_ai/config/general/supported_exams`):
    - Selected: Fill `#0A66C2`, text `#FFFFFF`, elevation 2.
    - Unselected: Fill `#F8F9FA` (dark: `#1E293B`), text `#64748B`, border `#E2E8F0`.
  - Level Selector Dropdown: Junior Secondary, Senior Secondary, Undergraduate, Professional.
* **Step 2 — Subject & Target Timeline**:
  - Subject input field with auto-suggest chips (e.g. *Mathematics, Physics, English, Chemistry, Government*).
  - Target Exam Date Picker: Date card displaying remaining days (*e.g., "📅 Target: April 18, 2026 (42 days left)"*).
  - Study Availability Slider: 2 hrs/week to 20 hrs/week with dynamic pace preview (*e.g., "~45 mins/day"*).
  - Optional Attachment Card: *"Have a school Scheme of Work or Syllabus handout? Snap a photo or upload PDF"* (with camera/file picker).
* **Step 3 — Action & Generation State**:
  - Primary Button: `"Generate AI Syllabus"` (Full-width, 48px height, rounded 10px, background `#0A66C2`).
  - Loading State: Shimmer progress indicator with educational status tips:
    - *"Analyzing JAMB historical question weighting..."*
    - *"Organizing topics into progressive difficulty modules..."*
    - *"Attaching learning objectives and revision checkpoints..."*

---

### Screen 3: Syllabus Preview & Customization (`SyllabusPreviewScreen`)
* **Header**: Subject title, exam badge, total estimated hours, and topic count badge.
* **Module Breakdown (Accordion Cards)**:
  - Card with light elevation and `#0A66C2` left accent stripe.
  - Module title (e.g., *"Module 1: Mechanics & Properties of Matter"*).
  - Topic List with checkboxes:
    - Students can uncheck topics they have already mastered to trim the journey.
    - `🔥 High-Yield` badge for frequent exam topics (Orange pill with flame icon).
    - Objective preview expander.
* **Bottom Persistent Bar**:
  - Summary: `e.g. "4 Modules • 24 Topics • Est. 18 Hours"`.
  - Full-width CTA button: `"Start Learning Journey"` (Saves to Firestore and redirects to Roadmap).

---

### Screen 4: Learning Journey Visual Roadmap Screen (`SyllabusJourneyScreen`)
* **Hero Overview Card**:
  - Background: Gradient card (`#0A66C2` to `#004182`), white text.
  - Left column: Subject name, Exam badge, Days to exam countdown chip.
  - Right column: Circular progress indicator displaying `% Mastered` and topic count (*"14/28 Completed"*).
  - Bottom strip: Current study streak counter (*"🔥 4-day streak"*).
* **The Visual Pathway**:
  - Vertical node trail connected by dashed/solid track lines.
  - **Topic Node States**:
    - 🔒 **Locked**: Grey border (`#CBD5E1`), lock icon, disabled tap.
    - ⚡ **Current Focus**: Glowing blue pulsing border (`#0A66C2`), *"Start Here"* floating banner.
    - ✅ **Mastered**: Vibrant green checkmark (`#10B981`), score chip showing last mock score (*"92%"*).
    - ⚠️ **Needs Revision**: Amber warning border (`#F59E0B`), tag: *"Review needed"*.
  - Tap interaction: Triggers the **Topic Action Sheet**.

---

### Screen 5: Topic Hub Action Sheet (`TopicActionBottomSheet`)
* **Presentation**: Rounded modal bottom sheet (top corners 20px radius).
* **Header**: Topic title, High-Yield indicator, module tag.
* **Learning Objectives Box**: Light grey card (`#F8F9FA` / `#1E293B`) with bullet points of exact syllabus requirements.
* **Action Buttons**:
  1. 🤖 **"Study with AI Tutor"** (Elevated button, `#0A66C2`, 46px height): Directly launches `AITutorChatPage` with syllabus context.
  2. 🎙️ **"Voice Tutor Session"** (Outlined button with microphone icon): Launches `VoiceTutorPage` for hands-free study.
  3. 📝 **"Quick Notes & Cheat Sheet"** (Secondary button): Shows high-yield formulas and definitions.
  4. 🏆 **"Take Topic Mock Exam"** (Elevated green button `#059669` or Outlined): Launches a 10-question timed past-question quiz.

---

### Screen 6: Topic Mock Exam & Result Feedback Screen
* **Question Interface**: Inherits Akeko's battle-tested [exam_question_page.dart](file:///mnt/newvolume/akeko_app/lib/screens/exam_prep/exam_question_page.dart).
* **Completion Modal**:
  - Score circle (*e.g., "8 / 10 (80%)"*).
  - If $\ge$ Admin Pass Mark (70%):
    - Confetti animation, *"Topic Mastered!"* banner.
    - Updates topic status to `Mastered` and unlocks the subsequent topic node on the roadmap.
  - If $<$ Admin Pass Mark:
    - Encouraging banner: *"Needs a little more practice"*.
    - Node flagged with `Needs Revision`.
    - One-click button: *"Ask AI Tutor to Explain My Mistakes"*.

---

### Screen 7: Admin Panel Syllabus AI Settings (`SyllabusAISettingsView`)
* **Navigation**: Integrated into [admin_dashboard.dart](file:///mnt/newvolume/akeko_app/lib/admin/admin_dashboard.dart) Navigation Rail (`Icons.auto_stories_rounded`, *"Syllabus AI"*).
* **Tab 1: Model & Provider**:
  - Active provider dropdown (`Google Gemini`, `OpenAI`, `DeepSeek`, `OpenRouter`).
  - Model name input field (e.g. `gemini-2.5-flash`, `gpt-4o-mini`).
  - Temperature slider (0.0 – 1.0) and Max Tokens input.
* **Tab 2: System Prompts**:
  - Multiline code editors for `generate_syllabus` prompt, `topic_tutor` prompt, and `quiz_generation` prompt.
  - Variable placeholders documentation: `{{exam_type}}`, `{{level}}`, `{{subject}}`, `{{target_date}}`, `{{hours}}`.
* **Tab 3: Exams & Rules**:
  - Exam tags editor (Chip input to add/remove exams like JAMB, WAEC, NECO, etc.).
  - Default mock questions slider (5 to 25 questions).
  - Topic pass mark percentage slider (50% to 90%, default 70%).
  - Feature toggles: Enable Document OCR upload, Enable Voice Tutor direct launch.
  - Save button with floating success snackbar.

---

## 4. Phase-by-Phase Implementation Roadmap

```mermaid
graph TD
    subgraph Phase 1
        A1[Create Admin Syllabus AI Settings Screen] --> A2[Connect Admin to Firestore syllabus_ai/config]
        A2 --> A3[Create Cloud Function generateSyllabus using aiHandler.js]
    end
    subgraph Phase 2
        B1[Define Dart Models: Syllabus, Module, Topic] --> B2[Create SyllabusService Firestore CRUD]
        B2 --> B3[Add Quick Action Button to Homepage Grid]
    end
    subgraph Phase 3
        C1[Build SyllabusWizardScreen 3-step intake] --> C2[Build SyllabusPreviewScreen with customizer]
        C2 --> C3[Integrate OCR for Scheme of Work uploads]
    end
    subgraph Phase 4
        D1[Build SyllabusJourneyScreen roadmap trail] --> D2[Build TopicActionBottomSheet hub]
        D2 --> D3[Implement node state unlocks & progress ring]
    end
    subgraph Phase 5
        E1[Wire AI Tutor Chat & Voice with syllabus context] --> E2[Connect Topic Mock Exam to question engine]
        E2 --> E3[Implement mastery score update & revision radar]
    end
    subgraph Phase 6
        F1[Enable offline Firestore persistence] --> F2[Recalculate study pace on schedule drift]
        F2 --> F3[Run static analysis, hot reload & regression tests]
    end
```

---

### Phase 1: Admin Panel Configuration & Cloud Functions Backend

#### Tasks:
1. Create `lib/admin/syllabus/syllabus_ai_settings_view.dart` with tabs for Provider/Model, Prompts, and Exam Rules.
2. Register the new destination in [admin_dashboard.dart](file:///mnt/newvolume/akeko_app/lib/admin/admin_dashboard.dart).
3. Create `functions/generateSyllabus.js`:
   - Utilizes `loadProviderConfig()` and `callLLMGeneric()` from [aiHandler.js](file:///mnt/newvolume/akeko_app/functions/utils/aiHandler.js).
   - Reads system prompt and parameters dynamically from `syllabus_ai/config/prompt_templates/generate_syllabus`.
   - Validates and parses the AI's JSON output into standard modules and topics.
4. Export `generateSyllabus` in [functions/index.js](file:///mnt/newvolume/akeko_app/functions/index.js).

#### Outcomes & Expectations:
- Admin can modify system prompts, model temperatures, and supported exams at any time without code changes.
- Cloud Function produces structured, error-free syllabus JSON for any subject and exam type.

#### Validation & Tests:
- **Test 1.1**: Save updated settings in Admin Panel and verify Firestore `syllabus_ai/config/general` updates correctly.
- **Test 1.2**: Execute a backend test call for `"JAMB Mathematics"` with both Gemini and OpenAI provider selections to verify zero syntax/parsing errors.

---

### Phase 2: Core Data Services, Models & Homepage Quick Action

#### Tasks:
1. Create data models in `lib/models/syllabus/`:
   - `syllabus.dart`, `syllabus_module.dart`, `syllabus_topic.dart`.
2. Create `lib/services/syllabus_service.dart` with Firestore transactions for:
   - Creating, fetching, and archiving user syllabuses.
   - Updating topic mastery statuses, quiz scores, and study streak timestamps.
   - Fetching real-time admin configuration (`supported_exams`, pass marks).
3. Update [lib/widgets/home/quick_actions_grid.dart](file:///mnt/newvolume/akeko_app/lib/widgets/home/quick_actions_grid.dart):
   - Add `"AI Syllabus Journey"` item with brand blue gradient and `Icons.account_tree_rounded`.
4. Register routes in [lib/routes/app_routes.dart](file:///mnt/newvolume/akeko_app/lib/routes/app_routes.dart).

#### Outcomes & Expectations:
- Clean data layer that integrates seamlessly with Firestore.
- Home screen features an immediately accessible quick action entry point.

#### Validation & Tests:
- **Test 2.1**: Tap the Quick Action on the home screen; verify navigation to the syllabus landing page.
- **Test 2.2**: Change supported exams in Admin Panel and confirm client loads the updated list dynamically.

---

### Phase 3: Syllabus Generator Wizard UI

#### Tasks:
1. Create `lib/screens/syllabus/syllabus_wizard_screen.dart` with a 3-step interactive form:
   - Exam selection (chips from admin config).
   - Subject autocomplete, target exam date picker, and weekly hours slider.
   - Optional file/image picker using existing OCR function `processImageForOCR`.
2. Create `lib/screens/syllabus/syllabus_preview_screen.dart`:
   - Displays generated modules and topics with `🔥 High-Yield` tags.
   - Allows users to deselect already-known topics or adjust hours before confirming.

#### Outcomes & Expectations:
- Intuitive, frictionless generation flow taking under a minute to complete.
- Complete transparency for students to review and refine their syllabus before committing.

#### Validation & Tests:
- **Test 3.1**: Complete wizard for "WAEC Chemistry"; verify the preview matches syllabus expectations and correctly creates Firestore documents upon confirmation.
- **Test 3.2**: Test error handling on network drops during generation with appropriate retry banners.

---

### Phase 4: Learning Journey Visual Roadmap Screen

#### Tasks:
1. Create `lib/screens/syllabus/syllabus_journey_screen.dart`:
   - Header card with target countdown (*"JAMB in 35 days"*), streak chip, and mastery ring.
   - Vertical path trail displaying topic nodes with distinct visual states (`Locked`, `Ready`, `Mastered`, `Needs Revision`).
2. Create `lib/widgets/syllabus/topic_action_bottom_sheet.dart`:
   - Modal bottom sheet displaying learning objectives, *"Study with AI Tutor"*, *"Voice Tutor"*, *"Quick Notes"*, and *"Take Topic Mock"*.
3. Implement node completion unlock logic in `SyllabusService`.

#### Outcomes & Expectations:
- Gamified, motivating visual roadmap that eliminates study ambiguity.
- Immediate clarity on what topic to study next.

#### Validation & Tests:
- **Test 4.1**: Verify topic node colors and status transitions when a topic is marked complete.
- **Test 4.2**: Verify rendering performance on high-density topic lists (30+ topics) using `ListView.builder`.

---

### Phase 5: Deep Integration with AI Tutor & Topic Mock Exams

#### Tasks:
1. **AI Tutor Integration**:
   - Link the *"Study with AI Tutor"* button to [ai_tutor_chat_page.dart](file:///mnt/newvolume/akeko_app/lib/screens/tutoring/ai_tutor_chat_page.dart).
   - In `AITutorChatPage`, inject syllabus context into initial tutor prompt:
     `"You are Akeko Tutor teaching [Topic] from the [Exam] syllabus. Emphasize learning objectives: [Objectives]."`
   - Link *"Voice Tutor Session"* to [voice_tutor_page.dart](file:///mnt/newvolume/akeko_app/lib/screens/tutoring/voice_tutor_page.dart) with the same topic context.
2. **Topic Mock Exam Integration**:
   - Link *"Take Topic Mock Exam"* to [exam_question_page.dart](file:///mnt/newvolume/akeko_app/lib/screens/exam_prep/exam_question_page.dart).
   - Retrieve questions matching the topic or trigger `examGenerateQuestions`.
   - On quiz submission:
     - If score $\ge$ Admin Pass Mark: Set status to `Mastered`.
     - If score $<$ Admin Pass Mark: Set status to `Needs Revision` and trigger revision tips.

#### Outcomes & Expectations:
- Frictionless circular workflow: **Syllabus Roadmap $\rightarrow$ AI Tutor Theory $\rightarrow$ Topic Mock Test $\rightarrow$ Roadmap Progress Update**.

#### Validation & Tests:
- **Test 5.1**: Launch AI Tutor from topic node; verify tutor's greeting and conversation focus directly on that topic and exam.
- **Test 5.2**: Score 80% on mock quiz; verify topic node turns green (`Mastered`).
- **Test 5.3**: Score 50% on mock quiz; verify topic node flags amber (`Needs Revision`).

---

### Phase 6: Offline Caching, Dynamic Pacing & Performance Hardening ✅ [COMPLETED]

#### Tasks:
1. [x] Configure Firestore offline cache for user syllabuses so roadmaps load instantaneously without internet (`Settings(persistenceEnabled: true, cacheSizeBytes: Settings.CACHE_SIZE_UNLIMITED)` in `lib/main.dart` and `Source.cache` fallbacks in `lib/services/syllabus_service.dart`).
2. [x] Implement **Dynamic Pace Recalibration**:
   - `PacingRecommendation` and `PacingStatus` engine in `lib/models/syllabus/syllabus.dart`.
   - Adaptive alert banner in `lib/screens/syllabus/syllabus_journey_screen.dart` with actionable buttons ("Catch Up", "Accelerate", "Study Now") triggering the active topic directly.
3. [x] Run comprehensive regression testing across existing AI Tutor, Career Advisor, and Exam Prep modules (fixed missing imports, deprecated file_saver parameters, missing braces, and type mismatches).
4. [x] Execute static analysis (`dart analyze`) and hot reload tests following project rules (0 errors, 0 warnings across syllabus and core entrypoint files).

#### Outcomes & Expectations:
- Rock-solid stability, zero regressions, and full offline resilience for students with spotty internet connectivity.
- Dynamic recalculation of required weekly topics when students fall behind or accelerate.

#### Validation & Tests:
- **Test 6.1**: Verified offline cache fallback in `getUserSyllabuses`, `getSyllabusById`, and `getAdminConfig` with seamless cache reads.
- **Test 6.2**: Verified zero compiler or static analysis errors across `lib/models/syllabus/`, `lib/services/syllabus_service.dart`, `lib/screens/syllabus/`, `lib/widgets/syllabus/`, and `lib/main.dart` (`Analyzing... 0 issues`).

---

## 5. Summary of Files to Add / Modify

| Operation | File Path | Purpose |
| :--- | :--- | :--- |
| **CREATE** | `lib/admin/syllabus/syllabus_ai_settings_view.dart` | Admin settings UI for models, prompts, exams, and rules |
| **MODIFY** | `lib/admin/admin_dashboard.dart` | Add "Syllabus AI" destination to Admin Navigation Rail |
| **CREATE** | `functions/generateSyllabus.js` | Cloud function using existing `aiHandler.js` logic |
| **MODIFY** | `functions/index.js` | Export `generateSyllabus` cloud function |
| **CREATE** | `lib/models/syllabus/syllabus_model.dart` | Data models for Syllabus, Module, and Topic |
| **CREATE** | `lib/services/syllabus_service.dart` | Firestore CRUD and progress tracking service |
| **MODIFY** | `lib/widgets/home/quick_actions_grid.dart` | Add "AI Syllabus Journey" Quick Action item |
| **MODIFY** | `lib/routes/app_routes.dart` | Register syllabus routes |
| **CREATE** | `lib/screens/syllabus/syllabus_wizard_screen.dart` | 3-step intake form for syllabus generation |
| **CREATE** | `lib/screens/syllabus/syllabus_preview_screen.dart` | Customization and review screen before starting journey |
| **CREATE** | `lib/screens/syllabus/syllabus_journey_screen.dart` | Visual roadmap with connected topic nodes |
| **CREATE** | `lib/widgets/syllabus/topic_action_bottom_sheet.dart` | Bottom sheet hub for AI Tutor, Voice, and Mock tests |
| **MODIFY** | `lib/screens/tutoring/ai_tutor_chat_page.dart` | Accept syllabus topic objectives context |

---

## 6. Implementation Progress Tracker

| Phase | Description | Status | Validation |
| :--- | :--- | :---: | :--- |
| **Phase 1** | Admin Panel Config & Cloud Functions (`generateSyllabus`) | ✅ Complete | Verified admin config sync & Cloud Function structure |
| **Phase 2** | Core Data Services, Models & Homepage Quick Action | ✅ Complete | Verified models, Firestore CRUD & Quick Action button |
| **Phase 3** | Wizard Intake Flow, OCR Extractor & Customizer Preview | ✅ Complete | 3-step wizard with OCR document text extraction |
| **Phase 4** | Interactive Roadmap Pathway & Node Unlock State Engine | ✅ Complete | Dynamic SVG-style node trail, unlock cascading & bottom sheet hub |
| **Phase 5** | Deep AI Tutor, Voice Tutor & Mock Exam Mastery Integration | ✅ Complete | Topic objectives injected into text & voice tutor; revision radar alert |
| **Phase 6** | Offline Caching, Dynamic Pacing & Performance Hardening | ✅ Complete | Unlimited Firestore offline cache & pace recalibration banner (0 errors) |

