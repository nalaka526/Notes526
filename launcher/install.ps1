<#
  Installs Notes526 from this folder (a GitHub download, git clone or release zip).

    - checks for Node.js 18+ (offers to install the LTS version with winget if it's missing)
    - removes the "downloaded from the internet" block from the app's files
    - registers the notes526:// link so the Start button on the launch page works
    - optionally adds a desktop shortcut and starts the app

  Nothing needs admin rights; changes are for the current Windows user only.
  Your notes (data\) are never touched. Run it again any time, e.g. after moving the folder.

  Options:
    -Yes          answer yes to every question (unattended install)
    -NoLauncher   skip registering the notes526:// link
    -NoShortcut   skip the desktop shortcut
    -NoStart      don't offer to start the app at the end
#>
param([switch]$Yes, [switch]$NoLauncher, [switch]$NoShortcut, [switch]$NoStart)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$MinNode = 18

function Step($text) { Write-Host ''; Write-Host "  $text" -ForegroundColor Cyan }
function Ok($text) { Write-Host "    $text" -ForegroundColor Green }
function Info($text) { Write-Host "    $text" }
function Warn($text) { Write-Host "    $text" -ForegroundColor Yellow }
function Fail($text) { Write-Host ''; Write-Host "  Install stopped: $text" -ForegroundColor Red; Write-Host ''; exit 1 }
function Ask($question, $default = $true) {
    if ($Yes) { return $true }
    $hint = if ($default) { '[Y/n]' } else { '[y/N]' }
    $answer = Read-Host "    $question $hint"
    if ([string]::IsNullOrWhiteSpace($answer)) { return $default }
    return $answer -match '^(y|yes)$'
}
function Find-Node {
    $cmd = Get-Command node -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    foreach ($c in @("$env:ProgramFiles\nodejs\node.exe", "${env:ProgramFiles(x86)}\nodejs\node.exe", "$env:LOCALAPPDATA\Programs\nodejs\node.exe")) {
        if ($c -and (Test-Path $c)) { return $c }
    }
    return $null
}

Write-Host ''
Write-Host '  Notes526 installer' -ForegroundColor White
Write-Host '  ---------------------'
Info "Folder: $root"

# 0. Is this really the app folder?
$pkgFile = Join-Path $root 'package.json'
if (-not (Test-Path $pkgFile) -or -not (Test-Path (Join-Path $root 'server.js'))) { Fail "this doesn't look like the Notes526 folder (no package.json / server.js)." }
$pkg = Get-Content -Raw $pkgFile | ConvertFrom-Json
if ($pkg.name -ne 'encrypted-project-notes') { Fail "package.json here belongs to '$($pkg.name)', not Notes526." }
Info "Version: $($pkg.version)"

# The app writes its notes and backups inside this folder, so it must be writable without admin rights.
. (Join-Path $PSScriptRoot 'writable.ps1')
$reason = Get-UnwritableReason $root
if ($reason) { Fail $reason }

# 1. Node.js
Step '1. Node.js'
$node = Find-Node
if (-not $node) {
    Warn "Node.js isn't installed. Notes526 needs Node.js $MinNode or later."
    $winget = Get-Command winget -ErrorAction SilentlyContinue
    if ($winget -and (Ask 'Install Node.js LTS now with winget?')) {
        & winget install --id OpenJS.NodeJS.LTS -e --accept-package-agreements --accept-source-agreements
        $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
        $node = Find-Node
    }
    if (-not $node) { Fail "install Node.js $MinNode+ from https://nodejs.org, then run this installer again." }
}
$nodeVersion = (& $node --version).Trim()
$major = [int]($nodeVersion.TrimStart('v').Split('.')[0])
if ($major -lt $MinNode) { Fail "Node.js $nodeVersion is too old. Install version $MinNode or later from https://nodejs.org." }
Ok "Found Node.js $nodeVersion"

# 2. Unblock downloaded files (Windows marks files from the internet; scripts would otherwise warn or refuse)
Step '2. Preparing files'
$blocked = 0
Get-ChildItem -Path $root -Recurse -File -Force | Where-Object { $_.FullName -notmatch '\\(data|\.git|\.previous|releases|node_modules)\\' } | ForEach-Object {
    if (Get-Item -Path $_.FullName -Stream 'Zone.Identifier' -ErrorAction SilentlyContinue) { Unblock-File -Path $_.FullName; $blocked++ }
}
if ($blocked) { Ok "Unblocked $blocked downloaded file(s)" } else { Ok 'Files are ready' }

# Leftovers from the app's earlier names (Note526, and before that Vault Notes)
foreach ($oldName in 'Note526', 'Vault Notes') {
    foreach ($old in "$oldName.html", "Install $oldName.cmd", "Update $oldName.cmd") {
        $p = Join-Path $root $old
        if (Test-Path $p) { Remove-Item $p -Force; Info "Removed old file: $old" }
    }
    $oldLnk = Join-Path ([Environment]::GetFolderPath('Desktop')) "$oldName.lnk"
    if (Test-Path $oldLnk) { Remove-Item $oldLnk -Force; Info "Removed the old ""$oldName"" desktop shortcut" }
}

# 3. Launcher link (notes526://) for the Start / Stop buttons on the launch page
Step '3. Launcher'
if ($NoLauncher) { Info 'Skipped (-NoLauncher)' }
else {
    & (Join-Path $PSScriptRoot 'setup-launcher.ps1') | Out-Null
    Ok 'Registered the notes526:// link for the Start and Stop buttons'
}

# 4. Desktop shortcut to the launch page
Step '4. Desktop shortcut'
$launchPage = Join-Path $root 'Notes526.html'
if ($NoShortcut) { Info 'Skipped (-NoShortcut)' }
elseif (Ask 'Add a "Notes526" shortcut to your desktop?') {
    $desktop = [Environment]::GetFolderPath('Desktop')
    $lnk = Join-Path $desktop 'Notes526.lnk'
    $shell = New-Object -ComObject WScript.Shell
    $sc = $shell.CreateShortcut($lnk)
    $sc.TargetPath = $launchPage
    $sc.WorkingDirectory = $root
    $sc.Description = 'Open the Notes526 launch page'
    $sc.Save()
    Ok "Created $lnk"
} else { Info 'Skipped' }

# 5. Done
$hasVault = Test-Path (Join-Path $root 'data\vault.dat')
Write-Host ''
Write-Host '  Notes526 is installed.' -ForegroundColor Green
Info 'Open "Notes526.html" (or the desktop shortcut) and press Start.'
if ($hasVault) { Info 'An existing vault was found in data\ - unlock it with its password.' }
else { Info 'The first time, you choose a password and get a recovery code. Store the code somewhere safe.' }

if (-not $NoStart -and (Ask 'Open Notes526 now?')) {
    if ($NoLauncher) {
        $env:NO_OPEN = ''
        Start-Process -FilePath $node -ArgumentList '"server.js"' -WorkingDirectory $root
    } else {
        Start-Process $launchPage
    }
}
Write-Host ''
