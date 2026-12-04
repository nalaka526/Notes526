# One-time setup: registers the notes526:// link for the current Windows user (HKCU only, no admin needed).
# Run again after moving the app folder. Use remove-launcher.ps1 to undo.
$ErrorActionPreference = 'Stop'
$script = Join-Path $PSScriptRoot 'start-server.ps1'
$base = 'HKCU:\Software\Classes\notes526'
# The app was called Note526, and before that Vault Notes; drop their old note526:// and vaultnotes:// links.
foreach ($old in 'note526', 'vaultnotes') {
    Remove-Item -Path "HKCU:\Software\Classes\$old" -Recurse -Force -ErrorAction SilentlyContinue
}

New-Item -Path $base -Force | Out-Null
Set-ItemProperty -Path $base -Name '(default)' -Value 'URL:Notes526 launcher'
Set-ItemProperty -Path $base -Name 'URL Protocol' -Value ''
New-Item -Path "$base\shell\open\command" -Force | Out-Null
$command = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`" -Url `"%1`""
Set-ItemProperty -Path "$base\shell\open\command" -Name '(default)' -Value $command

Write-Host ''
Write-Host '  Notes526 launcher registered.' -ForegroundColor Green
Write-Host "  Open 'Notes526.html' and press Start."
Write-Host ''
