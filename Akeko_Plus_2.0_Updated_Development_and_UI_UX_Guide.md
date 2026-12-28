# Akeko+ 2.0

## UI/UX Redesign Concept and Design Guide

**Document purpose:** Visual design and interaction handoff for the Akeko+ landing-page redesign\
**Scope:** UI/UX and front-end presentation only\
**Product:** Akeko+\
**Design direction:** Premium, approachable, AI-first education
technology\
**Core message:** *Your Learning. Your Pace. Your Future.*

------------------------------------------------------------------------

# 1. Project Overview

Akeko+ is an AI-powered learning platform serving Nigerian students,
graduates, parents and schools. The landing page should communicate the
breadth of the platform while making its central promise clear: learning
support that adapts to the student's needs, pace and academic goals.

The redesign should turn the existing landing page into a modern,
polished and engaging product experience. It should not become a generic
AI startup template. Its visual identity should combine the clarity and
credibility of an education brand with the confidence and visual quality
of a modern AI product.

This document defines the design concept, page structure, interaction
behaviour, visual system, content requirements and quality checks for
the redesign.

## 1.1 Primary design objectives

1.  Make the value of Akeko+ immediately understandable.
2.  Present adaptive learning as the central product proposition.
3.  Demonstrate the platform through realistic interface previews.
4.  Organise the six platform tools into an engaging, memorable section.
5.  Use scroll-driven storytelling to make the hero and tools sections
    distinctive.
6.  Build trust with clear learning journeys, testimonials and privacy
    information.
7.  Maintain readability, accessibility and usability across desktop,
    tablet and mobile.
8.  Preserve existing website content, product descriptions and working
    destinations.

## 1.2 Scope boundary

This is a UI/UX redesign brief. It covers the visual design and the
intended user-facing behaviour of the landing page.

It does not authorise: - Backend changes. - Database or authentication
changes. - Changes to the underlying AI services. - Changes to business
logic or platform permissions. - Rebuilding the student workspace or
other application modules. - Removing or changing existing product
functionality.

Any integration or technical implementation should preserve the current
application's working services and destinations.

------------------------------------------------------------------------

# 2. Design Vision and Brand Positioning

## 2.1 Design concept

**Akeko+ 2.0: The Future of Personalized Learning**

The landing page should communicate three ideas:

-   **Personalized learning:** Students learn differently, and Akeko+
    supports different learning needs and paces.
-   **Intelligent academic support:** Students can understand topics,
    practise, prepare for examinations and track improvement.
-   **A connected education ecosystem:** Akeko+ supports academic
    development, career preparation, parents and schools.

## 2.2 Core message

**Your Learning. Your Pace. Your Future.**

This message should guide the visual hierarchy and the narrative across
the page. It should not replace existing approved product copy where
that copy explains a specific feature or capability.

## 2.3 Brand personality

The experience should feel:

-   Intelligent, but not intimidating.
-   Modern, but not visually noisy.
-   Academic, but not old-fashioned.
-   Friendly, but not childish.
-   Nigerian in relevance, with a globally competitive presentation.
-   Trustworthy and accessible to students, parents, graduates and
    schools.

## 2.4 Visual direction

Use a combination of: - Editorial typography for strong headlines. -
Clean sans-serif typography for body copy and interface labels. - Light,
spacious page layouts. - Navy and blue as the primary brand
foundation. - Violet and teal as supporting AI and learning accents. -
Product-interface mockups instead of relying only on generic
illustrations. - Restrained gradients, shadows and motion.

Retain the existing Akeko+ logo and recognisable brand identity. The
redesign should evolve the brand rather than replace it.

------------------------------------------------------------------------

# 3. Design System

The values below are proposed starting points. They should be checked
against the existing brand assets before final approval.

## 3.1 Colour palette

  -----------------------------------------------------------------------
  Role                    Proposed colour         Usage
  ----------------------- ----------------------- -----------------------
  Midnight navy           `#111827`               Main headings, dark
                                                  sections and strong
                                                  contrast

  Akeko blue              `#0966A6`               Primary buttons, links
                                                  and active states

  AI violet               `#635BFF`               AI-related highlights
                                                  and selected accents

  Learning teal           `#19A99A`               Success states and
                                                  learning indicators

  Canvas                  `#F5F7FB`               Light section
                                                  backgrounds

  White                   `#FFFFFF`               Cards and primary
                                                  surfaces

  Body grey               `#586273`               Supporting text

  Border grey             `#DCE2EA`               Dividers, card outlines
                                                  and controls
  -----------------------------------------------------------------------

Avoid using every accent colour in every section. Blue should remain the
dominant action colour, while violet and teal provide controlled
variation.

## 3.2 Typography

Use a characterful editorial pairing:

- **Display/headlines:** Newsreader, chosen for its expressive, literary character and strong academic/editorial feel.
- **Body and interface:** Avenir Next, chosen for its warm, clear shapes and excellent readability across student-facing interfaces.

Avoid Inter, Roboto, Poppins, Montserrat, Open Sans, Lato, Archivo, DM Sans, Manrope, Plus Jakarta Sans, Space Grotesk, other grotesk families, Geist, Funnel, Instrument Serif, Playfair Display and Fraunces. Fonts should be self-hosted, the display face preloaded, and `font-display: swap` used.

Typography principles: - Strong, readable headline hierarchy. -
Comfortable paragraph line length. - Clear distinction between headings,
descriptions, labels and metadata. - Avoid overly small body text. - Do
not use decorative serif typography for long paragraphs or dense
interface information.

## 3.3 Editorial visual language

Use one distinctive in-text annotation treatment throughout the site: a restrained hand-drawn proofreader's circle or underline that marks a key word in selected headlines. It should feel intentional and tied to learning, correction and understanding. Do not combine multiple highlight styles or decorate every heading.

Avoid unnecessary secondary labels and descriptions. Let the composition, product previews and visual hierarchy explain the section. Do not use dot-separated metadata chips or badge rows. Do not use thick decorative vertical borders on cards, testimonials or lists. Avoid horizontal divider lines between every section; use whitespace, type scale and background changes instead.

## 3.4 Spacing and layout

Suggested design rules: - Use a consistent spacing scale. - Use a
centred content container with generous side margins. - Keep long text
blocks to a comfortable reading width. - Use consistent alignment across
related sections. - Allow sections enough vertical space to feel
deliberate. - Avoid unnecessary card borders and excessive shadows.

## 3.5 Cards and controls

-   Card radius: approximately 16--22px.
-   Buttons: clear labels, visible hover and focus states.
-   Inputs: clear labels, visible focus states and readable validation.
-   Shadows: soft and restrained.
-   Borders: subtle, with stronger contrast on focus or active states.
-   Icons: consistent line weight and style.

## 3.6 Imagery and product previews

Prioritise authentic Akeko+ product screens where available. If a screen
is not yet available, create a clearly representative visual mockup and
label it as a concept preview.

Do not imply that a proposed or illustrative interface is an existing
live feature. Avoid generic stock imagery where a product interface
would explain the value more clearly.

------------------------------------------------------------------------

# 4. Landing Page Information Architecture

The landing page must follow this exact order:

1. Navigation.
2. Three-stage pinned hero experience.
3. Product credibility and capability strip.
4. Six-tool sticky card section.
5. Falling educational pills effect, directly below the six tools.
6. Adapt to Your Learning Stage, showing only Secondary School, University and Graduates.
7. Parents and Schools feature section, presented as a full-width hero-style section.
8. How Akeko+ Works, retaining the supplied three-row visual design: AI Tutor, Exam Prep and Career Advisor.
9. Testimonials and social proof.
10. Free starter credits and conversion CTA.
11. Footer.

The page should tell a coherent story: introduce the platform, demonstrate its tools, help learners identify their stage, explain the dedicated parent/school experience, show how the core AI journeys work, establish trust and invite visitors to begin.

The Parents and Schools section is a dedicated audience experience. Do not include Parents and Schools as a fourth card in the learning-stage section.

# 5. Navigation

## 5.1 Proposed navigation items

-   Akeko+ logo.
-   Platform.
-   Reviews.
-   About.
-   Contact.
-   Privacy.
-   Theme toggle, if the existing theme feature is retained.
-   Open Workspace.

The existing navigation destinations should be preserved.

## 5.2 Visual treatment

-   White or lightly translucent background.
-   Subtle bottom border.
-   Compact, consistent height.
-   Primary blue treatment for Open Workspace.
-   Clear hover and keyboard-focus states.
-   Remain visible while scrolling without obscuring section content.

On mobile, use a compact menu with a clear route to Open Workspace. Keep
the primary action easy to find.

------------------------------------------------------------------------

# 6. Hero Section: Three Pinned Presentations

## 6.1 Concept

The hero is a three-part, scroll-driven storytelling experience. Each
presentation occupies a viewport-sized visual stage. As the visitor
scrolls, the next presentation moves into view and takes over from the
previous one.

The three presentations are:

1.  Adaptive AI Tutor.
2.  Examination Preparation.
3.  Academic and Career Growth.

The hero should not behave like an ordinary carousel that changes
automatically. The visitor controls the progression through scrolling.

## 6.2 Hero 01: Adaptive AI Tutor

**Headline:** An adaptive AI tutoring platform built for Nigerian
scholars.

Preserve the existing supporting copy about mastering complex subjects
in English, Yoruba, Igbo, Hausa and Nigerian Pidgin, including syllabus
guidance, diagram explanations, voice tutoring and personalized
examination preparation.

**Visual preview:** Adaptive AI Tutor Studio.

The preview should show: - Language selector. - Guided concept frame. -
Worked proof and notes. - Concept mastery check. - Appropriate adapted
or interactive status labels.

**Primary CTA:** Create Free Account.\
**Secondary CTA:** Sign In.\
**Additional link:** Get Android App.

Retain existing tutor-language, study-input and privacy indicators.

## 6.3 Hero 02: Examination Preparation

**Headline:** Focused exam preparation that helps students master every
paper.

Preserve the existing references to JAMB, WAEC, NECO, BECE and
university course preparation.

**Visual preview:** Exam Preparation Companion.

The preview may show: - Subject practice status. - Timed examination
practice. - Performance or readiness indicators. - Mistake tracking. -
Revision focus.

Preserve existing practice formats and supported examination
information.

## 6.4 Hero 03: Academic and Career Growth

**Headline:** From academic progress to your next opportunity.

Connect the existing study-planning, CV creation, career mapping,
scholarship and institutional-support content.

**Visual preview:** A representative academic and career dashboard
showing: - Study planning. - Career exploration. - CV or document
support. - Opportunity discovery.

Clearly distinguish proposed visual previews from live product
capabilities.

## 6.5 Scroll behaviour

-   Each presentation should remain pinned during its designated scroll
    interval.
-   The incoming presentation should progressively cover the outgoing
    presentation.
-   Maintain a consistent viewport frame and alignment across all three
    stages.
-   Show a clear progress indicator: 01/03, 02/03 and 03/03.
-   Avoid abrupt changes, excessive scaling or distracting movement.
-   After the third presentation, release the pinned sequence and
    continue to the next page section.

The implementation should use a stable sticky layout and restrained
transitions. It should not depend on an unnecessarily complex scroll
effect.

------------------------------------------------------------------------

# 7. Product Credibility Strip

Place a compact credibility strip after the hero experience.

It should communicate genuine platform capabilities, such as: - Five
supported tutoring languages. - Study inputs including notes, PDFs and
voice. - Privacy information already stated on the current website. -
Examination pathways supported by the platform.

Do not introduce unsupported user counts, success rates, performance
claims or institutional endorsements.

Examination labels may include WAEC, JAMB, NECO, BECE and university
pathways where supported by the existing content.

------------------------------------------------------------------------

# 8. Six Platform Tools: Sticky Stacking Cards

## 8.1 Concept

The six tools should be presented as a progressive stack of large cards.

The first card enters and becomes pinned. As the visitor continues
scrolling, the next card moves over it and becomes the active card. This
continues until all six cards have been displayed.

Previous cards should remain visually layered behind the incoming card
rather than disappearing immediately.

After the sixth card, the sticky sequence should release and the page
should continue normally.

## 8.2 Card design structure

Every card should contain: - Number and category label. - Product
headline. - Full existing product description. - Existing feature
bullets. - A representative product-interface preview. - A capability
indicator, where supported by the existing content. - A relevant
workspace CTA, where an existing destination is available.

The layout should alternate between text-left/image-right and
image-left/text-right where appropriate, while retaining consistent
spacing and hierarchy.

## 8.3 Card 01: Adaptive AI Tutor

**Title:** Multilingual AI Tutor & Syllabus Studio

**Description to preserve:**

Bring textbook pages, lecture PDFs, or past diagrams for step-by-step
explanations and voice tutoring in English, Yoruba, Igbo, Hausa, and
Nigerian Pidgin.

**Existing feature points:** - Structured syllabus tracking from JSS1
through university level. - Voice and written tutoring across five
Nigerian and global languages. - Practice flashcards and concept checks
built from each session.

**Visual:** Friendly AI tutor character or authentic tutor interface.

## 8.4 Card 02: Exam Preparation

**Title:** Guided Exam Preparation & Paper Grading

**Description to preserve:**

Assist students with JAMB, WAEC, NECO, BECE, and university course
preparation using timed practice papers, diagram-aware theory grading,
and topic-level mistake tracking.

**Existing feature points:** - Four-subject UTME practice marathon
scored out of 400 with real past papers. - Custom practice tests
generated directly from uploaded lecture notes. - Mistake tracking for
low-accuracy syllabus topics and targeted revision.

**Visual:** Exam companion, subject readiness and practice interface.

## 8.5 Card 03: Study Planning

**Title:** Adaptive Study Planner

**Description to preserve:**

Turn upcoming exam dates and weak subjects into balanced weekly study
blocks with Pomodoro timers, exam crunch mode, and automatic
rescheduling.

**Existing feature points:** - Weekly study timetables weighted toward
low-scoring topics. - Focus timer, streak tracking and overdue task
rebalancing. - Printable weekly PDF progress summaries for parents and
students.

**Visual:** Weekly planner, focus timer and study progress.

## 8.6 Card 04: Career Documents

**Title:** Resume, Cover Letter & Positioning Studio

**Description to preserve:**

Draft ATS-ready CVs from scratch, tighten uploaded PDFs, or paste a live
job or scholarship URL for targeted tailoring across five A4 layouts.

**Existing feature points:** - Five clean A4 print templates across
academic, SIWES and executive tracks. - Live job-link extraction and ATS
keyword scoring against the role. - Editable cover letters, statements
of purpose and instant PDF print.

**Visual:** CV builder and document editor.

## 8.7 Card 05: Career Pathways

**Title:** Career Mapping & Scholarship Directory

**Description to preserve:**

Compare realistic career paths with exact WAEC and JAMB subject
combinations, five-year industry outlook, and verified scholarship or
internship openings.

**Existing feature points:** - Stage-specific assessments from JSS
subject streaming to graduates. - Exact course cutoffs, university
matching and skill benchmarks. - Verified scholarships, fellowships and
SIWES industrial placements.

**Visual:** Career pathway and opportunity discovery interface.

## 8.8 Card 06: Shared Progress

**Title:** Study Groups, Parent & School Portals

**Description to preserve:**

Practise alongside peers in moderated study hubs while parents and
school coordinators monitor progress, assign term exams, and manage
credits.

**Existing feature points:** - Group mock challenges with instant
post-exam review. - Parent portal with linked child guardrails and
weekly progress reports. - School portal for class rosters, schemes of
work and cohort analytics.

**Visual:** Student, parent and school dashboard previews.

## 8.9 Stacking behaviour and visual rules

-   Use a consistent card width and alignment.
-   Give each card an intentional stacking position.
-   Maintain enough scroll distance for the visitor to read the active
    card.
-   Use subtle scale or depth changes for cards behind the active one.
-   Keep the active card fully readable.
-   Do not allow the stack to obscure the navigation or following
    section.
-   Make the end of the sequence visually clear.

For mobile, consider a simplified stacked or sequential presentation if
six large pinned cards become difficult to use on a small screen.

------------------------------------------------------------------------

# 9. Falling Educational Pills

## 9.1 Concept

Add up to 15 floating, pill-shaped educational keywords as a decorative
motion layer.

The pills should create a sense of energy and reinforce the breadth of
Akeko+ without competing with the main content.

## 9.2 Approved proposed labels

1.  AI Tutor
2.  Adaptive Learning
3.  JAMB Prep
4.  WAEC Prep
5.  NECO
6.  Smart Revision
7.  Voice Learning
8.  Hausa
9.  Yoruba
10. Igbo
11. Study Planner
12. AI Examiner
13. Career Mapping
14. Scholarships
15. Student Success

## 9.3 Visual treatment

-   Rounded capsule shapes.
-   Soft blue, violet, teal and white surfaces.
-   Subtle outlines and shadows.
-   Text sized for comfortable reading.
-   Different widths based on label length.
-   Restrained use of gradients.

## 9.4 Motion behaviour

-   Maximum of 15 animated pills.
-   Different start positions and delays.
-   Different falling speeds.
-   Slight horizontal drift and occasional rotation.
-   Re-entry at the top after leaving the visible area.
-   Decorative layer behind the content.
-   No interference with links, buttons or reading.

The effect belongs in its own visual transition section immediately after the six-tool sticky card sequence and before the Adaptive Learning journeys. It must not appear beneath or within the hero. The effect should be most visible in this dedicated transition area and should not compete with the detailed feature walkthroughs below.

Respect reduced-motion preferences. On mobile, reduce the number of
visible pills or simplify their movement.

------------------------------------------------------------------------

# 10. Adapt to Your Learning Stage

## 10.1 Purpose

Help visitors identify the part of Akeko+ that relates to their current academic or professional stage. This section appears after the falling educational pills and before the dedicated Parents and Schools section.

## 10.2 Cards and content

Show exactly three cards, following the supplied reference design:

### Secondary School

- Audience: JSS1 to SS3 and UTME candidates.
- Supporting content: examination preparation, syllabus learning, homework and subject support.
- Relevant pathways: BECE, WAEC, NECO and JAMB.
- CTA: Explore.

### University

- Audience: undergraduate and other university learners.
- Supporting content: coursework, examinations and academic support.
- CTA: Explore.

### Graduates

- Audience: graduates preparing for employment and further opportunities.
- Supporting content: CVs, careers and opportunities.
- CTA: Explore.

## 10.3 Visual treatment

Use the same card design shown in the supplied page reference:

- Three equal-width cards in one desktop row.
- A wide image across the top of each card.
- Audience title and a concise supporting description below the image.
- A simple icon and Explore link.
- Rounded white surfaces, soft shadows and the existing blue visual language.
- Maintain consistent card height, image crop and text alignment.

Do not add a Parents and Schools card here. Parents and Schools must have its own full-width section immediately after these three cards.

------------------------------------------------------------------------

# 10A. Parents and Schools Section

## 10A.1 Purpose

Introduce the dedicated Parents and Schools experience as a major Akeko+ capability. This section must appear immediately after Adapt to Your Learning Stage and before How Akeko+ Works.

It should have the visual weight of a second hero section, not a small feature card or a short promotional banner.

## 10A.2 Main message

**Headline:** Stay connected to every step of your child's learning.

**Supporting message:** Parents and schools can onboard learners, monitor academic progress, assign learning tasks and support each student's development from one connected space.

**Primary CTA:** Explore Parent & School Dashboard.

Use parent/student imagery on one side and a clear dashboard preview on the other. The preview should show meaningful academic information rather than decorative charts alone.

## 10A.3 Capabilities to communicate

The section should visually communicate these capabilities:

1. **Onboard children or students:** Parents link their children, while schools onboard and organise their students.
2. **Monitor progress:** Review learning activity, completed work, assessment results and progress over time.
3. **Assign tasks:** Create or assign learning tasks, practice activities and academic work.
4. **Create a study curriculum:** Build a structured learning plan for a child, student or class.
5. **Upload term curriculum or syllabus:** Upload school term schemes, curriculum documents or syllabuses to guide learning.
6. **Track strengths and weaknesses:** Review strong subjects, difficult topics, knowledge gaps and areas that need attention.
7. **Support improvement:** Use the available progress information to guide the next tasks and learning activities.

## 10A.4 Visual composition

Keep the same Akeko+ visual identity as the main hero:

- Full-width two-column composition.
- Left side: large editorial headline, concise description and one clear CTA.
- Right side: authentic-looking parent/student image paired with a dashboard preview.
- A compact row of capability icons or mini-panels may sit along the bottom, but avoid dot-separated metadata chips or excessive labels.
- Dashboard preview may show a student profile, progress summary, strengths, weaknesses, assigned tasks and syllabus status.
- Use soft blue and violet background forms, rounded surfaces and restrained shadows.

The section must be visually distinct from the main hero while clearly belonging to the same page. Do not imply unsupported analytics or school-management functions beyond the capabilities listed here.

## 10A.5 Responsive behaviour

On tablet, preserve the two-column composition where space permits. On mobile, stack the headline and CTA before the image/dashboard preview. Keep capability details readable and avoid shrinking the dashboard into illegible text.

# 11. How Akeko+ Works

## 11.1 Required visual design

Reproduce the supplied “How Akeko+ Works” reference as closely as possible. **Do not redesign, rearrange or replace this section with a different layout.** Keep the established Akeko+ styling, typography, soft blue background, rounded cards, imagery, arrows and numbered process cards.

The section has a short introduction on the left and three independent horizontal feature rows on the right. Each row represents a separate feature journey. They are not three stages of one combined process.

The rows must appear in this order:

1. AI Tutor.
2. Exam Prep.
3. Career Advisor.

Each feature has its own numbered process cards, with arrows connecting the cards within that row only. Do not connect one feature row to the next as if they were sequential steps.

## 11.2 Left introduction panel

Retain the reference composition:

- Heading: **How Akeko+ works**.
- Short supporting text introducing the platform's guided learning experience.
- Primary CTA: **Start Learning**.

Keep this introduction visually compact so the three feature rows remain the main focus.

## 11.3 Row 1: AI Tutor

**Feature title:** AI Tutor  
**Short line:** Learn in your style.

Use a student/tutor image and three numbered process cards:

**01. Select Tutor Mode**

Show the four tutor modes within the first process card or its visual preview:

- **Syllabus:** Learn from a school curriculum, JAMB syllabus, WAEC syllabus, personal syllabus or AI-generated syllabus.
- **Open Tutor:** Student selects a subject and topic.
- **Voice Tutor:** Student interacts with the AI by voice on a chosen subject and topic.
- **Upload Note:** Student uploads notes and the AI teaches from the supplied material.

**02. Tutor Session**

Show the AI teaching at the student's level, asking questions and checking understanding throughout the session.

**03. Adaptive Teaching**

Show the AI adjusting the pace, explanation style and teaching tools to the student's understanding and learning preferences.

## 11.4 Row 2: Exam Prep

**Feature title:** Exam Prep  
**Short line:** Practice with confidence.

Use a student taking an exam and four numbered process cards:

**01. Select Exam Mode**

Represent the available modes in the first card or an associated expanded preview:

- **Smart Adaptive Mix (60/25/15).**
- **Past Questions CBT:** JAMB, WAEC or NECO, with board, subject and year selection.
- **JAMB /400 Marathon:** Four-subject UTME simulator with Sprint 45Q or Full 180Q, scored out of 400.
- **Syllabus Knowledge Test:** Test topics covered so far or the full syllabus.
- **Adaptive Diagnostic Placement:** AI-adaptive assessment of the student's current level.
- **Weakness & Gap Drill:** Targeted practice from weak topics detected in exams and AI Tutor sessions.
- **Custom Practice Exam:** Select subject, topics, MCQ or theory, question count, timed or untimed mode, AI tools on or off, or upload notes.

**02. Take the Exam**

Show the student taking an AI-assisted, timed or untimed examination. The selected mode should be clear.

**03. AI Assessment**

Show the AI identifying knowledge gaps, weak topics and areas that require further practice.

**04. Adaptive Revision**

Show a recommended learning and practice plan that helps the student understand and master the identified weak topics.

## 11.5 Row 3: Career Advisor

**Feature title:** Career Advisor  
**Short line:** Plan your future.

Use a career-oriented student image and three numbered process cards:

**01. AI Assesses Student**

The student completes an assessment. Akeko+ evaluates relevant strengths, weaknesses, interests and preferences.

**02. Get Career Match**

Akeko+ maps the assessment into a clear profile and suggests suitable career paths. Recommendations should be presented as guidance, not guaranteed outcomes.

**03. Check Requirements**

The student opens each suggested career to review its requirements, including relevant subjects, skills, qualifications and next steps where available.

## 11.6 Layout and interaction rules

- Keep each feature on its own full-width horizontal row.
- Keep the feature image, title and short line grouped on the left side of each row.
- Place the numbered process cards to the right.
- Use three cards for AI Tutor, four for Exam Prep and three for Career Advisor.
- Number each process independently, starting at 01 within each feature row.
- Use arrows only between cards in the same row.
- Keep the process cards visually consistent while allowing the Exam Prep row to fit its fourth step.
- Preserve the reference's overall proportions, rounded card treatment, blue numbering, soft shadows and spacing.
- On smaller screens, keep the three feature rows separate and stack their process cards in order. Do not turn the three features into one combined vertical sequence.

The supplied reference image is the visual authority for this section. The written specifications above define the content inside each card; they do not authorise changing the overall composition.

# 12. Testimonials and Social Proof

Preserve the existing testimonial content, names, educational levels,
achievements and categories.

The proposed visual structure includes: - Student avatar or existing
profile image. - Name and educational level. - Testimonial quote. -
Achievement or experience label. - Location, where already provided.

Suggested filters: - All. - JAMB / WAEC. - University. - Graduate. -
Parent.

Retain the existing testimonial carousel and pause-on-hover behaviour if
currently available.

Existing testimonial stories to preserve include: - Chidinma Okafor's
UTME mock improvement. - Ibrahim Musa's university study experience. -
Toluwanimi Adeyemi's SIWES interviews. - Zainab Abdullahi's 28-day study
streak. - David Eze's analyst job offer. - Mrs. Funke Balogun's weekly
student progress reports. - Amina Bello's fellowship applications. -
Mr. Emeka Nwosu's school cohort examination tracking.

Do not alter quotations or numerical claims without checking the
approved source content.

------------------------------------------------------------------------

# 13. Free Starter Credits and Conversion CTA

## 13.1 Purpose

Give visitors a clear next step after they have understood the platform.

Preserve the existing offer of **50 Free Starter AI Credits**.

## 13.2 Proposed presentation

**Headline:** Begin your next study session.

**Supporting message:**

Create an account and explore five-language adaptive AI tutoring, guided
examination preparation, study planning and career support.

**Primary CTA:** Create Free Account.\
**Secondary CTA:** Read Our Mission.

Display the 50 Free Starter AI Credits offer prominently.

The credit offer, eligibility and any conditions should match the
existing product policy.

------------------------------------------------------------------------

# 14. Footer

Preserve all existing footer information: - Akeko+ brand description. -
NDPR and NDPA compliance information. - Platform links. - Company
links. - Android app link. - Privacy policy. - AI data notice. -
Copyright information.

## Visual treatment

-   Deep navy background.
-   White and muted supporting text.
-   Subtle violet or blue accent.
-   Clear multi-column navigation on desktop.
-   Readable stacked navigation on mobile.

Do not remove legal, privacy or compliance information to make the
footer appear cleaner.

------------------------------------------------------------------------

# 15. Motion and Interaction Guidelines

The motion language should feel smooth and intentional. Animation must
support the story, not become the story.

  Component          Intended behaviour
  ------------------ -------------------------------------------------
  Navigation         Sticky header with subtle background transition
  Hero               Three pinned, overlapping presentations
  Falling pills      Up to 15 continuously falling educational tags, placed between Six Tools and Adaptive Learning
  Tool cards         Six progressive sticky stacking cards
  Product previews   Subtle floating or hover interactions
  Learning stages    Interactive tab or card selection
  Testimonials       Smooth horizontal carousel
  CTA buttons        Clear hover, focus and pressed states
  Section reveals    Restrained fade or reveal transitions

## Motion principles

-   Avoid sudden jumps.
-   Avoid excessive parallax.
-   Avoid continuous movement near dense text.
-   Keep transitions consistent.
-   Respect reduced-motion preferences.
-   Ensure the page remains usable if animations are disabled.
-   Avoid effects that make the visitor lose their position while
    scrolling.

------------------------------------------------------------------------

# 16. Responsive Design Requirements

The design must be considered at three major viewport categories.

## Desktop

-   Full three-stage pinned hero.
-   Full six-card sticky stacking experience.
-   Two-column hero and product-card layouts.
-   Full navigation.
-   Multi-column footer.
-   Full falling-pill effect.

## Tablet

-   Maintain the two-column layout where space allows.
-   Reduce decorative motion.
-   Adjust card and headline widths.
-   Ensure sticky cards do not become too tall.
-   Use a compact navigation where necessary.

## Mobile

-   Prioritise readable content and clear CTAs.
-   Stack text and product previews vertically.
-   Reduce or simplify the pinned hero sequence.
-   Consider sequential presentation of the six tools if the full
    stacked effect becomes difficult to read.
-   Reduce the number of visible falling pills.
-   Ensure buttons have comfortable touch areas.
-   Prevent horizontal overflow.
-   Keep all important product descriptions accessible.

The mobile design must be treated as a complete experience, not merely a
scaled-down desktop page.

------------------------------------------------------------------------

# 17. Content Preservation and Content Expansion

Preserving existing content is a non-negotiable requirement.

## 17.1 Content to preserve

-   Existing navigation labels and destinations.
-   Hero headlines and descriptions.
-   All six platform tool titles.
-   Full tool descriptions and feature bullets.
-   Supported tutoring languages.
-   Examination references.
-   Learning-stage content.
-   Testimonials and their identifying information.
-   Free Starter AI Credits offer.
-   Mission and company information.
-   Privacy and compliance information.
-   Android app and workspace links.
-   Existing CTAs and their destinations.

## 17.2 Rules for improving content

Copy may be: - Reorganised for better reading. - Divided into headings
and supporting text. - Shortened in a visual summary if the full
description remains accessible. - Expanded with supporting explanations
where useful. - Improved for clarity and consistency.

Copy must not be: - Removed simply to make a section shorter. - Replaced
with generic marketing language. - Changed in a way that misrepresents
an existing feature. - Expanded with unsupported statistics or claims.

## 17.3 Proposed additional messaging

The following can be introduced as supporting brand copy:

**Your Learning. Your Pace. Your Future.**

**Learn smarter. Understand better. Achieve more.**

**One intelligent learning ecosystem. Multiple ways to grow.**

These statements complement the product's existing positioning. They
should not replace detailed feature descriptions.

------------------------------------------------------------------------

# 18. Accessibility and Usability

The redesigned landing page should follow these requirements:

-   Strong text/background contrast.
-   Readable body font sizes.
-   Keyboard-accessible navigation.
-   Visible focus indicators.
-   Meaningful alternative text for informative images.
-   Decorative imagery hidden from assistive technology where
    appropriate.
-   Buttons and links with descriptive labels.
-   No reliance on colour alone to communicate status.
-   Reduced-motion support.
-   Clear reading order.
-   Avoid text embedded in images where it cannot be selected or read by
    assistive technology.

The sticky sections must not trap keyboard users or prevent normal page
navigation.

------------------------------------------------------------------------

# 19. UI/UX Design Deliverables

The design handoff should include:

1.  Landing page desktop design.
2.  Landing page tablet adaptation.
3.  Landing page mobile design.
4.  Navigation and responsive menu states.
5.  Three hero presentation designs.
6.  Six platform tool card designs.
7.  Sticky stacking sequence representation.
8.  Falling-pill visual treatment and motion specification.
9. Adapt to Your Learning Stage section with exactly three cards: Secondary School, University and Graduates.
10. Full-width Parents and Schools hero-style section with dashboard preview and capability presentation.
11. How Akeko+ Works section using the supplied three-row design, with numbered process cards for AI Tutor, Exam Prep and Career Advisor.
12. Testimonials section and filter states.
13. Free Starter AI Credits CTA.
14. Footer design.
15. Colour and typography specifications.
16. Component and spacing guidelines.
17. Interaction and transition annotations.
18. Content preservation checklist.

Where practical, provide design variants for important interaction
states such as active, hover, focus and mobile.

------------------------------------------------------------------------

# 20. Design Review and Acceptance Criteria

The redesign should be reviewed against the following criteria before
approval.

## Visual quality

-   The page has a consistent visual identity.
-   Typography uses the approved distinctive font pairing and avoids the prohibited font list.
-   The design avoids unnecessary labels, dot-separated badge rows, random thick borders and excessive divider lines.
-   The proofreader-style in-text highlight is used sparingly and consistently.
-   Typography hierarchy is clear.
-   Product previews look credible and relevant.
-   Spacing and alignment are consistent.
-   The design feels modern without unnecessary decoration.

## Hero experience

-   All three presentations are represented.
-   Each presentation has its own headline, description and product
    preview.
-   The scroll progression is visually understandable.
-   The transition into the following section feels natural.

## Six platform cards

-   All six tools are represented.
-   Each card retains its complete approved description and feature
    information.
-   The progressive stacking behaviour is clearly specified.
-   The active card remains readable.
-   The end of the sequence releases into the next section.

## Falling pills

-   All 15 approved labels are represented.
-   The effect appears directly after the six-tool section and before Adaptive Learning journeys.
-   It does not appear under the hero.
-   The design remains decorative and does not obscure content.
-   The motion is restrained.
-   The effect can be reduced or disabled for accessibility and mobile
    usability.

## Learning-stage and Parents/Schools sections

-   The learning-stage section contains only Secondary School, University and Graduates.
-   There is no Parents and Schools card in the learning-stage row.
-   A full-width Parents and Schools section appears immediately after the three learning-stage cards.
-   The Parents and Schools section communicates onboarding, progress monitoring, task assignment, study curriculum creation, syllabus upload and strengths/weaknesses tracking.

## How Akeko+ Works section

-   The supplied visual design is retained without rearranging its composition.
-   AI Tutor, Exam Prep and Career Advisor each occupy their own horizontal row.
-   AI Tutor has three numbered process cards.
-   Exam Prep has four numbered process cards.
-   Career Advisor has three numbered process cards.
-   Numbering restarts at 01 for each feature.
-   Arrows connect steps within a feature row only.

## Content and functionality

-   Existing write-ups are preserved.
-   Existing testimonials are retained.
-   Existing calls to action and links are accounted for.
-   Privacy and compliance information remains available.
-   No unsupported product claims have been introduced.

## Responsive quality

-   Desktop, tablet and mobile layouts have been considered.
-   No important content is lost on mobile.
-   Text and buttons remain readable and usable.
-   Sticky interactions do not create usability problems.

------------------------------------------------------------------------

# 21. Recommended Design Workflow

The redesign should be completed in the following design stages.

  -----------------------------------------------------------------------
  Stage                   Design activity         Expected output
  ----------------------- ----------------------- -----------------------
  1                       Review existing page    Content inventory
                          and content             

  2                       Confirm visual identity Colour, typography and
                                                  style guide

  3                       Design navigation and   Three hero
                          hero                    presentations

  4                       Design platform tools   Six tool cards

  5                       Define scroll           Hero and card stacking
                          interactions            specifications

  6                       Design supporting       Learning journeys,
                          sections                process and
                                                  testimonials

  7                       Design conversion and   CTA and footer
                          footer                  

  8                       Adapt for tablet and    Responsive visual
                          mobile                  designs

  9                       Review content and UI   Design QA and
                                                  corrections

  10                      Prepare handoff         Final design
                                                  specification
  -----------------------------------------------------------------------

The order is intentional. The hero and six-card section are the defining
experiences and should be approved before the supporting sections are
finalised.

------------------------------------------------------------------------

# 22. Final Design Direction

Akeko+ 2.0 should be a premium, approachable and interactive education
technology experience.

The landing page should make visitors understand that Akeko+ is more
than an AI chatbot or an examination practice tool. It is a connected
platform that supports students through learning, assessment, academic
development and career preparation, while also serving parents and
schools.

The defining experiences are:

1.  **Three-stage pinned hero:** Introduces the product through
    scroll-driven storytelling.
2.  **Six progressive sticky cards:** Demonstrates the platform's tools
    in an engaging layered presentation.
3.  **Falling educational pills:** Adds a distinctive motion identity
    using up to 15 relevant platform keywords.
4.  **Learning-stage cards:** Three clear pathways for Secondary School, University and Graduates.
5.  **Parents and Schools hero section:** A dedicated full-width presentation of onboarding, student oversight, task assignment, curriculum and syllabus management, and strengths/weaknesses tracking.
6.  **How Akeko+ Works:** The supplied three-row design, with separate numbered workflows for AI Tutor, Exam Prep and Career Advisor.
7.  **Testimonials and conversion:** Builds trust and gives visitors a clear next step.

The design must preserve the substance of the existing website while
improving its visual hierarchy, presentation and user experience.

**Final design statement:**

> Akeko+ 2.0 should feel like the future of personalized learning:
> intelligent, accessible, engaging and built around the academic and
> career journeys of its users.

------------------------------------------------------------------------

**Document status:** Proposed UI/UX redesign concept and design handoff
guide.\
**Implementation boundary:** Visual design and user-facing interaction
specification only. Existing backend services, authentication, business
logic and application functionality are outside the scope of this
document.
