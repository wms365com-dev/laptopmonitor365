const express = require('express');
const helmet = require('helmet');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const PORT = process.env.PORT || 3000;
const DEVICE_KEY = process.env.DEVICE_KEY || 't470-main-laptop';

function resolveDatabasePath() {
  const requestedPath = process.env.DB_PATH || path.join(__dirname, 'data', 'monitor.sqlite');
  const requestedDir = path.dirname(requestedPath);

  try {
    fs.mkdirSync(requestedDir, { recursive: true });
    return requestedPath;
  } catch (err) {
    console.warn(`Could not create DB directory ${requestedDir}. Falling back to local app data folder.`, err.message);
    const fallbackPath = path.join(__dirname, 'data', 'monitor.sqlite');
    fs.mkdirSync(path.dirname(fallbackPath), { recursive: true });
    return fallbackPath;
  }
}

const DB_PATH = resolveDatabasePath();
console.log(`Using SQLite database at: ${DB_PATH}`);

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_key TEXT UNIQUE NOT NULL,
  computer_name TEXT,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  cpu_percent REAL,
  ram_used_percent REAL,
  disk_free_gb REAL,
  disk_total_gb REAL,
  uptime_hours REAL,
  battery_percent REAL,
  raw_json TEXT,
  FOREIGN KEY(device_id) REFERENCES devices(id)
);

CREATE TABLE IF NOT EXISTS process_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  snapshot_id INTEGER NOT NULL,
  name TEXT,
  pid INTEGER,
  cpu REAL,
  memory_mb REAL,
  FOREIGN KEY(snapshot_id) REFERENCES snapshots(id)
);

CREATE TABLE IF NOT EXISTS service_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  snapshot_id INTEGER NOT NULL,
  name TEXT,
  display_name TEXT,
  status TEXT,
  start_type TEXT,
  FOREIGN KEY(snapshot_id) REFERENCES snapshots(id)
);

CREATE TABLE IF NOT EXISTS startup_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  snapshot_id INTEGER NOT NULL,
  name TEXT,
  command TEXT,
  location TEXT,
  user_name TEXT,
  FOREIGN KEY(snapshot_id) REFERENCES snapshots(id)
);

CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id INTEGER NOT NULL,
  snapshot_id INTEGER,
  created_at TEXT NOT NULL,
  severity TEXT NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_resolved INTEGER DEFAULT 0,
  FOREIGN KEY(device_id) REFERENCES devices(id),
  FOREIGN KEY(snapshot_id) REFERENCES snapshots(id)
);
`);

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function nowIso() { return new Date().toISOString(); }

function getOrCreateDevice(deviceKey, computerName) {
  const existing = db.prepare('SELECT * FROM devices WHERE device_key = ?').get(deviceKey);
  const ts = nowIso();
  if (existing) {
    db.prepare('UPDATE devices SET computer_name = ?, last_seen = ? WHERE id = ?')
      .run(computerName || existing.computer_name, ts, existing.id);
    return { ...existing, computer_name: computerName || existing.computer_name, last_seen: ts };
  }
  const info = db.prepare('INSERT INTO devices (device_key, computer_name, first_seen, last_seen) VALUES (?, ?, ?, ?)')
    .run(deviceKey, computerName || 'Unknown', ts, ts);
  return db.prepare('SELECT * FROM devices WHERE id = ?').get(info.lastInsertRowid);
}

function addAlert(deviceId, snapshotId, severity, type, title, message) {
  const existing = db.prepare(`SELECT id FROM alerts WHERE device_id = ? AND type = ? AND title = ? AND is_resolved = 0`).get(deviceId, type, title);
  if (existing) return;
  db.prepare(`INSERT INTO alerts (device_id, snapshot_id, created_at, severity, type, title, message) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
    deviceId, snapshotId, nowIso(), severity, type, title, message
  );
}

function generateAlerts(device, snapshotId, payload) {
  const cpu = Number(payload.cpuPercent || 0);
  const ram = Number(payload.ramUsedPercent || 0);
  const diskFree = Number(payload.diskFreeGB || 0);
  const diskTotal = Number(payload.diskTotalGB || 0);
  const diskFreePercent = diskTotal > 0 ? (diskFree / diskTotal) * 100 : 100;

  if (cpu >= 80) addAlert(device.id, snapshotId, 'high', 'cpu', 'High CPU usage', `CPU is ${cpu}%. Check the top processes and close heavy apps.`);
  if (ram >= 85) addAlert(device.id, snapshotId, 'medium', 'ram', 'High RAM usage', `RAM usage is ${ram}%. Review browsers, virtual machines, or background apps.`);
  if (diskFreePercent <= 15) addAlert(device.id, snapshotId, 'medium', 'disk', 'Low disk space', `C drive has ${diskFree} GB free (${diskFreePercent.toFixed(1)}%). Clean downloads/temp files.`);

  const top = Array.isArray(payload.topProcesses) ? payload.topProcesses : [];
  for (const p of top.slice(0, 5)) {
    const mem = Number(p.MemoryMB || p.memoryMB || 0);
    const procCpu = Number(p.CPU || p.cpu || 0);
    if (mem >= 1500) addAlert(device.id, snapshotId, 'medium', 'process', `High memory app: ${p.Name || p.name}`, `${p.Name || p.name} is using about ${mem.toFixed(0)} MB RAM.`);
    if (procCpu >= 5000) addAlert(device.id, snapshotId, 'low', 'process', `Heavy process history: ${p.Name || p.name}`, `${p.Name || p.name} has high accumulated CPU time. Review if it should run all day.`);
  }

  const prevStartup = db.prepare(`
    SELECT DISTINCT ss.name FROM startup_snapshots ss
    JOIN snapshots s ON s.id = ss.snapshot_id
    WHERE s.device_id = ? AND s.id <> ?
  `).all(device.id, snapshotId).map(x => (x.name || '').toLowerCase());
  const startup = Array.isArray(payload.startupApps) ? payload.startupApps : [];
  for (const item of startup) {
    const name = (item.Name || item.name || '').trim();
    if (name && prevStartup.length > 0 && !prevStartup.includes(name.toLowerCase())) {
      addAlert(device.id, snapshotId, 'low', 'startup', `New startup app: ${name}`, `${name} was detected in startup. Disable it if you do not need it launching with Windows.`);
    }
  }
}

app.post('/api/report', (req, res) => {
  const payload = req.body || {};
  if (!payload.deviceKey || payload.deviceKey !== DEVICE_KEY) return res.status(401).json({ error: 'Invalid device key' });

  const device = getOrCreateDevice(payload.deviceKey, payload.computerName);
  const createdAt = nowIso();

  const insertSnapshot = db.prepare(`INSERT INTO snapshots
    (device_id, created_at, cpu_percent, ram_used_percent, disk_free_gb, disk_total_gb, uptime_hours, battery_percent, raw_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const snapInfo = insertSnapshot.run(
    device.id,
    createdAt,
    payload.cpuPercent ?? null,
    payload.ramUsedPercent ?? null,
    payload.diskFreeGB ?? null,
    payload.diskTotalGB ?? null,
    payload.uptimeHours ?? null,
    payload.batteryPercent ?? null,
    JSON.stringify(payload)
  );
  const snapshotId = snapInfo.lastInsertRowid;

  const insertProc = db.prepare('INSERT INTO process_snapshots (snapshot_id, name, pid, cpu, memory_mb) VALUES (?, ?, ?, ?, ?)');
  for (const p of (payload.topProcesses || [])) {
    insertProc.run(snapshotId, p.Name || p.name, p.Id || p.pid || null, p.CPU || p.cpu || null, p.MemoryMB || p.memoryMB || null);
  }

  const insertSvc = db.prepare('INSERT INTO service_snapshots (snapshot_id, name, display_name, status, start_type) VALUES (?, ?, ?, ?, ?)');
  for (const s of (payload.runningServices || [])) {
    insertSvc.run(snapshotId, s.Name || s.name, s.DisplayName || s.displayName, s.Status || s.status, s.StartType || s.startType || null);
  }

  const insertStartup = db.prepare('INSERT INTO startup_snapshots (snapshot_id, name, command, location, user_name) VALUES (?, ?, ?, ?, ?)');
  for (const st of (payload.startupApps || [])) {
    insertStartup.run(snapshotId, st.Name || st.name, st.Command || st.command, st.Location || st.location, st.User || st.userName || null);
  }

  generateAlerts(device, snapshotId, payload);
  res.json({ ok: true, snapshotId, receivedAt: createdAt });
});

app.get('/api/summary', (req, res) => {
  const device = db.prepare('SELECT * FROM devices ORDER BY last_seen DESC LIMIT 1').get();
  if (!device) return res.json({ device: null, latest: null, history: [], alerts: [] });
  const latest = db.prepare('SELECT * FROM snapshots WHERE device_id = ? ORDER BY id DESC LIMIT 1').get(device.id);
  const history = db.prepare('SELECT id, created_at, cpu_percent, ram_used_percent, disk_free_gb, disk_total_gb, uptime_hours, battery_percent FROM snapshots WHERE device_id = ? ORDER BY id DESC LIMIT 200').all(device.id).reverse();
  const alerts = db.prepare('SELECT * FROM alerts WHERE device_id = ? ORDER BY id DESC LIMIT 50').all(device.id);
  res.json({ device, latest, history, alerts });
});

app.get('/api/snapshot/:id', (req, res) => {
  const id = Number(req.params.id);
  const snapshot = db.prepare('SELECT * FROM snapshots WHERE id = ?').get(id);
  if (!snapshot) return res.status(404).json({ error: 'Snapshot not found' });
  const processes = db.prepare('SELECT * FROM process_snapshots WHERE snapshot_id = ? ORDER BY memory_mb DESC').all(id);
  const services = db.prepare('SELECT * FROM service_snapshots WHERE snapshot_id = ? ORDER BY display_name').all(id);
  const startup = db.prepare('SELECT * FROM startup_snapshots WHERE snapshot_id = ? ORDER BY name').all(id);
  res.json({ snapshot, processes, services, startup });
});

app.post('/api/alerts/:id/resolve', (req, res) => {
  db.prepare('UPDATE alerts SET is_resolved = 1 WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.get('/health', (req, res) => res.json({ ok: true }));

app.listen(PORT, () => console.log(`Laptop Monitor 365 running on port ${PORT}`));
