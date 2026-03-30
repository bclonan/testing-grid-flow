#!/usr/bin/env pwsh
<#
.SYNOPSIS
    Stop all Runtime Grid services cleanly
#>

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

Write-Host ""
Write-Status "🛑 Stopping Runtime Grid Services" "INFO"

# Kill Node processes
Write-Status "Stopping Node services..." "INFO"
Get-Process node -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 1

# Stop Docker containers
Write-Status "Stopping Docker containers..." "INFO"
$ProjectRoot = Split-Path -Parent (Get-Item $PSCommandPath).FullName
Push-Location "$ProjectRoot\infra"
docker compose down --remove-orphans 2>$null | Out-Null
Pop-Location
Start-Sleep -Seconds 2

# Verify shutdown
Write-Status "Verifying shutdown..." "INFO"
$ProcessCount = (Get-Process node -ErrorAction SilentlyContinue | Measure-Object).Count
$ContainerCount = (docker ps -q 2>$null | Measure-Object).Count

if ($ProcessCount -eq 0 -and $ContainerCount -eq 0) {
    Write-Status "✅ All services stopped cleanly" "SUCCESS"
} else {
    Write-Status "⚠️  Manual cleanup may be needed" "WARN"
}

Write-Host ""
Write-Host "Next: Run '.\START.ps1' to start services again" -ForegroundColor $Cyan
Write-Host ""
