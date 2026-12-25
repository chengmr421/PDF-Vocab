@echo off
setlocal
cd /d "%~dp0.."
set "TMP=%CD%\tmp\pdf-vocab\sources"
if not exist "%TMP%\" mkdir "%TMP%"
set "TEMP=%TMP%"
set "TMPDIR=%TMP%"
set "XDG_CACHE_HOME=%TMP%\cache"
set "NODE_COMPILE_CACHE=%TMP%\node-cache"
node.exe scripts\build-open-dictionary.mjs %*
exit /b %errorlevel%
