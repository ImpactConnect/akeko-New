## Scholarship & Opportunity Module - Development Document

### Overview

The Scholarship Module in **Akeko+** provides students and professionals access to curated opportunities like scholarships, internships, fellowships, and jobs. All entries are managed from the **admin panel**, and the user app fetches opportunities from the database in real time. The module is designed to offer personalization and filtering to match each user’s career level, location, and preferences.

---

### Core Features

1. **Opportunity Categories**

   * Scholarship
   * Internship
   * Fellowship
   * Job

2. **Tags and Filters**

   * **Country:** (Determined by admin from a dropdown or tag selector)
   * **Level:** Post-secondary, Undergraduate, Postgraduate, Graduate, OND, HND
   * **Fund Type:** Fully Funded, Partially Funded, Grants
   * **Location:** Local, Abroad
   * **Deadline:** Automatically calculated based on closing date
   * **Field of Study:** User or admin-defined categories (e.g., STEM, Arts, Business)
   * **Eligibility:** Short note on who can apply

3. **User Interactions**

   * View detailed scholarship information
   * Save/bookmark opportunities for later
   * Share opportunities (link, WhatsApp, etc.)
   * Apply now (opens application link)
   * Personalized "Matches for You" based on user preference

4. **Admin Functions**

   * Create, edit, and delete scholarship posts
   * Define and assign tags (Country, Level, Fund Type, Field)
   * Mark opportunities as trending or featured
   * Track number of views and saves per post
   * Set expiration date (auto-remove expired posts)

---

### UI Flow & Components

#### **User App (Student/Mentor/Tutor)**

* **Scholarship Feed Page**

  * Display latest and trending opportunities
  * Filter bar for Category, Country, Fund Type, Level, Location
  * Search bar (keyword-based search)
  * Each card shows:

    * Title
    * Organization/Institution name
    * Deadline
    * Tags (Country, Fund Type, Level)
    * "Apply Now" button

* **Scholarship Detail Page**

  * Title, Description, Requirements, Benefits
  * Eligibility criteria
  * Tags and category chips
  * Share, Save, and Apply buttons
  * Application link (external URL)

* **Scholarship Matches for You**

  * Auto-curated list based on user’s stored preferences (in profile)
  * Uses tag matching (e.g., Country = Nigeria, Level = Undergraduate)

#### **Admin Panel**

* **Opportunity Management Page**

  * Add new post form with fields:

    * Title
    * Description (Rich Text Editor)
    * Type (Scholarship, Internship, etc.)
    * Country
    * Level
    * Fund Type
    * Location
    * Field of Study
    * Deadline Date
    * Application Link
    * Featured (Boolean)
  * Table view to manage all opportunities
  * Filters to view expired, active, or upcoming posts
  * Analytics section (Views, Saves, Clicks)

---

### Firestore Model Design

**Collection:** `opportunities`

**Document Fields:**

```json
{
  "id": "auto_id",
  "title": "UNILAG Postgraduate Scholarship Program 2025",
  "type": "Scholarship",
  "country": "Nigeria",
  "level": "Postgraduate",
  "fundType": "Fully Funded",
  "location": "Local",
  "field": "Engineering",
  "description": "Full funding for postgraduate students...",
  "eligibility": "Must be a Nigerian citizen enrolled in...",
  "deadline": "2025-04-10",
  "applicationLink": "https://unilagscholarship.org/apply",
  "featured": true,
  "createdBy": "admin_uid",
  "createdAt": "timestamp",
  "views": 154,
  "saves": 23,
  "tags": ["Nigeria", "Postgraduate", "Fully Funded", "Local"],
  "status": "active"
}
```

---

### Logic Flow

1. **Admin adds opportunity** → Stored in Firestore under `opportunities` collection.
2. **User fetches data** → App loads active posts using query filters.
3. **Personalized Matching** → Compare user’s profile preferences (Country, Level, Field, Fund Type) against the opportunity tags.
4. **Save & Share** → Saved opportunities linked to `users/{userId}/saved_opportunities`.
5. **Auto-cleanup** → Cron or cloud function runs daily to archive expired posts.

---

### Future Improvements

* Integrate AI for smart recommendation and matching.
* Allow users to subscribe for email/push alerts for new opportunities in their category.
* Add verification tag for verified scholarships (to ensure authenticity).
* Multi-language support for international reach.
