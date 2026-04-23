let chart;
function fmt(v, suffix='') { return (v === null || v === undefined) ? '-' : `${Number(v).toFixed(1)}${suffix}`; }
async function loadDashboard() {
  const res = await fetch('/api/summary');
  const data = await res.json();
  if (!data.device) return;
  document.getElementById('computerName').textContent = data.device.computer_name || '-';
  document.getElementById('lastSeen').textContent = `Last seen: ${new Date(data.device.last_seen).toLocaleString()}`;
  document.getElementById('cpu').textContent = fmt(data.latest?.cpu_percent, '%');
  document.getElementById('ram').textContent = fmt(data.latest?.ram_used_percent, '%');
  document.getElementById('disk').textContent = fmt(data.latest?.disk_free_gb, ' GB');

  drawChart(data.history || []);
  renderAlerts(data.alerts || []);
  if (data.latest?.id) loadSnapshot(data.latest.id);
}
function drawChart(history) {
  const labels = history.map(h => new Date(h.created_at).toLocaleTimeString());
  const cpu = history.map(h => h.cpu_percent);
  const ram = history.map(h => h.ram_used_percent);
  const disk = history.map(h => h.disk_free_gb);
  const ctx = document.getElementById('historyChart');
  if (chart) chart.destroy();
  chart = new Chart(ctx, { type: 'line', data: { labels, datasets: [
    { label:'CPU %', data: cpu }, { label:'RAM %', data: ram }, { label:'Disk Free GB', data: disk }
  ]}, options: { responsive:true, scales:{ y:{ beginAtZero:true } } } });
}
function renderAlerts(alerts) {
  const el = document.getElementById('alerts');
  if (!alerts.length) { el.innerHTML = '<p class="muted">No alerts yet.</p>'; return; }
  el.innerHTML = alerts.map(a => `<div class="alert ${a.severity} ${a.is_resolved ? 'resolved':''}">
    <strong>${a.title}</strong><br><span>${a.message}</span><br>
    <small class="muted">${a.severity.toUpperCase()} • ${new Date(a.created_at).toLocaleString()}</small>
    ${!a.is_resolved ? `<br><button onclick="resolveAlert(${a.id})">Mark resolved</button>` : ''}
  </div>`).join('');
}
async function resolveAlert(id) { await fetch(`/api/alerts/${id}/resolve`, { method:'POST' }); loadDashboard(); }
async function loadSnapshot(id) {
  const res = await fetch(`/api/snapshot/${id}`);
  const data = await res.json();
  const p = data.processes.slice(0, 10).map(x => `<tr><td>${x.name}</td><td>${x.pid||''}</td><td>${Number(x.memory_mb||0).toFixed(0)}</td><td>${Number(x.cpu||0).toFixed(1)}</td></tr>`).join('');
  const s = data.startup.slice(0, 15).map(x => `<tr><td>${x.name}</td><td>${x.location||''}</td></tr>`).join('');
  document.getElementById('snapshotDetails').innerHTML = `
    <h3>Top Processes</h3><table class="table"><tr><th>Name</th><th>PID</th><th>RAM MB</th><th>CPU Time</th></tr>${p}</table>
    <h3>Startup Apps</h3><table class="table"><tr><th>Name</th><th>Location</th></tr>${s}</table>`;
}
loadDashboard();
setInterval(loadDashboard, 60000);
