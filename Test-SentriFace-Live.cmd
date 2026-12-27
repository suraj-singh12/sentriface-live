@echo off
rem SentriFace Live qualification kit for Windows. Double-click to open the testing menu.
rem Works in a standard account; nothing is installed outside this folder.
cd /d "%~dp0"
rem Windows PowerShell 5.1 must not inherit PowerShell 7's module path (see scripts\kit\bootstrap.ps1).
set "PSModulePath="
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\kit\bootstrap.ps1" -Action test
if errorlevel 1 pause
