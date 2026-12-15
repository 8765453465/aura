// Draws Aura's menus and dropdowns in a transparent layer above every page.
'use strict';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
const DOT = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5" fill="currentColor"/></svg>';
const CHEV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>';

const IC = {
  warn: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  download: '<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m9 15 2 2 4-4"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  list: '<path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M3 6h.01"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M8 6h13"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  unlock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
  volume: '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>',
  cookie: '<path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5"/><path d="M8.5 8.5v.01"/><path d="M16 15.5v.01"/><path d="M12 12v.01"/><path d="M11 17v.01"/><path d="M7 14v.01"/>',
  gear: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  open: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  zoom: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/><path d="M11 8v6"/><path d="M8 11h6"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  pin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  bell: '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  pushpin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  key: '<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/>',
  dots: '<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
  puzzle: '<path d="M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z"/>',
};
const svg = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${IC[n] || ''}</svg>`;
let stack = [];   // open menu elements, root first
let focus = null; // { level, index }

function accel(a) { return (a || '').replace(/CmdOrCtrl|CommandOrControl/g, 'Ctrl').replace(/\+/g, ' ').replace(/Plus/g, '+'); }

function build(items, level) {
  const el = document.createElement('div');
  el.className = 'menu';
  el.dataset.level = level;
  el.innerHTML = items.map((it, i) => {
    if (it.sep) return '<div class="sep"></div>';
    if (it.header) return `<div class="head"><span>${esc(it.label)}</span><button data-close>${svg('x')}</button></div>`;
    if (it.ext) return `<div class="item ext" data-i="${i}"><span class="eimg"><img src="${esc(it.img)}" alt="" data-fallback></span><span class="lbl">${esc(it.label)}</span>
      <button class="mini ${it.pinned ? 'on' : ''}" data-pin title="${it.pinned ? 'Unpin from toolbar' : 'Pin to toolbar'}">${svg('pushpin')}</button><button class="mini" data-more title="More">${svg('dots')}</button></div>`;
    if (it.info && it.sub) return `<div class="item info note"><span><b>${esc(it.label)}</b>${esc(it.sub)}</span></div>`;
    if (it.icon || it.toggle || it.sub) {
      const right = it.toggle ? `<span class="tg ${it.checked ? 'on' : ''}"></span>` : it.submenu ? `<span class="sub">${CHEV}</span>` : it.external ? `<span class="sub">${svg('open')}</span>` : '';
      return `<div class="item rich ${it.enabled === false ? 'dis' : ''} ${it.danger ? 'danger' : ''}" data-i="${i}"${it.key ? ` data-key="${esc(it.key)}"` : ''}>
        <span class="ico">${svg(it.icon)}</span><span class="two"><span class="lbl">${esc(it.label)}</span>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>${right}</div>`;
    }
    if (it.info) return `<div class="item info"><span class="lbl">${esc(it.label)}</span></div>`;
    const mark = it.checked ? (it.type === 'radio' ? DOT : CHECK) : '';
    return `<div class="item ${it.enabled === false ? 'dis' : ''} ${it.danger ? 'danger' : ''}" data-i="${i}">
      <span class="chk">${mark}</span>${it.swatch ? `<span class="sw" style="background:${esc(it.swatch)}"></span>` : ""}<span class="lbl">${esc(it.label)}</span>
      ${it.accel ? `<span class="acc">${esc(accel(it.accel))}</span>` : ''}${it.submenu ? `<span class="sub">${CHEV}</span>` : ''}</div>`;
  }).join('');
  el.querySelectorAll('img[data-fallback]').forEach(img => img.onerror = () => { img.outerHTML = svg('puzzle'); });
  el._items = items;
  return el;
}

let backdrop = null;
function applyBackdrop(el) {
  if (!backdrop?.length || el.querySelector(':scope > .bg')) return;
  const r = el.getBoundingClientRect();
  const bg = document.createElement('div');
  bg.className = 'bg';
  bg.innerHTML = backdrop.map(l => `<img src="${l.data}" style="left:${l.x - r.left}px;top:${l.y - r.top}px;width:${l.w}px;height:${l.h}px" alt="">`).join('');
  el.prepend(bg);
  requestAnimationFrame(() => el.classList.add('glass'));
}
window.menu.onBackdrop(layers => { backdrop = layers; stack.forEach(applyBackdrop); });
function place(el, x, y, { right = false, flipFrom = null } = {}) {
  document.body.appendChild(el);
  const W = innerWidth, H = innerHeight;
  el.style.maxHeight = Math.max(160, H - 16) + 'px';
  const r = el.getBoundingClientRect();
  if (right) x -= r.width;
  if (x + r.width > W - 8) x = flipFrom != null ? flipFrom - r.width : W - r.width - 8;
  if (y + r.height > H - 8) y = Math.max(8, H - r.height - 8);
  el.style.left = Math.max(8, x) + 'px';
  el.style.top = Math.max(8, y) + 'px';
  applyBackdrop(el);
}

function closeFrom(level) {
  while (stack.length > level) stack.pop().remove();
  if (level > 0 && stack[level - 1]) stack[level - 1].querySelectorAll('.item.open').forEach(r => r.classList.remove('open'));
}

function openSub(level, index, rowEl) {
  closeFrom(level + 1);
  const it = stack[level]._items[index];
  if (!it?.submenu || it.enabled === false) return;
  rowEl?.classList.add('open');
  const r = rowEl.getBoundingClientRect();
  const sub = build(it.submenu, level + 1);
  stack.push(sub);
  place(sub, r.right + 2, r.top - 5, { flipFrom: r.left - 2 });
}

function highlight(level, index) {
  focus = { level, index };
  stack.forEach((m, l) => m.querySelectorAll('.item').forEach(row => {
    const on = (l === level && +row.dataset.i === index) || (l < level && row.classList.contains('open'));
    row.classList.toggle('on', on);
  }));
}

function activate(level, index) {
  const it = stack[level]?._items[index];
  if (!it || it.enabled === false || it.info || it.sep || it.header) return;
  const row = stack[level].querySelector(`[data-i="${index}"]`);
  if (it.submenu && !it.ext) { openSub(level, index, row); return; }
  if (it.toggle) { it.checked = !it.checked; row.querySelector('.tg').classList.toggle('on', it.checked); window.menu.pick(it.id, true); return; }
  window.menu.pick(it.id);
  stack.forEach(m => m.classList.add('out'));
  setTimeout(reset, 100);
}

function reset() { closeFrom(0); focus = null; px = py = -1; backdrop = null; }

window.menu.onPatch?.(list => list.forEach(p => {
  const el = document.querySelector(`.item[data-key="${CSS.escape(p.key)}"] small`);
  if (el && el.textContent !== p.sub) el.textContent = p.sub;
}));

window.menu.onShow(d => {
  reset();
  document.body.classList.toggle('dark', !!d.dark);
  document.body.classList.toggle('crayon', !!d.crayon);
  document.body.style.setProperty('--space', d.space || '#9cc9f5');
  if (d.crayon && !document.getElementById('wax-light')) document.body.insertAdjacentHTML('afterbegin', '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="wax-light" x="-5%" y="-10%" width="110%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="2" seed="5" result="grain"/><feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.3 1.45" result="holes"/><feComposite in="SourceGraphic" in2="holes" operator="in"/></filter></svg>');
  const root = build(d.items, 0);
  if (d.minWidth) root.style.minWidth = d.minWidth + 'px';
  if (d.wide) root.classList.add('wide');
  stack.push(root);
  place(root, d.x, d.y, { right: d.align === 'right' });
  const sel = d.items.findIndex(i => i.checked && i.type === 'radio');
  if (sel >= 0) highlight(0, sel);
});

let px = -1, py = -1;
document.addEventListener('mousemove', e => {
  if (e.screenX === px && e.screenY === py) return; // menu appeared under a still pointer
  const fresh = px < 0; px = e.screenX; py = e.screenY;
  if (fresh) return;
  const row = e.target.closest('.item[data-i]');
  if (!row) return;
  const level = +row.closest('.menu').dataset.level, index = +row.dataset.i;
  if (focus && focus.level === level && focus.index === index) return;
  stack[level].querySelectorAll('.item').forEach(r => r.classList.remove('open'));
  const it = stack[level]._items[index];
  if (it.ext) { if (!row.classList.contains('open')) closeFrom(level + 1); }
  else if (it.submenu) { row.classList.add('open'); openSub(level, index, row); }
  else closeFrom(level + 1);
  highlight(level, index);
});
function dismiss() { stack.forEach(m => m.classList.add('out')); window.menu.close(); setTimeout(reset, 100); }
document.addEventListener('mousedown', e => {
  if (e.target.closest('[data-close]')) return dismiss();
  if (!e.target.closest('.menu')) dismiss();
});
document.addEventListener('mouseup', e => {
  const row = e.target.closest('.item[data-i]');
  if (row && e.target.closest('[data-pin], [data-more]')) {
    const level = +row.closest('.menu').dataset.level, index = +row.dataset.i, it = stack[level]._items[index];
    if (e.target.closest('[data-pin]')) { it.pinned = !it.pinned; row.querySelector('[data-pin]').classList.toggle('on', it.pinned); window.menu.pick(it.pinId, true); }
    else { stack[level].querySelectorAll('.item').forEach(r => r.classList.remove('open')); row.classList.add('open'); openSub(level, index, row.querySelector('[data-more]')); }
    return;
  }
  if (row) activate(+row.closest('.menu').dataset.level, +row.dataset.i);
});
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('keydown', e => {
  if (!stack.length) return;
  const level = focus ? focus.level : 0;
  const items = stack[level]._items;
  const usable = i => items[i] && !items[i].sep && !items[i].info && !items[i].header && items[i].enabled !== false;
  const step = dir => {
    let i = focus ? focus.index : (dir > 0 ? -1 : items.length);
    for (let n = 0; n < items.length; n++) { i = (i + dir + items.length) % items.length; if (usable(i)) return highlight(level, i); }
  };
  if (e.key === 'Escape') dismiss();
  else if (e.key === 'ArrowDown') step(1);
  else if (e.key === 'ArrowUp') step(-1);
  else if (e.key === 'ArrowRight' && focus && items[focus.index]?.submenu) { activate(level, focus.index); highlight(level + 1, 0); }
  else if (e.key === 'ArrowLeft' && level > 0) { closeFrom(level); const l = level - 1; const idx = [...stack[l].querySelectorAll('.item')].findIndex(r => r.classList.contains('open')); highlight(l, Math.max(0, idx)); }
  else if (e.key === 'Enter' && focus) activate(focus.level, focus.index);
  e.preventDefault();
});
window.addEventListener('blur', () => { if (stack.length) { reset(); window.menu.close(); } });
