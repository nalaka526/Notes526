# Removes the vaultnotes:// link registered by setup-launcher.ps1.
Remove-Item -Path 'HKCU:\Software\Classes\vaultnotes' -Recurse -Force -ErrorAction SilentlyContinue
Write-Host '  Vault Notes launcher removed.' -ForegroundColor Yellow
