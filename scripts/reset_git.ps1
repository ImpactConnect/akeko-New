param(
  [switch]$Force
)

Write-Host "Resetting Git repository: this will delete .git history." -ForegroundColor Yellow
if (-not $Force) {
  $confirm = Read-Host "Type 'YES' to proceed"
  if ($confirm -ne 'YES') {
    Write-Host "Aborted." -ForegroundColor Red
    exit 1
  }
}

if (Test-Path .git) {
  Write-Host "Removing existing .git directory..." -ForegroundColor Yellow
  Remove-Item -Recurse -Force .git
}

Write-Host "Initializing new Git repository..." -ForegroundColor Green
git init | Out-Null

# Ensure main as default branch
try {
  git checkout -b main | Out-Null
} catch {
  Write-Host "Could not create 'main' branch, using default." -ForegroundColor Yellow
}

# Ensure .gitignore exists
if (-not (Test-Path .gitignore)) {
  "# Generated .gitignore" | Set-Content .gitignore
}

Write-Host "Staging files..." -ForegroundColor Green
git add .

Write-Host "Creating initial commit..." -ForegroundColor Green
git commit -m "Initial commit after history reset" | Out-Null

Write-Host "Done. To attach a new remote, run:" -ForegroundColor Cyan
Write-Host "  git remote add origin <YOUR_GITHUB_REPO_URL>"
Write-Host "  git push -u origin main"