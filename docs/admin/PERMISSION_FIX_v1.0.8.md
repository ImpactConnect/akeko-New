# Permission Fix v1.0.8+16

## Issue

Google Play Console detecting `READ_MEDIA_IMAGES` and `READ_MEDIA_VIDEO` permissions.

## Root Cause

Using `tools:node="remove"` doesn't always work reliably. The plugins (`image_picker` and `file_picker`) add these permissions in their own manifests, and the manifest merger can still include them.

## Solution (Following Google's Recommendation)

**COMPLETELY DELETE** all storage permission lines from AndroidManifest.xml instead of using `tools:node="remove"`.

### What We Removed:
```xml
<!-- DELETED - No longer in manifest -->
<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" />
<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" />
<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />
<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />
<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />
```

### What We Kept:
```xml
<!-- KEPT - Required for camera functionality -->
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
```

## Why This Works

1. **image_picker v1.0.7** (we're using 1.0.7) automatically uses Android System Photo Picker on Android 13+
2. **file_picker v10.3.8** uses system file picker which doesn't need permissions
3. By NOT declaring the permissions in our manifest, the plugins can't add them back
4. The System Photo Picker handles permissions on a per-file basis internally

## Package Versions (Verified)

- ✅ `image_picker: ^1.0.7` (>= 1.0.0 required)
- ✅ `file_picker: ^10.3.8` (latest)

Both packages support the System Photo Picker API.

## Changes in v1.0.8+16

1. **Deleted** all `READ_MEDIA_*` permission lines
2. **Deleted** all `READ_EXTERNAL_STORAGE` and `WRITE_EXTERNAL_STORAGE` lines
3. **Kept** `CAMERA` permission (needed for camera capture)
4. **Kept** `RECORD_AUDIO` permission (needed for voice recording)

## Build Command

```bash
flutter clean
flutter build appbundle --flavor user --split-debug-info=build/app/outputs/symbols --obfuscate
```

## Verification

After building, verify NO storage permissions in bundle:

```bash
# Extract manifest from bundle
unzip -p build/app/outputs/bundle/userRelease/app-user-release.aab base/manifest/AndroidManifest.xml > /tmp/manifest.xml

# Check for storage permissions (should return NOTHING)
grep -E "READ_MEDIA|READ_EXTERNAL|WRITE_EXTERNAL" /tmp/manifest.xml
```

## Expected Result

The bundle should contain:
- ✅ `CAMERA` permission (for taking photos)
- ✅ `RECORD_AUDIO` permission (for voice recording)
- ✅ `INTERNET`, `ACCESS_NETWORK_STATE` (network)
- ✅ `MODIFY_AUDIO_SETTINGS`, `BLUETOOTH*` (voice calls)
- ❌ NO `READ_MEDIA_IMAGES`
- ❌ NO `READ_MEDIA_VIDEO`
- ❌ NO `READ_MEDIA_AUDIO`
- ❌ NO `READ_EXTERNAL_STORAGE`
- ❌ NO `WRITE_EXTERNAL_STORAGE`

## How Image/File Picking Works Without Permissions

**Android 13+ (API 33+):**
- Uses System Photo Picker (built-in)
- No permissions needed
- User grants access per-file

**Android 11-12 (API 30-32):**
- Uses Scoped Storage
- No broad permissions needed
- Access limited to selected files

**Camera:**
- Uses `CAMERA` permission (allowed by policy)
- Takes photos directly

This is fully compliant with Google Play's policy for one-time/infrequent access.

## Testing Checklist

Test these features to ensure they still work:

- [ ] Profile picture upload (gallery) - Should use System Photo Picker
- [ ] Profile picture capture (camera) - Should request CAMERA permission
- [ ] AI Tutor image upload - Should use System Photo Picker
- [ ] AI Tutor document upload - Should use system file picker
- [ ] Resume PDF upload - Should use system file picker
- [ ] Mentorship file sharing - Should use system file picker

All should work WITHOUT requesting storage permissions.



