@echo off
rem Opens SentriFace Live with four synthetic cameras (no measurements).
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\kit\bootstrap.ps1" -Action start
if errorlevel 1 pause
