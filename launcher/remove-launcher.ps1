# Removes the notes526:// link registered by setup-launcher.ps1.
foreach ($key in 'notes526', 'note526', 'vaultnotes') {   # note526, vaultnotes: link names from the app's earlier names
    Remove-Item -Path "HKCU:\Software\Classes\$key" -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host '  Notes526 launcher removed.' -ForegroundColor Yellow
