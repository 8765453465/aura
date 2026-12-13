// Runs in every page frame, sandboxed: Alt+click to peek, real-input timestamps
// for the pop-up blocker, the fingerprint shield and password save/fill.
const { ipcRenderer, contextBridge } = require('electron');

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
