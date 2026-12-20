@echo off
rem Builds releases\Notes526-<version>.zip for deploying to another copy. Your notes (data\) are never included.
rem Normal releases are made on GitHub (Actions > Release > Run workflow) so GitHub and installed copies share one version.
cd /d "%~dp0"
echo.
echo   Notes526 - make a release
echo   ----------------------------
echo   Tip: normal releases are made on GitHub: Actions ^> Release ^> Run workflow.
echo   A version bumped here stays in this folder unless you commit and push it.
echo.
for /f "tokens=2 delims=:, " %%v in ('findstr /c:"\"version\"" package.json') do set CUR=%%~v
echo   Current version: %CUR%
echo.
echo   Press Enter to rebuild %CUR%, or type: patch, minor, major or a version like 1.4.0
set BUMP=
set /p BUMP=  New version:
node scripts\release.js %BUMP%
pause
