@echo off
rem Builds releases\VaultNotes-<version>.zip for deploying to another copy. Your notes (data\) are never included.
cd /d "%~dp0"
echo.
echo   Vault Notes - make a release
echo   ----------------------------
for /f "tokens=2 delims=:, " %%v in ('findstr /c:"\"version\"" package.json') do set CUR=%%~v
echo   Current version: %CUR%
echo.
echo   Press Enter to rebuild %CUR%, or type: patch, minor, major or a version like 1.4.0
set BUMP=
set /p BUMP=  New version:
node scripts\release.js %BUMP%
pause
