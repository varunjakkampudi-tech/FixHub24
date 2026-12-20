<#
.SYNOPSIS
  FixHub24 Windows one-click local test starter.

.DESCRIPTION
  Checks Git / Node >= 22.12 / Docker, clones or fast-forward pulls the
  develop branch, installs dependencies when needed, creates a local-only
  .env (never overwrites an existing one), starts PostgreSQL in Docker,
  runs migrations, starts API (4000) + web (5173) in their own windows,
  waits for health checks, then opens the browser.

  Sign-in reality: there is no development OTP fallback. Full mode needs
  a Resend API key (prompted once, stored only in the local .env).
  Use -Demo for the demo UI with no database and no key.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\windows\start-fixhub24.ps1
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\windows\start-fixhub24.ps1 -Demo
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\windows\start-fixhub24.ps1 -SkipPull
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\windows\start-fixhub24.ps1 -CleanInstall
  # Deletes node_modules only (never .env or the database), then reinstalls.
#>
[CmdletBinding()]
param(
    [switch]$Demo,
    [switch]$SkipPull,
    [switch]$CleanInstall,
    [int]$InstallTimeoutMinutes = 15,
    [string]$RepoDir = "",
    [string]$RepoUrl = "https://github.com/varunjakkampudi-tech/FixHub24.git"
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

function Write-Step([string]$Message) { Write-Host "`n==> $Message" -ForegroundColor Cyan }
function Fail([string]$Message) { Write-Host "ERROR: $Message" -ForegroundColor Red; exit 1 }
function Test-Command([string]$Name) { return $null -ne (Get-Command $Name -ErrorAction SilentlyContinue) }

# --- Locate or clone the repo -------------------------------------------------
# When run from inside a checkout (scripts\windows), the repo root is two
# levels up. When run standalone, clone into %USERPROFILE%\FixHub24.
if (-not $RepoDir) {
    $candidate = Resolve-Path (Join-Path $PSScriptRoot "..\..") -ErrorAction SilentlyContinue
    if ($candidate -and (Test-Path (Join-Path $candidate "package.json"))) {
        $RepoDir = $candidate.Path
    } else {
        $RepoDir = Join-Path $env:USERPROFILE "FixHub24"
    }
}

Write-Step "Checking tools (Git, Node >= 22.12$(if (-not $Demo) { ', Docker' }))"
if (-not (Test-Command "git")) { Fail "Git not found. Install Git for Windows, then re-run." }
if (-not (Test-Command "node")) { Fail "Node.js not found. Install Node 22 LTS from nodejs.org, then re-run." }
if (-not (Test-Command "npm")) { Fail "npm not found. Reinstall Node 22 LTS (npm is bundled), then re-run." }
$nodeVersionText = (& node --version).Trim().TrimStart("v")
$nodeVersion = [version]$nodeVersionText
if ($nodeVersion -lt [version]"22.12.0") {
    Fail "Node $nodeVersionText is too old; FixHub24 needs >= 22.12.0. Install Node 22 LTS, then re-run."
}
Write-Host "Node $nodeVersionText OK"
$npmVersionText = (& npm --version).Trim()
try { $npmVersion = [version]$npmVersionText } catch { Fail "Could not parse npm version '$npmVersionText'. Reinstall Node 22 LTS (npm is bundled), then re-run." }
if ($npmVersion -lt [version]"10.0.0") {
    Fail "npm $npmVersionText is too old; FixHub24 needs npm >= 10 (bundled with Node 22 LTS). Reinstall Node 22 LTS, then re-run."
}
Write-Host "npm $npmVersionText OK"
$registry = (& npm config get registry).Trim()
Write-Host "npm registry: $registry"
foreach ($proxyKey in @("proxy", "https-proxy")) {
    $proxyValue = (& npm config get $proxyKey).Trim()
    if ($proxyValue -and $proxyValue -ne "null" -and $proxyValue -ne "undefined") {
        # Never print the value: proxy URLs can embed credentials.
        Write-Host "npm $proxyKey is set (value hidden). If installs stall, check that proxy/VPN first." -ForegroundColor Yellow
    }
}
if ([Environment]::GetEnvironmentVariable("NODE_ENV") -eq "production") {
    Write-Host "NOTE: NODE_ENV=production in this shell would normally skip devDependencies (tsc, concurrently). Installs below force --include=dev." -ForegroundColor Yellow
}
if (-not $Demo) {
    if (-not (Test-Command "docker")) {
        Fail "Docker not found. Install/start Docker Desktop, or re-run with -Demo for the demo UI only."
    }
    & docker info *> $null
    if ($LASTEXITCODE -ne 0) { Fail "Docker is installed but not running. Start Docker Desktop, wait for it to be ready, then re-run." }
    Write-Host "Docker OK"
}

if (-not (Test-Path (Join-Path $RepoDir "package.json"))) {
    Write-Step "Cloning FixHub24 (develop) into $RepoDir"
    & git clone --branch develop $RepoUrl $RepoDir
    if ($LASTEXITCODE -ne 0) { Fail "git clone failed." }
}
Set-Location $RepoDir

# --- Sync develop (fast-forward only; never touch local changes) --------------
if (-not $SkipPull) {
    Write-Step "Syncing develop (fast-forward only)"
    $dirty = & git status --porcelain
    if ($dirty) {
        Write-Host "Local changes present - skipping pull so nothing is overwritten." -ForegroundColor Yellow
        Write-Host "Commit/stash them, or re-run with -SkipPull to silence this."
    } else {
        & git fetch origin develop main
        if ($LASTEXITCODE -ne 0) { Fail "git fetch failed (network?). Re-run with -SkipPull to use the local copy." }
        & git checkout develop
        if ($LASTEXITCODE -ne 0) { Fail "git checkout develop failed." }
        & git pull --ff-only origin develop
        if ($LASTEXITCODE -ne 0) { Fail "develop cannot fast-forward (diverged). Resolve manually; this script never force-resets." }
    }
}

# --- Install dependencies ------------------------------------------------------
# Required dev binaries: tsc builds the API, concurrently runs `npm run dev`.
# A stalled/interrupted install can leave node_modules present but incomplete,
# so existence of the folder alone never counts as "installed".
$script:RequiredBins = @("tsc", "concurrently", "vite", "tsx")
function Get-MissingBins {
    $missing = @()
    foreach ($bin in $script:RequiredBins) {
        $cmd = Join-Path $RepoDir "node_modules\.bin\$bin.cmd"
        $plain = Join-Path $RepoDir "node_modules\.bin\$bin"
        if (-not ((Test-Path $cmd) -or (Test-Path $plain))) { $missing += $bin }
    }
    return $missing
}
function Assert-Binaries([string]$When) {
    $missing = @(Get-MissingBins)
    if ($missing.Count -gt 0) {
        Fail @"
Dependencies are incomplete $When - missing node_modules\.bin: $($missing -join ', ').
Fix steps, in order:
  1. Re-run with a clean reinstall (deletes node_modules only, keeps .env/database):
       powershell -ExecutionPolicy Bypass -File scripts\windows\start-fixhub24.ps1 -CleanInstall
  2. Check the registry is reachable:  npm ping
  3. Verify/clear a corrupt cache:     npm cache verify   (then: npm cache clean --force)
  4. Pause antivirus scanning of this folder, disconnect VPN/proxy, and move
     the checkout out of OneDrive-synced folders, then retry step 1.
  5. See docs\launch\local-test-pack-windows.md section 9 (npm stall).
"@
    }
    Write-Host "Required binaries present: $($script:RequiredBins -join ', ')"
}

# Run npm with a heartbeat + hard timeout so a stall is visible and bounded
# instead of hanging forever with no output. Returns the exit code
# (124 on timeout, after killing the whole process tree).
function Invoke-NpmInstall([string[]]$NpmArgs, [string]$Label) {
    $npmExe = (Get-Command npm).Source
    $outLog = Join-Path $env:TEMP "fixhub24-npm-out.log"
    $errLog = Join-Path $env:TEMP "fixhub24-npm-err.log"
    Write-Host "Running: npm $($NpmArgs -join ' ')"
    Write-Host "First install downloads several hundred MB; progress lines follow. Timeout: $InstallTimeoutMinutes min."
    $proc = Start-Process -FilePath $npmExe -ArgumentList $NpmArgs -WorkingDirectory $RepoDir `
        -NoNewWindow -PassThru -RedirectStandardOutput $outLog -RedirectStandardError $errLog
    $deadline = (Get-Date).AddMinutes($InstallTimeoutMinutes)
    $lastReport = Get-Date
    while (-not $proc.HasExited) {
        Start-Sleep -Seconds 5
        if ((Get-Date) -gt $deadline) {
            Write-Host "$Label exceeded $InstallTimeoutMinutes min with no completion - treating as stalled, stopping it." -ForegroundColor Yellow
            & taskkill /PID $proc.Id /T /F *> $null
            $proc.WaitForExit()
            if (Test-Path $errLog) { Get-Content $errLog -Tail 20 | ForEach-Object { Write-Host "  $_" } }
            return 124
        }
        if (((Get-Date) - $lastReport).TotalSeconds -ge 30) {
            $lastReport = Get-Date
            $elapsed = [int]($InstallTimeoutMinutes * 60 - ($deadline - (Get-Date)).TotalSeconds)
            $tail = ""
            if (Test-Path $outLog) {
                $last = Get-Content $outLog -Tail 1 -ErrorAction SilentlyContinue
                if ($last) { $tail = " | $last" }
            }
            Write-Host "  ... $Label still running (${elapsed}s elapsed)$tail"
        }
    }
    if (Test-Path $outLog) { Get-Content $outLog -Tail 5 | ForEach-Object { Write-Host "  $_" } }
    if ($proc.ExitCode -ne 0 -and (Test-Path $errLog)) {
        Get-Content $errLog -Tail 30 | ForEach-Object { Write-Host "  $_" -ForegroundColor Yellow }
    }
    return $proc.ExitCode
}

if ($CleanInstall) {
    $nodeModules = Join-Path $RepoDir "node_modules"
    # Safety: only ever delete <repo>\node_modules, nothing else.
    if ((Split-Path $nodeModules -Parent) -ne $RepoDir) { Fail "Refusing -CleanInstall: unexpected node_modules path $nodeModules" }
    if (Test-Path $nodeModules) {
        Write-Step "Clean install: deleting node_modules only (.env and database untouched)"
        Remove-Item -LiteralPath $nodeModules -Recurse -Force
    }
}

$needInstall = $CleanInstall -or -not (Test-Path (Join-Path $RepoDir "node_modules"))
if (-not $needInstall -and @(Get-MissingBins).Count -gt 0) {
    Write-Host "node_modules exists but is incomplete (missing: $(@(Get-MissingBins) -join ', ')) - reinstalling." -ForegroundColor Yellow
    $needInstall = $true
}
if (-not $needInstall) {
    $lock = Get-Item (Join-Path $RepoDir "package-lock.json")
    $installed = Get-Item (Join-Path $RepoDir "node_modules")
    if ($lock.LastWriteTime -gt $installed.LastWriteTime) { $needInstall = $true }
}
if ($needInstall) {
    Write-Step "Verifying npm cache"
    & npm cache verify
    if ($LASTEXITCODE -ne 0) {
        Write-Host "npm cache verify reported problems (continuing; if install fails, run: npm cache clean --force)" -ForegroundColor Yellow
    }
    # --include=dev: tsc/concurrently/vite/tsx are devDependencies; without it
    # NODE_ENV=production or an omit=dev config silently skips them.
    # --no-audit/--no-fund: skip the extra registry round-trips that stall
    # on slow/filtered networks. --progress: visible download progress.
    $installArgs = @("--no-audit", "--no-fund", "--include=dev", "--progress=true")
    $installedOk = $false
    if (Test-Path (Join-Path $RepoDir "package-lock.json")) {
        Write-Step "Installing dependencies (npm ci)"
        $code = Invoke-NpmInstall (@("ci") + $installArgs) "npm ci"
        if ($code -eq 0 -and @(Get-MissingBins).Count -eq 0) { $installedOk = $true }
        elseif ($code -eq 0) { Write-Host "npm ci finished but binaries are still missing - falling back to npm install." -ForegroundColor Yellow }
        else { Write-Host "npm ci failed or stalled (exit $code) - falling back to npm install." -ForegroundColor Yellow }
    } else {
        Write-Host "package-lock.json missing - skipping npm ci, using npm install." -ForegroundColor Yellow
    }
    if (-not $installedOk) {
        Write-Step "Installing dependencies (npm install fallback)"
        $code = Invoke-NpmInstall (@("install") + $installArgs) "npm install"
        if ($code -ne 0) {
            Fail @"
Both npm ci and npm install failed/stalled (last exit $code).
Fix steps, in order:
  1. npm ping                      (registry reachable? check network/VPN/proxy)
  2. npm cache clean --force       (clear a corrupt cache)
  3. Pause antivirus for this folder; move checkout out of OneDrive folders.
  4. Re-run: powershell -ExecutionPolicy Bypass -File scripts\windows\start-fixhub24.ps1 -CleanInstall
  5. Still stuck: docs\launch\local-test-pack-windows.md section 9 (npm stall).
"@
        }
        Write-Host "NOTE: npm install may have updated package-lock.json - check 'git status' and restore it if changed: git checkout -- package-lock.json" -ForegroundColor Yellow
    }
} else {
    Write-Host "Dependencies already installed (re-run with -CleanInstall to force a clean reinstall)."
}
Assert-Binaries "after install"

# --- Local .env (created once, never overwritten) ------------------------------
$envPath = Join-Path $RepoDir ".env"
if (-not (Test-Path $envPath)) {
    Write-Step "Creating local .env (local-only values; .env is git-ignored)"
    $bytes = New-Object byte[] 48
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $secret = [Convert]::ToBase64String($bytes)
    $resendKey = ""
    if (-not $Demo) {
        Write-Host "Full mode sign-in sends a real email code via Resend (no dev fallback)."
        $secure = Read-Host "Paste your Resend API key (Enter to skip - sign-in will not work)" -AsSecureString
        $resendKey = [System.Net.NetworkCredential]::new("", $secure).Password
    }
    $demoFlag = if ($Demo) { "true" } else { "false" }
    $lines = @(
        "NODE_ENV=development"
        "API_HOST=127.0.0.1"
        "API_PORT=4000"
        "LOG_LEVEL=info"
        "FIXHUB24_WEB_ORIGINS=http://localhost:5173,http://127.0.0.1:5173"
        "FIXHUB24_TRUST_PROXY=false"
        "FIXHUB24_OFFER_TTL_MINUTES=15"
        "FIXHUB24_DISPATCH_INTERVAL_MS=60000"
        "FIXHUB24_RUN_MIGRATIONS_ON_BOOT=true"
        "DATABASE_URL=postgres://fixhub24:fixhub24-local-only@localhost:5432/fixhub24"
        "DATABASE_POOL_MAX=10"
        "AUTH_HMAC_SECRET=$secret"
        "RESEND_API_KEY=$resendKey"
        "RESEND_FROM_EMAIL=FixHub24 <onboarding@resend.dev>"
        "FIXHUB24_WHATSAPP_VERIFICATION_ENABLED=false"
        "FIXHUB24_WHATSAPP_NOTIFICATIONS_ENABLED=false"
        "VITE_FIXHUB24_DEMO_MODE=$demoFlag"
        "VITE_FIXHUB24_SITE_URL="
    )
    Set-Content -Path $envPath -Value $lines -Encoding ASCII
    Write-Host ".env created. Edit it any time with: notepad .env"
} else {
    Write-Host "Existing .env kept (not overwritten)."
    if ($Demo) {
        Write-Host "NOTE: -Demo sets VITE_FIXHUB24_DEMO_MODE=true for this run only; .env is unchanged." -ForegroundColor Yellow
    }
}

# Load .env into this session so migrate/API child processes inherit it.
foreach ($line in Get-Content $envPath) {
    if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$') {
        [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2].Trim(), "Process")
    }
}
# The -Demo switch wins over whatever .env says, for this run only.
[Environment]::SetEnvironmentVariable("VITE_FIXHUB24_DEMO_MODE", $(if ($Demo) { "true" } else { "false" }), "Process")

function Test-PortFree([int]$Port) {
    $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    return $null -eq $conn
}
foreach ($port in @(5173, 4000)) {
    if ($Demo -and $port -eq 4000) { continue }
    if (-not (Test-PortFree $port)) {
        Fail "Port $port is already in use (another dev server?). Stop it first: Get-NetTCPConnection -LocalPort $port"
    }
}

if (-not $Demo) {
    # --- PostgreSQL container ---------------------------------------------------
    Write-Step "Starting PostgreSQL (Docker container fixhub24-postgres)"
    $exists = & docker ps -a --filter "name=^fixhub24-postgres$" --format "{{.Names}}"
    if (-not $exists) {
        & docker run -d --name fixhub24-postgres `
            -e POSTGRES_USER=fixhub24 `
            -e POSTGRES_PASSWORD=fixhub24-local-only `
            -e POSTGRES_DB=fixhub24 `
            -p 5432:5432 `
            -v fixhub24-local-data:/var/lib/postgresql/data `
            postgres:16-alpine
        if ($LASTEXITCODE -ne 0) { Fail "docker run postgres failed (is port 5432 free?)." }
    } else {
        & docker start fixhub24-postgres | Out-Null
        if ($LASTEXITCODE -ne 0) { Fail "docker start fixhub24-postgres failed." }
    }
    Write-Host "Waiting for PostgreSQL to accept connections..."
    $ready = $false
    foreach ($i in 1..60) {
        & docker exec fixhub24-postgres pg_isready -U fixhub24 -d fixhub24 *> $null
        if ($LASTEXITCODE -eq 0) { $ready = $true; break }
        Start-Sleep -Seconds 1
    }
    if (-not $ready) { Fail "PostgreSQL did not become ready in 60s. Check: docker logs fixhub24-postgres" }
    Write-Host "PostgreSQL ready"

    # --- Migrations (explicit, before API start) --------------------------------
    Write-Step "Building API and applying migrations"
    Assert-Binaries "before build:api"
    & npm run build:api
    if ($LASTEXITCODE -ne 0) { Fail "npm run build:api failed." }
    & npm run migrate:api
    if ($LASTEXITCODE -ne 0) { Fail "Migrations failed. If the local DB is from an older run, reset it (see docs/launch/local-test-pack-windows.md section 10)." }
    Write-Host "Migrations applied (catalog seeded; no test accounts exist)"
}

# --- Start servers in their own windows -----------------------------------------
Write-Step "Starting $(if ($Demo) { 'web (demo mode)' } else { 'API + web' })"
if (-not $Demo) {
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$RepoDir'; npm run dev:api" | Out-Null
}
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$RepoDir'; `$env:VITE_FIXHUB24_DEMO_MODE='$($env:VITE_FIXHUB24_DEMO_MODE)'; npm run dev:web" | Out-Null

function Wait-Url([string]$Url, [string]$Name, [int]$Seconds = 90) {
    foreach ($i in 1..$Seconds) {
        try {
            $res = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3
            if ($res.StatusCode -ge 200 -and $res.StatusCode -lt 500) { return $true }
        } catch { Start-Sleep -Seconds 1 }
    }
    Write-Host "WARNING: $Name did not respond at $Url within ${Seconds}s - check its window for errors." -ForegroundColor Yellow
    return $false
}

if (-not $Demo) { Wait-Url "http://127.0.0.1:4000/health/live" "API" | Out-Null }
$webUp = Wait-Url "http://localhost:5173" "Web"

Write-Step "Opening browser"
Start-Process "http://localhost:5173"

Write-Host ""
Write-Host "FixHub24 local test stack" -ForegroundColor Green
Write-Host "  Web:    http://localhost:5173"
if (-not $Demo) {
    Write-Host "  API:    http://127.0.0.1:4000/health/ready"
    Write-Host "  Docs:   http://localhost:5173/docs"
    Write-Host "  Sign in with the Gmail that owns the Resend account (test sender limit)."
} else {
    Write-Host "  Demo mode: role screens with demo data, no database, no real bookings."
}
Write-Host "  Stop:   close the API/web windows (Ctrl+C in each). Database keeps running:"
Write-Host "          docker stop fixhub24-postgres"
Write-Host "  Guide:  docs\launch\local-test-pack-windows.md (checklist + troubleshooting)"
if (-not $webUp) { exit 1 }
