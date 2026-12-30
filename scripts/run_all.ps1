<#
.SYNOPSIS
  Starts and verifies the full MediRecall local stack (Backend API, Admin Dashboard, and Mobile Metro).
.USAGE
  .\scripts\run_all.ps1
  .\scripts\run_all.ps1 -InstallApk
#>
param(
    [switch]$InstallApk
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

function Test-PortListening([int]$Port) {
    try {
        $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
        return ($null -ne $conn)
    } catch {
        return $false
    }
}

Write-Host "=== MediRecall Full Project Launcher ===" -ForegroundColor Green

# 1. Backend REST API (port 4000)
if (-not (Test-PortListening 4000)) {
    Write-Host "Starting Backend REST API on port 4000..." -ForegroundColor Cyan
    Start-Process powershell -ArgumentList @(
        "-NoExit",
        "-Command",
        "Set-Location '$Root\backend'; npm run dev"
    ) -WindowStyle Normal
} else {
    Write-Host "[OK] Backend API already listening on port 4000." -ForegroundColor DarkGreen
}

# 2. Admin Web Dashboard (port 5173)
if (-not (Test-PortListening 5173)) {
    Write-Host "Starting Admin Web Dashboard on port 5173..." -ForegroundColor Cyan
    Start-Process powershell -ArgumentList @(
        "-NoExit",
        "-Command",
        "Set-Location '$Root\admin-dashboard'; npm run dev"
    ) -WindowStyle Normal
} else {
    Write-Host "[OK] Admin Dashboard already listening on port 5173." -ForegroundColor DarkGreen
}

# 3. Mobile Expo Metro Bundler (port 8081)
if (-not (Test-PortListening 8081)) {
    Write-Host "Starting Mobile Expo Metro Bundler on port 8081..." -ForegroundColor Cyan
    $javaHome = "C:\Users\Swapnil\.jdks\ms-17.0.18"
    $androidHome = "$env:LOCALAPPDATA\Android\Sdk"
    Start-Process powershell -ArgumentList @(
        "-NoExit",
        "-Command",
        "`$env:JAVA_HOME='$javaHome'; `$env:ANDROID_HOME='$androidHome'; Set-Location '$Root\mobile-app'; npx expo start --dev-client --port 8081"
    ) -WindowStyle Normal
} else {
    Write-Host "[OK] Expo Metro already listening on port 8081." -ForegroundColor DarkGreen
}

# 4. Wait & verify HTTP health endpoints
Start-Sleep -Seconds 2
$apiOk = $false
$dashOk = $false
$metroOk = $false

for ($i = 0; $i -lt 15; $i++) {
    if (-not $apiOk) {
        try {
            $h = Invoke-RestMethod "http://localhost:4000/api/v1/health" -TimeoutSec 2
            if ($h.status -eq "ok") { $apiOk = $true }
        } catch {}
    }
    if (-not $dashOk) {
        try {
            $d = Invoke-WebRequest "http://localhost:5173" -UseBasicParsing -TimeoutSec 2
            if ($d.StatusCode -eq 200) { $dashOk = $true }
        } catch {}
    }
    if (-not $metroOk) {
        try {
            $m = Invoke-WebRequest "http://localhost:8081/status" -UseBasicParsing -TimeoutSec 2
            if ($m.StatusCode -eq 200) { $metroOk = $true }
        } catch {}
    }
    if ($apiOk -and $dashOk -and $metroOk) { break }
    Start-Sleep -Seconds 1
}

Write-Host ""
Write-Host "--- Service Status ---" -ForegroundColor White
Write-Host ("Backend API      (http://localhost:4000/api/v1/health): " + ($(if ($apiOk) { "RUNNING" } else { "NOT READY" })))
Write-Host ("Swagger API Docs (http://localhost:4000/api/docs)     : " + ($(if ($apiOk) { "READY" } else { "NOT READY" })))
Write-Host ("Admin Dashboard  (http://localhost:5173)              : " + ($(if ($dashOk) { "RUNNING" } else { "NOT READY" })))
Write-Host ("Mobile Metro     (http://localhost:8081/status)       : " + ($(if ($metroOk) { "RUNNING" } else { "NOT READY" })))

# 5. Optional Android APK install/launch if device is attached
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
if (Test-Path $adb) {
    $devOut = (& $adb devices | Select-String "\bdevice$").Line
    if ($devOut) {
        Write-Host "Android USB device detected." -ForegroundColor Green
        if ($InstallApk) {
            $apkPath = "$Root\mobile-app\android\app\build\outputs\apk\release\app-release.apk"
            if (Test-Path $apkPath) {
                Write-Host "Installing Release APK on device..."
                & $adb install -r $apkPath
                & $adb shell monkey -p com.teamhelios.medirecall 1 | Out-Null
            }
        }
    } else {
        Write-Host "Android Device: None attached via ADB (connect phone with USB debugging to install APK)." -ForegroundColor Yellow
    }
}
