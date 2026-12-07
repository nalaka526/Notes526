@echo off
rem Installs Notes526 from this folder: checks Node.js, sets up the launcher and a desktop shortcut.
rem Safe to run again. Your notes (data\) are never touched.
set "VN_ROOT=%~dp0."
rem Clear Windows' "downloaded from the internet" mark first, otherwise PowerShell may refuse the
rem scripts as "not digitally signed". Inline commands are not subject to the execution policy.
powershell.exe -NoProfile -Command "Get-ChildItem -LiteralPath $env:VN_ROOT -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue" >nul 2>&1
rem A company policy that requires signed scripts overrides -ExecutionPolicy Bypass. Say so plainly.
for /f "usebackq delims=" %%p in (`powershell.exe -NoProfile -Command "$p = Get-ExecutionPolicy -Scope MachinePolicy; if ($p -eq 'Undefined') { $p = Get-ExecutionPolicy -Scope UserPolicy }; $p"`) do set "VN_POLICY=%%p"
if /i "%VN_POLICY%"=="AllSigned" (
  echo.
  echo   This computer only allows digitally signed PowerShell scripts ^(set by your organisation^).
  echo   Notes526's scripts are not signed, so they can't run here. Ask your IT team to allow them,
  echo   or run the app without the launcher: open a terminal in this folder and run  npm start
  echo.
  pause
  exit /b 1
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher\install.ps1" %*
pause
