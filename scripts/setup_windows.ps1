# Windows PowerShell setup script for MediRecall (Team Helios)
$ErrorActionPreference = "Stop"

Write-Host "=== MediRecall Windows Development Setup ===" -ForegroundColor Green

$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

# 1. Python virtual environment
if (-not (Test-Path "$Root\data-pipeline\.venv")) {
    Write-Host "Creating Python virtual environment..."
    python -m venv "$Root\data-pipeline\.venv"
}
& "$Root\data-pipeline\.venv\Scripts\python.exe" -m pip install --upgrade pip
& "$Root\data-pipeline\.venv\Scripts\python.exe" -m pip install -r "$Root\data-pipeline\requirements.txt"

# 2. Backend dependencies
Write-Host "Installing backend dependencies..."
Set-Location "$Root\backend"
npm install
if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
}

# 3. Admin dashboard dependencies
Write-Host "Installing admin-dashboard dependencies..."
Set-Location "$Root\admin-dashboard"
npm install

# 4. Mobile app dependencies
Write-Host "Installing mobile-app dependencies..."
Set-Location "$Root\mobile-app"
npm install --legacy-peer-deps

Write-Host "Setup complete! See README.md for running each service." -ForegroundColor Green
