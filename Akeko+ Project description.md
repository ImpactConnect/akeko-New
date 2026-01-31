Akeko+ Project Overview\
Project Summary\
Akeko+ is an AI -powered career development and learning platform
designed to guide students from secondary to tertiary levels in
discovering, pursuing, and advancing their careers.\
The app blends career advisory , personalized learning , mentorship ,
and community interaction into one integrated ecosystem.\
Built with Flutter (for mobile and web) and Firebase as the backend,
Akeko+ also integrates LLM -based AI systems for intelligent tutoring,
resume assistance, and voice -based learning.

Core Objectives\
1. Help users discover suitable career paths through interactive
personality and skill assessments.\
2. Offer mentorship, tutoring, and real -world career advice.\
3. Provide personalized learning tools for academic success and career
readiness.\
4. Create a student community that encourages knowledge sharing,
collaboration, and growth.\
5. Use AI to simplify learning, guide users, and make education
accessible in multiple languages.

User Roles and Permissions\
Role Description Permissions\
Student Primary users (secondary and tertiary students). Take career
tests, access AI tutor, join study communities, enroll in classrooms,
build resumes, apply for scholarships, message mentors/tutors,
participate in challenges.\
Mentor Professionals guiding students on career choices. Approve
mentees, provide mentorship, post resources, manage mentor sessions,
reply to messages, share updates.\
Tutor Verified educators offering structured subject lessons or skill
classes. Create and manage classrooms, upload materials, host
live/recorded sessions, engage with students, track participation.\
Role Description Permissions\
Admin System operators managing content, moderation, and analytics.
Approve mentors/tutors, post updates, moderate content, manage users,
track system activity, and send notifications.

Main Modules and Features\
1. Authentication & User Management\
• Role -based registration: Student, Mentor, Tutor, Admin.\
• Firebase Auth integration (email/password or Google).\
• Profile setup with education, interests, and goals.\
• Role -switching (for users who act as both Mentor and Tutor).\
• Profile verification for mentors and tutors (admin -controlled).

2.  AI Career Advisor\
    A chatbot -like assistant powered by LLM + RAG system.\
    Features:\
    • Career personality test (interests, strengths, preferred
    subjects).\
    • Suggests suitable career paths.\
    • Recommends university courses aligned with the student's profile.\
    • Lists universities (Nigeria and abroad) offering those courses.\
    • Provides actionable steps toward achieving each career goal.\
    • Learns user preferences over time for better recommendations.

3.  Mentorship Module\
    Connects students with verified mentors for personalized career
    guidance.\
    Features:\
    • Mentor registration & vetting process.\
    • Mentor dashboards (mentee list, scheduled sessions, messages).\
    • Mentee requests (pending/approved/completed).\
    • 1-on-1 direct messaging between mentor and mentee.\
    • Review and rating system for mentors.\
    • AI mentor assistant (future enhancement for mentor prep).

4.  Tutor & Classroom Module\
    An interactive learning feature where tutors can teach subjects or
    topics.\
    For Tutors:\
    • Create classrooms with details: title, subject, description,
    materials, and cover image.\
    • Upload teaching materials (PDF, video, notes).\
    • Host live or recorded teaching sessions.\
    • Manage enrolled students.\
    • Track engagement (attendance, completion).\
    For Students:\
    • Discover and join classrooms by topic or tutor.\
    • Participate in class discussions.\
    • Access shared materials anytime.\
    • Attend live lessons or view recordings.\
    • Earn points for participation and quiz performance.\
    Admin Control:\
    • Approve tutors and classrooms.\
    • Flag or remove inactive or inappropriate classrooms.

5.  Study Community & Forum\
    Encourages peer -to-peer learning and collaboration.\
    Features:\
    • Public and private posts.\
    • Likes, comments, and sharing.\
    • Group creation (by subject, interest, or exam type).\
    • Direct messaging between users.\
    • Profile views, follow system, and reactions.\
    • Admin moderation and reporting tools.

6.  Resume & CV Builder (AI -Assisted)\
    Helps tertiary students or graduates create professional resumes
    easily.\
    Features:\
    • Predefined templates (editable).\
    • AI-assisted content suggestions for each section.\
    • Skill and career -based auto recommendations.\
    • Export resume as PDF.\
    • Save and edit multiple versions.\
    • Generate cover letters and SOPs (Phase 2 upgrade).

7.  Voice -Based AI Learning\
    Improves accessibility for students with limited literacy or visual
    learning preference.\
    Features:\
    • Text-to-speech explanations in local languages (Yoruba, Igbo,
    Hausa).\
    • AI tutor that explains difficult topics conversationally.\
    • Voice -based queries (students ask by speaking).\
    • Learning progress tracking per topic.

8.  Exam Preparation & Quizzes\
    Designed for students preparing for WAEC, JAMB, and university
    tests.\
    Features:\
    • Subject -wise quizzes.\
    • AI-generated practice questions using official curriculum.\
    • Auto -graded answers with explanations.\
    • Daily quiz challenges and leaderboard.\
    • Progress and performance analytics.

9.  Scholarship Finder\
    Provides curated and AI -matched scholarship opportunities.\
    Features:\
    • Search by level (undergraduate, postgraduate).\
    • Filter by course or location (Nigeria or abroad).\
    • AI-personalized suggestions based on career interests.\
    • Admin -uploaded verified listings.\
    • Bookmark or apply links for each scholarship.

10. Gamified Learning and Challenges\
    Boosts user engagement and motivation.\
    Features:\
    • Daily, weekly, and monthly challenges.\
    • Points for completing quizzes, attending mentorship, or class
    activities.\
    • Leaderboards by region or school.\
    • Badge and reward system for achievements.

11. Admin Panel\
    Manages content, users, analytics, and system monitoring.\
    Features:\
    • Approve or reject mentor/tutor applications.\
    • Manage posts, scholarships, and announcements.\
    • Upload blog posts or stories.\
    • Feature "Personality of the Week."\
    • View analytics (active users, engagement rates, sessions).\
    • Send push notifications and broadcast updates.

12. Notification & Messaging System\
    • Push notifications for updates, new posts, or messages.\
    • In-app notification center.\
    • 1-on-1 and group chat support.\
    • Real -time message sync (via Firestore).

13. AI & Analytics Integration\
    LLM + Vector Database powers intelligence across the app.\
    Capabilities:\
    • AI career advisor (RAG + embeddings).\
    • Resume content generation.\
    • Voice translation and tutoring.\
    • Personalized recommendations.\
    • Usage analytics and learning reports for admin dashboards.

System Architecture Summary\
Layer Description\
Frontend Flutter (for Android, iOS, Web Admin).\
Backend Firebase (Auth, Firestore, Storage, Functions).\
Relational DB PostgreSQL via Supabase for analytics & reporting.\
Vector DB Pinecone or ChromaDB for RAG and semantic search.\
AI Integration OpenAI API + LangChain for LLM workflows.\
Voice AI OpenAI Whisper for speech -to-text, and TTS for voice output.

Planned Phases\
Phase Duration Focus\
Phase 1 (MVP) 3--5 months Core app (Career Advisor, Community, Resume
Builder, Mentorship).\
Phase 2 4--6 months Tutor Classrooms, Voice AI, Gamification, Advanced
AI Features.\
Phase 3 6+ months School partnerships, institutional dashboards,
monetization.

🗂 Akeko+ Database Schema (Updated)\
1. Users Table\
Holds all registered users (students, mentors, tutors, admins).

Field Type Description\
user_id String (PK) Unique identifier\
full_name String User's full name\
email String User's email\
phone String Phone number\
password String Hashed password (if not using OAuth)\
role Enum ("student", "mentor", "tutor", "admin") User type\
bio Text Short biography\
profile_pic String (URL) Profile image\
skills Array List of skills\
interests Array List of interests\
verified Boolean For mentors/tutors\
created_at Timestamp Account creation date\
updated_at Timestamp Last update\
Relationships:\
• 1:N with Posts , Comments , Messages , Resumes , Mentorships ,
TutorClassrooms\
• N:M with Groups (through GroupMembers table)

2.  Me ntorship Table\
    Stores all mentorship relationships between mentors and mentees.\
    Field Type Description\
    mentorship_id String (PK) Unique ID\
    mentor_id FK → Users.user_id Mentor user\
    mentee_id FK → Users.user_id Student user\
    topic String Mentorship focus area\
    status Enum ("pending", "active", "completed") Mentorship state\
    feedback Text Mentor's feedback\
    rating Float Mentee's rating\
    session_date DateTime Scheduled session\
    created_at Timestamp Creation date\
    Relationships:\
    • N:1 with Users (Mentor)\
    • N:1 with Users (Mentee)

3.  TutorClassrooms Table\
    Each classroom created by a tutor for teaching or learning
    sessions.\
    Field Type Description\
    classroom_id String (PK) Unique classroom ID\
    tutor_id FK → Users.user_id Tutor who created it\
    Field Type Description\
    title String Classroom title\
    subject String Subject or topic\
    description Text Overview of what's taught\
    cover_image String (URL) Optional image\
    members Array\[user_id\] Enrolled students\
    materials Array\[URL\] Uplo aded files/videos\
    created_at Timestamp Creation date\
    updated_at Timestamp Last update\
    Relationships:\
    • N:1 with Users (Tutor)\
    • N:M with Users (Students) (students join classrooms)

4.  ClassDiscussions Table\
    Stores comments, questions, and answers within each classroom.\
    Field Type Description\
    discussion_id String (PK) Unique ID\
    classroom_id FK → TutorClassrooms.classroom_id Linked classroom\
    user_id FK → Users.user_id Author of post\
    Field Type Description\
    content Text Question or comment\
    attachments Array\[URL\] Optional files\
    created_at Timestamp Date posted\
    Relationships:\
    • N:1 with TutorClassrooms\
    • N:1 with Users

5.  Posts Table\
    General community posts shared by any user.\
    Field Type Description\
    post_id String (PK) Unique ID\
    author_id FK → Users.user_id Post author\
    content Text Post text\
    media_url String (optional) Image/video URL\
    likes Array\[user_id\] List of users who liked\
    comments_count Int Total comments\
    created_at Timestamp Post date\
    Relationships:\
    • 1:N with Comments

6.  Comments Table\
    Stores comments on community posts.\
    Field Type Description\
    comment_id String (PK) Unique ID\
    post_id FK → Posts.post_id Linked post\
    author_id FK → Users.user_id Comment author\
    content Text Comment body\
    created_at Timestamp Time posted

7.  Groups Table\
    Study or discussion groups within the community.\
    Field Type Description\
    group_id String (PK) Unique ID\
    title Strin g Group name\
    description Text About the group\
    created_by FK → Users.user_id Creator\
    created_at Timestamp Date created\
    Relationships:\
    • N:M with Users via GroupMembers

8.  GroupMembers Table\
    Bridge table between Users and Groups . Field Type Description\
    id String (PK) Unique record ID\
    group_id FK → Groups.group_id Linked group\
    user_id FK → Users.user_id Linked user\
    role Enum ("member", "admin") User's role in group\
    joined_at Timestamp Date joined

9.  Messages Table\
    Handles all direct messages betwee n users.\
    Field Type Description\
    message_id String (PK) Unique message ID\
    sender_id FK → Users.user_id Sender\
    receiver_id FK → Users.user_id Receiver\
    text Text Message body\
    media_url String Attachment (optional)\
    is_read Boolean Read status\
    sent_at Timestamp Time sent

10. Scholarships Table\
    Stores scholarships uploaded by admin or AI -sourced data.\
    Field Type Description\
    scholarship_id String (PK) Unique ID\
    title String Scholarship name\
    description Text Summary\
    eligibility Text Who qualifies\
    country String Country offered\
    deadline Date Application deadline\
    link String Application link\
    tags Array Keywords\
    created_at Timestamp Upload time

11. CareerAssessments Table\
    Stores user test results for career matching.\
    Field Type Description\
    assess ment_id String (PK) Unique ID\
    user_id FK → Users.user_id Test taker\
    interests Array Selected interests\
    Field Type Description\
    skills Array Strengths/aptitudes\
    suggested_careers Array AI-generated recommendations\
    date_taken Date Date of assessment

12. Resumes Table\
    Holds user resumes built using the AI builder.\
    Field Type Description\
    resume_id String (PK) Unique ID\
    user_id FK → Users.user_id Owner\
    education Array\[Object\] List of education history\
    experience Array\[Object\] Work/volunteer experience\
    skills Array\[String\] List of skills\
    achievements Array\[String\] Awards or certificates\
    ai_suggestions Text AI-recommended improvements\
    file_url String Generated resume PDF\
    updated_at Timestamp Last updated

13. Challenges Table\
    Tracks gamified learning activities.\
    Field Type Description\
    challenge_id String (PK) Unique ID\
    title String Challenge name\
    description Text Details\
    points Int Reward points\
    participants Array\[user_id\] Students joined\
    winners Array\[user_id\] Top scorers\
    created_at Timestamp Challenge date

14. VoiceLearningLogs Table\
    For voice -based AI sessions (speech -to-text learning).\
    Field Type Description\
    session_id String (PK) Unique ID\
    user_id FK → Users.user_id Student\
    topic String Lesson topic\
    transcript Text Captured voice text\
    audio_url String Recorded file\
    duration Int Session length\
    Field Type Description\
    created_at Timestamp Date/time

15. AdminUpdates Table\
    For admin -managed content.\
    Field Type Description\
    update_id String (PK) Unique ID\
    type Enum ("blog", "notification", "personality") Update type\
    title String Update title\
    content Text Message body\
    image_url String Optional image\
    created_by FK → Users.user_id Admin who posted\
    created_at Timestamp Date created

Entity Relationships Summary\
Relationship Type\
Users ↔ Posts 1:N Posts ↔ Comments 1:N Users ↔ Groups N:M\
Relationship Type\
Groups ↔ GroupMembers 1:N Users ↔ Messages 1:N (Sender/Receiver)\
Users ↔ Mentorship 1:N (Mentor/Mentee)\
Users ↔ TutorClassrooms 1:N (Tutor)\
TutorClassrooms ↔ ClassDiscussions 1:N Users ↔ Resumes 1:N Users ↔
CareerAssessments 1:N Users ↔ Challenges N:M\
Users ↔ Scholarships N:M (bookmarking or applying)

Akeko+ Featur e Priority Plan\
MVP (Phase 1 -- Launch Version)\
Goal: Build a solid, usable version focused on student engagement,
mentorship, and foundational AI tools.\
1. Core Foundation\
• Flutter mobile app (Android & iOS)\
• Firebase backend (Auth, Firestore, Storage)\
• Admin web panel (Flutter Web or React)\
• Secure login/signup with role selection (Student or Mentor)\
• Basic user profiles (bio, education, interests, photo)\
• Role -based dashboard (Student / Mentor / Admin)

2.  Student Features\
    • AI Career Chatbot (simple LLM API integration)\
    • Resume Builder (template -based, text -only at first)\
    • Study Community (post, like, comment, view profiles)\
    • Direct messaging (1 -to-1) • Basic gamification (points + badges)\
    • Explore section (career articles, blog posts, updates)\
    • Push notifications (new post, comment, message)

3.  Mentor Features\
    • Mentor registration and verification form\
    • Mentor dashboard (profile, availability, mentee requests)\
    • Chat with mentees\
    • Post educational or career content\
    • View and respond to mentorship requests

4.  Admin Features\
    • Admin login and dashboard\
    • Manage users (approve mentors, deactivate accounts)\
    • Manage content (blogs, posts, announcements)\
    • Analytics: user growth, post engagement, active mentors\
    • Send broadcast notifications

5.  AI Features (Basic Integration)\
    • Career chatbot (LLM integration for guidance)\
    • Resume AI suggestions (using LLM)\
    • Simple recommendation engine for blog/career content

6.  System Management\
    • Role -based access control\
    • Firebase Firestore data models\
    • Error handling, session management, and analytics

Phase 2 -- AI Expansion and Advanced Social Layer\
Goal: Introduce deeper AI integration, improved community interaction,
and engagement tools.\
1. AI Enhancements\
• Advanced RAG pipeline (context -aware career advice)\
• Voice -based AI learning (speech -to-text and text -to-speech)\
• AI feedback on resumes and interview preparation\
• Personalized learning feed (based on student's goals/interests)

2.  Mentorship Improvements\
    • In-app video mentorship session\
    • Mentor ratings and feedback\
    • Mentor achievements and ranking\
    • Mentor suggestion engine (AI -based matching)

3.  Community Upgrade\
    • Group creation and admin management\
    • Reactions (like, celebrate, insightful, etc.)\
    • User tagging, mentions, and post sharing\
    • Forum topics and threaded discussions

4.  Gamification Boost\
    • Weekly and monthly challenges\
    • Leaderboards\
    • Reward store (redeem points for mentorship slots or premium
    templates)

5.  Admin Improvements\
    • Detailed analytics dashboard (daily users, session time, top
    posts)\
    • Advanced moderation tools (flagged posts, AI toxicity detection)\
    • Content scheduling (auto -posts, featured mentors, etc.)

Phase 3 -- Personalization & Ecosystem Expansion\
Goal: Transform Akeko+ into a complete AI -powered learning and career
ecosystem.\
1. Smart Career Ecosystem\
• AI career path recommendation using vector database\
• Skill-gap analysis and learning suggestions\
• Integration with external course APIs (Coursera, Udemy, etc.)\
• Scholarship Finder (tailored by course or country)

2.  Voice & Accessibility\
    • Full voice command navigation\
    • Audio learning modules (for low -literacy users)\
    • Local language translation (Yoruba, Hausa, Igbo)

3.  Resume & Portfolio Expansion\
    • Resume templates with design themes\
    • AI Cover Letter and Statement of Purpose generator\
    • Portfolio showcase for tertiary students

4.  Mentorship Ecosystem\
    • Public mentor directory\
    • AI mentor assistant (helps mentors prep sessions)\
    • Mentor community hub

5.  Enterprise and School Integrations\
    • Institutional dashboard for schools or clubs\
    • School -wide challenges and leaderboards\
    • Bulk student registration and reporting

6.  Monetization (Optional Future)\
    • Premium mentorship sessions\
    • Paid resume templates\
    • Sponsored content or skill courses\
    • In-app purchase of AI credits

Summary Roadmap\
Phase Duration Focus\
Phase 1 (MVP) 3--5 months Core app, community, AI career chat, resume
builder\
Phase 2 4--6 months Advanced AI, gamification, group discussions, video
mentorship\
Phase Duration Focus\
Phase 3 6+ months Full personalization, scholarships, integrations,
monetization

🗂 Akeko+ Data Schema Overview\
1. Users Collection\
Holds details for both students and mentors (differentiated by
userType).\
Fields:\
• userId (string, auto -generated)\
• fullName (string)\
• email (string)\
• phone (string)\
• userType (enum: "student", "mentor", "admin") • profilePic (string -
URL)\
• bio (string)\
• skills (array\[string\])\
• interests (array\[string\])\
• institution (string)

• courseOfStudy (string)\
• level (string)\
• experience (string - for mentors)\
• verified (bool - true for vetted mentors)\
• followers (array\[userId\])\
• following (array\[userId\])\
• createdAt (timestamp)\
• updatedAt (timestamp)

2.  Posts Collection\
    For social feed posts, shared by both students and mentors.\
    Fields:\
    • postId (string)\
    • authorId (string)\
    • content (string)\
    • mediaUrl (string, optional)\
    • likes (array\[userId\])\
    • commentsCount (int) • createdAt (timestamp)

3.  Comments Collection\
    Each post can have multiple comments.\
    Fields:\
    • commentId (string)\
    • postId (string)\
    • authorId (string)\
    • content (string)\
    • createdAt (timestamp)

4.  Groups Collection\
    Study and discussion groups created by users.\
    Fields:\
    • groupId (string)\
    • name (string)\
    • description (string)\
    • createdBy (userId)\
    • members (array\[userId\])\
    • createdAt (timestamp)

5.  Messages Collection\
    Direct messaging between users.\
    Fields:\
    • messageId (string)\
    • senderId (string)\
    • receiverId (string)\
    • messageText (string)\
    • mediaUrl (string, optional)\
    • createdAt (timestamp)\
    • read (bool)

6.  Mentorship Applications Collection\
    Stores mentor registration and vetting data.\
    Fields:\
    • applicationId (string)\
    • userId (string)\
    • qualification (string)\
    • experienceYears (int) • portfolioLinks (array\[string\])\
    • status (enum: "pending", "approved", "rejected")\
    • adminNote (string)\
    • submittedAt (timestamp)

7.  Scholarships Collection\
    Admin or AI -curated scholarship updates.\
    Fields:\
    • scholarshipId (string)\
    • title (string)\
    • description (string)\
    • eligibility (string)\
    • country (string)\
    • deadline (date)\
    • link (string)\
    • tags (array\[string\] - e.g., "engineering", "undergraduate")\
    • createdAt (timestamp)

8.  AI Career Advisor Logs\
    Tracks user queries and AI responses for analytics.\
    Fields:\
    • sessionId (string)\
    • userId (string)\
    • question (string)\
    • response (string)\
    • createdAt (timestamp)

9.  Resume Builder Collection\
    Stores resume data for users using the AI builder.\
    Fields:\
    • resumeId (string)\
    • userId (string)\
    • personalInfo (object)\
    • education (array\[object\])\
    • experience (array\[object\])\
    • skills (array\[string\])\
    • achievements (array\[string\])\
    • downloadUrl (string)\
    • createdAt (timestamp)\
    • updatedAt (timestamp)

10. Gamified Challenges Collection\
    For career and learning engagement.\
    Fields:\
    • challengeId (string)\
    • title (string)\
    • description (string)\
    • points (int) • deadline (timestamp)\
    • participants (array\[userId\])\
    • winners (array\[userId\])

11. Admin Updates (Blog, Notifications, Personality of the Week)\
    Fields:\
    • updateId (string)\
    • type (enum: "blog", "notification", "personality")\
    • title (string)\
    • content (string)\
    • imageUrl (string)\
    • createdBy (userId)\
    • createdAt (timestamp)

12. Voice Learning Logs\
    For tracking voice -based AI learning sessions.\
    Fields:\
    • sessionId (string)\
    • userId (string)\
    • topic (string)\
    • transcript (string)\
    • audioUrl (string)\
    • duration (int) • createdAt (timestamp)

13. Analytics / System Logs\
    Optional but important for tracking user engagement.\
    Fields:\
    • logId (string)\
    • userId (string)\
    • event (string)\
    • details (object)\
    • timestamp (timestamp)

Home Page\
1. Overview\
The Home Page serves as the user's main dashboard for exploring posts,
trending forums, and classrooms, while the BottomBar now features a
Toolkits tab that opens a modal pop -up screen showing all the quick
links in one clean view.

2.  Global App Bar (Persistent)\
    Elements:\
    • Left (Profile Picture): Opens profile or settings page.\
    • Center (Search Bar): Smart search across users, posts, classrooms,
    forums, and mentors.\
    • Right (Icons):\
    • Inbox: Direct messages (with unread badge).\
    • Notifications: Likes, comments, menti ons, and class invites.\
    • (Removed "Tools" icon since Toolkits is now in BottomBar)\
    Behavior:\
    • Visible across all pages.\
    • Includes a global "quick post" icon or FAB below for content
    creation.

3.  Home Feed Sections\

```{=html}
<!-- -->
```
(a) Trending Posts\
    • 4--5 most engaged posts . • Post cards with profile, timestamp,
    content, and reactions.\
    • "View All Posts" → Community Feed.\
(b) Trending Forums\
    • 3 most active forums (based on participation).\
    • Each with forum name, topic, and "Join Forum" button.\
    • "View All Forums" → Forum Page.\
(c) Tr ending Classrooms\
    • 3 trending classrooms (based on new enrollments).\
    • Each with title, tutor, member count, and "Join Class".\
    • "View All Classrooms" → Classroom Page.\
(d) Featured Highlights\
    • Horizontal scroll carousel showing:\
    • Mentor of the Week\
    • Featured Scho larship\
    • Latest Blog/Story\
    • Upcoming Challenges\
(e) Recommended for You\
    • Personalized list of posts, classes, and forums based on interests
    or career goals.\
(f) Suggested Users / Mentors\
    • Horizontal list showing verified mentors, top tutors, or active
    students with "Follow" or "Request Mentorship" buttons.\
(g) Motivational or AI Tip Card (Future)\
    • A rotating card (e.g., "You're a natural problem solver ---
    explore Engineering careers.")

```{=html}
<!-- -->
```
4.  Floating Action Button (FAB)\
    A central "+" button that expands to:\
    • Create Post\
    • Start Forum\
    • Create Classroom\
    • Ask Question\
    (Focused only on content creation --- Toolkits are now separate.)

5.  Global Bottom Navigation Bar (Updated)\
    Tab Icon Description\
    Home Main dashboard with trending content\
    Tab Icon Description\
    Classrooms All active and joi ned classrooms\
    Forums Discussion forums and study groups\
    Mentors Browse, follow, or request mentorship\
    Toolkits Opens popup with all quick tools\
    Behavior:\
    • Global and persistent.\
    • Active tab is highlighted.\
    • Toolkits tab does not navigate , it triggers a modal popup screen
    with all quick links.\
    • Works with IndexedStack or ShellRoute in Flutter for fast
    switching.

6.      Toolkits Popup Screen (Modal)  

    How it Works:\
    • When the user taps the Toolkits icon , a popup (modal bottom
    sheet) appears.\
    • The s heet shows all quick tools in a 3-column grid layout , with
    icons and short labels.\
    Example Layout:\
    Icon Label\
    Career Test\
    Resume Builder\
    Scholarships\
    Find Tutor\
    Icon Label\
    Mentorship Hub\
    Practice Quiz\
    🗣 Voice Learning\
    🕹 Gamified Challen ges Career Blog / Tips\
    Additional Elements:\
    • Optional search bar at top: "Search Tools..."\
    • Scrollable area for future tools.\
    • Button at bottom: "View All Tools →" (future dedicated Tools
    page).\
    UI Behavior:\
    • Smooth Material transition from bottom.\
    • Dismis s on swipe down or tap outside.\
    • Works consistently on Android, iOS, and web.

7.  Why This Works Best\
    Keeps the bottom bar balanced and professional\
    Tools are one tap away (easy discoverability)\
    Home page stays clean --- no visual clutter\
    Scalable --- can add more tools later without redesigning\
    Familiar feel like "Shortcuts" or "Quick Actions" in modern apps

8.  Future Enhancement (Post -MVP)\
    Later, the Toolkits modal can evolve into a full screen "Student
    Toolbox" page with:\
    • Tool categories (Career, Study, Growth)\
    • Recently used tools\
    • Personalized AI suggestions\
    (e.g., "Try Resume Builder --- you recently searched scholarships.")

    Final Summary (Updated Navigation)\
    Section Purpose\
    App Bar Search, Inbox, Notifications, Profile\
    Home Feed Posts, Forum s, Classrooms, Highlights\
    Bottom Bar Home, Classrooms, Forums, Mentors, Toolkits\
    Toolkits Modal Access all quick links (Career Test, Resume, Tutor,
    etc.)\
    FAB Create Post, Forum, Classroom, or Question

    Akeko+ App -- Signup & Onboarding Flow\

9.  Over view\
    The signup and onboarding flow of Akeko+ is designed to create a
    smooth, role -based experience for all users --- whether they are
    Students , Mentors , or Tutors . Every new user goes through a
    guided onboarding process that introduces the app, collects role
    -specific details, and ensures complete profiles before accessing
    the main dashboard.\
    Both Google and Email/Password signups are supported through
    Firebase Authentication.

10. Onboarding (First -Time App Launch)\
    Objective\
    To introduce users to Akeko+, its purpose, and its features in an
    engaging way while collecting initial information like user role
    before account creation.\
    Flow Overview\

11. Welcome Screen\
    • Displays the logo, tagline, and buttons:\
    • "Get Started"\
    • "Sign In" (for existing users)\
    • Option to change theme or language (future version).\

12. Intro Slides (3 --4 Pages)\
    • Each slide highlights a core feature:\

13. Career Discovery -- "Find your best path through smart guidance."\

14. Learn with Tutors -- "Join classrooms and solve tough problems."\

15. Connect with Mentors -- "Get advice from real professionals."\

16. Build Your Future -- "Prepare for exams and scholarships."\
    • "Skip" and "Next" buttons provided.\
    • Finishes with "Choose Role" screen.\

17. Role Selection Screen\
    • Dropdown or segmented buttons:\
    • Student\
    • Mentor\
    • Tutor\
    • Required selection before proceeding to signup.\
    • Selected role is stored temporarily in app state.

18. Signup Flow (Role -Based)\
    Signup Options\
    After selecting a role, users can choose between:\
    • Sign Up with Google\
    • Sign Up with Email\
    Both methods route to a Profile Completion Form after account
    creation.

A. Google Signup Flow\
Step 1: Role Selection\
User selects their role (Student, Mentor, or Tutor) before initiating
Google sign -in. Step 2: Authentication\
• User authenticates through Google.\
• Firebase returns:\
• Full name\
• Email\
• Profile photo (optional)\
• A temporary Firestore user record is created:\
json

{ "uid": "googleUID", "name": "John Doe", "email": "john@gmail.com",
"role": "student", "isProfileComplete": false, "createdAt": "timestamp"
}\
Step 3: Profile Completion Form\
Based on the role selected, the user is redirected to a detailed profile
completion form.\
Role Required Fields\
Student Education Level, School Name, Course/Interest, Language,
Country\
Mentor Professional Title, Experience, Bio, Field of Mentorship,
LinkedIn (optional)\
Tutor Subject Area, Experience Level, Qualification, School (optional)\
Step 4: Submit Profile\
• On submission, Firestore updates:\
• Adds the new form fields.\
• Changes isProfileComplete to true . • User is redirected to Profile
Page for confirma tion and greeting.\
• From there → user proceeds to Home.

B. Email Signup Flow\
Step 1: Role Selection\
Same dropdown is used before signup.\
Step 2: Email Form\
Displays fields:\
• Full Name\
• Email\
• Password\
• Confirm Password\
Step 3: Authentication\
• Firebase creates user.\
• Firestore adds initial record:\
json

{ "uid": "emailUID", "name": "Jane Doe", "email": "jane@example.com",
"role": "mentor", "isProfileComplete": false }\
Step 4: Profile Completion Form\
Immediately after registration, user is directed to the same
role-specific form as Google users.\
Step 5: Submit & Redirect\
• Firestore updates profile info.\
• Redirect to Profile Page → then to Home Dashboard.

4.  Post -Registration Flow\
    Profile Page\
    • Displays the user's complete details (from role -specific form).\
    • Button: "Go to Home" or "Explore Akeko+".\
    • For mentors/tutors → status may show:\
    • Pending Verification until approved by admin . Returning Users
    (Sign -In Flow)\

5.  Google Sign -In • Authenticates through Firebase.\
    • Checks isProfileComplete:\
    • If false → redirects to completion form.\
    • If true → goes to Home.\

6.  Email Sign -In • Email and password login.\
    • Same completion check before dashboard redire ct.

7.  UI/UX Guidelines\
    Element Design Suggestion\
    Onboarding Slides Clean illustrations (career, school, mentorship).\
    Element Design Suggestion\
    Role Selection Dropdown or 3 toggle buttons (Student / Mentor /
    Tutor).\
    Form Design Use step progress indicators like "Step 2 of 2 --
    Complete Your Profile."\
    Validation Real -time validation for required fields.\
    Accessibility Clear input hints, error messages, and contrast
    compliance.\
    Routing Use named routes and route guards to prevent skipping
    forms.\
    Profile Page Highlight the role (Student, Mentor, or Tutor) clearly
    at the top.

8.  Data Structure Summary\
    Firestore Collection: users\
    Field Type Description\
    uid String Firebase user ID\
    name String Full name\
    email String User email\
    role String "student", "mentor", or "tutor"\
    isProfileComplete Boolean Profile completion status\
    educationLevel String Student's level (if applicable)\
    school String School name\
    Field Type Description\
    careerInterest Array User's interest areas\
    subject String Tutor's teaching subject\
    experience String Mentor/Tutor experience years\
    bio String Short bio\
    photoUrl String Profile image\
    createdAt Timestamp Account creation date

9.  Flow Summary (Visual Outline)\
    css

\[Welcome\]\
↓ \[Intro Slides\]\
↓ \[Select Role: Student / Mentor / Tutor\]\
↓ ┌─────────────── ┬────────────────┐\
│ │ │\
▼ ▼ ▼ Google Signup Email Signup Returning Login\
│ │ │\
▼ ▼ │ \[Auth Success\] \[Create Account\] │\
│ │ │\
▼ ▼ ▼ \[Profile Completion Form (Role -Based)\]\
│ ▼ \[Save Profile → Profile Page\]\
│ ▼ \[Home Dashboard\]

8.  Future Enhancements\
    Feature Description\
    Phone Number / OTP Signup Add option for users without email
    access.\
    Institutional Signup Bulk registration for schools or mentorship
    programs.\
    AI-Powered Onboarding Assistant Voice/text guidance for users during
    registration.\
    Biometric Login Enable Face ID or Fingerprint for faster login.\
    Progress Tracker Visual bar showing setup completion.

9.  Developer Notes\
    • Firebase Authentication:\
    Handles both Google and Email signups.\
    • Firestore:\
    Stores extended user info beyond authentication.\
    • Route Guards:\
    Redirect incomplete profiles to the correct form.\
    • Error Handling:\
    Catch Firebase Auth exceptions (email exists, weak password, etc.)
    and show user -friendly alerts.\
    • Testing Checklist:\
    • Verify new account creation for each role.\
    • Ensure profile completion redirect works.\
    • Confirm profile data persists after app restart.

    Summary\
    The Akeko+ signup and onboarding system ensures that:\
    • Every user selects a role before creating an account.\
    • Profile data is complete and standardized.\
    • Mentors and tutors go through admin verification.\
    • Google and email users experience identical onboarding logic.\
    • The journey ends on the user's profile page --- confirming a
    complete setup.

    Akeko+ User Profile Page -- Full Breakdown

    Overall Concept\
    The profile page should feel like a mix of:\
    • LinkedIn -style identity , showing career info and achievements\
    • Coursera -style learning progress , showing classes and
    challenges\
    • Social -style interaction , allowing follow, message, and
    engagement\
    It should also serve as a central hub --- from where a user can
    manage their account, activities, and visibility across the
    platform.

    Layout Structure\
    A. Top Section -- User Header (Profile Overview)\
    Design:\
    • A rounded profile picture (editable)\
    • Name & role badge (Student / Mentor / Tutor)\
    • Short tagline (e.g., "Aspiring Data Scientist" or "Physics
    Tutor")\
    • Location and school/workplace\
    • Optional: a simple progress ring showing Profile Completion %\
    Actions:\
    • Edit Profile button (if it's your own profile)\
    • Follow / Message buttons (if viewing someone else's profile)\
    Example:\
    csharp

\[Profile Photo \] John Doe Student\
"Building a future in Software Engineering"\
Lagos, Nigeria \| University of Ibadan\
\[Edit Profile \]

B. Middle Section -- Profile Tabs\
This section organizes all user content and activity into separate
tabs.\
Tab Description\
About Shows personal info, bio, education/work, interests\
Posts All posts made by the user in the community\
Classrooms Lists joined (or created) classrooms\
Forums Lists joined forums and contributions\
Badges / Challenges Shows earned points, achievements, or learning
progress\
Tab Description\
Resume / Portfolio Displays CV or generated resume (for mentors/tutors)\
Each tab can use a horizontal scrollable bar (like in social media
apps).

C. About Tab (Detailed Information)\
Field For Students For Mentors For Tutors\
Name & Role\
School / University Optional Optional\
Education Level - Optional\
Career Interests - - Bio / About Me\
Skills & Strengths\
Languages\
Area of Expertise -\
Experience -\
Contact Info (email link or hidden)\
Profile Completion Indicator

D. Posts Tab\
• Displays all user posts (like on Home feed)\
• Each card shows post text, image, likes, and comments\
• Options:\
• Edit / Delete (for own posts)\
• Like / Comment (for others)\
• Shows count: "Posts: 12"

E. Classrooms Tab\
• Shows classrooms user has:\
• Joined (for students)\
• Created (for tutors)\
• Displays:\
• Class title, tutor name, and subject\
• Join date, progress, and rating\
• Button to "Go to Class"

F. Forums Tab\
• Lists all forums user has joined or started\
• Displays forum name, category, and total members\
• "Go to Forum" button to continue discussions

G. Badges / Challenges Tab\
• Shows gamified progress\
• Displays badges for:\
• Quiz performance\
• Daily learning streak\
• Community contribution\
• Mentor activity or teaching sessions\
• Optional leaderboard preview ("You rank #3 in your region")

H. Resume / Portfolio Tab\
• Students:\
• View AI -generated resume (or create one)\
• Edit or download as PDF\
• Mentors/Tutors:\
• Display experience summary, qualifications, certifications\
• Upload or generate portfolio file\
• Show professional links (LinkedIn, GitHub, personal site)

Action Buttons (Based on Role)\
Role Actions Available\
Student Edit Profile, Take Career Test, Create Post, Join Forum/Class\
Mentor Edit Profile, Approve Mentorship Requests, Create Post\
Tutor Edit Profile, Create Classroom, View Enrolled Students\
All Roles Message, Follow, Share Profile

Floating Options (Own Profile)\
• Edit Profile\
• Settings\
• Privacy & Visibility (toggle "Public/Private Profile")\
• Logout

Global UI & Navigation\
Header Actions:\
• AppBar title: "Profile"\
• Left: Back button or home icon\
• Right: "Edit" or settings icon\
Persistent Elements:\
• BottomBar still visible (Home, Forum, Classrooms, etc.)\
• Scroll -based hiding AppBar when viewing long lists (like posts)

Smart Enhancements (Future Additions)\
A. Career Progress Summary Widget\
A progress bar on top showing:\
• Career readiness level (based on tests, activities)\
• Example: "Your Career Growth Score: 72% --- Keep learning!"\
B. AI Insights Panel\
Personalized insight like:\
"You've been most active in Science -related classrooms --- want to
explore scholarships in that field?"\
C. Public Profile Link\
• Each user can have a shareable profile link like:\
bash

akeko.app/profile/john_doe\
• Viewable with limited info for non -users.\
D. Achievements Snapshot\
Mini cards showing:\
• "Completed 5 quizzes"\
• "Mentored 3 students"\
• "Joined 4 classrooms"

Data Points (Firestore Structure Example)\
json

{ "uid" : "user123" , "name" : "John Doe" , "role" : "student" ,
"photoUrl" : "https://image.com/john.png" , "school" : "University of
Lagos" , "educationLevel" : "Tertiary" , "bio" : "Aspiring software
engineer passionate about AI and data." , "skills" : \["Python" ,
"Critical Thinking" , "Teamwork" \], "badges" : \["QuizMaster" ,
"MentorBuddy" \], "joinedClassrooms" : \["class01" , "class02" \],
"forums" : \["forumA" , "forumB" \], "resumeUrl" :
"https://firebase.storage/resume.pdf" , "followers" : 102, "following" :
88, "isPublic" : true }

Profile Page by Role Summary\
Element Student Mentor Tutor\
Header Info\
Career Interests - - Bio & Skills\
Posts\
Classrooms Joined - Created\
Forums\
Resume / Portfolio\
Mentorship Area - - Follow / Message\
Edit / Settings

Example User Journey\
1. Student signs up → Completes profile → Visits Profile Page\
• Sees "Profile 80% complete" → Adds missing info.\
• Uploads resume or joins classroom.\
• Shares profile with friends.\
2. Mentor logs in → Visits Profile Page\
• Sees "3 pending mentorship requests."\
• Views mentee list and adds new post.\
3. Tutor visits profile\
• Creates a new classroom.\
• Views enrolled students and engagement stats.

Summary\
The Akeko+ Profile Page should:\
• Showcase a user's identity, growth, and activity.\
• Adapt based on user role (student, mentor, tutor).\
• Serve as both personal dashboard and public representation.\
• Be dynamic, interactive, and easily editable.\
• Include tabs for About, Posts, Classrooms, Forums, Badges, Resume . •
Eventually integrate AI-driven insights and progress summaries.

              Akeko+ Mentorship Module – Design and Feature Overview  

Purpose\
To connect students and young adults with verified mentors who can guide
them in:\
• Career decisions\
• Skill development\
• Academic paths\
• Life or professional advice\
This module should provide a structured yet flexible mentorship
experience with profile visibility, mentorship requests, chat
communication, and feedback .

User Roles in Mentorship\
Role Description\
Student (Mentee) Can browse mentors, send mentorship requests, and
communicate with accepted mentors.\
Mentor Can manage requests, chat with mentees, post career content, and
view feedback.\
Admin Verifies mentors before approval, manages categories, handles
reports and complaints.

Flow Overview (Mentorship Journey)\
pgsql

Mentor Registration → Admin Approval → Appears in Mentor List →\
Student Browses Mentors → Sends Request → Mentor Accepts →\
Mentorship Connection Established → Communication + Feedback

Mentor Registration & Verification\
Mentor Registration Form:\
Mentors register with additional info during onboarding or later via the
"Become a Mentor" page.\
Fields:\
• Full Name\
• Email (auto from signup)\
• Phone Number (optional)\
• Title / Profession (e.g., Software Engineer)\
• Years of Experience\
• Field(s) of Expertise (multi -select: Tech, Medicine, Business, etc.)\
• Short Bio / Mentorship Philosophy\
• LinkedIn or Portfolio Link\
• Profile Picture\
• Availability (e.g., "2 mentees per month")\
Uploads (optional but useful):\
• Work ID or certificate (PDF, image)\
After Submission:\
• Status = "Pending Verification"\
• Admin reviews and approves/rejects via Admin Panel.

Admin Verification:\
Admin can:\
• View mentor details and supporting docs.\
• Approve, Reject, or Request More Info.\
• Once approved:\
• Mentor becomes visible in the public mentor list.\
• Email/notification sent: "You're now a verified Akeko+ Mentor!"

Discover & Browse Mentors\
Mentor Listing Page\
Available to all students and users under the "Mentors" tab (from
BottomBar).\
Filters & Search:\
• Field/Industry (Tech, Health, Art, etc.)\
• Experience Level\
• Availability (Accepting mentees)\
• Country or Region\
Mentor Card Display:\
• Profile Picture\
• Name + Profession\
• Years of Experience\
• Field Tags\
• Short bio snippet (2 lines)\
• "View Profile" button

Mentor Profile Page\
When a student taps "View Profile":\
• Full mentor details shown (bio, expertise, experience, mentees count)\
• Button: "Request Mentorship"\
If already connected:\
• Button becomes "Message Mentor"\
• Shows status: Active or Paused

Mentorship Request System\
Student Flow:\
• Click "Request Mentorship"\
• Confirmation modal:\
"Are you sure you want to send a mentorship request to John Doe?"\
• Optional message input (e.g., "I'm interested in pursuing software
engineering.")\
• Request saved in Firestore → mentorship_requests collection.\
Request Object Example:\
json

{ "id": "req_001" , "menteeId" : "student123" , "mentorId" : "mentor456"
, "status" : "pending" , "message" : "Interested in tech career advice."
, "createdAt" : "timestamp" }

Mentor Flow:\
• Gets notification: "New mentorship request from Jane."\
• Opens "Mentorship Requests" page:\
• Can Accept / Decline / View Profile.\
• Upon Accept , the system:\
• Adds a record to mentorship_connections . • Sends confirmation to
student.\
• Upon Decline , sends polite notification to student.

Mentorship Connection & Communication\
Once accepted:\
• The mentor and mentee are now linked under mentorship_connections .
Features for Active Connection:\
• Direct Chat (1 -to-1) • Option to schedule sessions (text -based
reminder)\
• Notes section (mentor can jot down session notes)\
• Mentee progress tracker (basic for now: date joined, topics covered)\
Firestore Example:\
json

{ "connectionId" : "conn_001" , "mentorId" : "mentor456" , "menteeId" :
"student123" , "status" : "active" , "startDate" : "timestamp" ,
"chatId" : "chat_001" }

Communication System\
Chat Interface\
• Based on Firestore real -time updates\
• Supports:\
• Text messages\
• Attachments (PDF, images)\
• Emoji\
• Future upgrade: voice or video call integration (later phase)\
Features:\
• Mentee can only message mentor after acceptance.\
• Chat displays both names, profile pictures, and online status.\
• Each conversation auto -archives after mentorship ends.

Mentorship Management (Mentor Dashboard)\
Mentors can:\
• See a list of current mentees (with profile pictures and join date)\
• View pending requests\
• End mentorships (with confirmation)\
• Leave private notes per mentee (not visible to student)

    Mentee Dashboard  

Students can:\
• View all mentors they are connected with.\
• See mentorship request statuses (Pending, Accepted, Declined).\
• Message mentors or end mentorship (with reason).\
• View history of completed mentorships.

     Feedback & Rating System  

After a mentorship session ends:\
• Mentee prompted to rate the mentor (1 --5 stars)\
• Optional short feedback comment.\
Feedback stored in Firestore:\
json

{ "mentorId" : "mentor456" , "menteeId" : "student123" , "rating" : 4.5,
"comment" : "Really helpful and encouraging!" , "createdAt" :
"timestamp" }\
Mentor's average rating displays on their public profile.

     Admin Tools  

Admin panel includes:\
• Approve/Reject mentors\
• Monitor mentorship requests\
• View reports or flagged users\
• Remove inactive or fraudulent mentors\
• Analytics (Top mentors, total mentorships, average ratings)

     Notifications  

Push notifications for:\
• Mentor Approval\
• New Request\
• Request Accepted / Declined\
• New Message\
• Feedback Received

     Optional Enhancements (Future)  

• Group Mentorship Sessions (1 mentor → multiple mentees)\
• Mentorship Events (scheduled live webinars)\
• AI mentor recommendations (after career test, later phase)\
• Mentorship certificates (for mentors and mentees)\
• Mentorship analytics (average time, fields, satisfaction rate)

Summary Table\
Feature Student Mentor Admin\
View Mentor List\
Send Request\
Approve/Decline\
Chat\
End Mentorship\
Rate Mentor (view only)\
Post Content\
Verify Mentor

Development Phases (for MVP)\
Phase Focus Features\
Phase 1 Core Mentorship System Registration, Approval, Mentor List,
Requests, Chat\
Phase 2 Feedback & Dashboard Ratings, Notes, Analytics, Notifications\
Phase 3 Advanced Features Group Mentorship, Certificates, AI Pairing

    Akeko+ Tutor & Classroom System – Detailed Design Overview  

Purpose\
To provide a space where verified tutors can create interactive
classrooms , teach specific subjects, share learning materials, and
engage with students in real time or asynchronously.\
The goal is to help students learn topics better , prepare for WAEC,
JAMB, and tertiary courses , and access personalized tutoring within the
app.

Core Roles\
Role Description\
Tutor Can create, manage, and teach in classrooms; upload content,
quizzes, and announcements.\
Student Can browse, join, learn from, and interact in classrooms.\
Admin Approves tutor registration, moderates classroom activities, and
manages reported content.

General Flow\
pgsql

Tutor Registration → Admin Verification → Tutor Creates Classroom →\
Student Browses Classrooms → Joins Class → Interacts (Lessons,
Discussions, Quizzes)

Tutor Registration\
Tutors are either verified mentors or users who opt to become one.\
Registration Fields:\
• Full Name\
• Profession / Subject Specialty (e.g., Mathematics, Physics, English)\
• Teaching Experience (in years)\
• Bio / Teaching Philosophy\
• Qualification (upload certificate or teaching sample)\
• Availability (e.g., "Evenings only")\
• Profile Picture\
Verification Flow:\
• Tutor submits form → Pending review → Admin approves/rejects →
Notification sent.\
• Once approved, "Create Classroom" button becomes active.

Classroom Creation\
A. Tutor Side\
Tutors can create a classroom via:\
Dashboard → "Create New Classroom"\
Form Fields:\
• Classroom Title (e.g., "SS2 Physics Mastery")\
• Subject Category (selectable list)\
• Description / Course Outline\
• Target Level (Junior, Senior, Tertiary)\
• Duration / Schedule\
• Thumbnail Image (optional)\
• Access Type: Free or Premium (future option)\
After creation:\
• Class gets a unique code & link.\
• Appears under "My Classrooms".

Classroom Structure\
Each classroom has its own micro -community.\
Main Sections:\
1. Overview\
• Tutor details\
• Description & schedule\
• Join / Leave button\
• Active students count\
2. Lessons Tab\
• List of uploaded lessons (videos, notes, links, docs)\
• Can be organized by modules (e.g., "Mechanics", "Electricity")\
3. Discussion Tab\
• A mini forum where students post questions and interact.\
• Tutor moderates the discussion.\
4. Quizzes / Tests\
• Optional assessments created by tutors.\
• Automatic grading (multiple choice) with results tracking.\
5. Resources\
• Downloadable materials (PDFs, slides, assignments).\
6. Members\
• List of enrolled students (with profile pictures).\
• "Message Tutor" button.

Student Experience\
Discover & Join\
Students visit the Classroom Tab from the bottom bar → Browse or Search
classrooms.\
Filter Options:\
• Subject\
• Level (Secondary, Tertiary)\
• Tutor\
• Popularity\
Class Card:\
• Thumbnail\
• Title & Tutor\
• Student Count\
• "Join" Button\
Inside a Class\
Once joined:\
• Student can access lessons, discussions, and quizzes.\
• Option to "Leave Class".\
• Progress tracker (percentage of completed lessons/quizzes).\
• "Ask Tutor" quick chat button (1 -to-1 or via discussion board).

Tutor Features (Post Creation)\
Tutor Dashboard:\
• My Classrooms (list view)\
• Add Lesson (upload file, video link, or text)\
• Create Quiz (MCQs or short answer)\
• View Student Progress (quiz scores, attendance)\
• Send Announcements (push notification or in -class post)\
• End Classroom (archives it)\
Tutor Tools:\
• Upload Lesson Material (PDF, YouTube, etc.)\
• Schedule Class Live Session (future)\
• View Comments/Replies on Discussions\
• Moderate or delete posts

Discussion & Engagement\
Each class includes:\
• Discussion Thread: like a group chat or forum.\
• Post Types: Question, Note, Image, Poll.\
• Roles:\
• Tutor: Can pin, delete, or highlight top student posts.\
• Students: Can comment, reply, or react.

    Admin Oversight  

Admin Panel Controls:\
• Approve / Reject Tutors\
• Delete Inappropriate Classes or Discussions\
• View Analytics:\
• Number of active classes\
• Top subjects and tutors\
• Student participation stats

     Data Model (Simplified)  

Collections:\
tutors\
json

{ "uid" : "tutor123" , "name" : "Mr. Daniel" , "subject" : "Mathematics"
, "experience" : 5, "bio" : "Helping students understand numbers
easily." , "verified" : true }\
classrooms\
json

{ "id": "class001" , "title" : "SS2 Physics Mastery" , "tutorId" :
"tutor123" , "subject" : "Physics" , "description" : "Core concepts in
motion and force" , "level" : "Senior Secondary" , "createdAt" :
"timestamp" , "members" : \["student001" , "student002" \] }\
lessons\
json

{ "lessonId" : "lesson001" , "classId" : "class001" , "title" : "Laws of
Motion" , "contentType" : "video" , "contentUrl" :
"https://youtube.com/..." , "createdAt" : "timestamp" }\
discussions\
json

{ "classId" : "class001" , "postId" : "post001" , "authorId" :
"student001" , "text" : "Can someone explain Newton's 3rd law?" ,
"createdAt" : "timestamp" }

     Notifications  

Triggered when:\
• Tutor creates a new lesson or quiz → "New lesson added in Physics
Mastery!"\
• New student joins → "A new student joined your class."\
• Quiz posted → "Test available: Mechanics Module."

     Optional Enhancements (Future)  

Feature Description\
Live Class / Video Session Integrate Zoom, Google Meet, or Agora for
real -time lessons.\
Leaderboard Shows top students by quiz scores or participation.\
Certificates Issue class completion certificates.\
Class Analytics View student progress graphs and attendance rate.\
Premium Classes Allow paid tutoring sessions.

     MVP Development Phases  

Phase Focus Key Deliverables\
Phase 1 Core Setup Tutor registration, classroom creation, join/leave,
lessons, and discussions.\
Phase 2 Engagement & Quizzes Add quiz system, announcements,
notifications.\
Phase Focus Key Deliverables\
Phase 3 Advanced Tools Certificates, analytics, live sessions.

     Quick Summary  

Feature Student Tutor Admin\
Browse Classrooms\
Create Class\
Upload Lessons\
Participate in Discussions\
Create Quizzes\
Approve Tutors\
Send Notifications\
View Analytics (own) (all)

End Goal\
The Tutor & Classroom System transforms Akeko+ into an interactive
learning hub where verified tutors can create meaningful learning spaces
and students can access guided, subject -based education that
complements their academic growth.

Akeko+ Forum & Community System -- Updated Full Specification

1.  Overview\
    The Forum & Community System is the social and collaborative engine
    of Akeko+ . It enables students, tutors, and mentors to create or
    join discussion forums centered around academics, careers, campus
    life, and motivation.\
    Each forum serves as a community space where users can post,
    comment, and interact --- fostering peer learning and personal
    development in a moderated, structured environment.

2.  Objectives\
    • Encourage collaborative learning and knowledge sharing . • Allow
    students to form groups around shared interests like exams or campus
    topics.\
    • Enable mentors and tutors to guide discussions within relevant
    areas.\
    • Build safe and engaging communities with moderation and badges.

3.  User Roles\
    Role Capabilities\
    Student Create, join, and manage forums. Post, comment, like, and
    report.\
    Tutor Create and moderate subject -based or learning forums.\
    Mentor Create and moderate motivational or career guidance forums.\
    Admin Approve, feature, monitor, or remove forums. Moderate content
    and handle reports.

4.  Forum Categories\
    To maintain structure, each forum belongs to one category.\
    Default categories:\

5.  Exams & Study\

6.  Career & Mentorship\

7.  Campus Life & School Discussions\

8.  Motivation & Self -Development\

9.  STEM Topics\

10. General Talk\

11. Announcements (Admin only)

12. Forum Creation\
    All registered users (Student, Tutor, Mentor) can create forums.\
    Forum Creation Form:\
    • Forum Name\
    • Category (dropdown)\
    • Description\
    • Visibility: Public or Private\
    • Thumbnail (optional)\
    • Tags (keywords like "JAMB", "UNILAG", "Motivation")\
    Role Badge\
    Each forum automatically displays the creator's name and badge:\
    • Student\
    • Tutor\
    • Mentor\
    • Admin\
    Example:\
    Forum: UNILAG Freshers 2026\
    Created by: Aisha Bello \[Student\]\
    Category: Campus Life \| Members: 245

13. Forum Visibility & Access\
    Visibility Description\
    Public Anyone can join, post, and comment.\
    Private Only approved members or invited users can access.\
    Featured Created or highlighted by Admin; visible to everyone.

14. Forum Limitations & Controls (for Students)\
    To keep the system clean and scalable:\
    • Each student can create up to 3 active forums . • Forum names must
    be unique.\
    • Inactive forums (no posts for 30 days) are auto -archived.

15. Forum Home Screen (Main Tab)\
    Accessible from the global bottom navigation bar.\
    Layout:\
    • Search bar at top (search by forum name, category, or keyword).\
    • Tabs: Trending \| Joined \| Categories \| Create\
    • Forum Cards:\
    • Forum Name\
    • Creator + Role Badge\
    • Category\
    • Member Count\
    • Join / Leave Button\
    Example Card:\
    yaml

    JAMB 2026 Discussion Group\
    By: Aisha Bello \[Student \] \| Members: 245 \| Category: Exams\
    Floating Button: "Create Forum" (visible to all roles)

16. Inside a Forum\
    Header Section:\
    • Forum Name\
    • Creator (with badge)\
    • Member Count\
    • Join / Leave button\
    • Description & Rules\
    Tabs / Sections:\
    Tab Description\
    Posts Main discussion feed showing all posts.\
    Members Displays all members with their role badges.\
    Pinned Important or pinned posts (for moderators).

17. Post System\
    Create a Post:\
    Any forum member can create a post.\
    Fields:\
    • Text content\
    • Optional image, file, or video link\
    • Tags (optional)\
    Post Types:\

18. Question\

19. Discussion\

20. Media/Link\

21. Poll (future)\
    Displayed Info:\
    • Author name + badge (Student, Tutor, Mentor)\
    • Timestamp\
    • Post text and attachments\
    • Buttons: Like , Comment , Report\
    Example Post:\
    John Michael \[Tutor\]\
    "Here's how you can prepare for JAMB Chemistry in 3 months."\
    25 \| 12

22. Comment System\
    • Threaded comments (with reply nesting).\
    • Displays commenter's name + badge.\
    • Mentions allowed using @username . • Tutors and mentors can mark a
    comment as "Helpful" (highlighted).\
    Example Comment:\
    Grace \[Student\] : Thanks sir, that really helped!\
    Mr. Daniel \[Tutor\] : Glad it helped, keep practicing your past
    questions.

23. Engagement Features\
    Interaction Description\
    Like / Unlike Increases visibility of active posts.\
    Comment Threaded replies under each post.\
    Share Share post within app or externally.\
    Interaction Description\
    Report Flag inappropriate or spam content.

24. Moderation & Reporting\
    Creator / Moderator Controls:\
    • Pin or delete posts.\
    • Approve join requests (if private).\
    • Add co -moderators.\
    • Edit forum details (description, rules).\
    Reporting Flow:\
    • Any user can report a post/comment.\
    • Choose reason: Spam / Harassment / Off -topic / Misinformation.\
    • Admin receives report in dashboard.\
    • Admin can warn, mute, or remove the user or content.

25. Admin Features\
    Admin dashboard tools for:\
    • View all forums (filter by creator role, category).\
    • Approve or remove reported posts.\
    • Suspend users or lock forums.\
    • Analytics:\
    • Most active forums\
    • Top contributors\
    • Most reported categories

26. Notifications\
    Triggered automatically:\
    • "New post in \[Forum Name\]."\
    • "Someone commented on your post."\
    • "You joined \[Forum Name\]."\
    • "You were mentioned in a post."\
    • "Admin featured your forum."

27. Data Model\
    forums\
    json

{ "id": "forum001" , "title" : "UNILAG Freshers 2026" , "description" :
"For all new students to share info and connect." , "category" : "Campus
Life" , "creatorId" : "user123" , "creatorName" : "Aisha Bello" ,
"creatorRole" : "student" , "visibility" : "public" , "members" :
\["user123" , "user456" \], "createdAt" : "timestamp" , "featured" :
false }\
posts\
json

{ "id": "post001" , "forumId" : "forum001" , "authorId" : "user456" ,
"authorName" : "Mr. Daniel" , "authorRole" : "tutor" , "content" : "Tips
for staying focused during first semester." , "likes" : 12, "comments" :
5, "createdAt" : "timestamp" }\
comments\
json

{ "id": "comment001" , "postId" : "post001" , "authorId" : "user789" ,
"authorName" : "Grace O." , "authorRole" : "student" , "text" : "This
was super helpful, thank you!" , "createdAt" : "timestamp" }

17. Security & Safety\
    • Firebase security rules prevent non -members from posting.\
    • Word filter for banned content.\
    • Limit repeated posts to prevent spam.\
    • Report queue for Admin review.

18. MVP Development Phases\
    Phase Focus Key Deliverables\
    Phase 1 Core Forum Interaction Create, join, post, comment, like,
    report, badges.\
    Phase 2 Moderation & Analytics Reporting, admin dashboard, forum
    stats.\
    Phase 3 Engagement Add -ons Polls, badges, featured forums,
    leaderboards.

19. Key UI Components\
    Screen Description\
    Forum Home Tab List of trending and joined forums, search and
    filters.\
    Create Forum Screen Role -based forum creation form.\
    Forum Detail Page Posts, members, join/leave button.\
    Post Detail Page Full thread with comments.\
    Report Modal Submit report reason.\
    Notification Drawer Forum and post updates.

20. Example User Journeys\
    A. Student Creates Forum\

21. Student taps "Create Forum".

22. Fills in details: title, description, category.\

23. Forum appears under "My Forums" and "All Forums".\

24. Student posts first topic → others join and comment.\
    B. Tutor Guides Forum\

25. Tutor joins a "WAEC Science Group".\

26. Posts a resource link.\

27. Comments by students show badges → builds trust.\
    C. Admin Reviews Forum\

28. Admin views report dashboard.\

29. Sees reported post from "Campus Gossip Forum".\

30. Reviews → Warns user → Post removed.

    21. Benefits of This Model\
        • Empowers students to build learning or campus communities.\
        • Encourages collaboration between students, mentors, and
        tutors.\
        • Improves retention with constant peer discussions.\
        • Scales naturally with student -generated content.\
        • Transparent interaction with visible role badges and
        moderation.

31. Summary Table\
    Feature Student Tutor Mentor Admin\
    Create Forum\
    Join Forum\
    Post / Comment\
    Like / Share\
    Moderate Forum (own) (own) (own) (all) Feature Student Tutor Mentor
    Admin\
    Report Post\
    Approve / Feature\
    View Analytics

Final Note\
The Forum & Community System now serves as Akeko+'s heart of social
learning --- a living network where every role contributes uniquely:\
• Students start and drive discussions,\
• Tutors teach and clarify concepts,\
• Mentors motivate and advise,\
• Admins maintain safety and structure.\
It's dynamic, inclusive, and perfectly aligned with Akeko+'s mission to
guide and grow young minds through education, mentorship, and
collaboration .

       Akeko+ Scholarship Finder – Full Feature Specification  

1.  Overview\
    The Scholarship Finder Module helps users (students, undergraduates,
    and postgraduates) find, save, and apply for scholarships tailored
    to their academic level, field of study, and location preference.\
    It will include filters, notifications, admin updates, and
    bookmarking , all accessible through a clean, searchable interface
    inside the app.

2.  Core Objectives\
    • Provide verified scholarship information from trusted sources.\
    • Help students discover funding based on their preferences (course,
    level, country).\
    • Notify users of new and closing scholarships . • Allow admins to
    add or update opportunities manually.\
    • In future: enable AI-driven personalized recommendations (phase
    2).

3.  Key User Roles\
    Role Description\
    Student / User Browse, search, save, and apply for scholarships.\
    Admin Add, edit, approve, or remove scholarships. Manage updates and
    notifications.

4.  Main Features\
    Feature Description\
    Search & Filter Search scholarships by course, location, level, or
    deadline.\
    Scholarship Detail Page Full description, requirements, deadline,
    link to official website.\
    Feature Description\
    Save / Bookmark Save scholarships for later view.\
    Share Share scholarship links externally or with friends.\
    Notification Get alerts when new scholarships matching preferences
    are added.\
    Preference Setup Users can set their field of study, desired
    country, and degree level.\
    Admin Panel Integration Admins can post and manage scholarships
    through the web dashboard.

5.  User Flow\
    kotlin

Student opens Scholarship Finder →\
Searches or filters by criteria →\
Views scholarship details →\
Saves or applies ( external link) →\
Receives updates via notifications.

6.  Scholarship Categories\
    Category Examples\
    Undergraduate Scholarships WAEC graduates, college students\
    Postgraduate Scholarships Master's, PhD\
    STEM Scholarships Engineering, IT, Science\
    Category Examples\
    Art & Humanities Scholarships Literature, Arts, Languages\
    International Scholarships Study Abroad\
    Local / Government Scholarships Nigerian, African, or specific
    -state programs

7.  Search & Filter Options\
    Filter Parameters:\
    • Country (Nigeria, Canada, UK, etc.)\
    • Level (Undergraduate, Master's, PhD)\
    • Field of Study (selectable from dropdown)\
    • Funding Type (Fully / Partially funded)\
    • Deadline Range\
    • Scholarship Provider\
    • Keyword Search (e.g., "engineering", "Africa", "female")

8.  Scholarship List View\
    Each scholarship appears as a card.\
    Card Design:\
    • Title (e.g., "Chevening Scholarship -- UK 2026")\
    • Provider (e.g., UK Government)\
    • Level: Postgraduate\
    • Country: United Kingdom\
    • Deadline: March 15, 2026\
    • "View Details" or "Save" icon

9.  Scholarship Detail Page\
    Displays complete scholarship information.\
    Sections:\
    • Scholarship Title\
    • Provider Logo / Name\
    • Overview (short summary)\
    • Eligibility Requirements\
    • Field(s) of Study\
    • Application Deadline\
    • Funding Type (Full/Partial)\
    • Country / Location\
    • Application Link (opens in browser)\
    • "Save for Later" and "Share" buttons\
    Example:\
    yaml

Chevening Scholarship (UK)\
Level: Master's \| Country: United Kingdom \| Deadline: March 15, 2026

Overview:\
The Chevening Scholarship is a UK government program that offers full
funding for a one-year master's degree\
at any UK university.

Eligibility:\
- Must hold an undergraduate degree\
- Minimum 2 years work experience\
- Must return to home country after study

Apply at: chevening.org/apply

10. User Preference Setup\
    Initial Setup (Onboarding Extension)\
    When users select their education level during registration, they
    can optionally choose:\
    • Preferred countries\
    • Fields of study\
    • Degree level\
    These preferences will personalize their scholarship feed.\
    Example Preference:\
    json

{ "uid" : "user123" , "preferredCountries" : \["Nigeria" , "Canada" \],
"preferredFields" : \["Engineering" , "AI"\], "degreeLevel" :
"Undergraduate" }

11. Saved Scholarships\
    Users can save/bookmark scholarships for later viewing.\
    Saved Scholarships Page:\
    • List of saved items\
    • Sort by deadline or recently added\
    • Button: "Remove from Saved"

12. Notifications\
    Trigger Notification Example\
    New Scholarship Added (matching preference) "New Engineering
    scholarship now open for undergraduates in Canada."\
    Scholarship Deadline Reminder "Deadline approaching: DAAD
    Scholarship closes in 3 days."\
    Admin Featured Post "Featured: Top 5 fully funded scholarships this
    month."

13. Admin Panel Workflow\
    Admin Web Features:\
    • Add new scholarship (form fields below)\
    • Edit or delete scholarships\
    • Feature certain scholarships (appear at top)\
    • Filter by category, level, or deadline\
    • Send scholarship -related notifications\
    Admin Form Fields:\
    • Scholarship Title\
    • Provider\
    • Level\
    • Field of Study\
    • Country\
    • Funding Type\
    • Deadline\
    • Description / Requirements\
    • Official Link\
    • Thumbnail Image

14. Data Model (Firestore Example)\
    scholarships\
    json

{ "id": "sch_001" , "title" : "Chevening Scholarship 2026" , "provider"
: "UK Government" , "level" : "Postgraduate" , "field" : \["Business" ,
"Science" \], "country" : "United Kingdom" , "fundingType" : "Fully
Funded" , "deadline" : "2026 -03-15", "description" : "A UK government
scholarship program for master's students." , "link" :
"https://chevening.org" , "createdAt" : "timestamp" , "featured" : true
}\
user_preferences\
json

{ "uid" : "user_123" , "preferredCountries" : \["Nigeria" , "Canada" \],
"preferredFields" : \["Engineering" , "STEM" \], "degreeLevel" :
"Undergraduate" }\
saved_scholarships\
json

{ "uid" : "user_123" , "scholarshipIds" : \["sch_001" , "sch_002" \] }

15. UI/UX Flow\
    Screen Description\
    Scholarship Tab (Main) Displays featured and recommended
    scholarships based on user preference.\
    Search Screen Filter form with dropdowns and country selector.\
    Scholarship Detail Page Detailed scholarship info + Save + Share
    options.\
    Saved Scholarships Page Shows all user bookmarks.\
    Preference Setup Page Optional filter to refine recommendations.

16. Development Phases\
    Phase Focus Key Deliverables\
    Phase 1 Core Features Search, filter, save, and view scholarships.
    Admin CRUD in panel.\
    Phase 2 Notifications Alerts for new/closing scholarships.\
    Phase 3 AI Enhancement Personalized recommendations via LLM
    integration.\
    Phase 4 External Integration Pull scholarships via APIs from open
    databases.

17. Security & Data Integrity\
    • Admin -only CRUD access for scholarships.\
    • Input validation for links and dates.\
    • Auto -remove expired scholarships (via scheduled function).\
    • Filter spam or duplicate entries automatically.

18. Benefits\
    Benefit Description\
    Access to Opportunities Users find scholarships tailored to them.\
    Student Retention Keeps users checking app regularly for updates.\
    Admin Control Easy backend management and verification.\
    Scalable Can evolve into a global scholarship aggregator.

19. Example User Journey\
    Student Flow\

20. User opens Scholarship Tab .

21. Filters by "Undergraduate + Nigeria" .

22. Views "MTN Foundation Scholarship."\

23. Clicks "View Details."\

24. Saves or applies directly via link.\

25. Receives notification when new related scholarships are posted.\
    Admin Flow\

26. Logs into admin dashboard.\

27. Adds a new scholarship with deadline and link.\

28. Marks it as "Featured."\

29. Students matching the preference receive instant push notification.

30. Future Enhancements (AI & LLM Integration -- Phase 2)\
    Feature Description\
    AI Recommendation Suggest scholarships based on career test results
    and user activity.\
    Scholarship Chatbot "Find me scholarships for Computer Science in
    Canada."\
    Auto Categorization AI classifies new scholarships into correct
    categories.\
    Smart Alerts "You might like this fully funded STEM scholarship in
    Germany."

Summary\
The Scholarship Finder System bridges career dreams and funding
opportunities by connecting users to scholarships tailored to their
study field, level, and country preference.\
It's easy to manage (via admin), user -focused (personalized and
searchable), and scalable (AI -ready).\
This feature supports Akeko+'s mission by helping students not just
learn --- but also unlock global opportunities for their education and
career growth.

       Scholarship Preference System (LinkedIn -style Matching)  

Concept Overview\
Each user sets up their Scholarship Preference inside their profile (or
during onboarding).\
These preferences tell the system:\
• What kind of scholarships they're interested in\
• Where they'd like to study\
• What degree or level they're targeting\
• What field of study they prefer\
• Type of funding they want\
The system then uses these preferences to:\
• Show "Scholarship Matches for You"\
• Send notifications when matching scholarships appear\
• Prioritize results in the Scholarship Finder tab

Preference Setup UI\
When It Appears\
• During onboarding (optional step)\
• In profile settings → "Scholarship Preferences"\
• Editable anytime\
Form Fields\
Field Input Type Example Options\
Preferred Country / Region Multi -select dropdown Nigeria, Canada, UK,
Germany\
Study Level Single -select dropdown Secondary, Undergraduate, Master's,
PhD\
Field of Study / Course Multi -select dropdown or chips Engineering,
Medicine, Business, IT\
Field Input Type Example Options\
Funding Type Radio or multi -select Fully Funded, Partially Funded\
Study Mode (optional) Dropdown In-person, Online, Hybrid\
Preferred Scholarship Type (optional) Dropdown Government, NGO,
Institutional, International\
Notifications Toggle Receive updates when new matches appear

UX Flow Example\
1. User goes to profile.\
2. Clicks "Edit Scholarship Preferences."\
3. Selects:\
• Country: UK, Canada\
• Level: Master's\
• Field: Engineering, Tech\
• Funding Type: Fully Funded\
4. Clicks Save Preferences . 5. Returns to Profile page → " Scholarship
Matches for You" auto -refreshes with 3 best matches.

Display on Profile\
Under user's profile, create a card:\
Scholarship Preferences\
yaml

Country: UK, Canada\
Level: Master's\
Field: Engineering, Tech\
Funding: Fully Funded\
\[Edit Preferences \] Then below it:\
Scholarship Matches for You\
(auto -updated based on preference)

Backend Logic\
Data Model: user_preferences\
json

{ "uid" : "user123" , "preferredCountries" : \["UK" , "Canada" \],
"studyLevel" : "Master's" , "fields" : \["Engineering" , "Technology"
\], "fundingType" : \["Fully Funded" \], "notifyNewMatches" : true }\
Matching Algorithm (Simple Version)\
1. Fetch all scholarships from DB.\
2. Filter:\
• Country in user.preferredCountries\
• Level == user.studyLevel\
• Field intersects with user.fields\
• FundingType in user.fundingType\
3. Return top 3 -5 results sorted by date or relevance.\
Pseudocode\
python

for scholarship in scholarships: score = 0 if scholarship.country in
user.preferredCountries: score += 2 if scholarship.level ==
user.studyLevel: score += 3 if any(field in scholarship.field for field
in user.fields): score += 2 if scholarship.fundingType in
user.fundingType: score += 1 if score \>= 5: add_to_matches(user.uid,
scholarship. id)

Notification System Integration\
When a new scholarship is added:\
1. Cloud Function checks which users' preferences match it.\
2. Sends push notification:\
" New Fully Funded Engineering Scholarships now open in Canada!"\
When deadlines approach:\
" Reminder: One of your saved matches closes in 3 days. "

Admin Dashboard Enhancement\
When admins add scholarships, they must tag them by:\
• Level\
• Field(s)\
• Country\
• Funding type\
• Deadline\
This ensures clean data for automatic matching.

Profile + Scholarship Tab Integration\
Area Behavior\
Profile Page Displays "Scholarship Matches for You" based on preference\
Scholarship Tab "Recommended" section automatically prioritizes matches
first\
Scholarship Search Adds "Match Only" toggle filter (shows only user
-matched results)

Optional Advanced Touches\
Feature Description\
Match Strength Bar "85% match" indicator beside each scholarship\
Dynamic Updates Update matches when user edits preferences\
Bookmark + Reminder User can save scholarships and get alerts\
AI Expansion (Future) Use embeddings to match similar fields (e.g.,
"Computer Science" ↔ "Software Engineering")

Example User Journey\
Scenario:\
Ngozi, a 300 -level Engineering student in Nigeria, sets her
preferences.\
Preferences:\
• Country: UK, Germany\
• Level: Master's\
• Field: Engineering\
• Funding Type: Fully Funded\
When she visits her profile:\
" Scholarship Matches for You"\
• DAAD Scholarship -- Germany\
• Chevening -- UK • Rhodes Trust -- Oxford\
Each card has Apply Now and Save for Later .

    Database Implementation (Firestore)  

Collections:\
• /users/{uid}/preferences\
• /scholarships/{id}\
• /matches/{uid}/{scholarshipId} (optional cache)\
Security:\
• Only authenticated users can set preferences.\
• Admin -verified scholarships only appear in results.

Summary Table\
Feature Description\
Preference Setup User selects desired scholarship attributes\
Profile Integration Display current preferences & matches\
Smart Matching Dynamic matching to scholarship DB\
Notifications Alerts for new matches or deadlines\
Admin Panel Structured tagging for matchable data\
Future -ready AI-based semantic matching in later phase

            Feeds & Posting Module  

1.  Overview\
    The Feeds & Posting System allows all verified users --- students,
    tutors, and mentors --- to create and share posts that appear on the
    home feed.\
    Posts can include text, images, links (YouTube, blogs, PDFs, etc.) ,
    and tagged topics (like #Scholarships, #StudyTips, #Motivation).\
    Users can like, comment, share , and follow others, creating an
    engaging, knowledge -sharing community centered on education and
    career growth.

2.  Objectives\
    • Create a dynamic and interactive community feed.\
    • Allow users to share knowledge, opportunities, and experiences.\
    • Enable social engagement within the learning and mentorship
    ecosystem.\
    • Build credibility through user -generated educational content.\
    • Provide admins moderation control over inappropriate posts.

3.  User Roles\
    Role Permissions\
    Student Create, like, comment, share posts.\
    Tutor Create, like, comment, share, attach learning content.\
    Mentor Create, like, comment, share, post motivational stories.\
    Admin Moderate and remove reported or flagged content.

4.  Core Features\
    Feature Description\
    Create Post Text-based, with optional images, videos, or links.\
    Attach Resource Add URL to study materials (Google Drive, YouTube,
    etc.).\
    Hashtags / Tags Users can add #career, #motivation, #scholarship,
    etc.\
    Likes & Comments Real -time engagement features with counters.\
    Share Post Share within Akeko+ or externally (e.g., WhatsApp, X).\
    Report Post Report inappropriate or spam content.\
    Edit / Delete Post User can modify or remove their own posts.\
    Trending Section Shows top liked/commented posts.\
    Profile Integration User's posts appear on their profile under "My
    Posts".\
    Follow / Unfollow Optional -- to personalize feed (Phase 2).

5.  Feed Design & Behavior\
    Feed Layout\
    Each feed card shows:\
    css

\[User Profile Photo\] \[Name\] \[Badge: Student / Mentor / Tutor\]\
\[Timestamp\]

\[Post Content Text\]\
\[Attached Media or Link Preview\]

\[#tags\]\
\[Like \] \[Comment \] \[Share ↗️\] If the post contains a link, a link
preview (title, thumbnail, short snippet) appears automatically.

6.  Post Creation Flow\
    pgsql

User clicks " Create Post" →\
Type text or caption →\
Optionally add image/video or paste a link →\
Preview link ( if valid URL) →\
Add tags →\
Click Post →\
Post saved to Firestore & displayed on feed.

7.  Data Model (Firestore Example)\
    /posts/{postId}\
    json

{ "postId" : "post_123" , "authorId" : "user_001" , "authorName" : "John
Doe" , "authorRole" : "Student" , "authorPhoto" :
"https://firebasestorage.com/user123.jpg" , "content" : "Here's a good
resource on career planning!" , "mediaUrl" : "https://youtube.com/link"
, "tags" : \["#career" , "#motivation" \], "likes" : 42, "commentsCount"
: 8, "createdAt" : "timestamp" , "linkPreview" : { "title" : "Career
Planning Guide" , "description" : "Step -by-step approach to choose your
career path." , "image" : "https://site.com/thumbnail.jpg"\
}, "status" : "active" }\
/comments/{postId}/{commentId}\
json

{ "commentId" : "cmt_001" , "userId" : "user_002" , "username" : "Jane"
, "content" : "This really helped me, thanks!" , "timestamp" :
"timestamp" }

8.  Feed Algorithm (Basic Version)\
    For now (non -AI phase), the feed will show:\
    • Posts sorted by timestamp (newest first).\
    • Highlight trending posts (likes + comments \> threshold).\
    • In Phase 2, AI may rank based on engagement and interest.

9.  Home Feed Integration\
    The Home Page displays:\
    • Global feed (default).\
    • Trending topics carousel.\
    • Top 3 most active forums (from Forum Module).\
    • Top 3 classrooms (from Tutor Module).\
    • Shortcut button: Create Post . App Bar:\
    Search bar → search posts or users by name or tag.

10. Post Engagement Flow\
    Action Behavior\
    Like Toggle like/unlike instantly (Firestore counter update).\
    Comment Opens comment drawer with thread list.\
    Share Option to copy link or share to external app.\
    Report Sends alert to admin dashboard with post ID and reporter
    info.

11. Admin Features\
    Feature Description\
    Moderate Posts View flagged posts and take action (warn, delete,
    suspend user).\
    Feature Posts Highlight outstanding or educational posts.\
    Block Content Types Restrict posting of certain URLs or media types.

12. Profile Integration\
    • Profile → "My Posts" tab\
    • Displays user's own posts in card view.\
    • Posts include engagement stats.\
    • Can edit or delete directly from profile.

13. Notifications\
    Trigger Example\
    Someone likes your post "Mary liked your post on career advice."\
    Someone comments "David commented on your post."\
    Admin features post "Your post has been featured on the Akeko+
    feed."

14. Database Relationships Overview\
    Entity Relationship\
    User ↔ Posts One-to-many (a user can create multiple posts).\
    Entity Relationship\
    Post ↔ Comments One-to-many.\
    Post ↔ Likes Many -to-many via array or subcollection.\
    Post ↔ Reports One-to-many (users can report posts).

15. Development Phases\
    Phase Focus Deliverables\
    Phase 1 Core Feed Create post, media link, like, comment, delete\
    Phase 2 Engagement Notifications, trending filter, report system\
    Phase 3 Follow System Personal feed by followed users\
    Phase 4 (AI) Smart Feed AI-based content recommendations and
    moderation

16. Future AI Integration (Phase 4)\
    Feature Description\
    Smart Feed Sorting LLM ranks posts by relevance to user's interest.\
    Auto Link Preview Generation AI summarizes shared articles or
    videos.\
    Content Moderation Detect and flag inappropriate or spam content.\
    Post Suggestions "Want to post about your recent classroom badge?"\
    Feature Description\
    Post Summary Bot Auto summarize long posts for quick reading.

17. Security & Moderation\
    • Posts sanitized before saving (no scripts or unsafe links).\
    • Admin can delete inappropriate content.\
    • Reports tracked and linked to user account.\
    • Cloud Functions enforce content limits (e.g., 1 media per post).

Summary\
The Feeds & Posting System turns Akeko+ into a living, breathing
community where users can share ideas, inspiration, and resources.\
It encourages collaboration, peer learning, and motivation --- blending
social engagement with educational growth . This system, once combined
with forums, classrooms, and mentorship , creates a fully connected
academic ecosystem.

Development workflow --- phase by phase (feature -by-feature)\
Below is a clear, no -fluff roadmap that shows the order to build Akeko+
and how each phase hands off to the next. No time estimates, just the
sequence, dependencies, key tasks, deliverables, and acceptance checks.
AI/LLM features are deliberately placed la ter so you can ship a solid
core first.

Phase 1 --- Core foundation and auth\
Goal: boot a stable app shell and user system that everything else plugs
into\
Key tasks\
• Create Flutter project structure, routing, state management\
• Integrate Firebase Auth (email, Google), Firestore, Storage\
• Implement role -aware signup (Student, Mentor, Tutor) and profile
completion flow\
• Global AppBar, BottomBar, FAB scaffold\
• Basic security rules and environments (dev, staging, prod)\
Deliverables\
• Authentication working for all roles\
• Role -based profile completion flow\
• Global UI scaffold (appbar, bottombar, fab)\
• Firestore collections skeleton and basic security rules\
Acceptance\
• Signup/signin flows create user docs with isProfileComplete flag •
Appbar and bottombar persist across tabs\
• Dev and staging builds deployable

Phase 2 --- Home feed, posting, comments, notifications\
Goal: get the social backbone live so users can post, engage, and feel
activity\
Key tasks\
• Implement Posts collection, post creation UI (text, image, link
preview)\
• Comments subcollection, like system, basic pagination\
• Notifications for likes/comments (FCM + Cloud Functions)\
• Trending calculation rule (engagement threshold)\
• Moderation hooks: report post flow, admin report queue\
Deliverables\
• Home feed page with newest -first feed\
• Create post UI with link preview and media upload\
• Comment and like flows\
• Notification pipeline for engagement\
Acceptance\
• Posts show in feed within a few seconds of posting\
• Likes and comments update counters correctly\
• Reported posts appear in admin queue

Phase 3 --- User profiles, My Posts, resume dashboard hooks\
Goal: profile becomes a mini dashboard, link resume and scholarship
hooks\
Key tasks\
• Full profile page with tabs (About, Posts, Classrooms, Badges,
Resume)\
• Profile editing, profile completion progress UI\
• "My Posts" integration\
• Resume placeholder UI and storage link (no AI yet)\
Deliverables\
• Complete profile screen per role\
• Edit/save profile fields stored in Firestore\
• Resume placeholder saved to Storage and linked in profile\
Acceptance\
• Profile content edits persist and reflect on feed\
• Profile page shows Scholarship Match section placeholder

Phase 4 --- Forums and community groups (student -created forums
included)\
Goal: enable topic -based communities with role badges and moderation\
Key tasks\
• Forum collection and forum creation UI (open to
Students/Tutors/Mentors)\
• Forum membership, join/leave, forum list (Trending, Joined,
Categories)\
• Post/comment within forum, role badge display on posts/comments\
• Forum moderation: pin, remove, appoint co -moderator, report\
• Limits: student forum creation cap, auto -archive rule\
Deliverables\
• Create/join forum flows and forum detail pages\
• Role badges shown everywhere\
• Admin moderation endpoints for forums\
Acceptance\
• New forums appear in forum lists with correct creator badge\
• Reports can be escalated to admin panel

Phase 5 --- Mentorship module (manual workflow)\
Goal: let mentors register, be verified, and connect with mentees\
Key tasks\
• Mentor application form and mentorStatus lifecycle (pending, approved,
rejected)\
• Admin verification UI in admin panel\
• Mentor discovery page with filters, mentor profile page\
• Mentorship requests, accept/decline, mentorship connection records\
• 1:1 chat starter link (chat implemented next), session notes,
rating/feedback\
Deliverables\
• Mentor application and admin approval workflow\
• Request/accept connection flows\
• Simple mentorship dashboard for mentor and mentee\
Acceptance\
• Approved mentors show up in mentor lists\
• Requests create connection records and notify mentors

Phase 6 --- Real -time messaging (1 -to-1) Goal: enable direct chat for
mentors, mentees, classmates and general DMs\
Key tasks\
• Chat collection architecture (conversations, messages subcollection)\
• Real -time messaging UI, read receipts, basic media attachments\
• Inbox screen, unread badges, push notifications for new messages\
• Security rules to ensure only participants access chats\
Deliverables\
• DMs working across roles\
• Chat persistence and real -time updates\
Acceptance\
• Messages sync in real time and are only visible to conversation
participants\
• Unread indicators and push notifications work

Phase 7 --- Tutor & Classroom system (core)\
Goal: tutors create classes, upload lessons, students join and interact\
Key tasks\
• Tutor verification flows (reuse mentor verification if applicable)\
• Classroom creation form, class listing and join flows\
• Lessons subcollection, resources uploads, modules ordering\
• In-class discussion thread (classroom -specific forum)\
• Student progress flags (joined, lessons completed basic tracking)\
Deliverables\
• Create classroom, join/leave, lessons list, discussion tab\
• Tutor dashboard: my classrooms, add lesson, view members\
Acceptance\
• Students can join classes and view lessons\
• Tutors can manage content and see member list

Phase 8 --- Quiz and exam prep engine\
Goal: enable exam prep with quizzes mapped to curriculum\
Key tasks\
• Question bank schema, quizzes creation UI (tutor/admin)\
• Quiz -taking UI, timer mode, scoring\
• Result storage, review answers, basic analytics per user\
• Leaderboard per challenge, optional immediate feedback\
Deliverables\
• Quiz engine with admin/tutor question upload\
• Student quiz results tracking and leaderboard\
Acceptance\
• Quizzes score correctly and user progress updates\
• Leaderboard updates for challenges

Phase 9 --- Resume builder and portfolio\
Goal: full resume flow, templates, PDF export, shareable portfolio\
Key tasks\
• Multi -step resume form and template preview\
• PDF generation pipeline (serverless or client PDF lib)\
• Portfolio page with media gallery, visibility controls\
• Mentor access toggle and sharing link\
Deliverables\
• Resume creation, PDF export, portfolio public/mentor -only/private\
• Resume stored in Firebase Storage, metadata in Firestore\
Acceptance\
• PDFs generate with chosen template and download correctly\
• Portfolio visibility respects user setting

Phase 10 --- Scholarship Finder with preference system and matches\
Goal: let users set preferences and surface matches on profile\
Key tasks\
• Scholarship CRUD in admin panel\
• Preference UI in user profile (country, level, fields, funding)\
• Matching function as Cloud Function triggered on profile change or
scholarship add\
• Store top matches on user doc, expose "Scholarship Match for You"
carousel\
• Notifications for new matches and deadline reminders\
Deliverables\
• Preference UI, matching pipeline, profile carousel, saved/bookmark
flow\
Acceptance\
• Matches update when preferences change or new scholarships are added\
• Notifications sent only to matching users

Phase 11 --- Gamification, badges, challenges\
Goal: increase engagement with XP , badges and challenge flows\
Key tasks\
• Gamification events wiring (quiz complete, post, helpful answer)\
• XP and badge model, leaderboard integration\
• UI for progress, badge showcase on profile\
• Reward redemption hooks (future monetization)\
Deliverables\
• Badge system and XP accumulation displayed on profile\
• Challenge creation and participation stats\
Acceptance\
• Actions increment XP and award badges as defined

Phase 12 --- Admin panel and analytics\
Goal: full admin control, moderation, and analytics for ops\
Key tasks\
• Admin UI for user management, mentor/tutor verification, content
moderation\
• Scholarship management, featured content controls\
• Reports dashboard: active users, engagement, top mentors, forums\
• Data sync to Cloud SQL for complex reporting if needed\
Deliverables\
• Admin portal with CRUD and analytics views\
• Reports export capability\
Acceptance\
• Admin can perform moderator actions and see meaningful metrics

Phase 13 --- Search and discovery improvements\
Goal: add fast full -text search and refined discovery\
Key tasks\
• Integrate Algolia or MeiliSearch for posts, forums, scholarships,
mentors\
• Rework search UI with faceted filters\
• Index update functions on writes\
Deliverables\
• Fast, relevant search for key entities\
• Faceted filtering on scholarship and mentor pages\
Acceptance\
• Search latency low and results match filters expected

Phase 14 --- Quality, security hardening, monitoring\
Goal: prepare for scale and production readiness\
Key tasks\
• Full security rules audit and penetration checklist\
• Load testing and Firestore index review\
• Crash reporting and performance monitoring (Sentry, Firebase
Performance)\
• Accessibility and localization checks\
Deliverables\
• Hardened security rules, monitoring dashboards, runbook\
Acceptance\
• No critical security findings, acceptable performance metrics

Phase 15 --- AI and LLM features (RAG, AI tutor, voice)\
Goal: integrate LLMs and voice features on top of stable core\
Key tasks\
• Vector DB and RAG pipeline setup (Pinecone/chroma)\
• LLM endpoints and prompt flows for Career Advisor, Resume Assistant,
Tutor chat\
• Whisper or equivalent for speech -to-text and TTS for local languages\
• Fine -grained cost controls, caching, prompt templates, safety
filters\
• UX integration points for AI suggestions, but fallback to manual
flows\
Deliverables\
• AI Career Advisor chat, AI Resume enhancements, Voice learning
assistant\
• Monitoring usage, cost, and safety logs\
Acceptance\
• AI responses are within quality threshold, safe, and helpful\
• Voice flows provide acceptable accuracy for supported languages

Phase 16 --- Optimization and monetization\
Goal: polish, optimize, and enable revenue streams\
Key tasks\
• Performance and cost optimizations (Firestore reads, caching)\
• Implement monetization: paid mentorship, premium templates, premium
classes\
• Payment gateway integration and subscription management\
• AB tests for premium features and pricing\
Deliverables\
• Monetization flows, performance improvements, UX polish\
Acceptance\
• Payments processed in sandbox mode and KPIs tracked

Cross -phase considerations (always)\
• Keep UI/UX consistent and mobile -first • Implement feature flags for
gradual rollout\
• CI/CD for Flutter builds and Cloud Functions\
• Write unit and integration tests for critical flows\
• Keep data privacy and GDPR -like considerations in mind\
• Document APIs and Firestore schemas as you build\
• Use staged environments and migration scripts for schema changes

Handoffs and milestones\
• After each phase produce: API spec, Firestore schema snapshot, QA
checklist, demo script\
• Use feature -branch Git flow, PR reviews, and release notes\
• Keep product owners involved for acceptance and prioritization

      Akeko+ UI Design System  

1.  Design Vision\
    Akeko+ is an educational and career companion --- not just a school
    app or a social network.\
    So, the design should:\
    • Feel fresh, smart, and trustworthy (career and learning tone)\
    • Be youth -friendly yet professional (appeal to both secondary and
    tertiary users)\
    • Feel light, modern, and inclusive , with no heavy corporate feel\
    • Focus on clarity, friendliness, and positive motivation\
    Visual goal:\
    "Modern EdTech meets LinkedIn Lite --- calm, focused, and
    encouraging."

2.  Color Palette\
    Primary Palette\
    Name Color Use Akeko Blue #1A73E8 Primary color --- buttons, active
    icons, links\
    Akeko Indigo #0F4C81 Secondary / accent for navigation & emphasis\
    Akeko Green #00B97C Success, positive feedback, mentorship
    highlight\
    Akeko Gold #FFC107 Achievement, badges, and reward highlights\
    Neutral Palette\
    Name Color Use Background Light #F8FAFC App background\
    Surface White #FFFFFF Cards, containers, modals\
    Name Color Use Text Dark #1E293B Main body text\
    Text Medium #475569 Secondary text and captions\
    Border Light #E2E8F0 Dividers and card borders\
    Shadow Light rgba(0,0,0,0.05) Card elevation subtle shadows\
    Alert Colors\
    Purpose Color\
    Error / Danger #E53935\
    Warning #FF9800\
    Info #2196F3\
    Success #00B97C\
    Tip: Keep most backgrounds light, let colors appear through
    highlights, accents, and icons. Use dark text for clarity.

3.  Typography\
    Element Font Weight Usage\
    Primary Font Poppins 400 / 500 / 600 Headlines, tabs, UI labels\
    Body Font Inter or Nunito Sans 400 / 500 Body text and descriptions\
    Accent Font (optional) Manrope 600 Used for motivational quotes or
    CTA slogans\
    Hierarchy examples\
    less Copy code\
    H1 (Page Title): 22--24px , semi -bold\
    H2 (Section Title): 18--20px , medium\
    Body : 14--16px , regular\
    Caption / Hint : 12px , regular , grey tone (#64748B ) Button : 14px
    , semi -bold , uppercase

4.  Layout & Components\
    Global Layout\
    • Rounded corners (12 --16px radius)\
    • Card spacing: 8px gap, 16px padding inside\
    • Section padding: 16 --24px horizontal margin\
    • Grid: simple 8pt spacing system\
    • Max container width on wide screens: 1080px\
    AppBar\
    • Color: White with light shadow ( rgba(0,0,0,0.05) ) • Icons: Line
    icons (Lucide / Feather style)\
    • Search bar: Rounded full -width bar with subtle shadow\
    • Right icons: Inbox, notifications\
    • Left: Profile avatar button\
    Bottom Navigation Bar\
    • 5 icons: Home \| Classroom \| Forum \| Mentors \| Toolkit\
    • Active color: #1A73E8\
    • Inactive: #94A3B8\
    • Rounded floating nav feel (Material 3 style)\
    Floating Buttons (FAB)\
    • Shape: Circular or extended pill\
    • Color: Akeko Blue ( #1A73E8 ) • Icon: Plus sign or mic symbol (for
    voice features)\
    Cards\
    Type Style\
    Feed Post Card White background, shadow (0,2,8 rgba(0,0,0,0.08)),
    top avatar + name + role badge\
    Forum Card Slightly tinted background ( #F1F5F9 ), rounded 12px\
    Scholarship Card White card, left border with accent color (based on
    funding type)\
    Classroom Card Blue header strip, body white with short description\
    Mentor Card Profile image, name, field, experience years, CTA
    button\
    Quiz / Challenge Card Gradient background (Blue to Green), large
    score or timer\
    Portfolio Card Minimal, border -only, displays preview of
    media/project

5.  Role Badges\
    Role Badge Color Label Example\
    Student #1A73E8 Student\
    Mentor #00B97C Mentor\
    Tutor #9C27B0 Tutor\
    Admin #FF5722 Admin\
    Badges appear beside name in posts, comments, forums, or profile
    headers.

6.  Icons & Illustration Style\
    • Icon pack: Lucide Icons or Feather Icons (outlined, minimalist)\
    • Illustrations: Use flat -style educational/tech illustrations
    (unDraw or Storyset style)\
    • Button icons: Outline variant; avoid filled icons except FAB

7.  Imagery & Graphics\
    • Hero images on onboarding & empty states should depict:\
    • Students collaborating\
    • Learning scenes\
    • Career growth symbols (stairs, lightbulbs, road signs)\
    • Use soft blue, indigo, and neutral backgrounds\
    • Image corner rounding: 12 --16px\
    • Cover images (forum, classroom) slightly desaturated for text
    overlay readability

8.  Shadows & Depth\
    Keep the feel flat but subtly layered:\
    css Copy code\
    Small elevation: 0 1px 2px rgba (0,0,0,0.05 ) Medium card: 0 2px 8px
    rgba (0,0,0,0.08 ) Modal/Sheet: 0 4px 16px rgba (0,0,0,0.15 ) Avoid
    harsh black shadows --- keep it soft and breathable.

9.  Animations\
    • Smooth transitions using Framer Motion (web) or AnimatedContainer
    (Flutter)\
    • Screen transitions: Fade + slide (200 --300ms)\
    • Micro -interactions:\
    • Button press: slight scale (0.97)\
    • Like button: bounce\
    • Pull-to-refresh: color sweep animation

10. Theme Modes\
    Mode Background Text Accent\
    Light (Default) #F8FAFC #1E293B #1A73E8\
    Dark (Optional) #0F172A #F1F5F9 #3B82F6\
    Dark mode should use desaturated blues and greens --- not high
    -contrast black.

11. Buttons & Input Styles\
    Primary Button\
    • Background: #1A73E8\
    • Text: White\
    • Shape: Rounded (8 --12px)\
    • Hover: Slight darker tint\
    Secondary Button\
    • Background: White\
    • Border: #1A73E8\
    • Text: Blue\
    Input Fields\
    • Filled style with light background #F1F5F9\
    • Rounded corners\
    • Active border: #1A73E8

12. Notification & Dialog Styles\
    • Toasts use blue or green accents with icons.\
    • Modals use white background with top accent bar matching context
    (e.g., green for success).\
    • Notification badges: small circular dot ( #E53935 ).

13. Typography + Component Consistency by Module\
    Module Tone Highlight Color Key UI Element\
    Home Feed Dynamic Akeko Blue Post Card\
    Forum Calm Indigo Forum Category Chips\
    Mentor / Tutor Professional Green / Purple Profile Cards\
    Classroom Friendly Blue Lesson Cards\
    Scholarship Trustworthy Gold Scholarship Cards\
    Resume Clean / Formal Neutral Template Previews\
    Gamification Energetic Gold / Blue Gradient Badge Grid\
    Admin Panel Minimal Indigo / Grey Data Cards & Charts

14. Accessibility\
    • Minimum text contrast: 4.5:1\
    • Tap target size: ≥48px\
    • Font scaling: responsive to system settings\
    • Color -blind friendly --- avoid red/green conflicts

15. Overall Visual Personality\
    "Bright, modern, confident --- but never loud."\
    Rounded shapes, soft blues & greens for trust.\
    Clean typography and whitespace to aid focus.\
    Encouraging tone that feels like progress and growth.

Quick Recap of Core Design Tokens\
Token Value\
Primary Color #1A73E8\
Secondary Color #0F4C81\
Accent / Success #00B97C\
Background #F8FAFC\
Card Background #FFFFFF\
Text Primary #1E293B\
Font Family Poppins + Inter\
Corner Radius 12--16px\
Shadow 0 2px 8px rgba(0,0,0,0.08)

Summary\
The Akeko+ theme is: • Modern & Youthful → to attract students\
• Clean & Trustworthy → to appeal to parents, mentors, and institutions\
• Consistent & Scalable → across mobile, web admin, and AI features\
It blends the tone of LinkedIn's professionalism , Coursera's simplicity
, and Google Classroom's clarity --- but with Akeko's own energy.

Akeko+ Firebase Firestore Structure Design

1.  Root Collections Overview\
    bash\
    /users\
    /mentors\
    /tutors\
    /forums\
    /posts\
    /classrooms\
    /scholarships\
    /mentorship_requests\
    /messages\
    /comments\
    /resumes\
    /portfolios\
    /notifications\
    /user_preferences\
    /quiz_questions\
    /quiz_results\
    /badges\
    /admin\
    /app_config\
    Firestore stores everything in collections → documents →
    subcollections.\
    Each feature has its own collection with role -based rules.

```{=html}
<!-- -->
```
     2. User System  

/users/{uid}\
Field Type Description\
uid string Firebase Auth ID\
fullName string User full name\
email string User email\
phone string Optional\
role string "student", "mentor", "tutor", "admin"\
gender string Male/Female\
dateOfBirth timestamp Optional\
country string For localization\
state string Optional\
bio string Short intro\
profileImage string Firebase Storage URL\
educationLevel string Secondary / Undergraduate / Graduate\
institution string School/University name\
course string Optional\
skills array`<string>`{=html} List of skills/interests\
verified boolean True if admin approved (mentor/tutor)\
Field Type Description\
createdAt timestamp Account creation date\
updatedAt timestamp Last profile update\
Subcollections:\
• /connections → users they're connected to\
• /notifications → personal alerts\
• /messages → user's chat threads\
• /badges → earned achievements\
• /saved_posts → bookmarked posts or forums

                                   3. Mentor System  

/mentors/{mentorId}\
Field Type Description\
userId string Linked /users/{uid}\
expertise array`<string>`{=html} Areas of expertise\
yearsExperience number Experience in years\
educationBackground string Optional details\
availability string "Open", "Busy", "Closed"\
verified boolean Admin approval status\
rating number Average rating (from mentees)\
Field Type Description\
totalMentees number Counter\
bio string Mentor introduction\
linkedIn string Optional\
createdAt timestamp Date added\
Subcollections\
• /mentees → student records linked to this mentor\
• /reviews → feedback and ratings from mentees

                                   4. Tutor & Classroom System  

/tutors/{tutorId}\
Field Type Description\
userId string Reference to /users/{uid}\
subjectExpertise array\< string\> Subjects taught\
experienceYears number Years of teaching\
verified boolean Admin approved\
rating number Avg rating\
bio string Tutor intro\
/classrooms/{classId}\
Field Type Description\
tutorId string Linked to /tutors/{tutorId}\
title string Class title\
description string Class overview\
subject string Subject or topic\
coverImage string Firebase Storage URL\
createdAt timestamp Date created\
updatedAt timestamp Date updated\
studentCount number No. of joined students\
isPublic boolean Visibility status\
Subcollections\
• /students/{uid} → enrolled students\
• /lessons/{lessonId} → uploaded lessons (PDFs, videos, notes)\
• /comments/{commentId} → discussion under each class

5.  Forum & Community System\
    /forums/{forumId}\
    Field Type Description\
    createdBy string /users/{uid}\
    creatorName string Creator name\
    Field Type Description\
    creatorRole string "student", "tutor", "mentor"\
    title string Forum title\
    description string Discussion topic\
    category string E.g. "JAMB 2026", "Science Students"\
    coverImage string Optional banner\
    membersCount number Total joined\
    createdAt timestamp Creation date\
    updatedAt timestamp Last activity\
    Subcollections\
    • /posts/{postId} → forum posts\
    • /comments/{commentId} → comments on forum threads\
    • /members/{uid} → joined users

```{=html}
<!-- -->
```
    6. Feed & Post System  

/posts/{postId}\
Field Type Description\
userId string /users/{uid}\
authorName string Display name\
authorRole string Badge type\
Field Type Description\
text string Post content\
imageUrl string Optional\
linkPreview map Title, description, thumbnail\
likesCount number Count\
commentsCount number Count\
createdAt timestamp Post date\
visibility string "public" or "followers"\
Subcollections\
• /comments/{commentId} → post replies\
• /likes/{uid} → track who liked it

    7. Scholarship System  

/scholarships/{scholarshipId}\
Field Type Description\
title string Scholarship title\
description string Overview\
country string Host country\
fieldOfStudy array`<string>`{=html} Relevant fields\
Field Type Description\
degreeLevel string "Undergraduate", "Masters", etc.\
fundingType string "Fully Funded", "Partial"\
deadline timestamp Application deadline\
link string Official URL\
postedBy string Admin UID\
createdAt timestamp Date created

    8. User Scholarship Preferences  

/user_preferences/{uid}\
Field Type Description\
countryPreference array`<string>`{=html} Target countries\
fieldOfStudy array`<string>`{=html} Chosen fields\
degreeLevel array`<string>`{=html} Interested degrees\
fundingType array`<string>`{=html} "Fully", "Partial", "Exchange"\
updatedAt timestamp Last update\
Firebase Cloud Function runs daily to match preferences and update
/users/{uid}/matches .

      9. Scholarship Match  

/matches/{uid}\
Field Type Description\
matchedScholarships array`<string>`{=html} Scholarship IDs\
lastUpdated timestamp Date last refreshed

    10. Resume Builder  

/resumes/{uid}\
Field Type Description\
userId string Linked to user\
fullName string Name\
contactInfo map Email, phone, LinkedIn\
education array`<map>`{=html} Degree, school, year\
experience array`<map>`{=html} Company, role, duration\
skills array`<string>`{=html} Skills list\
achievements array`<string>`{=html} Honors, awards\
summary string Professional summary\
pdfUrl string Download link\
lastUpdated timestamp Last modified date

🖼 11. Portfolio\
/portfolios/{uid}\
Field Type Description\
userId string Linked to user\
projects array`<map>`{=html} Each project: {title, description, link,
mediaUrl}\
visibility string "public" or "private"\
updatedAt timestamp Last modified

              12. Mentorship Requests  

/mentorship_requests/{requestId}\
Field Type Description\
studentId string /users/{uid}\
mentorId string /mentors/{mentorId}\
message string Reason for request\
status string "pending", "accepted", "declined"\
createdAt timestamp Date of request\
updatedAt timestamp Date updated

13. Messaging System\
    /messages/{chatId}\
    Field Type Description\
    participants array`<string>`{=html} UIDs of both users\
    lastMessage string Message preview\
    lastMessageTime timestamp Latest message timestamp\
    unreadCount map {userId: number}\
    createdAt timestamp Chat created date\
    Subcollection:\
    • /messages/{chatId}/chats/{messageId}\
    • senderId : string\
    • text: string\
    • mediaUrl : string (optional)\
    • timestamp : timestamp

    14. Gamification / Badges\
        /badges/{badgeId}\
        Field Type Description\
        title string Badge title\
        description string When earned\
        icon string Storage URL\
        xpValue number XP points worth\
        /users/{uid}/badges/{badgeId}\
        Field Type Description\
        badgeId string Badge reference\
        earnedAt timestamp Date earned

        15. Quiz & Exam Prep\
            /quiz_questions/{quizId}\
            Field Type Description\
            subject string "Maths", "English", etc.\
            topic string Sub-topic\
            question string Question text\
            options array`<string>`{=html} Answer options\
            correctOption string Correct answer\
            difficulty string "easy", "medium", "hard"\
            createdBy string Tutor/Admin ID\
            /quiz_results/{resultId}\
            Field Type Description\
            userId string /users/{uid}\
            quizId string Linked quiz\
            Field Type Description\
            score number Percentage\
            timeTaken number Seconds\
            submittedAt timestamp When completed

```{=html}
<!-- -->
```
    16. Notifications  

/notifications/{notifId}\
Field Type Description\
userId string Recipient UID\
title string Notification title\
message string Details\
type string "like", "comment", "match", "system"\
isRead boolean Status\
createdAt timestamp Time generated

                        17. Admin Configuration  

/admin/{adminId}\
Field Type Description\
email string Admin email\
Field Type Description\
role string "superadmin", "editor"\
createdAt timestamp Date added\
/app_config/settings\
Field Type Description\
maintenanceMode boolean Toggle for downtime\
appVersion string Current version\
announcements array`<string>`{=html} System -wide messages

     Security & Role Access Example  

Collection Student Mentor Tutor Admin\
/users Read/Write self Read self Read self Full /mentors Read verified
Read/Write self Read Full /tutors Read verified Read Read/Write self
Full /forums Read/Write Read/Write Read/Write Full /posts Read/Write
Read/Write Read/Write Full /classrooms Join Join Create/Edit Full
/scholarships Read Read Read Full Collection Student Mentor Tutor Admin\
/resumes Read/Write self Read (if allowed) Read (if allowed) Full
/messages Read/Write own Read/Write own Read/Write own Full
/notifications Read own Read own Read own Full

Summary\
Firestore Core Collections:\
• Users, Mentors, Tutors\
• Forums, Posts, Comments\
• Classrooms, Lessons\
• Scholarships, Preferences, Matches\
• Mentorship Requests\
• Messages\
• Resume + Portfolio\
• Quiz + Gamification\
• Notifications + Config\
This design gives:\
• Scalable data flow\
• Role -based control\
• Real -time updates\
• Easy admin analytics mirroring\
• Future -ready for LLM integration
