let lastActiveForPage = '';
// Aura interface. All state lives in the main process; this file only draws it.
'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cmd = (name, ...args) => window.aura.cmd(name, ...args);

let st = null;
let overlay = null;          // { kind, ... }
let dragging = null;
let hoverUrl = '';

let lastRect = '';
let lastSidebarKey = '';
let prevSpaceId = null;
const knownTabs = new Set();
let firstPaint = true;
const leaving = new Set();
function slideSpace() {
  const order = st.spaces.map(x => x.id);
  const dir = order.indexOf(st.activeSpaceId) > order.indexOf(prevSpaceId) ? 'from-right' : 'from-left';
  for (const el of [$('#tabscroll'), $('#pinned'), $('#spaceHead')]) {
    el.classList.remove('from-right', 'from-left');
    void el.offsetWidth;
    el.classList.add(dir);
  }
}
let peekShots = [];
const permQueue = [];
let permOpen = null, permShown = '';   // a quiet request the user opened from the address bar; what the bar shows now

hydrateIcons();

// Favicons that fail to load fall back to a globe.
document.addEventListener('error', e => {
  const el = e.target;
  if (el.tagName !== 'IMG' || el.dataset.fallback === 'done') return;
  el.dataset.fallback = 'done';
  if (el.dataset.letter) { el.replaceWith(Object.assign(document.createElement('b'), { textContent: el.dataset.letter })); return; }
  el.outerHTML = icon('globe');
}, true);

const fav = (url, cls = '') => url && /^(https?|data|crx|chrome-extension):/.test(url)
  ? `<img class="${cls}" src="${esc(url)}" draggable="false" alt="">` : icon('globe');
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const sp = () => st.spaces.find(s => s.id === st.activeSpaceId) || st.spaces[0];
const activeTab = () => st.tabs[st.activeTabId];

// ───────────────────────── state from main ─────────────────────────
let trLang = 'en';
window.aura.on('state', s => {
  st = s;
  if ((s.lang || 'en') !== trLang) {
    trLang = s.lang || 'en';
    cmd('localeDict').then(r => { window.tr = AuraI18n.make(r?.lang, r?.dict); AuraI18n.watch(document, window.tr); startKey = ''; render(); });
  }
  render(); if (typeof maybeOnboard === 'function') maybeOnboard(); });
window.aura.on('ui', e => {
  switch (e.type) {
    case 'palette': openPalette(e.mode, e.tabId); break;
    case 'find': openFind(); break;
    case 'settings': openSettings(e.section); break;
    case 'pageRefresh': pageKey = ''; renderPage(); break;
    case 'shortcutRecorded': onShortcutRecorded(e); break;
    case 'history': openHistory(); break;
    case 'downloads': openDownloads(); break;
    case 'reader': openReader(); break;
    case 'toast': toast(e.text, e.action); break;
    case 'shot': window.openShot?.(e); break;
    case 'hover': hoverUrl = e.url || ''; renderAddr(); break;
    case 'found': $('#findCount').textContent = e.total ? `${e.active} of ${e.total}` : ($('#findInput').value ? 'No matches' : ''); break;
    case 'permission': permQueue.push(e); renderPerm(); break;
    case 'permissionGone': { const i = permQueue.findIndex(p => p.id === e.id); if (i >= 0) permQueue.splice(i, 1); if (permOpen === e.id) permOpen = null; renderPerm(); break; }
    case 'prompt': promptFromMain(e); break;
    case 'peekShots': peekShots = e.shots || []; renderShots(peekShots); break;
    case 'closeTab': closeAnimated(e.id); break;
    case 'downloadStarted': {
      $('#dlBtn .dot').hidden = false;
      const b = $('#tbDl');
      b.hidden = false;
      b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump');
      requestAnimationFrame(() => { if (!overlay) cmd('downloadsPopup', rectOf(b)); });
      break;
    }
    case 'extActivate': {
      const root = $('#extList')?.shadowRoot;
      const pinnedEl = root?.querySelector(`.action[id="${String(e.id || '').replace(/[^a-p]/g, '')}"]`);
      const anchor = (pinnedEl && pinnedEl.offsetWidth > 0) ? pinnedEl : $('#extBtn');
      const r = anchor.getBoundingClientRect();
      window.browserAction?.activate('persist:aura', { eventType: 'click', extensionId: e.id, tabId: activeTab()?.wcId ?? -1, alignment: 'bottom left', anchorRect: { x: r.left, y: r.top, width: r.width, height: r.height } });
      break;
    }
    case 'ambient': setAmbient(e.data); break;
    case 'active': document.body.classList.toggle('inactive', !e.on); break;
    case 'winMode': handleWinResize(); break;
    default: if (typeof uiExtra === 'function') uiExtra(e);
  }
});

// ───────────────────────── render ─────────────────────────
function render() {
  if (!st) return;
  const s = st.settings, space = sp(), t = activeTab();
  const b = document.body;
  const before = b.className;
  b.classList.toggle('layout-side', s.tabLayout === 'side');
  b.classList.toggle('layout-top', s.tabLayout === 'top');
  b.classList.toggle('sidebar-open', !!s.sidebarOpen);
  b.classList.toggle('reduce-motion', !!s.reduceMotion);
  b.classList.toggle('solid', !s.glass);
  b.classList.toggle('crayon', s.crayon !== false);
  b.classList.toggle('private', !!t?.private);
  b.classList.toggle('fullscreen', !!st.fullscreenTabId);
  b.classList.toggle('peeking', !!st.peek);
  b.style.setProperty('--space', t?.private ? '#8e5cf7' : space.color);
  if (b.className !== before) followLayout();
  if (prevSpaceId && prevSpaceId !== st.activeSpaceId) slideSpace();
  prevSpaceId = st.activeSpaceId;
  const sbKey = JSON.stringify([st.spaces, st.activeSpaceId, st.activeTabId, st.settings.tabLayout, st.settings.sidebarWidth,
    Object.values(st.tabs).map(t => [t.id, t.title, t.url, t.favicon, t.sleeping, t.loading, t.audible, t.muted, t.unread, t.keepAwake, t.private, t.mem, t.opener, t.collapsed]), st.settings.tabTree]);
  if (!dragging && sbKey !== lastSidebarKey) { lastSidebarKey = sbKey; renderSidebar(); renderStrip(); }
  renderAddr();
  renderToolbar();
  renderBookmarksBar();
  renderStart();
  renderSplit();
  renderPeek();
  if (typeof renderExtras === 'function') renderExtras();
  $('#crashed').hidden = !(t && t.crashed);
  const ext = $('#extList');
  if (t?.wcId != null && ext.getAttribute('tab') !== String(t.wcId)) ext.setAttribute('tab', String(t.wcId));
  if (overlay?.kind === 'downloads') drawDownloads();
  if (pageKind && lastActiveForPage !== st.activeTabId + '|' + st.activeSpaceId) closePage();
  lastActiveForPage = st.activeTabId + '|' + st.activeSpaceId;
  renderPage();
  requestAnimationFrame(reportLayout);
}

function reportLayout() {
  const r = $('#viewport').getBoundingClientRect();
  const key = [r.x, r.y, r.width, r.height].map(Math.round).join(',');
  if (key === lastRect) return;
  lastRect = key;
  cmd('layout', { x: r.x, y: r.y, width: r.width, height: r.height });
}
new ResizeObserver(() => reportLayout()).observe($('#viewport'));
// While CSS moves the content area, report its rect every frame so pages follow.
let followUntil = 0;
function followLayout(ms = 360) {
  const running = followUntil > performance.now();
  followUntil = Math.max(followUntil, performance.now() + ms);
  if (running) return;
  const tick = () => { reportLayout(); renderSplit(); if (performance.now() < followUntil) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
document.addEventListener('transitionrun', e => { if (e.target.closest?.('#sidebar, .bar, .bmbar, .tabstrip, #main')) followLayout(); });
function handleWinResize() {
  alignPermBar();
  if (overlay && (overlay.kind === 'palette' || overlay.kind === 'tabs')) {
    closeOverlay(true);
  } else if (overlay) {
    $$('#shots img').forEach(img => Object.assign(img.style, { left: '0px', top: '0px', width: '100%', height: '100%', objectFit: 'cover' }));
  }
  requestAnimationFrame(reportLayout);
}
window.addEventListener('resize', handleWinResize);

// Tab tree: a tab sits under the tab it was opened from when it follows it in the list. Returns rows in list order
// with their depth, how many tabs hang under them, and whether a folded branch hides them.
function treeRows(ids) {
  const tabs = ids.map(id => st.tabs[id]).filter(Boolean);
  if (!st.settings.tabTree || st.settings.tabLayout === 'top') return tabs.map(t => ({ t, depth: 0, kids: 0, hidden: false }));
  const rows = [], stack = [];
  for (const t of tabs) {
    while (stack.length && stack[stack.length - 1].t.id !== t.opener) stack.pop();
    const hidden = stack.some(r => r.t.collapsed);
    const row = { t, depth: Math.min(stack.length, 4), kids: 0, hidden, end: t.id };
    stack.forEach(r => { r.kids++; r.end = t.id; });
    rows.push(row); stack.push(row);
  }
  // The active tab is never hidden away: its folded parents show it anyway.
  for (const r of rows) if (r.hidden && r.t.id === st.activeTabId) {
    r.hidden = false;
    for (let p = r.t.opener; p; p = st.tabs[p]?.opener) { const pr = rows.find(x => x.t.id === p); if (!pr) break; pr.hidden = false; }
  }
  return rows;
}
const treeHTML = ids => treeRows(ids).map(r => tabHTML(r.t, { row: r })).join('');

function tabHTML(t, { strip = false, row = null } = {}) {
  const internal = t.url?.startsWith('aura:');
  const cls = ['tab', t.id === st.activeTabId && 'active', t.sleeping && t.url && !internal && 'sleeping', t.loading && 'loading',
    !firstPaint && !knownTabs.has(t.id) && 'enter', leaving.has(t.id) && 'leave'].filter(Boolean).join(' ');
  const title = t.title || (t.url ? hostOf(t.url) || t.url : 'New Tab');
  const tags = [
    t.private && `<span class="tag" title="Private">${icon('glasses')}</span>`,
    t.keepAwake && `<span class="tag" title="Kept awake">${icon('zap')}</span>`,
    (t.audible || t.muted) && `<button class="ib xs tag" data-a="mute" data-id="${t.id}" title="${t.muted ? 'Unmute' : 'Mute'}">${icon(t.muted ? 'mute' : 'volume')}</button>`,
    t.unread && `<span class="badge">${t.unread > 99 ? '99+' : t.unread}</span>`,
  ].filter(Boolean).join('');
  const tip = esc(`${title}${t.url ? '\n' + t.url : ''}${t.sleeping && t.url ? '\nSleeping — wakes when you visit' : t.mem ? `\n${t.mem} MB` : ''}`);
  const tree = row && (row.depth || row.kids) ? ` style="--depth:${row.depth}"` + (row.kids ? ` data-end="${row.end}"` : '') : '';
  const twisty = row?.kids ? `<button class="ib xs twisty${t.collapsed ? ' shut' : ''}" data-a="toggleTree" data-id="${t.id}" title="Show or hide tabs opened from this one">${icon('down')}</button>` : '';
  const more = row?.kids && t.collapsed ? `<span class="kids-count">+${row.kids}</span>` : '';
  const treeCls = row ? (row.depth ? ' kid' : '') + (row.kids ? ' parent' : '') + (row.hidden ? ' folded' : '') : '';
  return `<div class="${cls}${treeCls}" data-tab="${t.id}" draggable="true" title="${tip}"${tree}>${twisty}
    <span class="fav">${internal ? icon(PAGE_ICON[t.url.slice(7).split(/[/#?]/)[0]] || 'globe') : t.url ? fav(t.favicon) : icon('search')}</span>
    <span class="title">${esc(title)}</span>${more}${tags}
    <button class="ib xs close" data-a="closeTab" data-id="${t.id}" title="Close  Ctrl+W">${icon('x')}</button>
  </div>`;
}

function renderSidebar() {
  const space = sp();
  $('#spaceHead').innerHTML = `<span class="glyph">${esc((space.name || '?')[0].toUpperCase())}</span><span class="name">${esc(space.name)}</span>${space.isolated ? `<span class="iso" title="Own cookies and sign-ins">${icon('shield')}</span>` : ''}
    <button class="ib xs" data-a="spaceMore" title="Space options">${icon('more')}</button>`;
  document.documentElement.style.setProperty('--sidebar', (st.settings.sidebarWidth || 252) + 'px');
  $('#pinned').innerHTML = space.pinned.map(id => st.tabs[id]).filter(Boolean).map(t =>
    `<div class="pin ${t.id === st.activeTabId ? 'active' : ''} ${t.sleeping ? 'sleeping' : ''} ${!firstPaint && !knownTabs.has('pin:' + t.id) ? 'enter' : ''}" data-tab="${t.id}" draggable="true" title="${esc(t.title || t.url)}">
      ${fav(t.favicon)}${t.unread ? `<span class="badge">${t.unread > 99 ? '99+' : t.unread}</span>` : ''}</div>`).join('');
  $('#folders').innerHTML = space.folders.map(f => {
    const unread = f.feed ? (f.items || []).filter(i => i.unread).length : 0;
    const body = f.feed
      ? (f.items || []).map(i => `<div class="feed-item ${i.unread ? 'unread' : ''}" data-a="feedItem" data-folder="${f.id}" data-url="${esc(i.url)}" title="${esc(i.title)}"><span>${esc(i.title)}</span></div>`).join('') || `<div class="feed-item muted"><span>${f.error ? 'Could not load feed' : 'Loading…'}</span></div>`
      : treeHTML(f.tabs);
    return `<div class="folder ${f.open ? 'open' : ''}" data-folder="${f.id}">
      <div class="folder-head" data-a="toggleFolder" data-id="${f.id}" data-zone="folder" data-folder="${f.id}">
        ${icon(f.feed ? 'rss' : f.open ? 'folderOpen' : 'folder')}<span class="name">${esc(f.name)}</span>
        ${unread ? `<span class="count-pill">${unread}</span>` : ''}${icon('right', 'sm chev')}
      </div>
      <div class="folder-body"><div class="fb-inner" ${f.feed ? '' : `data-zone="folder" data-folder="${f.id}"`}>${body}</div></div>
    </div>`;
  }).join('');
  $('#tablist').innerHTML = treeHTML(space.tabs);
  $('#spaceDots').innerHTML = st.spaces.map((s, i) =>
    `<button class="space-dot ${s.id === st.activeSpaceId ? 'active' : ''}" style="--c:${esc(s.color)}" data-a="space" data-id="${s.id}" data-space="${s.id}" title="${esc(s.name)}  Ctrl+Shift+${i + 1}"><i></i><span class="nm">${esc(s.name)}</span></button>`).join('');
  const busy = st.downloads.some(d => d.state === 'progressing');
  if (busy) $('#dlBtn .dot').hidden = false;
  // Toolbar download button: shown once something was downloaded (always in the top-tabs layout), with a progress ring.
  const tbDl = $('#tbDl');
  tbDl.hidden = !(st.downloads.length || st.settings.tabLayout === 'top');
  const act = st.downloads.filter(d => d.state === 'progressing');
  const tot = act.reduce((n, d) => n + (d.total || 0), 0), got = act.reduce((n, d) => n + (d.received || 0), 0);
  tbDl.classList.toggle('busy', act.length > 0);
  tbDl.style.setProperty('--p', act.length ? (tot ? Math.max(4, Math.round(got / tot * 100)) : 30) : 0);
  markKnown();
}
function markKnown() {
  for (const id of Object.keys(st.tabs)) knownTabs.add(id);
  for (const id of sp().pinned) knownTabs.add('pin:' + id);
  firstPaint = false;
}
// Closing slides the row away first, then the tab goes.
function closeAnimated(id) {
  if (leaving.has(id)) return;
  const rows = $$(`.tab[data-tab="${id}"]`);
  if (!rows.length || sp().pinned.includes(id)) return cmd('close', id);
  leaving.add(id);
  rows.forEach(r => r.classList.add('leave'));
  setTimeout(() => { cmd('close', id); setTimeout(() => leaving.delete(id), 400); }, 170);
}

function renderStrip() {
  if (st.settings.tabLayout !== 'top') { $('#tabstrip').innerHTML = ''; return; }
  const space = sp();
  const pinned = space.pinned.map(id => st.tabs[id]).filter(Boolean).map(t => tabHTML(t, { strip: true }).replace('class="tab', 'class="tab pinned-mini'));
  const rest = [...space.folders.flatMap(f => f.tabs), ...space.tabs].map(id => st.tabs[id]).filter(Boolean).map(t => tabHTML(t, { strip: true }));
  $('#tabstrip').innerHTML = pinned.join('') + rest.join('');
  $('#spaceName').textContent = space.name;
  markKnown();
}

function displayAddress(url) {
  if (!url) return '';
  try {
    const u = new URL(url);
    const q = u.searchParams.get('q') || u.searchParams.get('query');
    if (q && /(duckduckgo|google|bing|brave|startpage|ecosia|aurasearch)\./.test(u.hostname)) return q;
    if (u.protocol === 'aura:') return PAGE_TITLE[u.host] || 'Aura';
    if (u.protocol === 'file:') return decodeURIComponent(u.pathname.split('/').pop());
    if (u.protocol === 'chrome-extension:') return 'Extension';
    if (st?.settings.fullUrl) return url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
    return u.hostname.replace(/^www\./, '') || url;
  } catch { return url; }
}

function renderAddr() {
  if (!st) return;
  const t = activeTab();
  const text = $('#addrText'), ic = $('#addrIcon');
  const target = st.peek ? st.peek.url : t?.url;
  if (hoverUrl && !overlay) {
    text.textContent = hoverUrl; text.className = 'addr-text placeholder'; ic.innerHTML = icon('open'); ic.classList.remove('insecure'); $('#addrWarn').hidden = true;
  } else if (target) {
    const shown = displayAddress(target);
    if (text.textContent !== shown && text.className === 'addr-text') { text.classList.remove('swap'); void text.offsetWidth; text.classList.add('swap'); }
    text.textContent = shown; text.className = text.classList.contains('swap') ? 'addr-text swap' : 'addr-text';
    // Plain http on a real site gets a warning sign and the words "Not secure" (the open-padlock icon read as a
    // padlock). Sites on this PC or your own network are left alone.
    const local = /^http:\/\/(localhost|127\.|\[::1\]|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|[^/.:]+(:|\/|$))/i.test(target);
    const insecure = target.startsWith('http:') && !local;
    ic.innerHTML = target.startsWith('https:') ? icon('lock') : insecure ? icon('warn') : target.startsWith('aura:') ? icon(PAGE_ICON[target.slice(7).split(/[/#?]/)[0]] || 'globe') : icon('globe');
    ic.title = target.startsWith('https:') ? 'Secure connection' : insecure ? 'Not secure' : '';
    ic.classList.toggle('insecure', insecure);
    $('#addrWarn').hidden = !insecure;
  } else {
    text.textContent = t?.private ? 'Private — search or enter website' : 'Search or enter website'; text.className = 'addr-text placeholder';
    ic.innerHTML = icon(t?.private ? 'glasses' : 'search'); ic.classList.remove('insecure'); $('#addrWarn').hidden = true;
  }
  renderPerm();
  $('#progress').classList.toggle('on', !!t?.loading);
  $('#starBtn').classList.toggle('on', !!(t?.url && st.bookmarks.some(b => b.url === t.url)));
  const z = t?.zoom || 0;
  $('#zoomBadge').hidden = !z;
  $('#zoomBadge').textContent = `${Math.round(Math.pow(1.2, z) * 100)}%`;
}

let pinKey = null;
function renderExtensions() {
  $('#extBtn').hidden = false;
  const enabled = new Set((st.extensions || []).filter(e => e.enabled !== false).map(e => e.id));
  const pins = (st.settings.pinnedExtensions || []).filter(id => enabled.has(id));
  const key = pins.join(',');
  const list = $('#extList');
  const root = list?.shadowRoot;
  if (!root) { if (pins.length) requestAnimationFrame(renderExtensions); return; }
  if (key === pinKey) return;
  pinKey = key;
  let style = root.querySelector('#auraPins');
  if (!style) { style = document.createElement('style'); style.id = 'auraPins'; root.appendChild(style); }
  const sel = pins.map(id => `.action[id="${id.replace(/[^a-p]/g, '')}"]`).join(', ');
  style.textContent = `.action { display: none !important; } ${sel}${pins.length ? ' { display: inline-flex !important; }' : ''}`;
}
// Adaptive glass: two blurred layers crossfade as the page changes.
let ambientFlip = 0;
function setAmbient(data) {
  const imgs = $$('#ambient img');
  document.body.classList.toggle('ambient', !!data);
  if (!data) { imgs.forEach(i => i.classList.toggle('on', false)); return; }
  ambientFlip ^= 1;
  const next = imgs[ambientFlip], prev = imgs[ambientFlip ^ 1];
  next.onload = () => {
    // Measure how bright the sample is and tone it so sidebar text always stays readable.
    try {
      const c = document.createElement('canvas'); c.width = 16; c.height = 16;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(next, 0, 0, 16, 16);
      const px = g.getImageData(0, 0, 16, 16).data; let sum = 0;
      for (let i = 0; i < px.length; i += 4) sum += (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
      const L = Math.max(0.02, sum / (px.length / 4));
      const dark = matchMedia('(prefers-color-scheme: dark)').matches;
      const b = dark ? Math.min(1, Math.max(0.16, 0.16 / L)) : Math.min(1.6, Math.max(1, 0.82 / L));
      next.style.setProperty('--amb-b', b.toFixed(3));
      next.style.setProperty('--amb-o', dark ? (L > 0.5 ? 0.55 : 0.75) : (L < 0.35 ? 0.3 : 0.42));
    } catch {}
    next.classList.add('on'); prev.classList.toggle('on', false);
  };
  next.src = data;
}
function renderToolbar() {
  renderExtensions();
  const t = activeTab();
  for (const id of ['#sbBack', '#tbBack']) $(id).disabled = !t?.canBack;
  for (const id of ['#sbFwd', '#tbFwd']) $(id).disabled = !t?.canFwd;
  const shield = $('#shieldBtn');
  const off = !st.settings.adblock || t?.adblockOff;
  shield.classList.toggle('off', off);
  const count = !off && t?.blocked ? t.blocked : '';
  if (shield.dataset.count !== String(count) || shield.dataset.off !== String(off)) {
    const bump = count && shield.dataset.count && +count > +shield.dataset.count;
    shield.dataset.count = count; shield.dataset.off = off;
    shield.innerHTML = icon(off ? 'shieldOff' : 'shield') + `<span class="count ${bump ? 'bump' : ''}">${count}</span>`;
  }
  $('#splitBtn').classList.toggle('on', !!st.split);
}

function renderBookmarksBar() {
  const bar = $('#bmbar');
  bar.classList.toggle('open', !!st.settings.bookmarksBar);
  if (!st.settings.bookmarksBar) return;
  const folders = [...new Set(st.bookmarks.map(b => b.folder).filter(Boolean))];
  bar.innerHTML = st.bookmarks.length
    ? folders.map(f => `<button class="bm folder" data-a="bmFolder" data-folder="${esc(f)}" title="${esc(f)}">${icon('folder')}<span>${esc(f)}</span></button>`).join('') + st.bookmarks.filter(b => !b.folder).map(b => `<button class="bm" data-a="openBm" data-url="${esc(b.url)}" data-id="${b.id}" title="${esc(b.title)}\n${esc(b.url)}"><img src="${esc(new URL(b.url).origin)}/favicon.ico" alt="">${'<span>' + esc(b.title) + '</span>'}</button>`).join('')
    : `<span class="bm muted">Press Ctrl+D to bookmark a page</span>`;
}

const GREETING = () => { const h = new Date().getHours(); return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
let startKey = '', startData = null, clockTimer = null;
const hueOf = h => { let x = 0; for (const c of h) x = (x * 31 + c.charCodeAt(0)) % 360; return x; };
const AUTH_HOST = /^(accounts|login|signin|auth|sso|oauth|id)\./i;
function iconSrcOf(url, favUrl) {
  if (favUrl) return favUrl;
  const h = hostOf(url).replace(/^www\./, '');
  return h ? `https://icons.duckduckgo.com/ip3/${encodeURIComponent(h)}.ico` : '';
}
function startTile(url, title, favUrl, isFav = false) {
  const h = hostOf(url).replace(/^www\./, '');
  const cleanTitle = String(title || '').replace(/^\(\d+\)\s*/, '').trim();
  const baseName = h.split('.').length > 2 ? h.split('.').slice(-2).join('.') : h;
  const name = (isFav && cleanTitle && cleanTitle.length < 20) ? cleanTitle : baseName;
  const letter = (name || h)[0]?.toUpperCase() || '•';
  const src = iconSrcOf(url, favUrl);
  let fallback = '';
  try { fallback = new URL(url).origin + '/favicon.ico'; } catch {}
  const ico = src ? `<img src="${esc(src)}" alt="" data-fallback="${esc(fallback)}" data-letter="${esc(letter)}" referrerpolicy="no-referrer">` : `<b>${esc(letter)}</b>`;
  return `<button class="tile${isFav ? ' pinned-fav' : ''}" data-a="openUrl" data-url="${esc(url)}" title="${esc(cleanTitle || url)}">
    <span class="ico" style="--h:${hueOf(h)}">${ico}</span><span class="nm">${esc(name)}</span></button>`;
}
function renderClock() {
  const c = $('#startClock'); if (!c) return;
  const d = new Date();
  c.querySelector('.time').textContent = d.toLocaleTimeString(window.tr?.html, { hour: 'numeric', minute: '2-digit' });
  c.querySelector('.date').textContent = `${d.toLocaleDateString(window.tr?.html, { weekday: 'long', day: 'numeric', month: 'long' })} · ${window.tr ? window.tr(GREETING()) : GREETING()}`;
}
function renderStart() {
  const t = activeTab();
  const inSplit = st.split && t && (st.split.a === t.id || st.split.b === t.id);
  const show = !st.fullscreenTabId && !inSplit && (!t || !t.url);
  const el = $('#start');
  el.hidden = !show;
  if (!show) { startKey = ''; startData = null; clearInterval(clockTimer); clockTimer = null; return; }
  if (!clockTimer) clockTimer = setInterval(renderClock, 15000);
  const s = st.settings;
  const wall = s.wallpaper || { type: 'gradient', value: 'graphite' };
  const key = JSON.stringify([wall, st.bookmarks.length, !!startData, !!t?.private, sp().id, s.startFavourites, s.startFrequent, s.startReport, s.startClock, s.startRecent, s.searchEngine, Math.floor(st.blockedTotal / 10)]);
  if (key === startKey) return;
  if (document.activeElement?.closest?.('[data-start-search]')) return;
  if (!startData && startKey !== 'loading') {
    startKey = 'loading';
    cmd('startData', st.bookmarks.slice(0, 16).map(b => b.url)).then(d => { startData = d || { top: [], recent: [], favs: [] }; startKey = ''; renderStart(); });
    return;
  }
  if (!startData) return;
  const fresh = !startKey || startKey === 'loading';
  startKey = key;
  const wallHTML = wall.type === 'image' ? `<div class="wall" style="background-image:url('${esc(wall.value)}')"></div>`
    : wall.type === 'color' ? `<div class="wall" style="background:${esc(wall.value)}"></div>` : `<div class="wall ${esc(wall.value)}"></div>`;
  const engine = st.engines[s.searchEngine] || 'the web';
  const search = `<form class="start-search" data-start-search>${icon('search')}<input type="search" name="q" placeholder="Search ${esc(engine)} or enter website" autocomplete="off" spellcheck="false" aria-label="Search ${esc(engine)} or enter website"><kbd>Ctrl L</kbd></form>`;
  const wireStartSearch = () => {
    const form = el.querySelector('[data-start-search]');
    if (!form) return;
    const inp = form.querySelector('input');
    form.addEventListener('mousedown', e => { if (e.target !== inp) { e.preventDefault(); inp.focus(); } });
    form.addEventListener('submit', e => {
      e.preventDefault();
      const q = inp.value.trim();
      if (!q) return;
      const cur = activeTab();
      cmd('navigate', q, cur ? { tabId: cur.id } : {});
    });
  };
  if (t?.private) {
    el.innerHTML = `${wallHTML}<div class="start-inner">
      <div class="private-mark">${icon('glasses')}</div><h1 class="private-h">Private Browsing</h1>${search}
      <div class="private-points">
        <div>${icon('check')}<span>No history, cookies or site data are kept</span></div>
        <div>${icon('check')}<span>Separate from your normal tabs and sign-ins</span></div>
        <div>${icon('check')}<span>Everything is wiped when the last private tab closes</span></div>
      </div></div>`;
    wireStartSearch();
    return;
  }
  const favs = s.startFavourites ? st.bookmarks.slice(0, 7) : [];
  const favIcons = startData.favs || [];
  const dial = [];
  const dialHosts = new Set();
  favs.forEach((b, i) => {
    const h = hostOf(b.url).replace(/^www\./, '');
    if (dialHosts.has(h)) return;
    dialHosts.add(h);
    dial.push({ url: b.url, title: b.title, fav: favIcons[i] || '', isFav: true });
  });
  if (s.startFrequent) {
    for (const x of (startData.top || [])) {
      if (dial.length >= 7) break;
      const h = hostOf(x.url).replace(/^www\./, '');
      if (!h || dialHosts.has(h) || AUTH_HOST.test(h)) continue;
      dialHosts.add(h);
      dial.push({ url: x.url, title: x.title, fav: x.fav || '', isFav: false });
    }
  }
  // Compact recent strip: at most 3 distinct sites, skipping search & login pages.
  const seenRecentHost = new Set();
  const recent = s.startRecent ? (startData.recent || []).filter(r => {
    if (/duckduckgo\.com\/\?|google\.\w+\/search|bing\.com\/search|aurasearch\.itsmello\.cloud\/search/.test(r.url)) return false;
    const h = hostOf(r.url).replace(/^www\./, '');
    if (!h || AUTH_HOST.test(h) || seenRecentHost.has(h)) return false;
    seenRecentHost.add(h); return true;
  }).slice(0, 3) : [];
  const recentTitle = r => { const t = (r.title || '').replace(/^\(\d+\)\s*/, '').trim(); if (t && !/^https?:\/\//.test(t) && t !== r.url) return t;
    try { const u = new URL(r.url), host = u.hostname.replace(/^www\./, ''); const parts = u.pathname.split('/').filter(Boolean).map(p => { try { return decodeURIComponent(p); } catch { return p; } });
      const last = (parts[parts.length - 1] || '').replace(/[_-]+/g, ' ').trim();
      if (/[a-z]{3}/i.test(last) && !/^(watch|index|view|item|comments|app|page|post|p|search|results)(\.\w+)?$/i.test(last)) return last;
      return host + (parts.length ? '/' + parts.slice(0, 2).join('/') : ''); } catch { return r.url; } };
  const since = new Date(st.stats?.since || Date.now()).toLocaleDateString(window.tr?.html, { day: 'numeric', month: 'short' });
  el.innerHTML = `${wallHTML}<div class="start-inner ${fresh ? 'fresh' : ''}">
    ${s.startClock ? `<div class="clock" id="startClock"><div class="time"></div><div class="date"></div></div>` : `<div class="clock small"><div class="date">${GREETING()}</div></div>`}
    ${search}
    ${dial.length ? `<div class="speed-dial" aria-label="Speed dial">${dial.map(x => startTile(x.url, x.title, x.fav, x.isFav)).join('')}</div>` : ''}
    ${recent.length ? `<div class="recent-strip" aria-label="Recently visited">${recent.map(r => {
      const h = hostOf(r.url).replace(/^www\./, '');
      const src = iconSrcOf(r.url, r.fav);
      return `<button class="rchip" data-a="openUrl" data-url="${esc(r.url)}" title="${esc(recentTitle(r))}\n${esc(r.url)}">
        <img src="${esc(src)}" alt="" referrerpolicy="no-referrer" data-letter="${esc((h[0] || '•').toUpperCase())}">
        <span class="rt"><b>${esc(recentTitle(r))}</b><small>${esc(h)}</small></span></button>`;
    }).join('')}</div>` : ''}
    ${s.startReport ? `<button class="privacy-pill" data-a="privacyReport">${icon('shield')}<span><b>${st.blockedTotal.toLocaleString()}</b> blocked today</span><span class="dot"></span><span><b>${(st.stats?.blocked || 0).toLocaleString()}</b> since ${esc(since)}</span><span class="dot"></span><span>Nothing about you leaves this PC</span></button>` : ''}
  </div>
  <button class="ib start-custom" data-a="startMenu" title="Customise start page">${icon('sliders')}</button>`;
  renderClock();
  wireStartSearch();
  el.querySelectorAll('.tile img, .rchip img').forEach(img => {
    img.onerror = () => {
      if (img.dataset.fallback && !img.dataset.triedFallback) {
        img.dataset.triedFallback = '1';
        img.src = img.dataset.fallback;
      } else {
        img.replaceWith(Object.assign(document.createElement('b'), { textContent: img.dataset.letter || '•' }));
      }
    };
  });
}

function renderSplit() {
  const sf = $('#splitFocus'), sp_ = $('#splitter'), se = $('#splitEmpty');
  const t = activeTab();
  const on = st.split && t && (st.split.a === t.id || st.split.b === t.id) && !overlay && !st.peek;
  sf.hidden = sp_.hidden = se.hidden = !on;
  if (!on) return;
  {
    const c = $('#viewport').getBoundingClientRect(), r0 = $('#content').getBoundingClientRect();
    const gap = 8, wa = Math.round((c.width - gap) * st.split.ratio);
    const empty = [st.split.a, st.split.b].findIndex(id => !st.tabs[id]?.url);
    se.hidden = empty < 0;
    if (empty >= 0) {
      const id = empty === 0 ? st.split.a : st.split.b;
      const x = empty === 0 ? c.x : c.x + wa + gap, w = empty === 0 ? wa : c.width - wa - gap;
      Object.assign(se.style, { left: `${x - r0.x}px`, top: `${c.y - r0.y}px`, width: `${w}px`, height: `${c.height}px` });
      se.innerHTML = `<form class="start-search" data-split-search>${icon('search')}<input type="search" name="q" placeholder="Search or enter website" autocomplete="off" spellcheck="false" aria-label="Search or enter website"></form>`;
      const sfForm = se.querySelector('[data-split-search]');
      const sfInp = sfForm.querySelector('input');
      sfForm.addEventListener('mousedown', e => { if (e.target !== sfInp) { e.preventDefault(); sfInp.focus(); } });
      sfForm.addEventListener('submit', e => { e.preventDefault(); const q = sfInp.value.trim(); if (q) cmd('navigate', q, { tabId: id }); });
    }
  }
  const c = $('#viewport').getBoundingClientRect(), r0 = $('#content').getBoundingClientRect();
  const gap = 8, wa = Math.round((c.width - gap) * st.split.ratio);
  Object.assign(sp_.style, { left: `${c.x - r0.x + wa}px`, top: `${c.y - r0.y}px`, height: `${c.height}px` });
  const focusLeft = st.focusedSplit === st.split.a;
  const fx = focusLeft ? c.x : c.x + wa + gap, fw = focusLeft ? wa : c.width - wa - gap;
  Object.assign(sf.style, { left: `${fx - r0.x - 2}px`, top: `${c.y - r0.y - 2}px`, width: `${fw + 4}px`, height: `${c.height + 4}px` });
}

function renderShots(shots) {
  const r0 = $('#content').getBoundingClientRect();
  const host = $('#shots');
  host.innerHTML = (shots || []).map(s => `<img src="${s.data}" decoding="sync" style="left:${s.x - r0.x}px;top:${s.y - r0.y}px;width:${s.width}px;height:${s.height}px">`).join('');
  const imgs = [...host.querySelectorAll('img')];
  return Promise.all(imgs.map(img => img.decode ? img.decode().catch(() => {}) : Promise.resolve()));
}

function renderPeek() {
  const bar = $('#peekBar');
  if (!st.peek) { bar.hidden = true; if (!overlay && peekShots.length) { peekShots = []; renderShots([]); } return; }
  const c = $('#viewport').getBoundingClientRect(), r0 = $('#content').getBoundingClientRect();
  const w = Math.min(980, Math.round(c.width * 0.86)), h = Math.round(c.height * 0.88);
  const x = Math.round(c.x + (c.width - w) / 2), y = Math.round(c.y + (c.height - h) / 2);
  bar.hidden = false;
  Object.assign(bar.style, { left: `${x - r0.x}px`, top: `${y - r0.y}px`, width: `${w}px` });
  bar.innerHTML = `${icon('eye')}<span class="t">${esc(st.peek.title || st.peek.url)}</span>
    <button class="btn" data-a="peekOpen">${icon('open')} Open as Tab</button>
    <button class="ib" data-a="peekClose" title="Close  Esc">${icon('x')}</button>`;
}

// ───────────────────────── actions ─────────────────────────
const actions = {
  toggleSidebar: () => cmd('set', 'sidebarOpen', !st.settings.sidebarOpen),
  back: () => cmd('back'), forward: () => cmd('forward'), reload: () => cmd('reload'),
  newTab: () => openPalette('new'),
  palette: () => openPalette(activeTab()?.url ? 'current' : 'new'),
  closeTab: el => closeAnimated(el.dataset.id),
  toggleTree: el => cmd('toggleTabTree', el.dataset.id),
  permChip: () => { const q = permQueue.find(p => p.tabId === st.activeTabId); if (q) { permOpen = q.id; renderPerm(true); } },
  mute: el => cmd('mute', el.dataset.id),
  space: el => { if (el.dataset.id !== st.activeSpaceId) cmd('switchSpace', el.dataset.id); },
  newSpace: () => prompt({ title: 'New Space', placeholder: 'Name, e.g. Work', extra: 'space', ok: (v, iso) => cmd('addSpace', v || 'Space', null, iso) }),
  spacesMenu: el => cmd('spacesMenu', rectOf(el)),
  spaceMore: () => cmd('spaceMenu', st.activeSpaceId),
  splitEmpty: el => openPalette('split', el.dataset.id),
  toggleFolder: el => {
    const f = sp().folders.find(f => f.id === el.dataset.id);
    if (!f) return;
    el.closest('.folder').classList.toggle('open', !f.open); // animate now; state follows
    cmd('updateFolder', f.id, { open: !f.open });
  },
  feedItem: el => cmd('openFeedItem', el.dataset.folder, el.dataset.url),
  downloads: () => { $('#dlBtn .dot').hidden = true; openDownloads(); },
  dlPopup: el => { $('#dlBtn .dot').hidden = true; cmd('downloadsPopup', rectOf(el)); },
  shield: el => cmd('shieldMenu', rectOf(el)),
  startMenu: el => cmd('startMenu', rectOf(el)),
  extMenu: el => cmd('extMenu', rectOf(el)),
  privacyReport: () => openSettings('privacy'),
  siteInfo: el => { const u = activeTab()?.url; if (!u) openPalette('new'); else if (/^https?:/.test(u)) cmd('siteMenu', rectOf(el)); },
  split: () => cmd('split'),
  winMenu: el => cmd('winMenu', rectOf(el)),
  reader: () => openReader(),
  bookmark: () => cmd('bookmark'),
  zoomReset: () => cmd('zoom', 0),
  openUrl: (el, e) => go(el.dataset.url, e),
  openBm: (el, e) => go(el.dataset.url, e),
  bmFolder: el => cmd('bmFolderMenu', el.dataset.folder, rectOf(el)),
  peekOpen: () => cmd('peekOpen'),
  peekClose: () => cmd('peekClose'),
  findNext: () => find(true), findPrev: () => find(false), findClose: () => closeFind(),
};
function rectOf(el) { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }
function go(url, e) {
  const t = activeTab();
  if (e?.ctrlKey || e?.button === 1) cmd('newTab', url, { active: false });
  else if (t && !t.url) cmd('navigate', url, { tabId: t.id });
  else if (t) cmd('navigate', url);
  else cmd('newTab', url);
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (el && actions[el.dataset.a]) { e.stopPropagation(); actions[el.dataset.a](el, e); return; }
  const tab = e.target.closest('[data-tab]');
  if (tab) cmd('activate', tab.dataset.tab);
});
document.addEventListener('auxclick', e => {
  if (e.button !== 1) return;
  const tab = e.target.closest('[data-tab]');
  if (tab) { e.preventDefault(); closeAnimated(tab.dataset.tab); return; }
  const link = e.target.closest('[data-url]');
  if (link) { e.preventDefault(); go(link.dataset.url, e); }
});
document.addEventListener('contextmenu', e => {
  // Text fields fall through to main, which shows the cut/copy/paste menu.
  if (e.target.closest('input, textarea, [contenteditable=""], [contenteditable="true"]')) return;
  e.preventDefault();
  const tab = e.target.closest('[data-tab]');
  if (tab) return cmd('tabMenu', tab.dataset.tab);
  const dot = e.target.closest('[data-space]');
  if (dot) return cmd('spaceMenu', dot.dataset.space);
  const folder = e.target.closest('.folder-head');
  if (folder) return cmd('folderMenu', folder.dataset.id);
  const bm = e.target.closest('.bm[data-id]');
  if (bm) return cmd('bookmarkMenu', bm.dataset.id, rectOf(bm));
  if (e.target.closest('#sidebar')) cmd('sidebarMenu');
});

// Horizontal swipe on the sidebar moves between spaces.
let swipe = 0, swipeT = 0;
$('#sidebar').addEventListener('wheel', e => {
  if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
  if (Date.now() - swipeT < 500) return;
  swipe += e.deltaX;
  if (Math.abs(swipe) > 120) {
    const i = st.spaces.findIndex(s => s.id === st.activeSpaceId);
    const next = st.spaces[i + (swipe > 0 ? 1 : -1)];
    if (next) cmd('switchSpace', next.id);
    swipe = 0; swipeT = Date.now();
  }
}, { passive: true });

// Split-view divider.
$('#splitter').addEventListener('pointerdown', e => {
  const c = $('#viewport').getBoundingClientRect();
  e.target.setPointerCapture(e.pointerId);
  const move = ev => { const r = (ev.clientX - c.x) / c.width; cmd('splitRatio', r); st.split.ratio = Math.max(.2, Math.min(.8, r)); renderSplit(); };
  const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
});
$('#content').addEventListener('click', e => { if (st?.peek && !e.target.closest('#peekBar')) cmd('peekClose'); });

// ───────────────────────── drag & drop ─────────────────────────
function listFor(zone, folderId) {
  const s = sp();
  if (zone === 'pinned') return s.pinned;
  if (zone === 'folder') return s.folders.find(f => f.id === folderId)?.tabs || [];
  return s.tabs;
}
function zoneOf(el) {
  const z = el.closest('[data-zone]');
  return z ? { zone: z.dataset.zone, folderId: z.dataset.folder || null, el: z } : null;
}
function clearDrop() { $$('.drop-before,.drop-after,.zone-hot,.drop,.drop-group').forEach(x => x.classList.remove('drop-before', 'drop-after', 'zone-hot', 'drop', 'drop-group')); }
document.addEventListener('dragstart', e => {
  const t = e.target.closest?.('[data-tab]');
  if (!t) return;
  dragging = t.dataset.tab;
  t.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/uri-list', st.tabs[dragging]?.url || '');
});
document.addEventListener('dragend', () => { dragging = null; lastSidebarKey = ''; clearDrop(); render(); });
document.addEventListener('dragover', e => {
  const dot = e.target.closest('[data-space]');
  const z = zoneOf(e.target);
  if (!dot && !z) return;
  e.preventDefault();
  clearDrop();
  if (dot) { dot.classList.add('drop'); return; }
  const over = e.target.closest('[data-tab]');
  if (over && z.el.contains(over) && over.dataset.tab !== dragging) {
    const r = over.getBoundingClientRect();
    const horizontal = z.zone === 'pinned' || st.settings.tabLayout === 'top';
    const after = horizontal ? e.clientX > r.x + r.width / 2 : e.clientY > r.y + r.height / 2;
    // The middle of a sidebar tab groups the two tabs; its edges reorder as before.
    const mid = !horizontal && z.zone !== 'pinned' && Math.abs(e.clientY - (r.y + r.height / 2)) < r.height * 0.22;
    over.dataset.group = mid ? '1' : '';
    over.classList.add(mid ? 'drop-group' : after && !horizontal ? 'drop-after' : 'drop-before');
    over.dataset.after = after ? '1' : '';
  } else z.el.classList.add('zone-hot');
});
document.addEventListener('drop', e => {
  e.preventDefault();
  const dot = e.target.closest('[data-space]');
  const z = zoneOf(e.target);
  const url = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
  clearDrop();
  if (!dragging) { if (url && /^https?:/.test(url)) cmd('newTab', url); return; }
  const id = dragging;
  if (dot) return cmd('moveTab', id, { spaceId: dot.dataset.space, zone: 'tabs', index: 0 });
  if (!z) return;
  const list = listFor(z.zone, z.folderId);
  const over = e.target.closest('[data-tab]');
  if (over && over.dataset.group && over.dataset.tab !== id) { over.dataset.group = ''; return cmd('groupTabs', id, over.dataset.tab); }
  let index = list.length;
  if (over && over.dataset.tab !== id && list.includes(over.dataset.tab)) {
    const past = over.dataset.after && over.querySelector('.twisty.shut') && over.dataset.end;   // below a folded branch: after all of it
    index = list.indexOf(past || over.dataset.tab) + (over.dataset.after ? 1 : 0);
  }
  const from = list.indexOf(id);
  if (from >= 0 && from < index) index--;
  cmd('moveTab', id, { zone: z.zone, folderId: z.folderId, index });
});

// ───────────────────────── overlays ─────────────────────────
let overlayToken = 0;
let modalActive = false, closeTimer = null;
async function showOverlay(kind, html, { center = false, cls = '', sharp = false } = {}) {
  const token = ++overlayToken;
  clearTimeout(closeTimer);
  const swapping = !!overlay;
  overlay = { kind };
  const o = $('#overlay');
  const needModal = !modalActive;
  o.className = (center ? 'center ' : '') + cls + (swapping ? ' swap' : '') + (needModal ? ' preparing' : '');
  o.innerHTML = html;
  o.hidden = false;
  $('#shots').classList.remove('unblur');
  $('#shots').classList.toggle('sharp', sharp);
  hoverUrl = '';
  renderSplit();
  if (needModal) {
    modalActive = true;
    const shots = await cmd('modalSnap', { sharp });
    if (token !== overlayToken || !overlay) return o;
    await renderShots(shots);
    if (token !== overlayToken || !overlay) return o;
    await new Promise(r => requestAnimationFrame(r));
    if (token !== overlayToken || !overlay) return o;
    await cmd('modalHide', true);
    if (token !== overlayToken || !overlay) return o;
    requestAnimationFrame(() => {
      if (token !== overlayToken || !overlay) return;
      o.classList.remove('preparing');
      const pq = $('#pq');
      if (pq) { pq.focus(); pq.select(); }
    });
  }
  return o;
}
function closeOverlay(instant = false) {
  if (!overlay) return;
  overlay = null; overlayToken++;
  const o = $('#overlay');
  clearTimeout(closeTimer);
  const finish = () => {
    o.hidden = true; o.innerHTML = ''; o.classList.remove('closing', 'preparing');
    $('#shots').classList.remove('unblur');
    renderShots(st?.peek ? peekShots : []);
    modalActive = false;
    if (!pageKind) cmd('modal', false);
    render();
  };
  if (instant) return finish();
  o.classList.add('closing');
  $('#shots').classList.add('unblur');   // the page comes back into focus
  closeTimer = setTimeout(finish, 160);
}
$('#overlay').addEventListener('mousedown', e => { if (e.target.id === 'overlay') closeOverlay(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (overlay) { e.preventDefault(); closeOverlay(); }
    else if ($('#findbar').classList.contains('open')) closeFind();
  }
});

// ───────────────────────── palette ─────────────────────────
const COMMANDS = [
  { k: 'Split View', i: 'split', s: 'Ctrl+Shift+D', run: () => cmd('split') },
  { k: 'New Private Tab', i: 'glasses', s: 'Ctrl+Shift+N', run: () => cmd('newTab', '', { priv: true }) },
  { k: 'Reopen Closed Tab', i: 'reload', s: 'Ctrl+Shift+T', run: () => cmd('reopen') },
  { k: 'Reader', i: 'reader', s: 'Ctrl+Shift+R', run: () => openReader() },
  { k: 'Find on Page', i: 'search', s: 'Ctrl+F', run: () => openFind() },
  { k: 'Capture Page', i: 'camera', run: () => cmd('capture') },
  { k: 'Capture Full Page', i: 'expand', run: async () => { const s = await cmd('shotCapture', true); if (s) window.openShot?.(s); } },
  { k: 'Close Duplicate Tabs', i: 'layers', run: () => cmd('closeDuplicates') },
  { k: 'Translate Page', i: 'translate', run: () => cmd('translate') },
  { k: 'History', i: 'clock', s: 'Ctrl+H', run: () => openHistory() },
  { k: 'Downloads', i: 'download', s: 'Ctrl+J', run: () => openDownloads() },
  { k: 'Settings', i: 'sliders', s: 'Ctrl+,', run: () => openSettings() },
  { k: 'Memory & Sleeping Tabs', i: 'cpu', run: () => openSettings('performance') },
  { k: 'Sleep Background Tabs', i: 'moon', run: () => cmd('sleepAll') },
  { k: 'Tabs on Top / Side', i: 'sidebar', s: 'Ctrl+Shift+S', run: () => cmd('set', 'tabLayout', st.settings.tabLayout === 'side' ? 'top' : 'side') },
  { k: 'Bookmarks Bar', i: 'bookmark', s: 'Ctrl+Shift+B', run: () => cmd('set', 'bookmarksBar', !st.settings.bookmarksBar) },
  { k: 'New Space', i: 'layers', run: () => actions.newSpace() },
  { k: 'New Folder', i: 'folder', run: () => prompt({ title: 'New Folder', placeholder: 'Folder name', ok: v => cmd('addFolder', v || 'Folder') }) },
  { k: 'New Live Folder (RSS)', i: 'rss', run: () => prompt({ title: 'New Live Folder', placeholder: 'Name', extra: 'feed', ok: (n, f) => f && cmd('addFolder', n || hostOf(f), { feed: f }) }) },
  { k: 'Get Extensions', i: 'puzzle', run: () => cmd('newTab', 'https://chromewebstore.google.com/') },
  { k: 'Clear Browsing Data', i: 'trash', run: () => ask('Clear cookies, site data, cache and history?', 'Clear').then(ok => ok && cmd('clearData')) },
  { k: 'Web Inspector', i: 'terminal', s: 'F12', run: () => cmd('devtools') },
  { k: 'Toggle Glass', i: 'sparkles', run: () => cmd('set', 'glass', !st.settings.glass) },
];

function hl(text, q) {
  const t = esc(text);
  if (!q) return t;
  const i = String(text).toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return t;
  return esc(text.slice(0, i)) + '<b>' + esc(text.slice(i, i + q.length)) + '</b>' + esc(text.slice(i + q.length));
}
// The address dropdown grows out of the address field itself; the page stays visible behind it.
function openPalette(mode = 'new', tabId = null) {
  if (mode === 'tabs') return openTabSearch();
  const t = activeTab();
  const initial = mode === 'current' && t?.url ? t.url : '';
  const label = mode === 'split' ? 'Split View' : mode === 'current' ? '' : t?.private ? 'Private' : 'New Tab';
  const a = $('#addr').getBoundingClientRect();
  const width = Math.min(innerWidth - 24, Math.max(a.width + 16, 640));
  const left = Math.max(12, Math.min(innerWidth - width - 12, a.x + a.width / 2 - width / 2));
  showOverlay('palette', `<div class="sheet palette" style="left:${left}px;top:${a.y - 4}px;width:${width}px">
    <div class="field">${icon('search')}<input id="pq" placeholder="Search or enter website" spellcheck="false" autocomplete="off" value="${esc(initial)}">${label ? `<span class="mode">${label}</span>` : ''}</div>
    <div class="results" id="pres"></div></div>`, { cls: 'anchored', sharp: true });
  const input = $('#pq');
  input.focus(); input.select();
  let items = [], sel = 0, seq = 0, query = '';
  const row = (it, i) => {
    const ic = it.fav !== undefined ? fav(it.fav) : icon(it.icon || 'globe');
    const main = it.query && !it.url && !it.tabId && !it.run
      ? `<span class="t">${hl(it.title, query)}</span><span class="u">— ${esc(it.sub || 'Search')}</span>`
      : `<span class="t">${hl(it.title, query)}</span><span class="u">${hl(it.sub || '', query)}</span>`;
    return (it.head ? `<div class="res-head">${esc(it.head)}</div>` : '') +
      `<div class="res ${i === sel ? 'sel' : ''}" data-i="${i}"><span class="fav">${ic}</span>${main}<span class="k">${esc(it.k || '')}</span></div>`;
  };
  const draw = () => { $('#pres').innerHTML = items.map(row).join(''); select(sel); };
  const select = i => {
    sel = Math.max(0, Math.min(items.length - 1, i));
    $$('#pres .res').forEach(r => r.classList.toggle('sel', +r.dataset.i === sel));
    $('#pres .sel')?.scrollIntoView({ block: 'nearest' });
  };
  const run = (it, e) => {
    if (!it) return;
    closeOverlay();
    if (it.run) return it.run();
    if (it.tabId) return cmd('activate', it.tabId);
    const q = it.url || it.query;
    if (mode === 'split') return cmd('navigate', q, { tabId });
    if (mode === 'current' && t) return cmd('navigate', q, e?.altKey ? { newTab: true } : {});
    if (t && !t.url && !e?.altKey) return cmd('navigate', q, { tabId: t.id });
    return cmd('navigate', q, { newTab: true });
  };
  const fromHistory = h => ({ title: h.title || h.url, sub: h.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), fav: h.fav || '', url: h.url });
  const update = async () => {
    const q = input.value.trim();
    const my = ++seq;
    query = q === initial ? '' : q;
    if (!q || q === initial) {
      const recent = await cmd('recent');
      if (my !== seq) return;
      items = (recent || []).map(fromHistory);
      if (items[0]) items[0].head = 'Recently Visited';
      const cmds = COMMANDS.slice(0, 4).map(c => ({ title: c.k, icon: c.i, k: c.s, run: c.run }));
      if (cmds[0]) cmds[0].head = 'Quick Actions';
      items.push(...cmds);
      sel = 0; draw(); return;
    }
    const cmdQ = q.startsWith('>') ? q.slice(1).trim().toLowerCase() : q.toLowerCase();
    const cmds = COMMANDS.filter(c => c.k.toLowerCase().includes(cmdQ)).slice(0, q.startsWith('>') ? 20 : 3).map(c => ({ title: c.k, icon: c.i, k: c.s, run: c.run }));
    if (q.startsWith('>')) { query = cmdQ; items = cmds; if (items[0]) items[0].head = 'Commands'; sel = 0; draw(); return; }
    const looksUrl = /^\S+\.[a-z]{2,}(\/|:|$)|^\w+:\/\/|^localhost/i.test(q);
    const kw = q.match(/^(\S+)\s+(.+)$/);
    const shortcut = kw && st.settings.siteShortcuts[kw[1].toLowerCase()];
    const engine = st.engines[st.settings.searchEngine] || 'Search';
    const first = shortcut ? { title: `${kw[1]}: ${kw[2]}`, sub: hostOf(shortcut.replace('%s', '')), icon: 'command', query: q, url: undefined }
      : looksUrl ? { title: q, sub: 'Open website', icon: 'globe', query: q, run: undefined, isUrl: true }
      : { title: q, sub: engine, icon: 'search', query: q };
    first.head = 'Suggestions';
    const r = await cmd('suggest', q);
    if (my !== seq) return;
    items = [first];
    const seen = new Set([q.toLowerCase()]);
    const add = (arr, head) => { let firstOfGroup = true; arr.forEach(x => { const key = (x.url || x.query || '').toLowerCase(); if (seen.has(key)) return; seen.add(key); items.push({ ...x, head: firstOfGroup ? head : '' }); firstOfGroup = false; }); };
    if (r) {
      add(r.search.map(s => ({ title: s, sub: engine, icon: 'search', query: s })), '');
      add(r.tabs.map(x => ({ title: x.title || x.url, sub: 'Switch to tab', fav: x.favicon || '', tabId: x.id, url: x.url })), 'Open Tabs');
      add(r.bookmarks.map(b => ({ title: b.title, sub: hostOf(b.url), icon: 'star', url: b.url })), 'Bookmarks');
      add(r.history.map(fromHistory), 'History');
    }
    add(cmds, 'Actions');
    sel = 0; draw();
  };
  input.addEventListener('input', update);
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); select(sel + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); select(sel - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); run(input.value.trim() && sel === 0 && items[0]?.query !== undefined ? { ...items[0], query: input.value.trim() } : items[sel], e); }
  });
  let mx = -1, my_ = -1;
  $('#pres').addEventListener('mousemove', e => {
    if (e.screenX === mx && e.screenY === my_) return; // content moved under a still pointer
    const firstMove = mx < 0; mx = e.screenX; my_ = e.screenY;
    if (firstMove) return;
    const r = e.target.closest('.res'); if (r && +r.dataset.i !== sel) select(+r.dataset.i);
  });
  $('#pres').addEventListener('click', e => { const r = e.target.closest('.res'); if (r) run(items[+r.dataset.i], e); });
  update();
}

// ───────────────────────── find ─────────────────────────
let shellFind = null;   // set while Ctrl+F searches one of Aura's own pages
function shellScope() { return pageKind ? $('#page') : !activeTab()?.url ? $('#start') : null; }
function findInShell(text, forward, next) {
  CSS.highlights?.delete('aura-find'); CSS.highlights?.delete('aura-find-cur');
  const scope = shellFind?.root;
  const say = s => (window.tr || (x => x))(s);
  if (!scope || !text) { $('#findCount').textContent = text ? say('No matches') : ''; return; }
  if (!next || shellFind.text !== text) {
    const q = text.toLowerCase(), ranges = [];
    const w = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('script,style,[hidden]') || !n.parentElement.offsetParent ? 2 : 1 });
    let n;
    while ((n = w.nextNode())) {
      const v = n.nodeValue.toLowerCase();
      for (let i = v.indexOf(q); i >= 0; i = v.indexOf(q, i + q.length)) { const r = new Range(); r.setStart(n, i); r.setEnd(n, i + q.length); ranges.push(r); }
    }
    Object.assign(shellFind, { text, ranges, i: 0 });
  } else if (shellFind.ranges.length) shellFind.i = (shellFind.i + (forward ? 1 : -1) + shellFind.ranges.length) % shellFind.ranges.length;
  const { ranges, i } = shellFind;
  if (!ranges.length) { $('#findCount').textContent = say('No matches'); return; }
  CSS.highlights.set('aura-find', new Highlight(...ranges));
  CSS.highlights.set('aura-find-cur', new Highlight(ranges[i]));
  ranges[i].startContainer.parentElement.scrollIntoView({ block: 'center', behavior: 'smooth' });
  $('#findCount').textContent = say(`${i + 1} of ${ranges.length}`);
}
function openFind() {
  if (window.shotOpen?.()) return;
  const scope = shellScope();
  if (scope) {
    // A page with its own search box (History, Bookmarks) uses that.
    const own = pageKind && $('#page input[type="search"]');
    if (own) { own.focus(); own.select(); return; }
    shellFind = { root: scope };
  } else shellFind = null;
  $('#findbar').classList.add('open');
  const i = $('#findInput');
  i.focus(); i.select();
  if (i.value) { if (shellFind) findInShell(i.value); else cmd('find', i.value); }
}
function closeFind() { $('#findbar').classList.remove('open'); if (shellFind) { findInShell(''); shellFind = null; } else cmd('find', ''); }
function find(forward) { const v = $('#findInput').value; if (!v) return; if (shellFind) findInShell(v, forward, true); else cmd('find', v, { forward, next: true }); }
$('#findInput').addEventListener('input', e => shellFind ? findInShell(e.target.value) : cmd('find', e.target.value));
$('#findInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); find(!e.shiftKey); }
  if (e.key === 'Escape') closeFind();
});

// ───────────────────────── permissions ─────────────────────────
const PERM_TEXT = {
  media: m => m.includes('video') && m.includes('audio') ? 'use your camera and microphone' : m.includes('video') ? 'use your camera' : 'use your microphone',
  geolocation: () => 'know your location', notifications: () => 'send you notifications', 'clipboard-read': () => 'see your clipboard',
  'display-capture': () => 'share your screen', midi: () => 'use MIDI devices', midiSysex: () => 'use MIDI devices', hid: () => 'connect to a device',
  serial: () => 'connect to a serial port', usb: () => 'connect to a USB device', 'idle-detection': () => 'know when you’re away',
  'storage-access': () => 'use its cookies on this site', 'top-level-storage-access': () => 'use its cookies on this site',
};
const PERM_ICON = { media: 'camera', 'display-capture': 'monitor', 'clipboard-read': 'copy', geolocation: 'globe', 'storage-access': 'cookie',
  'top-level-storage-access': 'cookie', midi: 'gamepad', midiSysex: 'gamepad', hid: 'gamepad', serial: 'gamepad', usb: 'gamepad' };
// The bar belongs to the tab that asked: it shows only while that tab is in front, one request at a time, lined up
// under the address bar. Requests a site keeps making after being dismissed wait quietly behind the hand icon.
function renderPerm(force = false) {
  if (!st) return;
  const bar = $('#permbar'), chip = $('#permChip');
  const mine = permQueue.filter(p => p.tabId === st.activeTabId);
  const p = mine.find(q => !q.quiet || q.id === permOpen) || null;
  chip.hidden = !mine.length || (!!p && mine.length === 1);
  bar.classList.toggle('open', !!p);
  alignPermBar();
  if (!p) { permShown = ''; return; }
  if (p.id === permShown && !force) return;   // already showing: don't rebuild under the pointer
  permShown = p.id;
  const tr = window.tr || (s => s);
  const what = (PERM_TEXT[p.permission] || (() => `use “${p.permission}”`))(p.mediaTypes || []);
  const line = esc(tr(`${p.host} wants to ${tr(what)}`)).replace(esc(p.host), `<b>${esc(p.host)}</b>`);
  bar.innerHTML = `<span class="perm-ic">${icon(PERM_ICON[p.permission] || 'hand')}</span><span class="grow" data-no-tr>${line}</span>
    <button class="btn" data-pr="block">Block</button><button class="btn" data-pr="once">Allow this time</button><button class="btn primary" data-pr="allow">Allow</button>
    <button class="ib xs" data-pr="later" title="Not now  Esc">${icon('x')}</button>`;
  const reply = how => {
    cmd('permissionReply', p.id, how === 'allow' || how === 'once', how === 'allow' || how === 'block', how === 'later');
    permQueue.splice(permQueue.indexOf(p), 1); if (permOpen === p.id) permOpen = null; renderPerm();
  };
  bar.querySelectorAll('[data-pr]').forEach(b => b.onclick = () => reply(b.dataset.pr));
  bar.onkeydown = e => { if (e.key === 'Escape') reply('later'); };
}
function alignPermBar() {
  const bar = $('#permbar'), a = $('.addr');
  if (!a || !bar.parentElement) return;
  const pr = bar.parentElement.getBoundingClientRect(), r = a.getBoundingClientRect();
  const width = Math.min(Math.max(r.width, 520), pr.width - 16);
  const left = Math.max(8, Math.min(r.left - pr.left, pr.width - width - 8));
  bar.style.marginLeft = left + 'px'; bar.style.width = width + 'px';
  bar.style.setProperty('--caret', Math.max(16, r.left - pr.left - left + 14) + 'px');
}

// ───────────────────────── prompts & toasts ─────────────────────────
function prompt({ title, value = '', placeholder = '', extra = null, ok }) {
  showOverlay('prompt', `<div class="sheet prompt">
    <h3>${esc(title)}</h3>
    <input id="pv" value="${esc(value)}" placeholder="${esc(placeholder)}" spellcheck="false">
    ${extra === 'feed' ? `<input id="pf" placeholder="Feed address (RSS or Atom) — optional for a live folder" spellcheck="false">` : ''}
    ${extra === 'space' ? `<div class="choice" id="pchoice">
      <button class="opt on" data-iso="0">${icon('layers')}<span><b>Share with ${esc(sp().name)}</b><small>Stay signed in to the same sites. Extensions work here.</small></span></button>
      <button class="opt" data-iso="1">${icon('shield')}<span><b>Start fresh</b><small>Its own cookies, sign-ins and site data, kept apart from every other space. Extensions don’t run here.</small></span></button>
    </div>` : ''}
    <div class="row"><button class="btn" id="pc">Cancel</button><button class="btn primary" id="po">Done</button></div></div>`, { center: true });
  const v = $('#pv'); v.focus(); v.select();
  $$('#pchoice .opt').forEach(o => o.onclick = () => { $$('#pchoice .opt').forEach(x => x.classList.toggle('on', x === o)); v.focus(); });
  const done = () => { const a = v.value.trim(), b = extra === 'space' ? $('#pchoice .opt.on')?.dataset.iso === '1' : $('#pf')?.value.trim(); closeOverlay(); ok(a, b); };
  $('#po').onclick = done; $('#pc').onclick = closeOverlay;
  $$('#overlay input').forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') done(); }));
}
function ask(text, okLabel = 'OK', danger = false) {
  return new Promise(resolve => {
    const prev = overlay?.kind;
    showOverlay('ask', `<div class="sheet prompt"><h3>${esc(text)}</h3><p class="muted" style="margin:0">This can’t be undone.</p>
      <div class="row"><button class="btn" id="ac">Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" id="ao">${esc(okLabel)}</button></div></div>`, { center: true });
    const done = v => { closeOverlay(); resolve(v); };
    $('#ao').onclick = () => done(true);
    $('#ac').onclick = () => done(false);
    $('#ao').focus();
  });
}
function promptFromMain(e) {
  const ok = {
    renameSpace: v => v && cmd('updateSpace', e.id, { name: v }),
    renameFolder: v => v && cmd('updateFolder', e.id, { name: v }),
    newSpace: (v, iso) => cmd('addSpace', v || 'Space', null, iso),
    folderWithTab: v => cmd('addFolder', v || 'Folder', { tabId: e.tabId }),
    newFolder: v => cmd('addFolder', v || 'Folder'),
    newLiveFolder: (n, f) => f && cmd('addFolder', n || hostOf(f), { feed: f }),
    renameBookmark: v => v && cmd('updateBookmark', e.id, { title: v }),
    bookmarkFolder: v => v && cmd('updateBookmark', e.id, { folder: v.trim() }),
  }[e.kind];
  if (ok) prompt({ title: e.title, value: e.value || '', placeholder: e.placeholder || '', extra: e.kind === 'newLiveFolder' ? 'feed' : e.kind === 'newSpace' ? 'space' : null, ok });
}
function toast(text, action) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${esc(text)}</span>${action ? `<button class="btn">${esc(action.label)}</button>` : ''}`;
  if (action) el.querySelector('button').onclick = () => { cmd(action.cmd, action.arg); el.remove(); };
  $('#toasts').appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 220); }, action ? 6000 : 2600);
}

// ───────────────────────── downloads ─────────────────────────
const fmt = n => n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
function openDownloads() {
  showOverlay('downloads', `<div class="sheet panel"><div class="panel-head"><h3>Downloads</h3><button class="btn" data-dl="clear">Clear</button></div><div class="panel-body" id="dl"></div></div>`);
  $('#overlay').onclick = e => {
    const b = e.target.closest('[data-dl]');
    if (!b) return;
    const map = { clear: 'clearDownloads', open: 'openDownload', show: 'showDownload', cancel: 'cancelDownload', resume: 'resumeDownload', openwith: 'openDownloadWith' };
    cmd(map[b.dataset.dl], b.dataset.id);
  };
  drawDownloads();
}
function drawDownloads() {
  const el = $('#dl');
  if (!el) return;
  el.innerHTML = st.downloads.length ? st.downloads.map(d => {
    const pct = d.total ? Math.round(d.received / d.total * 100) : 0;
    const sub = d.state === 'progressing' ? `${fmt(d.received)}${d.total ? ' of ' + fmt(d.total) : ''}` : d.state === 'completed' ? fmt(d.received || d.total) + (d.risky ? ' · can make changes to your PC' : '') : d.state === 'cancelled' ? 'Cancelled' : d.resume || d.stalled ? `Stopped at ${fmt(d.received)}` : 'Connection lost · trying again…';
    return `<div class="list-row"><span class="fav">${icon('download')}</span>
      <span class="main"><b>${esc(d.name)}</b><small>${esc(sub)} · ${esc(hostOf(d.url))}</small>${d.state === 'progressing' ? `<div class="meter"><span style="width:${pct}%"></span></div>` : ''}</span>
      <span class="actions" style="opacity:1">
        ${d.state === 'completed' ? `<button class="ib xs" data-dl="open" data-id="${d.id}" title="Open">${icon('open')}</button><button class="ib xs" data-dl="openwith" data-id="${d.id}" title="Open with…">${icon('sliders')}</button><button class="ib xs" data-dl="show" data-id="${d.id}" title="Show in folder">${icon('folder')}</button>` : ''}
        ${d.state === 'progressing' ? `<button class="ib xs" data-dl="cancel" data-id="${d.id}" title="Cancel">${icon('x')}</button>` : ''}
        ${d.resume || d.stalled ? `<button class="ib xs" data-dl="resume" data-id="${d.id}" title="Resume">${icon('reload')}</button>` : ''}
      </span></div>`;
  }).join('') : `<div class="empty">Downloads go straight to your Downloads folder.</div>`;
}

// ───────────────────────── reader ─────────────────────────
let readerSize = 19, readerTheme = 'auto';
async function openReader(pre) {
  const a = pre && pre.content ? pre : await cmd('reader');
  if (!a || !a.content) return toast('Reader isn’t available for this page');
  showOverlay('reader', `<div class="sheet panel reader">
    <div class="panel-head"><h3>${esc(a.site || hostOf(a.url))}</h3>
      <div class="tabs-seg"><button data-rt="auto">Auto</button><button data-rt="light">Light</button><button data-rt="sepia">Sepia</button><button data-rt="dark">Dark</button></div>
      <button class="ib" data-rs="-1" title="Smaller">${icon('type', 'sm')}</button><button class="ib" data-rs="1" title="Larger">${icon('type')}</button>
      <button class="ib" id="rclose" title="Close  Esc">${icon('x')}</button></div>
    <iframe id="rframe" sandbox referrerpolicy="no-referrer"></iframe></div>`, { center: true });
  const draw = () => {
    const dark = readerTheme === 'dark' || (readerTheme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    const [bg, fg, mut] = readerTheme === 'sepia' ? ['#f8f1e3', '#3b3226', '#8a7b66'] : dark ? ['#1c1c1e', '#e5e5ea', '#8e8e93'] : ['#ffffff', '#1d1d1f', '#86868b'];
    $('#rframe').srcdoc = `<!doctype html><html><head><meta charset="utf-8"><base href="${esc(a.url)}"><style>
      body{margin:0;background:${bg};color:${fg};font:${readerSize}px/1.65 "Iowan Old Style","Georgia","Segoe UI Variable Text",serif;-webkit-font-smoothing:antialiased}
      main{max-width:680px;margin:0 auto;padding:48px 28px 96px} h1{font:700 1.7em/1.2 "Segoe UI Variable Display","Segoe UI",sans-serif;letter-spacing:-.02em;margin:0 0 .3em}
      .by{color:${mut};font:14px "Segoe UI",sans-serif;margin-bottom:2.2em} img,video,figure{max-width:100%;height:auto;border-radius:8px} a{color:#0a84ff}
      pre,code{font-family:Consolas,monospace;font-size:.85em;background:rgba(127,127,127,.12);border-radius:6px} pre{padding:12px;overflow:auto}
      blockquote{margin:1em 0;padding-left:1em;border-left:3px solid ${mut};color:${mut}} table{border-collapse:collapse} td,th{padding:4px 8px;border:1px solid rgba(127,127,127,.25)}
    </style></head><body><main><h1>${esc(a.title)}</h1><div class="by">${esc(a.byline || '')}</div>${a.content}</main></body></html>`;
    $$('[data-rt]').forEach(b => b.classList.toggle('on', b.dataset.rt === readerTheme));
  };
  $$('[data-rt]').forEach(b => b.onclick = () => { readerTheme = b.dataset.rt; draw(); });
  $$('[data-rs]').forEach(b => b.onclick = () => { readerSize = Math.max(14, Math.min(28, readerSize + +b.dataset.rs)); draw(); });
  $('#rclose').onclick = closeOverlay;
  draw();
}

