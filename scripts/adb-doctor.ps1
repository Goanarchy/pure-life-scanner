# Pure Life Scanner - diagnostics for the Android wireless dev loop.
#
# Usage:  npm run adb:doctor
#
# Read-only: never installs anything, starts servers or edits files.
# Checks: Node/npm, node_modules, build cache, .env.local keys (presence only),
# adb device state, adb reverse tunnel, port 3000 and GET /api/health.
# Exit code: 0 when there are no failures, 1 otherwise.
#
# ASCII only on purpose: Windows PowerShell 5.1 reads BOM-less scripts as ANSI.

$ErrorActionPreference = "Continue"

$Port = 3000
$Root = Split-Path -Parent $PSScriptRoot
$AppUrl = "http://localhost:$Port"
$HealthUrl = "$AppUrl/api/health"
$script:failures = 0
$script:warnings = 0

function Ok([string]$m) { Write-Host ("[ OK ] " + $m) -ForegroundColor Green }
function Warn([string]$m) { $script:warnings++; Write-Host ("[WARN] " + $m) -ForegroundColor Yellow }
function Bad([string]$m) { $script:failures++; Write-Host ("[FAIL] " + $m) -ForegroundColor Red }
function Info([string]$m) { Write-Host ("       " + $m) -ForegroundColor DarkGray }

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

Write-Host "Pure Life Scanner - ADB / dev environment doctor" -ForegroundColor Cyan
Write-Host "Project: $Root"
Write-Host ""

# --- 1. Node toolchain -------------------------------------------------------
Write-Host "Node toolchain"
$node = Get-Command node -ErrorAction SilentlyContinue
if ($node) {
  $nodeVersion = (& node --version 2>$null)
  Ok ("node " + $nodeVersion + " (need 20.9 or newer)")
} else {
  Bad "node not found in PATH."
}
$npm = Get-Command npm -ErrorAction SilentlyContinue
if ($npm) {
  $npmVersion = (& npm --version 2>$null)
  Ok ("npm " + $npmVersion)
} else {
  Bad "npm not found in PATH."
}
Write-Host ""

# --- 2. Project state --------------------------------------------------------
Write-Host "Project state"
if (Test-Path (Join-Path $Root "node_modules")) { Ok "node_modules present" } else { Warn "node_modules missing: run 'npm install'." }
if (Test-Path (Join-Path $Root ".next")) { Ok ".next directory present" } else { Warn "No .next directory yet: run 'npm run dev' or 'npm run build'." }

$envLocal = Join-Path $Root ".env.local"
if (Test-Path $envLocal) {
  $raw = Get-Content -Path $envLocal -Raw -ErrorAction SilentlyContinue
  if ($null -eq $raw) { $raw = "" }
  $hasOpenAi = $raw -match "(?m)^\s*OPENAI_API_KEY\s*=\s*\S+"
  $hasGemini = $raw -match "(?m)^\s*GEMINI_API_KEY\s*=\s*\S+"
  $forceDemo = $raw -match "(?m)^\s*FORCE_DEMO\s*=\s*1\s*$"
  if ($forceDemo) { Warn "FORCE_DEMO=1 in .env.local: live AI is disabled, only demo mode runs." }
  if ($hasOpenAi -or $hasGemini) {
    Ok "AI key present in .env.local (values not printed). Live mode requires a vision-capable model; see README."
  } else {
    Warn "No OPENAI_API_KEY / GEMINI_API_KEY in .env.local: app runs in DEMO mode (no live camera auto-open)."
  }
} else {
  Warn ".env.local not found: app runs in DEMO mode. Copy .env.example to .env.local to enable live analysis."
}
Write-Host ""

# --- 3. adb + device ---------------------------------------------------------
Write-Host "Android / adb"
$adb = Find-Adb
if (-not $adb) {
  Bad "adb not found. Install Android platform-tools and add it to PATH (or set ANDROID_HOME)."
  Info "Wireless pairing: adb pair <IP>:<PAIR_PORT> <CODE>  then  adb connect <IP>:<PORT>"
} else {
  Ok ("adb: " + $adb)
  $ver = (& $adb version 2>$null | Select-Object -First 1)
  if ($ver) { Info $ver }

  $devicesRaw = @(& $adb devices 2>$null)
  $states = @($devicesRaw | Where-Object { $_ -match "^\S+\s+(device|offline|unauthorized)$" })
  $ready = @($states | Where-Object { $_ -match "\sdevice$" })

  if ($ready.Count -eq 0) {
    if ($states.Count -gt 0) {
      foreach ($s in $states) { Bad ("Device not ready: " + $s) }
      Info "Accept the debugging prompt on the phone (unauthorized) or reconnect wireless debugging (offline)."
    } else {
      Bad "No Android device connected over ADB."
    }
    Info "Wireless pairing: adb pair <IP>:<PAIR_PORT> <CODE>  then  adb connect <IP>:<PORT>"
  } else {
    $serials = @($ready | ForEach-Object { ($_ -split "\s+")[0] })
    Ok ("Connected device(s): " + ($serials -join ", "))
    if ($ready.Count -gt 1) { Warn "More than one device: scripts/adb-dev.ps1 uses the first one." }

    $first = $serials[0]
    $android = @(& $adb -s $first shell getprop ro.build.version.release 2>$null)
    if ($android -and $android[0]) {
      $sdk = @(& $adb -s $first shell getprop ro.build.version.sdk 2>$null)
      Info ("Android " + $android[0] + " (API " + $sdk[0] + ") on " + $first)
    }

    $reverse = @(& $adb reverse --list 2>$null)
    $hasReverse = $false
    foreach ($r in $reverse) {
      if ($r -match "tcp:$Port\s+tcp:$Port") { $hasReverse = $true }
    }
    if ($hasReverse) {
      Ok "adb reverse tcp:$Port tcp:$Port active"
    } else {
      Warn "adb reverse not set: run 'npm run adb:dev' (or 'adb reverse tcp:$Port tcp:$Port')."
    }
  }
}
Write-Host ""

# --- 4. Local server + health ------------------------------------------------
Write-Host "Local server"
$listening = $false
try {
  $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop | Select-Object -First 1
  if ($conn) { $listening = $true }
} catch {
  try {
    $ns = netstat -ano | Select-String -Pattern (":$Port\s+.*LISTENING")
    if ($ns) { $listening = $true }
  } catch { }
}
if ($listening) { Ok "Port $Port is listening" } else { Warn "Nothing is listening on port $Port (run 'npm run dev')." }

try {
  $r = Invoke-WebRequest -Uri $HealthUrl -UseBasicParsing -TimeoutSec 3
  if ($r.StatusCode -eq 200) {
    $h = $r.Content | ConvertFrom-Json
    Ok ("GET $HealthUrl -> 200")
    Info ("aiConfigured=" + $h.aiConfigured + "  provider=" + $h.provider + "  forceDemo=" + $h.forceDemo + "  demoAvailable=" + $h.demoAvailable)
    Info ("visionModel=" + $h.visionModel + "  radarModel=" + $h.radarModel + "  radarWebConfigured=" + $h.radarWebConfigured)
    Info ("lexicon=" + $h.lexiconVersion + "  rules=" + $h.rulesVersion)
    if ($h.aiConfigured -eq $false) {
      Info "aiConfigured=false: expected without API keys. Demo scans are available; the UI does not auto-open the camera."
    }
  } else {
    Bad ("GET $HealthUrl -> HTTP " + $r.StatusCode)
  }
} catch {
  Bad ("GET $HealthUrl failed: " + $_.Exception.Message)
  Info "Start the server first: 'npm run dev'  (or 'npm run build' then 'npm run start')."
}
Write-Host ""

if ($script:failures -eq 0) {
  Write-Host ("Doctor finished: " + $script:warnings + " warning(s), no failures.") -ForegroundColor Green
  exit 0
} else {
  Write-Host ("Doctor finished: " + $script:failures + " failure(s), " + $script:warnings + " warning(s).") -ForegroundColor Red
  exit 1
}
