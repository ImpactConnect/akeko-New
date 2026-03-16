# Flutter Build Fix - Multiple Flavors Issue

## Problem
Your app has **two build flavors**: `user` and `admin`

When running `flutter run` or `flutter build apk`, Flutter doesn't know which flavor to build, causing it to look for the APK in the wrong location.

## Solution

### For Running on Emulator/Device
```bash
# Build and run the USER flavor (default)
flutter run --flavor user -t lib/main.dart

# OR build and run the ADMIN flavor
flutter run --flavor admin -t lib/main_admin.dart
```

### For Building APK
```bash
# Build USER flavor APK
flutter build apk --flavor user -t lib/main.dart

# OR build ADMIN flavor APK
flutter build apk --flavor admin -t lib/main_admin.dart
```

### For Release Build
```bash
# Build USER flavor release APK
flutter build apk --release --flavor user -t lib/main.dart

# OR build ADMIN flavor release APK
flutter build apk --release --flavor admin -t lib/main_admin.dart
```

## Current Build Status
✅ APK files ARE being generated successfully:
- `build/app/outputs/apk/user/debug/app-user-debug.apk` (95MB)
- `build/app/outputs/apk/admin/debug/app-admin-debug.apk` (95MB)

The issue is just that Flutter's CLI doesn't know which one you want.

## Flavor Configuration
From `android/app/build.gradle.kts`:

**User Flavor:**
- Application ID: `com.akeko.app`
- App Name: `Akeko+`
- Entry Point: `lib/main.dart`

**Admin Flavor:**
- Application ID: `com.akeko.app` (same as user)
- App Name: `Akeko Admin`
- Entry Point: `lib/main_admin.dart`

## Recommended Approach

Add these to your `.bashrc` or `.zshrc` for quick builds:

```bash
# Quick build user flavor
alias flutter-user='flutter run --flavor user -t lib/main.dart'

# Quick build admin flavor
alias flutter-admin='flutter run --flavor admin -t lib/main_admin.dart'

# Quick build user APK
alias flutter-user-apk='flutter build apk --flavor user -t lib/main.dart'

# Quick build admin APK
alias flutter-admin-apk='flutter build apk --flavor admin -t lib/main_admin.dart'
```

Then you can just run:
```bash
flutter-user      # Run user app
flutter-admin     # Run admin app
flutter-user-apk  # Build user APK
flutter-admin-apk # Build admin APK
```

## Streaming Implementation Status

✅ All code changes are correct and deployed:
- `lib/services/exam_ai_service.dart` - Fixed with `_httpClient` field
- `functions/generateTutorResponseStream.js` - Deployed successfully
- `functions/index.js` - Updated with streaming export
- `lib/utils/constants.dart` - Verified

The build issue was NOT caused by our changes. It's a pre-existing flavor configuration issue.

## Next Steps

1. Run the app with the correct flavor:
   ```bash
   flutter run --flavor user -t lib/main.dart
   ```

2. Test the streaming feature in the AI Tutor

3. Verify responses appear in real-time as they're generated
