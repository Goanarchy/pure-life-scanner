# Pure Life Scanner - Android wireless dev loop (Windows PowerShell 5.1+)
#
# Usage:  npm run adb:dev
#
# Steps:
#   1. Locate adb (PATH, ANDROID_HOME, ANDROID_SDK_ROOT or %LOCALAPPDATA%\Android\Sdk)
#   2. Verify an authorized device is connected
#   3. Create "adb reverse tcp:3000 tcp:3000" so http://localhost:3000 is a secure
#      context on the phone (camera / getUserMedia / service worker work without TLS)
#   4. Start "npm run dev" in a new terminal window, unless /api/health already answers
#   5. Open http://localhost:3000 in the Android browser once the server is healthy
#
# Before the first run, pair the phone once over Wi-Fi:
#   adb pair <IP>:<PAIR_PORT> <CODE>
#   adb connect <IP>:<PORT>
#   npm run adb:dev
#
# ASCII only on purpose: Windows PowerShell 5.1 reads BOM-less scripts as ANSI.

$ErrorActionPreference = "Stop"

$Port = 3000
$Root = Split-Path -Parent $PSScriptRoot
$AppUrl = "http://localhost:$Port"
$HealthUrl = "$AppUrl/api/health"

function Fail([string]$Message) {
  Write-Host ""
  Write-Host "[ERROR] $Message" -ForegroundColor Red
  exit 1
}

function Find-Adb {
  $cmd = Get-Command adb -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $candidates = @()
  if ($env:ANDROID_HOME) { $candidates += (Join-Path $env:ANDROID_HOME "platform-tools\adb.exe") }
  if ($env:ANDROID_SDK_ROOT) { $candidates += (Join-Path $env:ANDROID_SDK_ROOT "platform-tools\adb.exe") }
  if ($env:LOCALAPPDATA) { $candidates += (Join-Path $env:LOCALAPPDATA "Android\Sdk\platform-tools\adb.exe") }
  foreach ($c in $candidates) {
    if (Test-Path $c) { return $c }
  }
  return $null
}

function Test-Health {
  try {
    $r = Invoke-WebRequest -Uri $HealthUrl -UseBasicParsing -TimeoutSec 2
    return ($r.StatusCode -eq 200)
  } catch {
    return $false
  }
}

Write-Host "Pure Life Scanner - Android dev loop" -ForegroundColor Cyan

# 1. adb
$adb = Find-Adb
if (-not $adb) {
  Fail "adb not found. Install Android platform-tools and add it to PATH (or set ANDROID_HOME). Pair once with: adb pair <IP>:<PAIR_PORT> <CODE>; adb connect <IP>:<PORT>"
}
Write-Host "[1/5] adb: $adb"
& $adb start-server | Out-Null

# 2. device
$deviceLines = @(& $adb devices | Where-Object { $_ -match "^\S+\s+(device|offline|unauthorized)$" })
$ready = @($deviceLines | Where-Object { $_ -match "\sdevice$" })
if ($ready.Count -eq 0) {
  if ($deviceLines.Count -gt 0) {
    Write-Host "Devices found but not ready:" -ForegroundColor Yellow
    $deviceLines | ForEach-Object { Write-Host "  $_" }
    Fail "Accept the USB/wireless debugging prompt on the phone, or re-pair: adb pair <IP>:<PAIR_PORT> <CODE>; adb connect <IP>:<PORT>"
  }
  Fail "No Android device detected. Enable Wireless debugging and run: adb pair <IP>:<PAIR_PORT> <CODE>; adb connect <IP>:<PORT>"
}
if ($ready.Count -gt 1) {
  Write-Host "[WARN] Multiple devices detected; using the first one." -ForegroundColor Yellow
}
$serial = ($ready[0] -split "\s+")[0]
Write-Host "[2/5] Device ready: $serial"

# 3. reverse tunnel (port 3000 on the phone -> port 3000 on this PC)
& $adb -s $serial reverse "tcp:$Port" "tcp:$Port" | Out-Null
if ($LASTEXITCODE -ne 0) {
  Fail "adb reverse failed. Reconnect the device (adb connect <IP>:<PORT>) and try again."
}
Write-Host "[3/5] adb reverse tcp:$Port tcp:$Port OK"

# 4. dev server
if (Test-Health) {
  Write-Host "[4/5] Server already healthy at $HealthUrl"
} else {
  $workDir = $Root
  if (-not (Test-Path (Join-Path $workDir "package.json"))) { $workDir = (Get-Location).Path }
  Write-Host "[4/5] Starting 'npm run dev' in a new window from $workDir ..."
  Start-Process -FilePath "cmd.exe" -ArgumentList @("/k", "npm run dev") -WorkingDirectory $workDir | Out-Null

  $deadline = (Get-Date).AddSeconds(90)
  $serverUp = $false
  while (-not $serverUp -and (Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 700
    $serverUp = Test-Health
  }
  if (-not $serverUp) {
    Fail "The server did not answer at $HealthUrl within 90 s. Read the new terminal window (port 3000 busy? npm install pending?)."
  }
  Write-Host "      Server healthy: $HealthUrl"
}

# 5. open the app on the phone
& $adb -s $serial shell am start -a android.intent.action.VIEW -d $AppUrl | Out-Null
Write-Host "[5/5] Opened $AppUrl on $serial"
Write-Host ""
Write-Host "While you test:"
Write-Host "  npm run adb:doctor"
Write-Host "  adb -s $serial logcat chromium:V *:S"
Write-Host "  chrome://inspect/#devices  (on this PC, to debug the phone tab)"
Write-Host ""
Write-Host "Notes:"
Write-Host "  - Keep Wireless debugging enabled; 'adb reverse' is lost if the phone disconnects."
Write-Host "  - Without API keys the app opens in DEMO mode (no camera auto-open); add keys to .env.local for live scans."
Write-Host "  - Production check: npm run build; npm run adb:dev is dev-only (use 'npm run start' plus the same adb reverse for prod)."
