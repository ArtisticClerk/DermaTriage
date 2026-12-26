@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Get the LTS version from https://nodejs.org, then run this again.
  pause
  exit /b 1
)
if not exist node_modules\tsx (
  echo Installing what the test needs. This happens once and takes a few minutes.
  call npm install
  if errorlevel 1 ( pause & exit /b 1 )
)
if not exist .env.local (
  >.env.local echo ANTHROPIC_API_KEY=
  echo Paste your API key after the = sign in Notepad, save, and close Notepad.
  notepad .env.local
)
call npx tsx eval/run-scin.ts %*
if not errorlevel 1 if exist eval\results\scorecard.html start "" eval\results\scorecard.html
pause
