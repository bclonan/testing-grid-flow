#!/usr/bin/env pwsh
<#
.SYNOPSIS
    Stop the Runtime Grid Docker Compose stack.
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

Push-Location $InfraDir
try {
    Write-Status "Stopping Docker Compose stack..."
    docker compose down --remove-orphans
    Write-Status "Stack stopped." "SUCCESS"
} finally {
    Pop-Location
}
