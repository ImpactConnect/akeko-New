# User Profile Page Description

## Overview

Each user (Student, Mentor, or Tutor) has a personalized profile page where all relevant information, activities, and interactions are displayed. The page serves as the user’s hub for managing their identity, activities, and professional presence within the Akeko platform.

The profile page also generates a **unique shareable link** for every user:

```
https://akeko.com/user/{username}
```

This link will appear in a copyable text field for easy sharing.

---

## General Layout

### Sections

1. **Profile Header**

   * Profile Picture (editable)
   * Full Name
   * Username (auto-generated)
   * Role Badge (Student, Mentor, Tutor)
   * Verification Status (e.g., Verified, Pending Verification)
   * Location (optional)
   * Quick Edit Button
   * Copyable Profile Link Field

2. **About Section**

   * Short Bio or Personal Statement
   * Interests / Skills Tags
   * Education (Institution, Level, Field of Study, Graduation Year)
   * Work Experience (for Tutors & Mentors)
   * Achievements / Certifications

3. **Contact Information**

   * Email (public or private option)
   * Linked Social Links (LinkedIn, Twitter, GitHub, etc.)
   * Website / Portfolio (optional)

4. **User Activities Tab**

   * Recent Posts / Feeds Created
   * Forums Participated In
   * Mentorship Connections (for mentors & mentees)
   * Classroom Activities (for tutors & students)
   * Scholarships Matched / Saved
   * Comments & Discussions

5. **Stats & Insights** (Optional)

   * Number of Posts Created
   * Followers / Following Count
   * Forum Contributions Count
   * Class Enrollments / Mentorship Sessions Completed

6. **Action Buttons**

   * Edit Profile
   * Send Message
   * Follow / Unfollow
   * View Portfolio
   * Share Profile (copyable link)

7. **Settings & Privacy (Side Menu or Bottom Sheet)**

   * Change Password / Account Settings
   * Profile Visibility (Public / Private)
   * Notification Preferences
   * Logout Option

---

## Role-Based Details

### Student Profile

* Personal Info: Name, Email, Institution, Level, Field of Study
* Career Interests & Learning Goals
* Joined Classrooms & Enrolled Tutors
* Forum Groups Joined or Created
* Scholarships Matched
* Resume / Portfolio Upload Option

### Mentor Profile

* Full Name, Bio, Area of Expertise
* Years of Experience
* Professional Background & Skills
* Students Mentoring / Requests Pending
* Rating & Feedback from Mentees
* Mentorship Schedule / Availability

### Tutor Profile

* Full Name, Institution / Organization
* Subjects or Courses Taught
* Classroom Sessions Created
* Ratings & Reviews
* Students Enrolled in Classes
* Verification Badge

---

## Profile Link Section

Displayed beneath the header:

```
Profile Link: https://akeko.com/user/{username}
[ Copy Link ]
```

When copied, a toast appears: *"Profile link copied to clipboard!"*

---

## Design & UI Notes

* Profile Header uses a card layout with a cover image background.
* Consistent color scheme (Akeko global theme: blue, white, soft gray).
* Tabs for Activity, About, and Achievements.
* Bottom navigation and top app bar remain visible across navigation.
* Responsive layout for mobile and web.

---

## Future Enhancements (Post-LLM Integration)

* AI-generated summary of user activity or career growth.
* Personalized recommendations for courses, forums, and scholarships.
* Smart resume builder integration directly from user profile data.
