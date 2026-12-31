@echo off
setlocal
cd /d "%~dp0.."
set "TMP=%CD%\tmp\pdf-vocab"
if not exist "%TMP%\" mkdir "%TMP%"
set "TEMP=%TMP%"
set "TMPDIR=%TMP%"
set "XDG_CACHE_HOME=%TMP%\cache"
set "NODE_COMPILE_CACHE=%TMP%\node-cache"
set "npm_config_cache=%TMP%\npm-cache"
set "npm_config_update_notifier=false"
set "PLAYWRIGHT_BROWSERS_PATH=%TMP%\browsers"
set "PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1"
set "NODE_PATH=%TMP%\test-tools\node_modules;%NODE_PATH%"
if /I "%~1"=="--install" (
  call npm.cmd install --prefix "%TMP%\test-tools" --cache "%npm_config_cache%" --no-audit --no-fund --ignore-scripts playwright-core@1.62.1
  if errorlevel 1 exit /b 1
)
node.exe tests\core.mjs || exit /b 1
node.exe tests\extensions.mjs || exit /b 1
node.exe tests\study.mjs || exit /b 1
node.exe tests\learning.mjs || exit /b 1
node.exe tests\known.mjs || exit /b 1
node.exe tests\preview.mjs || exit /b 1
node.exe tests\families.mjs || exit /b 1
node.exe tests\difficulty.mjs || exit /b 1
node.exe tests\server.mjs || exit /b 1
node.exe tests\open-shards.mjs || exit /b 1
node.exe tests\e2e.cjs || exit /b 1
node.exe tests\translate.cjs || exit /b 1
endlocal
