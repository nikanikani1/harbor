$ErrorActionPreference = "Stop"
$action = New-ScheduledTaskAction -Execute "wscript.exe" -Argument '"D:\ai-workspace\harbor\scripts\run-watchdog.vbs"'
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
Register-ScheduledTask -TaskName "HarborWatchdog" -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
Get-ScheduledTask -TaskName "HarborWatchdog" | Select-Object TaskName, State | Format-List
