// Aura — a calm, private browser for Windows, built on Chromium (via Electron).
const {
  app, BaseWindow, WebContentsView, session, ipcMain, Menu, nativeTheme, nativeImage,
  dialog, shell, clipboard, webContents: WebContents, net, screen, Notification,
} = require('electron');
const path = require('path');
const I18N = require('./ui/i18n.js');
// Interface language: English in the code, others from ui/i18n.js. Set once the app is ready.
let tr = s => s;
let langDict = null;
function applyLang() {
  const code = I18N.pick(S.settings.language, app.getLocale());
  langDict = null;
  if (code !== 'en') {
    try {
      const dir = path.join(__dirname, 'ui', 'locales');
      langDict = I18N.parse(require('fs').readFileSync(path.join(dir, 'keys.txt'), 'utf8'), require('fs').readFileSync(path.join(dir, code + '.txt'), 'utf8'));
    } catch {}
  }
  tr = I18N.make(langDict ? code : 'en', langDict);
}
const fs = require('fs');
const os = require('os');
const { JsonFile } = require('./store');
let H = {}; // feature hooks, filled in once commands exist

app.setName('Aura');
if (process.env.AURA_DATA) app.setPath('userData', process.env.AURA_DATA);
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

const USER_DATA = app.getPath('userData');
const uid = () => Math.random().toString(36).slice(2, 10);

// ───────────────────────── persisted state ─────────────────────────
const SITE_SHORTCUTS = {
  yt: 'https://www.youtube.com/results?search_query=%s',
  w: 'https://en.wikipedia.org/w/index.php?search=%s',
  gh: 'https://github.com/search?q=%s',
  r: 'https://www.reddit.com/search/?q=%s',
  map: 'https://www.openstreetmap.org/search?query=%s',
  tw: 'https://www.twitch.tv/search?term=%s',
  steam: 'https://store.steampowered.com/search/?term=%s',
};
const AURA_SEARCH = 'https://aurasearch.itsmello.cloud';
const ENGINES = {
  duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s', suggest: 'https://duckduckgo.com/ac/?type=list&q=%s' },
  aura: { name: 'Aura Search', url: AURA_SEARCH + '/search?q=%s', suggest: AURA_SEARCH + '/ac?q=%s' },
  brave: { name: 'Brave Search', url: 'https://search.brave.com/search?q=%s', suggest: 'https://search.brave.com/api/suggest?q=%s' },
  startpage: { name: 'Startpage', url: 'https://www.startpage.com/do/search?q=%s', suggest: null },
  ecosia: { name: 'Ecosia', url: 'https://www.ecosia.org/search?q=%s', suggest: 'https://ac.ecosia.org/autocomplete?type=list&q=%s' },
  google: { name: 'Google', url: 'https://www.google.com/search?q=%s', suggest: 'https://suggestqueries.google.com/complete/search?client=firefox&q=%s' },
  bing: { name: 'Bing', url: 'https://www.bing.com/search?q=%s', suggest: null },
};

const SPACE_COLORS = [['#9cc9f5', 'Baby Blue'], ['#c3b4f2', 'Lavender'], ['#9ad9bd', 'Mint'], ['#f7bfa0', 'Peach'], ['#f3adc3', 'Blush'], ['#f0d68a', 'Butter'], ['#d9b2ea', 'Lilac'], ['#a8dfe6', 'Aqua'], ['#8e8e93', 'Graphite']];
const OLD_COLORS = { '#0a84ff': '#9cc9f5', '#30d158': '#9ad9bd', '#ff9f0a': '#f7bfa0', '#ff375f': '#f3adc3', '#bf5af2': '#d9b2ea', '#64d2ff': '#a8dfe6', '#636366': '#c3b4f2', '#5e7a8a': '#9cc9f5', '#6b7f6b': '#9ad9bd', '#8a7560': '#f7bfa0', '#8a6670': '#f3adc3', '#73688a': '#c3b4f2' };
const firstSpace = { id: 'sp-' + uid(), name: 'Personal', color: '#9cc9f5', icon: '', pinned: [], folders: [], tabs: [], activeTabId: null };
const DEFAULTS = {
  settings: {
    searchEngine: 'duckduckgo', suggestions: true, customSearch: '', language: 'auto',
    tabLayout: 'side', sidebarOpen: true, sidebarWidth: 252, bookmarksBar: false,
    adblock: true, blockThirdPartyCookies: true, gpc: true, httpsFirst: true, httpsOnly: false, tabTree: true,
    sleepAfterMin: 20, archiveAfterHours: 0, gameMode: true, hardwareAcceleration: true,
    glass: true, crayon: true,
    reduceMotion: false, darkenPages: false, theme: 'system', wallpaper: { type: 'gradient', value: 'graphite' }, look: 2,
    siteShortcuts: SITE_SHORTCUTS, syncFolder: '', adblockAllow: [], translateTo: '',
    // general
    startup: 'restore', startClock: true, startRecent: true, startFavourites: true, startFrequent: true, startReport: true,
    askDownload: false, downloadDir: '', fullUrl: false, defaultZoom: 0,
    // privacy
    stripTracking: true, trimReferrer: true, dnt: false, blockPopups: true, autoplay: 'allow',
    clearHistoryOnExit: false, clearCookiesOnExit: false,
    permDefault: { notifications: 'ask', geolocation: 'ask', media: 'ask', 'clipboard-read': 'ask', 'display-capture': 'ask' },
    // performance
    throttleBackground: true, smoothScrolling: true, adaptiveGlass: true, pinnedExtensions: [], disabledExtensions: {},
    onboarded: false, shortcuts: {},
  },
  stats: { blocked: 0, since: Date.now() },
  spaces: [firstSpace],
  activeSpaceId: firstSpace.id,
  tabs: {},
  bookmarks: [],
  zoom: {},
  permissions: {},
  window: { width: 1360, height: 860 },
};
const store = new JsonFile(path.join(USER_DATA, 'state.json'), DEFAULTS);
const S = store.data;
if (!S.pastel) { S.pastel = 1; for (const sp of S.spaces || []) { if (OLD_COLORS[sp.color]) sp.color = OLD_COLORS[sp.color]; else if (sp.color === '#8e8e93') { const used = S.spaces.map(s => s.color); sp.color = (SPACE_COLORS.find(([c]) => !used.includes(c)) || SPACE_COLORS[0])[0]; } } }
const historyStore = new JsonFile(path.join(USER_DATA, 'history.json'), { items: [] });
store.serialize = () => {
  const priv = new Set(Object.values(S.tabs).filter(t => t.private).map(t => t.id));
  const tabs = Object.fromEntries(Object.entries(S.tabs).filter(([id]) => !priv.has(id)));
  const spaces = S.spaces.map(sp => ({
    ...sp,
    tabs: sp.tabs.filter(id => !priv.has(id)),
    activeTabId: priv.has(sp.activeTabId) ? null : sp.activeTabId,
    folders: sp.folders.map(f => ({ ...f, tabs: f.tabs.filter(id => !priv.has(id)) })),
  }));
  const out = { ...S, tabs, spaces };
  writeSync(out);
  return out;
};

// ─────────────────── switches set before the engine starts ───────────────────
// No crash reporting, no phoning home, no hyperlink-auditing pings.
app.commandLine.appendSwitch('no-pings');
// Middle-click autoscroll, as in Chrome and Edge on Windows (Electron leaves it off).
app.commandLine.appendSwitch('enable-blink-features', 'MiddleClickAutoscroll');
app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled');
app.commandLine.appendSwitch('disable-domain-reliability');
app.commandLine.appendSwitch('disable-breakpad');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'default_public_interface_only');
const features = ['TouchpadOverscrollHistoryNavigation', 'WindowsScrollingPersonality', 'PercentBasedScrolling'];
if (S.settings.darkenPages) features.push('WebContentsForceDark');
if (S.settings.blockThirdPartyCookies) features.push('ThirdPartyStoragePartitioning');
app.commandLine.appendSwitch('enable-features', features.join(','));
if (S.settings.smoothScrolling) app.commandLine.appendSwitch('enable-smooth-scrolling');
app.commandLine.appendSwitch('disable-features', 'BackForwardCache,InterestFeedContentSuggestions,MediaRouter,OptimizationHints,PrivacySandboxSettings4,Translate,SpareRendererForSitePerProcess,AutofillServerCommunication,CertificateTransparencyComponentUpdater,HeavyAdPrivacyMitigations,GlobalMediaControls,AutofillEnableAccountWalletStorage');
app.commandLine.appendSwitch('disk-cache-size', String(256 * 1024 * 1024));
if (!S.settings.hardwareAcceleration) app.disableHardwareAcceleration();

const CHROME_MAJOR = process.versions.chrome.split('.')[0];
const UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_MAJOR}.0.0.0 Safari/537.36`;
app.userAgentFallback = UA;

// ───────────────────────── runtime ─────────────────────────
let win = null, shellView = null, peekView = null, extensions = null, blocker = null;
let browseSession = null, privateSession = null;
const spaceSessions = new Map(); // spaceId -> session, for spaces with their own cookies
function spaceSession(id) {
  if (spaceSessions.has(id)) return spaceSessions.get(id);
  const sess = session.fromPartition('persist:space-' + id);
  hardenSession(sess);
  sess.registerPreloadScript({ type: 'frame', id: 'aura-tab', filePath: path.join(__dirname, 'preload-tab.js') });
  spaceSessions.set(id, sess);
  applyAdblock();
  return sess;
}
function sessionFor(t) {
  if (!t) return browseSession;
  if (t.private) return privateSession;
  const sp = space(t.spaceId);
  return sp?.isolated ? spaceSession(sp.id) : browseSession;
}
const rt = new Map();            // tabId -> { view, loading, canBack, canFwd, audible, muted, blocked, crashed, mem }
const wcToTab = new Map();       // webContents.id -> tabId
let contentRect = { x: 0, y: 0, width: 800, height: 600 };
let modalOpen = false, fullscreenTabId = null, peek = null, peekFresh = false;
let split = null;                // { a, b, ratio }
let focusedSplit = null;
const closedStack = [];
const downloads = [];
const pendingPerms = new Map();   // id -> { cbs, key, tabId }
// A tab that navigates or closes takes its unanswered requests with it (answered "no", not remembered).
function dropPermRequests(tabId) {
  for (const [pid, p] of pendingPerms) if (p.tabId === tabId) { pendingPerms.delete(pid); p.cbs.forEach(cb => cb(false)); ui('permissionGone', { id: pid }); }
}
const blockedTotals = { session: 0 };

const T = id => S.tabs[id];
const space = id => S.spaces.find(s => s.id === id);
const activeSpace = () => space(S.activeSpaceId) || S.spaces[0];
const activeTabId = () => {
  const sp = activeSpace();
  if (split && focusedSplit && (sp.activeTabId === split.a || sp.activeTabId === split.b)) return focusedSplit;
  return sp.activeTabId;
};
const tabOfWc = wc => wc && wcToTab.get(wc.id);
const hostOf = url => { try { return new URL(url).hostname; } catch { return ''; } };
const isWeb = url => /^(https?|file|chrome-extension):/i.test(url || '');
const MAX_URL_LEN = 8192;
function isExtensionLoopUrl(url) {
  if (!url || typeof url !== 'string') return false;
  if (url.length > MAX_URL_LEN && /^chrome-extension:/i.test(url)) return true;
  if (/^chrome-extension:\/\//i.test(url)) {
    const hits = url.match(/chrome-extension(?::|%3a)/gi);
    if (hits && hits.length >= 3) return true;
  }
  return false;
}

function ui(type, data = {}) { shellView?.webContents.send('ui', { type, ...data }); }
function toast(text, action) { ui('toast', { text: tr(text), action: action && { ...action, label: tr(action.label) } }); }

let pushTimer = null;
// State goes to the interface at most ~30 times a second; background counters
// (blocked requests) wait longer so they never compete with scrolling.
let lastSent = '';
const ENGINE_NAMES = Object.fromEntries(Object.entries(ENGINES).map(([k, v]) => [k, v.name]));
let shortcutDefsCache = null;
let extListCache = null;
function invalidateExtCache() { extListCache = null; }
function push(delay = 33) {
  if (pushTimer) return;
  pushTimer = setTimeout(() => {
    pushTimer = null;
    if (!shellView) return;
    const out = snapshot();
    const snap = JSON.stringify(out);
    if (snap === lastSent) return;
    lastSent = snap;
    shellView.webContents.send('state', out);
    store.save(1500);
  }, delay);
}

let lazyTimer = null;
function lazyPush() { if (!lazyTimer) lazyTimer = setTimeout(() => { lazyTimer = null; push(); }, 750); }

function snapshot() {
  const tabs = {};
  for (const t of Object.values(S.tabs)) {
    const r = rt.get(t.id) || {};
    tabs[t.id] = {
      ...t, sleeping: !r.view, loading: !!r.loading, canBack: !!r.canBack, canFwd: !!r.canFwd,
      audible: !!r.audible, muted: !!r.muted, blocked: r.blocked || 0, crashed: !!r.crashed,
      mem: r.mem || 0, wcId: r.view?.webContents.id ?? null,
      zoom: S.zoom[hostOf(t.url)] || 0,
      adblockOff: S.settings.adblockAllow.includes(hostOf(t.url)),
    };
  }
  const out = {
    settings: S.settings, lang: tr.lang || 'en', engines: ENGINE_NAMES,
    spaces: S.spaces, activeSpaceId: S.activeSpaceId, tabs, activeTabId: activeTabId(),
    bookmarks: S.bookmarks, split, focusedSplit, fullscreenTabId, peek: peek && { url: peek.url, title: peek.title },
    downloads: downloads.map(d => ({ ...d, item: undefined })), blockedTotal: blockedTotals.session, stats: S.stats,
    canClose: closedStack.length > 0, maximized: win?.isMaximized(), dark: nativeTheme.shouldUseDarkColors,
    extensions: extListCache || (extListCache = allExtensionsList()),
    shortcutDefs: shortcutDefsCache || (shortcutDefsCache = SHORTCUTS.map(({ id, group, label, def }) => ({ id, group, label, def }))),
    platform: process.platform, versions: { chrome: process.versions.chrome, electron: process.versions.electron, app: app.getVersion() },
  };
  H.snapshot?.(out);
  return out;
}

// ───────────────────────── input → URL ─────────────────────────
// Thin, rounded, track-less scrollbars on every site, matching Aura.
const SCROLLBAR_CSS = `
::-webkit-scrollbar { width: 10px; height: 10px; background: transparent; }
::-webkit-scrollbar-track, ::-webkit-scrollbar-corner { background: transparent; }
::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
::-webkit-scrollbar-thumb { background: rgba(128,128,128,.42); border-radius: 10px; border: 3px solid transparent; background-clip: content-box; min-height: 40px; }
::-webkit-scrollbar-thumb:hover { background-color: rgba(128,128,128,.7); border-width: 2px; }
::-webkit-scrollbar-thumb:active { background-color: rgba(128,128,128,.85); }
* { scrollbar-width: thin !important; scrollbar-color: rgba(128,128,128,.5) transparent !important; }`;
const TRACKING = /^(utm_\w+|fbclid|gclid|gclsrc|dclid|gbraid|wbraid|msclkid|mc_cid|mc_eid|yclid|igshid|_hsenc|_hsmi|mkt_tok|oly_anon_id|oly_enc_id|vero_id|twclid|ttclid|s_cid|ref_src|si)$/i;
function cleanUrl(url) {
  if (!S.settings.stripTracking || !/^https?:/i.test(url)) return url;
  try {
    const u = new URL(url);
    let changed = false;
    for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k) && !(k === 'si' && !/youtu|spotify/.test(u.hostname))) { u.searchParams.delete(k); changed = true; }
    return changed ? u.toString() : url;
  } catch { return url; }
}
function resolveInput(text) { const r = resolveInputRaw(text); return cleanUrl(r); }
function resolveInputRaw(text) {
  text = (text || '').trim();
  if (!text) return '';
  const kw = text.match(/^(\S+)\s+(.+)$/);
  if (kw && S.settings.siteShortcuts[kw[1].toLowerCase()]) {
    return S.settings.siteShortcuts[kw[1].toLowerCase()].replace('%s', encodeURIComponent(kw[2]));
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text) || /^(about|data|mailto|view-source|chrome-extension):/i.test(text)) return text;
  if (/^localhost(:\d+)?(\/|$)/i.test(text) || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/|$)/.test(text)) return 'http://' + text;
  if (!/\s/.test(text) && /^[^/]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(text)) {
    return (S.settings.httpsFirst ? 'https://' : 'http://') + text;
  }
  return searchUrl(text);
}
function searchUrl(q) {
  const tpl = S.settings.searchEngine === 'custom' && S.settings.customSearch.includes('%s')
    ? S.settings.customSearch : (ENGINES[S.settings.searchEngine] || ENGINES.duckduckgo).url;
  return tpl.replace('%s', encodeURIComponent(q));
}

// ───────────────────────── tabs ─────────────────────────
const PAGE_TITLES = { settings: 'Settings', history: 'History' };
function createTab({ url = '', spaceId = S.activeSpaceId, active = true, priv = false, after = null, folderId = null, adoptWebContents = null, opener = null } = {}) {
  const id = 't-' + uid();
  S.tabs[id] = { id, url, title: PAGE_TITLES[(url.match(/^aura:\/\/(\w+)/) || [])[1]] || '', favicon: '', spaceId, lastActive: Date.now(), keepAwake: false, private: priv, unread: 0 };
  const sp = space(spaceId) || activeSpace();
  S.tabs[id].spaceId = sp.id;
  if (opener && T(opener)) S.tabs[id].opener = opener;
  const home = after && listOf(sp, after);   // a tab opened from another lands in the same list (sidebar or folder)
  if (home) {
    const i = home.indexOf(after);
    home.splice((opener ? subtreeEnd(home, after) : i) + 1, 0, id);
  } else if (folderId) {
    sp.folders.find(f => f.id === folderId)?.tabs.push(id);
  } else sp.tabs.unshift(id);
  rt.set(id, {});
  if (url || adoptWebContents) ensureView(id, adoptWebContents);
  if (active) activateTab(id); else push();
  return id;
}

// ── Tab tree. A tab remembers the tab it was opened from (t.opener). In a list, a tab is shown under its opener
// when it follows it directly or after its opener's other descendants.
function listOf(sp, id) {
  if (sp.tabs.includes(id)) return sp.tabs;
  return sp.folders.find(f => f.tabs.includes(id))?.tabs || null;
}
function descendsFrom(id, root) {
  for (let p = T(id)?.opener, n = 0; p && n < 50; p = T(p)?.opener, n++) if (p === root) return true;
  return false;
}
// Index of the last tab in root's subtree (root itself when it has none).
function subtreeEnd(list, root) {
  let j = list.indexOf(root);
  while (j + 1 < list.length && descendsFrom(list[j + 1], root)) j++;
  return j;
}

// A tab that exists but hasn't loaded yet — used when importing many open tabs.
function addSleepingTab(url, title, spaceId) {
  if (!/^https?:/.test(url)) return null;
  const id = 't-' + uid();
  const sp = space(spaceId) || activeSpace();
  S.tabs[id] = { id, url, title: title || '', favicon: '', spaceId: sp.id, lastActive: Date.now(), keepAwake: false, private: false, unread: 0 };
  sp.tabs.push(id);
  rt.set(id, {});
  return id;
}

function ensureView(id, adoptWebContents = null) {
  const t = T(id), r = rt.get(id) || {};
  rt.set(id, r);
  if (r.view) return r.view;
  if ((!t.url || t.url.startsWith('aura:')) && !adoptWebContents) return null;
  const sess = sessionFor(t);
  const view = adoptWebContents
    ? new WebContentsView({ webContents: adoptWebContents })
    : new WebContentsView({ webPreferences: { session: sess, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, plugins: true,
        autoplayPolicy: S.settings.autoplay === 'block' ? 'document-user-activation-required' : 'no-user-gesture-required', backgroundThrottling: S.settings.throttleBackground } });
  view.setBorderRadius(10);
  view.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#1c1c1e' : '#ffffff');
  view.setVisible(false);
  win.contentView.addChildView(view);
  r.view = view; r.crashed = false;
  wireTab(id, view.webContents);
  if (view.webContents.session === browseSession) extensions?.addTab(view.webContents, win);
  if (!adoptWebContents) view.webContents.loadURL(t.url).catch(() => {});
  if (peekView) { win.contentView.removeChildView(peekView); win.contentView.addChildView(peekView); }
  return view;
}

// …and a page that paints no background of its own and has no dark theme gets white paper behind it, as in
// every browser. Without this, plain pages showed black text on Aura's dark grey.
function paperBackdrop(id, wc) {
  const probe = `(() => { const see = c => c && c !== 'transparent' && !/^rgba\\(.*,\\s*0\\)$/.test(c);
    const h = getComputedStyle(document.documentElement), b = document.body && getComputedStyle(document.body);
    return see(h.backgroundColor) || see(b && b.backgroundColor) || /dark/.test(h.colorScheme); })()`;
  wc.executeJavaScriptInIsolatedWorld(999, [{ code: probe }]).then(own => {
    if (!own && !wc.isDestroyed()) rt.get(id)?.view?.setBackgroundColor('#ffffff');
  }).catch(() => {});
}

function wireTab(id, wc) {
  wcToTab.set(wc.id, id);
  H.wireTab?.(id, wc);
  const r = () => rt.get(id) || {};
  const t = () => T(id);
  wc.setWebRTCIPHandlingPolicy('default_public_interface_only');
  wc.setWindowOpenHandler(details => openHandler(id, details));
  wc.on('page-title-updated', (e, title) => {
    if (!t()) return;
    t().title = title;
    const m = title.match(/^\((\d+)\+?\)/);
    t().unread = m ? +m[1] : 0;
    updateHistoryTitle(wc.getURL(), title);
    push();
  });
  wc.on('page-favicon-updated', (e, icons) => { if (t()) { t().favicon = icons[0] || ''; if (!t().private) updateHistory(wc.getURL(), { fav: t().favicon }); push(); } });
  wc.on('did-start-loading', () => {
    const rr = r();
    rr.loading = true;
    armStallWatchdog(id, wc);
    push();
  });
  wc.on('did-stop-loading', () => {
    const rr = r();
    rr.loading = false;
    clearStallWatchdog(id);
    push();
    if (id === activeTabId()) ambientSoon();
  });
  // Cold-boot / fresh-PC-startup recovery: if Windows' network or Chromium's built-in DoH resolver
  // isn't ready yet when Aura first opens, flush stale sockets, fall back to OS DNS (unless strict),
  // and retry the page automatically instead of making the user restart Aura.
  const NET_RETRY_CODES = new Set([-7, -21, -105, -106, -109, -118, -137, -379, -800, -801, -802, -803, -804, -805, -806]);
  wc.on('did-fail-load', (e, code, _desc, url, isMainFrame) => {
    if (!isMainFrame) return;
    clearStallWatchdog(id);
    if (!url || !/^https?:/.test(url) || !NET_RETRY_CODES.has(code)) return;
    const rr = r();
    const coldBoot = (Date.now() - appStartedAt) < 60000;
    const tries = rr.netRetries || 0;
    if (!coldBoot && tries >= 1) return;
    if (tries >= 2) return;
    rr.netRetries = tries + 1;
    if (!S.settings.dnsStrict) H.fallbackOsDns?.();
    wc.session.closeAllConnections().catch(() => {});
    setTimeout(() => {
      if (wc.isDestroyed()) return;
      const cur = T(id);
      if (cur && (cur.url === url || !cur.url)) wc.loadURL(url).catch(() => {});
    }, tries === 0 ? 1200 : 2500);
  });
  const nav = (e, url, code, _status, isMainFrame = true) => {
    if (!t() || !isMainFrame) return;
    if (isExtensionLoopUrl(url) || (url && url.length > MAX_URL_LEN)) {
      try { wc.stop(); } catch {}
      const extId = (url.match(/^chrome-extension:\/\/([a-p]{32})/i) || [])[1];
      const extName = extId && browseSession?.extensions.getExtension(extId)?.name;
      toast(extName ? `Stopped redirect loop from extension "${extName}"` : 'Stopped extension redirect loop');
      return;
    }
    // Aura's own pages (the HTTPS-only warning) show the site they are about and stay out of history.
    const shown = H.displayUrl?.(url, wc);
    if (shown) url = shown;
    const before = t().url;
    t().url = url;
    if (before !== url) H.onNavigated?.(id, before, url);
    r().canBack = wc.navigationHistory.canGoBack();
    r().canFwd = wc.navigationHistory.canGoForward();
    if (e && code !== undefined) r().blocked = 0;
    const z = S.zoom[hostOf(url)] ?? S.settings.defaultZoom;
    wc.setZoomLevel(z || 0);
    if (!t().private && !shown) addHistory(url, wc.getTitle());
    push();
  };
  wc.on('did-navigate', (e, url, code) => { r().netRetries = 0; r().stallRetries = 0; clearStallWatchdog(id); dropPermRequests(id); nav(e, url, code); });
  wc.on('did-navigate-in-page', (e, url, isMainFrame) => nav(null, url, undefined, null, isMainFrame));
  wc.on('audio-state-changed', e => { r().audible = e.audible; H.onAudio?.(id, e.audible); push(); });
  wc.on('render-process-gone', (e, d) => {
    if (d.reason === 'clean-exit' || !rt.get(id)?.view) return;
    setImmediate(() => { sleepTab(id); const rr = rt.get(id); if (rr) rr.crashed = true; layout(); push(); });
  });
  wc.on('update-target-url', (e, url) => { if (id === activeTabId() || (split && (split.a === id || split.b === id))) ui('hover', { url }); });
  wc.on('found-in-page', (e, res) => ui('found', { active: res.activeMatchOrdinal, total: res.matches }));
  wc.on('focus', () => { if (split && (split.a === id || split.b === id) && focusedSplit !== id) { focusedSplit = id; push(); } });
  wc.on('before-input-event', (e, input) => onInput(e, input));
  wc.on('context-menu', (e, params) => pageMenu(id, wc, params));
  wc.on('enter-html-full-screen', () => { fullscreenTabId = id; win.setFullScreen(true); layout(); push(); });
  wc.on('leave-html-full-screen', () => { fullscreenTabId = null; win.setFullScreen(false); layout(); push(); });
  wc.on('dom-ready', () => { clearStallWatchdog(id); if (/^https?:|^file:/.test(wc.getURL())) { wc.insertCSS(SCROLLBAR_CSS).catch(() => {}); paperBackdrop(id, wc); } H.domReady?.(wc); });
  // Each new page starts on the dark backdrop (no white flash in dark mode)…
  wc.on('did-start-navigation', d => {
    if (d.isMainFrame && (isExtensionLoopUrl(d.url) || (d.url && d.url.length > MAX_URL_LEN))) {
      try { wc.stop(); } catch {}
      return;
    }
    if (d.isMainFrame && !d.isSameDocument) rt.get(id)?.view?.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#1c1c1e' : '#ffffff');
  });
  wc.on('will-navigate', (e, url) => {
    if (isExtensionLoopUrl(url) || (url && url.length > MAX_URL_LEN)) { e.preventDefault(); try { wc.stop(); } catch {} return; }
    if (!isWeb(url) && !/^(about|data|blob|javascript):/i.test(url)) { e.preventDefault(); openExternalAsk(url); return; }
    const clean = cleanUrl(url);
    if (clean !== url) { e.preventDefault(); wc.loadURL(clean); }
  });
  wc.on('destroyed', () => { clearStallWatchdog(id); netStage.delete(wc.id); wcToTab.delete(wc.id); });
}

const gestures = new Map(); // webContents.id -> last real user input
function openHandler(id, { url, disposition, features }) {
  if (!isWeb(url) && !/^about:blank/.test(url)) { openExternalAsk(url); return { action: 'deny' }; }
  // Pop-up blocker: only open windows/tabs right after a real click or key press.
  const wc = rt.get(id)?.view?.webContents;
  if (S.settings.blockPopups && (!wc || Date.now() - (gestures.get(wc.id) || 0) > 3000)) {
    blockedTotals.session++; S.stats.blocked++;
    if (rt.get(id)) rt.get(id).blocked = (rt.get(id).blocked || 0) + 1;
    toast('Pop-up blocked', { label: 'Open', cmd: 'newTab', arg: url });
    push();
    return { action: 'deny' };
  }
  gestures.set(wc.id, 0);
  if (disposition === 'new-window' && features) {
    // Real popups (sign-in windows etc.) keep their opener.
    return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, width: 520, height: 680, backgroundColor: '#ffffff' } };
  }
  const background = disposition === 'background-tab';
  return {
    action: 'allow',
    outlivesOpener: true,
    createWindow: options => {
      const nid = createTab({ url: '', active: !background, priv: T(id)?.private, after: id, opener: id, spaceId: T(id)?.spaceId });
      const view = new WebContentsView(options);
      // Adopt Chromium's new contents so window.opener keeps working.
      T(nid).url = url;
      const r = rt.get(nid);
      view.setBorderRadius(10);
      view.setVisible(false);
      win.contentView.addChildView(view);
      r.view = view;
      wireTab(nid, view.webContents);
      if (view.webContents.session === browseSession) extensions?.addTab(view.webContents, win);
      layout(); push();
      return view.webContents;
    },
  };
}

async function openExternalAsk(url) {
  let proto = '';
  try { proto = new URL(url).protocol; } catch { return; }
  if (['javascript:', 'file:', 'data:'].includes(proto)) return;
  const { response } = await dialog.showMessageBox(win, {
    type: 'question', buttons: ['Open', 'Cancel'], defaultId: 0, cancelId: 1,
    message: `Open ${proto.replace(':', '')} link in another app?`, detail: url.slice(0, 300),
  });
  if (response === 0) shell.openExternal(url);
}

function activateTab(id) {
  ambientSoon();
  const t = T(id);
  if (!t) return;
  if (t.spaceId !== S.activeSpaceId) S.activeSpaceId = t.spaceId;
  const sp = space(t.spaceId);
  const prev = sp.activeTabId && T(sp.activeTabId);
  if (prev && prev.id !== id && !prev.url && !rt.get(prev.id)?.view && !sp.pinned.includes(prev.id) && !(split && (split.a === prev.id || split.b === prev.id))) {
    setImmediate(() => { if (T(prev.id) && !T(prev.id).url && activeTabId() !== prev.id) closeTab(prev.id, { record: false }); });
  }
  const prevActive = activeTabId();
  sp.activeTabId = id;
  t.lastActive = Date.now();
  H.onActivated?.(prevActive, id);
  if (split && id !== split.a && id !== split.b) { split = null; focusedSplit = null; }
  if (split) focusedSplit = id;
  closePeek(false);
  if (!rt.get(id)?.crashed) ensureView(id);
  const v = rt.get(id)?.view;
  if (v) { if (v.webContents.session === browseSession) extensions?.selectTab(v.webContents); if (!modalOpen) v.webContents.focus(); }
  layout(); push();
}

function sleepTab(id) {
  const r = rt.get(id);
  if (!r?.view) return;
  const v = r.view;
  r.view = null; r.loading = false; r.audible = false; r.mem = 0;
  try { win.contentView.removeChildView(v); } catch {}
  v.webContents.close();
  push();
}

function closeTab(id, { record = true } = {}) {
  const t = T(id);
  if (!t) return;
  const sp = space(t.spaceId);
  if (sp.pinned.includes(id)) {           // Pinned tabs never vanish: closing resets them.
    if (t.pinUrl && t.url !== t.pinUrl) { t.url = t.pinUrl; }
    sleepTab(id);
    if (sp.activeTabId === id) pickNextActive(sp, id);
    layout(); push();
    return;
  }
  if (record && t.url && !t.private) {
    closedStack.push({ ...t, index: sp.tabs.indexOf(id) });
    if (closedStack.length > 50) closedStack.shift();
  }
  sleepTab(id);
  for (const o of Object.values(S.tabs)) if (o.opener === id) { if (t.opener) o.opener = t.opener; else delete o.opener; }
  dropPermRequests(id);
  H.onTabClosed?.(t); H.onTabGone?.(id);
  sp.tabs = sp.tabs.filter(x => x !== id);
  sp.folders.forEach(f => { f.tabs = f.tabs.filter(x => x !== id); });
  delete S.tabs[id];
  rt.delete(id);
  if (split && (split.a === id || split.b === id)) {
    const other = split.a === id ? split.b : split.a;
    split = null; focusedSplit = null;
    if (sp.activeTabId === id) sp.activeTabId = other;
  }
  if (sp.activeTabId === id) pickNextActive(sp, id);
  if (t.private && !Object.values(S.tabs).some(x => x.private)) privateSession.clearStorageData().catch(() => {});
  layout(); push();
}

function pickNextActive(sp, gone) {
  const order = [...sp.pinned, ...sp.folders.flatMap(f => f.tabs), ...sp.tabs].filter(x => x !== gone && S.tabs[x]);
  const next = order.sort((a, b) => T(b).lastActive - T(a).lastActive)[0] || null;
  sp.activeTabId = next;
  if (next) activateTab(next);
}

function reopenClosed() {
  const t = closedStack.pop();
  if (!t) return;
  if (!space(t.spaceId)) t.spaceId = S.activeSpaceId;
  const id = createTab({ url: t.url, spaceId: t.spaceId });
  const sp = space(t.spaceId);
  sp.tabs = sp.tabs.filter(x => x !== id);
  sp.tabs.splice(Math.min(t.index ?? 0, sp.tabs.length), 0, id);
  push();
}

function orderedTabs(sp = activeSpace()) {
  return [...sp.pinned, ...sp.folders.flatMap(f => f.open ? f.tabs : []), ...sp.tabs].filter(id => S.tabs[id]);
}

function detachTab(id) {
  for (const sp of S.spaces) {
    sp.pinned = sp.pinned.filter(x => x !== id);
    sp.tabs = sp.tabs.filter(x => x !== id);
    sp.folders.forEach(f => { f.tabs = f.tabs.filter(x => x !== id); });
  }
}

// Drag & drop and menus all land here.
function moveTab(id, { spaceId, zone = 'tabs', folderId = null, index = 0 }) {
  const t = T(id);
  if (!t) return;
  const sp = space(spaceId || t.spaceId);
  const before = sessionFor(t);
  // Its subtree (tabs opened from it, right below it) moves along, except into the pinned row.
  const from = listOf(space(t.spaceId) || sp, id);
  const kids = from && zone !== 'pinned' ? from.slice(from.indexOf(id) + 1, subtreeEnd(from, id) + 1) : [];
  const destOf = () => zone === 'pinned' ? sp.pinned : zone === 'folder' ? (sp.folders.find(f => f.id === folderId)?.tabs || sp.tabs) : sp.tabs;
  const anchor = destOf().filter(x => x !== id)[index] ?? null;   // the tab it should end up in front of
  if (kids.includes(anchor)) return;                          // dropped inside its own subtree: nothing to do
  detachTab(id); kids.forEach(detachTab);
  delete t.opener;
  t.spaceId = sp.id;
  kids.forEach(k => { if (T(k)) T(k).spaceId = sp.id; });
  if (rt.get(id)?.view && sessionFor(t) !== before) sleepTab(id);
  kids.forEach(k => { if (rt.get(k)?.view && sessionFor(T(k)) !== before) sleepTab(k); });   // into an isolated space
  const dest = destOf();   // detachTab replaced the lists, so look again
  const at = anchor && dest.includes(anchor) ? dest.indexOf(anchor) : dest.length;
  if (zone === 'pinned') { sp.pinned.splice(at, 0, id); t.pinUrl = t.pinUrl || t.url; }
  else dest.splice(at, 0, id, ...kids);
  if (zone !== 'pinned') delete t.pinUrl;
  if (sp.id !== S.activeSpaceId && activeSpace().activeTabId === id) pickNextActive(activeSpace(), id);
  layout(); push();
}

// ───────────────────────── layout ─────────────────────────
// Page views are native layers, so CSS can't move them: they're eased here.
const tweens = new Map();   // view -> { from, to, start, dur }
let tweenTimer = null, animateNext = false;
const ease = t => 1 - Math.pow(1 - t, 3);
const sameRect = (a, b) => a && b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
function place(view, to, from = null) {
  const tw = tweens.get(view);
  if (!from) {
    if (tw && sameRect(tw.to, to)) return;   // already easing there
    tweens.delete(view);
    view.setBounds(to);
    return;
  }
  if (sameRect(from, to)) { view.setBounds(to); return; }
  tweens.set(view, { from, to, start: Date.now(), dur: 240 });
  view.setBounds(from);
  if (!tweenTimer) tweenTimer = setInterval(stepTweens, 8);
}
function stepTweens() {
  const now = Date.now();
  for (const [view, tw] of tweens) {
    const t = Math.min(1, (now - tw.start) / tw.dur), k = ease(t);
    const r = {};
    for (const key of ['x', 'y', 'width', 'height']) r[key] = Math.round(tw.from[key] + (tw.to[key] - tw.from[key]) * k);
    try { view.setBounds(r); } catch { tweens.delete(view); continue; }
    if (t >= 1) tweens.delete(view);
  }
  if (!tweens.size) { clearInterval(tweenTimer); tweenTimer = null; }
}

let bootRestored = false;
function layout() {
  const animate = animateNext;
  animateNext = false;
  if (!win || !shellView) return;
  const b = win.getContentBounds();
  shellView.setBounds({ x: 0, y: 0, width: b.width, height: b.height });
  const visible = new Set();
  const sp = activeSpace();
  const act = sp.activeTabId;
  if (fullscreenTabId && rt.get(fullscreenTabId)?.view) {
    const v = rt.get(fullscreenTabId).view;
    v.setBorderRadius(0);
    v.setBounds({ x: 0, y: 0, width: b.width, height: b.height });
    visible.add(v);
  } else if (!modalOpen && !peek) {
    const c = contentRect;
    if (split && (act === split.a || act === split.b)) {
      const gap = 8;
      const wa = Math.round((c.width - gap) * split.ratio);
      const put = (tid, rect, enterFrom) => {
        const v = ensureView(tid);
        if (!v) return;
        v.setBorderRadius(10);
        const wasVisible = v.getVisible();
        place(v, rect, animate ? (wasVisible ? v.getBounds() : enterFrom) : null);
        visible.add(v);
      };
      put(split.a, { x: c.x, y: c.y, width: wa, height: c.height }, { x: c.x - 40, y: c.y, width: wa, height: c.height });
      put(split.b, { x: c.x + wa + gap, y: c.y, width: c.width - wa - gap, height: c.height }, { x: c.x + c.width, y: c.y, width: c.width - wa - gap, height: c.height });
    } else if (act && (rt.get(act)?.view || (bootRestored && S.tabs[act]?.url && !rt.get(act)?.crashed))) {
      const v = rt.get(act)?.view || ensureView(act);
      if (v) {
        v.setBorderRadius(10);
        place(v, c, animate && v.getVisible() ? v.getBounds() : null);
        visible.add(v);
      }
    }
  }
  for (const r of rt.values()) if (r.view) r.view.setVisible(visible.has(r.view));
  if (peekView) {
    const c = contentRect;
    const w = Math.min(980, Math.round(c.width * 0.86)), h = Math.round(c.height * 0.88);
    const to = { x: Math.round(c.x + (c.width - w) / 2), y: Math.round(c.y + (c.height - h) / 2) + 40, width: w, height: h - 40 };
    const from = peekFresh ? { x: to.x + Math.round(w * 0.04), y: to.y + 24, width: Math.round(w * 0.92), height: Math.round((h - 40) * 0.92) } : null;
    peekFresh = false;
    place(peekView, to, from);
    peekView.setVisible(!modalOpen);
  }
  H.layoutPanels?.(modalOpen || !!fullscreenTabId || !!peek);
}

async function snapshotViews(full = false) {
  const shots = [];
  const sp = activeSpace();
  const ids = split && (sp.activeTabId === split.a || sp.activeTabId === split.b) ? [split.a, split.b] : [sp.activeTabId];
  for (const id of ids) {
    const v = id && rt.get(id)?.view;
    if (!v || !v.getVisible()) continue;
    try {
      const img = await v.webContents.capturePage();
      const bb = v.getBounds();
      const target = full ? img : img.resize({ width: Math.max(1, Math.round(bb.width / 2)), quality: 'good' });
      const jpg = target.toJPEG(full ? 86 : 72);
      shots.push({ ...bb, data: 'data:image/jpeg;base64,' + jpg.toString('base64') });
    } catch {}
  }
  return shots;
}

// ───────────────────────── peek ─────────────────────────
async function openPeek(url, fromTab) {
  closePeek(false);
  const shots = await snapshotViews();
  const t = T(fromTab);
  peekView = new WebContentsView({ webPreferences: { session: sessionFor(t), sandbox: true, contextIsolation: true } });
  peekView.setBorderRadius(14);
  peekView.setBackgroundColor('#ffffff');
  win.contentView.addChildView(peekView);
  peek = { url, title: '', shots, private: !!t?.private };
  peekFresh = true;
  const wc = peekView.webContents;
  wc.setWindowOpenHandler(({ url }) => { createTab({ url }); return { action: 'deny' }; });
  wc.on('page-title-updated', (e, title) => { if (peek) { peek.title = title; push(); } });
  wc.on('did-navigate', (e, u) => { if (peek) { peek.url = u; push(); } });
  wc.on('before-input-event', (e, input) => onInput(e, input));
  wc.loadURL(url).catch(() => {});
  ui('peekShots', { shots });
  layout(); push();
}
function closePeek(relayout = true) {
  if (!peekView) return;
  const v = peekView;
  peekView = null; peek = null;
  try { win.contentView.removeChildView(v); } catch {}
  v.webContents.close();
  if (relayout) { layout(); push(); }
}
function peekToTab() {
  if (!peek) return;
  const url = peekView.webContents.getURL() || peek.url;
  const priv = peek.private;
  closePeek(false);
  createTab({ url, priv });
}

// ───────────────────────── history ─────────────────────────
function addHistory(url, title) {
  if (!/^https?:/.test(url)) return;
  const items = historyStore.data.items;
  const recent = items.slice(-15).reverse().find(i => i.url === url && Date.now() - i.t < 60000);
  const last = items[items.length - 1];
  if (recent) { recent.t = Date.now(); recent.title = title || recent.title; }
  else if (last && last.url === url) { last.t = Date.now(); last.title = title || last.title; }
  else items.push({ url, title: title || '', t: Date.now() });
  if (items.length > 20000) items.splice(0, items.length - 20000);
  historyStore.save(10000);
}
function updateHistory(url, patch) {
  const items = historyStore.data.items;
  for (let i = items.length - 1; i >= Math.max(0, items.length - 8); i--) {
    if (items[i].url === url) { Object.assign(items[i], patch); historyStore.save(10000); return; }
  }
}
function updateHistoryTitle(url, title) {
  const items = historyStore.data.items;
  for (let i = items.length - 1; i >= Math.max(0, items.length - 5); i--) {
    if (items[i].url === url) { items[i].title = title; historyStore.save(10000); return; }
  }
}
const favByOrigin = new Map();
function indexFavicons() { for (const it of historyStore.data.items) if (it.fav) { try { favByOrigin.set(new URL(it.url).origin, it.fav); } catch {} } }
function searchHistory(q, limit = 200) {
  if (!favByOrigin.size) indexFavicons();
  q = (q || '').toLowerCase().trim();
  const out = [], seen = new Set();
  const items = historyStore.data.items;
  for (let i = items.length - 1; i >= 0 && out.length < limit; i--) {
    const it = items[i];
    if (q && !it.url.toLowerCase().includes(q) && !(it.title || '').toLowerCase().includes(q)) continue;
    if (seen.has(it.url)) continue;
    seen.add(it.url); out.push(it);
    if (!it.fav) { try { const o = new URL(it.url).origin; const f = favByOrigin.get(o); if (f) it.fav = f; } catch {} }
  }
  return out;
}
function topSites(n = 8) {
  const count = new Map();
  for (const it of historyStore.data.items.slice(-4000)) {
    try {
      const u = new URL(it.url);
      const key = u.origin;
      const c = count.get(key) || { url: u.origin + '/', title: u.hostname.replace(/^www\./, ''), n: 0 };
      c.n++; count.set(key, c);
    } catch {}
  }
  return [...count.values()].sort((a, b) => b.n - a.n).slice(0, n);
}

// ───────────────────────── adaptive glass ─────────────────────────
// A tiny, blurred sample of the visible page tints the window around it.
let ambientLast = '', ambientBusy = false;
async function sampleAmbient() {
  if (!shellView || ambientBusy) return;
  const t = T(activeTabId());
  const r = t && rt.get(t.id);
  const v = r?.view;
  const busy = !win?.isFocused() || win.isMinimized() || modalOpen || fullscreenTabId;
  if (busy && S.settings.adaptiveGlass) return;
  // Don't stall video playback or PiP with periodic GPU readbacks; ambientSoon() still samples on load/tab switch.
  if (r?.pip || (r?.audible && ambientLast)) { ambientNext = Date.now() + 12000; return; }
  const want = !busy && v && v.getVisible() && (S.settings.adaptiveGlass || S.settings.tabPreviews);
  const data = !want ? '' : await (async () => {
    ambientBusy = true;
    try {
      const b = v.getBounds(); const img = await v.webContents.capturePage({ x: 0, y: 0, width: b.width, height: b.height });
      if (img.isEmpty()) return '';
      H.thumb?.(t.id, img);
      return S.settings.adaptiveGlass ? 'data:image/jpeg;base64,' + img.resize({ width: 32, quality: 'good' }).toJPEG(60).toString('base64') : '';
    }
    catch { return ''; } finally { ambientBusy = false; }
  })();
  // Same picture again: back off quickly (5 s → 10 s → 20 s) to keep GPU/CPU idle.
  ambientSame = data === ambientLast ? Math.min(ambientSame + 1, 6) : 0;
  ambientNext = Date.now() + (ambientSame < 2 ? 5000 : ambientSame < 4 ? 10000 : 20000);
  if (data === ambientLast) return;
  ambientLast = data;
  ui('ambient', { data });
}
let ambientSame = 0, ambientNext = 0;
setInterval(() => { if (Date.now() >= ambientNext) sampleAmbient(); }, 1000);
function ambientSoon() { ambientSame = 0; ambientNext = 0; setTimeout(sampleAmbient, 350); }

// ───────────────────────── shortcuts ─────────────────────────
// ───────────────────────── keyboard shortcuts ─────────────────────────
// Every shortcut people can change in Settings. `def` is the built-in chord; a
// person's own choice lives in S.settings.shortcuts[id] and wins.
const SHORTCUTS = [
  { id: 'newTab', group: 'Tabs', label: 'New tab', def: 'Ctrl+T', run: () => ui('palette', { mode: 'new' }) },
  { id: 'closeTab', group: 'Tabs', label: 'Close tab', def: 'Ctrl+W', run: (wc, act) => { if (peek) closePeek(); else if (act) ui('closeTab', { id: act }); } },
  { id: 'reopenTab', group: 'Tabs', label: 'Reopen closed tab', def: 'Ctrl+Shift+T', run: () => reopenClosed() },
  { id: 'privateTab', group: 'Tabs', label: 'New private tab', def: 'Ctrl+Shift+N', run: () => createTab({ priv: true }) },
  { id: 'nextTab', group: 'Tabs', label: 'Next tab', def: 'Ctrl+Tab', run: () => cycleTab(1) },
  { id: 'prevTab', group: 'Tabs', label: 'Previous tab', def: 'Ctrl+Shift+Tab', run: () => cycleTab(-1) },
  { id: 'searchTabs', group: 'Tabs', label: 'Search tabs in all spaces', def: 'Ctrl+Shift+A', run: () => ui('palette', { mode: 'tabs' }) },
  { id: 'split', group: 'Tabs', label: 'Split view', def: 'Ctrl+Shift+D', run: () => toggleSplit() },
  { id: 'addressBar', group: 'Browsing', label: 'Address bar', def: 'Ctrl+L', run: () => ui('palette', { mode: 'current' }) },
  { id: 'reload', group: 'Browsing', label: 'Reload', def: 'Ctrl+R', run: wc => wc?.reload() },
  { id: 'back', group: 'Browsing', label: 'Back', def: 'Alt+ArrowLeft', run: wc => wc?.navigationHistory.goBack() },
  { id: 'forward', group: 'Browsing', label: 'Forward', def: 'Alt+ArrowRight', run: wc => wc?.navigationHistory.goForward() },
  { id: 'find', group: 'Browsing', label: 'Find on page', def: 'Ctrl+F', run: () => ui('find') },
  { id: 'reader', group: 'Browsing', label: 'Reader', def: 'Ctrl+Shift+R', run: () => ui('reader') },
  { id: 'floatVideo', group: 'Browsing', label: 'Float video', def: 'Ctrl+Shift+P', run: () => commands.floatVideo() },
  { id: 'bookmark', group: 'Saving', label: 'Bookmark this page', def: 'Ctrl+D', run: () => toggleBookmark() },
  { id: 'readingAdd', group: 'Saving', label: 'Add to Reading List', def: 'Ctrl+Shift+L', run: () => commands.readingAdd() },
  { id: 'bookmarksPage', group: 'Saving', label: 'Bookmarks', def: 'Ctrl+Shift+O', run: () => ui('page', { kind: 'bookmarks' }) },
  { id: 'history', group: 'Saving', label: 'History', def: 'Ctrl+H', run: () => ui('history') },
  { id: 'downloads', group: 'Saving', label: 'Downloads', def: 'Ctrl+J', run: () => ui('downloads') },
  { id: 'toggleSidebar', group: 'Window', label: 'Hide sidebar', def: 'Ctrl+\\', run: () => setSetting('sidebarOpen', !S.settings.sidebarOpen) },
  { id: 'toggleLayout', group: 'Window', label: 'Sidebar / top tabs', def: 'Ctrl+Shift+S', run: () => setSetting('tabLayout', S.settings.tabLayout === 'side' ? 'top' : 'side') },
  { id: 'bookmarksBar', group: 'Window', label: 'Bookmarks bar', def: 'Ctrl+Shift+B', run: () => setSetting('bookmarksBar', !S.settings.bookmarksBar) },
  { id: 'settings', group: 'Window', label: 'Settings', def: 'Ctrl+,', run: () => ui('settings') },
  { id: 'devtools', group: 'Window', label: 'Web Inspector', def: 'Ctrl+Shift+I', run: wc => wc?.toggleDevTools() },
];
const MODIFIER_KEYS = ['Control', 'Alt', 'Shift', 'Meta', 'AltGraph', 'CapsLock', 'OS'];
// "Ctrl+Shift+T" style name for a key press, or '' while only modifiers are held.
function chordOf(input) {
  let k = input.key || '';
  if (!k || MODIFIER_KEYS.includes(k)) return '';
  const parts = [];
  if (input.control || input.meta) parts.push('Ctrl');
  if (input.alt) parts.push('Alt');
  if (input.shift) parts.push('Shift');
  // With Shift held, digits and punctuation change (1 → !); name the physical key instead.
  if (input.shift && /^Digit\d$/.test(input.code || '')) k = input.code.slice(5);
  if (/^[a-z]$/i.test(k)) k = k.toUpperCase();
  else if (k === ' ') k = 'Space';
  parts.push(k);
  return parts.join('+');
}
let shortcutMap = null, recordingShortcut = null;
function shortcutFor(input) {
  if (!shortcutMap) {
    shortcutMap = new Map();
    const own = S.settings.shortcuts || {};
    for (const sc of SHORTCUTS) if (!(sc.id in own)) shortcutMap.set(sc.def.toLowerCase(), sc);
    for (const sc of SHORTCUTS) if (own[sc.id]) shortcutMap.set(own[sc.id].toLowerCase(), sc); // a person's choice wins a clash
  }
  const chord = chordOf(input);
  return chord ? shortcutMap.get(chord.toLowerCase()) : null;
}
// Keys that stay as they are: they come in families (1–9) or are universal (F5, F11, Esc).
const FIXED_CHORDS = new Set(['f5', 'ctrl+f5', 'f6', 'f11', 'f12', 'escape', 'ctrl+=', 'ctrl++', 'ctrl+shift++', 'ctrl+-', 'ctrl+0',
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap(n => [`ctrl+${n}`, `ctrl+shift+${n}`])]);
function setShortcut(id, chord) {
  if (!SHORTCUTS.some(s => s.id === id)) return 'unknown';
  if (FIXED_CHORDS.has(chord.toLowerCase())) return 'fixed';
  if (!/^(Ctrl|Alt)\+/.test(chord) && !/^F([1-9]|1[0-9]|2[0-4])$/.test(chord.replace(/^Shift\+/, ''))) return 'needsModifier';
  const own = { ...(S.settings.shortcuts || {}) };
  const before = id in own ? own[id] : SHORTCUTS.find(s => s.id === id).def;
  // Whatever used this chord before gives it up: an own choice is dropped, a default is switched off.
  for (const sc of SHORTCUTS) {
    if (sc.id === id) continue;
    const cur = own[sc.id] ?? sc.def;
    if (cur && cur.toLowerCase() === chord.toLowerCase()) own[sc.id] = '';
  }
  own[id] = chord === SHORTCUTS.find(s => s.id === id).def ? undefined : chord;
  for (const k of Object.keys(own)) if (own[k] === undefined) delete own[k];
  if (before && before.toLowerCase() !== chord.toLowerCase()) giveBack(own, before, id);
  S.settings.shortcuts = own;
  shortcutMap = null;
  push();
  return 'ok';
}

// A chord nobody uses any more goes back to the action that lost it to a clash.
function giveBack(own, chord, except) {
  const c = chord.toLowerCase();
  const taken = SHORTCUTS.some(sc => sc.id !== except && ((sc.id in own ? own[sc.id] : sc.def) || '').toLowerCase() === c);
  if (taken) return;
  for (const sc of SHORTCUTS) if (sc.id !== except && own[sc.id] === '' && sc.def.toLowerCase() === c) { delete own[sc.id]; return; }
}
function onInput(e, input) {
  if (input.type !== 'keyDown') return;
  // Settings is waiting for a new shortcut: the next real key press is it.
  if (recordingShortcut) {
    e.preventDefault();
    if (input.key === 'Escape' && !input.control && !input.alt && !input.shift) { recordingShortcut = null; ui('shortcutRecorded', { result: 'cancel' }); return; }
    const chord = chordOf(input);
    if (!chord) return;
    const id = recordingShortcut;
    const result = setShortcut(id, chord);
    if (result === 'ok') recordingShortcut = null;
    ui('shortcutRecorded', { id, chord, result });
    return;
  }
  const c = input.control || input.meta, s = input.shift;
  const act = activeTabId();
  const wc = act && rt.get(act)?.view?.webContents;
  let ok = true;
  const sc = shortcutFor(input);
  if (sc) sc.run(wc, act);
  else if (input.key === 'F6') ui('palette', { mode: 'current' });
  else if (c && !s && !input.alt && /^[1-9]$/.test(input.key)) { const list = orderedTabs(); const id = input.key === '9' ? list[list.length - 1] : list[+input.key - 1]; if (id) activateTab(id); }
  else if (c && s && !input.alt && /^digit[1-9]$/.test((input.code || '').toLowerCase())) { const sp = S.spaces[+input.code.slice(-1) - 1]; if (sp) switchSpace(sp.id); }
  else if (input.key === 'F5' && !c) wc?.reload();
  else if (c && input.key === 'F5') wc?.reloadIgnoringCache();
  else if (input.key === 'F12') wc?.toggleDevTools();
  else if (c && !input.alt && (input.key === '=' || input.key === '+')) zoom(+0.5);
  else if (c && !input.alt && input.key === '-') zoom(-0.5);
  else if (c && !input.alt && input.key === '0') zoom(0);
  else if (input.key === 'F11') win.setFullScreen(!win.isFullScreen());
  else if (input.key === 'Escape' && peek) closePeek();
  else if (input.key === 'Escape' && fullscreenTabId) rt.get(fullscreenTabId)?.view?.webContents.executeJavaScript('document.exitFullscreen()').catch(() => {});
  else ok = false; // includes AltGr (Ctrl+Alt) typing, unless someone chose a Ctrl+Alt shortcut
  if (ok) e.preventDefault();
}
function cycleTab(dir) {
  const list = orderedTabs();
  if (!list.length) return;
  const i = list.indexOf(activeSpace().activeTabId);
  activateTab(list[(i + dir + list.length) % list.length]);
}
function switchSpace(id) {
  if (!space(id)) return;
  S.activeSpaceId = id;
  split = null; focusedSplit = null;
  closePeek(false);
  const sp = space(id);
  if (sp.activeTabId && S.tabs[sp.activeTabId]) activateTab(sp.activeTabId);
  else { layout(); push(); }
  targets.forEach(url => createTab({ url }));
}

function zoom(delta) {
  const id = activeTabId(), t = T(id), wc = rt.get(id)?.view?.webContents;
  if (!wc) return;
  const host = hostOf(t.url);
  const level = delta === 0 ? 0 : Math.max(-5, Math.min(5, (S.zoom[host] || 0) + delta));
  if (level === 0) delete S.zoom[host]; else S.zoom[host] = level;
  for (const [tid, r] of rt) if (r.view && hostOf(T(tid)?.url) === host) r.view.webContents.setZoomLevel(level);
  push();
}

// ───────────────────────── split view ─────────────────────────
function toggleSplit(otherId) {
  const sp = activeSpace();
  if (split) { split = null; focusedSplit = null; animateNext = true; layout(); push(); return; }
  const a = sp.activeTabId;
  if (!a) return;
  let b = otherId && otherId !== a ? otherId : null;
  if (!b) {
    const candidates = orderedTabs(sp).filter(x => x !== a).sort((x, y) => T(y).lastActive - T(x).lastActive);
    b = candidates[0] || createTab({ url: '', active: false, after: a });
  }
  split = { a, b, ratio: 0.5 };
  focusedSplit = a;
  ensureView(b);
  animateNext = true;
  layout(); push();
  if (!T(b).url) ui('palette', { mode: 'split', tabId: b });
}

// ───────────────────────── menus ─────────────────────────
function pageMenu(id, wc, p) {
  const items = [];
  const add = (label, click, extra = {}) => items.push({ label, click, ...extra });
  const sep = () => items.length && items[items.length - 1].type !== 'separator' && items.push({ type: 'separator' });
  if (p.linkURL) {
    add('Open Link in New Tab', () => createTab({ url: p.linkURL, active: false, after: id, opener: id }));
    add('Open Link in Split View', () => { const n = createTab({ url: p.linkURL, active: false, after: id, opener: id }); if (!split) toggleSplit(n); });
    add('Peek at Link', () => openPeek(p.linkURL, id));
    add('Open Link in Private Tab', () => createTab({ url: p.linkURL, priv: true }));
    add('Copy Link', () => clipboard.writeText(p.linkURL));
    sep();
  }
  if (p.mediaType === 'image' && p.srcURL) {
    add('Open Image in New Tab', () => createTab({ url: p.srcURL, active: false, after: id, opener: id }));
    add('Save Image…', () => wc.downloadURL(p.srcURL));
    add('Copy Image', () => wc.copyImageAt(p.x, p.y));
    add('Copy Image Address', () => clipboard.writeText(p.srcURL));
    sep();
  }
  if (p.isEditable) {
    if (p.misspelledWord) p.dictionarySuggestions.slice(0, 4).forEach(s => add(s, () => wc.replaceMisspelling(s)));
    items.push({ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'pasteAndMatchStyle', label: 'Paste as Plain Text' }, { role: 'selectAll' });
    sep();
  } else if (p.selectionText) {
    items.push({ role: 'copy' });
    const q = p.selectionText.trim().slice(0, 200);
    add(`Search for “${q.length > 30 ? q.slice(0, 30) + '…' : q}”`, () => createTab({ url: searchUrl(q), after: id, opener: id }));
    sep();
  }
  if (!p.linkURL && !p.isEditable && !p.selectionText && p.mediaType === 'none') {
    add('Back', () => wc.navigationHistory.goBack(), { enabled: wc.navigationHistory.canGoBack() });
    add('Forward', () => wc.navigationHistory.goForward(), { enabled: wc.navigationHistory.canGoForward() });
    add('Reload', () => wc.reload());
    sep();
    add('Reader', () => ui('reader'));
    add('Capture Page', () => capturePage());
    add('Translate Page', () => translatePage());
    sep();
  }
  try {
    const ext = extensions?.getContextMenuItems(wc, p) || [];
    if (ext.length) { sep(); items.push(...ext); }
  } catch {}
  const extra = H.pageMenuItems?.(id, wc, p) || [];
  if (extra.length) { sep(); items.push(...extra); }
  sep();
  add('Inspect', () => { wc.inspectElement(p.x, p.y); });
  popup(items, { target: wc });
}

function tabMenu(id) {
  const t = T(id);
  if (!t) return;
  const sp = space(t.spaceId);
  const pinned = sp.pinned.includes(id);
  const r = rt.get(id) || {};
  const template = [
    { label: 'Open in Split View', enabled: id !== sp.activeTabId || !!split, click: () => { activateTab(sp.activeTabId); if (split) toggleSplit(); toggleSplit(id); } },
    { label: pinned ? 'Unpin' : 'Pin', click: () => moveTab(id, { zone: pinned ? 'tabs' : 'pinned', index: pinned ? 0 : sp.pinned.length }) },
    { label: 'Duplicate', click: () => createTab({ url: t.url, after: id, priv: t.private }) },
    { label: 'Copy Address', click: () => clipboard.writeText(t.url) },
    { type: 'separator' },
    { label: 'Keep Awake', type: 'checkbox', checked: !!t.keepAwake, click: () => { t.keepAwake = !t.keepAwake; push(); } },
    { label: 'Sleep Now', enabled: !!r.view && id !== activeTabId(), click: () => sleepTab(id) },
    { label: r.muted ? 'Unmute' : 'Mute', enabled: !!r.view, click: () => { r.muted = !r.muted; r.view.webContents.setAudioMuted(r.muted); push(); } },
    { type: 'separator' },
    { label: 'Move to Folder', submenu: [
      ...sp.folders.filter(f => !f.feed).map(f => ({ label: f.name, click: () => moveTab(id, { zone: 'folder', folderId: f.id, index: f.tabs.length }) })),
      { type: 'separator' },
      { label: 'New Folder…', click: () => ui('prompt', { kind: 'folderWithTab', tabId: id, title: 'New Folder', placeholder: 'Folder name' }) },
      ...(sp.folders.some(f => f.tabs.includes(id)) ? [{ label: 'Remove from Folder', click: () => moveTab(id, { zone: 'tabs', index: 0 }) }] : []),
    ] },
    { label: 'Move to Space', submenu: S.spaces.filter(s => s.id !== t.spaceId).map(s => ({ label: s.name, click: () => moveTab(id, { spaceId: s.id, zone: 'tabs', index: 0 }) })) },
    { type: 'separator' },
    { label: 'Close Tabs Below', click: () => { const list = sp.tabs; const i = list.indexOf(id); list.slice(i + 1).forEach(x => closeTab(x)); } },
    { label: 'Close Other Tabs', click: () => sp.tabs.filter(x => x !== id).forEach(x => closeTab(x)) },
    { label: 'Close Duplicate Tabs', click: () => commands.closeDuplicates?.() },
    { label: pinned ? 'Reset Pinned Tab' : 'Close', click: () => closeTab(id) },
  ];
  popup(template);
}

// ───────────────────────── styled menu layer ─────────────────────────
// Native Windows menus can't be styled, and Aura's own UI sits beneath the
// pages, so menus and dropdowns live in a transparent view on top of everything.
let menuView = null, menuMap = new Map(), menuTarget = null, menuOnClose = null, menuIdleTimer = null;
function ensureMenuView() {
  clearTimeout(menuIdleTimer); menuIdleTimer = null;
  if (menuView) return;
  menuView = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'preload-menu.js'), sandbox: true, contextIsolation: true, spellcheck: false, backgroundThrottling: true } });
  menuView.setBackgroundColor('#00000000');
  menuView.setVisible(false);
  win.contentView.addChildView(menuView);
  menuView.webContents.loadFile(path.join(__dirname, 'ui', 'menu.html'));
  menuView.webContents.on('before-input-event', (e, input) => { if (input.type === 'keyDown' && (input.control || input.alt) && input.key !== 'Control' && input.key !== 'Alt') { hideMenu(); onInput(e, input); } });
}
const ROLE_LABELS = { undo: 'Undo', redo: 'Redo', cut: 'Cut', copy: 'Copy', paste: 'Paste', pasteAndMatchStyle: 'Paste as Plain Text', selectAll: 'Select All' };
const ROLE_KEYS = { undo: 'Ctrl+Z', redo: 'Ctrl+Y', cut: 'Ctrl+X', copy: 'Ctrl+C', paste: 'Ctrl+V', pasteAndMatchStyle: 'Ctrl+Shift+V', selectAll: 'Ctrl+A' };
function popup(template, opts = {}) {
  ensureMenuView();
  hideMenu();
  let n = 0;
  menuMap = new Map();
  menuTarget = opts.target || null;
  menuOnClose = opts.onClose || null;
  const ser = items => (items || []).filter(Boolean).map(it => {
    if (it.type === 'separator') return { sep: true };
    if (it.visible === false) return null;
    const id = ++n;
    menuMap.set(id, it);
    const sub = it.submenu && (Array.isArray(it.submenu) ? it.submenu : it.submenu.items);
    return { id, key: it.key, label: tr(it.label || ROLE_LABELS[it.role] || ''), enabled: it.enabled !== false, checked: !!it.checked, type: it.type, info: !!it.info,
      header: !!it.header, icon: it.icon, sub: tr(it.sub), toggle: !!it.toggle, external: !!it.external,
      ext: !!it.ext, img: it.img, pinned: !!it.pinned, pinId: it.pinClick ? (() => { const p = ++n; menuMap.set(p, { click: it.pinClick }); return p; })() : undefined,
      accel: it.accelerator || ROLE_KEYS[it.role] || '', danger: !!it.danger, swatch: it.swatch || '', submenu: sub && sub.length ? ser(sub) : null };
  }).filter(Boolean).filter((x, i, a) => !(x.sep && (i === 0 || a[i - 1].sep || i === a.length - 1)));
  const b = win.getContentBounds();
  let x, y;
  if (opts.rect) { x = opts.align === 'right' ? opts.rect.x + opts.rect.width : opts.rect.x; y = opts.rect.y + opts.rect.height + 4; }
  else { const p = screen.getCursorScreenPoint(); x = p.x - b.x + 2; y = p.y - b.y + 2; }
  win.contentView.removeChildView(menuView);
  win.contentView.addChildView(menuView);
  menuView.setBounds({ x: 0, y: 0, width: b.width, height: b.height });
  menuView.setVisible(true);
  const seq = ++menuSeq;
  captureBackdrop().then(layers => { if (seq === menuSeq && menuView?.getVisible()) menuView.webContents.send('menu-bg', layers); }).catch(() => {});
  const send = () => { menuView.webContents.send('menu', { items: ser(template), x, y, align: opts.align, minWidth: opts.minWidth, wide: !!opts.wide, dark: nativeTheme.shouldUseDarkColors, crayon: S.settings.crayon !== false, space: activeSpace()?.color || '#9cc9f5' }); menuView.webContents.focus(); };
  if (menuView.webContents.isLoading()) menuView.webContents.once('did-finish-load', send); else send();
}
// Menus float above the web pages, where CSS can't blur what's beneath them,
// so they get a half-size snapshot of the window to blur instead.
let menuSeq = 0;
async function captureBackdrop() {
  const layers = [];
  const grab = async (wc, b) => {
    if (!wc || !b.width || !b.height) return;
    const img = await wc.capturePage({ x: 0, y: 0, width: b.width, height: b.height });
    if (!img.isEmpty()) layers.push({ data: 'data:image/jpeg;base64,' + img.resize({ width: Math.max(1, Math.round(b.width / 2)), quality: 'good' }).toJPEG(70).toString('base64'), x: b.x, y: b.y, w: b.width, h: b.height });
  };
  const wb = win.getContentBounds();
  await grab(shellView.webContents, { x: 0, y: 0, width: wb.width, height: wb.height });
  for (const r of rt.values()) if (r.view?.getVisible()) await grab(r.view.webContents, r.view.getBounds()).catch(() => {});
  if (peekView?.getVisible()) await grab(peekView.webContents, peekView.getBounds()).catch(() => {});
  return layers;
}
function hideMenu() {
  if (!menuView || !menuView.getVisible()) return;
  menuView.setVisible(false);
  const cb = menuOnClose; menuOnClose = null;
  if (cb) setImmediate(cb);
  clearTimeout(menuIdleTimer);
  menuIdleTimer = setTimeout(() => {
    if (!menuView || menuView.getVisible()) return;
    try { win?.contentView.removeChildView(menuView); } catch {}
    try { menuView.webContents.close({ waitForBeforeUnload: false }); } catch {}
    menuView = null; menuMap.clear(); menuTarget = null;
  }, 45000);
}
ipcMain.on('menu:close', e => { if (e.sender === menuView?.webContents) hideMenu(); });
ipcMain.on('menu:pick', (e, id, keepOpen) => {
  if (e.sender !== menuView?.webContents) return;
  const it = menuMap.get(id);
  const target = menuTarget;
  if (!keepOpen) { menuOnClose = null; setTimeout(hideMenu, 100); }
  if (!it) return;
  setImmediate(() => {
    try {
      if (it.role && target && typeof target[it.role] === 'function') { target.focus(); target[it.role](); }
      else if (typeof it.click === 'function') it.click(it, win, {});
    } catch (err) { console.error('menu action failed', err); }
  });
});

// ───────────────────────── page tools ─────────────────────────
async function readerArticle() {
  const id = activeTabId(), wc = rt.get(id)?.view?.webContents;
  if (!wc) return null;
  const src = fs.readFileSync(require.resolve('@mozilla/readability/Readability.js'), 'utf8');
  const code = `(() => { ${src}; try { const a = new Readability(document.cloneNode(true)).parse(); return a && { title: a.title, byline: a.byline, site: a.siteName, content: a.content, lang: document.documentElement.lang }; } catch (e) { return null; } })()`;
  const res = await wc.executeJavaScriptInIsolatedWorld(1001, [{ code }]).catch(() => null);
  if (res) res.url = wc.getURL();
  return res;
}

async function capturePage() {
  // Opens the screenshot editor (notes, arrows, copy). The old direct save stays as a fallback.
  if (H.capture) return H.capture(false);
  const id = activeTabId(), wc = rt.get(id)?.view?.webContents;
  if (!wc) return;
  const dir = path.join(app.getPath('pictures'), 'Aura Captures');
  fs.mkdirSync(dir, { recursive: true });
  const name = `${(hostOf(wc.getURL()) || 'page').replace(/[^\w.-]/g, '')} ${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.png`;
  const file = path.join(dir, name);
  let buf = null;
  try {
    // Full page through the DevTools protocol; falls back to the visible area.
    wc.debugger.attach('1.3');
    const m = await wc.debugger.sendCommand('Page.getLayoutMetrics');
    const size = m.cssContentSize || m.contentSize;
    const r = await wc.debugger.sendCommand('Page.captureScreenshot', {
      format: 'png', captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: Math.ceil(size.width), height: Math.min(Math.ceil(size.height), 16000), scale: 1 },
    });
    buf = Buffer.from(r.data, 'base64');
  } catch {
    buf = (await wc.capturePage()).toPNG();
  } finally {
    try { wc.debugger.detach(); } catch {}
  }
  fs.writeFileSync(file, buf);
  toast('Page captured', { label: 'Show', cmd: 'showFile', arg: file });
}

function translatePage() {
  const t = T(activeTabId());
  if (!t?.url) return;
  const lang = S.settings.translateTo || app.getLocale().split('-')[0] || 'en';
  createTab({ url: `https://translate.google.com/translate?sl=auto&tl=${lang}&u=${encodeURIComponent(t.url)}`, after: t.id });
}

function toggleBookmark(url, title) {
  const t = T(activeTabId());
  url = url || t?.url; title = title || t?.title;
  if (!url) return;
  const i = S.bookmarks.findIndex(b => b.url === url);
  if (i >= 0) { S.bookmarks.splice(i, 1); toast('Bookmark removed'); }
  else { S.bookmarks.push({ id: 'b-' + uid(), url, title: title || hostOf(url) }); toast('Bookmarked'); }
  push();
}

// ───────────────────────── live folders (RSS / Atom) ─────────────────────────
async function refreshFeed(folder) {
  try {
    const res = await net.fetch(folder.feed, { headers: { 'User-Agent': UA } });
    const xml = await res.text();
    const decode = s => (s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
    const items = [];
    const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/g) || [];
    for (const b of blocks.slice(0, 15)) {
      const title = decode((b.match(/<title[^>]*>([\s\S]*?)<\/title>/) || [])[1]);
      let link = decode((b.match(/<link[^>]*>([\s\S]*?)<\/link>/) || [])[1]);
      if (!link) link = (b.match(/<link[^>]*href="([^"]+)"/) || [])[1] || '';
      if (link) items.push({ title: title || link, url: link });
    }
    const seen = new Set(folder.seen || []);
    folder.items = items.map(it => ({ ...it, unread: !seen.has(it.url) }));
    folder.updated = Date.now();
    push();
  } catch (e) { folder.error = String(e.message || e); push(); }
}

// ───────────────────────── import / sync ─────────────────────────
function importBookmarks(which) {
  const local = process.env.LOCALAPPDATA || '';
  const roots = {
    chrome: path.join(local, 'Google/Chrome/User Data'),
    edge: path.join(local, 'Microsoft/Edge/User Data'),
    brave: path.join(local, 'BraveSoftware/Brave-Browser/User Data'),
    vivaldi: path.join(local, 'Vivaldi/User Data'),
    opera: path.join(process.env.APPDATA || '', 'Opera Software/Opera Stable'),
  };
  const base = roots[which];
  const candidates = which === 'opera' ? [path.join(base, 'Bookmarks')] : ['Default', 'Profile 1', 'Profile 2'].map(p => path.join(base, p, 'Bookmarks'));
  let added = 0;
  for (const file of candidates) {
    let json;
    try { json = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { continue; }
    const walk = node => {
      if (!node) return;
      if (node.type === 'url' && /^https?:/.test(node.url) && !S.bookmarks.some(b => b.url === node.url)) {
        S.bookmarks.push({ id: 'b-' + uid(), url: node.url, title: node.name || hostOf(node.url) }); added++;
      }
      (node.children || []).forEach(walk);
    };
    Object.values(json.roots || {}).forEach(walk);
  }
  push();
  return added;
}

function browserDataRoot(which) {
  const local = process.env.LOCALAPPDATA || '';
  return {
    chrome: path.join(local, 'Google/Chrome/User Data'),
    edge: path.join(local, 'Microsoft/Edge/User Data'),
    brave: path.join(local, 'BraveSoftware/Brave-Browser/User Data'),
    vivaldi: path.join(local, 'Vivaldi/User Data'),
    opera: path.join(process.env.APPDATA || '', 'Opera Software/Opera Stable'),
  }[which];
}
function browserProfiles(which) {
  const base = browserDataRoot(which);
  if (!base) return [];
  if (which === 'opera') return [base];
  return ['Default', 'Profile 1', 'Profile 2', 'Profile 3']
    .map(p => path.join(base, p))
    .filter(d => { try { return fs.statSync(d).isDirectory(); } catch { return false; } });
}

// Read another Chromium browser's history (a SQLite file). We copy it first,
// since the browser keeps the live file locked, and only read it.
function importHistory(which) {
  const os = require('os');
  let added = 0;
  const existing = new Set(historyStore.data.items.map(i => i.url));
  for (const prof of browserProfiles(which)) {
    const db = path.join(prof, 'History');
    if (!fs.existsSync(db)) continue;
    const tmp = path.join(os.tmpdir(), 'aura-hist-' + uid());
    try {
      fs.copyFileSync(db, tmp);
      for (const ext of ['-wal', '-shm']) { try { fs.copyFileSync(db + ext, tmp + ext); } catch {} }
      const { DatabaseSync } = require('node:sqlite');
      const d = new DatabaseSync(tmp, { readOnly: true });
      const q = d.prepare('SELECT url, title, last_visit_time FROM urls WHERE hidden = 0 AND last_visit_time > 0 ORDER BY last_visit_time DESC LIMIT 12000');
      q.setReadBigInts(true); // Chrome's microsecond times are past Number's safe range
      const rows = q.all();
      d.close();
      for (const r of rows) {
        if (!/^https?:/.test(r.url) || existing.has(r.url)) continue;
        // Chrome time: microseconds since 1601-01-01 UTC.
        const t = Number(BigInt(r.last_visit_time) / 1000n) - 11644473600000;
        if (!(t > 0) || t > Date.now() + 86400000) continue;
        existing.add(r.url);
        historyStore.data.items.push({ url: r.url, title: r.title || '', t });
        added++;
      }
    } catch (e) { if (process.env.AURA_DEBUG) console.log('[importHistory]', e.message); }
    finally { for (const ext of ['', '-wal', '-shm']) { try { fs.unlinkSync(tmp + ext); } catch {} } }
  }
  historyStore.data.items.sort((a, b) => a.t - b.t);
  if (historyStore.data.items.length > 20000) historyStore.data.items.splice(0, historyStore.data.items.length - 20000);
  favByOrigin.clear(); indexFavicons();
  historyStore.save(0);
  return added;
}

// Pull the http(s) URLs out of a Chromium session file (SNSS, a binary command
// log). We scan tolerantly rather than parse every command version.
function urlsFromSnss(buf) {
  const s = buf.toString('latin1');
  const out = [];
  const re = /https?:\/\/[^\x00-\x20"'<>\\^`{|}]{3,}/g;
  let m;
  while ((m = re.exec(s))) {
    let u = m[0].replace(/[)\].,;]+$/, '');
    try { const url = new URL(u); if (url.hostname.includes('.')) out.push(url.href); } catch {}
  }
  return out;
}
function importOpenTabs(which) {
  const newest = (dir, prefix) => {
    try {
      return fs.readdirSync(dir).filter(n => n.startsWith(prefix))
        .map(n => ({ f: path.join(dir, n), m: fs.statSync(path.join(dir, n)).mtimeMs }))
        .sort((a, b) => b.m - a.m)[0]?.f;
    } catch { return null; }
  };
  let urls = [];
  for (const prof of browserProfiles(which)) {
    const files = [path.join(prof, 'Current Session'), path.join(prof, 'Current Tabs')];
    const sess = path.join(prof, 'Sessions');
    files.push(newest(sess, 'Session_'), newest(sess, 'Tabs_'));
    for (const f of files) { if (!f) continue; try { urls.push(...urlsFromSnss(fs.readFileSync(f))); } catch {} }
    if (urls.length) break;
  }
  const seen = new Set(), pick = [];
  for (const u of urls) {
    if (seen.has(u) || /^https?:\/\/(newtab|ntp)\b/.test(u)) continue;
    seen.add(u); pick.push(u);
    if (pick.length >= 50) break;
  }
  for (const u of pick) addSleepingTab(u, '', S.activeSpaceId);
  push();
  return pick.length;
}

let syncTimer = null;
function writeSync(data) {
  if (!S.settings.syncFolder) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    try {
      const out = { v: 1, t: Date.now(), spaces: data.spaces, tabs: data.tabs, bookmarks: data.bookmarks, settings: { ...data.settings, syncFolder: undefined } };
      fs.writeFileSync(path.join(S.settings.syncFolder, 'aura-sync.json'), JSON.stringify(out));
    } catch {}
  }, 3000);
}
function readSync() {
  if (!S.settings.syncFolder) return;
  try {
    const file = path.join(S.settings.syncFolder, 'aura-sync.json');
    const mine = fs.statSync(path.join(USER_DATA, 'state.json')).mtimeMs;
    if (fs.statSync(file).mtimeMs <= mine + 5000) return;
    const d = JSON.parse(fs.readFileSync(file, 'utf8'));
    Object.assign(S, { spaces: d.spaces, tabs: d.tabs, bookmarks: d.bookmarks });
    Object.assign(S.settings, d.settings, { syncFolder: S.settings.syncFolder });
    shortcutMap = null;
    if (!space(S.activeSpaceId)) S.activeSpaceId = S.spaces[0].id;
  } catch {}
}

// ───────────────────────── settings ─────────────────────────
const RESTART_KEYS = ['darkenPages', 'hardwareAcceleration'];
function setSetting(key, value) {
  setImmediate(() => H.settingChanged?.(key));
  if (key === 'language') setImmediate(applyLang);
  if (key === 'throttleBackground') for (const r of rt.values()) r.view?.webContents.setBackgroundThrottling(r.pip ? false : !!value);
  if (key === 'defaultZoom') for (const [tid, r] of rt) if (r.view && !(hostOf(T(tid)?.url) in S.zoom)) r.view.webContents.setZoomLevel(value);
  if (key === 'adblockAllow' && blocker) {
    const gone = S.settings.adblockAllow.filter(h => !value.includes(h));
    if (gone.length) blocker.updateFromDiff({ removed: gone.map(h => `@@||${h}^$document`) });
  }
  S.settings[key] = value;
  if (key === 'shortcuts') shortcutMap = null;
  if (key === 'theme') nativeTheme.themeSource = value;
  if (key === 'glass') applyGlass();
  if (key === 'adblock') applyAdblock();
  if (RESTART_KEYS.includes(key)) toast('Takes effect after restart', { label: 'Restart', cmd: 'restart' });
  if (key === 'syncFolder') store.save(0);
  push();
}
function applyGlass() {
  if (!win) return;
  try { win.setBackgroundMaterial(S.settings.glass ? 'mica' : 'none'); } catch {}
}
function applyTitleBar() {
  if (!win) return;
  const dark = nativeTheme.shouldUseDarkColors;
  try { win.setTitleBarOverlay({ color: '#00000000', symbolColor: dark ? '#f5f5f7' : '#1d1d1f', height: 46 }); } catch {}
}

// ───────────────────────── privacy & blocking ─────────────────────────
function siteOf(host) {
  const parts = (host || '').split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const sl = parts[parts.length - 2];
  const two = ['co', 'com', 'net', 'org', 'gov', 'ac', 'edu', 'ne', 'or'].includes(sl) && parts[parts.length - 1].length === 2;
  return parts.slice(two ? -3 : -2).join('.');
}

// ───────────────────────── stall watchdog & diagnostics ─────────────────────────
// Tracks main-frame request stages per webContentsId so if a cold-start / DoH / socket
// stall leaves a tab stuck at ~60% with no did-fail-load, Aura logs the exact stuck stage
// to %APPDATA%\Aura\net-stall.log and auto-recovers without needing an app restart.
const netStage = new Map(); // wc.id -> { stage, url, t, status, err }
function logStall(entry) {
  try {
    const file = path.join(USER_DATA, 'net-stall.log');
    fs.promises.appendFile(file, JSON.stringify(entry) + '\n').catch(() => {});
  } catch {}
}
function clearStallWatchdog(id) {
  const rr = rt.get(id);
  if (rr?.stallTimer) { clearTimeout(rr.stallTimer); rr.stallTimer = null; }
}
function armStallWatchdog(id, wc) {
  clearStallWatchdog(id);
  const rr = rt.get(id);
  const cur = T(id);
  const targetUrl = wc.getURL() || cur?.url || '';
  if (!rr || !/^https?:/i.test(targetUrl)) return;
  const st = netStage.get(wc.id);
  if (st && st.stage === 'responseStarted' && Date.now() - st.t < 5000) return;
  rr.stallTimer = setTimeout(async () => {
    rr.stallTimer = null;
    if (wc.isDestroyed() || !rr.loading) return;
    const latest = netStage.get(wc.id);
    if (latest && latest.stage === 'responseStarted') return;
    const url = cur?.url || wc.getURL() || targetUrl;
    if (!/^https?:/i.test(url)) return;
    const tries = rr.stallRetries || 0;
    const entry = {
      ts: new Date().toISOString(),
      uptimeMs: Date.now() - appStartedAt,
      tryNum: tries + 1,
      url,
      stage: latest?.stage || 'none',
      stageAgeMs: latest ? Date.now() - latest.t : null,
      lastErr: latest?.err || null,
      dns: S.settings.dns,
      dnsStrict: !!S.settings.dnsStrict,
      adblock: !!S.settings.adblock,
      extCount: browseSession ? browseSession.extensions.getAllExtensions().length : 0,
    };
    logStall(entry);
    if (tries >= 2) return;
    rr.stallRetries = tries + 1;
    if (!S.settings.dnsStrict) H.fallbackOsDns?.();
    try { await wc.session.forceReloadProxyConfig(); } catch {}
    try { await wc.session.closeAllConnections(); } catch {}
    if (wc.isDestroyed()) return;
    try { wc.stop(); } catch {}
    setTimeout(() => {
      if (wc.isDestroyed()) return;
      wc.loadURL(url).catch(() => {});
    }, 250);
  }, 6000);
}

const AUTH_EXEMPT_HOST = /(^|\.)(accounts\.google\.com|accounts\.youtube\.com|apis\.google\.com|gstatic\.com|login\.microsoftonline\.com|login\.live\.com|appleid\.apple\.com)$/i;
// First-party media CDNs whose eTLD+1 differs from the site (e.g. YouTube -> googlevideo.com, Twitch -> ttvnw.net).
// Stripping cookies or referrers on these causes buffering stalls and YouTube SABR stream resets back to 0:00.
const MEDIA_CDN_PAIRS = [
  [/^(www\.|m\.|music\.)?youtube\.com$|^youtu\.be$/i, /(^|\.)(googlevideo\.com|ytimg\.com|ggpht\.com|youtube-nocookie\.com|jnn-pa\.googleapis\.com)$/i],
  [/(^|\.)twitch\.tv$/i, /(^|\.)(ttvnw\.net|jtvnw\.net)$/i],
];
function isFirstPartyMediaCdn(topHost, reqHost) {
  return MEDIA_CDN_PAIRS.some(([topRe, cdnRe]) => topRe.test(topHost) && cdnRe.test(reqHost));
}
function hardenSession(sess) {
  sess.setUserAgent(UA);
  sess.setSpellCheckerEnabled(false);
  sess.webRequest.onBeforeSendHeaders((details, cb) => {
    if (details.resourceType === 'mainFrame' && details.webContentsId) {
      netStage.set(details.webContentsId, { stage: 'beforeSendHeaders', url: details.url, t: Date.now() });
    }
    const h = details.requestHeaders || {};
    try {
      const reqHost = hostOf(details.url);
      let top = '';
      const tid = wcToTab.get(details.webContentsId);
      top = tid ? (S.tabs[tid]?.url || '') : '';
      if (!top && details.webContentsId) { try { top = WebContents.fromId(details.webContentsId)?.getURL() || ''; } catch {} }
      const topHost = hostOf(top);
      const isAuthFlow = AUTH_EXEMPT_HOST.test(reqHost) || AUTH_EXEMPT_HOST.test(topHost) || isFirstPartyMediaCdn(topHost, reqHost);

      if (h['User-Agent'] && /Electron\//i.test(h['User-Agent'])) h['User-Agent'] = UA;
      if (h['sec-ch-ua'] || h['Sec-CH-UA']) {
        const chKey = h['sec-ch-ua'] ? 'sec-ch-ua' : 'Sec-CH-UA';
        h[chKey] = `"Google Chrome";v="${CHROME_MAJOR}", "Chromium";v="${CHROME_MAJOR}", "Not_A Brand";v="24"`;
      }
      if (h['sec-ch-ua-full-version-list'] || h['Sec-CH-UA-Full-Version-List']) {
        const k = h['sec-ch-ua-full-version-list'] ? 'sec-ch-ua-full-version-list' : 'Sec-CH-UA-Full-Version-List';
        const fullV = process.versions.chrome || `${CHROME_MAJOR}.0.0.0`;
        h[k] = `"Google Chrome";v="${fullV}", "Chromium";v="${fullV}", "Not_A Brand";v="24.0.0.0"`;
      }

      if (!isAuthFlow) {
        if (S.settings.gpc) h['Sec-GPC'] = '1';
        if (S.settings.dnt) h.DNT = '1';
        if (S.settings.trimReferrer && h.Referer) {
          try { const r = new URL(h.Referer); if (siteOf(r.hostname) !== siteOf(reqHost)) h.Referer = r.origin + '/'; } catch { delete h.Referer; }
        }
        if (S.settings.blockThirdPartyCookies && details.resourceType !== 'mainFrame' && h.Cookie) {
          const a = siteOf(topHost), b = siteOf(reqHost);
          if (a && b && a !== b) delete h.Cookie;
        }
      }
    } catch {}
    cb({ requestHeaders: h });
  });
  sess.webRequest.onSendHeaders(details => {
    if (details.resourceType === 'mainFrame' && details.webContentsId) {
      netStage.set(details.webContentsId, { stage: 'sendHeaders', url: details.url, t: Date.now() });
    }
  });
  sess.webRequest.onResponseStarted(details => {
    if (details.resourceType === 'mainFrame' && details.webContentsId) {
      netStage.set(details.webContentsId, { stage: 'responseStarted', url: details.url, status: details.statusCode, t: Date.now() });
      const tid = wcToTab.get(details.webContentsId);
      if (tid) clearStallWatchdog(tid);
    }
  });
  sess.webRequest.onErrorOccurred(details => {
    if (details.resourceType === 'mainFrame' && details.webContentsId) {
      netStage.set(details.webContentsId, { stage: 'error', url: details.url, err: details.error, t: Date.now() });
    }
  });
  const ALWAYS = new Set(['fullscreen', 'pointerLock', 'keyboardLock', 'clipboard-sanitized-write', 'window-management']);
  const ASK = new Set(['media', 'geolocation', 'notifications', 'midi', 'midiSysex', 'clipboard-read', 'display-capture', 'idle-detection', 'speaker-selection', 'hid', 'serial', 'usb']);
  sess.setPermissionRequestHandler((wc, permission, cb, details) => {
    if (ALWAYS.has(permission)) return cb(true);
    if (!ASK.has(permission)) return cb(false);
    const host = hostOf(details.requestingUrl || wc?.getURL());
    const key = `${host}|${permission}`;
    if (key in S.permissions) return cb(S.permissions[key]);
    if (S.settings.permDefault?.[permission] === 'block') return cb(false);
    const tabId = tabOfWc(wc);
    const same = [...pendingPerms.values()].find(p => p.key === key && p.tabId === tabId);
    if (same) { same.cbs.push(cb); return; }   // asking again while the bar is up adds nothing
    const pid = 'p-' + uid();
    // After three "Not now"s a site's request no longer opens the bar; it waits behind an icon in the address bar.
    const quiet = (S.permDismissed?.[key] || 0) >= 3;
    pendingPerms.set(pid, { cbs: [cb], key, tabId });
    ui('permission', { id: pid, host, permission, mediaTypes: details.mediaTypes || [], tabId, quiet });
  });
  sess.setPermissionCheckHandler((wc, permission, origin) => {
    if (ALWAYS.has(permission)) return true;
    return S.permissions[`${hostOf(origin)}|${permission}`] === true;
  });
  sess.on('will-download', (e, item, wc) => {
    // A download resumed with "Resume" comes back here with its path already set: keep its row.
    const again = item.getSavePath() && downloads.find(x => x.resume && x.file === item.getSavePath());
    if (again) { again.resume = null; again.state = 'progressing'; watchDownload(again, item, sess); push(); return; }
    const dir = S.settings.downloadDir && fs.existsSync(S.settings.downloadDir) ? S.settings.downloadDir : app.getPath('downloads');
    let name = item.getFilename(), file = path.join(dir, name), n = 1;
    while (fs.existsSync(file)) { const ext = path.extname(name); file = path.join(dir, `${path.basename(name, ext)} (${n++})${ext}`); }
    if (S.settings.askDownload) {
      const picked = dialog.showSaveDialogSync(win, { defaultPath: file });
      if (!picked) { item.cancel(); return; }
      file = picked;
    }
    item.setSavePath(file);
    const d = { id: 'd-' + uid(), name: path.basename(file), file, url: item.getURL(), state: 'progressing', received: 0, total: item.getTotalBytes(), t: Date.now(),
      risky: RISKY_FILE.test(file), priv: sess === privateSession };
    let ref = '';
    try { ref = wc?.getURL?.() || ''; } catch {}
    // A download never becomes the tab's page: keep the page it was on, so restoring the session doesn't download it again.
    const owner = tabOfWc(wc), ot = owner && T(owner);
    if (ot && ot.url === item.getURL()) { ot.url = ref || ''; if (!ref) ot.title = ''; push(); }
    Object.defineProperty(d, 'ref', { value: ref, enumerable: false, writable: true });
    downloads.unshift(d);
    if (downloads.length > 100) downloads.pop();
    watchDownload(d, item, sess);
    ui('downloadStarted');
    push();
  });
}

// ── Download safety and recovery ──
// Files that can run code or change Windows settings get a warning before Aura opens them.
const RISKY_FILE = /\.(exe|msi|msix|msixbundle|appx|appxbundle|bat|cmd|com|scr|pif|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|hta|cpl|jar|reg|lnk|dll|sys|inf|iso|img|vhd|vhdx|application|appref-ms|msp|mst|scf|url|chm|py|pyw)$/i;
// Like Edge and Chrome, tag finished files as coming from the internet ("Mark of the Web"),
// so Windows SmartScreen and Office check them before they run. Private-window downloads keep no addresses.
function markFromInternet(d) {
  const clean = u => String(u || '').replace(/[\r\n]/g, '');
  const web = u => /^https?:/i.test(u) ? clean(u) : 'about:internet';
  const lines = ['[ZoneTransfer]', 'ZoneId=3'];
  if (!d.priv) { if (d.ref && /^https?:/i.test(d.ref)) lines.push('ReferrerUrl=' + clean(d.ref)); lines.push('HostUrl=' + web(d.url)); }
  try { fs.writeFileSync(d.file + ':Zone.Identifier', lines.join('\r\n') + '\r\n'); } catch {}
}
function watchDownload(d, item, sess) {
  Object.defineProperty(d, 'item', { value: item, enumerable: false, configurable: true, writable: true });
  d.tries = 0; d.stalled = false;
  item.on('updated', (ev, st) => {
    const before = d.received;
    d.state = st; d.received = item.getReceivedBytes(); d.total = item.getTotalBytes();
    if (st === 'interrupted') {
      // A dropped connection: pick up where it stopped, a few times; then wait for "Resume".
      if (item.canResume() && d.tries < 4) {
        d.tries++;
        setTimeout(() => { if (item.getState() === 'interrupted' && item.canResume()) item.resume(); else { d.stalled = true; push(); patchDownloads(true); } }, 1500 * d.tries);
      } else d.stalled = true;
    } else if (st === 'progressing' && d.received > before) { d.stalled = false; d.tries = Math.min(d.tries, 2); }
    push(); patchDownloads();
  });
  item.once('done', (ev, st) => {
    d.state = st; d.received = item.getReceivedBytes();
    if (st === 'interrupted') {
      // Keep what is needed to continue it later with "Resume".
      d.resume = { path: d.file, urlChain: item.getURLChain(), offset: item.getReceivedBytes(), length: item.getTotalBytes(),
        lastModified: item.getLastModifiedTime(), eTag: item.getETag(), startTime: item.getStartTime(), mimeType: item.getMimeType() };
      Object.defineProperty(d, 'sess', { value: sess, enumerable: false, configurable: true, writable: true });
    }
    if (st === 'completed') {
      markFromInternet(d);
      toast(`Downloaded ${d.name}`, { label: 'Open', cmd: 'openDownload', arg: d.id });
      // Aura in the background: say so with a Windows notification.
      if (win && !win.isFocused() && Notification.isSupported()) {
        const n = new Notification({ title: tr('Download complete'), body: d.name + (d.risky ? ' — ' + tr('can make changes to your PC') : '') });
        n.on('click', () => { if (win.isMinimized()) win.restore(); win.focus(); shell.showItemInFolder(d.file); });
        n.show();
      }
    }
    push(); patchDownloads(true);
  });
}
async function confirmRisky(d) {
  if (!d.risky) return true;
  {
    const host = hostOf(d.url) || tr('an unknown site');
    const { response } = await dialog.showMessageBox(win, { type: 'warning', buttons: [tr('Open'), tr('Cancel')], defaultId: 1, cancelId: 1, noLink: true,
      title: 'Aura', message: tr('Open {name}?').replace('{name}', d.name),
      detail: tr('This file can run programs and make changes to your PC. It came from {host}. Open it only if you trust that site.').replace('{host}', host) });
    return response === 0;
  }
}
async function openDownloadSafe(d) {
  if (!d || d.state !== 'completed') return;
  if (!fs.existsSync(d.file)) return toast(tr('That file was moved or deleted'));
  if (!(await confirmRisky(d))) return;
  shell.openPath(d.file);
}
async function openDownloadWith(d) {
  if (!d || d.state !== 'completed') return;
  if (!fs.existsSync(d.file)) return toast(tr('That file was moved or deleted'));
  if (!(await confirmRisky(d))) return;
  H.openWith?.(d.file);
}
function resumeDownload(d) {
  if (!d) return;
  if (d.item && d.item.getState() === 'interrupted' && d.item.canResume()) { d.stalled = false; d.tries = 0; d.state = 'progressing'; d.item.resume(); push(); patchDownloads(true); return; }
  if (!d.resume || !d.sess) return;
  if (!fs.existsSync(d.file) && !fs.existsSync(d.file + '.crdownload')) d.resume.offset = 0;
  d.state = 'progressing'; push();
  d.sess.createInterruptedDownload(d.resume);
}

// ── Downloads popup: opens under the toolbar button when a download starts, like Edge and Chrome ──
const dlSize = n => n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
function dlStatus(d) {
  if (d.state === 'progressing') return d.total ? `${dlSize(d.received)} of ${dlSize(d.total)} · ${Math.round(d.received / d.total * 100)}%` : `${dlSize(d.received)} so far`;
  if (d.state === 'completed') return d.risky ? tr('Done · {size} · can make changes to your PC').replace('{size}', dlSize(d.received || d.total)) : tr('Done · {size} · click to open').replace('{size}', dlSize(d.received || d.total));
  if (d.state === 'cancelled') return tr('Cancelled');
  if (d.state === 'interrupted') return d.resume || d.stalled ? tr('Stopped at {size} · click to resume').replace('{size}', dlSize(d.received)) : tr('Connection lost · trying again…');
  return tr('Stopped. Try downloading it again.');
}
let dlPopupOpen = false, dlPatchTimer = null;
function downloadsPopup(rect) {
  const list = downloads.slice(0, 5);
  const dir = S.settings.downloadDir && fs.existsSync(S.settings.downloadDir) ? S.settings.downloadDir : app.getPath('downloads');
  dlPopupOpen = true;
  popup([
    { label: 'Downloads', header: true },
    ...(list.length ? list.map(d => ({ key: d.id, label: d.name, icon: d.state === 'completed' ? (d.risky ? 'warn' : 'file') : 'download', sub: dlStatus(d),
      click: () => { if (d.state === 'completed') openDownloadSafe(d); else if (d.resume || d.stalled) resumeDownload(d); } })) : [{ label: 'Nothing downloaded yet', info: true }]),
    { type: 'separator' },
    { label: 'Open Downloads folder', icon: 'folder', click: () => (list[0]?.state === 'completed' ? shell.showItemInFolder(list[0].file) : shell.openPath(dir)) },
    { label: 'See all downloads', icon: 'list', click: () => ui('downloads') },
  ], { rect, align: 'right', wide: true, onClose: () => { dlPopupOpen = false; } });
}
function patchDownloads(now) {
  if (!dlPopupOpen || !menuView) return;
  const send = () => { dlPatchTimer = null; if (dlPopupOpen) menuView.webContents.send('menu-patch', downloads.slice(0, 5).map(d => ({ key: d.id, sub: dlStatus(d) }))); };
  if (now) { clearTimeout(dlPatchTimer); send(); } else if (!dlPatchTimer) dlPatchTimer = setTimeout(send, 400);
}

async function setupAdblock() {
  try {
    const { ElectronBlocker } = require('@ghostery/adblocker-electron');
    // Ghostery registers global IPC handlers per session; normal and private
    // sessions share one blocker, so a second registration is harmless.
    const handle = ipcMain.handle.bind(ipcMain);
    ipcMain.handle = (ch, fn) => { try { handle(ch, fn); } catch {} };
    const cache = path.join(USER_DATA, 'adblock-engine.bin');
    blocker = await ElectronBlocker.fromPrebuiltFull(net.fetch.bind(net), {
      path: cache, read: fs.promises.readFile, write: fs.promises.writeFile,
    });
    // Ghostery runs each scriptlet at the page's top level, so on sites with many of them
    // (YouTube gets ~34) their shared helpers collide: `class JSONPath` is redeclared and
    // `function proxyApplyFn` is overwritten until its toString wrapper points at itself,
    // overflowing the stack whenever the page fetches JSON. The video player then never
    // loads. Run each scriptlet in its own function scope (as uBlock Origin does), in the
    // frame that asked, and only on a page's first request, not on every DOM update.
    const inject = blocker.onInjectCosmeticFilters;
    const SG = /^\s*if \(typeof scriptletGlobals === 'undefined'\) \{ var scriptletGlobals = \{\}; \};?/;
    blocker.onInjectCosmeticFilters = (event, url, msg) => {
      const wc = event.sender, frame = event.senderFrame || wc.mainFrame;
      const sub = !!frame?.parent;
      const run = code => { try { frame.executeJavaScript(code, true).catch(() => {}); } catch {} };
      // Collect this page's scriptlets, then run them together: one shared
      // scriptletGlobals, each scriptlet in its own function.
      const batch = [];
      const flush = () => {
        if (!batch.length) return;
        run(`(function(){const scriptletGlobals={};\n${batch.map(s => `try{(function(){\n${s.replace(SG, '')}\n})();}catch(e){}`).join('\n')}\n})();`);
      };
      const target = {
        executeJavaScript: msg === undefined ? code => {
          if (!batch.length) queueMicrotask(flush);
          batch.push(code);
        } : () => {},
        insertCSS: sub
          ? css => run(`(()=>{const s=document.createElement('style');s.textContent=${JSON.stringify(css)};(document.head||document.documentElement).appendChild(s)})()`)
          : (css, o) => wc.insertCSS(css, o),
      };
      return inject({ frameId: event.frameId, processId: event.processId, senderFrame: frame, sender: target }, url, msg);
    };
    // Guard Ghostery's webRequest hooks so an exception can never swallow a callback and freeze a page load.
    const origBeforeReq = blocker.onBeforeRequest;
    blocker.onBeforeRequest = (details, callback) => {
      if (details.resourceType === 'mainFrame' && isExtensionLoopUrl(details.url)) {
        return callback({ cancel: true });
      }
      if (details.resourceType === 'mainFrame' && details.webContentsId) {
        netStage.set(details.webContentsId, { stage: 'beforeRequest', url: details.url, t: Date.now() });
      }
      let called = false;
      const safeCb = res => { if (!called) { called = true; callback(res); } };
      try { origBeforeReq(details, safeCb); } catch { safeCb({}); }
    };
    const origHeadersRec = blocker.onHeadersReceived;
    blocker.onHeadersReceived = (details, callback) => {
      let called = false;
      const safeCb = res => { if (!called) { called = true; callback(res); } };
      try { origHeadersRec(details, safeCb); } catch { safeCb({}); }
    };
    blocker.on('request-blocked', req => {
      blockedTotals.session++; S.stats.blocked++;
      const id = wcToTab.get(req.tabId);
      if (id && rt.get(id)) rt.get(id).blocked = (rt.get(id).blocked || 0) + 1;
      lazyPush();
    });
    setImmediate(() => H.applyCustomFilters?.());
    const authAllow = ['@@||accounts.google.com^$document', '@@||accounts.youtube.com^$document'];
    blocker.updateFromDiff({ added: [...authAllow, ...S.settings.adblockAllow.map(h => `@@||${h}^$document`)] });
    applyAdblock();
    // Refresh the lists in the background once a day.
    try { if (Date.now() - fs.statSync(cache).mtimeMs > 86400000) fs.unlinkSync(cache); } catch {}
  } catch (e) { console.error('adblock failed', e); }
}
function applyAdblock() {
  if (!blocker) return;
  for (const sess of [browseSession, privateSession, ...spaceSessions.values()]) {
    const on = blocker.isBlockingEnabled(sess);
    if (S.settings.adblock && !on) blocker.enableBlockingInSession(sess);
    if (!S.settings.adblock && on) blocker.disableBlockingInSession(sess);
  }
}
function toggleSiteAdblock() {
  const t = T(activeTabId());
  const host = hostOf(t?.url);
  if (!host || !blocker) return;
  const list = S.settings.adblockAllow;
  const filter = `@@||${host}^$document`;
  if (list.includes(host)) { S.settings.adblockAllow = list.filter(h => h !== host); blocker.updateFromDiff({ removed: [filter] }); }
  else { list.push(host); blocker.updateFromDiff({ added: [filter] }); }
  rt.get(t.id)?.view?.webContents.reload();
  push();
}

const PERM_LABELS = {
  tabs: 'Tabs', activeTab: 'Active tab', storage: 'Storage', cookies: 'Cookies', history: 'History',
  bookmarks: 'Bookmarks', downloads: 'Downloads', clipboardRead: 'Read clipboard', clipboardWrite: 'Write clipboard',
  notifications: 'Notifications', webRequest: 'Network requests', declarativeNetRequest: 'Block requests',
  scripting: 'Run scripts', contextMenus: 'Context menus', alarms: 'Background timers',
};
function formatExtPerms(manifest) {
  const out = [];
  const hosts = [...(manifest?.host_permissions || []), ...(manifest?.permissions || []).filter(p => /:\/\/|<all_urls>/.test(p))];
  if (hosts.some(h => h === '<all_urls>' || /^\*:\/\/\*\/\*?$/.test(h) || /^https?:\/\/\*\/\*/.test(h))) out.push('All websites');
  else if (hosts.length) out.push(`${hosts.length} site${hosts.length === 1 ? '' : 's'}`);
  for (const p of (manifest?.permissions || [])) {
    if (PERM_LABELS[p] && !out.includes(PERM_LABELS[p])) out.push(PERM_LABELS[p]);
  }
  return out.slice(0, 5);
}
function extensionMeta(e) {
  const m = e.manifest || {};
  return {
    id: e.id, name: e.name, version: e.version || m.version || '',
    description: String(m.description || '').replace(/\s+/g, ' ').trim().slice(0, 160),
    optionsPage: m.options_ui?.page || m.options_page || '',
    permissions: formatExtPerms(m),
    path: e.path || '',
  };
}
const extIconCache = new Map();
function extIconDataUrl(extPath, manifest) {
  if (!extPath) return '';
  if (extIconCache.has(extPath)) return extIconCache.get(extPath);
  let url = '';
  try {
    let m = manifest;
    if (!m) {
      const mp = path.join(extPath, 'manifest.json');
      if (fs.existsSync(mp)) m = JSON.parse(fs.readFileSync(mp, 'utf8'));
    }
    let rel = '';
    for (const src of [m?.icons, m?.action?.default_icon, m?.browser_action?.default_icon]) {
      if (!src) continue;
      if (typeof src === 'string') { rel = src; break; }
      if (typeof src === 'object') {
        for (const sz of ['48', '32', '64', '128', '24', '16']) if (src[sz]) { rel = src[sz]; break; }
        if (!rel) {
          const vals = Object.values(src).filter(v => typeof v === 'string');
          if (vals.length) rel = vals[vals.length - 1];
        }
        if (rel) break;
      }
    }
    if (rel) {
      const full = path.resolve(extPath, rel.replace(/^[/\\]+/, ''));
      if (full.startsWith(path.resolve(extPath)) && fs.existsSync(full)) {
        const ext = path.extname(full).toLowerCase();
        if (ext === '.svg') {
          url = 'data:image/svg+xml;base64,' + fs.readFileSync(full).toString('base64');
        } else {
          const img = nativeImage.createFromPath(full);
          if (!img.isEmpty()) {
            const sz = img.getSize();
            const out = (sz.width > 48 || sz.height > 48) ? img.resize({ width: 48, height: 48, quality: 'good' }) : img;
            url = out.toDataURL();
          } else {
            const mime = ext === '.webp' ? 'image/webp' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.ico' ? 'image/x-icon' : 'image/png';
            url = `data:${mime};base64,` + fs.readFileSync(full).toString('base64');
          }
        }
      }
    }
  } catch {}
  extIconCache.set(extPath, url);
  return url;
}
function allExtensionsList() {
  const pins = S.settings.pinnedExtensions || [];
  const disabled = S.settings.disabledExtensions || {};
  const map = new Map();
  if (browseSession) {
    for (const e of browseSession.extensions.getAllExtensions()) {
      const meta = extensionMeta(e);
      map.set(e.id, { ...meta, enabled: true, pinned: pins.includes(e.id), icon: extIconDataUrl(e.path, e.manifest) || `crx://extension-icon/${e.id}/48/2` });
    }
  }
  for (const [id, d] of Object.entries(disabled)) {
    if (map.has(id)) continue;
    map.set(id, { ...d, id, enabled: false, pinned: pins.includes(id), icon: extIconDataUrl(d.path) || '' });
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

async function setupExtensions() {
  try {
    const { ElectronChromeExtensions } = require('electron-chrome-extensions');
    extensions = new ElectronChromeExtensions({
      license: 'GPL-3.0',
      session: browseSession,
      createTab: async details => {
        const id = createTab({ url: details.url || '', active: details.active !== false });
        return [ensureView(id)?.webContents || rt.get(id).view.webContents, win];
      },
      selectTab: wc => { const id = tabOfWc(wc); if (id) activateTab(id); },
      removeTab: wc => { const id = tabOfWc(wc); if (id) closeTab(id); },
      createWindow: async details => {
        const url = Array.isArray(details.url) ? details.url[0] : details.url;
        createTab({ url: url || '' });
        return win;
      },
      assignTabDetails: (details, wc) => { const id = tabOfWc(wc); if (id) details.discarded = !rt.get(id)?.view; },
    });
    ElectronChromeExtensions.handleCRXProtocol(session.defaultSession);
    try { ElectronChromeExtensions.handleCRXProtocol(browseSession); } catch {}
    extensions.on('browser-action-popup-created', () => {});
    if (process.env.AURA_DEBUG && process.env.AURA_EXT) browseSession.extensions.loadExtension(process.env.AURA_EXT).catch(e => console.error('dev ext', e.message));
  } catch (e) { console.error('extensions failed', e); }
  try {
    const { installChromeWebStore, updateExtensions } = require('electron-chrome-web-store');
    // Defer extension update checks by 60s so hot-reloading an extension never disrupts initial boot navigations.
    await installChromeWebStore({ session: browseSession, autoUpdate: false });
    setTimeout(() => {
      updateExtensions(browseSession).catch(() => {});
      setInterval(() => updateExtensions(browseSession).catch(() => {}), 6 * 3600000);
    }, 60000);
  } catch (e) { console.error('web store failed', e); }
  // Keep extensions the user turned off disabled across restarts.
  const disabled = S.settings.disabledExtensions || {};
  for (const id of Object.keys(disabled)) {
    const loaded = browseSession.extensions.getExtension(id);
    if (loaded) {
      disabled[id] = extensionMeta(loaded);
      try { browseSession.extensions.removeExtension(id); } catch {}
    }
  }
  browseSession.extensions.on('extension-loaded', () => { invalidateExtCache(); push(); });
  browseSession.extensions.on('extension-unloaded', () => { invalidateExtCache(); push(); });
  invalidateExtCache();
  push();
}

// ───────────────────────── efficiency & game mode ─────────────────────────
const appStartedAt = Date.now();
let blurTimer = null, lowered = false;
function setPriority(low, force = false) {
  if (low && win?.isFocused()) return;
  if (!low) clearTimeout(blurTimer);
  if (!force && lowered === low) return;
  lowered = low;
  const prio = low ? os.constants.priority.PRIORITY_BELOW_NORMAL : os.constants.priority.PRIORITY_NORMAL;
  try { os.setPriority(process.pid, prio); } catch {}
  for (const m of app.getAppMetrics()) { try { os.setPriority(m.pid, prio); } catch {} }
}
function sweep({ aggressive = false } = {}) {
  const now = Date.now();
  const limit = (aggressive ? Math.min(5, S.settings.sleepAfterMin || 5) : S.settings.sleepAfterMin) * 60000;
  const visible = new Set([activeTabId(), split?.a, split?.b]);
  for (const [id, r] of rt) {
    const t = T(id);
    if (!t || !r.view || visible.has(id) || t.keepAwake || r.audible || r.pip) continue;
    if (S.settings.sleepAfterMin > 0 && now - t.lastActive > limit) sleepTab(id);
  }
  const hours = S.settings.archiveAfterHours;
  if (hours > 0) {
    for (const t of Object.values(S.tabs)) {
      const sp = space(t.spaceId);
      if (!sp || sp.pinned.includes(t.id) || visible.has(t.id) || t.keepAwake || sp.folders.some(f => f.tabs.includes(t.id))) continue;
      if (now - t.lastActive > hours * 3600000) closeTab(t.id);
    }
  }
}
function updateMemory() {
  const byPid = new Map(app.getAppMetrics().map(m => [m.pid, m.memory?.privateBytes || m.memory?.workingSetSize || 0]));
  for (const r of rt.values()) {
    if (!r.view) continue;
    try { r.mem = Math.round((byPid.get(r.view.webContents.getOSProcessId()) || 0) / 1024); } catch {}
  }
}

// ───────────────────────── IPC from the shell ─────────────────────────
const commands = {
  layout: rect => { contentRect = { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.max(1, Math.round(rect.width)), height: Math.max(1, Math.round(rect.height)) }; layout(); },
  newTab: (url = '', opts = {}) => /^aura:/.test(url) ? null : createTab({ url: url ? resolveInput(url) : '', ...opts }),
  navigate: (input, opts = {}) => {
    const url = resolveInput(input);
    if (!url) return;
    let id = opts.tabId || activeTabId();
    if (opts.newTab || !id) return createTab({ url, priv: opts.priv });
    const t = T(id);
    if (url.startsWith('aura:')) return;
    t.url = url;
    if (t.title && PAGE_TITLES[(t.title || '').toLowerCase()]) t.title = '';
    const v = ensureView(id);
    if (v && v.webContents.getURL() !== url) v.webContents.loadURL(url).catch(() => {});
    activateTab(id);
  },
  activate: id => activateTab(id),
  close: id => closeTab(id || activeTabId()),
  back: id => rt.get(id || activeTabId())?.view?.webContents.navigationHistory.goBack(),
  forward: id => rt.get(id || activeTabId())?.view?.webContents.navigationHistory.goForward(),
  reload: id => { id = id || activeTabId(); const r = rt.get(id); if (!r) return; if (r.crashed || !r.view) { r.crashed = false; activateTab(id); } else r.view.webContents.reload(); },
  stop: () => rt.get(activeTabId())?.view?.webContents.stop(),
  tabMenu: id => tabMenu(id),
  choose: (options, current, rect) => new Promise(resolve => {
    popup(options.map(([value, label]) => ({ label, type: 'radio', checked: String(value) === String(current), click: () => resolve(value) })),
      { rect, minWidth: rect?.width, onClose: () => resolve(null) });
  }),
  moveTab: (id, opts) => moveTab(id, opts),
  sleep: id => sleepTab(id),
  mute: id => { const r = rt.get(id); if (!r?.view) return; r.muted = !r.muted; r.view.webContents.setAudioMuted(r.muted); push(); },
  sidebarMenu: () => popup([
    { label: 'New Tab', accelerator: 'Ctrl+T', click: () => ui('palette', { mode: 'new' }) },
    { label: 'New Private Tab', accelerator: 'Ctrl+Shift+N', click: () => createTab({ priv: true }) },
    { type: 'separator' },
    { label: 'New Folder…', click: () => ui('prompt', { kind: 'newFolder', title: 'New Folder', placeholder: 'Folder name' }) },
    { label: 'New Live Folder…', click: () => ui('prompt', { kind: 'newLiveFolder', title: 'New Live Folder', placeholder: 'Name' }) },
    { label: 'New Space…', click: () => ui('prompt', { kind: 'newSpace', title: 'New Space', placeholder: 'Name' }) },
    { type: 'separator' },
    { label: 'Tabs on Top', click: () => setSetting('tabLayout', 'top') },
  ]),
  reopen: () => reopenClosed(),
  addSpace: (name, color, isolated = false) => { const used = S.spaces.map(s => s.color); const sp = { id: 'sp-' + uid(), name: name || 'Space', color: color || (SPACE_COLORS.find(([c]) => !used.includes(c)) || SPACE_COLORS[S.spaces.length % 8])[0], icon: '', pinned: [], folders: [], tabs: [], activeTabId: null, isolated: !!isolated }; S.spaces.push(sp); switchSpace(sp.id); return sp.id; },
  updateSpace: (id, patch) => { Object.assign(space(id) || {}, patch); push(); },
  deleteSpace: id => {
    if (S.spaces.length < 2) return;
    const sp = space(id);
    [...sp.pinned, ...sp.tabs, ...sp.folders.flatMap(f => f.tabs)].forEach(t => { sp.pinned = []; closeTab(t, { record: false }); });
    S.spaces = S.spaces.filter(s => s.id !== id);
    if (S.activeSpaceId === id) switchSpace(S.spaces[0].id);
    if (sp.isolated) { const sess = spaceSession(id); Promise.allSettled([sess.clearStorageData(), sess.clearCache()]); spaceSessions.delete(id); }
    push();
  },
  switchSpace: id => switchSpace(id),
  spaceMenu: id => {
    const sp = space(id);
    popup([
      { label: sp.isolated ? 'Own cookies and sign-ins' : 'Shares cookies and sign-ins', info: true },
      ...(sp.isolated ? [{ label: 'Clear This Space’s Cookies and Data…', click: async () => { const sess = spaceSession(id); await sess.clearStorageData(); await sess.clearCache(); toast(`Cleared data for ${sp.name}`); } }] : []),
      { type: 'separator' },
      { label: 'Rename…', click: () => ui('prompt', { kind: 'renameSpace', id, title: 'Rename Space', value: sp.name }) },
      { label: 'Colour', submenu: SPACE_COLORS.map(([c, name]) => ({ label: name, swatch: c, type: 'radio', checked: sp.color === c, click: () => commands.updateSpace(id, { color: c }) })) },
      { type: 'separator' },
      { label: 'Delete Space', danger: true, enabled: S.spaces.length > 1, click: () => commands.deleteSpace(id) },
    ]);
  },
  addFolder: (name, opts = {}) => {
    const sp = activeSpace();
    const f = { id: 'f-' + uid(), name: name || 'Folder', open: true, tabs: [], feed: opts.feed || null, items: [], seen: [] };
    sp.folders.push(f);
    if (opts.tabId) moveTab(opts.tabId, { zone: 'folder', folderId: f.id, index: 0 });
    if (f.feed) refreshFeed(f);
    push();
    return f.id;
  },
  updateFolder: (id, patch) => { for (const sp of S.spaces) { const f = sp.folders.find(f => f.id === id); if (f) Object.assign(f, patch); } push(); },
  folderMenu: id => {
    const sp = S.spaces.find(s => s.folders.some(f => f.id === id));
    const f = sp.folders.find(f => f.id === id);
    popup([
      { label: 'Rename…', click: () => ui('prompt', { kind: 'renameFolder', id, title: 'Rename Folder', value: f.name }) },
      ...(f.feed ? [{ label: 'Refresh Feed', click: () => refreshFeed(f) }, { label: 'Mark All Read', click: () => { f.seen = (f.items || []).map(i => i.url); f.items.forEach(i => { i.unread = false; }); push(); } }] : []),
      { type: 'separator' },
      { label: 'Delete Folder (keep tabs)', click: () => { sp.tabs.unshift(...f.tabs); sp.folders = sp.folders.filter(x => x !== f); push(); } },
      { label: 'Delete Folder and Close Tabs', danger: true, click: () => { [...f.tabs].forEach(t => closeTab(t)); sp.folders = sp.folders.filter(x => x !== f); push(); } },
    ]);
  },
  openFeedItem: (folderId, url) => {
    for (const sp of S.spaces) {
      const f = sp.folders.find(f => f.id === folderId);
      if (!f) continue;
      f.seen = [...new Set([...(f.seen || []), url])].slice(-500);
      (f.items || []).forEach(i => { if (i.url === url) i.unread = false; });
    }
    createTab({ url });
  },
  split: id => toggleSplit(id),
  splitRatio: r => { if (split) { split.ratio = Math.max(0.2, Math.min(0.8, r)); layout(); } },
  swapSplit: () => { if (split) { [split.a, split.b] = [split.b, split.a]; animateNext = true; layout(); push(); } },
  modalSnap: async (opts = {}) => snapshotViews(!!opts.sharp),
  modalHide: open => {
    modalOpen = !!open; layout();
    if (!modalOpen) { const v = rt.get(activeTabId())?.view; v?.webContents.focus(); }
  },
  modal: async (open, opts = {}) => {
    if (open) { const shots = await snapshotViews(!!opts.sharp); modalOpen = true; layout(); return shots; }
    modalOpen = false; layout();
    const v = rt.get(activeTabId())?.view; v?.webContents.focus();
    return [];
  },
  peek: (url, id) => openPeek(url, id || activeTabId()),
  peekClose: () => closePeek(),
  peekOpen: () => peekToTab(),
  find: (text, opts = {}) => {
    const wc = rt.get(activeTabId())?.view?.webContents;
    if (!wc) return;
    if (!text) { wc.stopFindInPage('clearSelection'); ui('found', { active: 0, total: 0 }); return; }
    wc.findInPage(text, { forward: opts.forward !== false, findNext: !!opts.next, matchCase: false });
  },
  stopFind: () => rt.get(activeTabId())?.view?.webContents.stopFindInPage('keepSelection'),
  zoom: d => zoom(d),
  reader: () => readerArticle(),
  capture: () => capturePage(),
  translate: () => translatePage(),
  bookmark: (url, title) => toggleBookmark(url, title),
  removeBookmark: id => { S.bookmarks = S.bookmarks.filter(b => b.id !== id); push(); },
  history: q => searchHistory(q),
  pickDownloadDir: async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], defaultPath: S.settings.downloadDir || app.getPath('downloads') });
    if (!r.canceled && r.filePaths[0]) setSetting('downloadDir', r.filePaths[0]);
  },
  resetStats: () => { S.stats = { blocked: 0, since: Date.now() }; push(); },
  setPermDefault: (perm, v) => { S.settings.permDefault = { ...S.settings.permDefault, [perm]: v }; push(); },
  clearSiteData: async what => {
    const opts = { cache: { storages: [] }, cookies: { storages: ['cookies'] }, storage: { storages: ['localstorage', 'indexdb', 'serviceworkers', 'cachestorage', 'filesystem', 'websql', 'shadercache'] } }[what];
    if (what === 'cache') await browseSession.clearCache(); else await browseSession.clearStorageData(opts);
    return true;
  },
  recent: () => searchHistory('', 8),
  topSites: () => topSites(8),
  startData: (favUrls = []) => {
    if (!favByOrigin.size) indexFavicons();
    const favOf = u => { try { return favByOrigin.get(new URL(u).origin) || ''; } catch { return ''; } };
    return { top: topSites(12).map(x => ({ ...x, fav: favOf(x.url) })), recent: searchHistory('', 12), favs: favUrls.map(favOf) };
  },
  extMenu: rect => {
    const exts = browseSession.extensions.getAllExtensions();
    const pins = S.settings.pinnedExtensions;
    const togglePin = id => { S.settings.pinnedExtensions = pins.includes(id) ? S.settings.pinnedExtensions.filter(x => x !== id) : [...S.settings.pinnedExtensions, id]; invalidateExtCache(); push(); };
    const optionsOf = e => e.manifest?.options_ui?.page || e.manifest?.options_page;
    popup([
      { header: true, label: 'Extensions' },
      ...(exts.length ? [{ info: true, label: 'Full access', sub: 'These extensions can see and change information on sites you visit.' }] : [{ info: true, label: 'No extensions yet', sub: 'Add them from the Chrome Web Store. They work just like in Chrome.' }]),
      ...exts.map(e => ({
        ext: true, img: extIconDataUrl(e.path, e.manifest) || `crx://extension-icon/${e.id}/32/2`, label: e.name, pinned: pins.includes(e.id),
        click: () => setTimeout(() => ui('extActivate', { id: e.id }), 180), pinClick: () => togglePin(e.id),
        submenu: [
          { label: pins.includes(e.id) ? 'Unpin from Toolbar' : 'Pin to Toolbar', click: () => togglePin(e.id) },
          { label: 'Options', enabled: !!optionsOf(e), click: () => createTab({ url: `chrome-extension://${e.id}/${optionsOf(e)}` }) },
          { label: 'View in Chrome Web Store', click: () => createTab({ url: `https://chromewebstore.google.com/detail/${e.id}` }) },
          { type: 'separator' },
          { label: 'Remove from Aura', danger: true, click: async () => { await commands.removeExtension(e.id); S.settings.pinnedExtensions = S.settings.pinnedExtensions.filter(x => x !== e.id); toast(`Removed ${e.name}`); } },
        ],
      })),
      { type: 'separator' },
      { icon: 'gear', label: 'Manage Extensions', click: () => ui('settings', { section: 'extensions' }) },
      { icon: 'puzzle', label: 'Find More Extensions', external: true, click: () => createTab({ url: 'https://chromewebstore.google.com/' }) },
    ], { rect, align: 'right', wide: true });
  },
  startMenu: rect => {
    const s = S.settings;
    const tg = k => ({ type: 'checkbox', checked: !!s[k], click: () => setSetting(k, !s[k]) });
    const walls = [['graphite', 'Graphite'], ['plain', 'Plain'], ['dawn', 'Dawn'], ['ocean', 'Ocean'], ['forest', 'Forest'], ['sunset', 'Sunset']];
    popup([
      { label: 'Clock', ...tg('startClock') },
      { label: 'Favourites', ...tg('startFavourites') },
      { label: 'Frequently Visited', ...tg('startFrequent') },
      { label: 'Recently Visited', ...tg('startRecent') },
      { label: 'Privacy Report', ...tg('startReport') },
      { type: 'separator' },
      { label: 'Wallpaper', submenu: [
        ...walls.map(([k, l]) => ({ label: l, type: 'radio', checked: s.wallpaper?.type === 'gradient' && s.wallpaper.value === k, click: () => setSetting('wallpaper', { type: 'gradient', value: k }) })),
        { type: 'separator' },
        { label: 'Choose Picture…', click: () => commands.pickWallpaper() },
      ] },
    ], { rect, align: 'right' });
  },
  deleteHistory: url => { historyStore.data.items = historyStore.data.items.filter(i => i.url !== url); historyStore.save(0); },
  clearHistory: (hours = 0) => {
    const cut = hours ? Date.now() - hours * 3600000 : 0;
    historyStore.data.items = cut ? historyStore.data.items.filter(i => i.t < cut) : [];
    historyStore.save(0);
    toast('History cleared');
  },
  clearData: async () => {
    for (const sess of [browseSession, ...spaceSessions.values()]) { await sess.clearStorageData(); await sess.clearCache(); }
    historyStore.data.items = []; historyStore.save(0);
    toast('Cookies, site data, cache and history cleared');
  },
  suggest: async q => {
    const out = { tabs: [], history: [], bookmarks: [], search: [] };
    const ql = q.toLowerCase();
    out.tabs = Object.values(S.tabs).filter(t => t.url && ((t.title || '').toLowerCase().includes(ql) || t.url.toLowerCase().includes(ql))).slice(0, 4).map(t => ({ id: t.id, title: t.title, url: t.url, favicon: t.favicon, spaceId: t.spaceId }));
    out.bookmarks = S.bookmarks.filter(b => b.title.toLowerCase().includes(ql) || b.url.toLowerCase().includes(ql)).slice(0, 4);
    out.history = searchHistory(q, 6);
    const eng = ENGINES[S.settings.searchEngine];
    if (S.settings.suggestions && eng?.suggest && q.length > 1 && !/^\w+:\/\//.test(q)) {
      try {
        const res = await net.fetch(eng.suggest.replace('%s', encodeURIComponent(q)), { credentials: 'omit', headers: { 'User-Agent': UA }, session: session.fromPartition('aura-suggest') });
        const j = await res.json();
        out.search = (Array.isArray(j) ? (Array.isArray(j[1]) ? j[1] : j.map(x => x.phrase)) : []).filter(Boolean).slice(0, 5);
      } catch {}
    }
    return out;
  },
  resolve: q => resolveInput(q),
  openDownload: id => openDownloadSafe(downloads.find(d => d.id === id)),
  resumeDownload: id => resumeDownload(downloads.find(d => d.id === id)),
  localeDict: () => ({ lang: tr.lang || 'en', dict: langDict }),
  openDownloadWith: id => openDownloadWith(downloads.find(d => d.id === id)),
  showDownload: id => { const d = downloads.find(d => d.id === id); if (d) shell.showItemInFolder(d.file); },
  cancelDownload: id => downloads.find(d => d.id === id)?.item?.cancel(),
  clearDownloads: () => { for (let i = downloads.length - 1; i >= 0; i--) if (downloads[i].state !== 'progressing') downloads.splice(i, 1); push(); },
  showFile: f => shell.showItemInFolder(f),
  set: (k, v) => setSetting(k, v),
  importBookmarks: which => importBookmarks(which),
  importHistory: which => importHistory(which),
  importOpenTabs: which => importOpenTabs(which),
  recordShortcut: id => { recordingShortcut = SHORTCUTS.some(s => s.id === id) ? id : null; },
  cancelRecordShortcut: () => { recordingShortcut = null; },
  clearShortcut: id => {
    const own = { ...(S.settings.shortcuts || {}) };
    const freed = own[id];
    delete own[id];
    const def = SHORTCUTS.find(s => s.id === id)?.def;
    // Its default comes back, so whoever took that default over meanwhile loses it.
    for (const sc of SHORTCUTS) if (sc.id !== id && def && (own[sc.id] || '').toLowerCase() === def.toLowerCase()) own[sc.id] = '';
    if (freed) giveBack(own, freed, id);
    S.settings.shortcuts = own; shortcutMap = null; push();
  },
  resetShortcuts: () => { S.settings.shortcuts = {}; shortcutMap = null; push(); },
  pickWallpaper: async () => {
    const r = await dialog.showOpenDialog(win, { filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] }], properties: ['openFile'] });
    if (r.canceled) return;
    const ext = path.extname(r.filePaths[0]);
    const dest = path.join(USER_DATA, 'wallpaper' + ext);
    fs.copyFileSync(r.filePaths[0], dest);
    setSetting('wallpaper', { type: 'image', value: 'file:///' + dest.replace(/\\/g, '/') + '?v=' + Date.now() });
  },
  pickSyncFolder: async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], title: 'Choose a folder in OneDrive, Dropbox or iCloud Drive' });
    if (!r.canceled) setSetting('syncFolder', r.filePaths[0]);
  },
  pinExtension: id => {
    const pins = S.settings.pinnedExtensions || [];
    S.settings.pinnedExtensions = pins.includes(id) ? pins.filter(x => x !== id) : [...pins, id];
    invalidateExtCache();
    push();
  },
  toggleExtension: async id => {
    S.settings.disabledExtensions = S.settings.disabledExtensions || {};
    const loaded = browseSession.extensions.getExtension(id);
    if (loaded) {
      S.settings.disabledExtensions[id] = extensionMeta(loaded);
      try { browseSession.extensions.removeExtension(id); } catch {}
      toast(`${loaded.name} turned off`);
    } else {
      const saved = S.settings.disabledExtensions[id];
      if (!saved?.path || !fs.existsSync(saved.path)) {
        delete S.settings.disabledExtensions[id];
        toast('Extension files are no longer on disk');
      } else {
        try {
          await browseSession.extensions.loadExtension(saved.path, { allowFileAccess: true });
          delete S.settings.disabledExtensions[id];
          toast(`${saved.name} turned on`);
        } catch (e) { toast('Could not enable: ' + e.message); }
      }
    }
    invalidateExtCache();
    push();
  },
  openExtensionOptions: id => {
    const ext = allExtensionsList().find(x => x.id === id);
    if (ext?.enabled && ext.optionsPage) createTab({ url: `chrome-extension://${id}/${ext.optionsPage}` });
  },
  openExtensionStore: id => createTab({ url: `https://chromewebstore.google.com/detail/${id}` }),
  removeExtension: async id => {
    if (S.settings.disabledExtensions?.[id]) delete S.settings.disabledExtensions[id];
    S.settings.pinnedExtensions = (S.settings.pinnedExtensions || []).filter(x => x !== id);
    try { const { uninstallExtension } = require('electron-chrome-web-store'); await uninstallExtension(id, { session: browseSession }); }
    catch { try { browseSession.extensions.removeExtension(id); } catch {} }
    invalidateExtCache();
    push();
  },
  loadUnpacked: async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: 'Choose an unpacked extension folder' });
    if (r.canceled) return;
    try { await browseSession.extensions.loadExtension(r.filePaths[0], { allowFileAccess: true }); toast('Extension loaded for this session'); } catch (e) { toast('Could not load: ' + e.message); }
    push();
  },
  permissionReply: (id, allow, remember, dismissed = false) => {
    const p = pendingPerms.get(id);
    if (!p) return;
    pendingPerms.delete(id);
    S.permDismissed = S.permDismissed || {};
    if (dismissed) S.permDismissed[p.key] = (S.permDismissed[p.key] || 0) + 1;
    else delete S.permDismissed[p.key];
    if (remember) S.permissions[p.key] = allow;
    p.cbs.forEach(cb => cb(allow)); push();
  },
  toggleTabTree: id => { const t = T(id); if (!t) return; t.collapsed = !t.collapsed; push(); },
  sitePermissions: () => S.permissions,
  forgetPermission: key => { delete S.permissions[key]; push(); },
  adblockSite: () => toggleSiteAdblock(),
  devtools: () => rt.get(activeTabId())?.view?.webContents.toggleDevTools(),
  memory: () => {
    updateMemory();
    return Object.values(S.tabs).map(t => ({ id: t.id, title: t.title || t.url, favicon: t.favicon, mem: rt.get(t.id)?.mem || 0, sleeping: !rt.get(t.id)?.view })).sort((a, b) => b.mem - a.mem);
  },
  sleepAll: () => { const vis = new Set([activeTabId(), split?.a, split?.b]); for (const [id, r] of rt) if (!vis.has(id) && !T(id)?.keepAwake && !r.pip) sleepTab(id); browseSession?.clearCodeCaches({}).catch(() => {}); toast('Background tabs are asleep'); },
  restart: () => { store.flush(); app.relaunch(); app.exit(0); },
  siteMenu: rect => {
    const id = activeTabId(), t = T(id);
    if (!t?.url) return;
    let origin = '';
    try { origin = new URL(t.url).origin; } catch {}
    const host = hostOf(t.url), secure = t.url.startsWith('https:');
    const r = rt.get(id) || {};
    const sess = sessionFor(t);
    const NAMES = { media: 'Camera & microphone', geolocation: 'Location', notifications: 'Notifications', 'clipboard-read': 'Clipboard', 'display-capture': 'Screen sharing', midi: 'MIDI', hid: 'HID devices', serial: 'Serial ports', usb: 'USB devices', 'idle-detection': 'Idle detection' };
    const perms = Object.entries(S.permissions).filter(([k]) => k.startsWith(host + '|'));
    popup([
      { header: true, label: host.replace(/^www\./, '') },
      { icon: secure ? 'lock' : 'unlock', label: secure ? 'Connection is secure' : 'Connection is not secure', submenu: [
        { label: secure ? 'What you send here is encrypted in transit.' : 'What you send here could be read by others.', info: true },
        { label: secure ? 'Certificate verified by Windows.' : 'Don’t enter passwords or card details.', info: true },
      ] },
      { type: 'separator' },
      { icon: 'volume', label: 'Sound', sub: r.view ? (r.muted ? 'Muted on this tab' : 'Allowed (default)') : 'Tab is asleep', toggle: true, checked: !r.muted, enabled: !!r.view, click: () => commands.mute(id) },
      { icon: 'shield', label: 'Block ads and trackers', sub: S.settings.adblock ? `${r.blocked || 0} blocked on this page` : 'Off everywhere', toggle: true, checked: S.settings.adblock && !S.settings.adblockAllow.includes(host), enabled: S.settings.adblock, click: toggleSiteAdblock },
      { type: 'separator' },
      { icon: 'trash', label: 'Forget this site when I close it', sub: 'Deletes its cookies and data once no tab has it open', toggle: true, checked: S.settings.forgetSites.includes(host), click: () => commands.toggleForget(host) },
      { icon: 'zoom', label: 'Fingerprint protection', sub: S.settings.fingerprint ? 'Takes effect when you reload' : 'Off everywhere', toggle: true, checked: S.settings.fingerprint && !S.settings.fpAllow.includes(host), enabled: S.settings.fingerprint, click: () => { const l = S.settings.fpAllow; S.settings.fpAllow = l.includes(host) ? l.filter(h => h !== host) : [...l, host]; push(); } },
      { type: 'separator' },
      { icon: 'camera', label: 'Customise this site…', sub: 'Dark mode, fonts, hidden elements, your own CSS', click: () => ui('siteStyle', { host }) },
      { icon: 'cookie', label: 'Cookies and site data', submenu: [
        { label: `Stored by ${host}`, info: true },
        { label: 'Clear and reload', danger: true, click: async () => { await sess.clearStorageData({ origin }); toast('Site data cleared'); rt.get(id)?.view?.webContents.reload(); } },
      ] },
      { icon: 'gear', label: 'Site settings', submenu: [
        ...(perms.length ? perms.map(([k, v]) => ({ label: `${NAMES[k.split('|')[1]] || k.split('|')[1]}: ${v ? 'Allowed' : 'Blocked'}`, sub: undefined, submenu: [{ label: 'Reset (ask next time)', click: () => { delete S.permissions[k]; push(); toast('Permission reset'); } }] }))
          : [{ label: 'This site hasn’t asked for anything', info: true }]),
        { type: 'separator' },
        { label: `Zoom ${Math.round(Math.pow(1.2, S.zoom[host] || 0) * 100)}%`, enabled: !!S.zoom[host], submenu: [{ label: 'Reset to 100%', click: () => zoom(0) }] },
        { label: 'All site permissions…', click: () => ui('settings', { section: 'privacy' }) },
      ] },
    ], { rect, wide: true });
  },
  downloadsPopup: rect => downloadsPopup(rect),
  shieldMenu: rect => {
    const t = T(activeTabId());
    const host = hostOf(t?.url);
    const n = rt.get(t?.id)?.blocked || 0;
    popup([
      { label: `${n} ad${n === 1 ? '' : 's'}, trackers and pop-ups blocked here`, info: true },
      { label: `${blockedTotals.session} blocked since Aura started`, info: true },
      { type: 'separator' },
      { label: host ? `Block on ${host}` : 'Block on this site', type: 'checkbox', enabled: !!host && S.settings.adblock, checked: !S.settings.adblockAllow.includes(host), click: toggleSiteAdblock },
      { label: 'Block ads and trackers everywhere', type: 'checkbox', checked: S.settings.adblock, click: () => setSetting('adblock', !S.settings.adblock) },
      { label: 'Hide third-party cookies', type: 'checkbox', checked: S.settings.blockThirdPartyCookies, click: () => setSetting('blockThirdPartyCookies', !S.settings.blockThirdPartyCookies) },
      { type: 'separator' },
      { label: 'Privacy Settings…', click: () => ui('settings', { section: 'privacy' }) },
    ], { rect, align: 'right' });
  },
  spacesMenu: rect => {
    popup([
      ...S.spaces.map((s, i) => ({ label: s.name, type: 'radio', checked: s.id === S.activeSpaceId, accelerator: i < 9 ? `Ctrl+Shift+${i + 1}` : undefined, click: () => switchSpace(s.id) })),
      { type: 'separator' },
      { label: 'New Space…', click: () => ui('prompt', { kind: 'newSpace', title: 'New Space', placeholder: 'Name' }) },
      { label: 'Edit This Space', submenu: [
        { label: 'Rename…', click: () => ui('prompt', { kind: 'renameSpace', id: S.activeSpaceId, title: 'Rename Space', value: activeSpace().name }) },
        { label: 'Delete', danger: true, enabled: S.spaces.length > 1, click: () => commands.deleteSpace(S.activeSpaceId) },
      ] },
    ], { rect });
  },
  winMenu: rect => {
    popup([
      { label: H.resourceLine?.() || '', info: true },
      { type: 'separator' },
      { label: 'New Tab', accelerator: 'Ctrl+T', click: () => ui('palette', { mode: 'new' }) },
      { label: 'New Private Tab', accelerator: 'Ctrl+Shift+N', click: () => createTab({ priv: true }) },
      { label: 'Reopen Closed Tab', accelerator: 'Ctrl+Shift+T', enabled: closedStack.length > 0, click: reopenClosed },
      { type: 'separator' },
      { label: 'History', accelerator: 'Ctrl+H', click: () => ui('history') },
      { label: 'Downloads', accelerator: 'Ctrl+J', click: () => ui('downloads') },
      { label: 'Bookmarks', accelerator: 'Ctrl+Shift+O', click: () => ui('page', { kind: 'bookmarks' }) },
      { label: 'Reading List', click: () => ui('page', { kind: 'reading' }) },
      { label: 'Extensions', submenu: [
        { label: 'Manage Extensions', click: () => ui('settings', { section: 'extensions' }) },
        { label: 'Get Extensions…', click: () => createTab({ url: 'https://chromewebstore.google.com/' }) },
      ] },
      { type: 'separator' },
      { label: 'Find on Page', accelerator: 'Ctrl+F', click: () => ui('find') },
      { label: 'Page Tools', submenu: [
        { label: 'Split View', accelerator: 'Ctrl+Shift+D', click: () => toggleSplit() },
        { label: 'Reader', accelerator: 'Ctrl+Shift+R', click: () => ui('reader') },
        { label: 'Capture Page', click: capturePage },
        { label: 'Translate Page', click: translatePage },
        { label: 'Float Video', accelerator: 'Ctrl+Shift+P', click: () => commands.floatVideo() },
        { label: 'Hide Element on Page…', click: () => commands.pickElement() },
        { type: 'separator' },
        { label: 'Add to Reading List', accelerator: 'Ctrl+Shift+L', click: () => commands.readingAdd() },
        { label: 'Add Site as Sidebar Panel', click: () => commands.addPanel() },
      ] },
      { label: 'View & Zoom', submenu: [
        { label: 'Zoom In', accelerator: 'Ctrl+=', click: () => zoom(0.5) },
        { label: 'Zoom Out', accelerator: 'Ctrl+-', click: () => zoom(-0.5) },
        { label: 'Actual Size', accelerator: 'Ctrl+0', click: () => zoom(0) },
        { type: 'separator' },
        { label: 'Search Tabs', accelerator: 'Ctrl+Shift+A', click: () => ui('palette', { mode: 'tabs' }) },
        { label: 'Bookmarks Bar', type: 'checkbox', checked: S.settings.bookmarksBar, accelerator: 'Ctrl+Shift+B', click: () => setSetting('bookmarksBar', !S.settings.bookmarksBar) },
        { label: 'Tabs on Top', type: 'checkbox', checked: S.settings.tabLayout === 'top', accelerator: 'Ctrl+Shift+S', click: () => setSetting('tabLayout', S.settings.tabLayout === 'side' ? 'top' : 'side') },
        { type: 'separator' },
        { label: 'Web Inspector', accelerator: 'F12', click: () => commands.devtools() },
      ] },
      { type: 'separator' },
      { label: 'Settings', accelerator: 'Ctrl+,', click: () => ui('settings') },
    ], { rect, align: 'right' });
  },
};

{
  const F = require('./features')({
    S, T, rt, ui, toast, push, popup, createTab, activeTabId, hostOf, siteOf, uid, USER_DATA, readerArticle, tabOfWc, setPriority, sweep, layout,
    win: () => win, browseSession: () => browseSession, blocker: () => blocker, scrollbarCss: () => SCROLLBAR_CSS,
    sessions: () => [browseSession, privateSession, ...spaceSessions.values()].filter(Boolean),
  });
  for (const [k, fn] of Object.entries(F.commands)) if (!commands[k]) commands[k] = fn;
  H = F.hooks;
  const TL = require('./tools')({
    S, T, rt, ui, toast, push, hostOf, activeTabId, closeTab, moveTab, activeSpace, space, win: () => win, tr: () => tr,
    addFolder: (name, opts) => commands.addFolder(name, opts), tabOfWc,
    blankTab: tid => { const t = T(tid); if (!t) return; t.url = ''; t.title = ''; t.favicon = ''; sleepTab(tid); layout(); push(); },
  });
  for (const [k, fn] of Object.entries(TL.commands)) if (!commands[k]) commands[k] = fn;
  Object.assign(H, TL.hooks);
}
ipcMain.handle('cmd', async (e, name, args) => {
  if (!shellView || e.sender !== shellView.webContents) return null;
  const fn = commands[name];
  if (!fn) return null;
  return fn(...(args || []));
});
ipcMain.on('aura:gesture', e => { const top = e.sender; if (top) gestures.set(top.id, Date.now()); });
ipcMain.on('aura:link', (e, kind, url) => {
  const id = tabOfWc(e.sender);
  if (!id || !/^https?:/.test(url)) return;
  if (kind === 'peek') openPeek(url, id);
});

// ───────────────────────── window ─────────────────────────
// The saved position may belong to a monitor that's gone or moved. Keep the window's
// title bar on a screen that exists, and never larger than that screen.
function onScreen(saved) {
  const b = { ...saved };
  const work = screen.getAllDisplays().map(d => d.workArea);
  const primary = screen.getPrimaryDisplay().workArea;
  const area = b.x != null && b.y != null
    ? work.find(a => b.x + b.width - 120 > a.x && b.x + 120 < a.x + a.width && b.y >= a.y - 8 && b.y + 40 < a.y + a.height)
    : null;
  const a = area || primary;
  b.width = Math.min(b.width || 1360, a.width); b.height = Math.min(b.height || 860, a.height);
  if (!area) { b.x = Math.round(a.x + (a.width - b.width) / 2); b.y = Math.round(a.y + (a.height - b.height) / 2); }
  return b;
}

function createWindow() {
  const wb = onScreen(S.window);
  win = new BaseWindow({
    width: wb.width, height: wb.height, x: wb.x, y: wb.y, minWidth: 640, minHeight: 420,
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: nativeTheme.shouldUseDarkColors ? '#f5f5f7' : '#1d1d1f', height: 46 },
    backgroundColor: '#00000000', backgroundMaterial: S.settings.glass ? 'mica' : 'none', show: false, title: 'Aura',
    icon: path.join(__dirname, 'ui', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
  });
  if (wb.maximized) win.maximize();
  shellView = new WebContentsView({
    webPreferences: { preload: path.join(__dirname, 'preload-shell.js'), sandbox: false, contextIsolation: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false },
  });
  shellView.setBackgroundColor('#00000000');
  win.contentView.addChildView(shellView);
  shellView.webContents.loadFile(path.join(__dirname, 'ui', 'index.html'));
  shellView.webContents.on('before-input-event', (e, input) => onInput(e, input));
  // Text fields in Aura's own UI (address bar, find, rename boxes) get the usual edit menu.
  shellView.webContents.on('context-menu', (e, p) => {
    if (!p.isEditable) return;
    const f = p.editFlags || {};
    popup([
      { role: 'undo', enabled: f.canUndo }, { role: 'redo', enabled: f.canRedo }, { type: 'separator' },
      { role: 'cut', enabled: f.canCut }, { role: 'copy', enabled: f.canCopy }, { role: 'paste', enabled: f.canPaste },
      { type: 'separator' }, { role: 'selectAll', enabled: f.canSelectAll },
    ], { target: shellView.webContents });
  });
  if (process.env.AURA_DEBUG) {
    shellView.webContents.on('console-message', e => console.log('[shell]', e.message));
    shellView.webContents.on('preload-error', (e, p, err) => console.log('[preload-error]', p, err));
  }
  shellView.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  shellView.webContents.on('will-navigate', e => e.preventDefault());
  // State sent before the interface has loaded is lost, so every (re)load starts from a full copy.
  shellView.webContents.on('did-finish-load', () => { lastSent = ''; clearTimeout(pushTimer); pushTimer = null; push(0); });
  shellView.webContents.once('did-finish-load', () => { win.show(); });

  const saveBounds = () => { if (!win.isMaximized() && !win.isFullScreen()) Object.assign(S.window, win.getBounds()); S.window.maximized = win.isMaximized(); store.save(); };
  win.on('resize', () => { hideMenu(); layout(); saveBounds(); });
  win.on('blur', hideMenu);
  win.on('move', saveBounds);
  win.on('maximize', () => { ui('winMode'); layout(); push(); });
  win.on('unmaximize', () => { ui('winMode'); layout(); push(); });
  win.on('enter-full-screen', () => { ui('winMode'); layout(); push(); });
  win.on('leave-full-screen', () => { ui('winMode'); layout(); push(); });
  win.on('app-command', (e, cmd) => {
    const wc = rt.get(activeTabId())?.view?.webContents;
    if (cmd === 'browser-backward') wc?.navigationHistory.goBack();
    if (cmd === 'browser-forward') wc?.navigationHistory.goForward();
  });
  win.on('blur', () => {
    H.onBlur?.(); ui('active', { on: false });
    if (!S.settings.gameMode) return;
    clearTimeout(blurTimer);
    blurTimer = setTimeout(() => {
      const hasPip = [...rt.values()].some(r => r.pip);
      if (!hasPip) setPriority(true);
      sweep({ aggressive: true });
    }, 15000);
  });
  win.on('minimize', () => H.onMinimize?.());
  win.on('restore', () => H.onRestore?.());
  win.on('focus', () => { clearTimeout(blurTimer); setPriority(false, true); H.onFocus?.(); ui('active', { on: true }); ambientSoon(); });
  win.on('restore', () => { clearTimeout(blurTimer); setPriority(false, true); H.onFocus?.(); });
  win.on('show', () => { clearTimeout(blurTimer); setPriority(false, true); });
  win.on('closed', () => { store.flush(); historyStore.flush(); app.quit(); });
}

function dropInternalTabs() {
  for (const t of Object.values(S.tabs)) if (/^aura:/.test(t.url || '')) {
    for (const sp of S.spaces) { sp.pinned = sp.pinned.filter(x => x !== t.id); sp.tabs = sp.tabs.filter(x => x !== t.id); (sp.folders || []).forEach(f => f.tabs = f.tabs.filter(x => x !== t.id)); if (sp.activeTabId === t.id) sp.activeTabId = sp.tabs[0] || null; }
    delete S.tabs[t.id];
  }
}
function restoreActive() {
  if (bootRestored) return;
  bootRestored = true;
  dropInternalTabs();
  // Only the visible tab loads at start; everything else wakes when you visit it.
  const sp = activeSpace();
  const targets = H.argTargets?.(process.argv) || [];
  if (S.settings.startup === 'new' && !H.crashed?.() && !targets.length) { createTab({ url: '' }); return; }
  if (sp.activeTabId && S.tabs[sp.activeTabId]) activateTab(sp.activeTabId);
  else { layout(); push(); }
  const url = process.argv.slice(1).find(a => /^https?:\/\//.test(a));
  if (url) createTab({ url });
}

// ───────────────────────── boot ─────────────────────────
app.whenReady().then(async () => {
  applyLang();
  // Native message boxes speak the interface language too.
  const showBox = dialog.showMessageBox.bind(dialog);
  dialog.showMessageBox = (a, b) => {
    const o = b || a;
    if (o && typeof o === 'object') { o.message = tr(o.message); o.detail = tr(o.detail); if (o.buttons) o.buttons = o.buttons.map(tr); }
    return b ? showBox(a, b) : showBox(a);
  };
  readSync();
  // Sanity: drop dangling ids.
  for (const sp of S.spaces) {
    sp.tabs = sp.tabs.filter(id => S.tabs[id]); sp.pinned = sp.pinned.filter(id => S.tabs[id]);
    sp.folders.forEach(f => { f.tabs = (f.tabs || []).filter(id => S.tabs[id]); });
  }
  for (const id of Object.keys(S.tabs)) {
    if (S.tabs[id].private) { delete S.tabs[id]; continue; }
    if (isExtensionLoopUrl(S.tabs[id].url) || (S.tabs[id].url && S.tabs[id].url.length > MAX_URL_LEN)) {
      S.tabs[id].url = ''; S.tabs[id].title = '';
    }
    rt.set(id, {});
  }
  if ((S.settings.look || 1) < 2) {
    S.spaces.forEach(sp => { if (sp.color === '#0a84ff') sp.color = '#8e8e93'; });
    if (S.settings.wallpaper?.value === 'dawn') S.settings.wallpaper = { type: 'gradient', value: 'graphite' };
    S.settings.look = 2;
  }
  nativeTheme.themeSource = S.settings.theme;
  Menu.setApplicationMenu(null);

  browseSession = session.fromPartition('persist:aura');
  privateSession = session.fromPartition('aura-private');
  hardenSession(browseSession);
  hardenSession(privateSession);
  browseSession.registerPreloadScript({ type: 'frame', id: 'aura-tab', filePath: path.join(__dirname, 'preload-tab.js') });
  privateSession.registerPreloadScript({ type: 'frame', id: 'aura-tab', filePath: path.join(__dirname, 'preload-tab.js') });

  // Configure DNS before any network request or tab navigation starts.
  H.applyDns?.();

  createWindow();
  nativeTheme.on('updated', () => { applyTitleBar(); push(); });

  const shellReady = new Promise(resolve => {
    if (!shellView || !shellView.webContents.isLoading()) return resolve();
    shellView.webContents.once('did-finish-load', resolve);
    setTimeout(resolve, 2500);
  });
  await Promise.all([shellReady, setupExtensions()]);
  await Promise.race([setupAdblock(), new Promise(r => setTimeout(r, 2000))]);
  H.onReady?.();
  restoreActive();

  setInterval(() => { sweep(); }, 30000);
  setInterval(() => { updateMemory(); push(); }, 10000);
  setInterval(() => { for (const sp of S.spaces) for (const f of sp.folders) if (f.feed) refreshFeed(f); }, 30 * 60000);
  for (const sp of S.spaces) for (const f of sp.folders) if (f.feed) refreshFeed(f);
});

app.on('second-instance', (e, argv) => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
  (H.argTargets?.(argv) || []).forEach(url => createTab({ url }));
});
app.on('will-quit', () => H.onCleanQuit?.());
app.on('web-contents-created', (e, wc) => {
  // Popup windows (sign-in flows) get the same shortcuts and no menu.
  wc.on('will-attach-webview', ev => ev.preventDefault());
});
let exitCleaned = false;
app.on('before-quit', e => {
  const s = S.settings;
  if (!exitCleaned && (s.clearHistoryOnExit || s.clearCookiesOnExit)) {
    e.preventDefault(); exitCleaned = true;
    if (s.clearHistoryOnExit) historyStore.data.items = [];
    const jobs = s.clearCookiesOnExit ? [browseSession.clearStorageData(), browseSession.clearCache()] : [];
    Promise.allSettled(jobs).then(() => { store.flush(); historyStore.flush(); app.quit(); });
    setTimeout(() => app.exit(0), 4000);
    return;
  }
  store.flush(); historyStore.flush();
});
app.on('window-all-closed', () => app.quit());
