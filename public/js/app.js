// public/js/app.js

// ── STATE ─────────────────────────────────────────────────────────────────
let state = {
  workspace: null,       // { code, name }
  managerUnlocked: false,
  currentFilter: 'all',
  votedIds: new Set(),   // track upvoted IDs this session
  feedback: [],
  analytics: null,
  actions: [],
  pollingTimer: null,
};

// ── INIT ──────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  renderFeed();
  renderActions();

  // Restore workspace from sessionStorage
  const saved = sessionStorage.getItem('opendesk_ws');
  if (saved) {
    try { joinWorkspaceFromSaved(JSON.parse(saved)); } catch {}
  }
});

// ── WORKSPACE ─────────────────────────────────────────────────────────────
async function createWorkspace() {
  const name = document.getElementById('wsName').value.trim();
  const pass = document.getElementById('wsPass').value.trim();
  if (!name) return showToast('Enter a workspace name', true);
  if (pass.length < 6) return showToast('Passcode must be at least 6 characters', true);

  try {
    const ws = await API.createWorkspace(name, pass);
    setActiveWorkspace(ws);
    closeModal('createModal');
    document.getElementById('wsName').value = '';
    document.getElementById('wsPass').value = '';

    // Show invite code
    document.getElementById('tokenValue').textContent = ws.code;
    document.getElementById('tokenModal').querySelector('.modal-title').textContent = 'Workspace created! 🎉';
    document.getElementById('tokenModal').querySelector('.modal-sub').innerHTML =
      `Share this invite code with your team. Manager passcode: <strong style="color:var(--accent)">${pass}</strong> — keep it safe, not shown again.`;
    document.getElementById('tokenModal').querySelector('.token-hint').textContent = 'Workspace invite code';
    openModal('tokenModal');

    loadFeedback();
    updateStats();
  } catch (err) {
    showToast(err.message, true);
  }
}

async function joinWorkspace() {
  const code = document.getElementById('joinCode').value.trim().toUpperCase();
  if (!code) return showToast('Enter an invite code', true);
  try {
    const ws = await API.getWorkspace(code);
    setActiveWorkspace(ws);
    closeModal('joinModal');
    document.getElementById('joinCode').value = '';
    showToast('Joined workspace: ' + ws.name);
    loadFeedback();
    updateStats();
  } catch (err) {
    showToast(err.message || 'Workspace not found', true);
  }
}

function joinWorkspaceFromSaved(ws) {
  setActiveWorkspace(ws);
  loadFeedback();
  updateStats();
}

function setActiveWorkspace(ws) {
  state.workspace = ws;
  sessionStorage.setItem('opendesk_ws', JSON.stringify(ws));

  document.getElementById('wsNameDisplay').textContent = ws.name;
  document.getElementById('wsBadge').classList.add('visible');
  document.getElementById('wsInfoBadge').classList.add('visible');
  document.getElementById('wsInfoName').textContent = ws.name;
  document.getElementById('wsInfoCode').textContent  = ws.code;

  // Start polling for live updates every 30s
  clearInterval(state.pollingTimer);
  state.pollingTimer = setInterval(() => {
    loadFeedback(false);
    if (state.managerUnlocked) loadAnalytics(false);
  }, 30000);
}

// ── FEEDBACK ──────────────────────────────────────────────────────────────
async function loadFeedback(showSpinner = true) {
  if (!state.workspace) return;
  const params = {};
  if (state.currentFilter !== 'all') params.filter = state.currentFilter;
  const search = document.getElementById('searchInput')?.value.trim();
  if (search) params.search = search;

  try {
    const items = await API.getFeedback(state.workspace.code, params);
    state.feedback = items;
    renderFeed();
    renderThemes();
    updateStats();
  } catch (err) {
    if (showSpinner) showToast('Failed to load feedback', true);
  }
}

function renderFeed() {
  const list = document.getElementById('feedbackList');
  if (!list) return;

  if (!state.workspace) {
    list.innerHTML = `<div class="empty-state"><div class="icon">🏢</div><p>Join or create a workspace to see feedback</p></div>`;
    return;
  }

  const items = state.feedback;
  if (!items.length) {
    list.innerHTML = `<div class="empty-state"><div class="icon">📭</div><p>No submissions yet. Be the first!</p></div>`;
    return;
  }

  list.innerHTML = items.map(f => {
    const voted = state.votedIds.has(f._id);
    const timeAgo = relativeTime(f.createdAt);
    const catClass = 'tag-' + f.category;
    const sentClass = 'badge-' + f.sentiment;
    const sentEmoji = f.sentiment === 'positive' ? '😊' : f.sentiment === 'negative' ? '⚠️' : '💬';
    return `
    <div class="card ${f.sentiment}" style="animation-delay:${Math.random()*0.2}s">
      <div class="card-top">
        <div class="card-meta">
          <span class="token-id">${escHtml(f.tokenPrefix)}</span>
          <span class="category-tag ${catClass}">${f.category}</span>
          <span class="sentiment-badge ${sentClass}">${sentEmoji} ${f.sentiment}</span>
        </div>
      </div>
      <div class="card-body">${escHtml(f.text)}</div>
      <div class="card-footer">
        <div class="card-footer-left">
          <span class="card-time">${timeAgo}</span>
        </div>
        <button class="upvote-btn ${voted ? 'voted' : ''}"
          onclick="upvote('${f._id}', this)">
          ▲ <span class="upvote-count">${f.upvotes}</span>
        </button>
      </div>
    </div>`;
  }).join('');
}

async function submitFeedback() {
  const text = document.getElementById('feedText').value.trim();
  const cat  = document.getElementById('feedCategory').value;
  if (!text) return showToast('Please write something first!', true);
  if (text.length < 10) return showToast('Feedback is too short. Be more specific!', true);
  if (!state.workspace) return showToast('Join a workspace first', true);

  const btn = document.querySelector('[onclick="submitFeedback()"]');
  btn.textContent = 'Submitting…';
  btn.disabled = true;

  try {
    const res = await API.submitFeedback(state.workspace.code, text, cat);
    document.getElementById('feedText').value = '';
    updateCharCount();

    // Show one-time token
    document.getElementById('tokenValue').textContent = res.token;
    document.getElementById('tokenModal').querySelector('.modal-title').textContent = 'Feedback submitted 🎉';
    document.getElementById('tokenModal').querySelector('.modal-sub').innerHTML =
      'Posted anonymously. <strong>Save your token</strong> — use it to delete your submission. We cannot recover it.';
    document.getElementById('tokenModal').querySelector('.token-hint').textContent = 'Your anonymous identity token';
    openModal('tokenModal');

    await loadFeedback();
    if (state.managerUnlocked) await loadAnalytics();
  } catch (err) {
    showToast(err.message, true);
  } finally {
    btn.textContent = 'Submit Anonymously →';
    btn.disabled = false;
  }
}

async function deleteByToken() {
  const token = document.getElementById('deleteToken').value.trim();
  if (!token) return showToast('Enter a token first', true);
  try {
    await API.deleteByToken(token);
    document.getElementById('deleteToken').value = '';
    showToast('Submission deleted successfully.');
    await loadFeedback();
    if (state.managerUnlocked) await loadAnalytics();
  } catch (err) {
    showToast(err.message || 'Token not found.', true);
  }
}

async function upvote(id, btn) {
  if (!state.workspace) return;
  const voted = state.votedIds.has(id);
  const delta = voted ? -1 : 1;
  try {
    const res = await API.upvote(state.workspace.code, id, delta);
    btn.querySelector('.upvote-count').textContent = res.upvotes;
    voted ? state.votedIds.delete(id) : state.votedIds.add(id);
    btn.classList.toggle('voted', !voted);
  } catch {}
}

// ── FILTER + SEARCH ───────────────────────────────────────────────────────
function filterCards(filter, btn) {
  state.currentFilter = filter;
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  loadFeedback();
}

// ── MANAGER ───────────────────────────────────────────────────────────────
async function unlockManager() {
  const code  = state.workspace?.code;
  const input = document.getElementById('passcodeInput').value;
  if (!code) return showToast('Join a workspace first', true);
  try {
    await API.authWorkspace(code, input);
    state.managerUnlocked = true;
    document.getElementById('lockOverlay').style.display = 'none';
    document.getElementById('managerContent').style.display = 'block';
    await loadAnalytics();
    await loadManagerFeed();
    await loadActions();
    showToast('Dashboard unlocked ✓');
  } catch (err) {
    showToast(err.message || 'Incorrect passcode.', true);
    document.getElementById('passcodeInput').value = '';
  }
}

async function loadAnalytics(redrawChart = true) {
  if (!state.workspace) return;
  try {
    const data = await API.getAnalytics(state.workspace.code);
    state.analytics = data;
    renderAnalytics(data);
    if (redrawChart) setTimeout(() => drawTrendChart(data.weekly), 100);
  } catch {}
}

function renderAnalytics(data) {
  const total = data.total || 1;
  const { positive = 0, neutral = 0, negative = 0 } = data.sentiment;

  // Stats bar
  document.getElementById('stat-total').textContent = data.total;
  const posPct = Math.round((positive / total) * 100);
  document.getElementById('stat-pos').textContent = posPct + '%';

  // Sentiment bars (employee view)
  setBar('pos', positive, total);
  setBar('neu', neutral,  total);
  setBar('neg', negative, total);

  // Health score ring
  const score = data.healthScore;
  document.getElementById('healthScore').textContent = score;
  const circ = 201;
  const offset = circ - (circ * score / 100);
  document.getElementById('healthArc').setAttribute('stroke-dashoffset', offset);
  const label = score >= 70 ? 'Above average' : score >= 50 ? 'Average' : 'Below average';
  document.getElementById('healthLabel').textContent = label;

  // Themes: use category counts
  renderThemesFromData(data.categories);
}

function setBar(key, count, total) {
  const pct = total ? Math.round((count / total) * 100) : 0;
  const bar = document.getElementById('bar-' + key);
  const lbl = document.getElementById('pct-' + key);
  if (bar) bar.style.width = pct + '%';
  if (lbl) lbl.textContent = pct + '%';
}

function renderThemes() {
  // Client-side: derive from loaded feedback
  const counts = {};
  state.feedback.forEach(f => { counts[f.category] = (counts[f.category] || 0) + 1; });
  const cats = Object.entries(counts).sort((a,b) => b[1]-a[1]);
  renderThemeItems(cats);
}

function renderThemesFromData(categories) {
  const cats = categories.map(c => [c._id, c.count]).sort((a,b) => b[1]-a[1]);
  renderThemeItems(cats);
}

const CAT_COLORS = { culture:'#a78bfa', management:'#fbbf24', tools:'#38bdf8', process:'#00e5a0', other:'#ff6b6b' };

function renderThemeItems(cats) {
  const list = document.getElementById('themeList');
  if (!list) return;
  if (!cats.length) { list.innerHTML = '<p style="font-size:0.75rem;color:var(--muted)">No data yet</p>'; return; }
  list.innerHTML = cats.map(([name, count]) => `
    <div class="theme-item">
      <span class="theme-name">
        <span class="theme-dot" style="background:${CAT_COLORS[name] || '#fff'}"></span>
        ${name}
      </span>
      <span class="theme-count">${count}</span>
    </div>`).join('');
}

async function loadManagerFeed() {
  if (!state.workspace) return;
  try {
    const items = await API.getFeedback(state.workspace.code);
    const list = document.getElementById('managerFeedList');
    if (!list) return;
    list.innerHTML = items.map(f => {
      const sentClass = 'badge-' + f.sentiment;
      const catClass  = 'tag-' + f.category;
      const sentEmoji = f.sentiment === 'positive' ? '😊' : f.sentiment === 'negative' ? '⚠️' : '💬';
      return `
      <div class="card ${f.sentiment}">
        <div class="card-top">
          <div class="card-meta">
            <span class="token-id">${escHtml(f.tokenPrefix)}</span>
            <span class="category-tag ${catClass}">${f.category}</span>
            <span class="sentiment-badge ${sentClass}">${sentEmoji} ${f.sentiment}</span>
          </div>
        </div>
        <div class="card-body">${escHtml(f.text)}</div>
        <div class="card-footer">
          <span class="card-time">${relativeTime(f.createdAt)}</span>
          <span style="font-size:0.7rem;color:var(--muted)">▲ ${f.upvotes} upvotes</span>
        </div>
      </div>`;
    }).join('') || '<div class="empty-state"><div class="icon">📭</div><p>No submissions yet</p></div>';
  } catch {}
}

// ── TREND CHART ───────────────────────────────────────────────────────────
function drawTrendChart(weeklyData) {
  const canvas = document.getElementById('trendChart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.offsetWidth * dpr;
  const H = canvas.offsetHeight * dpr;
  canvas.width = W; canvas.height = H;
  ctx.scale(dpr, dpr);
  const w = canvas.offsetWidth, h = canvas.offsetHeight;

  ctx.clearRect(0, 0, w, h);

  // Build 7-day labels
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    days.push({ label: d.toLocaleDateString('en',{weekday:'short'}), key: d.toISOString().slice(0,10) });
  }

  const counts = {};
  (weeklyData || []).forEach(d => { counts[d._id] = d.count; });
  const vals = days.map(d => counts[d.key] || 0);
  const labels = days.map(d => d.label);

  const pad = { top:12, bottom:24, left:4, right:4 };
  const maxVal = Math.max(...vals, 1);
  const xs = labels.map((_, i) => pad.left + i * ((w - pad.left - pad.right) / (labels.length - 1)));
  const ys = vals.map(v => h - pad.bottom - ((v / maxVal) * (h - pad.top - pad.bottom)));

  // Gradient fill
  const grad = ctx.createLinearGradient(0, pad.top, 0, h - pad.bottom);
  grad.addColorStop(0, 'rgba(0,229,160,0.18)');
  grad.addColorStop(1, 'rgba(0,229,160,0)');

  ctx.beginPath();
  ctx.moveTo(xs[0], h - pad.bottom);
  xs.forEach((x, i) => ctx.lineTo(x, ys[i]));
  ctx.lineTo(xs[xs.length - 1], h - pad.bottom);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.beginPath();
  ctx.strokeStyle = '#00e5a0';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  xs.forEach((x, i) => i === 0 ? ctx.moveTo(x, ys[i]) : ctx.lineTo(x, ys[i]));
  ctx.stroke();

  xs.forEach((x, i) => {
    ctx.beginPath();
    ctx.arc(x, ys[i], 3, 0, Math.PI * 2);
    ctx.fillStyle = i === xs.length - 1 ? '#fff' : '#00e5a0';
    ctx.fill();
    ctx.fillStyle = 'rgba(102,102,128,0.9)';
    ctx.font = '9px DM Mono, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(labels[i], x, h - 8);
  });
}

// ── ACTION ITEMS ──────────────────────────────────────────────────────────
async function loadActions() {
  if (!state.workspace) return;
  try {
    state.actions = await API.getActions(state.workspace.code);
    renderActions();
    document.getElementById('stat-actions').textContent = state.actions.filter(a => !a.done).length;
  } catch {}
}

function renderActions() {
  const list = document.getElementById('actionList');
  if (!list) return;
  if (!state.actions.length) {
    list.innerHTML = '<p style="font-size:0.75rem;color:var(--muted)">No action items yet.</p>';
    return;
  }
  const urgencyColor = { high: 'var(--warn)', medium: '#fbbf24', low: 'var(--muted)' };
  list.innerHTML = state.actions.map(a => `
    <div class="action-item ${a.done ? 'done' : ''}">
      <button class="action-check" onclick="toggleAction('${a._id}')">
        ${a.done ? '✓' : ''}
      </button>
      <span style="flex:1">${escHtml(a.text)}</span>
      <span style="font-size:0.62rem;color:${urgencyColor[a.urgency]||'var(--muted)'};text-transform:uppercase;letter-spacing:0.05em">${a.urgency}</span>
      <button onclick="deleteAction('${a._id}')" style="background:none;border:none;color:var(--muted);cursor:pointer;font-size:0.8rem;padding:0 4px" title="Remove">✕</button>
    </div>`).join('');
}

async function addAction() {
  if (!state.workspace) return showToast('Join a workspace first', true);
  const text    = prompt('New action item:');
  if (!text?.trim()) return;
  const urgency = prompt('Urgency? (high / medium / low)', 'medium') || 'medium';
  try {
    const item = await API.addAction(state.workspace.code, text.trim(), urgency.trim());
    state.actions.unshift(item);
    renderActions();
  } catch (err) {
    showToast(err.message, true);
  }
}

async function toggleAction(id) {
  try {
    const updated = await API.toggleAction(id);
    const idx = state.actions.findIndex(a => a._id === id);
    if (idx >= 0) state.actions[idx] = updated;
    renderActions();
    document.getElementById('stat-actions').textContent = state.actions.filter(a => !a.done).length;
  } catch {}
}

async function deleteAction(id) {
  try {
    await API.deleteAction(id);
    state.actions = state.actions.filter(a => a._id !== id);
    renderActions();
  } catch {}
}

// ── CSV EXPORT ────────────────────────────────────────────────────────────
function exportCSV() {
  const rows = [['TokenPrefix','Category','Sentiment','Upvotes','Text','Created']];
  state.feedback.forEach(f => rows.push([
    f.tokenPrefix, f.category, f.sentiment, f.upvotes,
    '"' + f.text.replace(/"/g,'""') + '"',
    new Date(f.createdAt).toISOString()
  ]));
  const csv  = rows.map(r => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = 'opendesk_feedback.csv'; a.click();
  URL.revokeObjectURL(url);
  showToast('CSV exported!');
}

// ── VIEW TOGGLE ───────────────────────────────────────────────────────────
function switchView(view) {
  document.querySelectorAll('.view-tab').forEach((t, i) =>
    t.classList.toggle('active', (i === 0 && view === 'employee') || (i === 1 && view === 'manager')));
  document.getElementById('employeeView').classList.toggle('active', view === 'employee');
  document.getElementById('managerView').classList.toggle('active',  view === 'manager');
  if (view === 'manager' && state.managerUnlocked) {
    loadManagerFeed();
    loadAnalytics();
    loadActions();
  }
  if (view === 'employee') {
    updateStats();
  }
}

// ── STATS (employee view) ─────────────────────────────────────────────────
function updateStats() {
  if (state.analytics) {
    // Already updated via renderAnalytics
    return;
  }
  const total = state.feedback.length;
  const pos   = state.feedback.filter(f => f.sentiment === 'positive').length;
  document.getElementById('stat-total').textContent = total;
  document.getElementById('stat-pos').textContent   = total ? Math.round((pos / total) * 100) + '%' : '—';

  const total2 = total || 1;
  const neu = state.feedback.filter(f => f.sentiment === 'neutral').length;
  const neg = state.feedback.filter(f => f.sentiment === 'negative').length;
  setBar('pos', pos,  total2);
  setBar('neu', neu,  total2);
  setBar('neg', neg,  total2);
  renderThemes();
}

// ── MODALS ────────────────────────────────────────────────────────────────
function openModal(id)  { document.getElementById(id).classList.add('open'); }
function closeModal(id) {
  document.getElementById(id).classList.remove('open');
  if (id === 'tokenModal') {
    document.getElementById('tokenModal').querySelector('.modal-title').textContent = 'Feedback submitted 🎉';
    document.getElementById('tokenModal').querySelector('.modal-sub').innerHTML =
      'Posted anonymously. <strong>Save your token</strong> — use it to delete your submission.';
    document.getElementById('tokenModal').querySelector('.token-hint').textContent = 'Your anonymous identity token';
  }
}

document.querySelectorAll('.modal-overlay').forEach(m =>
  m.addEventListener('click', e => { if (e.target === m) m.classList.remove('open'); }));

function copyToken() {
  const t = document.getElementById('tokenValue').textContent;
  navigator.clipboard.writeText(t).catch(() => {});
  closeModal('tokenModal');
  showToast('Copied to clipboard!');
}

// ── UTILITIES ─────────────────────────────────────────────────────────────
function updateCharCount() {
  const ta = document.getElementById('feedText');
  const cc = document.getElementById('charCounter');
  const len = ta.value.length;
  cc.textContent = len + ' / 500';
  cc.className = 'char-counter' + (len > 450 ? ' limit' : len > 350 ? ' warn' : '');
}

function showToast(msg, isError = false) {
  const t = document.getElementById('toast');
  document.getElementById('toastMsg').textContent = msg;
  t.className = 'toast' + (isError ? ' error' : '');
  t.querySelector('span').textContent = isError ? '✕' : '✓';
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3500);
}

function relativeTime(iso) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1)  return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)  return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function escHtml(str = '') {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
