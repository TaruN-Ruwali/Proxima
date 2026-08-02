const base = document.body.dataset.assetBase || '';
const glossaryList = document.getElementById('glossary-list');
const glossarySearch = document.getElementById('glossary-search');
const factCarousel = document.getElementById('fact-carousel');
const factPrev = document.getElementById('fact-prev');
const factNext = document.getElementById('fact-next');
const chapterGrid = document.getElementById('chapter-grid');

let glossary = [];
let facts = [];
let factIndex = 0;

async function loadJSON(path) {
  try {
    const res = await fetch(`${base}assets/data/${path}`);
    return await res.json();
  } catch (e) {
    console.warn('Could not load', path, e);
    return { entries: [] };
  }
}

function renderGlossary(filter = '') {
  const q = filter.trim().toLowerCase();
  const items = glossary.filter(g => !q || g.term.toLowerCase().includes(q) || g.definition.toLowerCase().includes(q));
  if (!glossary.length) {
    glossaryList.innerHTML = `<div class="empty-state"><h4 class="serif-italic">Glossary not filled in yet</h4><p>Add entries to <code>assets/data/glossary.json</code> — they'll show up here automatically.</p></div>`;
    return;
  }
  if (!items.length) {
    glossaryList.innerHTML = `<div class="empty-state"><p>No terms match "${filter}".</p></div>`;
    return;
  }
  glossaryList.innerHTML = items.map(g => `
    <div class="glossary-term">
      <span class="id-tag">${g.id || ''}</span>
      <h4>${g.term}</h4>
      <p style="color:var(--on-surface-variant);margin:0;">${g.definition}</p>
    </div>`).join('');
}

function renderFact() {
  if (!facts.length) {
    factCarousel.innerHTML = `<div class="fact-card"><p style="margin:0;color:var(--on-surface-variant);">No field notes yet — add them to <code>assets/data/field-notes.json</code>.</p></div>`;
    return;
  }
  const f = facts[factIndex % facts.length];
  factCarousel.innerHTML = `<div class="fact-card"><p style="margin:0;">${f.fact}</p></div>`;
}

async function init() {
  const g = await loadJSON('glossary.json');
  glossary = g.entries || [];
  renderGlossary();
  glossarySearch?.addEventListener('input', () => renderGlossary(glossarySearch.value));

  const fn = await loadJSON('field-notes.json');
  facts = fn.entries || [];
  renderFact();
  factPrev?.addEventListener('click', () => { factIndex = (factIndex - 1 + facts.length) % (facts.length || 1); renderFact(); });
  factNext?.addEventListener('click', () => { factIndex = (factIndex + 1) % (facts.length || 1); renderFact(); });

  const tc = await loadJSON('theory-chapters.json');
  const chapters = tc.entries || [];
  chapterGrid.innerHTML = chapters.map((c, i) => `
    <div class="chapter-card">
      <span class="chap-num">Chapter 0${i + 1}</span>
      <h3 style="font-size:19px;margin:8px 0;">${c.title}</h3>
      <p style="color:var(--on-surface-variant);font-size:13.5px;">${c.body}</p>
    </div>`).join('');
}

init();
