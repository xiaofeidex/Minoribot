@echo off
setlocal
cd /d "%~dp0"

echo.
echo   Restart Huahua Bot services
echo   ---------------------------------------------
echo   double-click        restart game servers
echo   restart.cmd chat    also restart chat proxy
echo   ---------------------------------------------
echo.

set "ARGS="
if /i "%~1"=="chat" set "ARGS=-Chat"

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0restart.ps1" %ARGS%

echo.
echo   Done. Press any key to close...
pause >nul
