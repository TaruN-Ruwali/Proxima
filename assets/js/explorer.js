import { Store } from './store.js';
import { parseCSV, toCSV, downloadText, guessColumn, isNumeric } from './csv.js';
import { toast } from './toast.js';

const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('file-input');
const searchInput = document.getElementById('search-input');
const chipRow = document.getElementById('disposition-chips');
const sortSelect = document.getElementById('sort-select');
const tableWrap = document.getElementById('table-wrap');
const metricsBox = document.getElementById('validation-metrics');
const analyzeBtn = document.getElementById('analyze-btn');
const downloadBtn = document.getElementById('download-btn');
const clearBtn = document.getElementById('clear-btn');
const panel = document.getElementById('detail-panel');
const panelBody = document.getElementById('detail-panel-body');
const panelClose = document.getElementById('detail-panel-close');
const rowCountLabel = document.getElementById('row-count-label');

let dataset = Store.getDataset();
let state = { search: '', disposition: 'ALL', sortCol: null, sortDir: 1, page: 1 };
const PAGE_SIZE = 40;

function dispositionColumn(columns) {
  return guessColumn(columns, ['koi_disposition', 'disposition', 'label', 'class']);
}

function normalizeDisposition(v) {
  const u = (v || '').toString().toUpperCase();
  if (u.includes('FALSE')) return 'FALSE POSITIVE';
  if (u.includes('CONFIRM')) return 'CONFIRMED';
  if (u.includes('CANDIDATE')) return 'CANDIDATE';
  return u || 'UNLABELED';
}

function badgeFor(disp) {
  const map = { 'CONFIRMED': 'badge-confirmed', 'CANDIDATE': 'badge-candidate', 'FALSE POSITIVE': 'badge-false' };
  return map[disp] || 'badge-neutral';
}

function handleFile(file) {
  if (!file) return;
  const isCsv = /\.(csv|tsv|txt)$/i.test(file.name);
  if (!isCsv) { toast('Please drop a .csv file — other formats aren\'t parsed client-side yet.'); return; }
  const reader = new FileReader();
  reader.onload = () => {
    const { columns, records } = parseCSV(String(reader.result));
    if (!columns.length) { toast('Could not find any columns in that file.'); return; }
    dataset = {
      name: file.name,
      uploadedAt: new Date().toISOString(),
      columns,
      rows: records,
      sizeBytes: file.size,
    };
    const persisted = Store.setDataset(dataset);
    Store.pushHistory({ name: file.name, rows: records.length, columns: columns.length, summary: `Loaded ${records.length} records / ${columns.length} columns` });
    if (!persisted) toast(`Loaded ${records.length} rows in this tab (too large to persist across pages).`);
    else toast(`Loaded ${records.length} rows from ${file.name}`);
    state = { search: '', disposition: 'ALL', sortCol: null, sortDir: 1, page: 1 };
    render();
  };
  reader.readAsText(file);
}

['dragenter', 'dragover'].forEach(evt => dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.add('drag-over'); }));
['dragleave', 'drop'].forEach(evt => dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.remove('drag-over'); }));
dropzone.addEventListener('drop', (e) => handleFile(e.dataTransfer.files[0]));
dropzone.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => handleFile(fileInput.files[0]));

searchInput.addEventListener('input', () => { state.search = searchInput.value.trim().toLowerCase(); state.page = 1; render(); });
sortSelect.addEventListener('change', () => { state.sortCol = sortSelect.value || null; state.page = 1; render(); });

clearBtn.addEventListener('click', () => {
  dataset = null;
  Store.clearDataset();
  state = { search: '', disposition: 'ALL', sortCol: null, sortDir: 1, page: 1 };
  render();
  toast('Workspace cleared.');
});

downloadBtn.addEventListener('click', () => {
  if (!dataset) return;
  const filtered = getFilteredRows();
  downloadText(`kasteria-export-${Date.now()}.csv`, toCSV(dataset.columns, filtered));
});

analyzeBtn.addEventListener('click', () => { window.location.href = 'analysis.html'; });
panelClose.addEventListener('click', () => panel.classList.remove('open'));

function getFilteredRows() {
  if (!dataset) return [];
  const dispCol = dispositionColumn(dataset.columns);
  let rows = dataset.rows;
  if (state.disposition !== 'ALL' && dispCol) {
    rows = rows.filter(r => normalizeDisposition(r[dispCol]) === state.disposition);
  }
  if (state.search) {
    rows = rows.filter(r => Object.values(r).some(v => (v || '').toString().toLowerCase().includes(state.search)));
  }
  if (state.sortCol) {
    const col = state.sortCol;
    const numeric = rows.every(r => !r[col] || isNumeric(r[col]));
    rows = [...rows].sort((a, b) => {
      const av = a[col] ?? '', bv = b[col] ?? '';
      if (numeric) return (parseFloat(av) - parseFloat(bv)) * state.sortDir;
      return av.toString().localeCompare(bv.toString()) * state.sortDir;
    });
  }
  return rows;
}

function renderChips() {
  if (!dataset) { chipRow.innerHTML = ''; return; }
  const dispCol = dispositionColumn(dataset.columns);
  const options = ['ALL'];
  if (dispCol) {
    const set = new Set(dataset.rows.map(r => normalizeDisposition(r[dispCol])));
    options.push(...Array.from(set));
  }
  chipRow.innerHTML = options.map(o => `<button class="chip${state.disposition === o ? ' active' : ''}" data-val="${o}">${o}</button>`).join('');
  chipRow.querySelectorAll('.chip').forEach(btn => btn.addEventListener('click', () => {
    state.disposition = btn.dataset.val; state.page = 1; render();
  }));
}

function renderSortOptions() {
  if (!dataset) { sortSelect.innerHTML = ''; return; }
  sortSelect.innerHTML = `<option value="">CHRONOLOGICAL (upload order)</option>` +
    dataset.columns.map(c => `<option value="${c}">${c}</option>`).join('');
  sortSelect.value = state.sortCol || '';
}

function renderMetrics() {
  if (!dataset) {
    metricsBox.innerHTML = `
      <div class="metric-row"><span>Health score</span><b>—</b></div>
      <div class="metric-row"><span>Rows</span><b>0</b></div>
      <div class="metric-row"><span>Columns</span><b>0</b></div>
      <div class="metric-row"><span>Missing values</span><b>0</b></div>`;
    return;
  }
  const totalCells = dataset.rows.length * dataset.columns.length;
  let missing = 0;
  dataset.rows.forEach(r => dataset.columns.forEach(c => { if (!r[c]) missing++; }));
  const health = totalCells ? Math.round(100 * (1 - missing / totalCells)) : 0;
  metricsBox.innerHTML = `
    <div class="metric-row"><span>Health score</span><b>${health}%</b></div>
    <div class="metric-row"><span>Rows</span><b>${dataset.rows.length.toLocaleString()}</b></div>
    <div class="metric-row"><span>Columns</span><b>${dataset.columns.length}</b></div>
    <div class="metric-row"><span>Missing values</span><b>${missing.toLocaleString()}</b></div>`;
}

function showDetail(row) {
  panelBody.innerHTML = Object.entries(row).map(([k, v]) => `
    <div class="detail-field"><span class="eyebrow">${k}</span><span>${v || '—'}</span></div>
  `).join('');
  panel.classList.add('open');
}

function render() {
  renderChips();
  renderSortOptions();
  renderMetrics();
  analyzeBtn.disabled = !dataset;
  downloadBtn.disabled = !dataset;

  if (!dataset) {
    tableWrap.innerHTML = `
      <div class="table-empty">
        <div class="empty-ic"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 6a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/></svg></div>
        <h4 class="serif-italic">Archive empty</h4>
        <p>Your uploaded dataset will appear here. Drag a Kepler / TESS KOI CSV into the ingestion zone above, or click it to browse.</p>
      </div>`;
    rowCountLabel.textContent = '';
    return;
  }

  const rows = getFilteredRows();
  const start = (state.page - 1) * PAGE_SIZE;
  const pageRows = rows.slice(start, start + PAGE_SIZE);
  const dispCol = dispositionColumn(dataset.columns);
  const cols = dataset.columns.slice(0, 8); // keep table readable; full record shown in detail panel

  rowCountLabel.textContent = `${rows.length.toLocaleString()} of ${dataset.rows.length.toLocaleString()} rows`;

  tableWrap.innerHTML = `
    <table class="data-table">
      <thead><tr>${cols.map(c => `<th data-col="${c}">${c}${state.sortCol === c ? (state.sortDir === 1 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead>
      <tbody>${pageRows.map((r, i) => `<tr data-idx="${start + i}">${cols.map(c => {
        if (c === dispCol) {
          const d = normalizeDisposition(r[c]);
          return `<td><span class="badge ${badgeFor(d)}">${d}</span></td>`;
        }
        return `<td>${r[c] ?? ''}</td>`;
      }).join('')}</tr>`).join('')}</tbody>
    </table>
    ${rows.length > PAGE_SIZE ? `<div class="pager">
      <button class="btn btn-sm" id="prev-page" ${state.page === 1 ? 'disabled' : ''}>← Prev</button>
      <span class="eyebrow">Page ${state.page} of ${Math.ceil(rows.length / PAGE_SIZE)}</span>
      <button class="btn btn-sm" id="next-page" ${start + PAGE_SIZE >= rows.length ? 'disabled' : ''}>Next →</button>
    </div>` : ''}
  `;

  tableWrap.querySelectorAll('th[data-col]').forEach(th => th.addEventListener('click', () => {
    const c = th.dataset.col;
    if (state.sortCol === c) state.sortDir *= -1; else { state.sortCol = c; state.sortDir = 1; }
    render();
  }));
  tableWrap.querySelectorAll('tbody tr').forEach(tr => tr.addEventListener('click', () => showDetail(rows[+tr.dataset.idx - start])));
  document.getElementById('prev-page')?.addEventListener('click', () => { state.page--; render(); });
  document.getElementById('next-page')?.addEventListener('click', () => { state.page++; render(); });
}

render();
