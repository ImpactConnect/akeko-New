# Session-Based Mentorship - Implementation Plan (Phase 1)

## Overview

Replace basic messaging with structured mentorship sessions featuring booking, preparation, live collaboration, and action tracking.

---

## User Review Required

> [!IMPORTANT]
> **Breaking Change**: This replaces the "Message" button with "Book Session". Existing message functionality will be preserved in a separate "Quick Messages" feature for urgent/informal communication.

> [!WARNING]
> **Data Migration**: Existing mentorships will need default sessions created. Recommend notifying users about the new system.

---

## Proposed Changes

### 1. Data Models

#### [NEW] [lib/models/mentorship_session.dart](file:///c:/Users/HP/Desktop/akeko_app/lib/models/mentorship_session.dart)

```dart
class MentorshipSession {
  final String id;
  final String mentorshipId;
  final String mentorId;
  final String studentId;
  final DateTime scheduledAt;
  final Duration duration; // 30min, 1hr, etc.
  final String status; // 'scheduled', 'in_progress', 'completed', 'cancelled'
  
  // Pre-session
  final String goal;
  final String challenges;
  final List<String> questions;
  
  // During session
  final String sharedNotes;
  final List<ActionItem> actionItems;
  final List<Resource> resourcesShared;
  
  // Post-session
  final String summary;
  final DateTime? completedAt;
  final int? rating;
}
```

#### [NEW] [lib/models/action_item.dart](file:///c:/Users/HP/Desktop/akeko_app/lib/models/action_item.dart)

```dart
class ActionItem {
  final String id;
  final String title;
  final String? description;
  final DateTime? dueDate;
  final bool isCompleted;
  final String assignedTo; // 'student' or 'mentor'
  final DateTime createdAt;
}
```

---

### 2. Firestore Structure

```
mentorships/{mentorshipId}/
  ├── sessions/{sessionId}
  │   ├── id, mentorId, studentId
  │   ├── scheduledAt, duration, status
  │   ├── goal, challenges, questions
  │   ├── sharedNotes
  │   ├── summary, completedAt, rating
  │   └── actionItems/{itemId}
  │       └── title, description, dueDate, isCompleted
  └── resources/{resourceId}
      └── name, url, uploadedBy, uploadedAt
```

---

### 3. New Screens

#### [NEW] [lib/screens/mentorship/session_booking_screen.dart](file:///c:/Users/HP/Desktop/akeko_app/lib/screens/mentorship/session_booking_screen.dart)

**Purpose**: Book a new mentorship session

**Features**:
- Date & time picker
- Duration selector (30min, 1hr, 2hr)
- Prep form:
  - What do you want to achieve?
  - What challenges are you facing?
  - Questions to discuss
- Save and notify mentor

---

#### [NEW] [lib/screens/mentorship/mentorship_dashboard_screen.dart](file:///c:/Users/HP/Desktop/akeko_app/lib/screens/mentorship/mentorship_dashboard_screen.dart)

**Purpose**: View all mentorship sessions and progress

**Features**:
- Upcoming sessions list
- Past sessions archive
- Overall progress stats
- Quick action buttons

---

#### [NEW] [lib/screens/mentorship/session_room_screen.dart](file:///c:/Users/HP/Desktop/akeko_app/lib/screens/mentorship/session_room_screen.dart)

**Purpose**: Live session workspace

**Features**:
- Session header (date, time, goal)
- Shared notes editor (both can edit)
- Action items manager
- Resource sharing
- Mark complete button

---

### 4. Modified Screens

#### [MODIFY] [lib/screens/mentorship/mentor_profile_screen.dart](file:///c:/Users/HP/Desktop/akeko_app/lib/screens/mentorship/mentor_profile_screen.dart)

**Changes**:
- Replace "Message" button with "Book Session"
- Add "View Sessions" button if connected
- Update button actions

#### [MODIFY] [lib/screens/profile/profile_view_page.dart](file:///c:/Users/HP/Desktop/akeko_app/lib/screens/profile/profile_view_page.dart)

**Changes**:
- Similar button updates for student profiles
- Add session count display

---

### 5. Services

#### [NEW] [lib/services/mentorship_session_service.dart](file:///c:/Users/HP/Desktop/akeko_app/lib/services/mentorship_session_service.dart)

Methods:
- `createSession()` - Book new session
- `getUpcomingSessions()` - Fetch scheduled sessions
- `getPastSessions()` - Fetch completed sessions
- `updateSession()` - Update session details
- `completeSession()` - Mark session complete
- `cancelSession()` - Cancel session
- `addActionItem()` - Add action item
- `updateActionItem()` - Update/complete action item

---

## Verification Plan

### Automated Tests
```bash
flutter test test/services/mentorship_session_service_test.dart
flutter test test/models/mentorship_session_test.dart
```

### Manual Verification

1. **Booking Flow**:
   - Navigate to mentor profile
   - Click "Book Session"
   - Fill prep form
   - Verify session saved in Firestore
   - Verify mentor receives notification

2. **Session Room**:
   - Open scheduled session
   - Test notes editing (both users)
   - Add action items
   - Share resources
   - Complete session
   - Verify summary generation

3. **Dashboard**:
   - View upcoming sessions
   - View past sessions  
   - Check action item reminders
   - Verify progress tracking

---

## Phased Rollout

### Week 1: Foundation
- [ ] Create data models
- [ ] Set up Firestore structure
- [ ] Create session service

### Week 2: Booking
- [ ] Build booking screen
- [ ] Implement prep form
- [ ] Add notifications

### Week 3: Session Room
- [ ] Build session room screen
- [ ] Add notes editor
- [ ] Implement action items

### Week 4: Polish & Testing
- [ ] Create dashboard
- [ ] Add summary generation
- [ ] Test end-to-end
- [ ] Deploy

---

## Next Steps After Phase 1

**Phase 2**: Progress tracking with goals and milestones
**Phase 3**: Video call integration, learning paths
