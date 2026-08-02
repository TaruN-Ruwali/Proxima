import { Store } from './store.js';
import { guessColumn, isNumeric, downloadText } from './csv.js';
import { toast } from './toast.js';

const emptyState = document.getElementById('analysis-empty');
const results = document.getElementById('analysis-results');
const dispBars = document.getElementById('disposition-bars');
const numericGrid = document.getElementById('numeric-stats-grid');
const metaBox = document.getElementById('analysis-meta');
const reportBtn = document.getElementById('download-report-btn');
const goExplorerBtn = document.getElementById('go-explorer-btn');

const dataset = Store.getDataset();

function normalizeDisposition(v) {
  const u = (v || '').toString().toUpperCase();
  if (u.includes('FALSE')) return 'FALSE POSITIVE';
  if (u.includes('CONFIRM')) return 'CONFIRMED';
  if (u.includes('CANDIDATE')) return 'CANDIDATE';
  return 'UNLABELED';
}

function numericColumns(columns, rows) {
  return columns.filter(c => {
    const sample = rows.slice(0, 50).map(r => r[c]).filter(v => v !== '');
    return sample.length && sample.every(v => isNumeric(v));
  });
}

function computeStats(col, rows) {
  const values = rows.map(r => parseFloat(r[col])).filter(v => !isNaN(v));
  if (!values.length) return null;
  const sum = values.reduce((a, b) => a + b, 0);
  return {
    min: Math.min(...values),
    max: Math.max(...values),
    mean: sum / values.length,
    count: values.length,
  };
}

function fmt(n) {
  if (Math.abs(n) >= 1000) return n.toLocaleString(undefined, { maximumFractionDigits: 1 });
  return Number(n.toPrecision(4)).toString();
}

function render() {
  if (!dataset) {
    emptyState.hidden = false;
    results.hidden = true;
    return;
  }
  emptyState.hidden = true;
  results.hidden = false;

  const { columns, rows, name, uploadedAt } = dataset;
  metaBox.innerHTML = `
    <div class="metric-row"><span>Source file</span><b>${name}</b></div>
    <div class="metric-row"><span>Rows analyzed</span><b>${rows.length.toLocaleString()}</b></div>
    <div class="metric-row"><span>Columns</span><b>${columns.length}</b></div>
    <div class="metric-row"><span>Loaded</span><b>${new Date(uploadedAt).toLocaleString()}</b></div>`;

  const dispCol = guessColumn(columns, ['koi_disposition', 'disposition', 'label', 'class']);
  if (dispCol) {
    const counts = {};
    rows.forEach(r => { const d = normalizeDisposition(r[dispCol]); counts[d] = (counts[d] || 0) + 1; });
    const max = Math.max(...Object.values(counts));
    dispBars.innerHTML = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `
      <div class="stat-bar-row">
        <span class="label">${k}</span>
        <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${(v / max) * 100}%"></div></div>
        <span class="val">${v.toLocaleString()}</span>
      </div>`).join('');
  } else {
    dispBars.innerHTML = `<p style="color:var(--on-surface-variant);font-size:13px;">No disposition-like column detected in this file, so no breakdown to show — the raw table is still available in the Explorer.</p>`;
  }

  const numCols = numericColumns(columns, rows).slice(0, 6);
  numericGrid.innerHTML = numCols.length ? numCols.map(c => {
    const s = computeStats(c, rows);
    if (!s) return '';
    return `<div class="numeric-stat-card">
      <div class="name">${c}</div>
      <div class="row"><span>Min</span><b>${fmt(s.min)}</b></div>
      <div class="row"><span>Mean</span><b>${fmt(s.mean)}</b></div>
      <div class="row"><span>Max</span><b>${fmt(s.max)}</b></div>
    </div>`;
  }).join('') : `<p style="color:var(--on-surface-variant);font-size:13px;">No numeric columns detected.</p>`;

  reportBtn.onclick = () => {
    const report = {
      generatedAt: new Date().toISOString(),
      source: name,
      rows: rows.length,
      columns,
      dispositionBreakdown: dispCol ? Object.fromEntries(
        Object.entries(rows.reduce((acc, r) => { const d = normalizeDisposition(r[dispCol]); acc[d] = (acc[d] || 0) + 1; return acc; }, {}))
      ) : null,
      numericSummary: Object.fromEntries(numCols.map(c => [c, computeStats(c, rows)])),
    };
    downloadText(`kasteria-analysis-${Date.now()}.json`, JSON.stringify(report, null, 2), 'application/json');
    toast('Report downloaded.');
  };
}

goExplorerBtn?.addEventListener('click', () => { window.location.href = 'explorer.html'; });
render();
