// kAsteria shared store — the closest thing this static site has to a
// backend. Everything lives in localStorage so the Dataset Explorer, the
// Analysis Lab and the Dashboard all see the same uploaded dataset without
// a server. No mock data is ever written here; keys only exist once a real
// user action (upload, settings change, analysis run) has happened.

const KEYS = {
  dataset: 'kasteria:dataset',      // { name, uploadedAt, columns:[], rows:[...], sizeBytes }
  settings: 'kasteria:settings',    // { theme, contrast, transparency, motion, textSize, density }
  history: 'kasteria:history',      // [{ id, name, rows, columns, at, summary }]
};

function safeGet(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    console.warn('kAsteria store: could not read', key, e);
    return fallback;
  }
}

function safeSet(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent('kasteria:store', { detail: { key, value } }));
    return true;
  } catch (e) {
    console.warn('kAsteria store: could not persist', key, '— dataset may be too large for localStorage.', e);
    return false;
  }
}

export const Store = {
  KEYS,

  getDataset() { return safeGet(KEYS.dataset, null); },
  setDataset(dataset) { return safeSet(KEYS.dataset, dataset); },
  clearDataset() { localStorage.removeItem(KEYS.dataset); window.dispatchEvent(new CustomEvent('kasteria:store', { detail: { key: KEYS.dataset, value: null } })); },

  getSettings() {
    return safeGet(KEYS.settings, {
      theme: 'dark',
      contrast: 'normal',
      transparency: 'normal',
      motion: 'full',
      textSize: 'normal',
      density: 'comfortable',
      kbnav: 'off',
    });
  },
  setSettings(patch) {
    const next = { ...this.getSettings(), ...patch };
    safeSet(KEYS.settings, next);
    return next;
  },

  getHistory() { return safeGet(KEYS.history, []); },
  pushHistory(entry) {
    const list = this.getHistory();
    list.unshift({ id: Date.now().toString(36), at: new Date().toISOString(), ...entry });
    safeSet(KEYS.history, list.slice(0, 25));
  },
  clearHistory() { localStorage.removeItem(KEYS.history); },

  on(handler) { window.addEventListener('kasteria:store', handler); },
};
