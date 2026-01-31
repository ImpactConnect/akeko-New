class AgoraConfig {
  // Agora App ID from console.agora.io
  static const String appId = '7f165a73c85a433a814ae4647f6eddc1';
  
  // For production, implement a token server
  // For development/testing, we can use null (less secure)
  static const String? token = null;
  
  // Channel name format for mentorship sessions
  static String getChannelName(String sessionId) {
    return 'session_$sessionId';
  }
}
