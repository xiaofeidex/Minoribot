@echo off
setlocal
cd /d "%~dp0"

echo.
echo   Huahua Site Deploy
echo   ---------------------------------------------
echo   double-click        copy files only
echo   update.cmd restart  copy + restart services
echo   update.cmd install  first-time setup (run as admin)
echo   ---------------------------------------------
echo.

set "ARGS="
if /i "%~1"=="restart" set "ARGS=-Restart"
if /i "%~1"=="install" set "ARGS=-Install"

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0update.ps1" %ARGS%

echo.
echo   Done. Press any key to close...
pause >nul
