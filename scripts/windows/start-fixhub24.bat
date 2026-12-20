@echo off
rem FixHub24 Windows one-click local test starter.
rem Double-click for full local stack, or: start-fixhub24.bat -Demo
rem All logic lives in start-fixhub24.ps1 next to this file.
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-fixhub24.ps1" %*
set "EXITCODE=%ERRORLEVEL%"
if not "%EXITCODE%"=="0" (
  echo.
  echo FixHub24 starter failed with exit code %EXITCODE%. See messages above.
  pause
)
exit /b %EXITCODE%
