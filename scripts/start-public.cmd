@echo off
REM Start the public-facing Harbor stack: Next.js (127.0.0.1:4400) + Basic Auth proxy (127.0.0.1:4401) + Cloudflare quick tunnel.
cd /d D:\ai-workspace\harbor
if not exist logs mkdir logs
start "" /min wscript.exe "D:\ai-workspace\harbor\scripts\run-web.vbs"
start "" /min wscript.exe "D:\ai-workspace\harbor\scripts\run-proxy.vbs"
start "" /min wscript.exe "D:\ai-workspace\harbor\scripts\run-tunnel.vbs"
echo [OK] Harbor stack starting (web 4400 / proxy 4401 / tunnel).
echo Waiting for tunnel URL...
ping -n 32 127.0.0.1 >nul
findstr /C:"trycloudflare.com" "D:\ai-workspace\harbor\logs\tunnel.log"
echo.
echo Auth user: HARBOR_USER ; password: HARBOR_PASS (both in .env)
echo Quick tunnel URL changes on every restart. Named tunnel + Access: see README.
