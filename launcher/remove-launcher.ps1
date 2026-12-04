# Removes the note526:// link registered by setup-launcher.ps1.
foreach ($key in 'note526', 'vaultnotes') {   # vaultnotes: the link name from before the app was renamed
    Remove-Item -Path "HKCU:\Software\Classes\$key" -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host '  Note526 launcher removed.' -ForegroundColor Yellow
