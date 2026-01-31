# Akeko+ Home Page Development Description

This document provides a detailed description of the **Home Page** for the Akeko+ mobile app. It explains the structure, components, and logic flow that define how the user interacts with the home screen and its dynamic content.

---

## 🎯 Purpose

The Home Page serves as the central hub where users (students, tutors, mentors) access trending updates, community posts, active forums, and classrooms. It offers quick navigation and insights into what’s happening across the platform.

---

## 🧭 Layout Overview

### Key Sections

1. **AppBar (Global)** – Consistent across all pages.

   * **Left:** Profile picture (clickable → Profile Page)
   * **Center:** Search bar (search for posts, forums, mentors, scholarships)
   * **Right:** Inbox icon (routes to message list)

2. **Scrollable Body (Main Content)**

   * **Top Section:** Post creation field (like LinkedIn's “Start a post…”)
   * **Feeds Section:** User posts with author info, text, images, likes, and comments.
   * **Trending Forums:** Display 3 active/trending forums (with “View All” → Forums Page)
   * **Active Classrooms:** Display 3 trending or ongoing classes (with “View All” → Classroom Page)
   * **Mentor Spotlight:** Random or featured mentor profile card.
   * **Career/Scholarship Highlight Card:** Rotating banners for scholarships or tips.

3. **Bottom Navigation Bar (Global)**

   * **Tabs:**

     1. Home
     2. oppotunities
     3. Forum
     4. Mentors
     5. Toolkits (popup for quick links)

---

## 🧱 Components

### 🗨️ Post Feed Card

* Displays user’s name, profile image, role badge (Student, Tutor, Mentor)
* Post text, optional image/media, and link preview.
* Like, comment, and share buttons.
* Timestamp and comment count.

### 💬 Forum Preview Card

* Forum name, description, thumbnails, and member count.
* Creator name and role badge.
* “Join” or “View” button.

### 🧑‍🏫 Classroom Card

* Tutor name and subject.
* Student count and join status.
* Class cover image and time last updated.

### 🌟 Mentor Spotlight Card

* Profile picture, name, field of expertise, and “Connect” button.

### 🎓 Scholarship/Career Banner

* Auto-rotating banners showing career or scholarship updates.
* Clickable → Directs to full Scholarship page.

---

## 🔍 Search Functionality

* Global search bar integrated in AppBar.
* Allows users to search across:

  * Posts
  * Forums
  * Mentors
  * Scholarships
  * Classrooms

Search results will display in a dedicated Search Results page grouped by category.

---

## ⚙️ Backend Logic

### Data Fetching

* Fetch all posts from Firestore collection `/posts` (ordered by `createdAt desc`).
* Fetch trending forums from `/forums` based on member count or activity.
* Fetch trending classrooms from `/classrooms`.
* Fetch featured mentors and scholarship banners from `/mentors` and `/scholarships`.

### Real-Time Updates

* Implement Firestore real-time listeners for posts, forums, and classrooms.
* Automatically refresh feed when new data is added.

### Role-Based Customization

| Role    | Visible Sections                                   |
| ------- | -------------------------------------------------- |
| Student | Posts, Forums, Classrooms, Mentors, Scholarships   |
| Tutor   | Posts, Forums, Classrooms (teaching view), Mentors |
| Mentor  | Posts, Forums, Mentorship section                  |

---

## 🧠 Interactivity

* Pull-to-refresh for all dynamic sections.
* Scroll-based lazy loading for posts.
* Quick actions:

  * “Start a Post” → opens post creation modal.
  * “Join Forum/Classroom” → updates membership collection.
  * “Connect with Mentor” → sends mentorship request.

---

## 🪄 UI/UX Design Guidelines

* Theme: LinkedIn-inspired (White & Blue)
* Background: White (Light Mode) / Dark Gray (Dark Mode)
* Card Radius: 16px
* Global Padding: 16px
* Consistent icon style using `MaterialSymbolsOutlined`.

---

## 🧰 Toolkit (Popup Feature)

When the user taps **Toolkits** on the bottom bar, a modal pops up with quick links:

* Career Advisor Test
* Resume Builder
* AI Study Assistant
* Scholarship Finder
* Quiz Practice

Each opens its respective module page.

---

## ✅ Summary

The Home Page is the dynamic entry point to Akeko+. It integrates posts, trending discussions, classrooms, and mentor highlights in a unified, real-time layout. Consistent design, smooth navigation, and role-aware visibility ensure a personalized yet cohesive experience for every user.
