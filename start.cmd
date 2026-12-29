@echo off
setlocal DisableDelayedExpansion
title PDF Vocab - localhost:8765
cd /d "%~dp0" || exit /b 1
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
set "NODE=%CD%\runtime\node.exe"
if not exist "%NODE%" for %%N in (node.exe) do set "NODE=%%~$PATH:N"
if not defined NODE (
  echo Run install.cmd to set up Node.js and offline dictionaries.
  pause
  exit /b 1
)
if /I "%~1"=="--no-open" (
  "%NODE%" server.mjs
) else (
  "%NODE%" server.mjs --open
)
rem A duplicate launch must not leave a second console waiting for input.
if "%errorlevel%"=="2" exit /b 2
if errorlevel 1 pause
endlocal
