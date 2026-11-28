Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = "D:\ai-workspace\harbor"
sh.Run """C:\Users\ht\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"" ""D:\ai-workspace\harbor\tools\auth-proxy.mjs""", 0, False
