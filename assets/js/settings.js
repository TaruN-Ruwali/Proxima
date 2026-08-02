import { Store } from './store.js';
import { applySettings } from './shell.js';
import { toast } from './toast.js';

const s = Store.getSettings();

function bindSwitch(id, key, onVal, offVal) {
  const el = document.getElementById(id);
  if (!el) return;
  el.checked = s[key] === onVal;
  el.addEventListener('change', () => {
    Store.setSettings({ [key]: el.checked ? onVal : offVal });
    applySettings();
    toast('Preference saved.');
  });
}

bindSwitch('sw-contrast', 'contrast', 'high', 'normal');
bindSwitch('sw-transparency', 'transparency', 'reduced', 'normal');
bindSwitch('sw-motion', 'motion', 'reduced', 'full');
bindSwitch('sw-textsize', 'textSize', 'large', 'normal');
bindSwitch('sw-density', 'density', 'compact', 'comfortable');
bindSwitch('sw-kbnav', 'kbnav', 'on', 'off');

document.querySelectorAll('.theme-swatch').forEach(swatch => {
  swatch.classList.toggle('active', swatch.dataset.theme === s.theme);
  swatch.addEventListener('click', () => {
    Store.setSettings({ theme: swatch.dataset.theme });
    document.querySelectorAll('.theme-swatch').forEach(x => x.classList.toggle('active', x === swatch));
    applySettings();
    toast(`Switched to ${swatch.dataset.theme === 'dark' ? 'Deep Space' : 'Offwhite'} theme.`);
  });
});

// kbnav needs its own data attribute since it's not one of tokens.css's core axes
document.documentElement.setAttribute('data-kbnav', s.kbnav === 'on' ? 'on' : 'off');
const kbEl = document.getElementById('sw-kbnav');
if (kbEl) kbEl.addEventListener('change', () => {
  document.documentElement.setAttribute('data-kbnav', kbEl.checked ? 'on' : 'off');
});
