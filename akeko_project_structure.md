# Akeko+ Project Structure & Firestore Data Models

This document provides a detailed breakdown of the **project architecture**, **folder organization**, and **Firestore models** for all major features in the Akeko+ mobile application.

---

## Overview

**Akeko+** is a mobile app designed to guide students and young professionals through career discovery, mentorship, learning support, scholarships, and AI-driven tools. The app uses **Flutter** for frontend development and **Firebase (Firestore, Auth, Storage, Functions)** for backend services.

---

## Project Structure

```
lib/
 ├── main.dart
 ├── models/
 │     ├─ user_model.dart
 │     ├─ mentor_model.dart
 │     ├─ tutor_model.dart
 │     ├─ forum_model.dart
 │     ├─ post_model.dart
 │     ├─ classroom_model.dart
 │     ├─ scholarship_model.dart
 │     ├─ resume_model.dart
 │     ├─ message_model.dart
 │     ├─ notification_model.dart
 │     ├─ quiz_model.dart
 │     └─ badge_model.dart
 │
 ├── services/
 │     ├─ auth_service.dart
 │     ├─ user_service.dart
 │     ├─ post_service.dart
 │     ├─ forum_service.dart
 │     ├─ classroom_service.dart
 │     ├─ mentor_service.dart
 │     ├─ tutor_service.dart
 │     ├─ scholarship_service.dart
 │     ├─ resume_service.dart
 │     ├─ message_service.dart
 │     └─ notification_service.dart
 │
 ├── providers/
 │     ├─ user_provider.dart
 │     ├─ auth_provider.dart
 │     ├─ post_provider.dart
 │     ├─ forum_provider.dart
 │     ├─ classroom_provider.dart
 │     └─ mentor_provider.dart
 │
 ├── screens/
 │     ├─ splash/
 │     │     └─ splash_screen.dart
 │     ├─ auth/
 │     │     ├─ welcome_screen.dart
 │     │     ├─ sign_in_screen.dart
 │     │     ├─ sign_up_screen.dart
 │     │     ├─ role_selection_screen.dart
 │     │     └─ profile_completion_screen.dart
 │     ├─ home/
 │     │     └─ home_screen.dart
 │     ├─ profile/
 │     │     └─ user_profile_screen.dart
 │     ├─ forum/
 │     │     ├─ forum_list_screen.dart
 │     │     ├─ forum_detail_screen.dart
 │     │     └─ create_forum_screen.dart
 │     ├─ mentorship/
 │     │     ├─ mentor_list_screen.dart
 │     │     ├─ mentor_detail_screen.dart
 │     │     └─ mentorship_request_screen.dart
 │     ├─ classroom/
 │     │     ├─ classroom_list_screen.dart
 │     │     ├─ classroom_detail_screen.dart
 │     │     └─ create_classroom_screen.dart
 │     ├─ scholarship/
 │     │     ├─ scholarship_list_screen.dart
 │     │     └─ scholarship_detail_screen.dart
 │     ├─ resume/
 │     │     ├─ resume_builder_screen.dart
 │     │     └─ portfolio_screen.dart
 │     ├─ quiz/
 │     │     ├─ quiz_list_screen.dart
 │     │     └─ quiz_play_screen.dart
 │     ├─ notification/
 │     │     └─ notification_screen.dart
 │     └─ chat/
 │           ├─ chat_list_screen.dart
 │           └─ chat_detail_screen.dart
 │
 ├── widgets/
 │     ├─ custom_button.dart
 │     ├─ text_input.dart
 │     ├─ post_card.dart
 │     ├─ forum_card.dart
 │     ├─ classroom_card.dart
 │     ├─ mentor_card.dart
 │     ├─ scholarship_card.dart
 │     ├─ badge_card.dart
 │     └─ appbar_global.dart
 │
 ├── theme/
 │     ├─ app_colors.dart
 │     ├─ app_text_styles.dart
 │     └─ app_theme.dart
 │
 ├── utils/
 │     ├─ validators.dart
 │     ├─ formatters.dart
 │     ├─ constants.dart
 │     └─ helpers.dart
 │
 └── routes/
       └─ app_routes.dart
```

---

## Firestore Data Models

Each data model corresponds to a Firestore collection and its document structure.

### User Model

```dart
class UserModel {
  String uid;
  String fullName;
  String email;
  String role;
  String? gender;
  String? country;
  String? state;
  String? educationLevel;
  String? institution;
  String? course;
  List<String>? skills;
  String? bio;
  String? profileImage;
  bool verified;
  DateTime createdAt;
}
```

### Mentor Model

```dart
class MentorModel {
  String id;
  String userId;
  List<String> expertise;
  int yearsExperience;
  String bio;
  String? linkedIn;
  bool verified;
}
```

### Tutor Model

```dart
class TutorModel {
  String id;
  String userId;
  List<String> subjectExpertise;
  int experienceYears;
  String qualification;
  String bio;
  bool verified;
}
```

### Forum Model

```dart
class ForumModel {
  String id;
  String title;
  String description;
  String category;
  String createdBy;
  String creatorRole;
  String? coverImage;
  int membersCount;
  DateTime createdAt;
}
```

### Post Model

```dart
class PostModel {
  String id;
  String userId;
  String authorName;
  String authorRole;
  String text;
  String? imageUrl;
  int likesCount;
  int commentsCount;
  DateTime createdAt;
}
```

### Classroom Model

```dart
class ClassroomModel {
  String id;
  String tutorId;
  String title;
  String description;
  String subject;
  String? coverImage;
  bool isPublic;
  int studentCount;
  DateTime createdAt;
}
```

### Scholarship Model

```dart
class ScholarshipModel {
  String id;
  String title;
  String description;
  String country;
  List<String> fieldOfStudy;
  String degreeLevel;
  String fundingType;
  DateTime deadline;
  String link;
}
```

### Resume Model

```dart
class ResumeModel {
  String userId;
  String fullName;
  Map<String, String> contactInfo;
  List<Map<String, String>> education;
  List<Map<String, String>> experience;
  List<String> skills;
  List<String> achievements;
  String summary;
  String? pdfUrl;
}
```

### Message Model

```dart
class MessageModel {
  String id;
  String senderId;
  String receiverId;
  String text;
  String? mediaUrl;
  DateTime timestamp;
}
```

### Notification Model

```dart
class NotificationModel {
  String id;
  String userId;
  String title;
  String message;
  String type;
  bool isRead;
  DateTime createdAt;
}
```

### Quiz Model

```dart
class QuizModel {
  String id;
  String subject;
  String topic;
  String question;
  List<String> options;
  String correctOption;
  String difficulty;
  String createdBy;
}
```

### Badge Model

```dart
class BadgeModel {
  String id;
  String title;
  String description;
  String icon;
  int xpValue;
}
```

---

## Summary

This structure ensures clean modularity, scalability, and easy mapping of Firestore collections to Dart objects. Next steps include implementing CRUD services, setting up providers, and integrating Firestore queries for forums, posts, and scholarships.
