@echo off
rem Installs Vault Notes from this folder: checks Node.js, sets up the launcher and a desktop shortcut.
rem Safe to run again. Your notes (data\) are never touched.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher\install.ps1" %*
pause
