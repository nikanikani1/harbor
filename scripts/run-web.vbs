Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = "D:\ai-workspace\harbor"
sh.Run """C:\Users\ht\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"" ""D:\ai-workspace\harbor\node_modules\next\dist\bin\next"" start -p 4400 -H 127.0.0.1", 0, False
