Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = "D:\ai-workspace\harbor"
sh.Run """D:\ai-workspace\harbor\bin\cloudflared.exe"" tunnel --url http://127.0.0.1:4401 --no-autoupdate --protocol quic --logfile ""D:\ai-workspace\harbor\logs\tunnel.log""", 0, False
