// Small, dependency-free CSV engine. Handles RFC4180-style quoting
// (quoted fields, embedded commas, embedded newlines, escaped "" quotes)
// and skips '#'-prefixed comment lines, which NASA Exoplanet Archive
// exports (like the KOI cumulative table) use heavily for column docs.

export function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const n = text.length;

  const pushField = () => { row.push(field); field = ''; };
  const pushRow = () => { pushField(); rows.push(row); row = []; };

  while (i < n) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i++; continue;
      }
      field += c; i++; continue;
    }
    if (c === '"') { inQuotes = true; i++; continue; }
    if (c === ',') { pushField(); i++; continue; }
    if (c === '\r') { i++; continue; }
    if (c === '\n') { pushRow(); i++; continue; }
    field += c; i++;
  }
  if (field.length || row.length) pushRow();

  // Drop blank lines and NASA-archive '#' comment/metadata lines.
  const cleaned = rows.filter(r => !(r.length === 1 && (r[0] === '' || r[0].startsWith('#'))));
  if (!cleaned.length) return { columns: [], records: [] };

  const columns = cleaned[0].map(h => h.trim());
  const records = cleaned.slice(1)
    .filter(r => r.some(v => v !== ''))
    .map(r => {
      const obj = {};
      columns.forEach((col, idx) => { obj[col] = r[idx] !== undefined ? r[idx].trim() : ''; });
      return obj;
    });

  return { columns, records };
}

export function toCSV(columns, records) {
  const esc = (v) => {
    const s = v === undefined || v === null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.map(esc).join(',')];
  for (const rec of records) lines.push(columns.map(c => esc(rec[c])).join(','));
  return lines.join('\n');
}

export function downloadText(filename, text, mime = 'text/csv') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

// Heuristics reused by explorer.js and analysis.js so both pages agree on
// what a "disposition" or "numeric" column looks like in a real KOI-style
// dataset — no hardcoded/mock column list, just pattern matching on names.
export function guessColumn(columns, patterns) {
  const lower = columns.map(c => c.toLowerCase());
  for (const p of patterns) {
    const idx = lower.findIndex(c => c.includes(p));
    if (idx !== -1) return columns[idx];
  }
  return null;
}

export function isNumeric(value) {
  if (value === '' || value === undefined || value === null) return false;
  return !isNaN(parseFloat(value)) && isFinite(value);
}
