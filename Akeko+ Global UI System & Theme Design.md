# Akeko+ Global UI System & Theme Design

This document defines the **global visual identity**, **color palette**, **themes**, and **UI consistency rules** for the Akeko+ mobile app. The goal is to create a professional and student-friendly interface similar to **LinkedIn’s blue-and-white** aesthetic, with a consistent layout across all pages.

---

## 🎨 Color Palette

### Primary Colors

* **Primary Blue:** `#0077B5` (LinkedIn Blue)
* **Primary Light Blue:** `#EAF4FB`
* **Primary Dark Blue:** `#004C75`

### Secondary Colors

* **Accent Blue:** `#1DA1F2`
* **Success Green:** `#4CAF50`
* **Warning Yellow:** `#FFC107`
* **Error Red:** `#F44336`

### Neutrals

* **White:** `#FFFFFF`
* **Light Gray:** `#F2F2F2`
* **Gray:** `#9E9E9E`
* **Dark Gray:** `#333333`
* **Black:** `#000000`

---

## 🌗 Light & Dark Mode

Akeko+ supports **light** and **dark mode** themes. The app will automatically detect the device mode but users can switch manually from Settings.

### Light Mode

* Background: `#FFFFFF`
* Text: `#1C1C1C`
* AppBar: `#FFFFFF` with shadow
* BottomBar: `#FFFFFF`
* Cards: `#F8F8F8` with soft borders
* Icons: `#0077B5`

### Dark Mode

* Background: `#121212`
* Text: `#EAEAEA`
* AppBar: `#1E1E1E`
* BottomBar: `#1E1E1E`
* Cards: `#222222`
* Icons: `#1DA1F2`

---

## 🧭 AppBar Design

**Global and uniform across all pages.**

**Components:**

* **Left:** Profile avatar (clickable → Profile Page)
* **Center:** Search bar (placeholder: *Search mentors, forums, scholarships...*)
* **Right:** Inbox icon (routes to Chat/DM page)

**Behavior:**

* Sticky on scroll.
* Automatically adjusts color scheme based on light/dark mode.

---

## 📱 Bottom Navigation Bar

**Global navigation bar visible across all screens.**

**Tabs:**

1. **Home** – Main feed (posts, trending forums & classrooms)
2. **Classrooms** – List and join active classes
3. **Forum** – Discover or create discussion groups
4. **Mentors** – Find and connect with mentors
5. **Toolkits** – Access Resume Builder, Quiz, AI Study Assistant, Scholarship Finder

**Style:**

* Active Tab: Primary Blue icon with text label
* Inactive Tab: Gray icon
* Background: White (light mode), Dark Gray (dark mode)
* Slight shadow for elevation

---

## 🪄 Typography

**Font Family:** Inter (modern, clean, and readable)

| Text Type  | Font Size | Weight   | Color                     |
| ---------- | --------- | -------- | ------------------------- |
| Heading 1  | 24px      | Bold     | Primary Dark Blue / White |
| Heading 2  | 20px      | SemiBold | Primary Dark Blue / White |
| Subheading | 16px      | Medium   | Gray / Light Gray         |
| Body       | 14px      | Regular  | Black / White             |
| Caption    | 12px      | Regular  | Gray / Light Gray         |

---

## 🧩 Components & Elements

### Buttons

* **Primary Button:** Blue background (`#0077B5`), white text.
* **Secondary Button:** White background, blue border, blue text.
* **Rounded corners:** 10px
* **Hover/Active state:** Slightly darker shade of blue.

### Cards

* Used for posts, forums, classrooms, and mentors.
* **Rounded corners:** 16px
* **Shadow:** Subtle drop shadow for elevation.
* **Padding:** 12–16px

### Text Inputs

* Rounded edges (8px)
* Border color: `#DADADA`
* Focused border: `#0077B5`
* Hint text: `#9E9E9E`

### Avatars & Images

* Profile images circular.
* Post and forum images use rounded rectangles.

---

## 🧱 Layout & Spacing

* **Global padding:** 16px
* **Between sections:** 12–20px
* **Consistent use of white space** to keep UI breathable and friendly.

---

## 💬 Dark Mode Accent Rules

* Accent elements like buttons, active icons, and highlights use `#1DA1F2`.
* All cards and surfaces have lighter contrast backgrounds.
* Text remains highly legible (WCAG contrast-compliant).

---

## ⚙️ Theming Implementation in Flutter

Theme management is handled through a **centralized AppTheme class**:

```dart
ThemeData lightTheme = ThemeData(
  brightness: Brightness.light,
  primaryColor: Color(0xFF0077B5),
  scaffoldBackgroundColor: Colors.white,
  appBarTheme: AppBarTheme(
    backgroundColor: Colors.white,
    foregroundColor: Colors.black,
    elevation: 1,
  ),
  textTheme: GoogleFonts.interTextTheme(),
  bottomNavigationBarTheme: BottomNavigationBarThemeData(
    backgroundColor: Colors.white,
    selectedItemColor: Color(0xFF0077B5),
    unselectedItemColor: Colors.grey,
  ),
);

ThemeData darkTheme = ThemeData(
  brightness: Brightness.dark,
  primaryColor: Color(0xFF1DA1F2),
  scaffoldBackgroundColor: Color(0xFF121212),
  appBarTheme: AppBarTheme(
    backgroundColor: Color(0xFF1E1E1E),
    foregroundColor: Colors.white,
  ),
  textTheme: GoogleFonts.interTextTheme(ThemeData.dark().textTheme),
  bottomNavigationBarTheme: BottomNavigationBarThemeData(
    backgroundColor: Color(0xFF1E1E1E),
    selectedItemColor: Color(0xFF1DA1F2),
    unselectedItemColor: Colors.grey,
  ),
);
```

---

## 🧭 Global UI Rules

* The **AppBar** and **BottomBar** appear on all main screens.
* Every component follows consistent padding, radius, and color use.
* Icons use `MaterialSymbolsOutlined` for uniformity.
* UI elements are responsive and adapt across mobile screen sizes.
* Light and dark themes are automatically applied and user-toggleable.

---

### ✅ Summary

This global UI system ensures:

* A **clean, professional aesthetic** inspired by LinkedIn.
* **Consistency** across all screens and elements.
* Easy implementation of **light/dark themes**.
* Centralized theming for scalable development and future updates.
