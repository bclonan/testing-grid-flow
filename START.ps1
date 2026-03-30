#!/usr/bin/env pwsh
<#
.SYNOPSIS
    Complete startup script for Runtime Grid AI Task Bot
    
.DESCRIPTION
    Starts all services in new PowerShell windows with proper sequencing
    
.EXAMPLE
    .\START.ps1
#>

# Colors for output
$Green = [System.ConsoleColor]::Green
$Yellow = [System.ConsoleColor]::Yellow
$Red = [System.ConsoleColor]::Red
$Cyan = [System.ConsoleColor]::Cyan

function Write-Status {
    param([string]$Message, [string]$Status = "INFO")
    $Color = switch($Status) {
        "ERROR" { $Red }
        "SUCCESS" { $Green }
        "WARN" { $Yellow }
        "INFO" { $Cyan }
        default { $Cyan }
    }
    Write-Host "[$Status] " -ForegroundColor $Color -NoNewline
    Write-Host $Message
}

# Project root
$ProjectRoot = Split-Path -Parent (Get-Item $PSCommandPath).FullName
if (-not (Test-Path "$ProjectRoot\package.json")) {
    Write-Status "❌ Not in project root. Run from repository root." "ERROR"
    exit 1
}

Write-Status "🚀 Starting Runtime Grid Services" "INFO"
Write-Status "Project: $ProjectRoot" "INFO"
Write-Host ""

# Check if already running
Write-Status "Checking for existing services..." "INFO"
$DockerRunning = docker ps -q 2>$null | Measure-Object | Select-Object -ExpandProperty Count
$Ports = @(3000, 8080, 5432, 6379)
$PortsInUse = @()
foreach ($Port in $Ports) {
    if (Get-NetTCPConnection -LocalPort $Port -ErrorAction SilentlyContinue) {
        $PortsInUse += $Port
    }
}

if ($DockerRunning -gt 0 -or $PortsInUse.Count -gt 0) {
    Write-Status "⚠️  Services already running" "WARN"
    Write-Host "   Docker containers: $DockerRunning"
    Write-Host "   Ports in use: $($PortsInUse -join ', ')"
    Write-Host ""
    $Response = Read-Host "Continue? (y/n)"
    if ($Response -ne 'y') { exit 0 }
    Write-Status "Stopping existing services..." "INFO"
    docker compose down --remove-orphans 2>$null | Out-Null
    Start-Sleep -Seconds 2
}

Write-Host ""
Write-Status "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" "INFO"
Write-Status "STEP 1: Database & Infrastructure" "INFO"
Write-Status "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" "INFO"

$DockerCmd = "cd $ProjectRoot\infra && docker compose up --build -d"
Write-Status "Command: $DockerCmd" "INFO"
Invoke-Expression $DockerCmd

# Wait for Docker containers
Write-Status "Waiting for containers..." "INFO"
$maxAttempts = 30
$attempt = 0
$DbReady = $false
while ($attempt -lt $maxAttempts) {
    $Health = docker inspect db-1 --format='{{json .State.Health}}' 2>$null | ConvertFrom-Json
    if ($Health.Status -eq "healthy") {
        $DbReady = $true
        break
    }
    Write-Host -NoNewline "."
    Start-Sleep -Seconds 1
    $attempt++
}
Write-Host ""

if (-not $DbReady) {
    Write-Status "❌ Database failed to start" "ERROR"
    Write-Status "Check: docker compose logs db" "WARN"
    exit 1
}
Write-Status "✅ Database ready (PostgreSQL + Redis)" "SUCCESS"
Write-Host ""

Write-Status "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" "INFO"
Write-Status "STEP 2: API Server (Port 3000)" "INFO"
Write-Status "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" "INFO"

$ApiCmd = "cd $ProjectRoot\apps\api && npm install --silent && npm start"
Write-Status "Window 1/3 - Starting API" "INFO"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd $ProjectRoot\apps\api; Write-Host 'Installing dependencies...'; npm install --silent; npm start"
Start-Sleep -Seconds 3

Write-Host ""
Write-Status "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" "INFO"
Write-Status "STEP 3: Documentation Site (Port 8080)" "INFO"
Write-Status "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" "INFO"

Write-Status "Window 2/3 - Starting Docs Site" "INFO"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd $ProjectRoot\apps\docs-site; Write-Host 'Installing dependencies...'; npm install --silent; npm start"
Start-Sleep -Seconds 3

Write-Host ""
Write-Status "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" "INFO"
Write-Status "STEP 4: Worker (Background Tasks)" "INFO"
Write-Status "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" "INFO"

Write-Status "Window 3/3 - Starting Worker" "INFO"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd $ProjectRoot\apps\worker; Write-Host 'Installing dependencies...'; npm install --silent; npm start"

Write-Host ""
Write-Host "╔════════════════════════════════════════════════════════════════╗" -ForegroundColor $Green
Write-Host "║                                                                ║" -ForegroundColor $Green
Write-Host "║ ✅ ALL SERVICES STARTING                                       ║" -ForegroundColor $Green
Write-Host "║                                                                ║" -ForegroundColor $Green
Write-Host "╚════════════════════════════════════════════════════════════════╝" -ForegroundColor $Green

Write-Host ""
Write-Host "📡 SERVICE ENDPOINTS:" -ForegroundColor $Cyan
Write-Host "   API Server ............ http://localhost:3000/health" -ForegroundColor $Yellow
Write-Host "   Documentation Site ... http://localhost:8080" -ForegroundColor $Yellow
Write-Host "   AI Task Bot UI ....... http://localhost:8080/ai-task-bot.html" -ForegroundColor $Yellow
Write-Host ""

Write-Host "⏱️  STARTUP TIME:" -ForegroundColor $Cyan
Write-Host "   Docker ............... 10-15 seconds" -ForegroundColor $Yellow
Write-Host "   API Server ........... 5-10 seconds" -ForegroundColor $Yellow
Write-Host "   Docs Site ............ 5-10 seconds" -ForegroundColor $Yellow
Write-Host "   Total ................ ~30 seconds" -ForegroundColor $Yellow
Write-Host ""

Write-Host "📋 NEXT STEPS:" -ForegroundColor $Cyan
Write-Host "   1. Wait 30 seconds for services to start" -ForegroundColor $Yellow
Write-Host "   2. Open http://localhost:8080/ai-task-bot.html in browser" -ForegroundColor $Yellow
Write-Host "   3. Click 'Code Analyzer' + 'AI Suggester'" -ForegroundColor $Yellow
Write-Host "   4. Type task description and click 'Launch Task'" -ForegroundColor $Yellow
Write-Host ""

Write-Host "🔍 VERIFY SERVICES:" -ForegroundColor $Cyan
Write-Host "   # Check all running" -ForegroundColor $Gray
Write-Host "   docker compose ps" -ForegroundColor $Gray
Write-Host ""
Write-Host "   # Check API health" -ForegroundColor $Gray
Write-Host "   curl http://localhost:3000/health" -ForegroundColor $Gray
Write-Host ""
Write-Host "📊 VIEW LOGS:" -ForegroundColor $Cyan
Write-Host "   docker compose logs -f db" -ForegroundColor $Gray
Write-Host "   docker compose logs -f" -ForegroundColor $Gray
Write-Host ""

Write-Host "❌ TROUBLESHOOTING:" -ForegroundColor $Cyan
Write-Host "   Port already in use ........... ./STOP.ps1 && .\START.ps1" -ForegroundColor $Yellow
Write-Host "   Docker error .................. Start Docker Desktop first" -ForegroundColor $Yellow
Write-Host "   npm install fails ............ Delete node_modules, retry" -ForegroundColor $Yellow
Write-Host "   Database errors .............. docker compose down -v && restart" -ForegroundColor $Yellow
Write-Host ""

Write-Host "✅ Windows opened:" -ForegroundColor $Green
Write-Host "   [1/3] API Server on port 3000" -ForegroundColor $Green
Write-Host "   [2/3] Docs Site on port 8080" -ForegroundColor $Green
Write-Host "   [3/3] Worker (background tasks)" -ForegroundColor $Green
Write-Host ""

Write-Host "Press Ctrl+C in any window to stop that service" -ForegroundColor $Yellow
