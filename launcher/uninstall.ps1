<#
  Removes what install.ps1 added: the notes526:// link and the desktop shortcut.
  It does NOT delete this folder or your notes. Delete the folder yourself afterwards if you want,
  but copy data\ somewhere first if you might need your notes again.
#>
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'remove-launcher.ps1')
foreach ($name in 'Notes526.lnk', 'Note526.lnk', 'Vault Notes.lnk') {
    $lnk = Join-Path ([Environment]::GetFolderPath('Desktop')) $name
    if (Test-Path $lnk) { Remove-Item $lnk -Force; Write-Host '  Desktop shortcut removed.' -ForegroundColor Yellow }
}
Write-Host ''
Write-Host '  Notes526 is uninstalled. Your notes are still in:'
Write-Host "    $(Join-Path (Split-Path -Parent $PSScriptRoot) 'data')"
Write-Host ''
