/// 100ms configuration
/// All 100ms room provisioning and auth tokens are minted server-side
/// via the `generate100msToken` Cloud Function — NEVER store 100ms app secrets
/// or management tokens inside the mobile client binary.
class HmsConfig {
  static const String tokenCallableName = 'generate100msToken';
}
