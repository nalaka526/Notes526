# One-time setup: registers the vaultnotes:// link for the current Windows user (HKCU only, no admin needed).
# Run again after moving the app folder. Use remove-launcher.ps1 to undo.
$ErrorActionPreference = 'Stop'
$script = Join-Path $PSScriptRoot 'start-server.ps1'
$base = 'HKCU:\Software\Classes\vaultnotes'

New-Item -Path $base -Force | Out-Null
Set-ItemProperty -Path $base -Name '(default)' -Value 'URL:Vault Notes launcher'
Set-ItemProperty -Path $base -Name 'URL Protocol' -Value ''
New-Item -Path "$base\shell\open\command" -Force | Out-Null
$command = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`" -Url `"%1`""
Set-ItemProperty -Path "$base\shell\open\command" -Name '(default)' -Value $command

Write-Host ''
Write-Host '  Vault Notes launcher registered.' -ForegroundColor Green
Write-Host "  Open 'Vault Notes.html' and press Start."
Write-Host ''
