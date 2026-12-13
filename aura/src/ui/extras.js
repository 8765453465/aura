// Aura interface, second wave: Now Playing, tab previews, web panels,
// password prompts, site styles and tab search.
'use strict';

// ───────────────────────── events from the engine ─────────────────────────
function uiExtra(e) {
  switch (e.type) {
    case 'pwSave': pwQueue.push(e); renderPwBar(); break;
    case 'siteStyle': openSiteStyle(e.host); break;
    case 'page': openPage(e.kind); break;
  }
}

// ───────────────────────── render hooks ─────────────────────────
let extrasKey = '';
function renderExtras() {
  const key = JSON.stringify([st.nowPlaying, st.activeTabId, st.panels, st.activePanel, st.panelLoading, st.pwAvailable, st.settings.panelWidth]);
  if (key === extrasKey) return;
  extrasKey = key;
  renderNowPlaying();
  renderPanels();
  const pw = $('#pwBtn');
  if (pw) pw.hidden = !(st.pwAvailable > 0);
}

// ───────────────────────── Now Playing ─────────────────────────
function renderNowPlaying() {
  const el = $('#nowPlaying');
  const np = st.nowPlaying;
  const show = np && (np.id !== st.activeTabId || st.split);
  el.classList.toggle('open', !!show);
  if (!np) return;
  const title = (np.title || hostOf(np.url)).replace(/^\(\d+\)\s*/, '').replace(/\s[-–|]\s(YouTube|Spotify.*|SoundCloud|Twitch)$/i, '');
  el.innerHTML = `<button class="np-main" data-a="npGo" title="Go to tab"><span class="np-fav">${fav(np.favicon)}</span>
      <span class="np-text"><b>${esc(title)}</b><small>${esc(hostOf(np.url).replace(/^www\./, ''))}</small></span>${np.playing ? '<span class="eq"><i></i><i></i><i></i></span>' : ''}</button>
    <div class="np-ctl">
      <button class="ib xs" data-a="npPrev" title="Back">${icon('left')}</button>
      <button class="ib np-play" data-a="npToggle" title="${np.playing ? 'Pause' : 'Play'}">${np.playing ? PAUSE_SVG : PLAY_SVG}</button>
      <button class="ib xs" data-a="npNext" title="Next">${icon('right')}</button>
    </div>`;
}
const PLAY_SVG = '<svg class="ic" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>';
const PAUSE_SVG = '<svg class="ic" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1.2"/><rect x="14" y="4" width="4" height="16" rx="1.2"/></svg>';
Object.assign(actions, {
  npGo: () => st.nowPlaying && cmd('activate', st.nowPlaying.id),
  npToggle: () => cmd('media', 'toggle'),
  npNext: () => cmd('media', 'next'),
  npPrev: () => cmd('media', 'prev'),
  pwKey: el => cmd('pwMenu', rectOf(el)),
  panel: (el, e) => cmd('togglePanel', el.dataset.id),
  addPanel: () => cmd('addPanel'),
  panelAct: el => cmd('panelAction', el.dataset.act),
  panelClose: () => cmd('togglePanel', st.activePanel),
});

// ───────────────────────── web panels ─────────────────────────
function renderPanels() {
  const dock = $('#panelDock');
  dock.innerHTML = st.panels.map(p => `<button class="pdock ${p.id === st.activePanel ? 'on' : ''}" data-a="panel" data-id="${p.id}" data-panel="${p.id}" title="${esc(p.title || hostOf(p.url))}">${fav(p.fav)}</button>`).join('')
    + `<button class="pdock add" data-a="addPanel" title="Add this site as a panel">${icon('plus')}</button>`;
  const p = st.panels.find(x => x.id === st.activePanel);
  document.body.classList.toggle('panel-open', !!p);
  document.documentElement.style.setProperty('--pw', (st.settings.panelWidth || 380) + 'px');
  const wp = $('#webpanel');
  if (p) {
    wp.querySelector('.wp-title').innerHTML = `${fav(p.fav)}<span>${esc(p.title || hostOf(p.url))}</span>`;
    wp.classList.toggle('loading', !!st.panelLoading);
  }
  requestAnimationFrame(reportPanel);
}
let lastPanelRect = '';
function reportPanel() {
  const open = document.body.classList.contains('panel-open');
  const r = open ? $('#wpBody').getBoundingClientRect() : null;
  const key = r ? [r.x, r.y, r.width, r.height].map(Math.round).join(',') : 'none';
  if (key === lastPanelRect) return;
  lastPanelRect = key;
  cmd('panelRect', r && r.width > 40 ? { x: r.x, y: r.y, width: r.width, height: r.height } : null);
}
window.addEventListener('resize', () => requestAnimationFrame(reportPanel));
$('#webpanel').addEventListener('transitionend', reportPanel);
document.addEventListener('contextmenu', e => {
  const p = e.target.closest('[data-panel]');
  if (p) { e.stopImmediatePropagation(); e.preventDefault(); cmd('panelMenu', p.dataset.panel, rectOf(p)); }
}, true);

// ───────────────────────── tab previews ─────────────────────────
let previewTimer = null, previewFor = null;
$('#sidebar').addEventListener('mouseover', e => {
  const tab = e.target.closest('.tab[data-tab], .pin[data-tab]');
  if (!tab || !st.settings.tabPreviews) return;
  const id = tab.dataset.tab;
  if (id === previewFor) return;
  hidePreview();
  previewFor = id;
  if (id === st.activeTabId || dragging) return;
  previewTimer = setTimeout(async () => {
    const t = st.tabs[id];
    if (!t?.url || previewFor !== id) return;
    const img = await cmd('tabPreview', id);
    if (previewFor !== id) return;
    const r = tab.getBoundingClientRect(), sb = $('#sidebar').getBoundingClientRect();
    const card = $('#tabPreview');
    card.innerHTML = `${img ? `<img src="${img}" alt="">` : `<div class="tp-empty">${fav(t.favicon)}</div>`}
      <div class="tp-meta"><b>${esc(t.title || hostOf(t.url))}</b><small>${esc(hostOf(t.url).replace(/^www\./, ''))} · ${t.sleeping ? 'Asleep, using no memory' : t.mem ? `${t.mem} MB` : 'Awake'}</small></div>`;
    const below = r.bottom + 230 < innerHeight;
    card.style.left = (sb.left + 10) + 'px';
    card.style.width = Math.max(180, sb.width - 20) + 'px';
    card.style.top = (below ? r.bottom + 6 : r.top - 6) + 'px';
    card.classList.toggle('above', !below);
    card.classList.add('open');
  }, 550);
});
$('#sidebar').addEventListener('mouseleave', hidePreview);
document.addEventListener('mousedown', hidePreview, true);
function hidePreview() { clearTimeout(previewTimer); previewFor = null; $('#tabPreview').classList.remove('open'); }

// ───────────────────────── save password bar ─────────────────────────
const pwQueue = [];
function renderPwBar() {
  const bar = $('#pwbar');
  const p = pwQueue[0];
  bar.classList.toggle('open', !!p);
  if (!p) return;
  bar.innerHTML = `${icon('key')}<span class="grow">${p.update ? 'Update' : 'Save'} the password for <b>${esc(p.username || 'this account')}</b> on ${esc(p.host)}?<small class="muted"> Encrypted by Windows, never synced.</small></span>
    <button class="btn" data-pw="never">Never for This Site</button><button class="btn" data-pw="no">Not Now</button><button class="btn primary" data-pw="save">${p.update ? 'Update' : 'Save'}</button>`;
  bar.querySelectorAll('[data-pw]').forEach(b => b.onclick = () => { cmd('pwSaveReply', p.key, b.dataset.pw); pwQueue.shift(); renderPwBar(); followLayout(); });
  followLayout();
}

// ───────────────────────── site styles ─────────────────────────
async function openSiteStyle(host) {
  host = host || hostOf(activeTab()?.url);
  if (!host) return;
  const s = await cmd('siteStyle', host) || {};
  const fonts = [['', 'Site default'], ['system', 'System'], ['serif', 'Serif'], ['mono', 'Monospace']];
  showOverlay('siteStyle', `<div class="sheet prompt site-style">
    <h3>Customise ${esc(host.replace(/^www\./, ''))}</h3>
    <div class="ss-row"><div><b>Dark mode</b><small>Darken this site even if it has no dark theme</small></div><button class="switch ${s.dark ? 'on' : ''}" id="ssDark"></button></div>
    <div class="ss-row"><div><b>Font</b></div><div class="seg" id="ssFont">${fonts.map(([v, l]) => `<button class="${(s.font || '') === v ? 'on' : ''}" data-v="${v}">${l}</button>`).join('')}</div></div>
    <div class="ss-row col"><div class="ss-head"><b>Hidden elements</b><button class="btn" id="ssPick">Pick an Element…</button></div>
      <div class="ss-list">${(s.hide || []).map((h, i) => `<div class="ss-item"><code>${esc(h)}</code><button class="ib xs" data-un="${i}" title="Show again">${icon('x')}</button></div>`).join('') || '<small class="muted">Nothing hidden. Pick something on the page to hide it, like a banner or a sidebar.</small>'}</div></div>
    <div class="ss-row col"><b>Your CSS</b><textarea id="ssCss" spellcheck="false" placeholder="body { max-width: 900px; margin: auto; }">${esc(s.css || '')}</textarea></div>
    <div class="row"><button class="btn" id="ssReset">Reset Site</button><span class="grow"></span><button class="btn primary" id="ssDone">Done</button></div></div>`, { center: true });
  const set = patch => cmd('setSiteStyle', host, patch);
  $('#ssDark').onclick = e => { e.currentTarget.classList.toggle('on'); set({ dark: e.currentTarget.classList.contains('on') }); };
  $$('#ssFont button').forEach(b => b.onclick = () => { $$('#ssFont button').forEach(x => x.classList.toggle('on', x === b)); set({ font: b.dataset.v }); });
  $$('[data-un]').forEach(b => b.onclick = async () => { const cur = await cmd('siteStyle', host); const hide = (cur.hide || []).filter((_, i) => i !== +b.dataset.un); await set({ hide }); openSiteStyle(host); });
  let cssTimer = null;
  $('#ssCss').oninput = e => { clearTimeout(cssTimer); const v = e.target.value; cssTimer = setTimeout(() => set({ css: v }), 400); };
  $('#ssPick').onclick = () => { closeOverlay(); setTimeout(() => cmd('pickElement'), 200); };
  $('#ssReset').onclick = async () => { await set({ dark: false, font: '', css: '', hide: [] }); closeOverlay(); };
  $('#ssDone').onclick = () => { clearTimeout(cssTimer); set({ css: $('#ssCss').value }); closeOverlay(); };
}

// ───────────────────────── tab search (all spaces) ─────────────────────────
async function openTabSearch() {
  const a = $('#addr').getBoundingClientRect();
  const width = Math.min(innerWidth - 24, Math.max(a.width + 16, 640));
  const left = Math.max(12, Math.min(innerWidth - width - 12, a.x + a.width / 2 - width / 2));
  showOverlay('palette', `<div class="sheet palette" style="left:${left}px;top:${a.y - 4}px;width:${width}px">
    <div class="field">${icon('layers')}<input id="pq" placeholder="Search tabs in every space" spellcheck="false" autocomplete="off"><span class="mode">Tabs</span></div>
    <div class="results" id="pres"></div></div>`, { cls: 'anchored', sharp: true });
  const all = await cmd('allTabs') || [];
  const input = $('#pq'); input.focus();
  let items = [], sel = 0;
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    items = all.filter(t => !q || (t.title + ' ' + (t.url || '') + ' ' + t.space).toLowerCase().includes(q));
    let lastSpace = '';
    $('#pres').innerHTML = items.map((t, i) => {
      const head = t.space !== lastSpace ? `<div class="res-head"><span class="sdot" style="background:${esc(t.spaceColor)}"></span>${esc(t.space)}</div>` : '';
      lastSpace = t.space;
      return head + `<div class="res ${i === sel ? 'sel' : ''}" data-i="${i}"><span class="fav">${t.url ? fav(t.favicon) : icon('search')}</span><span class="t">${hl(t.title, q)}</span><span class="u">${hl(hostOf(t.url || '').replace(/^www\./, ''), q)}</span><span class="k">${t.active ? 'Current' : t.asleep ? 'Asleep' : ''}</span></div>`;
    }).join('') || '<div class="res-head">No tabs match</div>';
    $('#pres .sel')?.scrollIntoView({ block: 'nearest' });
  };
  const go = i => { const t = items[i]; if (!t) return; closeOverlay(); cmd('activate', t.id); };
  input.oninput = () => { sel = 0; draw(); };
  input.onkeydown = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); go(sel); }
  };
  $('#pres').onclick = e => { const r = e.target.closest('.res'); if (r) go(+r.dataset.i); };
  draw();
}
