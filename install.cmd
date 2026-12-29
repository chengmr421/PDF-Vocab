@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0" || exit /b 1
title PDF Vocab Setup
if not exist "tmp\pdf-vocab\setup\" mkdir "tmp\pdf-vocab\setup"
if not exist "tmp\pdf-vocab\setup\" goto failed
set "TEMP=%CD%\tmp\pdf-vocab\setup"
set "TMP=%TEMP%"
call scripts\installer\build.cmd
if errorlevel 1 goto failed
start "" /wait "%TEMP%\PDF-Vocab-Setup.exe"
exit /b %errorlevel%
:failed
echo Could not open Setup. Extract the entire ZIP to a writable folder.
echo See README.md for manual installation.
pause
exit /b 1
