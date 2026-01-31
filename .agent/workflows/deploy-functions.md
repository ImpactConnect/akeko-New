---
description: How to safely deploy Firebase Functions without breaking stable functions
---

# Safe Firebase Functions Deployment Workflow

This workflow ensures existing working functions are not accidentally broken during deployments.

## Pre-Deployment Checklist

### 1. Identify Impact Scope
Before making ANY changes to a function file:
- [ ] Is this a NEW function or EXISTING function?
- [ ] If EXISTING: Is it currently working in production?
- [ ] If EXISTING: What specific lines are being changed?

### 2. For EXISTING Functions - Required Steps

#### a) Backup Original Code
```bash
# Create a backup before modifying
copy functions\<filename>.js functions\backups\<filename>_backup_<date>.js
```

#### b) Document Current Behavior
- Note the current function type (onCall, onRequest, onSchedule, etc.)
- Note the current dependencies (imports, helper functions)
- Note the return format (what does it return to the client?)

#### c) Notify User BEFORE Changes
If modifying an existing working function:
> ⚠️ I need to modify the existing `<function_name>` function to fix `<issue>`.
> Current behavior: `<description>`
> Proposed change: `<description>`
> Risk: `<low/medium/high>`
> 
> Do you want me to proceed?

### 3. Code Change Rules

#### DO NOT change these without explicit approval:
1. **Function Type** (onCall → onRequest) - This breaks client code!
2. **Return Format** - Clients depend on specific response structure
3. **Import/Helper Functions** - Reuse existing patterns, don't reinvent
4. **Authentication Logic** - Match existing patterns in the codebase

#### ALWAYS check before using custom implementations:
1. Does `loadTutorProviderConfig()` or similar already exist?
2. Does `callLLMProvider()` return an object or string?
3. What format does the client expect in the response?

### 4. Deployment Commands

// turbo-all
#### Single function deployment (SAFE):
```bash
firebase deploy --only functions:<functionName>
```

#### Multiple functions (use with caution):
```bash
firebase deploy --only functions:<func1>,functions:<func2>
```

#### NEVER use without review:
```bash
firebase deploy --only functions  # Deploys ALL functions - risky!
```

### 5. Post-Deployment Verification
After deploying any function:
1. Check Firebase Console for deployment success
2. Test the specific feature in the app
3. Check logs for any errors: `firebase functions:log --only <functionName>`

## Function Type Change Warning

⚠️ **CRITICAL**: Changing function type requires these steps:

1. **Delete old function first**:
   ```bash
   firebase functions:delete <functionName> --force
   ```

2. **Then deploy new version**:
   ```bash
   firebase deploy --only functions:<functionName>
   ```

3. **Update client code** if call method changes (Callable vs HTTP)

## Known Working Patterns

### AI/LLM Calls
```javascript
// CORRECT: Use existing config loader
const modelCfg = await loadTutorProviderConfig();
const result = await callLLMProvider(modelCfg, messages);
// result IS the text string directly, NOT result.content!
```

### Don't duplicate message saves
If the Flutter client creates an intro message, the Cloud Function should NOT also save a message.

## Rollback Procedure

If a function breaks after deployment:
1. Restore from backup: `copy functions\backups\<filename>_backup.js functions\<filename>.js`
2. Redeploy: `firebase deploy --only functions:<functionName>`
