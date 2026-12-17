// Runs in every page frame, sandboxed: Alt+click to peek, real-input timestamps
// for the pop-up blocker, the fingerprint shield and password save/fill.
const { ipcRenderer, contextBridge } = require('electron');
// Aura's HTTPS-only warning page: its two buttons ask Aura to go back or open the site anyway.
if (location.protocol === 'file:' && /\/ui\/https-warning\.html$/.test(location.pathname)) {
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data) return;
    if (e.data.aura === 'allowHttp') ipcRenderer.send('aura:allowHttp');
    if (e.data.aura === 'warnBack') ipcRenderer.send('aura:warnBack');
  });
}

// ───────── fingerprint shield ─────────
// Sites can recognise you without cookies by reading canvas pixels, audio
// output and hardware details. Aura adds tiny noise that's stable per site and
// changes every time Aura starts, and gives everyone the same hardware answers.
try {
  const seed = ipcRenderer.sendSync('aura:fp', location.hostname);
  if (seed && contextBridge.executeInMainWorld) contextBridge.executeInMainWorld({ args: [seed], func: seed => {
    let s = seed >>> 0;
    const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
    const wrap = (obj, name, make) => { const orig = obj?.[name]; if (typeof orig !== 'function') return; obj[name] = new Proxy(orig, { apply: make(orig) }); };
    const noise = data => { const step = Math.max(4, (Math.floor(data.length / 4 / 600) || 1) * 4); for (let i = Math.floor(rnd() * step / 4) * 4; i < data.length; i += step) data[i] = data[i] ^ 1; return data; };
    const getCtx = HTMLCanvasElement.prototype.getContext;
    const copyNoisy = canvas => {
      const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height;
      const g = getCtx.call(c, '2d'); if (!g || !c.width || !c.height) return canvas;
      g.drawImage(canvas, 0, 0);
      const img = CanvasRenderingContext2D.prototype.getImageData.call(g, 0, 0, c.width, c.height);
      noise(img.data); g.putImageData(img, 0, 0); return c;
    };
    wrap(CanvasRenderingContext2D.prototype, 'getImageData', orig => (fn, self, args) => { const r = Reflect.apply(orig, self, args); noise(r.data); return r; });
    wrap(HTMLCanvasElement.prototype, 'toDataURL', orig => (fn, self, args) => Reflect.apply(orig, copyNoisy(self), args));
    wrap(HTMLCanvasElement.prototype, 'toBlob', orig => (fn, self, args) => Reflect.apply(orig, copyNoisy(self), args));
    for (const proto of [window.WebGLRenderingContext?.prototype, window.WebGL2RenderingContext?.prototype]) {
      wrap(proto, 'getParameter', orig => (fn, self, args) => args[0] === 37445 ? 'Google Inc.' : args[0] === 37446 ? 'ANGLE (Generic, Direct3D11)' : Reflect.apply(orig, self, args));
    }
    const seen = new WeakSet();
    wrap(window.AudioBuffer?.prototype, 'getChannelData', orig => (fn, self, args) => {
      const d = Reflect.apply(orig, self, args);
      if (!seen.has(d)) { seen.add(d); for (let i = 0; i < d.length; i += 97) d[i] += (rnd() - 0.5) * 1e-7; }
      return d;
    });
    const fixed = (obj, prop, value) => { try { Object.defineProperty(obj, prop, { get: new Proxy(Object.getOwnPropertyDescriptor(obj, prop)?.get || (() => value), { apply: () => value }), configurable: true }); } catch {} };
    fixed(Navigator.prototype, 'hardwareConcurrency', 8);
    if ('deviceMemory' in Navigator.prototype) fixed(Navigator.prototype, 'deviceMemory', 8);
  } });
} catch {}

// ───────── "real Chrome" identity ─────────
// Aura already sends a clean Chrome User-Agent and Sec-CH-UA headers, but the
// JavaScript navigator.userAgentData still lists only "Chromium" — not "Google
// Chrome". Google's sign-in reads that API directly and refuses with "this
// browser may not be secure". Add the Google Chrome brand so pages see a normal
// Chrome. (Values are derived from the UA Aura already presents.)
try {
  if (contextBridge.executeInMainWorld) contextBridge.executeInMainWorld({ func: () => {
    try {
      const proto = Object.getPrototypeOf(navigator);
      const desc = Object.getOwnPropertyDescriptor(proto, 'userAgentData');
      const probe = navigator.userAgentData;
      if (!desc || !desc.get || !probe || !Array.isArray(probe.brands)) return;
      if (probe.brands.some(b => b.brand === 'Google Chrome')) return;        // already real Chrome
      let major = (probe.brands.find(b => /Chromium/i.test(b.brand)) || {}).version;
      if (!major) { const m = /Chrome\/(\d+)/.exec(navigator.userAgent); major = m && m[1]; }
      if (!major) return;
      const grease = probe.brands.find(b => !/Chromium/i.test(b.brand)) || { brand: 'Not/A)Brand', version: '8' };
      const brands = () => [
        { brand: grease.brand, version: grease.version },
        { brand: 'Chromium', version: major },
        { brand: 'Google Chrome', version: major },
      ];
      const full = (/(Chrome\/)(\d+\.\d+\.\d+\.\d+)/.exec(navigator.userAgent) || [])[2] || (major + '.0.0.0');
      const fullList = () => [
        { brand: grease.brand, version: grease.version + '.0.0.0' },
        { brand: 'Chromium', version: full },
        { brand: 'Google Chrome', version: full },
      ];
      // navigator.userAgentData returns a fresh object each read, so patch the
      // prototype getter to hand back a proxy that reports the Google Chrome brand.
      let cached = null;
      Object.defineProperty(proto, 'userAgentData', {
        configurable: true, enumerable: desc.enumerable,
        get() {
          const real = desc.get.call(this);
          if (!real) return real;
          if (!cached) cached = new Proxy(real, {
            get(t, p, r) {
              if (p === 'brands') return brands();
              if (p === 'toJSON') return () => ({ brands: brands(), mobile: t.mobile, platform: t.platform });
              if (p === 'getHighEntropyValues') return hints => t.getHighEntropyValues(hints).then(res => {
                try {
                  if ('brands' in res) res.brands = brands();
                  if ('fullVersionList' in res) res.fullVersionList = fullList();
                  if ('uaFullVersion' in res) res.uaFullVersion = full;
                } catch {}
                return res;
              });
              const v = Reflect.get(t, p, t);
              return typeof v === 'function' ? v.bind(t) : v;
            },
          });
          return cached;
        },
      });
    } catch {}
  } });
} catch {}

// ───────── peek & pop-up blocker ─────────
window.addEventListener('click', e => {
  if (!e.altKey || e.button !== 0 || e.ctrlKey || e.shiftKey) return;
  const a = e.target && e.target.closest && e.target.closest('a[href]');
  if (!a || !/^https?:/.test(a.href)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  ipcRenderer.send('aura:link', 'peek', a.href);
}, true);

let last = 0;
const mark = e => { if (e.isTrusted && Date.now() - last > 250) { last = Date.now(); ipcRenderer.send('aura:gesture'); } };
['mousedown', 'keydown', 'pointerup', 'touchend'].forEach(t => window.addEventListener(t, mark, true));

// ───────── passwords ─────────
const isPw = el => el instanceof HTMLInputElement && el.type === 'password';
const visible = el => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
const textLike = el => el instanceof HTMLInputElement && /^(text|email|tel|)$/.test(el.type) && visible(el);
function userFieldFor(pw) {
  const scope = pw.form || document;
  const inputs = [...scope.querySelectorAll('input')].filter(textLike);
  const before = inputs.filter(i => i.compareDocumentPosition(pw) & Node.DOCUMENT_POSITION_FOLLOWING);
  return before[before.length - 1] || inputs.find(i => /user|mail|login/i.test(i.name + i.id + i.autocomplete)) || null;
}
let lastSent = '';
function capture(pw) {
  if (!pw || !pw.value) return;
  const u = userFieldFor(pw);
  const key = (u ? u.value : '') + '\u0000' + pw.value;
  if (key === lastSent) return;
  lastSent = key;
  ipcRenderer.send('aura:pw-captured', { username: u ? u.value : '', password: pw.value });
}
document.addEventListener('submit', e => { const pw = e.target.querySelector && e.target.querySelector('input[type=password]'); if (pw) capture(pw); }, true);
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('button, input[type=submit], [role=button]');
  if (!b) return;
  const scope = b.form || b.closest('form') || document;
  const pw = [...scope.querySelectorAll('input[type=password]')].find(p => p.value);
  if (pw) setTimeout(() => capture(pw), 0);
}, true);
document.addEventListener('keydown', e => { if (e.key === 'Enter' && isPw(e.target)) capture(e.target); }, true);

let announced = false;
const scan = () => { if (!announced && document.querySelector('input[type=password]')) { announced = true; ipcRenderer.send('aura:pw-form'); obs && obs.disconnect(); } };
let obs = null, scanTimer = null;
document.addEventListener('DOMContentLoaded', () => {
  scan();
  if (announced) return;
  obs = new MutationObserver(() => { if (!scanTimer) scanTimer = setTimeout(() => { scanTimer = null; scan(); }, 400); });
  obs.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(() => obs && obs.disconnect(), 30000);
});
let offered = new WeakSet();
document.addEventListener('focusin', e => {
  const el = e.target;
  if (!(el instanceof HTMLInputElement) || offered.has(el) || !announced) return;
  const login = isPw(el) || (textLike(el) && /user|mail|login|name|account/i.test(el.name + el.id + el.autocomplete));
  if (!login || el.value) return;
  offered.add(el);
  const r = el.getBoundingClientRect();
  ipcRenderer.send('aura:pw-focus', { x: r.left, y: r.bottom + 4, w: r.width });
}, true);

const setValue = (el, v) => {
  if (!el) return;
  el.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
};
ipcRenderer.on('aura:pw-fill', (_e, { username, password }) => {
  const active = document.activeElement;
  const pw = isPw(active) ? active : [...document.querySelectorAll('input[type=password]')].find(visible);
  if (!pw) return;
  const u = userFieldFor(pw);
  if (u && username) setValue(u, username);
  setValue(pw, password);
});
ipcRenderer.on('aura:pw-generate', (_e, password) => {
  const active = document.activeElement;
  const scope = (isPw(active) && active.form) || document;
  const fields = [...scope.querySelectorAll('input[type=password]')].filter(f => visible(f) && (f === active || !f.value));
  fields.forEach(f => setValue(f, password));
});

// ───────── pop-out button on videos (like Edge) ─────────
// Point at a playing video and a "Pop out" button appears; it floats the video in its own small window.
try {
  if (ipcRenderer.sendSync('aura:pipButton')) {
    let host = null, btn = null, cur = null, hideT = 0, raf = 0;
    const hide = () => { if (btn) btn.classList.remove('on'); };
    const make = () => {
      host = document.createElement('aura-pip');
      host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;top:0;left:0;width:0;height:0;';
      const root = host.attachShadow({ mode: 'closed' });
      root.innerHTML = '<style>button{all:initial;position:fixed;translate:-50% 0;display:flex;align-items:center;gap:7px;height:32px;padding:0 14px 0 11px;border-radius:16px;'
        + 'background:rgba(28,28,30,.84);color:#fff;font:600 12.5px "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;cursor:pointer;white-space:nowrap;'
        + 'box-shadow:0 4px 16px rgba(0,0,0,.35),inset 0 0 0 1px rgba(255,255,255,.16);backdrop-filter:blur(12px);opacity:0;transform:translateY(-4px);'
        + 'transition:opacity .15s,transform .15s;pointer-events:none}button.on{opacity:1;transform:none;pointer-events:auto}button:hover{background:rgba(48,48,52,.94)}'
        + 'button:focus-visible{outline:2px solid #9cc9f5;outline-offset:2px}svg{width:16px;height:16px;flex:none}</style>'
        + '<button type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
        + '<rect x="2" y="4" width="20" height="16" rx="2.5"/><rect x="11.5" y="11" width="8" height="6" rx="1.2" fill="currentColor" stroke="none"/></svg><span>Pop out</span></button>';
      btn = root.querySelector('button');
      const stop = e => { e.stopPropagation(); };
      btn.addEventListener('pointerdown', stop, true);
      btn.addEventListener('mousedown', stop, true);
      btn.addEventListener('click', async e => {
        e.stopPropagation(); e.preventDefault();
        const v = cur;
        if (!v) return;
        try {
          if (document.pictureInPictureElement === v) await document.exitPictureInPicture();
          else {
            const wasPlaying = !v.paused;
            await v.requestPictureInPicture();
            // Some players treat the click as pause; keep a playing video playing.
            for (const ms of [0, 250, 600]) setTimeout(() => { if (wasPlaying && v.paused) v.play().catch(() => {}); }, ms);
          }
        } catch {}
        hide();
      }, true);
      btn.addEventListener('mouseleave', () => { clearTimeout(hideT); hideT = setTimeout(hide, 1200); });
      (document.documentElement || document.body).appendChild(host);
    };
    const find = (x, y) => {
      for (const v of document.querySelectorAll('video')) {
        if (v.disablePictureInPicture || !v.videoWidth) continue;
        const r = v.getBoundingClientRect();
        if (r.width < 240 || r.height < 135) continue;
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return [v, r];
      }
      return null;
    };
    addEventListener('pointermove', e => {
      if (raf || e.pointerType === 'touch') return;
      const x = e.clientX, y = e.clientY;
      raf = setTimeout(() => {
        raf = 0;
        if (document.fullscreenElement) return hide();
        const hit = find(x, y);
        if (!hit) { if (!(btn && btn.matches(':hover'))) hide(); return; }
        if (!host || !host.isConnected) make();
        cur = hit[0];
        const r = hit[1];
        btn.querySelector('span').textContent = document.pictureInPictureElement === cur ? 'Back to tab' : 'Pop out';
        btn.style.left = Math.round(r.left + r.width / 2) + 'px';
        btn.style.top = Math.round(Math.max(r.top, 0) + 12) + 'px';
        btn.classList.add('on');
        clearTimeout(hideT);
        hideT = setTimeout(() => { if (!btn.matches(':hover')) hide(); }, 2500);
      }, 30);
    }, { passive: true, capture: true });
    addEventListener('scroll', hide, { passive: true, capture: true });
  }
} catch {}
// Tell Aura when a video floats or docks, so the tab isn't put to sleep while it plays.
addEventListener('enterpictureinpicture', () => ipcRenderer.send('aura:pip', true), true);
addEventListener('leavepictureinpicture', () => ipcRenderer.send('aura:pip', false), true);
