<#
  Removes what install.ps1 added: the vaultnotes:// link and the desktop shortcut.
  It does NOT delete this folder or your notes. Delete the folder yourself afterwards if you want,
  but copy data\ somewhere first if you might need your notes again.
#>
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'remove-launcher.ps1')
$lnk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Vault Notes.lnk'
if (Test-Path $lnk) { Remove-Item $lnk -Force; Write-Host '  Desktop shortcut removed.' -ForegroundColor Yellow }
Write-Host ''
Write-Host '  Vault Notes is uninstalled. Your notes are still in:'
Write-Host "    $(Join-Path (Split-Path -Parent $PSScriptRoot) 'data')"
Write-Host ''
