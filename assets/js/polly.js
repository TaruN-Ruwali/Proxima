// Polly's floating chat widget. Included on every page (landing + app).
// Knowledge lives entirely in assets/data/polly-knowledge.json so growing
// Polly's expertise never requires touching this script.

let KB = null;

async function loadKB() {
  if (KB) return KB;
  const base = document.body.dataset.assetBase || '';
  const res = await fetch(`${base}assets/data/polly-knowledge.json`);
  KB = await res.json();
  return KB;
}

function scoreTopic(topic, query) {
  const q = query.toLowerCase();
  let score = 0;
  for (const kw of topic.keywords) {
    if (q.includes(kw)) score += kw.split(' ').length + 1; // reward longer/more specific phrases
  }
  return score;
}

function answer(kb, query) {
  let best = null, bestScore = 0;
  for (const topic of kb.topics) {
    const s = scoreTopic(topic, query);
    if (s > bestScore) { bestScore = s; best = topic; }
  }
  return bestScore > 0 ? best.answer : kb.fallback;
}

function bubble(role, text) {
  const div = document.createElement('div');
  div.className = `polly-msg polly-msg-${role}`;
  div.textContent = text;
  return div;
}

export async function mountPolly() {
  if (document.getElementById('polly-widget')) return;
  const base = document.body.dataset.assetBase || '';

  const wrap = document.createElement('div');
  wrap.id = 'polly-widget';
  wrap.innerHTML = `
    <button id="polly-fab" aria-label="Chat with Polly">
      <img src="${base}assets/img/mascot.png" alt="Polly">
    </button>
    <div id="polly-panel" class="polly-panel" hidden>
      <div class="polly-panel-head">
        <img src="${base}assets/img/mascot.png" alt="Polly">
        <div><strong>Polly</strong><span>Mission guide</span></div>
        <button id="polly-close" aria-label="Close">&times;</button>
      </div>
      <div class="polly-thread" id="polly-thread"></div>
      <div class="polly-suggest" id="polly-suggest"></div>
      <form id="polly-form" class="polly-form">
        <input id="polly-input" class="input" placeholder="Ask Polly about Kepler, XAI, KOIs…" autocomplete="off">
        <button class="btn btn-gold btn-sm" type="submit">Ask</button>
      </form>
    </div>`;
  document.body.appendChild(wrap);

  const panel = document.getElementById('polly-panel');
  const thread = document.getElementById('polly-thread');
  const suggestBox = document.getElementById('polly-suggest');
  const form = document.getElementById('polly-form');
  const input = document.getElementById('polly-input');

  const kb = await loadKB();
  thread.appendChild(bubble('bot', kb.greeting));
  const suggestions = ['How does kAsteria work?', 'What is a false positive?', 'How do I upload a dataset?'];
  suggestBox.innerHTML = suggestions.map(s => `<button class="chip">${s}</button>`).join('');
  suggestBox.querySelectorAll('.chip').forEach(chip => chip.addEventListener('click', () => ask(chip.textContent)));

  function ask(q) {
    if (!q.trim()) return;
    thread.appendChild(bubble('user', q));
    const reply = answer(kb, q);
    setTimeout(() => {
      thread.appendChild(bubble('bot', reply));
      thread.scrollTop = thread.scrollHeight;
    }, 260);
    thread.scrollTop = thread.scrollHeight;
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); ask(input.value); input.value = ''; });
  document.getElementById('polly-fab').addEventListener('click', () => { panel.hidden = !panel.hidden; if (!panel.hidden) input.focus(); });
  document.getElementById('polly-close').addEventListener('click', () => { panel.hidden = true; });
}
