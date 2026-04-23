# Run as Administrator after editing agent.ps1 with your Railway URL and DEVICE_KEY.
$AgentPath = Join-Path $PSScriptRoot "agent.ps1"
$Action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$AgentPath`""
$Trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration (New-TimeSpan -Days 3650)
$Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
Register-ScheduledTask -TaskName "Laptop Monitor 365 Agent" -Action $Action -Trigger $Trigger -Settings $Settings -Description "Sends laptop health snapshots to Laptop Monitor 365." -Force
Write-Host "Installed scheduled task: Laptop Monitor 365 Agent"
