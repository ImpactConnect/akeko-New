# deploy-functions.ps1
# Batch deployment script to prevent quota errors
# Usage: .\deploy-functions.ps1

$ErrorActionPreference = "Continue"

Write-Host "=== Firebase Functions Batch Deployment ===" -ForegroundColor Cyan
Write-Host ""

# Get currently deployed functions
Write-Host "Fetching deployed functions..." -ForegroundColor Yellow
$deployedOutput = firebase functions:list 2>&1 | Out-String
$deployedFunctions = @()
$deployedOutput -split "`n" | ForEach-Object {
    if ($_ -match "^\s*│\s*(\w+)\s*│") {
        $deployedFunctions += $Matches[1]
    }
}
Write-Host "Found $($deployedFunctions.Count) deployed functions" -ForegroundColor Green

# All functions defined in index.js (active, not commented)
$allFunctions = @(
    # Career functions
    "generateShortlist",
    "generateCareerDetail", 
    "chatCareerFollowup",
    "exportCareerReportPdf",
    
    # Resume Builder
    "generateResume",
    "calculateAtsScore",
    "exportResume",
    "seedResumePrompts",
    "rewriteResumeText",
    "optimizeResumeOnSubmit",
    "seedResumeProviders",
    "resumeChat",
    
    # Resume Auditor V2
    "analyzeResumeVsJob",
    "optimizeResumeSection",
    "applyOptimization",
    
    # Resume Enhancements
    "analyzeKeywords",
    "generateCoverLetter",
    
    # Resume Optimizer
    "optimizeExistingResume",
    
    # Carousel
    "seedCarouselData",
    
    # AI Tutor
    "generateTutorResponse",
    
    # Exam Prep
    "examAnswerEvaluate",
    "examExplainLike10",
    "examTeachTopic",
    "examAnalyzeResults",
    "examPredictCorrectAnswer",
    "examExplainQuestion",
    "examGenerateQuestions",
    "examGenerateFocusAreas",
    "examSummarizeNotes",
    "ingestExamPdf",
    "fetchExamQuestions",
    
    # Exam AI Helpers
    "examHint",
    "examEvaluate",
    
    # Admin
    "getAvailableYears",
    "detectQuestionTopic"
)

# Find functions that need deployment (not in deployed list)
$needsDeploy = @()
foreach ($func in $allFunctions) {
    if ($deployedFunctions -notcontains $func) {
        $needsDeploy += $func
    }
}

if ($needsDeploy.Count -eq 0) {
    Write-Host ""
    Write-Host "All functions are already deployed!" -ForegroundColor Green
    Write-Host ""
    
    # Ask if user wants to redeploy anyway
    $redeploy = Read-Host "Do you want to redeploy all functions anyway? (y/n)"
    if ($redeploy -ne "y") {
        exit 0
    }
    $needsDeploy = $allFunctions
}

Write-Host ""
Write-Host "Functions to deploy: $($needsDeploy.Count)" -ForegroundColor Yellow
$needsDeploy | ForEach-Object { Write-Host "  - $_" -ForegroundColor Gray }
Write-Host ""

# Deploy in batches of 5
$batchSize = 5
$batches = @()
for ($i = 0; $i -lt $needsDeploy.Count; $i += $batchSize) {
    $batch = $needsDeploy[$i..([Math]::Min($i + $batchSize - 1, $needsDeploy.Count - 1))]
    $batches += ,@($batch)
}

Write-Host "Deploying in $($batches.Count) batches of up to $batchSize functions each" -ForegroundColor Cyan
Write-Host ""

$batchNum = 1
foreach ($batch in $batches) {
    $funcList = ($batch | ForEach-Object { "functions:$_" }) -join ","
    
    Write-Host "=== Batch $batchNum / $($batches.Count) ===" -ForegroundColor Magenta
    Write-Host "Deploying: $($batch -join ', ')" -ForegroundColor Yellow
    Write-Host ""
    
    firebase deploy --only $funcList
    
    if ($LASTEXITCODE -ne 0) {
        Write-Host "Batch $batchNum failed! Continue anyway? (y/n)" -ForegroundColor Red
        $continue = Read-Host
        if ($continue -ne "y") {
            exit 1
        }
    }
    
    $batchNum++
    
    if ($batchNum -le $batches.Count) {
        Write-Host ""
        Write-Host "Waiting 30 seconds before next batch..." -ForegroundColor Gray
        Start-Sleep -Seconds 30
    }
}

Write-Host ""
Write-Host "=== Deployment Complete ===" -ForegroundColor Green
