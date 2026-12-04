@echo off
rem One-time setup so the Start button in "Vault Notes.html" can launch the app.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher\setup-launcher.ps1"
pause
