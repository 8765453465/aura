// Aura tools: HTTPS-only mode, tab groups and duplicates, screenshots with notes, "Open with".
const path = require('path');
const fs = require('fs');
const { app, ipcMain, clipboard, ClipboardItem, nativeImage, dialog } = require('electron');
const { spawn } = require('child_process');

module.exports = function tools(api) {
  const { S, T, ui, toast, push, hostOf, activeTabId, rt, closeTab, moveTab, activeSpace, space, addFolder } = api;
  const tr = s => api.tr()(s);
  const hooks = {}, commands = {};

  // ───────────────────────── HTTPS-only mode ─────────────────────────
  // Every site is opened over HTTPS. If a site has no secure version, a warning page says so
  // and the person decides. Addresses on this PC or the local network are left alone.
  const LOCAL = h => !h || !h.includes('.') || h === 'localhost' || /\.(localhost|local|lan|home\.arpa|internal|test)$/i.test(h)
    || /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || /^\[?(::1|f[cd][0-9a-f]{2}:)/i.test(h);
  const allowHttp = new Set();          // hosts allowed over HTTP until Aura closes
  const pending = new Map();            // wcId -> { http, https } while an upgraded page loads
  const warned = new Map();             // wcId -> http address shown on the warning page
  const WARN = path.join(__dirname, 'ui', 'https-warning.html');
  const warnUrlPrefix = require('url').pathToFileURL(WARN).href;

  function upgrade(wc, url) {
    let u;
    try { u = new URL(url); } catch { return; }
    if (u.protocol !== 'http:' || LOCAL(u.hostname) || allowHttp.has(u.hostname)) return;
    u.protocol = 'https:';
    pending.set(wc.id, { http: url, https: u.href, host: u.hostname });
    // Replaces the plain-HTTP navigation before anything is sent.
    setImmediate(() => { if (!wc.isDestroyed()) wc.loadURL(u.href).catch(() => {}); });
  }
  function showWarning(wc, http, reason) {
    warned.set(wc.id, http);
    let host = http;
    try { host = new URL(http).hostname; } catch {}
    wc.loadFile(WARN, { query: {
      u: http, h: host, lang: api.tr().html || 'en',
      t: tr('This site doesn’t have a secure connection'),
      b: tr('{host} doesn’t support HTTPS. Anyone on your network could see or change what you send and receive here, including passwords.').replace('{host}', host),
      r: reason || '', back: tr('Go back'), go: tr('Continue to {host} (not secure)').replace('{host}', host),
      n: tr('HTTPS-only mode is on. You can turn it off in Settings › Privacy & Security.'),
    } }).catch(() => {});
  }
  hooks.wireTab = (id, wc) => {
    const onStart = d => {
      if (!S.settings.httpsOnly || !d.isMainFrame || d.isSameDocument) return;
      upgrade(wc, d.url);
    };
    wc.on('did-start-navigation', onStart);
    wc.on('did-redirect-navigation', onStart);
    wc.on('did-navigate', (e, url, code) => {
      const p = pending.get(wc.id);
      if (p && code > 0 && url.startsWith('https:')) pending.delete(wc.id);
    });
    wc.on('did-fail-load', (e, code, desc, url, isMain) => {
      if (!isMain || code === -3) return;            // -3: replaced by another navigation
      const p = pending.get(wc.id);
      if (!p) return;
      pending.delete(wc.id);
      showWarning(wc, p.http, desc);
    });
    wc.once('destroyed', () => { pending.delete(wc.id); warned.delete(wc.id); });
  };
  // The warning page is not a real address: the tab shows the site it is about, and history skips it.
  hooks.displayUrl = (url, wc) => url.startsWith(warnUrlPrefix) ? (warned.get(wc.id) || url) : null;
  ipcMain.on('aura:allowHttp', e => {
    const http = warned.get(e.sender.id);
    if (!http || !e.senderFrame?.url?.startsWith(warnUrlPrefix)) return;
    try { allowHttp.add(new URL(http).hostname); } catch { return; }
    e.sender.loadURL(http).catch(() => {});
  });
  ipcMain.on('aura:warnBack', e => {
    if (!e.senderFrame?.url?.startsWith(warnUrlPrefix)) return;
    // Step back past the failed https:// attempt and this page, to the last page from another site.
    const h = e.sender.navigationHistory;
    let host = '';
    try { host = new URL(e.senderFrame.url).searchParams.get('h') || ''; } catch {}
    const entries = h.getAllEntries();
    for (let i = h.getActiveIndex() - 1; i >= 0; i--) {
      const u = entries[i]?.url || '';
      if (u.startsWith(warnUrlPrefix)) continue;
      let eh = ''; try { eh = new URL(u).hostname; } catch {}
      if (host && eh === host) continue;
      return h.goToIndex(i);
    }
    // Nothing earlier in this tab: show the new tab page instead of a blank one.
    const tid = api.tabOfWc(e.sender);
    if (tid) api.blankTab(tid); else e.sender.loadURL('about:blank').catch(() => {});
  });

  // ───────────────────────── tabs: duplicates and groups ─────────────────────────
  const norm = u => { try { const x = new URL(u); x.hash = ''; return (x.origin + x.pathname.replace(/\/$/, '') + x.search).toLowerCase(); } catch { return u; } };
  commands.closeDuplicates = () => {
    const sp = activeSpace();
    const ids = [...sp.tabs, ...sp.folders.flatMap(f => f.tabs)];
    const keep = new Map();
    for (const id of ids) {
      const t = T(id);
      if (!t?.url) continue;
      const k = norm(t.url), best = keep.get(k);
      const score = x => (x === sp.activeTabId ? Infinity : T(x)?.lastActive || 0);
      if (!best || score(id) > score(best)) keep.set(k, id);
    }
    const keepIds = new Set(keep.values());
    const close = ids.filter(id => T(id)?.url && !keepIds.has(id));
    close.forEach(id => closeTab(id));
    toast(close.length ? tr('Closed {n} duplicate tabs').replace('{n}', close.length) : tr('No duplicate tabs'));
    return close.length;
  };
  // Drop one tab onto another to put both in a group (a sidebar folder).
  commands.groupTabs = (dragId, targetId) => {
    const a = T(dragId), b = T(targetId);
    if (!a || !b || dragId === targetId) return;
    const sp = space(b.spaceId);
    const inFolder = sp.folders.find(f => f.tabs.includes(targetId));
    if (inFolder) {
      moveTab(dragId, { spaceId: sp.id, zone: 'folder', folderId: inFolder.id, index: inFolder.tabs.indexOf(targetId) + 1 });
      return inFolder.id;
    }
    const ha = hostOf(a.url).replace(/^www\./, ''), hb = hostOf(b.url).replace(/^www\./, '');
    // Name the group after the site: "youtube.com" → "Youtube", "bbc.co.uk" → "Bbc"; IPs and single names stay as they are.
    const siteName = h => {
      if (/^[\d.]+$|:/.test(h) || !h.includes('.')) return h;
      const p = h.split('.');
      const i = p.length >= 3 && p[p.length - 2].length <= 3 && p[p.length - 1].length <= 3 ? p.length - 3 : p.length - 2;
      return p[i].replace(/^./, c => c.toUpperCase());
    };
    const name = ha && ha === hb ? siteName(ha) : tr('Group');
    const fid = addFolder(name, { tabId: targetId });
    moveTab(dragId, { spaceId: sp.id, zone: 'folder', folderId: fid, index: 1 });
    push();
    return fid;
  };

  // ───────────────────────── screenshots with notes ─────────────────────────
  const shotDir = () => { const d = path.join(app.getPath('pictures'), 'Aura Captures'); fs.mkdirSync(d, { recursive: true }); return d; };
  const shotName = url => `${(hostOf(url) || 'page').replace(/[^\w.-]/g, '')} ${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.png`;
  commands.shotCapture = async (full = false) => {
    const wc = rt.get(activeTabId())?.view?.webContents;
    if (!wc) return null;
    let buf;
    if (full) {
      try {
        wc.debugger.attach('1.3');
        const m = await wc.debugger.sendCommand('Page.getLayoutMetrics');
        const size = m.cssContentSize || m.contentSize;
        const r = await wc.debugger.sendCommand('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true,
          clip: { x: 0, y: 0, width: Math.ceil(size.width), height: Math.min(Math.ceil(size.height), 12000), scale: 1 } });
        buf = Buffer.from(r.data, 'base64');
      } catch {} finally { try { wc.debugger.detach(); } catch {} }
    }
    if (!buf) buf = (await wc.capturePage()).toPNG();
    return { data: 'data:image/png;base64,' + buf.toString('base64'), url: wc.getURL(), full: !!full };
  };
  const fromData = d => nativeImage.createFromDataURL(String(d || ''));
  commands.shotCopy = async data => {
    const img = fromData(data); if (img.isEmpty()) return false;
    // This Electron has only the async, W3C-style clipboard: one item carrying a PNG.
    try { await clipboard.write([new ClipboardItem({ 'image/png': new Blob([img.toPNG()], { type: 'image/png' }) })]); }
    catch { return false; }
    toast('Copied to clipboard'); return true;
  };
  commands.shotSave = async (data, url) => {
    const img = fromData(data);
    if (img.isEmpty()) return null;
    const file = path.join(shotDir(), shotName(url));
    fs.writeFileSync(file, img.toPNG());
    toast('Screenshot saved', { label: 'Show', cmd: 'showFile', arg: file });
    return file;
  };
  commands.shotSaveAs = async (data, url) => {
    const img = fromData(data);
    if (img.isEmpty()) return null;
    const r = await dialog.showSaveDialog(api.win(), { defaultPath: path.join(shotDir(), shotName(url)), filters: [{ name: 'PNG', extensions: ['png'] }] });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, img.toPNG());
    toast('Screenshot saved', { label: 'Show', cmd: 'showFile', arg: r.filePath });
    return r.filePath;
  };
  // Opens the editor in the window; used by every "Capture Page" entry.
  hooks.capture = async (full = false) => {
    const shot = await commands.shotCapture(full);
    if (shot) ui('shot', shot);
  };

  // ───────────────────────── "Open with" for downloads ─────────────────────────
  hooks.openWith = file => {
    if (!file || !fs.existsSync(file)) return toast('That file was moved or deleted');
    // Windows' own "How do you want to open this file?" chooser.
    spawn('rundll32.exe', ['shell32.dll,OpenAs_RunDLL', file], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
  };

  return { hooks, commands };
};
