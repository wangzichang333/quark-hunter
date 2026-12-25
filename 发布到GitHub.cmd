@echo off
setlocal
cd /d "%~dp0"
echo.
echo ============================================
echo  Quark Hunter - Publish to GitHub
echo ============================================
echo.

git add -A
if errorlevel 1 goto fail

git diff --cached --quiet
if errorlevel 1 (
  git commit -m "Update quark-hunter"
  if errorlevel 1 goto fail
) else (
  echo No local changes to commit.
)

git push
if errorlevel 1 goto fail

echo.
echo Published to GitHub successfully.
goto done

:fail
echo.
echo Publish failed. Check "gh auth status" and "git status".
pause
exit /b 1

:done
pause
exit /b 0
