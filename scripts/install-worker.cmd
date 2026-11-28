@echo off
REM Register Harbor worker to start at logon (no admin required for current user).
schtasks /Create /F /SC ONLOGON /TN "HarborWorker" /TR "wscript.exe \"D:\ai-workspace\harbor\scripts\run-worker.vbs\""
if errorlevel 1 (
  echo [FAIL] schtasks create failed - try running as the logged-in user or create manually.
  exit /b 1
)
echo [OK] HarborWorker registered.
schtasks /Query /TN "HarborWorker" /FO LIST
