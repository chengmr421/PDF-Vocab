@echo off
setlocal
title PDF Vocab - localhost:8765
cd /d "%~dp0"
set "TMP=%CD%\tmp\pdf-vocab"
set "TEMP=%TMP%"
set "TMPDIR=%TMP%"
set "NODE_COMPILE_CACHE=%TMP%\node-cache"
set "XDG_CACHE_HOME=%TMP%\cache"
if not exist "%TMP%\" mkdir "%TMP%"
if not exist "%TMP%\" (
  echo Unable to create the temp folder. Please use a writable folder.
  pause
  exit /b 1
)
where.exe node.exe >nul 2>&1
if errorlevel 1 (
  echo Please install Node.js 22 or later, then run start.cmd again.
  pause
  exit /b 1
)
if /I "%~1"=="--no-open" (
  node.exe server.mjs
) else (
  node.exe server.mjs --open
)
rem A duplicate launch must not leave a second console waiting for input.
if "%errorlevel%"=="2" exit /b 2
if errorlevel 1 pause
endlocal
