Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = "D:\ai-workspace\harbor"
sh.Run """C:\Users\ht\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"" worker\start-tunnel.mjs", 0, False
