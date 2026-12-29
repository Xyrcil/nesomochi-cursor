@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "REPORT=%TEMP%\FuwaCursor-self-test.txt"
if exist "%REPORT%" del /q "%REPORT%"
start "" /wait "%~dp0NesoMochiCursor.exe" --self-test %*
set "RESULT=%ERRORLEVEL%"
if exist "%REPORT%" type "%REPORT%"
echo.
echo Exit %RESULT%    0 = OK    2 = WebGL 2 unavailable    1 = error    3 = test in progress
echo Report  "%REPORT%"
if not defined FUWA_UNATTENDED pause
exit /b %RESULT%
