@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul

set "NODE_EXE=node"
where node >nul 2>nul
if errorlevel 1 (
  if exist "%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe" (
    set "NODE_EXE=%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
  )
)

"%NODE_EXE%" -v >nul 2>nul
if errorlevel 1 (
  echo.
  echo   [!] Node.js 18+ was not found.
  echo   Install it from https://nodejs.org/ and run start.cmd again.
  echo.
  pause
  exit /b 1
)

echo.
echo   Starting Quark Hunter...
echo   Close this window to stop the server.
echo.
"%NODE_EXE%" src\server.mjs

if errorlevel 1 (
  echo.
  echo   Server exited with an error. See the message above.
  pause
)
endlocal