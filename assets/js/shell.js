import { Store } from './store.js';

const NAV = [
  { id: 'dashboard', label: 'Dashboard', href: 'dashboard.html', ic: 'grid' },
  { id: 'explorer', label: 'Dataset Explorer', href: 'explorer.html', ic: 'folder' },
  { id: 'analysis', label: 'Analysis Lab', href: 'analysis.html', ic: 'activity' },
  { id: 'education', label: 'Education Notebook', href: 'education.html', ic: 'book' },
  { id: 'about', label: 'About Us', href: 'about.html', ic: 'info' },
];

const ICONS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  folder: '<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6z"/>',
  activity: '<polyline points="2 14 8 14 10 20 14 4 16 14 22 14"/>',
  book: '<path d="M4 4h9a3 3 0 0 1 3 3v13a2.5 2.5 0 0 0-2.5-2.5H4z"/><path d="M20 4h-9a3 3 0 0 0-3 3v13a2.5 2.5 0 0 1 2.5-2.5H20z"/>',
  info: '<circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="16.5"/><circle cx="12" cy="7.5" r=".6" fill="currentColor" stroke="none"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 0 1-4 0v-.09A1.7 1.7 0 0 0 9 19.36a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.64 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 0 1 0-4h.09A1.7 1.7 0 0 0 4.64 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.64a1.7 1.7 0 0 0 1-1.55V3a2 2 0 0 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.36 9a1.7 1.7 0 0 0 1.55 1H21a2 2 0 0 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/>',
  code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
  sun: '<circle cx="12" cy="12" r="5"/><path d="M12 1v3M12 20v3M4.2 4.2l2 2M17.8 17.8l2 2M1 12h3M20 12h3M4.2 19.8l2-2M17.8 6.2l2-2"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>',
};

function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
}

export function applySettings() {
  const s = Store.getSettings();
  const html = document.documentElement;
  html.setAttribute('data-theme', s.theme);
  html.setAttribute('data-contrast', s.contrast === 'high' ? 'high' : 'normal');
  html.setAttribute('data-transparency', s.transparency === 'reduced' ? 'reduced' : 'normal');
  html.setAttribute('data-motion', s.motion === 'reduced' ? 'reduced' : 'full');
  html.setAttribute('data-text', s.textSize === 'large' ? 'large' : 'normal');
  html.setAttribute('data-density', s.density === 'compact' ? 'compact' : 'comfortable');
  return s;
}

export function mountShell(activePage) {
  const s = applySettings();

  const sidebarRoot = document.getElementById('app-sidebar-root');
  if (sidebarRoot) {
    sidebarRoot.innerHTML = `
    <aside class="icon-rail">
      <a href="../index.html"><img class="rail-logo" src="../assets/img/logo.png" alt="kAsteria"></a>
      <nav>
        ${NAV.map(item => `
          <a class="rail-btn${item.id === activePage ? ' active' : ''}" href="${item.href}" aria-label="${item.label}">
            ${icon(item.ic)}<span class="rail-tip">${item.label}</span>
          </a>`).join('')}
      </nav>
      <div class="rail-divider"></div>
      <div class="rail-foot">
        <button class="rail-btn" id="rail-theme" aria-label="Toggle theme">${icon(s.theme === 'dark' ? 'sun' : 'moon')}<span class="rail-tip">Toggle theme</span></button>
        <a class="rail-btn${activePage === 'settings' ? ' active' : ''}" href="settings.html" aria-label="Settings">${icon('gear')}<span class="rail-tip">Settings</span></a>
        <a class="rail-btn" href="https://github.com" target="_blank" rel="noopener" aria-label="Source code">${icon('code')}<span class="rail-tip">Source</span></a>
      </div>
    </aside>`;

    document.getElementById('rail-theme').addEventListener('click', (e) => {
      const cur = Store.getSettings().theme;
      Store.setSettings({ theme: cur === 'dark' ? 'light' : 'dark' });
      const next = applySettings();
      e.currentTarget.innerHTML = `${icon(next.theme === 'dark' ? 'sun' : 'moon')}<span class="rail-tip">Toggle theme</span>`;
    });
  }

  const footerRoot = document.getElementById('app-footer-root');
  if (footerRoot) {
    footerRoot.innerHTML = `
    <footer class="app-footer">
      <div class="foot-grid">
        <div>
          <span class="serif-italic" style="font-size:18px;">kAsteria</span>
          <p style="color:var(--on-surface-variant);font-size:12.5px;max-width:360px;margin-top:8px;">
            An open, explainable AI research console for classifying Kepler Objects of Interest. Built by Vishwajith S. &amp; Aditya Mohapatra.
          </p>
        </div>
        <div style="display:flex;gap:28px;flex-wrap:wrap;">
          <a href="about.html">About</a>
          <a href="education.html">Education</a>
          <a href="https://github.com" target="_blank" rel="noopener">GitHub ↗</a>
          <a href="../index.html">Landing page</a>
        </div>
      </div>
    </footer>`;
  }

  Store.on(() => applySettings());
}
