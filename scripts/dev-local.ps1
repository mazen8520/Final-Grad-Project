#!/usr/bin/env pwsh
# Windows equivalent of dev-local.sh — starts backend + frontend for local development.
# Run: .\scripts\dev-local.ps1   (or: npm run dev:local:win)

$ErrorActionPreference = "Stop"

$ROOT_DIR    = Split-Path -Parent $PSScriptRoot
$BACKEND_DIR = Join-Path $ROOT_DIR "backend"
$ENV_FILE    = Join-Path $ROOT_DIR ".env"
$BACKEND_PORT = 8000
$FRONTEND_PORT = 8080

$backendProc  = $null
$frontendProc = $null

function Stop-Children {
    if ($backendProc -and -not $backendProc.HasExited)  { $backendProc.Kill($true)  }
    if ($frontendProc -and -not $frontendProc.HasExited) { $frontendProc.Kill($true) }
}

# Graceful Ctrl+C handler
[Console]::TreatControlCAsInput = $false
$null = Register-EngineEvent -SourceIdentifier PowerShell.Exiting -Action { Stop-Children }

try {
    # ── Pre-flight checks ──────────────────────────────────────────────────────

    if (-not (Test-Path $ENV_FILE)) {
        Write-Error "Missing $ENV_FILE. Copy .env.example and fill in the values."
    }

    $uvicorn = Join-Path $BACKEND_DIR ".venv\Scripts\uvicorn.exe"
    if (-not (Test-Path $uvicorn)) {
        Write-Error "Backend virtualenv not found at $uvicorn.`nCreate it with:`n  cd backend`n  python -m venv .venv`n  .venv\Scripts\pip install -r requirements.txt"
    }

    function Assert-PortFree([int]$port, [string]$label) {
        $busy = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
        if ($busy) { Write-Error "$label port $port is already in use. Stop that process and retry." }
    }
    Assert-PortFree $BACKEND_PORT  "Backend"
    Assert-PortFree $FRONTEND_PORT "Frontend"

    # ── Load .env into a hashtable ──────────────────────────────────────────────
    $envVars = @{}
    Get-Content $ENV_FILE | ForEach-Object {
        $line = $_.Trim()
        if ($line -and -not $line.StartsWith('#') -and $line -match '^([^=]+)=(.*)$') {
            $envVars[$Matches[1].Trim()] = $Matches[2].Trim().Trim('"')
        }
    }

    # ── Start backend ──────────────────────────────────────────────────────────
    Write-Host "Starting backend on http://localhost:$BACKEND_PORT"

    $backendEnv = [System.Collections.Generic.Dictionary[string,string]]::new()
    foreach ($kv in $envVars.GetEnumerator()) { $backendEnv[$kv.Key] = $kv.Value }

    $backendInfo = New-Object System.Diagnostics.ProcessStartInfo
    $backendInfo.FileName  = $uvicorn
    $backendInfo.Arguments = "app.main:app --host 0.0.0.0 --port $BACKEND_PORT"
    $backendInfo.WorkingDirectory = $BACKEND_DIR
    $backendInfo.UseShellExecute  = $false
    foreach ($kv in $backendEnv.GetEnumerator()) {
        $backendInfo.EnvironmentVariables[$kv.Key] = $kv.Value
    }

    $backendProc = [System.Diagnostics.Process]::Start($backendInfo)

    # ── Wait for backend /health ───────────────────────────────────────────────
    Write-Host "Waiting for backend to be ready..."
    $ready = $false
    for ($i = 0; $i -lt 60; $i++) {
        if ($backendProc.HasExited) { Write-Error "Backend exited before becoming ready." }
        try {
            $null = Invoke-WebRequest -Uri "http://localhost:$BACKEND_PORT/health" `
                        -UseBasicParsing -TimeoutSec 1 -ErrorAction Stop
            $ready = $true; break
        } catch { Start-Sleep -Seconds 1 }
    }
    if (-not $ready) { Write-Error "Timed out waiting for backend at http://localhost:$BACKEND_PORT/health" }
    Write-Host "Backend ready."

    # ── Start frontend ─────────────────────────────────────────────────────────
    Write-Host "Starting frontend on http://localhost:$FRONTEND_PORT"

    $npmExe = (Get-Command npm.cmd -ErrorAction SilentlyContinue)?.Source
    if (-not $npmExe) { $npmExe = "npm" }

    $frontendInfo = New-Object System.Diagnostics.ProcessStartInfo
    $frontendInfo.FileName  = $npmExe
    $frontendInfo.Arguments = "run dev -- --host 0.0.0.0 --port $FRONTEND_PORT"
    $frontendInfo.WorkingDirectory = $ROOT_DIR
    $frontendInfo.UseShellExecute  = $false
    $frontendInfo.EnvironmentVariables["VITE_API_URL"] = "http://localhost:$BACKEND_PORT"

    $frontendProc = [System.Diagnostics.Process]::Start($frontendInfo)

    # ── Wait for frontend ──────────────────────────────────────────────────────
    Write-Host "Waiting for frontend to be ready..."
    $ready = $false
    for ($i = 0; $i -lt 60; $i++) {
        if ($frontendProc.HasExited) { Write-Error "Frontend exited before becoming ready." }
        try {
            $null = Invoke-WebRequest -Uri "http://localhost:$FRONTEND_PORT" `
                        -UseBasicParsing -TimeoutSec 1 -ErrorAction Stop
            $ready = $true; break
        } catch { Start-Sleep -Seconds 1 }
    }
    if (-not $ready) { Write-Error "Timed out waiting for frontend at http://localhost:$FRONTEND_PORT" }

    Write-Host ""
    Write-Host "Local app is ready:"
    Write-Host "  Frontend : http://localhost:$FRONTEND_PORT"
    Write-Host "  Backend  : http://localhost:$BACKEND_PORT"
    Write-Host "Press Ctrl+C to stop both processes."

    # ── Keep alive ─────────────────────────────────────────────────────────────
    while ($true) {
        if ($backendProc.HasExited)  { Write-Host "Backend exited.";  break }
        if ($frontendProc.HasExited) { Write-Host "Frontend exited."; break }
        Start-Sleep -Seconds 1
    }

} finally {
    Stop-Children
}
