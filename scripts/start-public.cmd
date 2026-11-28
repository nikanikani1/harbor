@echo off
REM Start the public-facing Harbor stack: Next.js (127.0.0.1:4400) + Basic Auth proxy (127.0.0.1:4401) + named Cloudflare Tunnel.
cd /d D:\ai-workspace\harbor
if not exist logs mkdir logs
start "" /min wscript.exe "D:\ai-workspace\harbor\scripts\run-web.vbs"
start "" /min wscript.exe "D:\ai-workspace\harbor\scripts\run-proxy.vbs"
start "" /min wscript.exe "D:\ai-workspace\harbor\scripts\run-tunnel.vbs"
echo [OK] Harbor stack starting.
echo Public URL: https://harbor.moverscope.com
echo Auth user: HARBOR_USER ; password: HARBOR_PASS (both in .env)
echo Tunnel log: D:\ai-workspace\harbor\logs\tunnel.log
