# Laptop Monitor 365 - Windows Agent
# 1) Change SERVER_URL and DEVICE_KEY below.
# 2) Run once manually in PowerShell to test.
# 3) Use install-agent-task.ps1 to schedule it every 5 minutes.

$SERVER_URL = "https://laptopmonitor365-production.up.railway.app/api/report"
$DEVICE_KEY = "t470-main-laptop"

try {
  $cpuCounter = Get-Counter '\Processor(_Total)\% Processor Time'
  $mem = Get-CimInstance Win32_OperatingSystem
  $disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"
  $battery = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1
  $uptime = (Get-Date) - $mem.LastBootUpTime

  $processes = Get-Process |
    Sort-Object WorkingSet -Descending |
    Select-Object -First 20 @{Name='Name';Expression={$_.Name}}, Id, CPU, @{Name='MemoryMB';Expression={[math]::Round($_.WorkingSet64 / 1MB, 2)}}

  $services = Get-CimInstance Win32_Service |
    Where-Object {$_.State -eq 'Running'} |
    Select-Object -First 150 Name, DisplayName, State, StartMode

  $startup = Get-CimInstance Win32_StartupCommand |
    Select-Object Name, Command, Location, User

  $payload = @{
    deviceKey = $DEVICE_KEY
    computerName = $env:COMPUTERNAME
    cpuPercent = [math]::Round($cpuCounter.CounterSamples.CookedValue, 2)
    ramUsedPercent = [math]::Round((($mem.TotalVisibleMemorySize - $mem.FreePhysicalMemory) / $mem.TotalVisibleMemorySize) * 100, 2)
    diskFreeGB = [math]::Round($disk.FreeSpace / 1GB, 2)
    diskTotalGB = [math]::Round($disk.Size / 1GB, 2)
    uptimeHours = [math]::Round($uptime.TotalHours, 2)
    batteryPercent = if ($battery) { $battery.EstimatedChargeRemaining } else { $null }
    topProcesses = $processes
    runningServices = $services
    startupApps = $startup
  } | ConvertTo-Json -Depth 6

  Invoke-RestMethod -Uri $SERVER_URL -Method Post -Body $payload -ContentType "application/json"
  Write-Host "Report sent successfully."
} catch {
  Write-Error $_
  exit 1
}
