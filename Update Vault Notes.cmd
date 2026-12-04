@echo off
rem Updates Vault Notes from a release zip, folder or https URL. Your notes (data\) are not touched.
echo.
echo   Vault Notes updater
echo   -------------------
set /p SRC=  Path or URL to the new version (zip or folder):
if "%SRC%"=="" goto :eof
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher\update.ps1" -Source "%SRC%"
pause
