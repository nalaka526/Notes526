# Shared check: can the current Windows user write to the app folder?
# Notes526 keeps its notes (data\) and update backups (.previous\) next to the code, so the
# folder must be writable without admin rights. Folders like C:\Program Files are not.

function Test-FolderWritable([string]$Dir) {
    $probe = Join-Path $Dir (".write-test-" + [guid]::NewGuid().ToString('N'))
    try {
        [System.IO.File]::WriteAllText($probe, '')
        Remove-Item -LiteralPath $probe -Force -ErrorAction SilentlyContinue
        return $true
    } catch {
        return $false
    }
}

# Returns $null when the folder (and data\, if present) is writable, otherwise a message explaining what to do.
function Get-UnwritableReason([string]$Root) {
    $bad = $null
    if (-not (Test-FolderWritable $Root)) { $bad = $Root }
    else {
        $data = Join-Path $Root 'data'
        if ((Test-Path $data) -and -not (Test-FolderWritable $data)) { $bad = $data }
    }
    if (-not $bad) { return $null }
    $suggest = Join-Path 'C:\Apps' (Split-Path -Leaf $Root)
    $lines = @(
        "Windows won't let your user account write to $bad.",
        '  Notes526 saves your notes and update backups inside its own folder, so it must run',
        "  from a folder you can write to without admin rights, for example $suggest.",
        '  Folders under C:\Program Files are read-only for normal users.',
        '',
        '  To fix it: extract the release zip into a folder like that, then run "Install Notes526.cmd" there.',
        '  If this folder already has a data\ folder with your notes, copy data\vault.dat into the new folder''s data\ first.'
    )
    return ($lines -join [Environment]::NewLine)
}
