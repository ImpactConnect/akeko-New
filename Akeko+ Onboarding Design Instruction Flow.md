# Akeko+ Onboarding Design Instruction Flow

This document outlines the complete onboarding and registration flow for Akeko+, including screen transitions, user roles, and profile setup fields. It ensures a seamless experience from first app launch to personalized profile creation.

---

## 1. Splash Screens

The onboarding starts with **three animated or swipeable splash screens** introducing the app’s purpose and value.

| Screen                     | Caption                              | Description                                                                         | Visual/Icon Suggestion                            |
| -------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------- | ------------------------------------------------- |
| **1. Career AI Guide**     | *Find the career that fits you.*     | Introduces the AI career advisor that helps students make smarter career decisions. | Brain + compass icon or student road illustration |
| **2. Smart Learning**      | *Learn anything, anytime, your way.* | Shows how Akeko+ helps with study assistance and exam prep.                         | Chatbot with books or study desk illustration     |
| **3. Mentorship & Growth** | *Connect. Learn. Grow.*              | Highlights mentorship, community, and scholarships.                                 | Mentor + student icon or handshake illustration   |

**Behavior:**

* Swipe or auto-transition every 3 seconds.
* “Get Started” button on the last screen → navigates to **Welcome Screen**.

---

## 2. Welcome Screen

### Purpose

To let users either sign in or create an account.

### UI Elements

* App logo + tagline
* Email input field
* Password field
* **Sign In** button
* **Continue with Google** button
* Text link: *Don’t have an account? Sign Up*

### Logic

* Email/password sign-in using Firebase Auth.
* Google sign-in via Firebase Provider.
* After successful sign-in → Navigate to **Home Page**.

---

## 3. Sign Up Screen

### Purpose

Allow new users to register using email/password or Google.

### UI Elements

* Full Name
* Email
* Password
* Confirm Password
* **Sign Up** button
* **Continue with Google** button
* Text link: *Already have an account? Sign In*

### Logic

* On email registration, create user in Firebase Auth.
* On Google registration, capture basic data.
* Both options redirect to **Role Selection Screen** after successful creation.

---

## 4. Role Selection Screen

### Purpose

User chooses their role for personalized onboarding.

**Roles:**

1. 🎓 Student – For learners seeking guidance, courses, scholarships.
2. 🧑‍🏫 Tutor – For subject experts who teach and manage classrooms.
3. 💼 Mentor – For professionals guiding students.

### Logic

* Selected role is stored in Firestore under `/users/{uid}/role`.
* Redirect user to **Profile Completion Screen** based on selected role.

---

## 5. Profile Completion Screen (Role-Based Forms)

### 🧑‍🎓 Student Profile Form

| Field            | Type         | Description                          |
| ---------------- | ------------ | ------------------------------------ |
| Full Name        | Text         | Pre-filled from sign-up              |
| Gender           | Dropdown     | Male / Female / Prefer not to say    |
| Country          | Dropdown     | Country selection                    |
| State / City     | Text         | Optional location info               |
| Institution      | Text         | Name of school/university            |
| Education Level  | Dropdown     | Secondary / Undergraduate / Graduate |
| Course of Study  | Text         | Optional                             |
| Career Interests | Multi-select | E.g., Engineering, Arts, Medicine    |
| Profile Picture  | File Upload  | Optional                             |
| Bio              | Text Area    | Short introduction                   |

**After Submit:**

* Save to `/users/{uid}`.
* Redirect to **Profile Page** → Status: “Active Account”.

---

### 🧑‍🏫 Tutor Profile Form

| Field               | Type         | Description                         |
| ------------------- | ------------ | ----------------------------------- |
| Full Name           | Text         | Pre-filled from sign-up             |
| Gender              | Dropdown     | Male / Female                       |
| Subject Expertise   | Multi-select | E.g., Mathematics, Biology, English |
| Teaching Experience | Number       | Years of teaching                   |
| Institution         | Text         | Current workplace or affiliation    |
| Qualification       | Text         | Degree or certification             |
| Bio                 | Text Area    | Teaching summary or introduction    |
| Profile Picture     | File Upload  | Required                            |

**After Submit:**

* Save to `/tutors/{uid}`.
* Set `verified: false`.
* Redirect to **Profile Page** → Show: “Pending Admin Verification”.

---

### 💼 Mentor Profile Form

| Field                   | Type        | Description                     |
| ----------------------- | ----------- | ------------------------------- |
| Full Name               | Text        | Pre-filled from sign-up         |
| Gender                  | Dropdown    | Male / Female                   |
| Field of Expertise      | Text        | Area of professional experience |
| Professional Background | Text        | Organization or sector          |
| Years of Experience     | Number      | Work experience in years        |
| Bio                     | Text Area   | Short mentor bio or life story  |
| LinkedIn Profile        | URL         | Optional professional link      |
| Profile Picture         | File Upload | Required                        |

**After Submit:**

* Save to `/mentors/{uid}`.
* Set `verified: false`.
* Redirect to **Profile Page** → Show: “Profile under review, pending verification.”

---

## 6. Profile Page (Post-Onboarding)

### Purpose

Display personalized user details and verification status.

**Sections:**

* Profile Header (name, role badge, profile picture)
* Bio / About section
* Role-specific data (e.g., tutor’s subjects, mentor’s expertise)
* “Edit Profile” button
* Status card:

  * Students: *Active Account*
  * Tutors/Mentors: *Pending Verification*

### Logic

* Verification handled by Admin via dashboard.
* Once approved → `verified: true` → Unlocks classroom/forum/mentorship tools.

---

## 7. Navigation Flow Summary

```
Splash Screens (1 → 2 → 3)
   ↓
Welcome Screen (Sign In / Sign Up)
   ↓
Sign Up → Role Selection
   ↓
Profile Completion Form (Student / Tutor / Mentor)
   ↓
Profile Page (Active or Pending)
   ↓
Home Page
```

---

## 8. Developer Notes

* Use **PageView** or **AnimatedSwitcher** for splash transitions.
* Use **Firebase Auth** for sign-in/sign-up.
* Store profile data in Firestore collections:

  * `/users/{uid}` for all roles
  * `/tutors/{uid}` and `/mentors/{uid}` for specialized data
* Route control via role detection.
* Apply onboarding progress tracking via `SharedPreferences` or `Hive`.

---

## ✅ Summary

This flow ensures a clean, guided onboarding process where users are introduced to the app, authenticated, and onboarded according to their roles with personalized profile setup and admin verification when necessary.
