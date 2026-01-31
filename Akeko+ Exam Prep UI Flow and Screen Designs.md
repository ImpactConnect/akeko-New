# Akeko+ Exam Prep UI Flow and Screen Designs

This document outlines the complete UI flow for the Exam Prep module of Akeko+, detailing each screen, layout structure, expected elements, and design style consistent with the app’s established theme (LinkedIn-style blue & white). All screens conform to global app design standards for spacing, fonts, colors, and dark mode compatibility.

---

## 1. Intro / Welcome Screen

### Purpose

Introduce the Exam Prep AI feature and its capabilities.

### Elements

* Header title: "Exam Prep AI"
* Subtext: Short caption explaining the feature
* Illustration or icon that matches the app’s modern academic theme
* Primary button: “Get Started”

### Layout Style

* Clean white background
* Blue accent for button (#0A66C2 primary tone)
* Centered content
* Smooth fade-in animation
* Responsive grid for mobile

---

## 2. Exam Mode Selection Screen

### Purpose

Let users select the type of exam they want to practice.

### Elements

* Page title: "Choose Exam Type"
* Grid buttons for: WAEC, NECO, JAMB, GRE, IELTS, GCE, Custom Prep
* Each card includes exam acronym, small icon, short label
* Back button

### Design

* 2-column card layout
* Cards with light shadow and rounded corners
* Primary blue icons
* Minimalistic, high contrast

---

## 3. Subject Selection (Standard Exam Mode)

### Triggered When

User selects WAEC / JAMB / NECO / other standardized exam.

### Elements

* Title: "Select Subject"
* Search bar at top
* Scroll list of subjects
* Checkmark on selection
* Continue button (blue, full width)

### Design

* White background
* Blue search field border
* Subject items in card chips

---

## 4. Exam Session Setup Screen

### Purpose

Configure exam session.

### Elements

* Selected exam + subject summary
* Number of questions selector (picker or slider)
* Mode selector: Practice Mode / Exam Simulation Mode
* Timer toggle (only shows for simulation)
* Start button

### Design

* Clean form layout
* White cards with thin grey divider lines
* Blue radio buttons or segmented controls

---

## 5. Question Interface (Standard Exam Mode)

### Purpose

Display and manage exam questions.

### Elements

* Top bar with timer (simulation mode) or simple title
* Question card with:

  * Question text
  * MCQ options or text input
* Submit button
* Explanation panel for Practice Mode
* "Explain like I’m 10" button
* "Teach me this topic" button
* Navigation: Next / End Session

### Design

* Spacious layout
* Blue highlights for correct answers
* Error red for incorrect
* Smooth micro-animations on result reveal

---

## 6. Exam Summary Screen

### Purpose

Provide feedback and performance analytics.

### Elements

* Score
* Percentage
* Weak topics
* Strong topics
* Suggested next steps
* CTA buttons:

  * "Retry Weak Topics"
  * "Switch to Custom Prep"
  * "Go to AI Tutor"

### Design

* Circular score indicator (blue progress ring)
* Card-based result breakdown

---

# CUSTOM EXAM PREP MODE UI FLOW

## 7. Custom Prep Selection Screen

### Purpose

Let user choose preparation method.

### Elements

* Two large cards:

  * "Upload Notes"
  * "Select Subject & Topics"

### Design

* Blue outline border for cards
* White fill, light shadows
* Icons representing each option

---

## 8A. Subject Selection (Custom Prep)

Same design as standardized mode.

---

## 8B. Topic Selection

### Purpose

Choose the specific topics to practice.

### Elements

* Title: "Choose Topics"
* Search filter
* Topic list (checkbox style)
* Continue button

### Design

* White clean layout, blue checkboxes

---

## 9. Difficulty Level Screen

### Purpose

Choose question difficulty + view AI quick suggestions.

### Elements

* Selected subject + topics
* Difficulty options:

  * Basic
  * Intermediate
  * Exam-Level
  * Hard
* AI Suggestion Box showing:

  * Core areas
  * Importance
  * Quick tips
  * Redirect suggestion: "Use AI Tutor to learn more"
* Start Practice button

### Design

* Suggestion box light-blue background tint
* Difficulty selector uses clean radio buttons

---

## 10. Question Interface (Custom Mode)

Same UI as Standard Mode but without timer options.

---

## 11. Custom Mode Summary Screen

Same UI logic as Standard Mode summary.

---

# UPLOAD NOTES MODE UI FLOW

## 12. Upload Notes Screen

### Elements

* Upload area (drag-drop or tap)
* File name preview
* Icon representing PDF/DOCX
* Process Note button

### Design

* Light grey drop zone with dashed border
* Blue accent text

---

## 13. Note Summary Screen

### After processing uploaded notes

### Elements

* Short AI-generated summary
* Key bullet points
* Concepts to focus on
* Tricky areas
* Start Questions button

### Design

* Blue section headers
* Highlight key terms with soft-blue chips

---

## 14. Note-Based Question Screen

Same main UI structure as other question screens.

---

## 15. Note Mode Summary Screen

Same as other summary screens.

---

# GLOBAL UI DESIGN STYLE

## Colors

* Primary Blue: #0A66C2
* White: #FFFFFF
* Light Grey: #F2F2F2
* Dark Grey: #4A4A4A
* Success Green for correct answers
* Error Red for incorrect answers

## Typography

* Title: 20-24px, Semi-bold
* Body: 14-16px, Regular
* Button text: 16px bold

## Components

* Cards with 12px corner radius
* Shadow: subtle, like LinkedIn mobile app
* Global App Bar: Blue with white icons
* Bottom Navigation Bar: White with blue selected icon

## Dark Mode

* Background: Near-black
* Text: White/soft grey
* Blue remains primary accent but slightly lightened

---

# END OF DOCUMENT
