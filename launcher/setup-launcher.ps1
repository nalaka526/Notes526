# One-time setup: registers the note526:// link for the current Windows user (HKCU only, no admin needed).
# Run again after moving the app folder. Use remove-launcher.ps1 to undo.
$ErrorActionPreference = 'Stop'
$script = Join-Path $PSScriptRoot 'start-server.ps1'
$base = 'HKCU:\Software\Classes\note526'
# The app was called Vault Notes before; drop its old vaultnotes:// link.
Remove-Item -Path 'HKCU:\Software\Classes\vaultnotes' -Recurse -Force -ErrorAction SilentlyContinue

New-Item -Path $base -Force | Out-Null
Set-ItemProperty -Path $base -Name '(default)' -Value 'URL:Note526 launcher'
Set-ItemProperty -Path $base -Name 'URL Protocol' -Value ''
New-Item -Path "$base\shell\open\command" -Force | Out-Null
$command = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`" -Url `"%1`""
Set-ItemProperty -Path "$base\shell\open\command" -Name '(default)' -Value $command

Write-Host ''
Write-Host '  Note526 launcher registered.' -ForegroundColor Green
Write-Host "  Open 'Note526.html' and press Start."
Write-Host ''
