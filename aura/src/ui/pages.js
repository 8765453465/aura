// Aura's own pages (Settings, History). They open as tabs, drawn by the interface.
'use strict';
const SPACE_SWATCHES = [['#9cc9f5', 'Baby Blue'], ['#c3b4f2', 'Lavender'], ['#9ad9bd', 'Mint'], ['#f7bfa0', 'Peach'], ['#f3adc3', 'Blush'], ['#f0d68a', 'Butter'], ['#d9b2ea', 'Lilac'], ['#a8dfe6', 'Aqua'], ['#8e8e93', 'Graphite']];
const PAGE_ICON = { settings: 'sliders', history: 'clock', bookmarks: 'star', reading: 'reader' };
const PAGE_TITLE = { settings: 'Settings', history: 'History' };
let pageKey = '', pageSection = 'general', pageHistoryQuery = '', pageKind = null;
let pageRecording = null, pageRecordNote = '';

// Settings and History open as a full page over the content area, never as tabs.
function openPage(kind, section) {
  if (section) pageSection = section;
  if (overlay) closeOverlay();
  const was = pageKind;
  pageKind = kind; pageKey = '';
  $('#page').classList.remove('closing');
  if (!was) cmd('modal', true);
  renderPage();
}
function closePage() {
  if (!pageKind) return;
  stopRecording();
  pageKind = null;
  const el = $('#page');
  el.classList.add('closing');
  cmd('modal', false);
  setTimeout(() => { if (!pageKind) { el.hidden = true; el.classList.remove('closing'); el.dataset.kind = ''; } }, 160);
}
function openSettings(section) { openPage('settings', section); }
function openHistory() { openPage('history'); }

// ───────────────────────── shared bits ─────────────────────────
const SECTIONS = [
  ['general', 'General', 'sliders'],
  ['privacy', 'Privacy & Security', 'shield'],
  ['passwords', 'Passwords', 'key'],
  ['permissions', 'Site Permissions', 'hand'],
  ['performance', 'Performance', 'zap'],
  ['appearance', 'Appearance', 'palette'],
  ['shortcuts', 'Keyboard Shortcuts', 'command'],
  ['extensions', 'Extensions', 'puzzle'],
  ['sync', 'Import & Sync', 'cloud'],
  ['about', 'About Aura', 'info'],
];
const sw = (key, on) => `<button class="switch ${on ? 'on' : ''}" data-toggle="${key}" role="switch" aria-checked="${!!on}"></button>`;
const selectOpts = {};
const select = (key, value, opts) => {
  selectOpts[key] = opts;
  const cur = opts.find(([v]) => String(v) === String(value)) || opts[0];
  return `<button class="select" data-choose="${key}"><span>${esc(cur[1])}</span>${icon('down')}</button>`;
};
const btn = (label, a, arg = '', cls = '') => `<button class="btn ${cls}" data-sa="${a}" data-arg="${esc(arg)}">${esc(label)}</button>`;
const row = (title, control = '', sub = '', lead = '') => `<div class="row">${lead}<div class="rt"><div>${esc(title)}</div>${sub ? `<small>${esc(sub)}</small>` : ''}</div>${control}</div>`;
const group = (rows, title = '', note = '') => `${title ? `<div class="group-title">${esc(title)}</div>` : ''}<div class="group">${rows}</div>${note ? `<div class="note">${esc(note)}</div>` : ''}`;

// ───────────────────────── rendering ─────────────────────────
async function renderPage() {
  const el = $('#page');
  const kind = pageKind;
  if (!kind || !st) { pageKey = ''; return; }
  el.hidden = false;
  const key = JSON.stringify([kind, pageSection, st.settings, st.extensions, sp().color, sp().name, st.spaces.length, pageSection === 'privacy' ? st.stats : 0,
    kind === 'bookmarks' ? [st.bookmarks, pageBmQuery] : 0, kind === 'reading' ? st.readingList : 0, pageSection === 'about' ? st.update : 0, pwKey]);
  if (key === pageKey) return;
  if (document.activeElement?.closest?.('#page') && document.activeElement.tagName === 'INPUT' && el.dataset.kind === kind) return;
  const fresh = el.dataset.kind !== kind || el.dataset.section !== pageSection;
  pageKey = key;
  el.dataset.kind = kind; el.dataset.section = pageSection;
  if (kind === 'settings') await drawSettingsPage(el, fresh);
  else if (kind === 'history') await drawHistoryPage(el, fresh);
  else if (kind === 'bookmarks') drawBookmarksPage(el, fresh);
  else if (kind === 'reading') drawReadingPage(el, fresh);
}

async function drawSettingsPage(el, fresh) {
  const scroll = el.querySelector('.page-main')?.scrollTop || 0;
  const body = await settingsBody(pageSection);
  el.innerHTML = `<nav class="page-nav">
      <div class="page-nav-title">Settings</div>
      ${SECTIONS.map(([k, label, ic]) => `<button class="nav-item ${k === pageSection ? 'on' : ''}" data-section="${k}"><span class="nav-ic">${icon(ic)}</span>${esc(label)}</button>`).join('')}
    </nav>
    <button class="page-close" data-pclose title="Close (Esc)">${icon('x')}</button>
    <div class="page-main"><div class="page-inner ${fresh ? 'fade' : ''}"><h1>${esc(SECTIONS.find(s => s[0] === pageSection)?.[1] || '')}</h1>${body}</div></div>`;
  if (!fresh) el.querySelector('.page-main').scrollTop = scroll;
  const ds = el.querySelector('#defState');
  if (ds) cmd('isDefaultBrowser').then(d => { ds.textContent = d ? 'Aura is your default' : ''; });
}

async function settingsBody(section) {
  const s = st.settings;
  const sub = (t) => `<small>${esc(t)}</small>`;
  switch (section) {
    case 'general': {
      const engines = [...Object.entries(st.engines), ['custom', 'Custom…']];
      return group(
        row('Language', select('language', s.language || 'auto', [['auto', 'Match Windows'], ...AuraI18n.LANGS.map(([code, name]) => [code, name])]), 'Menus, settings and messages')
        + row('When Aura opens', select('startup', s.startup, [['restore', 'Restore last session'], ['new', 'Open a new tab']]))
        + row('Tab position', select('tabLayout', s.tabLayout, [['side', 'Sidebar'], ['top', 'Top']]), 'Ctrl+Shift+S switches')
        + row('Show bookmarks bar', sw('bookmarksBar', s.bookmarksBar))
        + row('Show full website address', sw('fullUrl', s.fullUrl), 'Instead of just the site name')
        + row('Default browser', `<span class="muted" id="defState"></span>${btn('Make Default…', 'makeDefault')}`, 'Open links from other apps in Aura'), 'Browsing')
        + group(
        row('Tab tree', sw('tabTree', s.tabTree !== false), 'Tabs you open from a page sit under it. Click the arrow to fold them away.')
        + row('Tab previews', sw('tabPreviews', s.tabPreviews), 'Hover a tab in the sidebar to see it')
        + (st.panels.length ? st.panels.map(p => row(p.title || hostOf(p.url), `<button class="ib xs" data-sa="delPanel" data-arg="${p.id}" title="Remove">${icon('x')}</button>`, hostOf(p.url), `<span class="lead">${fav(p.fav)}</span>`)).join('') : '')
        + `<div class="row"><button class="link" data-sa="addPanel">${icon('plus')} Add current site as a panel</button></div>`, 'Sidebar', 'Panels keep a site, like a chat or music player, open beside whatever you’re browsing.')
        + group(
        row('Search engine', select('searchEngine', s.searchEngine, engines))
        + (s.searchEngine === 'custom' ? row('Custom address', `<input class="text" data-set="customSearch" value="${esc(s.customSearch)}" placeholder="https://…?q=%s">`, 'Use %s for the search terms') : '')
        + row('Search suggestions', sw('suggestions', s.suggestions), 'Off means nothing is sent while you type')
        + row('Translate pages into', select('translateTo', s.translateTo, [['', 'System language'], ['en', 'English'], ['pt', 'Portuguese'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['it', 'Italian'], ['nl', 'Dutch'], ['pl', 'Polish'], ['ja', 'Japanese'], ['ko', 'Korean'], ['zh-CN', 'Chinese']])), 'Search')
        + group(
        row('Clock', sw('startClock', s.startClock))
        + row('Favourites', sw('startFavourites', s.startFavourites))
        + row('Frequently visited', sw('startFrequent', s.startFrequent))
        + row('Recently visited', sw('startRecent', s.startRecent))
        + row('Privacy report', sw('startReport', s.startReport)), 'New tab page')
        + group(
        row('Save files to', btn('Change…', 'pickDownloadDir'), s.downloadDir || 'Downloads folder')
        + row('Ask where to save each file', sw('askDownload', s.askDownload)), 'Downloads')
        + group(
          Object.entries(s.siteShortcuts).map(([k, v]) => `<div class="row"><span class="kw">${esc(k)}</span><div class="rt"><small class="mono">${esc(v.replace(/^https?:\/\/(www\.)?/, ''))}</small></div><button class="ib xs hover-only" data-sa="delShortcut" data-arg="${esc(k)}" title="Remove">${icon('x')}</button></div>`).join('')
          + `<div class="row"><button class="link" data-sa="addShortcut">${icon('plus')} Add shortcut</button></div>`,
          'Site shortcuts', 'Type a keyword and a space in the address bar, e.g. “yt cats”.');
    }
    case 'privacy': {
      const since = new Date(st.stats?.since || Date.now()).toLocaleDateString(window.tr?.html, { day: 'numeric', month: 'long', year: 'numeric' });
      const on = [s.adblock, s.blockThirdPartyCookies, s.gpc, s.httpsFirst, s.stripTracking, s.trimReferrer, s.blockPopups].filter(Boolean).length;
      const always = [['No telemetry, crash reports or usage data'], ['Your real IP is hidden from WebRTC'], ['Link-tracking pings are blocked'], ['No background calls to Google services'], ['Private tabs leave nothing behind']];
      return `<div class="hero">${icon('shield')}<div><b>${(st.stats?.blocked || 0).toLocaleString()}</b> trackers and ads blocked<small>Since ${esc(since)} · ${on} of 7 protections on</small></div>${btn('Reset', 'resetStats')}</div>`
        + group(
        row('Block ads and trackers', sw('adblock', s.adblock), 'Also cookie banners and malware domains')
        + row('Prevent cross-site tracking', sw('blockThirdPartyCookies', s.blockThirdPartyCookies), 'Sites can’t follow you with third-party cookies')
        + row('Remove tracking from links', sw('stripTracking', s.stripTracking), 'Strips utm_, fbclid, gclid and similar from addresses')
        + row('Hide where you came from', sw('trimReferrer', s.trimReferrer), 'Other sites only see the domain, never the full page')
        + row('Block pop-ups', sw('blockPopups', s.blockPopups), 'Windows that open without a click')
        + row('Global Privacy Control', sw('gpc', s.gpc), 'Tells sites not to sell or share your data')
        + row('Send “Do Not Track”', sw('dnt', s.dnt), 'Older signal; most sites ignore it')
        + row('Fingerprinting protection', sw('fingerprint', s.fingerprint), 'Stops sites recognising your PC from its graphics, audio and hardware'), 'Tracking')
        + group(
        row('Encrypted DNS', select('dns', s.dns, [['quad9', 'Quad9 (Switzerland)'], ['cloudflare', 'Cloudflare'], ['mullvad', 'Mullvad'], ['mullvad-adblock', 'Mullvad, with ad blocking'], ['nextdns', 'NextDNS'], ['custom', 'Custom…'], ['off', 'Off (use Windows DNS)']]), 'Hides the sites you visit from your network and internet provider')
        + (s.dns === 'custom' ? row('DoH address', `<input class="text" data-set="dnsCustom" value="${esc(s.dnsCustom)}" placeholder="https://dns.example/dns-query">`) : '')
        + (s.dns !== 'off' ? row('Never fall back to unencrypted DNS', sw('dnsStrict', s.dnsStrict), 'Pages fail to load rather than leak. May break some work or school networks') : ''), 'Network')
        + group(
        (s.forgetSites.length ? s.forgetSites.map(h => row(h, `<button class="ib xs" data-sa="unforget" data-arg="${esc(h)}" title="Stop forgetting">${icon('x')}</button>`)).join('') : row('No sites yet', '', 'Click the lock in the address bar on a site and turn on “Forget this site when I close it”')), 'Forget when closed', 'Aura deletes these sites’ cookies and data a moment after their last tab closes.')
        + group(
        row('Hide an element on this page', btn('Pick…', 'pickEl'), 'Click banners, pop-overs or sidebars to remove them for good. Also in the right-click menu')
        + `<div class="row col"><div class="rt"><div>My filters</div><small>One rule per line, in Adblock Plus / uBlock format, e.g. ||example.com^ or example.com##.banner</small></div><textarea class="text area" data-set="customFilters" spellcheck="false" placeholder="||tracker.example^&#10;news.example##.newsletter-popup">${esc(s.customFilters)}</textarea></div>`
        + s.filterLists.map(u => row(hostOf(u), `<button class="ib xs" data-sa="delList" data-arg="${esc(u)}" title="Remove">${icon('x')}</button>`, u)).join('')
        + `<div class="row"><button class="link" data-sa="addList">${icon('plus')} Subscribe to a filter list…</button></div>`, 'Content blocking')
        + group(
        row('Try HTTPS first', sw('httpsFirst', s.httpsFirst), 'Uses a secure connection when a site offers one')
        + row('HTTPS-only mode', sw('httpsOnly', !!s.httpsOnly), 'Opens every site securely and warns before one that can’t. Sites on your own network are left alone')
        + row('Autoplay', select('autoplay', s.autoplay, [['allow', 'Allow'], ['block', 'Wait until I interact']])), 'Security')
        + group(
        row('Clear history when Aura closes', sw('clearHistoryOnExit', s.clearHistoryOnExit))
        + row('Clear cookies and site data when Aura closes', sw('clearCookiesOnExit', s.clearCookiesOnExit), 'You’ll be signed out of sites each time')
        + row('Cookies', btn('Clear', 'clearPart', 'cookies'), 'Signs you out of sites')
        + row('Site storage', btn('Clear', 'clearPart', 'storage'), 'Saved offline data and service workers')
        + row('Cache', btn('Clear', 'clearPart', 'cache'), 'Images and files kept to load pages faster')
        + row('Everything', btn('Clear All…', 'clearData'), 'Cookies, site data, cache and history'), 'Your data')
        + group(always.map(([t]) => `<div class="row"><span class="lead">${icon('check')}</span><div class="rt"><div>${esc(t)}</div></div></div>`).join(''), 'Always on', 'These can’t be turned off.')
        + group(row('Passwords', btn('Open', 'goSection', 'passwords'), 'Saved on this PC, encrypted by Windows, unlocked with Windows Hello'), 'Passwords');
    }
    case 'passwords': {
      const list = await cmd('passwords', pwKey === 'reveal') || [];
      const hello = await cmd('helloStatus');
      const helloText = hello === 'Available' ? 'Windows Hello is ready on this PC' : 'Windows Hello isn’t set up, so Aura asks you to confirm instead';
      return group(
        row('Offer to save passwords', sw('passwords', s.passwords), 'Aura asks after you sign in. Never in private tabs')
        + row('Ask for Windows Hello before filling', sw('pwRequireHello', s.pwRequireHello), helloText), 'Passwords', 'Passwords are encrypted with your Windows account and never leave this PC or get synced.')
        + group(list.length ? list.map(l => `<div class="row pw">${'<span class="lead">' + fav('https://' + l.host + '/favicon.ico') + '</span>'}<div class="rt"><div>${esc(l.host.replace(/^www\./, ''))}</div><small>${esc(l.username || '(no username)')}</small></div>
            <span class="mono pwv">${l.password != null ? esc(l.password) : '••••••••'}</span>
            <button class="ib xs" data-sa="pwCopy" data-arg="${l.id}" title="Copy password">${icon('copy')}</button>
            <button class="ib xs hover-only" data-sa="pwDel" data-arg="${l.id}" title="Delete">${icon('trash')}</button></div>`).join('')
          : row('No saved passwords', '', 'Sign in to a site and Aura will offer to save it'),
          `Saved · ${list.length}`)
        + `<div class="page-actions">${list.length ? btn(pwKey === 'reveal' ? 'Hide Passwords' : 'Show Passwords…', 'pwReveal') : ''}${btn('Import from CSV…', 'pwImport')}</div>`
        + (list.length ? group(row('Check for leaked passwords', btn(leakBusy ? 'Checking…' : 'Check Now', 'pwLeak'), 'Only the first 5 characters of a scrambled copy of each password go to Have I Been Pwned. Your passwords never leave this PC.')
          + (leakResult?.error ? row('Couldn’t reach the leak check service', '', 'Check your connection and try again')
            : leakResult ? (leakResult.leaked.length
              ? leakResult.leaked.map(l => row(esc(l.host.replace(/^www\./, '')), `<button class="btn sm" data-sa="openUrl" data-arg="${esc(l.origin)}">${'Change'}</button>`, `${esc(l.username || '(no username)')} · ${'Found in data leaks'} (${Number(l.count).toLocaleString(window.tr?.html)}×)`, `<span class="lead leak">${icon('warn')}</span>`)).join('')
              : row('No leaked passwords found', '', `${'Checked'} ${leakResult.checked}`, `<span class="lead ok">${icon('check')}</span>`))
              + (leakResult.reused.length ? row('Reused passwords', '', leakResult.reused.map(l => esc(l.host.replace(/^www\./, ''))).join(', ') + ' · ' + 'Use a different password on each site') : '')
            : ''), 'Password check') : '')
        + group(s.pwNever.length ? s.pwNever.map(h => row(h, `<button class="ib xs" data-sa="unnever" data-arg="${esc(h)}" title="Remove">${icon('x')}</button>`)).join('') : row('None', '', 'Sites where you chose “Never” show up here'), 'Never saved for');
    }
    case 'permissions': {
      const perms = await cmd('sitePermissions') || {};
      const names = { media: 'Camera & microphone', geolocation: 'Location', notifications: 'Notifications', 'clipboard-read': 'Clipboard', 'display-capture': 'Screen sharing', midi: 'MIDI devices', hid: 'HID devices', serial: 'Serial ports', usb: 'USB devices', 'idle-detection': 'Idle detection' };
      const pd = s.permDefault || {};
      const opt = [['ask', 'Ask'], ['block', 'Block']];
      const icons = { notifications: 'info', geolocation: 'globe', media: 'camera', 'clipboard-read': 'layers', 'display-capture': 'monitor' };
      const byHost = {};
      for (const [k, v] of Object.entries(perms)) { const [h, p] = k.split('|'); (byHost[h] ||= []).push([k, p, v]); }
      return group(Object.keys(icons).map(p => row(names[p], select('perm:' + p, pd[p] || 'ask', opt), '', `<span class="lead">${icon(icons[p])}</span>`)).join(''), 'By default', 'Nothing is allowed without asking you first. Fullscreen and pointer lock (for games) are always allowed.')
        + (Object.keys(byHost).length
          ? Object.entries(byHost).map(([h, list]) => group(list.map(([k, p, v]) => row(names[p] || p, `<span class="muted">${v ? 'Allowed' : 'Blocked'}</span><button class="ib xs" data-sa="forgetPerm" data-arg="${esc(k)}" title="Reset">${icon('x')}</button>`)).join(''), h)).join('')
          : group(row('No site has asked yet', '', 'Sites you allow or block show up here'), 'Sites'))
        + (s.adblockAllow.length ? group(s.adblockAllow.map(h => row(h, `<button class="ib xs" data-sa="unallow" data-arg="${esc(h)}" title="Block again">${icon('x')}</button>`)).join(''), 'Ads allowed on') : '');
    }
    case 'performance': {
      const mem = await cmd('memory') || [];
      const awake = mem.filter(m => !m.sleeping);
      const total = awake.reduce((a, m) => a + m.mem, 0);
      const res = await cmd('resources') || {};
      clearInterval(window.__auraPerfTimer);
      window.__auraPerfTimer = setInterval(async () => {
        const memEl = $('#perfMem'), subEl = $('#perfSub');
        if (!memEl || !subEl) { clearInterval(window.__auraPerfTimer); return; }
        const r = await cmd('resources') || {};
        memEl.textContent = `${(r.mem || 0).toLocaleString()} MB`;
        subEl.textContent = `${r.cpu ?? 0}% CPU · ${r.processes || 0} processes${r.gaming ? ' · Game mode on' : ''}`;
      }, 2000);
      return `<div class="hero">${icon('zap')}<div><b id="perfMem">${(res.mem || 0).toLocaleString()} MB</b> used by Aura<small id="perfSub">${res.cpu ?? 0}% CPU · ${res.processes || 0} processes${res.gaming ? ' · Game mode on' : ''}</small></div></div>` + group(
        row('Put inactive tabs to sleep', select('sleepAfterMin', s.sleepAfterMin, [[5, 'After 5 minutes'], [10, 'After 10 minutes'], [20, 'After 20 minutes'], [60, 'After 1 hour'], [240, 'After 4 hours'], [0, 'Never']]), 'Sleeping tabs use no memory')
        + row('Close tabs left alone', select('archiveAfterHours', s.archiveAfterHours, [[0, 'Never'], [12, 'After 12 hours'], [24, 'After a day'], [168, 'After a week']]), 'Pinned tabs and folders are kept')
        + row('Slow down background tabs', sw('throttleBackground', s.throttleBackground), 'Hidden tabs run timers less often to save CPU. Tabs you can’t see draw no frames at all')
        + row('Mini player', sw('autoPip', s.autoPip), 'A playing video floats in a small window when you switch tabs or minimise Aura')
        + row('Pop-out button on videos', sw('pipButton', s.pipButton !== false), 'Point at a video to get a Pop out button, like in Edge'), 'Tabs', 'Right-click a tab and choose Keep Awake to exclude it.')
        + group(
          row('Game mode', sw('gameMode', s.gameMode), 'When you switch to a game, Aura lowers its priority and sleeps tabs')
          + (s.gameMode ? row('Detect fullscreen games', sw('gameDetect', s.gameDetect), 'Turns game mode on even while Aura stays open on another screen') : '')
          + (s.gameMode ? row('Pause videos and music when a game starts', sw('gamePauseMedia', s.gamePauseMedia)) : '')
          + row('Hardware acceleration', sw('hardwareAcceleration', s.hardwareAcceleration), 'Turn off to leave the GPU to games. Needs a restart')
          + row('Smooth scrolling', sw('smoothScrolling', s.smoothScrolling), 'Needs a restart'), 'Gaming')
        + group(
          (awake.length ? awake.map(m => row(m.title || 'New Tab', `<span class="muted mono">${m.mem} MB</span><button class="ib xs" data-sa="sleepTab" data-arg="${m.id}" title="Sleep">${icon('moon')}</button>`)).join('') : row('No tabs awake'))
          + `<div class="row"><button class="link" data-sa="sleepAll">${icon('moon')} Sleep all background tabs</button></div>`,
          `Memory · ${total} MB in use`)
        + `<div class="page-actions">${btn('Restart Aura', 'restart')}</div>`;
    }
    case 'appearance': {
      const walls = [['graphite', 'linear-gradient(135deg,#e8e8ed,#8e8e93)'], ['plain', '#1c1c1e'], ['dawn', 'linear-gradient(135deg,#ffd6c9,#d9d2ff,#c9ecff)'], ['ocean', 'linear-gradient(135deg,#a7d8ff,#7aa8ff)'], ['forest', 'linear-gradient(135deg,#b8e2c8,#e9f3c6)'], ['sunset', 'linear-gradient(135deg,#ff9f7a,#ffd27a)']];
      const cur = s.wallpaper || {};
      const space = sp();
      const themes = [['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark']];
      return group(
        row('Appearance', `<div class="seg">${themes.map(([v, l]) => `<button class="${s.theme === v ? 'on' : ''}" data-sa="theme" data-arg="${v}">${l}</button>`).join('')}</div>`)
        + row('Crayon touches', sw('crayon', s.crayon !== false), 'Hand-drawn letters, scribbled buttons and a little paper grain')
        + row('Glass', sw('glass', s.glass), 'A translucent window')
        + row('Adaptive glass', sw('adaptiveGlass', s.adaptiveGlass), 'The window takes on the colours of the page you’re on')
        + row('Reduce motion', sw('reduceMotion', s.reduceMotion), 'Turns off interface animations')
        + row('Darken pages that stay light', sw('darkenPages', s.darkenPages), 'In dark mode. Needs a restart'))
        + group(row('Default page zoom', select('defaultZoom', s.defaultZoom, [[-2, '70%'], [-1, '83%'], [0, '100%'], [0.5, '110%'], [1, '120%'], [2, '144%']]), 'Ctrl + and Ctrl − change it per site'), 'Pages')
        + group(`<div class="row"><div class="swatches">${SPACE_SWATCHES.map(([c, n]) => `<button data-sa="spaceColor" data-arg="${c}" class="${space.color === c ? 'on' : ''}" style="background:${c}" title="${n}"></button>`).join('')}</div></div>`, `Colour of “${space.name}”`)
        + group(`<div class="row"><div class="swatches big">${walls.map(([k, g]) => `<button data-sa="wall" data-arg="${k}" class="${cur.type === 'gradient' && cur.value === k ? 'on' : ''}" style="background:${g}" title="${k}"></button>`).join('')}</div><button class="link" data-sa="wallPick">Picture…</button></div>`, 'New tab wallpaper');
    }
    case 'extensions': {
      const exts = st.extensions || [];
      const extRow = x => {
        const ic = x.icon ? `<img class="ext-ic" src="${esc(x.icon)}" alt="" onerror="this.style.display='none'">` : '';
        const perms = (x.permissions || []).length
          ? `<div class="ext-perms">${x.permissions.map(p => `<span>${esc(p)}</span>`).join('')}</div>` : '';
        return `<div class="row ext-card${x.enabled ? '' : ' off'}">
          <div class="ext-top">
            <span class="ext-ico">${ic}${icon('puzzle')}</span>
            <div class="rt">
              <div class="ext-name">${esc(x.name)} <span class="ext-ver">v${esc(x.version || '?')}</span>${x.enabled ? '' : '<span class="ext-off">Off</span>'}</div>
              ${x.description ? `<small>${esc(x.description)}</small>` : ''}
            </div>
            <div class="ext-ctrl">
              <button class="ib xs ext-pin${x.pinned && x.enabled ? ' on' : ''}" data-sa="pinExt" data-arg="${esc(x.id)}" title="${x.pinned ? 'Unpin from toolbar' : 'Pin to toolbar'}" ${x.enabled ? '' : 'disabled'}>${icon('pin')}</button>
              <button class="switch ${x.enabled ? 'on' : ''}" data-sa="toggleExt" data-arg="${esc(x.id)}" role="switch" aria-checked="${x.enabled ? 'true' : 'false'}" title="${x.enabled ? 'Turn off' : 'Turn on'}"></button>
            </div>
          </div>
          ${perms}
          <div class="ext-actions">
            ${x.enabled && x.optionsPage ? `<button class="link" data-sa="optionsExt" data-arg="${esc(x.id)}">Options</button>` : ''}
            <button class="link" data-sa="storeExt" data-arg="${esc(x.id)}">Web Store</button>
            <span class="grow"></span>
            <button class="link danger" data-sa="removeExt" data-arg="${esc(x.id)}">Remove</button>
          </div>
        </div>`;
      };
      return group(exts.length
        ? exts.map(extRow).join('')
        : row('No extensions yet', '', 'Try uBlock Origin Lite, Bitwarden or Dark Reader'), exts.length ? `Installed (${exts.length})` : 'Installed')
        + group(row('Chrome Web Store', btn('Open', 'webStore'), 'Click “Add to Chrome” on any extension')
          + row('Load unpacked', btn('Choose…', 'loadUnpacked'), 'For developers'), '', 'Pin extensions to keep them in the top bar, or toggle them off without removing them.');
    }
    case 'sync': {
      const seg = a => `<div class="seg">${[['chrome', 'Chrome'], ['edge', 'Edge'], ['brave', 'Brave'], ['vivaldi', 'Vivaldi'], ['opera', 'Opera']].map(([k, v]) => `<button data-sa="${a}" data-arg="${k}">${v}</button>`).join('')}</div>`;
      return group(row('Bookmarks', seg('import'))
          + row('History', seg('importHistory'), 'Sites you visited, so the address bar can suggest them')
          + row('Open tabs', seg('importTabs'), 'They load when you click them')
          + row('Passwords', btn('Choose File…', 'importPw'), 'Export them first: in Chrome or Edge open Settings › Passwords › Export, then pick that file'),
          'Bring things over', 'Aura reads the other browser’s files on this PC and uploads nothing. If an import finds nothing, close that browser and try again. Cookies aren’t copied, so you sign in to sites once.')
        + group(row(s.syncFolder ? 'Syncing through' : 'Sync through a folder', s.syncFolder ? btn('Stop', 'syncOff') : btn('Choose…', 'syncPick'), s.syncFolder || 'Pick a folder in OneDrive or Dropbox to share spaces and bookmarks between PCs'), 'Sync', 'No Aura account and no Aura servers: your data only goes where you put it.');
    }
    case 'shortcuts': return shortcutsBody();
    case 'about':
      const up = st.update || {};
      const upText = { dev: 'Updates work in the installed app', checking: 'Checking…', current: 'Aura is up to date', downloading: `Downloading ${up.version}…`, ready: `Version ${up.version} is ready`, error: 'Couldn’t check for updates' }[up.status] || 'Not checked yet';
      return `<div class="about"><img src="icon.png" alt=""><div><b>Aura</b><small>Version ${esc(st.versions.app)} · Chromium ${esc(st.versions.chrome)}</small></div></div>`
        + group(row('Updates', up.status === 'ready' ? btn('Restart to Update', 'installUpdate', '', 'primary') : btn('Check Now', 'checkUpdates'), upText)
          + row('Update automatically', sw('autoUpdate', s.autoUpdate), 'Downloads quietly and installs when you close Aura')
          + row('Welcome tour', btn('Show Again', 'onboarding'), 'Walk through setup again'), 'Software')
        + group(row('Keyboard shortcuts', btn('Change…', 'goSection', 'shortcuts'), 'See every shortcut and set your own'), 'Keyboard');
  }
  return '';
}

async function drawHistoryPage(el, fresh) {
  const items = await cmd('history', pageHistoryQuery) || [];
  const groups = [];
  for (const h of items) {
    const d = new Date(h.t);
    const today = new Date(); const y = new Date(Date.now() - 86400000);
    const label = d.toDateString() === today.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString(window.tr?.html, { weekday: 'long', month: 'long', day: 'numeric' });
    if (!groups.length || groups[groups.length - 1][0] !== label) groups.push([label, []]);
    groups[groups.length - 1][1].push(h);
  }
  const keepFocus = document.activeElement?.id === 'histQ';
  el.innerHTML = `<button class="page-close" data-pclose title="Close (Esc)">${icon('x')}</button><div class="page-main solo"><div class="page-inner ${fresh ? 'fade' : ''}">
    <div class="page-head"><h1>History</h1>
      <div class="search-field">${icon('search')}<input id="histQ" placeholder="Search history" value="${esc(pageHistoryQuery)}" spellcheck="false"></div></div>
    ${groups.length ? groups.map(([label, list]) => group(list.map(h => `<div class="row hist" data-url="${esc(h.url)}">
        <span class="lead">${fav(h.fav || '')}</span><div class="rt"><div>${esc(h.title || h.url)}</div><small>${esc(hostOf(h.url))}</small></div>
        <span class="muted mono">${new Date(h.t).toLocaleTimeString(window.tr?.html, { hour: '2-digit', minute: '2-digit' })}</span>
        <button class="ib xs hover-only" data-del="${esc(h.url)}" title="Remove">${icon('x')}</button></div>`).join(''), label)).join('')
      : `<div class="empty">${pageHistoryQuery ? 'Nothing matches.' : 'History stays on this PC. Nothing here yet.'}</div>`}
    <div class="page-actions">${btn('Clear Last Hour', 'clearHour')}${btn('Clear All History…', 'clearAll', '', 'danger')}</div>
  </div></div>`;
  if (keepFocus) { const i = $('#histQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}

// ───────────────────────── interaction ─────────────────────────
let histTimer = null;
$('#page').addEventListener('input', e => {
  if (e.target.id === 'histQ') {
    pageHistoryQuery = e.target.value;
    clearTimeout(histTimer);
    histTimer = setTimeout(() => { pageKey = ''; renderPage(); }, 120);
  }
});
$('#page').addEventListener('change', e => {
  const el = e.target.closest('[data-set]');
  if (el) cmd('set', el.dataset.set, el.value);
});
$('#page').addEventListener('click', async e => {
  if (e.target.closest('[data-pclose]')) return closePage();
  const nav = e.target.closest('.nav-item[data-section]');
  if (nav) { pageSection = nav.dataset.section; pageKey = ''; renderPage(); return; }
  const ch = e.target.closest('[data-choose]');
  if (ch) {
    const key = ch.dataset.choose;
    const perm = key.startsWith('perm:') ? key.slice(5) : null;
    const cur = perm ? (st.settings.permDefault?.[perm] || 'ask') : st.settings[key];
    const v = await cmd('choose', selectOpts[key], cur, rectOf(ch));
    if (v === null || v === undefined) return;
    if (perm) cmd('setPermDefault', perm, v);
    else cmd('set', key, ['sleepAfterMin', 'archiveAfterHours', 'defaultZoom'].includes(key) ? +v : v);
    return;
  }
  const tg = e.target.closest('[data-toggle]');
  if (tg) { tg.classList.toggle('on'); cmd('set', tg.dataset.toggle, !st.settings[tg.dataset.toggle]); return; }
  const del = e.target.closest('[data-del]');
  if (del) { del.closest('.row').classList.add('leave'); await cmd('deleteHistory', del.dataset.del); setTimeout(() => { pageKey = ''; renderPage(); }, 180); return; }
  const scEdit = e.target.closest('[data-scedit]');
  if (scEdit) {
    const id = scEdit.dataset.scedit;
    if (pageRecording === id) stopRecording();
    else { stopRecording(); pageRecording = id; pageRecordNote = ''; cmd('recordShortcut', id); }
    pageKey = ''; renderPage(); return;
  }
  const scReset = e.target.closest('[data-screset]');
  if (scReset) { cmd('clearShortcut', scReset.dataset.screset); return; }
  const hist = e.target.closest('.row.hist');
  if (hist) { closePage(); go(hist.dataset.url, e); return; }
  const b = e.target.closest('[data-sa]');
  if (!b) return;
  const arg = b.dataset.arg;
  const refresh = () => { pageKey = ''; renderPage(); };
  const run = {
    theme: () => cmd('set', 'theme', arg),
    getBitwarden: () => closePage() || cmd('newTab', 'https://chromewebstore.google.com/detail/nngceckbapebfimnlniiiahkandclblb'),
    clearData: async () => { if (await ask('Clear cookies, site data, cache and history?', 'Clear', true)) { await cmd('clearData'); refresh(); } },
    forgetPerm: async () => { await cmd('forgetPermission', arg); refresh(); },
    unallow: () => cmd('set', 'adblockAllow', st.settings.adblockAllow.filter(h => h !== arg)),
    sleepAll: async () => { await cmd('sleepAll'); refresh(); },
    sleepTab: async () => { await cmd('sleep', arg); refresh(); },
    wall: () => cmd('set', 'wallpaper', { type: 'gradient', value: arg }),
    wallPick: () => cmd('pickWallpaper'),
    spaceColor: () => cmd('updateSpace', st.activeSpaceId, { color: arg }),
    webStore: () => closePage() || cmd('newTab', 'https://chromewebstore.google.com/'),
    loadUnpacked: () => cmd('loadUnpacked'),
    pinExt: () => cmd('pinExtension', arg),
    toggleExt: async () => { await cmd('toggleExtension', arg); refresh(); },
    optionsExt: () => { closePage(); cmd('openExtensionOptions', arg); },
    storeExt: () => { closePage(); cmd('openExtensionStore', arg); },
    removeExt: async () => { if (await ask('Remove this extension?', 'Remove', true)) { await cmd('removeExtension', arg); refresh(); } },
    import: async () => { const n = await cmd('importBookmarks', arg); toast(n ? `Imported ${n} bookmarks` : 'Nothing found to import'); },
    importHistory: async () => { b.disabled = true; const n = await cmd('importHistory', arg); b.disabled = false; toast(n ? `Imported ${n.toLocaleString()} history entries` : 'No new history found. If that browser is open, close it and try again.'); },
    importTabs: async () => { const n = await cmd('importOpenTabs', arg); toast(n ? `Added ${n} tabs. They load when you click them.` : 'No open tabs found. If that browser is open, close it and try again.'); },
    importPw: () => cmd('pwImport'),
    resetShortcuts: async () => { if (await ask('Put every shortcut back to how Aura came?', 'Reset')) { stopRecording(); cmd('resetShortcuts'); } },
    syncPick: () => cmd('pickSyncFolder'),
    syncOff: () => cmd('set', 'syncFolder', ''),
    delShortcut: () => { const m = { ...st.settings.siteShortcuts }; delete m[arg]; cmd('set', 'siteShortcuts', m); },
    addShortcut: () => {
      prompt({ title: 'New Site Shortcut', placeholder: 'Keyword, e.g. yt', extra: 'feed', ok: (key, url) => {
        if (key && url) cmd('set', 'siteShortcuts', { ...st.settings.siteShortcuts, [key.toLowerCase()]: url.includes('%s') ? url : url + '%s' });
      } });
      setTimeout(() => { const f = $('#pf'); if (f) f.placeholder = 'Address with %s, e.g. https://site.com/search?q=%s'; }, 30);
    },
    pickDownloadDir: () => cmd('pickDownloadDir'),
    resetStats: async () => { if (await ask('Reset the blocked counter?', 'Reset')) cmd('resetStats'); },
    clearPart: async () => { await cmd('clearSiteData', arg); toast({ cookies: 'Cookies cleared', storage: 'Site storage cleared', cache: 'Cache cleared' }[arg]); },
    restart: () => cmd('restart'),
    makeDefault: () => cmd('makeDefault'),
    goSection: () => { pageSection = arg; refresh(); },
    addPanel: () => { closePage(); cmd('addPanel'); },
    delPanel: () => cmd('removePanel', arg),
    unforget: () => cmd('set', 'forgetSites', st.settings.forgetSites.filter(h => h !== arg)),
    unnever: () => cmd('set', 'pwNever', st.settings.pwNever.filter(h => h !== arg)),
    pickEl: () => { closePage(); setTimeout(() => cmd('pickElement'), 250); },
    delList: () => cmd('set', 'filterLists', st.settings.filterLists.filter(u => u !== arg)),
    addList: () => prompt({ title: 'Subscribe to a Filter List', placeholder: 'https://…/list.txt', ok: v => { if (/^https:\/\//.test(v || '')) cmd('set', 'filterLists', [...new Set([...st.settings.filterLists, v.trim()])]); else if (v) toast('Use an https:// address'); } }),
    pwReveal: () => { pwKey = pwKey === 'reveal' ? '' : 'reveal'; refresh(); },
    pwCopy: () => cmd('pwCopy', arg),
    pwDel: async () => { if (await ask('Delete this saved password?', 'Delete', true)) { await cmd('pwDelete', arg); refresh(); } },
    pwImport: async () => { await cmd('pwImport'); refresh(); },
    pwLeak: async () => { if (leakBusy) return; leakBusy = true; refresh(); leakResult = await cmd('pwLeakCheck'); leakBusy = false; refresh(); },
    openUrl: () => { closePage(); cmd('navigate', arg, { newTab: true }); },
    checkUpdates: () => cmd('checkUpdates'),
    onboarding: () => openOnboarding(),
    installUpdate: () => cmd('installUpdate'),
    clearHour: async () => { await cmd('clearHistory', 1); refresh(); },
    clearAll: async () => { if (await ask('Clear all history?', 'Clear All', true)) { await cmd('clearHistory', 0); refresh(); } },
  }[b.dataset.sa];
  if (run) run();
});

document.addEventListener('keydown', e => { if (e.key === 'Escape' && pageKind && !overlay) { e.preventDefault(); closePage(); } });

// ───────────────────────── bookmarks manager ─────────────────────────
let pageBmQuery = '', pwKey = '', leakResult = null, leakBusy = false;
function drawBookmarksPage(el, fresh) {
  const q = pageBmQuery.toLowerCase();
  const list = st.bookmarks.filter(b => !q || (b.title + ' ' + b.url + ' ' + (b.folder || '')).toLowerCase().includes(q));
  const folders = ['', ...new Set(st.bookmarks.map(b => b.folder).filter(Boolean))];
  const keepFocus = document.activeElement?.id === 'bmQ';
  el.innerHTML = `<button class="page-close" data-pclose title="Close (Esc)">${icon('x')}</button><div class="page-main solo"><div class="page-inner ${fresh ? 'fade' : ''}">
    <div class="page-head"><h1>Bookmarks</h1><div class="search-field">${icon('search')}<input id="bmQ" placeholder="Search bookmarks" value="${esc(pageBmQuery)}" spellcheck="false"></div></div>
    ${folders.map(f => { const items = list.filter(b => (b.folder || '') === f); return items.length || (!q && f) ? group(items.map(b => `<div class="row bmrow" data-url="${esc(b.url)}">
        <span class="lead">${fav('https://' + hostOf(b.url) + '/favicon.ico')}</span><div class="rt"><div>${esc(b.title || b.url)}</div><small>${esc(b.url.replace(/^https?:\/\/(www\.)?/, ''))}</small></div>
        <button class="ib xs hover-only" data-bmmore="${b.id}" title="Edit">${icon('more')}</button></div>`).join('') || row('Empty folder'), f || 'Bookmarks bar') : ''; }).join('')
      || `<div class="empty">${q ? 'Nothing matches.' : 'Press Ctrl+D on any page to bookmark it.'}</div>`}
    <div class="page-actions">${btn('Import from Another Browser…', 'goImport')}</div>
  </div></div>`;
  if (keepFocus) { const i = $('#bmQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}
// ───────────────────────── reading list ─────────────────────────
function drawReadingPage(el, fresh) {
  const items = st.readingList || [];
  const unread = items.filter(i => !i.read), read = items.filter(i => i.read);
  const rowOf = i => `<div class="row rlrow" data-rid="${i.id}">
      <span class="lead">${fav(i.fav)}</span><div class="rt"><div>${esc(i.title)}</div><small>${esc(hostOf(i.url).replace(/^www\./, ''))} · ${new Date(i.added).toLocaleDateString(window.tr?.html, { day: 'numeric', month: 'short' })}${i.offline ? ' · Saved offline' : ''}</small></div>
      <button class="ib xs hover-only" data-rread="${i.id}" title="${i.read ? 'Mark unread' : 'Mark read'}">${icon(i.read ? 'reader' : 'check')}</button>
      <button class="ib xs hover-only" data-rdel="${i.id}" title="Remove">${icon('x')}</button></div>`;
  el.innerHTML = `<button class="page-close" data-pclose title="Close (Esc)">${icon('x')}</button><div class="page-main solo"><div class="page-inner ${fresh ? 'fade' : ''}">
    <div class="page-head"><h1>Reading List</h1></div>
    ${items.length ? (unread.length ? group(unread.map(rowOf).join(''), `Unread · ${unread.length}`) : '') + (read.length ? group(read.map(rowOf).join(''), 'Read') : '')
      : '<div class="empty">Press Ctrl+Shift+L to save a page for later. Aura keeps a copy you can read offline.</div>'}
  </div></div>`;
}
$('#page').addEventListener('input', e => {
  if (e.target.id === 'bmQ') { pageBmQuery = e.target.value; pageKey = ''; renderPage(); }
});
$('#page').addEventListener('click', async e => {
  const more = e.target.closest('[data-bmmore]');
  if (more) { e.stopPropagation(); return cmd('bookmarkMenu', more.dataset.bmmore, rectOf(more)); }
  if (e.target.closest('[data-sa="goImport"]')) { pageKind = 'settings'; pageSection = 'sync'; pageKey = ''; renderPage(); return; }
  const bm = e.target.closest('.row.bmrow');
  if (bm) { closePage(); go(bm.dataset.url, e); return; }
  const rr = e.target.closest('[data-rread]');
  if (rr) { const it = st.readingList.find(x => x.id === rr.dataset.rread); return cmd('readingUpdate', rr.dataset.rread, { read: !it?.read }); }
  const rd = e.target.closest('[data-rdel]');
  if (rd) return cmd('readingRemove', rd.dataset.rdel);
  const rl = e.target.closest('.row.rlrow');
  if (rl) {
    const it = st.readingList.find(x => x.id === rl.dataset.rid);
    const a = await cmd('readingOpen', rl.dataset.rid);
    closePage();
    if (a?.content) setTimeout(() => openReader(a), 180); else if (it) go(it.url, e);
  }
});
document.addEventListener('contextmenu', e => {
  const bm = e.target.closest('#page .row.bmrow');
  if (bm) { e.stopImmediatePropagation(); e.preventDefault(); bm.querySelector('[data-bmmore]')?.click(); }
}, true);


// ───────────────────────── keyboard shortcuts ─────────────────────────
function chordLabel(c) {
  if (!c) return 'Off';
  return c.split('+').map(k => ({ ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', ' ': 'Space' }[k] || k)).join(' ');
}
function stopRecording() {
  if (!pageRecording) return;
  pageRecording = null; pageRecordNote = '';
  cmd('cancelRecordShortcut');
}
// Main tells us when a key press was taken (or refused) while recording.
function onShortcutRecorded(d) {
  if (d.result === 'ok' || d.result === 'cancel') { pageRecording = null; pageRecordNote = ''; if (d.result === 'ok') toast(`Shortcut set to ${chordLabel(d.chord)}`); }
  else pageRecordNote = { fixed: `${chordLabel(d.chord)} is kept for zoom, tabs or full screen. Try another.`, needsModifier: 'Use Ctrl or Alt with a key, or an F key.' }[d.result] || '';
  if (pageKind === 'settings' && pageSection === 'shortcuts') { pageKey = ''; renderPage(); }
}
function shortcutsBody() {
  const defs = st.shortcutDefs || [], own = st.settings.shortcuts || {};
  const groups = [];
  for (const d of defs) { let g = groups.find(x => x[0] === d.group); if (!g) groups.push(g = [d.group, []]); g[1].push(d); }
  const line = d => {
    const changed = d.id in own, cur = changed ? own[d.id] : d.def, rec = pageRecording === d.id;
    const shown = rec
      ? `<span class="sc-rec">${esc(pageRecordNote || 'Press the new shortcut…')}</span>`
      : `<kbd class="key ${cur ? '' : 'off'}">${esc(chordLabel(cur))}</kbd>`;
    const reset = changed && !rec ? `<button class="ib xs" data-screset="${d.id}" title="Back to ${esc(chordLabel(d.def))}">${icon('reload')}</button>` : '';
    return `<div class="row sc-row ${rec ? 'recording' : ''}"><div class="rt"><div>${esc(d.label)}</div>${changed ? `<small>Was ${esc(chordLabel(d.def))}</small>` : ''}</div>${shown}${reset}<button class="btn" data-scedit="${d.id}">${rec ? 'Cancel' : 'Change'}</button></div>`;
  };
  return groups.map(([g, list]) => group(list.map(line).join(''), g)).join('')
    + group(row('Fixed keys', '', 'Ctrl 1–9 picks a tab, Ctrl Shift 1–9 a space. Ctrl + and Ctrl – zoom, F5 reloads, F11 is full screen.')
      + row('Start over', btn('Reset All', 'resetShortcuts'), 'Put every shortcut back to how Aura came'), 'More', 'Press Esc while recording to cancel. If you pick a shortcut that another action uses, that action loses it.');
}
