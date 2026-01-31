# Agora Token Server Setup Guide

## 📦 Installation

### 1. Install Dependencies
```bash
cd functions
npm install agora-token --save
```

### 2. Configure Agora Credentials

Set your Agora credentials in Firebase functions config:

```bash
firebase functions:config:set agora.app_id="YOUR_AGORA_APP_ID"
firebase functions:config:set agora.app_certificate="YOUR_AGORA_APP_CERTIFICATE"
```

**Where to find these:**
1. Go to [Agora Console](https://console.agora.io/)
2. Select your project
3. **App ID:** Found on the Project Management page
4. **App Certificate:** Click "Config" → Enable "Primary Certificate" → Copy it

### 3. Update functions/index.js

Add this line to export the token function:

```javascript
const { generateAgoraToken } = require('./generateAgoraToken');
exports.generateAgoraToken = generateAgoraToken;
```

### 4. Deploy Function

```bash
firebase deploy --only functions:generateAgoraToken
```

## 🔧 Update App Code

Update `lib/services/voice_call_service.dart`:

```dart
import 'package:cloud_functions/cloud_functions.dart';

class VoiceCallService {
  final FirebaseFunctions _functions = FirebaseFunctions.instance;
  
  Future<String> _getAgoraToken(String channelName, int uid) async {
    try {
      final result = await _functions.httpsCallable('generateAgoraToken').call({
        'channelName': channelName,
        'uid': uid,
        'role': 'publisher',
      });
      
      return result.data['token'] as String;
    } catch (e) {
      print('❌ Error getting Agora token: $e');
      rethrow;
    }
  }
  
  Future<void> joinChannel(String channelName, {int uid = 0}) async {
    // ... existing code ...
    
    // Get token from server
    final token = await _getAgoraToken(channelName, uid);
    
    await _engine!.joinChannel(
      token: token,  // ✅ Use server-generated token
      channelId: channelName,
      uid: uid,
      options: const ChannelMediaOptions(
        // ... existing options ...
      ),
    );
  }
}
```

## 📱 Add pubspec.yaml Dependency

```yaml
dependencies:
  cloud_functions: ^4.0.0
```

## ✅ Testing

Test the token generation:

```bash
# In Firebase Console Functions logs, you should see:
✅ Generated Agora token for channel: session_abc123, uid: 12345
```

## 🔒 Security

- ✅ Requires authentication
- ✅ Validates input
- ✅ Tokens expire after 24 hours
- ✅ Logs generation for auditing

## 🚨 Troubleshooting

**"Agora credentials not configured"**
- Run the firebase config commands above
- Verify with: `firebase functions:config:get`

**"Failed to generate token"**
- Check App ID and Certificate are correct
- Ensure they're from the same Agora project
- Check function logs: `firebase functions:log`

**Call still not connecting**
- Verify function is deployed: `firebase functions:list`
- Check Flutter app has `cloud_functions` dependency
- Ensure user is authenticated before calling

## 📊 Monitoring

View token generation in Firebase Console:
- Functions → generateAgoraToken → Logs
- See success/error rates
- Monitor performance
