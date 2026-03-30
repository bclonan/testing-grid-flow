#!/usr/bin/env pwsh
<#
.SYNOPSIS
    Start the full Runtime Grid stack with Docker Compose.
#>

$ErrorActionPreference = "Stop"

function Write-Status {
    param([string]$Message, [string]$Status = "INFO")
    $color = switch ($Status) {
        "ERROR" { "Red" }
        "SUCCESS" { "Green" }
        "WARN" { "Yellow" }
        default { "Cyan" }
    }
    Write-Host "[$Status] $Message" -ForegroundColor $color
}

$ProjectRoot = Split-Path -Parent (Get-Item $PSCommandPath).FullName
$InfraDir = Join-Path $ProjectRoot "infra"

if (-not (Test-Path (Join-Path $ProjectRoot "package.json"))) {
    Write-Status "Run this script from the repository root." "ERROR"
    exit 1
}

Push-Location $InfraDir
try {
    Write-Status "Starting Docker Compose stack..."
    docker compose up -d --build

    Write-Status "Waiting for API health..."
    $healthy = $false
    for ($i = 0; $i -lt 60; $i++) {
        try {
            $response = & curl.exe -s http://localhost:3000/health
            if ($response -match '"ok"\s*:\s*true') {
                $healthy = $true
                break
            }
        } catch {}
        Start-Sleep -Seconds 1
    }

    if (-not $healthy) {
        Write-Status "Stack started, but API did not become healthy in time. Check 'docker compose logs -f'." "WARN"
        exit 1
    }

    Write-Status "Stack is up." "SUCCESS"
    Write-Host ""
    Write-Host "Open these URLs:" -ForegroundColor Cyan
    Write-Host "  API health ............ http://localhost:3000/health" -ForegroundColor Yellow
    Write-Host "  Customer UI ........... http://localhost:3001" -ForegroundColor Yellow
    Write-Host "  Bank Ops UI ........... http://localhost:3002" -ForegroundColor Yellow
    Write-Host "  Docs site ............. http://localhost:3003" -ForegroundColor Yellow
    Write-Host "  AI Task Bot ........... http://localhost:3003/ai-task-bot.html" -ForegroundColor Yellow
    Write-Host "  Workflow Builder ...... http://localhost:3004" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "Useful follow-ups:" -ForegroundColor Cyan
    Write-Host "  docker compose ps" -ForegroundColor Gray
    Write-Host "  docker compose logs -f" -ForegroundColor Gray
    Write-Host "  node scripts/api-smoke-test.js" -ForegroundColor Gray
} finally {
    Pop-Location
}
