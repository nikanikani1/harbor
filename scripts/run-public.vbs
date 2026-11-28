Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = "D:\ai-workspace\harbor"
sh.Run """D:\ai-workspace\harbor\scripts\start-public.cmd""", 0, False
