@echo off
setlocal
cd /d "%~dp0"

set "PYW=%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\pythonw.exe"
if not exist "%PYW%" set "PYW=pythonw.exe"
set "QH_NODE=%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
if not exist "%QH_NODE%" set "QH_NODE="

if not exist "%~dp0desktop\widget.py" (
  echo desktop\widget.py not found.
  pause
  exit /b 1
)

start "" "%PYW%" "%~dp0desktop\widget.py"
exit /b 0
