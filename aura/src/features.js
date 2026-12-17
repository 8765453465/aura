// Aura's second wave: passwords, encrypted DNS, fingerprint shield, site styles,
// mini player, now playing, previews, web panels, game detection, reading list,
// bookmark folders, updates and default-browser plumbing.
'use strict';
const { app, ipcMain, safeStorage, dialog, shell, net, WebContentsView, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');

module.exports = function features(api) {
  const { S, T, rt, ui, toast, push, popup, createTab, activeTabId, hostOf, siteOf, uid, USER_DATA } = api;
  const hooks = {}, commands = {};

  // ───────────────────────── defaults ─────────────────────────
  const D = {
    autoUpdate: true, dns: 'quad9', dnsStrict: false, dnsCustom: '', fingerprint: true, fpAllow: [],
    forgetSites: [], customFilters: '', filterLists: [], autoPip: true, pipButton: true, gameDetect: true, gamePauseMedia: true,
    passwords: true, pwRequireHello: true, pwNever: [], tabPreviews: true, panelWidth: 380,
  };
  for (const [k, v] of Object.entries(D)) if (!(k in S.settings)) S.settings[k] = v;
  S.siteStyles ||= {}; S.panels ||= []; S.readingList ||= [];
  if (!('activePanel' in S)) S.activePanel = null;

  // ───────────────────────── crash restore ─────────────────────────
  const LOCK = path.join(USER_DATA, 'running.lock');
  const crashed = fs.existsSync(LOCK);
  try { fs.writeFileSync(LOCK, String(process.pid)); } catch {}
  hooks.crashed = () => crashed;
  hooks.onReady = () => {
    if (crashed) setTimeout(() => toast('Aura closed unexpectedly. Your tabs and spaces are back.'), 1500);
    setupUpdates(); loadFilterLists();
    setTimeout(() => { try { gamewatchExe(); } catch {} }, 20000); // compile the helper once, quietly
  };
  hooks.onCleanQuit = () => { try { fs.unlinkSync(LOCK); } catch {} stopGameWatch(); };

  // ───────────────────────── default browser ─────────────────────────
  commands.isDefaultBrowser = () => app.isDefaultProtocolClient('https');
  commands.makeDefault = () => {
    app.setAsDefaultProtocolClient('http'); app.setAsDefaultProtocolClient('https');
    // Windows lets only the user pick the default; open the right page of Settings.
    shell.openExternal('ms-settings:defaultapps?registeredAppUser=Aura').catch(() => shell.openExternal('ms-settings:defaultapps'));
    return true;
  };
  // Links and files handed over by Windows.
  hooks.argTargets = argv => argv.slice(1).filter(a => !a.startsWith('-')).map(a => {
    if (/^https?:\/\//i.test(a)) return a;
    if (/\.(html?|xhtml|pdf|svg|xml|txt|json|webp|png|jpe?g|gif)$/i.test(a) && fs.existsSync(a)) return 'file:///' + path.resolve(a).replace(/\\/g, '/');
    return null;
  }).filter(Boolean);

  // ───────────────────────── updates ─────────────────────────
  let updater = null, updateState = { status: 'idle', version: '' };
  function setupUpdates() {
    if (!app.isPackaged) { updateState.status = 'dev'; return; }
    try {
      updater = require('electron-updater').autoUpdater;
      updater.autoDownload = true; updater.autoInstallOnAppQuit = true;
      updater.on('checking-for-update', () => { updateState.status = 'checking'; push(); });
      updater.on('update-not-available', () => { updateState.status = 'current'; push(); });
      updater.on('update-available', i => { updateState = { status: 'downloading', version: i.version }; push(); });
      updater.on('update-downloaded', i => { updateState = { status: 'ready', version: i.version }; push(); toast(`Aura ${i.version} is ready`, { label: 'Restart', cmd: 'installUpdate' }); });
      updater.on('error', () => { updateState.status = 'error'; push(); });
      if (S.settings.autoUpdate) { updater.checkForUpdates().catch(() => {}); setInterval(() => S.settings.autoUpdate && updater.checkForUpdates().catch(() => {}), 6 * 3600000); }
    } catch { updateState.status = 'error'; }
  }
  commands.checkUpdates = async () => {
    if (!updater) return toast(app.isPackaged ? 'Updates aren’t set up for this build' : 'Updates work in the installed app');
    try { await updater.checkForUpdates(); } catch { toast('Couldn’t reach the update server'); }
  };
  commands.installUpdate = () => updater?.quitAndInstall();

  // ───────────────────────── encrypted DNS ─────────────────────────
  const DNS = {
    quad9: ['https://dns.quad9.net/dns-query'], cloudflare: ['https://cloudflare-dns.com/dns-query'],
    mullvad: ['https://dns.mullvad.net/dns-query'], 'mullvad-adblock': ['https://adblock.dns.mullvad.net/dns-query'],
    nextdns: ['https://dns.nextdns.io'],
  };
  function applyDns() {
    const s = S.settings;
    const servers = s.dns === 'custom' ? [s.dnsCustom].filter(u => /^https:\/\//.test(u)) : DNS[s.dns] || [];
    const mode = s.dns === 'off' || !servers.length ? 'off' : s.dnsStrict ? 'secure' : 'automatic';
    try { app.configureHostResolver({ enableBuiltInResolver: mode !== 'off', secureDnsMode: mode, secureDnsServers: servers }); } catch (e) { console.error('dns', e.message); }
  }
  hooks.applyDns = applyDns;
  hooks.fallbackOsDns = () => {
    try { app.configureHostResolver({ enableBuiltInResolver: false, secureDnsMode: 'off', secureDnsServers: [] }); } catch {}
  };

  // ───────────────────────── fingerprint shield ─────────────────────────
  const runKey = crypto.randomBytes(16);
  // ───────────────────────── pop-out button & floating state ─────────────────────────
  // Keep PiP video tabs unthrottled in the background so Chromium never suspends the decoder / turns PiP black.
  function syncPipThrottle(r) {
    try { r?.view?.webContents.setBackgroundThrottling(r.pip ? false : !!S.settings.throttleBackground); } catch {}
  }
  ipcMain.on('aura:pipButton', e => { e.returnValue = S.settings.pipButton !== false; });
  ipcMain.on('aura:pip', (e, on) => {
    const r = rt.get(api.tabOfWc(e.sender));
    if (!r) return;
    r.pip = !!on;
    if (!on) r.autoPip = false;
    syncPipThrottle(r);
  });

  const FP_AUTH_EXEMPT = /(^|\.)(accounts\.google\.com|accounts\.youtube\.com|login\.microsoftonline\.com|login\.live\.com|appleid\.apple\.com)$/i;
  ipcMain.on('aura:fp', (e, host) => {
    const s = S.settings;
    if (!s.fingerprint || !host || FP_AUTH_EXEMPT.test(host) || s.fpAllow.includes(host)) { e.returnValue = 0; return; }
    e.returnValue = crypto.createHmac('sha256', runKey).update(siteOf(host) || 'x').digest().readUInt32LE(0) || 1;
  });

  // ───────────────────────── forget sites on close ─────────────────────────
  const forgetTimers = new Map();
  function scheduleForget(host) {
    if (!host || !S.settings.forgetSites.some(h => host === h || host.endsWith('.' + h))) return;
    const key = S.settings.forgetSites.find(h => host === h || host.endsWith('.' + h));
    clearTimeout(forgetTimers.get(key));
    forgetTimers.set(key, setTimeout(async () => {
      const open = Object.values(S.tabs).some(t => { const h = hostOf(t.url); return h === key || h.endsWith('.' + key); });
      if (open) return;
      for (const sess of api.sessions()) {
        for (const proto of ['https://', 'http://']) for (const h of [key, 'www.' + key]) await sess.clearStorageData({ origin: proto + h }).catch(() => {});
        const cookies = await sess.cookies.get({ domain: key }).catch(() => []);
        for (const c of cookies) await sess.cookies.remove(`http${c.secure ? 's' : ''}://${c.domain.replace(/^\./, '')}${c.path}`, c.name).catch(() => {});
      }
      toast(`Forgot ${key}`);
    }, 1500));
  }
  hooks.onTabClosed = t => scheduleForget(hostOf(t.url));
  hooks.onNavigated = (id, from, to) => {
    if (from && hostOf(from) !== hostOf(to)) { scheduleForget(hostOf(from)); if (nowPlaying?.id === id) nowPlaying = null; }
  };
  commands.toggleForget = host => {
    const list = S.settings.forgetSites;
    S.settings.forgetSites = list.includes(host) ? list.filter(h => h !== host) : [...list, host];
    push(); return S.settings.forgetSites.includes(host);
  };

  // ───────────────────────── filters & site styles ─────────────────────────
  let appliedCustom = [];
  const filterLines = text => (text || '').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('!') && !l.startsWith('['));
  hooks.applyCustomFilters = () => {
    const blocker = api.blocker();
    if (!blocker) return;
    const next = filterLines(S.settings.customFilters);
    const added = next.filter(l => !appliedCustom.includes(l)), removed = appliedCustom.filter(l => !next.includes(l));
    if (added.length || removed.length) { try { blocker.updateFromDiff({ added, removed }); } catch (e) { console.error('filters', e.message); } }
    appliedCustom = next;
  };
  const listCache = new Map();
  async function loadFilterLists() {
    const blocker = api.blocker();
    if (!blocker) return setTimeout(loadFilterLists, 3000);
    hooks.applyCustomFilters();
    for (const url of S.settings.filterLists) {
      if (listCache.has(url)) continue;
      try {
        const text = await (await net.fetch(url, { credentials: 'omit' })).text();
        const lines = filterLines(text).slice(0, 60000);
        listCache.set(url, lines);
        blocker.updateFromDiff({ added: lines });
      } catch { toast(`Couldn’t load filter list ${hostOf(url)}`); }
    }
    for (const [url, lines] of listCache) if (!S.settings.filterLists.includes(url)) { blocker.updateFromDiff({ removed: lines }); listCache.delete(url); }
  }
  commands.reloadFilterLists = () => loadFilterLists();

  const FONTS = { system: '"Segoe UI Variable Text","Segoe UI",system-ui,sans-serif', serif: 'Charter,"Iowan Old Style",Georgia,serif', mono: '"Cascadia Code",Consolas,monospace' };
  function styleCss(host) {
    const st = S.siteStyles[host];
    if (!st) return '';
    let css = '';
    if (st.dark) css += 'html{filter:invert(.92) hue-rotate(180deg)!important;background:#fff!important}img,video,picture,canvas,iframe,svg image,[style*="background-image"]{filter:invert(1) hue-rotate(180deg)!important}\n';
    if (st.font && FONTS[st.font]) css += `body,body *:not(i):not([class*="icon"]):not(code):not(pre){font-family:${FONTS[st.font]}!important}\n`;
    if (st.hide?.length) css += st.hide.map(s => `${s}{display:none!important}`).join('\n') + '\n';
    if (st.css) css += st.css;
    return css;
  }
  const cssKeys = new Map(); // wc.id -> inserted key
  async function applyStyle(wc) {
    if (!wc || wc.isDestroyed()) return;
    const old = cssKeys.get(wc.id);
    if (old) { wc.removeInsertedCSS(old).catch(() => {}); cssKeys.delete(wc.id); }
    const css = styleCss(hostOf(wc.getURL()));
    if (css) cssKeys.set(wc.id, await wc.insertCSS(css, { cssOrigin: 'author' }).catch(() => null));
  }
  hooks.domReady = wc => applyStyle(wc);
  function restyleHost(host) { for (const r of rt.values()) if (r.view && hostOf(r.view.webContents.getURL()) === host) applyStyle(r.view.webContents); }
  commands.siteStyle = host => S.siteStyles[host || hostOf(T(activeTabId())?.url)] || {};
  commands.setSiteStyle = (host, patch) => {
    host ||= hostOf(T(activeTabId())?.url);
    if (!host) return;
    const cur = { ...(S.siteStyles[host] || {}), ...patch };
    if (!cur.dark && !cur.font && !cur.css && !(cur.hide || []).length) delete S.siteStyles[host]; else S.siteStyles[host] = cur;
    restyleHost(host); push();
  };
  const PICKER = `new Promise(resolve => {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;border:2px solid #8e8e93;background:rgba(142,142,147,.18);border-radius:4px;transition:all .06s';
    const tip = document.createElement('div');
    tip.textContent = 'Click something to hide it · Esc to cancel';
    tip.style.cssText = 'position:fixed;z-index:2147483647;left:50%;top:14px;transform:translateX(-50%);padding:8px 14px;border-radius:10px;background:rgba(40,40,44,.92);color:#fff;font:13px Segoe UI,sans-serif;pointer-events:none';
    document.documentElement.append(box, tip);
    let cur = null;
    const sel = el => {
      if (el.id && document.querySelectorAll('#' + CSS.escape(el.id)).length === 1) return '#' + CSS.escape(el.id);
      const parts = [];
      for (let n = el; n && n.nodeType === 1 && n !== document.body && parts.length < 5; n = n.parentElement) {
        let p = n.localName;
        const cls = [...n.classList].filter(c => /^[a-zA-Z][\\w-]{1,40}$/.test(c) && !/\\d{3,}/.test(c)).slice(0, 2);
        if (cls.length) p += '.' + cls.map(c => CSS.escape(c)).join('.');
        const sibs = n.parentElement ? [...n.parentElement.children].filter(c => c.localName === n.localName) : [];
        if (!cls.length && sibs.length > 1) p += ':nth-of-type(' + (sibs.indexOf(n) + 1) + ')';
        parts.unshift(p);
        if (n.id) { parts[0] = '#' + CSS.escape(n.id); break; }
        if (document.querySelectorAll(parts.join(' > ')).length === 1) break;
      }
      return parts.join(' > ');
    };
    const move = e => { cur = e.target; const r = cur.getBoundingClientRect(); Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); };
    const end = v => { removeEventListener('mouseover', move, true); removeEventListener('click', click, true); removeEventListener('keydown', key, true); box.remove(); tip.remove(); resolve(v); };
    const click = e => { e.preventDefault(); e.stopPropagation(); end(cur ? sel(cur) : null); };
    const key = e => { if (e.key === 'Escape') { e.preventDefault(); end(null); } };
    addEventListener('mouseover', move, true); addEventListener('click', click, true); addEventListener('keydown', key, true);
  })`;
  commands.pickElement = async () => {
    const id = activeTabId(), wc = rt.get(id)?.view?.webContents;
    if (!wc) return;
    wc.focus();
    const s = await wc.executeJavaScriptInIsolatedWorld(1002, [{ code: PICKER }], true).catch(e => { console.error('picker', e.message); return null; });
    if (!s) return;
    const host = hostOf(wc.getURL());
    const cur = S.siteStyles[host] || {};
    commands.setSiteStyle(host, { hide: [...(cur.hide || []), s] });
    toast('Hidden on this site', { label: 'Undo', cmd: 'unhideLast', arg: host });
  };
  commands.unhideLast = host => { const cur = S.siteStyles[host]; if (cur?.hide?.length) commands.setSiteStyle(host, { hide: cur.hide.slice(0, -1) }); };

  // ───────────────────────── mini player & now playing ─────────────────────────
  let nowPlaying = null; // { id, playing, t }
  const PIP_ON = `(async () => { const v = [...document.querySelectorAll('video')].find(v => !v.paused && v.readyState > 2 && v.videoWidth > 0);
    if (!v || v.disablePictureInPicture || document.pictureInPictureElement) return false;
    try { await v.requestPictureInPicture(); return true; } catch { return false; } })()`;
  const PIP_OFF = `document.pictureInPictureElement ? document.exitPictureInPicture().then(() => true, () => false) : false`;
  // Leaving Aura (minimising) floats a playing video too; coming back docks ONLY if Aura auto-floated it.
  // A video the user popped out manually (r.autoPip === false) stays floating until the user closes it.
  hooks.onMinimize = () => {
    const r = rt.get(activeTabId());
    if (S.settings.autoPip && r?.view && r.audible && !r.pip) {
      r.view.webContents.setBackgroundThrottling(false);
      r.view.webContents.executeJavaScript(PIP_ON, true).then(ok => {
        if (ok) { r.pip = true; r.autoPip = 'minimize'; syncPipThrottle(r); }
        else syncPipThrottle(r);
      }).catch(() => syncPipThrottle(r));
    }
  };
  hooks.onRestore = () => {
    const r = rt.get(activeTabId());
    if (r?.view && r.autoPip === 'minimize') {
      r.autoPip = false; r.pip = false; syncPipThrottle(r);
      r.view.webContents.executeJavaScript(PIP_OFF, true).catch(() => {});
    }
  };
  hooks.onActivated = (prevId, id) => {
    const prev = prevId && prevId !== id && rt.get(prevId);
    if (S.settings.autoPip && prev?.view && prev.audible && !prev.pip) {
      prev.view.webContents.setBackgroundThrottling(false);
      prev.view.webContents.executeJavaScript(PIP_ON, true).then(ok => {
        if (ok) { prev.pip = true; prev.autoPip = 'tab'; syncPipThrottle(prev); }
        else syncPipThrottle(prev);
      }).catch(() => syncPipThrottle(prev));
    }
    const r = rt.get(id);
    if (prevId && prevId !== id && r?.view && r.autoPip === 'tab') {
      r.autoPip = false; r.pip = false; syncPipThrottle(r);
      r.view.webContents.executeJavaScript(PIP_OFF, true).catch(() => {});
    }
  };
  commands.floatVideo = async () => {
    const id = activeTabId(), r = rt.get(id), wc = r?.view?.webContents;
    if (!wc) return;
    const res = await wc.executeJavaScript(`(async () => {
      if (document.pictureInPictureElement) { await document.exitPictureInPicture(); return 'off'; }
      const vids = [...document.querySelectorAll('video')].filter(v => v.readyState > 0 && v.videoWidth > 0 && !v.disablePictureInPicture);
      const v = vids.find(v => !v.paused) || vids.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
      if (!v) return 'none';
      try { await v.requestPictureInPicture(); if (v.paused) v.play().catch(() => {}); return 'on'; } catch { return 'fail'; }
    })()`, true).catch(() => 'fail');
    if (res === 'on') { r.pip = true; r.autoPip = false; syncPipThrottle(r); }
    if (res === 'off') { r.pip = false; r.autoPip = false; syncPipThrottle(r); }
    if (res === 'none') toast('No video on this page to float');
    if (res === 'fail') toast('This site doesn’t allow floating its video');
  };
  hooks.onAudio = (id, audible) => {
    if (audible) nowPlaying = { id, playing: true, t: Date.now() };
    else if (nowPlaying?.id === id) { nowPlaying.playing = false; nowPlaying.t = Date.now(); }
  };
  const MEDIA = {
    toggle: `(() => { const m = [...document.querySelectorAll('video,audio')]; const p = m.filter(x => !x.paused); if (p.length) { p.forEach(x => x.pause()); return 'paused'; }
      const b = document.querySelector('[data-testid=control-button-playpause]'); if (b) { b.click(); return 'clicked'; }
      const x = m.find(x => x.currentTime > 0) || m[0]; if (x) { x.play(); return 'playing'; } return 'none'; })()`,
    next: `(() => { const b = document.querySelector('.ytp-next-button, ytmusic-player-bar .next-button, [data-testid=control-button-skip-forward], .skipControl__next');
      if (b) { b.click(); return true; } const v = document.querySelector('video,audio'); if (v) v.currentTime += 10; return !!v; })()`,
    prev: `(() => { const b = document.querySelector('ytmusic-player-bar .previous-button, [data-testid=control-button-skip-back], .skipControl__previous');
      if (b) { b.click(); return true; } const v = document.querySelector('video,audio'); if (v) v.currentTime = Math.max(0, v.currentTime - 10); return !!v; })()`,
  };
  commands.media = (action, id) => {
    id ||= nowPlaying?.id;
    const wc = rt.get(id)?.view?.webContents;
    if (!wc || !MEDIA[action]) return;
    wc.executeJavaScript(MEDIA[action], true).then(r => { if (action === 'toggle' && nowPlaying?.id === id) { nowPlaying.playing = r === 'playing' || r === 'clicked'; push(); } }).catch(() => {});
  };
  hooks.snapshot = snap => {
    const np = nowPlaying && T(nowPlaying.id) && rt.get(nowPlaying.id)?.view ? nowPlaying : null;
    if (np && !np.playing && Date.now() - np.t > 10 * 60000) nowPlaying = null;
    snap.nowPlaying = np ? { id: np.id, playing: !!rt.get(np.id)?.audible || np.playing, title: T(np.id).title, favicon: T(np.id).favicon, url: T(np.id).url } : null;
    snap.panels = S.panels; snap.activePanel = S.activePanel; snap.panelLoading = panelLoading;
    snap.readingList = S.readingList.map(({ id, url, title, fav, added, read, offline }) => ({ id, url, title, fav, added, read, offline }));
    snap.update = updateState; snap.gaming = gaming; snap.crashed = crashed;
    snap.pwAvailable = pwAvailable.get(activeTabId()) || 0;
  };
  hooks.onTabGone = id => { if (nowPlaying?.id === id) nowPlaying = null; pwAvailable.delete(id); pwFrames.delete(id); };

  // ───────────────────────── tab previews ─────────────────────────
  hooks.thumb = (id, img) => { const r = rt.get(id); if (r && S.settings.tabPreviews) r.thumb = img.resize({ width: 320, quality: 'good' }).toJPEG(72).toString('base64'); };
  commands.tabPreview = id => { const r = rt.get(id); return r?.thumb ? 'data:image/jpeg;base64,' + r.thumb : null; };

  // ───────────────────────── web panels ─────────────────────────
  const panelViews = new Map();
  let panelRect = null, panelLoading = false;
  function panelView(p) {
    if (panelViews.has(p.id)) return panelViews.get(p.id);
    const v = new WebContentsView({ webPreferences: { session: api.browseSession(), sandbox: true, contextIsolation: true, backgroundThrottling: true } });
    v.setBorderRadius(10); v.setVisible(false);
    api.win().contentView.addChildView(v);
    const wc = v.webContents;
    wc.setWindowOpenHandler(({ url }) => { createTab({ url }); return { action: 'deny' }; });
    wc.on('page-title-updated', (e, t) => { p.title = t; push(); });
    wc.on('page-favicon-updated', (e, f) => { p.fav = f[0] || p.fav; push(); });
    wc.on('did-start-loading', () => { panelLoading = true; push(); });
    wc.on('did-stop-loading', () => { panelLoading = false; push(); });
    wc.on('dom-ready', () => wc.insertCSS(api.scrollbarCss()).catch(() => {}));
    wc.loadURL(p.url).catch(() => {});
    panelViews.set(p.id, v);
    return v;
  }
  hooks.layoutPanels = blocked => {
    for (const [id, v] of panelViews) {
      const show = !blocked && id === S.activePanel && panelRect;
      if (show) v.setBounds(panelRect);
      v.setVisible(!!show);
    }
    const p = S.panels.find(x => x.id === S.activePanel);
    if (p && !blocked && panelRect) { const v = panelView(p); v.setBounds(panelRect); v.setVisible(true); }
  };
  commands.panelRect = rect => { panelRect = rect ? { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.max(1, Math.round(rect.width)), height: Math.max(1, Math.round(rect.height)) } : null; api.layout(); };
  commands.togglePanel = id => { S.activePanel = S.activePanel === id ? null : id; push(); api.layout(); };
  commands.addPanel = url => {
    const t = T(activeTabId());
    url ||= t?.url;
    if (!/^https?:/.test(url || '')) return toast('Open a website first, then add it as a panel');
    const p = { id: 'p-' + uid(), url, title: t?.url === url ? t.title : hostOf(url), fav: t?.url === url ? t.favicon : '' };
    S.panels.push(p); S.activePanel = p.id; push(); api.layout();
  };
  commands.removePanel = id => {
    const v = panelViews.get(id);
    if (v) { try { api.win().contentView.removeChildView(v); } catch {} v.webContents.close(); panelViews.delete(id); }
    S.panels = S.panels.filter(p => p.id !== id);
    if (S.activePanel === id) S.activePanel = null;
    push(); api.layout();
  };
  commands.panelAction = (action, id = S.activePanel) => {
    const v = panelViews.get(id), p = S.panels.find(x => x.id === id);
    if (!p) return;
    if (action === 'reload') v?.webContents.reload();
    if (action === 'home') v?.webContents.loadURL(p.url);
    if (action === 'back') v?.webContents.navigationHistory.goBack();
    if (action === 'tab') { createTab({ url: v?.webContents.getURL() || p.url }); S.activePanel = null; push(); api.layout(); }
  };
  commands.panelMenu = (id, rect) => {
    const p = S.panels.find(x => x.id === id);
    if (!p) return;
    popup([
      { label: p.title || hostOf(p.url), info: true },
      { label: 'Open in Tab', click: () => commands.panelAction('tab', id) },
      { label: 'Reload', click: () => panelView(p).webContents.reload() },
      { label: 'Set Current Page as Panel Home', enabled: !!panelViews.get(id), click: () => { p.url = panelViews.get(id).webContents.getURL(); push(); } },
      { type: 'separator' },
      { label: 'Remove Panel', danger: true, click: () => commands.removePanel(id) },
    ], { rect });
  };
  hooks.panelViewsFront = () => { for (const v of panelViews.values()) { api.win().contentView.removeChildView(v); api.win().contentView.addChildView(v); } };

  // ───────────────────────── game detection ─────────────────────────
  let watcher = null, gaming = false, fullCount = 0;
  const NOT_GAMES = /^(aura|electron|explorer|chrome|msedge|firefox|brave|opera|vivaldi|vlc|mpc-hc64|mpc-be64|potplayermini64|video\.ui|applicationframehost|powerpnt|lockapp|searchhost|startmenuexperiencehost|shellexperiencehost|textinputhost|obs64|discord)$/i;
  const GAMEWATCH = `
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public class AuraFG {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
  [DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cb; public RECT mon; public RECT work; public uint flags; }
}
"@
while ($true) {
  $h = [AuraFG]::GetForegroundWindow(); $p = 0; [void][AuraFG]::GetWindowThreadProcessId($h, [ref]$p)
  $r = New-Object AuraFG+RECT; [void][AuraFG]::GetWindowRect($h, [ref]$r)
  $mi = New-Object AuraFG+MONITORINFO; $mi.cb = 40; [void][AuraFG]::GetMonitorInfo([AuraFG]::MonitorFromWindow($h, 2), [ref]$mi)
  $sb = New-Object System.Text.StringBuilder 64; [void][AuraFG]::GetClassName($h, $sb, 64)
  $full = [int]($r.L -le $mi.mon.L -and $r.T -le $mi.mon.T -and $r.R -ge $mi.mon.R -and $r.B -ge $mi.mon.B)
  $n = ''; try { $n = (Get-Process -Id $p -ErrorAction Stop).ProcessName } catch {}
  [Console]::Out.WriteLine("$n|$full|$($sb.ToString())"); [Console]::Out.Flush()
  if (-not (Get-Process -Id $env:AURA_PID -ErrorAction SilentlyContinue)) { exit }
  Start-Sleep -Seconds 4
}`;

  // A tiny native helper (about 5 MB) replaces PowerShell (about 80 MB). It is
  // compiled once with the C# compiler that ships with Windows.
  const GAMEWATCH_CS = `using System; using System.Diagnostics; using System.Runtime.InteropServices; using System.Text; using System.Threading;
class W {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MI i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [StructLayout(LayoutKind.Sequential)] struct R { public int L, T, Ri, B; }
  [StructLayout(LayoutKind.Sequential)] struct MI { public int cb; public R mon; public R work; public uint flags; }
  static void Main(string[] a) {
    int parent = int.Parse(a[0]);
    while (true) {
      try { Process.GetProcessById(parent); } catch { return; }
      IntPtr h = GetForegroundWindow(); uint pid; GetWindowThreadProcessId(h, out pid);
      R r; GetWindowRect(h, out r); MI mi = new MI(); mi.cb = 40; GetMonitorInfo(MonitorFromWindow(h, 2), ref mi);
      StringBuilder sb = new StringBuilder(64); GetClassName(h, sb, 64);
      bool captioned = (GetWindowLong(h, -16) & 0x00C00000) == 0x00C00000;
      int full = (!captioned && r.L <= mi.mon.L && r.T <= mi.mon.T && r.Ri >= mi.mon.Ri && r.B >= mi.mon.B) ? 1 : 0;
      string n = ""; try { n = Process.GetProcessById((int)pid).ProcessName; } catch {}
      Console.WriteLine(n + "|" + full + "|" + sb); Console.Out.Flush();
      Thread.Sleep(3000);
    }
  }
}`;
  function gamewatchExe() {
    const exe = path.join(USER_DATA, 'gamewatch-2.exe');
    for (const old of ['gamewatch-1.exe', 'gamewatch.ps1']) { try { fs.unlinkSync(path.join(USER_DATA, old)); } catch {} }
    if (fs.existsSync(exe)) return exe;
    const csc = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
    if (!fs.existsSync(csc)) return null;
    const src = path.join(USER_DATA, 'gamewatch.cs');
    try {
      fs.writeFileSync(src, GAMEWATCH_CS);
      require('child_process').execFileSync(csc, ['/nologo', '/optimize+', '/target:exe', '/platform:anycpu', '/out:' + exe, src], { windowsHide: true, timeout: 30000, stdio: 'ignore' });
      fs.unlinkSync(src);
      return fs.existsSync(exe) ? exe : null;
    } catch { return null; }
  }
  function setGaming(on, name = '') {
    if (on === gaming) return;
    gaming = on;
    api.setPriority(on, !on);
    if (on) {
      api.sweep({ aggressive: true });
      if (S.settings.gamePauseMedia) for (const [id, r] of rt) if (r.view && r.audible && !r.pip) { r.view.webContents.executeJavaScript(`document.querySelectorAll('video,audio').forEach(m => m.pause())`, true).catch(() => {}); }
      ui('toast', { text: `Game mode on for ${name || 'your game'}: Aura is staying out of the way` });
    }
    push();
  }
  function startGameWatch() {
    if (watcher || !S.settings.gameMode || !S.settings.gameDetect || process.platform !== 'win32') return;
    const exe = gamewatchExe();
    if (exe) watcher = spawn(exe, [String(process.pid)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    else {
      const file = path.join(USER_DATA, 'gamewatch.ps1');
      try { fs.writeFileSync(file, GAMEWATCH); } catch { return; }
      watcher = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, AURA_PID: String(process.pid) } });
    }
    let buf = '';
    watcher.stdout.on('data', d => {
      buf += d; const lines = buf.split(/\r?\n/); buf = lines.pop();
      for (const line of lines) {
        const [name, full, cls] = line.split('|');
        const game = full === '1' && name && !NOT_GAMES.test(name) && !/^(Progman|WorkerW|Shell_TrayWnd|Chrome_WidgetWin_\d|ApplicationFrameWindow|MozillaWindowClass)$/.test(cls);
        fullCount = game ? fullCount + 1 : 0;
        if (fullCount >= 2) setGaming(true, name);
        else if (!game && gaming) setGaming(false);
      }
    });
    watcher.on('exit', () => { watcher = null; });
  }
  function stopGameWatch() { if (watcher) { watcher.kill(); watcher = null; } if (gaming) setGaming(false); }
  let watchStop = null, watchStart = null;
  hooks.onBlur = () => { clearTimeout(watchStop); clearTimeout(watchStart); watchStart = setTimeout(startGameWatch, 4000); };
  hooks.onFocus = () => { clearTimeout(watchStart); if (gaming) setGaming(false); api.setPriority(false, true); clearTimeout(watchStop); watchStop = setTimeout(() => { if (watcher) { watcher.kill(); watcher = null; } }, 30000); };
  hooks.settingChanged = key => {
    if (key === 'gameMode' || key === 'gameDetect') { stopGameWatch(); if (!api.win()?.isFocused()) startGameWatch(); }
    if (/^dns/.test(key)) applyDns();
    if (key === 'customFilters') hooks.applyCustomFilters();
    if (key === 'filterLists') loadFilterLists();
  };
  commands.resources = () => {
    const m = app.getAppMetrics();
    const cores = Math.max(1, os.cpus().length);
    // privateBytes matches Windows Task Manager (avoids double-counting shared DLLs across every process).
    const mem = Math.round(m.reduce((a, x) => a + (x.memory?.privateBytes || x.memory?.workingSetSize || 0), 0) / 1024);
    const cpu = m.reduce((a, x) => a + (x.cpu?.percentCPUUsage || 0), 0) / cores;
    return { mem, cpu: Math.round(cpu * 10) / 10, processes: m.length, gaming };
  };
  hooks.resourceLine = () => { const r = commands.resources(); return `Aura is using ${r.mem.toLocaleString()} MB · ${r.cpu}% CPU${gaming ? ' · Game mode' : ''}`; };

  // ───────────────────────── reading list ─────────────────────────
  const READ_DIR = path.join(USER_DATA, 'reading');
  commands.readingAdd = async () => {
    const t = T(activeTabId());
    if (!t?.url || !/^https?:/.test(t.url)) return toast('Open a page to save it');
    if (S.readingList.some(x => x.url === t.url)) return toast('Already in your Reading List');
    const item = { id: 'r-' + uid(), url: t.url, title: t.title || hostOf(t.url), fav: t.favicon, added: Date.now(), read: false, offline: false };
    S.readingList.unshift(item); push();
    const a = await api.readerArticle().catch(() => null);
    if (a?.content) {
      try { fs.mkdirSync(READ_DIR, { recursive: true }); fs.writeFileSync(path.join(READ_DIR, item.id + '.json'), JSON.stringify(a)); item.offline = true; } catch {}
    }
    push();
    toast(item.offline ? 'Saved to Reading List, available offline' : 'Saved to Reading List');
  };
  commands.readingOpen = id => {
    const it = S.readingList.find(x => x.id === id);
    if (!it) return null;
    it.read = true; push();
    try { return JSON.parse(fs.readFileSync(path.join(READ_DIR, id + '.json'), 'utf8')); } catch { return null; }
  };
  commands.readingUpdate = (id, patch) => { const it = S.readingList.find(x => x.id === id); if (it) Object.assign(it, patch); push(); };
  commands.readingRemove = id => { S.readingList = S.readingList.filter(x => x.id !== id); try { fs.unlinkSync(path.join(READ_DIR, id + '.json')); } catch {} push(); };

  // ───────────────────────── tab search ─────────────────────────
  commands.allTabs = () => {
    const out = [];
    for (const sp of S.spaces) {
      const ids = [...sp.pinned, ...sp.folders.flatMap(f => f.tabs), ...sp.tabs];
      for (const id of ids) { const t = T(id); if (t) out.push({ id, title: t.title || (t.url ? hostOf(t.url) : 'New Tab'), url: t.url, favicon: t.favicon, space: sp.name, spaceColor: sp.color, asleep: !rt.get(id)?.view, active: id === activeTabId() }); }
    }
    return out;
  };

  // ───────────────────────── bookmarks: folders ─────────────────────────
  commands.updateBookmark = (id, patch) => { const b = S.bookmarks.find(x => x.id === id); if (b) Object.assign(b, patch); push(); };
  commands.bookmarkFolders = () => [...new Set(S.bookmarks.map(b => b.folder).filter(Boolean))];
  commands.bmFolderMenu = (folder, rect) => {
    const items = S.bookmarks.filter(b => b.folder === folder);
    popup([
      ...items.map(b => ({ label: b.title || hostOf(b.url), click: () => createTab({ url: b.url }) })),
      ...(items.length ? [{ type: 'separator' }, { label: `Open All (${items.length})`, click: () => items.forEach((b, i) => createTab({ url: b.url, active: i === 0 })) }] : [{ label: 'Empty', info: true }]),
    ], { rect });
  };
  commands.bookmarkMenu = (id, rect) => {
    const b = S.bookmarks.find(x => x.id === id);
    if (!b) return;
    const folders = commands.bookmarkFolders();
    popup([
      { label: 'Open in New Tab', click: () => createTab({ url: b.url }) },
      { label: 'Open in Private Tab', click: () => createTab({ url: b.url, priv: true }) },
      { type: 'separator' },
      { label: 'Rename…', click: () => ui('prompt', { kind: 'renameBookmark', id, title: 'Rename Bookmark', value: b.title }) },
      { label: 'Move to Folder', submenu: [
        { label: 'Bookmarks Bar', type: 'radio', checked: !b.folder, click: () => commands.updateBookmark(id, { folder: '' }) },
        ...folders.map(f => ({ label: f, type: 'radio', checked: b.folder === f, click: () => commands.updateBookmark(id, { folder: f }) })),
        { type: 'separator' },
        { label: 'New Folder…', click: () => ui('prompt', { kind: 'bookmarkFolder', id, title: 'New Folder', placeholder: 'Folder name' }) },
      ] },
      { label: 'Copy Address', click: () => clipboard.writeText(b.url) },
      { type: 'separator' },
      { label: 'Delete', danger: true, click: () => { S.bookmarks = S.bookmarks.filter(x => x.id !== id); push(); } },
    ], { rect });
  };

  // ───────────────────────── passwords (Windows Hello) ─────────────────────────
  const PW_FILE = path.join(USER_DATA, 'logins.json');
  let logins = [];
  try { logins = JSON.parse(fs.readFileSync(PW_FILE, 'utf8')); } catch {}
  const saveLogins = () => { try { fs.writeFileSync(PW_FILE + '.tmp', JSON.stringify(logins)); fs.renameSync(PW_FILE + '.tmp', PW_FILE); } catch {} };
  const enc = s => safeStorage.encryptString(s).toString('base64');
  const dec = s => safeStorage.decryptString(Buffer.from(s, 'base64'));
  const pwAvailable = new Map(), pwFrames = new Map(), pending = new Map();
  let helloUntil = 0;
  const HELLO = (msg) => `
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$m = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' } | Select-Object -First 1
$null = [Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType = WindowsRuntime]
${msg ? `$op = [Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync('${msg.replace(/'/g, "''")}')
$t = $m.MakeGenericMethod([Windows.Security.Credentials.UI.UserConsentVerificationResult]).Invoke($null, @($op))`
    : `$op = [Windows.Security.Credentials.UI.UserConsentVerifier]::CheckAvailabilityAsync()
$t = $m.MakeGenericMethod([Windows.Security.Credentials.UI.UserConsentVerifierAvailability]).Invoke($null, @($op))`}
$t.Wait(); [Console]::Out.Write($t.Result)`;
  const runPs = script => new Promise(res => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 120000 }, (err, out) => res(String(out || '').trim())));
  let helloStatus = null;
  commands.helloStatus = async () => (helloStatus ||= await runPs(HELLO(null)) || 'Unknown');
  async function verify(reason) {
    if (!S.settings.pwRequireHello || Date.now() < helloUntil) return true;
    const avail = await commands.helloStatus();
    if (avail === 'Available') {
      api.win().focus();
      const r = await runPs(HELLO(reason));
      if (r === 'Verified') { helloUntil = Date.now() + 5 * 60000; return true; }
      return false;
    }
    // No Windows Hello on this PC: ask in a Windows dialog instead.
    const { response } = await dialog.showMessageBox(api.win(), { type: 'question', buttons: ['Cancel', 'Continue'], defaultId: 1, cancelId: 0, message: reason, detail: 'Set up Windows Hello (a PIN, face or fingerprint) in Windows Settings to protect your passwords.' });
    if (response === 1) helloUntil = Date.now() + 2 * 60000;
    return response === 1;
  }
  const originOf = frame => { try { return new URL(frame.url).origin; } catch { return ''; } };
  const forOrigin = o => logins.filter(l => l.origin === o);
  ipcMain.on('aura:pw-form', e => {
    if (!S.settings.passwords) return;
    const id = api.tabOfWc(e.sender);
    const o = originOf(e.senderFrame);
    if (!id || !o) return;
    pwFrames.set(id, e.senderFrame);
    pwAvailable.set(id, forOrigin(o).length);
    push();
  });
  ipcMain.on('aura:pw-focus', (e, rect) => {
    if (!S.settings.passwords) return;
    const id = api.tabOfWc(e.sender);
    const o = originOf(e.senderFrame);
    if (!id || id !== activeTabId() || e.senderFrame !== e.sender.mainFrame || !forOrigin(o).length) return;
    pwFrames.set(id, e.senderFrame);
    const vb = rt.get(id)?.view?.getBounds();
    if (!vb) return;
    commands.pwMenu({ x: vb.x + rect.x, y: vb.y + rect.y - 4, width: Math.min(rect.w, 280), height: 0 }, true);
  });
  ipcMain.on('aura:pw-captured', (e, { username, password }) => {
    if (!S.settings.passwords || !password || password.length > 512) return;
    const id = api.tabOfWc(e.sender);
    const t = T(id);
    const o = originOf(e.senderFrame);
    if (!t || t.private || !/^https?:/.test(o)) return;
    const host = new URL(o).hostname;
    if (S.settings.pwNever.includes(host)) return;
    const same = logins.find(l => l.origin === o && l.username === username);
    if (same) { try { if (dec(same.password) === password) { same.used = Date.now(); saveLogins(); return; } } catch {} }
    const key = 'pw-' + uid();
    pending.set(key, { origin: o, username, password: enc(password), host });
    setTimeout(() => pending.delete(key), 5 * 60000);
    ui('pwSave', { key, host, username, update: !!same });
  });
  commands.pwSaveReply = (key, answer) => {
    const p = pending.get(key);
    pending.delete(key);
    if (!p) return;
    if (answer === 'never') { S.settings.pwNever = [...new Set([...S.settings.pwNever, p.host])]; push(); return; }
    if (answer !== 'save') return;
    const same = logins.find(l => l.origin === p.origin && l.username === p.username);
    if (same) { same.password = p.password; same.used = Date.now(); }
    else logins.push({ id: 'l-' + uid(), origin: p.origin, username: p.username, password: p.password, created: Date.now(), used: Date.now() });
    saveLogins();
    for (const [tid, f] of pwFrames) { try { if (originOf(f) === p.origin) pwAvailable.set(tid, forOrigin(p.origin).length); } catch {} }
    toast('Password saved, protected by Windows');
    push();
  };
  async function fill(id, login) {
    const frame = pwFrames.get(id);
    if (!frame || originOf(frame) !== login.origin) return toast('Click into the sign-in form first');
    if (!(await verify(`Fill your password for ${new URL(login.origin).hostname}`))) return;
    try { frame.send('aura:pw-fill', { username: login.username, password: dec(login.password) }); login.used = Date.now(); saveLogins(); } catch {}
  }
  commands.pwMenu = (rect, fromField = false) => {
    const id = activeTabId();
    const frame = pwFrames.get(id);
    const o = frame ? originOf(frame) : '';
    const list = forOrigin(o).sort((a, b) => (b.used || 0) - (a.used || 0));
    popup([
      { header: true, label: o ? new URL(o).hostname : 'Passwords' },
      ...list.map(l => ({ icon: 'key', label: l.username || '(no username)', sub: '••••••••', click: () => fill(id, l) })),
      ...(list.length ? [] : [{ label: 'No saved passwords for this site', info: true }]),
      { type: 'separator' },
      { icon: 'gear', label: 'Manage Passwords', click: () => ui('settings', { section: 'passwords' }) },
    ], { rect, wide: !fromField });
  };
  commands.pwGenerate = () => {
    const chars = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789-_.!?';
    let pw = '';
    for (const b of crypto.randomBytes(20)) pw += chars[b % chars.length];
    return pw.replace(/(.{5})(?!$)/g, '$1-').slice(0, 23);
  };
  hooks.pageMenuItems = (id, wc, p) => {
    const items = [];
    if (p.isEditable && p.formControlType === 'input-password' && S.settings.passwords) {
      items.push({ label: 'Suggest Strong Password', click: () => { const pw = commands.pwGenerate(); p.frame?.send('aura:pw-generate', pw); clipboard.writeText(pw); toast('Strong password filled and copied. Aura will offer to save it.'); } });
      if (forOrigin(originOf(p.frame || wc.mainFrame)).length) items.push({ label: 'Fill Saved Password…', click: () => { pwFrames.set(id, p.frame || wc.mainFrame); commands.pwMenu({ x: 0, y: 0, width: 0, height: 0 }); } });
    }
    if (!p.isEditable) items.push({ label: 'Hide Element…', click: () => commands.pickElement() });
    return items;
  };
  commands.passwords = async (reveal = false) => {
    if (reveal && !(await verify('Show your saved passwords'))) return null;
    return logins.map(l => ({ id: l.id, origin: l.origin, host: (() => { try { return new URL(l.origin).hostname; } catch { return l.origin; } })(), username: l.username, created: l.created, used: l.used, password: reveal ? (() => { try { return dec(l.password); } catch { return ''; } })() : null }));
  };
  commands.pwCopy = async id => {
    const l = logins.find(x => x.id === id);
    if (!l || !(await verify('Copy a saved password'))) return false;
    clipboard.writeText(dec(l.password));
    // readText() is async in this Electron; comparing its Promise meant the password was never cleared.
    setTimeout(async () => { try { if (await clipboard.readText() === dec(l.password)) clipboard.clear(); } catch {} }, 30000);
    toast('Password copied. It clears from the clipboard in 30 seconds.');
    return true;
  };
  // Leaked and reused passwords. Each password is hashed (SHA-1) on this PC; only the first 5 characters
  // of the hash go to Have I Been Pwned, which answers with every leaked hash starting that way ("k-anonymity").
  // The match happens here, so neither the password nor its full hash ever leaves the PC. Runs only when asked.
  commands.pwLeakCheck = async () => {
    const crypto = require('crypto');
    const items = [];
    for (const l of logins) {
      try { const h = crypto.createHash('sha1').update(dec(l.password), 'utf8').digest('hex').toUpperCase(); items.push({ l, pre: h.slice(0, 5), suf: h.slice(5), h }); } catch {}
    }
    const found = new Map();
    try {
      for (const pre of new Set(items.map(i => i.pre))) {
        const r = await net.fetch('https://api.pwnedpasswords.com/range/' + pre, { headers: { 'Add-Padding': 'true' }, cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        for (const line of (await r.text()).split(/\r?\n/)) { const [suf, n] = line.trim().split(':'); if (+n > 0) found.set(pre + suf, +n); }
      }
    } catch { return { error: true }; }
    const host = l => { try { return new URL(l.origin).hostname; } catch { return l.origin; } };
    const seen = {};
    for (const i of items) seen[i.h] = (seen[i.h] || 0) + 1;
    const pick = i => ({ id: i.l.id, host: host(i.l), origin: i.l.origin, username: i.l.username || '' });
    return {
      checked: items.length, at: Date.now(),
      leaked: items.filter(i => found.has(i.h)).map(i => ({ ...pick(i), count: found.get(i.h) })),
      reused: items.filter(i => seen[i.h] > 1).map(pick),
    };
  };
  commands.pwDelete = id => { logins = logins.filter(l => l.id !== id); saveLogins(); push(); };
  commands.pwImport = async () => {
    const r = await dialog.showOpenDialog(api.win(), { title: 'Import passwords (CSV from Chrome, Edge, Brave or Bitwarden)', filters: [{ name: 'CSV', extensions: ['csv'] }], properties: ['openFile'] });
    if (r.canceled) return 0;
    const text = fs.readFileSync(r.filePaths[0], 'utf8');
    const rows = parseCsv(text);
    const head = rows.shift()?.map(h => h.toLowerCase().trim()) || [];
    const col = names => head.findIndex(h => names.includes(h));
    const cu = col(['url', 'login_uri', 'website']), cn = col(['username', 'login_username', 'user']), cp = col(['password', 'login_password']);
    if (cu < 0 || cp < 0) { toast('That file doesn’t look like a password export'); return 0; }
    let n = 0;
    for (const row of rows) {
      let o = ''; try { o = new URL(row[cu]).origin; } catch { continue; }
      if (!row[cp]) continue;
      const u = cn >= 0 ? row[cn] || '' : '';
      const same = logins.find(l => l.origin === o && l.username === u);
      if (same) same.password = enc(row[cp]); else logins.push({ id: 'l-' + uid(), origin: o, username: u, password: enc(row[cp]), created: Date.now(), used: 0 });
      n++;
    }
    saveLogins(); push();
    toast(`Imported ${n} passwords. Delete the CSV file now: it isn’t encrypted.`);
    return n;
  };
  function parseCsv(text) {
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += c;
    }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(r => r.some(Boolean));
  }

  return { hooks, commands };
};
