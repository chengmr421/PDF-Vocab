@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0..\.." || exit /b 1
set "CSC=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" set "CSC=%SystemRoot%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
if not exist "%CSC%" (
  echo Windows .NET Framework 4.x compiler missing.
  exit /b 1
)
set "OUT=tmp\pdf-vocab\setup\PDF-Vocab-Setup.exe"
set "MODE=/define:IN_PLACE"
if not "%~1"=="" (
  if not exist "%~1" exit /b 1
  if "%~2"=="" exit /b 1
  set "OUT=%~f2"
  set MODE=/resource:"%~f1",PDF-Vocab.zip
)
"%CSC%" /nologo /codepage:65001 /target:winexe /platform:anycpu /optimize+ /out:"%OUT%" %MODE% ^
 /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll ^
 /resource:scripts\installer\mark.ico,mark.ico /win32icon:scripts\installer\mark.ico /win32manifest:scripts\installer\app.manifest ^
 scripts\installer\Installer.cs scripts\installer\Window.cs
exit /b %errorlevel%
