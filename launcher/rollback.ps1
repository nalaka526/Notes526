<#
  Restores the code from the most recent backup in .previous\ (made by update.ps1).
  Your notes in data\ are not touched.

  Note: if the newer version upgraded your vault's data format, the older code will refuse
  to open it (to avoid damaging it). In that case restore the matching
  data\vault-schemaN-*.bak backup as data\vault.dat - or simply update again.
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$prevRoot = Join-Path $root '.previous'
. (Join-Path $PSScriptRoot 'writable.ps1')
$reason = Get-UnwritableReason $root
if ($reason) { Write-Host "`n  Rollback stopped: $reason`n" -ForegroundColor Red; exit 1 }
$latest = Get-ChildItem -Path $prevRoot -Directory -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $latest) { Write-Host '  No backup found in .previous\ - nothing to roll back.' -ForegroundColor Yellow; exit 1 }

Write-Host "  Restoring code from .previous\$($latest.Name) ..."
foreach ($d in @('lib', 'public', 'launcher', 'scripts', 'test', 'docs')) {
    $src = Join-Path $latest.FullName $d
    $target = Join-Path $root $d
    if (Test-Path $src) {
        if (Test-Path $target) { Remove-Item -Path $target -Recurse -Force }
        Copy-Item -Path $src -Destination $target -Recurse -Force
    }
}
Get-ChildItem -Path $latest.FullName -File -Force | ForEach-Object {
    Copy-Item -Path $_.FullName -Destination (Join-Path $root $_.Name) -Force
}
Write-Host "  Rolled back to $($latest.Name). Restart Notes526 to use it." -ForegroundColor Green
