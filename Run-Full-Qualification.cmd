@echo off
rem SentriFace Live: run all qualification tests for this PC (Windows Complete) and make one results ZIP.
rem Double-click, read the plan, press Enter. Nothing else is needed until it finishes (about 26 hours).
rem   Run-Full-Qualification.cmd --yes            start without the prompt (for an automation agent)
rem   Run-Full-Qualification.cmd --yes --detach   start in its own window and return at once
rem   Run-Full-Qualification.cmd --status         show progress
rem   Run-Full-Qualification.cmd --stop           stop safely (the results ZIP is still made)
rem Works in a standard account; nothing is installed outside this folder.
setlocal
cd /d "%~dp0"
set "SFL_UNATTENDED="
echo %* | findstr /i /c:"--yes" >nul && set "SFL_UNATTENDED=1"
echo %* | findstr /i /c:"--status" >nul && set "SFL_UNATTENDED=1"
echo %* | findstr /i /c:"--stop" >nul && set "SFL_UNATTENDED=1"
echo %* | findstr /i /c:"--plan" >nul && set "SFL_UNATTENDED=1"
echo %* | findstr /i /c:"--detach" >nul && goto detach
rem Windows PowerShell 5.1 must not inherit PowerShell 7's module path (see scripts\kit\bootstrap.ps1).
set "PSModulePath="
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\kit\bootstrap.ps1" -Action full -Extra "%*"
set "code=%errorlevel%"
if not defined SFL_UNATTENDED pause
exit /b %code%
:detach
rem Started through Windows Explorer, exactly as if the file had been double-clicked, so the run
rem does not depend on the window or program that asked for it (for example an automation agent).
if not exist "%~dp0.kit" mkdir "%~dp0.kit"
> "%~dp0.kit\run-unattended.cmd" echo @echo off
>> "%~dp0.kit\run-unattended.cmd" echo title SentriFace Live qualification
rem Keep the other options (for example --rehearsal or --new); only --detach is dropped.
set "fwd=%*"
set "fwd=%fwd:--detach=%"
set "fwd=%fwd:--yes=%"
>> "%~dp0.kit\run-unattended.cmd" echo call "%~dp0Run-Full-Qualification.cmd" --yes %fwd%
explorer.exe "%~dp0.kit\run-unattended.cmd"
rem Confirm it started (setup or the run itself takes its lock); otherwise start it directly in a new window.
powershell.exe -NoProfile -Command "$d='%~dp0'; for ($i = 0; $i -lt 90; $i++) { if ((Test-Path ($d + '.kit\setup.lock')) -or (Test-Path ($d + 'results\.campaign.lock'))) { exit 0 }; Start-Sleep -Seconds 2 }; exit 1"
if errorlevel 1 (
  echo Windows Explorer did not start it; starting it in a new window instead.
  start "SentriFace Live qualification" cmd /c "%~dp0.kit\run-unattended.cmd"
)
echo Started in its own window. Progress: Run-Full-Qualification.cmd --status
exit /b 0
