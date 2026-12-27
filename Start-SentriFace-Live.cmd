@echo off
rem Opens SentriFace Live with four synthetic cameras (no measurements).
cd /d "%~dp0"
rem Windows PowerShell 5.1 must not inherit PowerShell 7's module path (see scripts\kit\bootstrap.ps1).
set "PSModulePath="
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\kit\bootstrap.ps1" -Action start
if errorlevel 1 pause
