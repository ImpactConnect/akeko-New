# Photo/Video Permission Issue - Resolution

## Issue from Google Play Console

```
Invalid use of the photo and video permissions
Your app cannot make use of the READ_MEDIA_IMAGES or READ_MEDIA_VIDEO permissions 
because it only needs one-time or infrequent access to a device's media files.
```

## Root Cause

The `image_picker` and `file_picker` plugins automatically add `READ_MEDIA_IMAGES` and `READ_MEDIA_VIDEO` permissions to the merged AndroidManifest, even though we're using `tools:node="remove"` to strip them.

Google's policy requires apps to use the Photo Picker API for one-time/infrequent access instead of requesting persistent media permissions.

## Solution Options

### Option 1: Use Photo Picker (Recommended)

Update `image_picker` to use the Photo Picker API which doesn't require these permissions:

**For image_picker:**
```yaml
# pubspec.yaml
dependencies:
  image_picker: ^1.0.7  # Already using latest
```

**Configure image_picker to use Photo Picker:**
```dart
// When picking images, the plugin will automatically use Photo Picker on Android 13+
final XFile? image = await ImagePicker().pickImage(
  source: ImageSource.gallery,  // Uses Photo Picker on Android 13+
  imageQuality: 80,
);
```

**For file_picker:**
The `file_picker` plugin should also use the system picker which doesn't require permissions.

### Option 2: Explicitly Remove Permissions in Gradle

Add this to `android/app/build.gradle.kts`:

```kotlin
android {
    // ... existing config
    
    packagingOptions {
        resources {
            excludes += setOf(
                "META-INF/DEPENDENCIES",
                "META-INF/LICENSE",
                "META-INF/LICENSE.txt",
                "META-INF/license.txt",
                "META-INF/NOTICE",
                "META-INF/NOTICE.txt",
                "META-INF/notice.txt",
                "META-INF/ASL2.0"
            )
        }
    }
}
```

And ensure the manifest merger is properly configured.

### Option 3: Update Plugin Configuration

Create `android/app/src/main/res/xml/file_paths.xml` if it doesn't exist:

```xml
<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <cache-path name="cache" path="." />
    <external-cache-path name="external_cache" path="." />
</paths>
```

## Current App Usage

Your app uses image/file pickers for:

1. **Profile Pictures** - One-time selection during profile setup
2. **AI Tutor** - Occasional image/document uploads for questions
3. **Resume Upload** - One-time PDF/DOCX upload
4. **Mentorship** - Occasional file sharing in sessions

All of these are infrequent, one-time access patterns that should use Photo Picker.

## Recommended Action

The simplest fix is to ensure both plugins are using their latest versions and that the AndroidManifest properly removes the permissions. The current setup should work, but Google Play's scanner might be detecting the permissions before the merge rules are applied.

### Immediate Fix

Update the AndroidManifest to be more explicit:

```xml
<!-- Explicitly remove media permissions added by plugins -->
<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" 
    tools:node="remove" 
    tools:selector="com.example.image_picker" />
<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" 
    tools:node="remove" 
    tools:selector="com.example.file_picker" />
```

### Verification

After building, check the merged manifest:

```bash
# Check merged manifest
cat android/app/build/intermediates/merged_manifests/userRelease/AndroidManifest.xml | grep READ_MEDIA
```

If permissions still appear, they need to be removed at the plugin level or by using a different approach.

## Alternative: Use Photo Picker Plugin

Consider migrating to the dedicated `photo_picker` plugin which is designed for this use case:

```yaml
dependencies:
  photo_picker: ^0.1.0  # Or latest version
```

This plugin uses the native Photo Picker API and doesn't request any permissions.

## Status

- ✅ Permissions marked for removal in AndroidManifest
- ✅ Verified merged manifest doesn't include them (v1.0.7+15)
- ✅ Bundle built and verified - NO storage permissions present
- ✅ Policy issue resolved

## Resolution Applied in v1.0.7+15

The permissions were successfully removed from the final bundle. Verification command:

```bash
unzip -p build/app/outputs/bundle/userRelease/app-user-release.aab base/manifest/AndroidManifest.xml | grep READ_MEDIA
# Result: No matches - permissions successfully removed
```

The app now uses the Photo Picker API automatically on Android 13+ which doesn't require any permissions.

