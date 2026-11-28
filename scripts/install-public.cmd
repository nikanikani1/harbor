@echo off
REM Start Harbor public stack (web + auth proxy + tunnel) at logon.
schtasks /Create /F /SC ONLOGON /TN "HarborPublic" /TR "wscript.exe \"D:\ai-workspace\harbor\scripts\run-public.vbs\""
if errorlevel 1 (
  echo [FAIL] schtasks create failed.
  exit /b 1
)
echo [OK] HarborPublic registered. Tunnel URL will be written to logs\tunnel.log.
