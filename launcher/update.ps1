<#
  Updates Notes526 in place from a new release, without touching your notes (data\).

  -Source   A .zip file, an unpacked folder, or an https:// URL to a .zip
  -Sha256   Optional. Expected SHA-256 of the zip (recommended for downloads)
  -Force    Allow installing an older or equal version

  Steps: unpack to a temp folder -> check it's really Notes526 -> back up the current
  code to .previous\ -> replace the code (data\ is never touched) -> tell you to restart.
  Undo with launcher\rollback.ps1.
#>
param(
    [Parameter(Mandatory = $true)][string]$Source,
    [string]$Sha256,
    [switch]$Force
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$appName = 'encrypted-project-notes'
# Everything the app ships. data\ (your notes), .previous\ (backups) and node_modules\ are never touched.
$managedDirs = @('lib', 'public', 'launcher', 'test', 'docs', 'scripts')
$excluded = @('data', '.previous', 'node_modules', '.git', '.claude', 'releases')

function Fail($msg) { Write-Host "`n  Update failed: $msg`n" -ForegroundColor Red; exit 1 }
function Read-Version($dir) {
    $pkg = Join-Path $dir 'package.json'
    if (-not (Test-Path $pkg)) { return $null }
    return (Get-Content $pkg -Raw | ConvertFrom-Json)
}

# Check first that this folder can be written to (backups go to .previous\, code is replaced in place).
. (Join-Path $PSScriptRoot 'writable.ps1')
$reason = Get-UnwritableReason $root
if ($reason) { Fail $reason }

$staging = Join-Path ([System.IO.Path]::GetTempPath()) ("vault-notes-update-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $staging | Out-Null
try {
    # 1. Get the new files into a staging folder
    $zip = $null
    if ($Source -match '^https://') {
        $zip = Join-Path $staging 'release.zip'
        Write-Host "  Downloading $Source ..."
        Invoke-WebRequest -Uri $Source -OutFile $zip -UseBasicParsing
    } elseif (Test-Path $Source -PathType Leaf) {
        $zip = (Resolve-Path $Source).Path
    } elseif (Test-Path $Source -PathType Container) {
        Copy-Item -Path (Join-Path (Resolve-Path $Source).Path '*') -Destination $staging -Recurse -Force
    } else {
        Fail "Source not found: $Source"
    }

    if ($zip) {
        if ($Sha256) {
            $actual = (Get-FileHash -Path $zip -Algorithm SHA256).Hash
            if ($actual -ne $Sha256.ToUpper()) { Fail "Checksum mismatch. Expected $Sha256, got $actual." }
            Write-Host '  Checksum OK.'
        }
        Expand-Archive -Path $zip -DestinationPath (Join-Path $staging 'unpacked') -Force
    }

    # 2. Find the app inside (zips often have a top-level folder) and verify it
    $pkgFile = Get-ChildItem -Path $staging -Filter 'package.json' -Recurse -Depth 3 |
        Where-Object { $_.FullName -notmatch '\\node_modules\\' } |
        Where-Object { (Get-Content $_.FullName -Raw | ConvertFrom-Json).name -eq $appName } |
        Select-Object -First 1
    if (-not $pkgFile) { Fail "That doesn't look like a Notes526 release (no package.json named '$appName')." }
    $newRoot = $pkgFile.DirectoryName
    if (-not (Test-Path (Join-Path $newRoot 'server.js'))) { Fail 'Release is missing server.js.' }

    $new = Read-Version $newRoot
    $cur = Read-Version $root
    $curVersion = if ($cur) { $cur.version } else { '0.0.0' }
    Write-Host "  Current version: $curVersion"
    Write-Host "  New version:     $($new.version)"
    if (-not $Force -and ([version]$new.version -le [version]$curVersion)) {
        Fail "The new version isn't newer than the installed one. Use -Force to install it anyway."
    }

    # 3. Back up the current code (not data) so it can be rolled back
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $backup = Join-Path $root ".previous\$curVersion-$stamp"
    New-Item -ItemType Directory -Path $backup -Force | Out-Null
    Get-ChildItem -Path $root -Force | Where-Object { $excluded -notcontains $_.Name } | ForEach-Object {
        Copy-Item -Path $_.FullName -Destination $backup -Recurse -Force
    }
    Write-Host "  Backed up current code to .previous\$curVersion-$stamp"

    # 4. Replace the code. data\ is never touched.
    foreach ($d in $managedDirs) {
        $target = Join-Path $root $d
        $srcDir = Join-Path $newRoot $d
        if (Test-Path $srcDir) {
            if (Test-Path $target) { Remove-Item -Path $target -Recurse -Force }
            Copy-Item -Path $srcDir -Destination $target -Recurse -Force
        }
    }
    Get-ChildItem -Path $newRoot -File -Force | ForEach-Object {
        Copy-Item -Path $_.FullName -Destination (Join-Path $root $_.Name) -Force
    }

    Write-Host ''
    Write-Host "  Updated Notes526 $curVersion -> $($new.version)." -ForegroundColor Green
    Write-Host '  Your notes in data\ were not touched.'
    Write-Host "  If the app is open, click 'Restart now' in the banner (or restart it from the launch page)."
    Write-Host '  To undo: powershell -ExecutionPolicy Bypass -File launcher\rollback.ps1'
    Write-Host ''
}
finally {
    Remove-Item -Path $staging -Recurse -Force -ErrorAction SilentlyContinue
}
