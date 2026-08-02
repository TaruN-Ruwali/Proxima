import { Store } from './store.js';

const dataset = Store.getDataset();
const history = Store.getHistory();

const recentCard = document.getElementById('recent-dataset-card');
const historyList = document.getElementById('history-list');
const emptyHistory = document.getElementById('history-empty');

if (recentCard) {
  if (dataset) {
    recentCard.innerHTML = `
      <div class="dash-tile">
        <span class="eyebrow">Active dataset</span>
        <span class="stat">${dataset.name}</span>
        <p style="color:var(--on-surface-variant);font-size:13px;margin:0;">
          ${dataset.rows.length.toLocaleString()} rows · ${dataset.columns.length} columns · loaded ${new Date(dataset.uploadedAt).toLocaleString()}
        </p>
        <div style="display:flex;gap:10px;margin-top:8px;">
          <a class="btn btn-primary btn-sm" href="analysis.html">Analyze it →</a>
          <a class="btn btn-sm" href="explorer.html">Open in Explorer</a>
        </div>
      </div>`;
  } else {
    recentCard.innerHTML = `
      <div class="empty-state" style="padding:var(--space-4) 0;">
        <h4 class="serif-italic">No active observations</h4>
        <p>Upload a dataset to begin your first astronomical analysis. Results will populate here for comparison.</p>
        <a class="btn btn-primary" href="explorer.html" style="margin-top:12px;">Initialize first analysis →</a>
      </div>`;
  }
}

if (historyList) {
  if (history.length) {
    emptyHistory.hidden = true;
    historyList.innerHTML = history.slice(0, 6).map(h => `
      <div class="history-item">
        <span>${h.summary || h.name}</span>
        <span class="eyebrow">${new Date(h.at).toLocaleDateString()}</span>
      </div>`).join('');
  } else {
    emptyHistory.hidden = false;
    historyList.innerHTML = '';
  }
}
