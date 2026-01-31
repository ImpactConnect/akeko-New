# PowerShell script to migrate firebase-functions from v3 to v4+ API
# This script updates the deprecated runWith() syntax to the new v4+ format

$functionsDir = "c:\Users\HP\Desktop\akeko_app\functions"

# List of files to update
$filesToUpdate = @(
    "chatCareerFollowup.js",
    "generateShortlist.js",
    "generateCareerDetail.js",
    "generateTutorResponse.js",
    "generateTTS.js"
)

foreach ($file in $filesToUpdate) {
    $filePath = Join-Path $functionsDir $file
    Write-Host "Processing $file..."
    
    if (Test-Path $filePath) {
        $content = Get-Content $filePath -Raw
        
        # Pattern 1: functions.runWith({ secrets: ['KEY'] }).https.onCall(async (data, context) =>
        # Replace with: functions.https.onCall({ secrets: ['KEY'] }, async (data, context) =>
        $content = $content -replace 'functions\.runWith\(\{([^\}]+)\}\)\.https\.onCall\(async \(', 'functions.https.onCall({$1}, async ('
        
        # Pattern 2: functions.runWith({ secrets: [KEY1, KEY2] }).https.onRequest(async (req, res) =>
        # Replace with: functions.https.onRequest({ secrets: [KEY1, KEY2] }, async (req, res) =>
        $content = $content -replace 'functions\.runWith\(\{([^\}]+)\}\)\.https\.onRequest\(async \(', 'functions.https.onRequest({$1}, async ('
        
        # Pattern 3: Multi-line runWith (for generateTutorResponse.js and generateTTS.js)
        # This is trickier, we need to handle cases like:
        # functions
        #   .runWith({
        #     ...
        #   })
        #   .https.onCall(...)
        
        # For now, let's handle the simple substitution that works for most cases
        $content = $content -replace '\.runWith\(\{', '.https.onCall({'
        $content = $content -replace '\}\)\s*\.https\.onCall\(', '}, '
        
        Set-Content $filePath -Value $content -NoNewline
        Write-Host "Updated $file"
    } else {
        Write-Host "File not found: $file"
    }
}

Write-Host "Migration complete!"
