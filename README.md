# Laptop Monitor 365 - Railway DB Fix Build

This version fixes the Railway crash: `Cannot open database because the directory does not exist`.

## What changed

- `server.js` now creates the SQLite database directory automatically.
- If the requested DB folder cannot be created, it falls back to `/app/data/monitor.sqlite`.
- Agent is preset to: `https://laptopmonitor365-production.up.railway.app/api/report`
- Device key is preset to: `t470-main-laptop`

## Deploy

1. Copy these files into `C:\laptop-monitor-365`.
2. Run `push_to_github.bat`.
3. Railway should auto-redeploy from GitHub.
4. Optional but recommended for permanent history: add a Railway Volume mounted to `/data` and set `DB_PATH=/data/monitor.sqlite`.

## Railway Environment Variable

Recommended:

```text
DEVICE_KEY=t470-main-laptop
```

Optional if using Railway volume:

```text
DB_PATH=/data/monitor.sqlite
```

# Laptop Monitor 365

Railway-ready web dashboard + Windows PowerShell agent to track laptop performance historically.

## Features

- Historical snapshots for CPU, RAM, disk, uptime, battery
- Stores top processes, running services, and startup apps per snapshot
- Dashboard with chart and latest snapshot details
- Alerts for high CPU, high RAM, low disk, high-memory apps, and new startup apps
- Safe by design: monitors and suggests only. It does not remotely disable services.

## Deploy on Railway

1. Create a new Railway project.
2. Upload/connect this folder from GitHub.
3. Add a volume mounted to `/data`.
4. Add environment variables:

```text
DEVICE_KEY=make-a-long-secret-key-here
DB_PATH=/data/monitor.sqlite
```

5. Deploy.
6. Copy your Railway app URL.

## Setup the Windows laptop agent

1. Open `scripts/agent.ps1`.
2. Replace:

```powershell
$SERVER_URL = "https://YOUR-RAILWAY-APP.up.railway.app/api/report"
$DEVICE_KEY = "change-me-now"
```

with your real Railway URL and matching `DEVICE_KEY`.

3. Test manually in PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\agent.ps1
```

4. Install the scheduled task as Administrator:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\install-agent-task.ps1
```

The agent sends a snapshot every 5 minutes.

## Important safety note

This system should not remotely disable Windows services in version 1. Use the history and alerts to decide what to disable manually. Remote disable buttons can be added later using a strict allowlist.
