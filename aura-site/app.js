'use strict';
// Aura website: everything on the page is drawn in wax crayon by this file. No pictures of the app, no outside requests.

// GitHub repository used for direct one-click downloads and live latest-release lookup.
const REPO = '8765453465/aura';
const RELEASE = {
  version: '0.1.0',
  setup: `https://github.com/${REPO}/releases/latest/download/Aura-Setup-0.1.0.exe`,
  portable: `https://github.com/${REPO}/releases/latest/download/Aura-Portable-0.1.0.exe`,
  repoUrl: `https://github.com/${REPO}`,
};

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const NS = 'http://www.w3.org/2000/svg';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

function applyRelease(rel) {
  $$('[data-download]').forEach(a => {
    a.href = rel.setup;
    a.setAttribute('download', '');
    if (rel.setupSize) { const sm = a.querySelector('small'); if (sm) sm.textContent = rel.setupSize; }
  });
  $$('[data-portable]').forEach(a => {
    a.href = rel.portable;
    a.setAttribute('download', '');
    if (rel.portableSize) { const sm = a.querySelector('small'); if (sm) sm.textContent = `${rel.portableSize}, no install`; }
  });
  $$('[data-version]').forEach(s => { s.textContent = rel.version; });
  $$('[data-github]').forEach(a => { a.href = RELEASE.repoUrl; });
}

applyRelease(RELEASE);

// Automatically fetch the newest GitHub release so downloads always point to the latest version.
fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
  .then(r => r.ok ? r.json() : null)
  .then(data => {
    if (!data?.assets?.length) return;
    const setup = data.assets.find(a => /^Aura-Setup-.*\.exe$/i.test(a.name));
    const portable = data.assets.find(a => /^Aura-Portable-.*\.exe$/i.test(a.name));
    const mb = b => b ? `${Math.round(b / 1048576)} MB` : '';
    applyRelease({
      version: String(data.tag_name || RELEASE.version).replace(/^v/i, ''),
      setup: setup?.browser_download_url || RELEASE.setup,
      portable: portable?.browser_download_url || RELEASE.portable,
      setupSize: mb(setup?.size),
      portableSize: mb(portable?.size),
    });
  })
  .catch(() => {});

// ── Crayon box ──
const C = { sky: '#7cc6fe', lilac: '#c4a7ff', pink: '#ff9ecf', sun: '#ffd35c', grass: '#8fe388', tang: '#ffa45c', red: '#ff6f6f', white: '#f3efe6', grey: '#8f8a99', ink: '#1b1822' };

// A seeded random, so a drawing comes out the same every time.
const seeded = seed => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const hash = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483647, 7) || 1;
const f = p => p[0].toFixed(1) + ' ' + p[1].toFixed(1);
const mk = (tag, attrs, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
  if (parent) parent.append(e);
  return e;
};

// Smooth line through points (Catmull-Rom turned into curves).
function smooth(pts, closed) {
  if (pts.length < 3) return 'M' + pts.map(f).join('L');
  const n = pts.length;
  const P = closed ? [pts[n - 1], ...pts, pts[0], pts[1]] : [pts[0], ...pts, pts[n - 1]];
  let d = 'M' + f(P[1]);
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    d += 'C' + f([p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]) + ' '
      + f([p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]) + ' ' + f(p2);
  }
  return d;
}
// Add points along long edges, so a wobble can bend them.
function densify(pts, closed, step) {
  const out = [];
  const list = closed ? [...pts, pts[0]] : pts;
  for (let i = 0; i < list.length - 1; i++) {
    const [a, b] = [list[i], list[i + 1]];
    const k = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let j = 0; j < k; j++) out.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]);
  }
  if (!closed) out.push(list[list.length - 1]);
  return out;
}
function rectPts({ x, y, w, h, r = 10 }) {
  r = Math.min(r, w / 2, h / 2);
  const pts = [], arc = (cx, cy, a0) => { for (let i = 0; i <= 3; i++) { const a = a0 + i * Math.PI / 6; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
  arc(x + w - r, y + r, -Math.PI / 2); arc(x + w - r, y + h - r, 0); arc(x + r, y + h - r, Math.PI / 2); arc(x + r, y + r, Math.PI);
  return pts;
}
function ellPts({ cx, cy, rx, ry = rx }, R, overshoot) {
  const n = Math.max(14, Math.round((rx + ry) / 5)), a0 = R() * Math.PI * 2, over = overshoot ? 0.08 + R() * 0.2 : 0, pts = [];
  for (let i = 0; i <= n * (1 + over); i++) {
    const a = a0 + i / n * Math.PI * 2, k = 1 + (R() - 0.5) * 0.05;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return pts;
}

let uid = 0;
// Draw a list of shapes into an <svg> like a kid with crayons would.
// Shapes: rect {x,y,w,h,r}, ell {cx,cy,rx,ry}, poly {pts}, line {pts}, text {x,y,text,s}.
// Options: c (outline crayon, or 'none'), fill (scribbled-in crayon), sw (width), gap (scribble spacing), passes.
function crayon(svg, shapes, seedName) {
  const R = seeded(hash(seedName));
  svg.replaceChildren();
  const defs = mk('defs', {}, svg), g = mk('g', { class: 'wax' }, svg);
  let i = 0;
  for (const p of shapes) {
    const col = C[p.c] || p.c || C.white, sw = p.sw ?? 3.4, j = p.j ?? 1.8;
    if (p.t === 'text') {
      const t = mk('text', { x: p.x, y: p.y, fill: col, 'font-size': p.s || 22, 'text-anchor': p.a || 'start', class: 'k-t', style: `--i:${i++}`,
        transform: `rotate(${(p.rot ?? (R() - 0.5) * 5).toFixed(1)} ${p.x} ${p.y})` }, g);
      t.textContent = p.text;
      continue;
    }
    const closed = p.t === 'rect' || p.t === 'poly';
    const base = densify(p.t === 'rect' ? rectPts(p) : p.t === 'ell' ? ellPts(p, R, !p.fill) : p.pts, closed, 24);
    if (p.fill) {
      const fc = C[p.fill] || p.fill, id = 'cl' + (++uid);
      const cp = mk('clipPath', { id }, defs);
      const attrs = p.t === 'rect' ? ['rect', { x: p.x, y: p.y, width: p.w, height: p.h, rx: Math.min(p.r ?? 10, p.w / 2, p.h / 2) }]
        : p.t === 'ell' ? ['ellipse', { cx: p.cx, cy: p.cy, rx: p.rx, ry: p.ry ?? p.rx }]
          : ['polygon', { points: p.pts.map(q => q.join(',')).join(' ') }];
      mk(attrs[0], attrs[1], cp);
      const box = base.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [1e9, 1e9, -1e9, -1e9]);
      const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2, D = Math.hypot(box[2] - box[0], box[3] - box[1]) / 2 + 6;
      const gap = p.gap ?? Math.max(5, Math.min(9, D / 6)), ang = p.ang ?? (R() * 50 - 25);
      const fg = mk('g', { 'clip-path': `url(#${id})` }, g);
      mk(attrs[0], { ...attrs[1], fill: fc, opacity: 0.25, class: 'k-t', style: `--i:${i}` }, fg);
      const zig = [];
      for (let y = -D, s = 0; y <= D; y += gap / 2, s ^= 1) zig.push([cx + (s ? D : -D) + (R() - 0.5) * 8, cy + y + (R() - 0.5) * 2]);
      mk('path', { d: 'M' + zig.map(f).join('L'), class: 'k-h', stroke: fc, 'stroke-width': gap * 1.25, opacity: p.op ?? 0.9, pathLength: 1,
        transform: `rotate(${ang.toFixed(1)} ${cx.toFixed(1)} ${cy.toFixed(1)})`, style: `--i:${i++}` }, fg);
    }
    if (p.c === 'none') continue;
    for (let pass = 0; pass < (p.passes ?? 2); pass++) {
      const pts = base.map(([x, y]) => [x + (R() - 0.5) * 2 * j, y + (R() - 0.5) * 2 * j]);
      mk('path', { d: smooth(pts, closed), class: 'k-s', stroke: col, 'stroke-width': pass ? sw * 0.6 : sw, opacity: pass ? 0.6 : 1, pathLength: 1, style: `--i:${i++}` }, g);
    }
  }
  return svg;
}

// Draw a drawing the first time it scrolls into view.
const seer = new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add('drawn'); seer.unobserve(e.target); }
}), { rootMargin: '0px 0px -10% 0px' });
const show = svg => { svg.classList.remove('drawn'); seer.observe(svg); return svg; };
const redraw = svg => { svg.classList.remove('drawn'); void svg.getBoundingClientRect(); requestAnimationFrame(() => requestAnimationFrame(() => svg.classList.add('drawn'))); };

// Little building blocks used by several drawings
const wavy = (x, y, w, c = 'white', amp = 2.5, sw = 2.6) => ({ t: 'line', c, sw, passes: 1, pts: (n => Array.from({ length: n + 1 }, (_, k) => [x + w * k / n, y + (k % 2 ? amp : -amp)]))(Math.max(3, Math.round(w / 14))) });
const dot = (cx, cy, r, fill, c) => ({ t: 'ell', cx, cy, rx: r, fill, c: c || fill, sw: 2 });
const tick = (x, y, s = 1, c = 'grass') => ({ t: 'line', c, sw: 4.5 * Math.min(1.4, s), pts: [[x, y + 10 * s], [x + 9 * s, y + 20 * s], [x + 26 * s, y - 4 * s]] });
const cross = (x, y, s = 1, c = 'red') => [{ t: 'line', c, sw: 4.5, passes: 1, pts: [[x, y], [x + 20 * s, y + 20 * s]] }, { t: 'line', c, sw: 4.5, passes: 1, pts: [[x + 20 * s, y], [x, y + 20 * s]] }];
const star = (cx, cy, r, c) => ({ t: 'poly', c, fill: c, sw: 2.4, gap: 4, pts: Array.from({ length: 10 }, (_, k) => { const a = -Math.PI / 2 + k * Math.PI / 5, q = k % 2 ? r * 0.45 : r; return [cx + Math.cos(a) * q, cy + Math.sin(a) * q]; }) });
const shieldPts = (x, y, s) => [[x, y + 4 * s], [x + 12 * s, y], [x + 24 * s, y + 4 * s], [x + 22 * s, y + 20 * s], [x + 12 * s, y + 30 * s], [x + 2 * s, y + 20 * s]];

// ── The hero: a kid's drawing of the Aura window, one per space ──
const SPACES = {
  personal: { c: 'sky', name: 'Personal', host: 'clouds.example', tabs: ['pink', 'sun', 'sky', 'grass'], blocked: '8' },
  work: { c: 'lilac', name: 'Work', host: 'inbox.example', tabs: ['tang', 'lilac', 'sky'], blocked: '3' },
  games: { c: 'grass', name: 'Games', host: 'stream.example', tabs: ['grass', 'lilac', 'pink', 'sun', 'sky'], blocked: '5' },
};
function windowDrawing(key) {
  const s = SPACES[key], out = [];
  out.push({ t: 'rect', x: 18, y: 18, w: 764, h: 484, r: 30, sw: 4.4 });
  out.push({ t: 'rect', x: 34, y: 34, w: 172, h: 452, r: 18, fill: s.c, c: s.c, gap: 10 });
  out.push({ t: 'text', x: 54, y: 76, text: s.name, s: 25, c: C.ink, rot: -2 });
  s.tabs.forEach((c, k) => {
    const y = 114 + k * 46;
    if (k === 0) out.push({ t: 'rect', x: 44, y: y - 19, w: 152, h: 38, r: 12, c: C.ink, sw: 2.6, passes: 1 });
    out.push(dot(64, y, 8, c, C.ink), wavy(82, y, 88 + (k % 2) * 14, C.ink, 2, 2.8));
    if (key === 'games' && k > 1) out.push({ t: 'text', x: 176, y: y - 6, text: 'z', s: 16, c: C.ink });
  });
  Object.entries(SPACES).forEach(([k, v], n) => out.push(dot(76 + n * 34, 458, k === key ? 11 : 7, v.c, C.ink)));
  out.push({ t: 'rect', x: 250, y: 34, w: 330, h: 36, r: 18, c: 'grey', sw: 2.8 }, { t: 'text', x: 415, y: 59, text: s.host, s: 17, c: 'grey', a: 'middle', rot: 0 });
  out.push({ t: 'poly', pts: shieldPts(604, 30, 1.25), fill: 'sun', c: 'sun', sw: 2.6, gap: 5 }, { t: 'text', x: 642, y: 50, text: s.blocked, s: 17, c: 'sun' });
  out.push({ t: 'line', pts: [[686, 52], [704, 52]], sw: 2.6, passes: 1 }, { t: 'rect', x: 718, y: 43, w: 18, h: 17, r: 3, sw: 2.4, passes: 1 }, ...cross(750, 43, 0.85, 'white'));
  const P = { x: 222, y: 86, w: 544, h: 400 };
  if (key === 'games') {
    out.push({ t: 'rect', x: P.x, y: P.y, w: 266, h: P.h, r: 16, sw: 3.2 }, { t: 'rect', x: P.x + 278, y: P.y, w: 266, h: P.h, r: 16, sw: 3.2 });
    out.push({ t: 'rect', x: P.x + 18, y: P.y + 26, w: 230, h: 150, r: 12, fill: 'grass', c: 'grass', gap: 8 },
      { t: 'poly', pts: [[P.x + 116, P.y + 74], [P.x + 116, P.y + 130], [P.x + 160, P.y + 102]], fill: 'white', c: 'white', sw: 2.6, gap: 5 },
      { t: 'rect', x: P.x + 26, y: P.y + 32, w: 50, h: 22, r: 6, fill: 'red', c: 'red', sw: 2, gap: 4 }, { t: 'text', x: P.x + 51, y: P.y + 48, text: 'LIVE', s: 12, c: C.ink, a: 'middle', rot: 0 },
      wavy(P.x + 22, P.y + 210, 180), wavy(P.x + 22, P.y + 240, 120, 'grey'));
    for (let k = 0; k < 4; k++) out.push(dot(P.x + 30, P.y + 290 + k * 26, 6, ['sky', 'pink', 'sun', 'lilac'][k]), wavy(P.x + 46, P.y + 290 + k * 26, 90 + (k * 37) % 80, 'grey', 2, 2.2));
    out.push({ t: 'text', x: P.x + 298, y: P.y + 50, text: 'boss guide', s: 24, c: 'lilac' });
    for (let k = 0; k < 4; k++) out.push(wavy(P.x + 298, P.y + 88 + k * 30, 200 - (k % 3) * 40));
    out.push(star(P.x + 360, P.y + 280, 38, 'sun'), star(P.x + 452, P.y + 318, 22, 'pink'));
  } else if (key === 'work') {
    out.push({ t: 'rect', ...P, r: 16, sw: 3.2 });
    out.push({ t: 'text', x: P.x + 30, y: P.y + 52, text: 'Inbox', s: 28, c: 'lilac' });
    for (let k = 0; k < 5; k++) {
      const y = P.y + 92 + k * 40;
      out.push(dot(P.x + 40, y, 9, ['tang', 'sky', 'pink', 'grass', 'sun'][k]), wavy(P.x + 62, y - 3, 110 + (k * 29) % 60, k < 2 ? 'white' : 'grey'), wavy(P.x + 210, y - 3, 150 - (k * 17) % 50, 'grey', 2, 2));
    }
    const bx = P.x + 400, by = P.y + 370;
    out.push({ t: 'line', pts: [[bx - 10, by], [bx + 120, by]], sw: 3, passes: 1 });
    [[60, 'lilac'], [100, 'sky'], [140, 'pink']].forEach(([h, c], k) => out.push({ t: 'rect', x: bx + k * 36, y: by - h, w: 26, h, r: 4, fill: c, c, gap: 6 }));
    out.push(tick(P.x + 34, P.y + 300, 1.1), wavy(P.x + 76, P.y + 318, 160), tick(P.x + 34, P.y + 348, 1.1), wavy(P.x + 76, P.y + 366, 120));
  } else {
    out.push({ t: 'rect', ...P, r: 16, sw: 3.2 });
    out.push({ t: 'rect', x: P.x + 4, y: P.y + 4, w: P.w - 8, h: 248, r: 13, fill: '#3b6c94', c: 'none', gap: 11, op: 0.75 });
    out.push(dot(P.x + 460, P.y + 70, 34, 'sun'));
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; out.push({ t: 'line', c: 'sun', sw: 3.2, passes: 1, pts: [[P.x + 460 + Math.cos(a) * 46, P.y + 70 + Math.sin(a) * 46], [P.x + 460 + Math.cos(a) * 60, P.y + 70 + Math.sin(a) * 60]] }); }
    [[110, 110, 1], [290, 66, 0.7]].forEach(([x, y, s]) => out.push(dot(P.x + x, P.y + y, 28 * s, 'white'), dot(P.x + x + 32 * s, P.y + y - 14 * s, 30 * s, 'white'), dot(P.x + x + 66 * s, P.y + y, 24 * s, 'white')));
    out.push({ t: 'poly', pts: [[P.x + 4, P.y + 252], [P.x + 120, P.y + 196], [P.x + 260, P.y + 232], [P.x + 400, P.y + 180], [P.x + P.w - 4, P.y + 220], [P.x + P.w - 4, P.y + 252]], fill: 'grass', c: 'grass', gap: 8 });
    out.push({ t: 'text', x: P.x + 30, y: P.y + 300, text: 'How clouds float', s: 26 });
    for (let k = 0; k < 3; k++) out.push(wavy(P.x + 30, P.y + 336 + k * 24, 420 - k * 90, 'grey', 2, 2.4));
    // two ads bouncing off the side of the page
    [[P.x + P.w - 30, P.y + 120, 14], [P.x + P.w - 40, P.y + 300, -12]].forEach(([x, y, rot]) => {
      out.push({ t: 'rect', x, y, w: 50, h: 34, r: 4, fill: 'red', c: 'red', sw: 2.4, gap: 5 }, { t: 'text', x: x + 25, y: y + 23, text: 'AD', s: 15, c: C.ink, a: 'middle', rot },
        { t: 'line', pts: [[x - 6, y + 42], [x - 22, y + 56]], c: 'white', sw: 2, passes: 1 }, { t: 'line', pts: [[x + 4, y + 46], [x - 8, y + 64]], c: 'white', sw: 2, passes: 1 });
    });
  }
  return out;
}
{
  const svg = $('#heroArt'), swatches = $$('.swatch'), cap = $('#heroCaption');
  let current = 'personal';
  const words = { personal: 'Personal: the tabs you open for you.', work: 'Work: your inbox and docs, kept apart.', games: 'Games: a guide right beside the stream.' };
  const paint = key => {
    current = key;
    crayon(svg, windowDrawing(key), 'hero-' + key);
    swatches.forEach(b => b.setAttribute('aria-pressed', b.dataset.space === key));
    cap.textContent = words[key];
  };
  swatches.forEach(b => {
    const s = b.querySelector('svg');
    crayon(s, [dot(20, 20, 13, SPACES[b.dataset.space].c)], 'sw-' + b.dataset.space);
    s.classList.add('drawn');
    b.addEventListener('click', () => { if (b.dataset.space !== current) { paint(b.dataset.space); redraw(svg); } });
  });
  paint('personal');
  requestAnimationFrame(() => requestAnimationFrame(() => svg.classList.add('drawn')));
}

// ── The comic strip: a day with Aura ──
const PANELS = {
  morning: () => [
    { t: 'ell', cx: 200, cy: 104, rx: 66, c: 'white', sw: 4.4 },
    ...Array.from({ length: 12 }, (_, k) => { const a = k * Math.PI / 6; return { t: 'line', passes: 1, sw: 2.4, pts: [[200 + Math.cos(a) * 52, 104 + Math.sin(a) * 52], [200 + Math.cos(a) * 60, 104 + Math.sin(a) * 60]] }; }),
    { t: 'line', c: 'sun', sw: 4.5, pts: [[200, 104], [200, 64]] }, { t: 'line', c: 'pink', sw: 4.5, pts: [[200, 104], [232, 120]] },
    { t: 'rect', x: 84, y: 192, w: 232, h: 36, r: 18, c: 'grey', sw: 3 }, wavy(104, 210, 90, 'grey', 2, 2.2),
    ...['sky', 'pink', 'sun', 'grass', 'lilac'].map((c, k) => ({ t: 'rect', x: 92 + k * 46, y: 246, w: 32, h: 32, r: 8, fill: c, c, gap: 6 })),
    dot(350, 44, 20, 'sun'),
  ],
  work: () => [
    { t: 'rect', x: 40, y: 30, w: 250, h: 200, r: 16, sw: 4 }, { t: 'rect', x: 50, y: 40, w: 66, h: 180, r: 10, fill: 'lilac', c: 'lilac', gap: 7 },
    ...[0, 1, 2, 3].map(k => wavy(134, 70 + k * 36, 120 - (k % 2) * 30)), ...[0, 1, 2].map(k => dot(66, 66 + k * 34, 6, C.ink, C.ink)),
    { t: 'rect', x: 296, y: 170, w: 62, h: 74, r: 8, fill: 'tang', c: 'tang', gap: 6 }, { t: 'ell', cx: 364, cy: 204, rx: 16, ry: 20, c: 'tang', sw: 4 },
    ...[0, 1].map(k => ({ t: 'line', c: 'grey', sw: 2.6, passes: 1, pts: [[312 + k * 26, 156], [318 + k * 26, 140], [310 + k * 26, 124]] })),
    { t: 'line', c: 'grey', sw: 3, passes: 1, pts: [[20, 270], [380, 268]] },
  ],
  games: () => [
    { t: 'rect', x: 210, y: 26, w: 160, h: 106, r: 12, sw: 3 }, ...[0, 1, 2].map(k => wavy(228, 54 + k * 26, 70, 'grey', 2, 2.2)),
    { t: 'text', x: 312, y: 92, text: 'z', s: 20, c: 'lilac' }, { t: 'text', x: 330, y: 74, text: 'z', s: 26, c: 'lilac' }, { t: 'text', x: 348, y: 54, text: 'Z', s: 32, c: 'lilac' },
    { t: 'poly', pts: [[60, 170], [120, 150], [190, 150], [250, 170], [270, 250], [230, 272], [196, 236], [114, 236], [80, 272], [40, 250]], fill: 'grass', c: 'grass', sw: 4, gap: 8 },
    { t: 'rect', x: 84, y: 184, w: 48, h: 14, r: 4, fill: 'white', c: 'white', sw: 2, gap: 4 }, { t: 'rect', x: 101, y: 167, w: 14, h: 48, r: 4, fill: 'white', c: 'white', sw: 2, gap: 4 },
    dot(206, 180, 9, 'pink'), dot(226, 200, 9, 'sun'), dot(186, 200, 9, 'sky'), dot(206, 220, 9, 'lilac'),
    star(80, 70, 22, 'sun'), star(140, 40, 12, 'pink'),
  ],
  night: () => [
    { t: 'poly', pts: [[94, 30], [70, 56], [64, 90], [80, 124], [112, 140], [148, 134], [120, 118], [104, 90], [104, 60]], fill: 'sun', c: 'sun', gap: 6 },
    star(240, 40, 10, 'white'), star(330, 80, 14, 'sky'), star(190, 110, 8, 'pink'), star(360, 30, 8, 'white'),
    { t: 'rect', x: 150, y: 160, w: 150, h: 100, r: 8, sw: 4 }, { t: 'line', sw: 3, pts: [[150, 166], [225, 220], [300, 166]] },
    ...cross(195, 180, 3, 'red'),
  ],
};
$$('[data-panel]').forEach(svg => show(crayon(svg, PANELS[svg.dataset.panel](), 'panel-' + svg.dataset.panel)));

// ── Stickers: a doodle for each small feature ──
const DOODLES = {
  move: [{ t: 'rect', x: 14, y: 46, w: 72, h: 42, r: 6, fill: 'tang', c: 'tang', gap: 6 }, { t: 'line', c: C.ink, sw: 3, passes: 1, pts: [[14, 60], [86, 60]] }, { t: 'line', c: 'white', sw: 4, pts: [[50, 8], [50, 40]] }, { t: 'line', c: 'white', sw: 4, pts: [[38, 28], [50, 40], [62, 28]] }],
  keys: [{ t: 'rect', x: 8, y: 28, w: 40, h: 40, r: 8, fill: 'sky', c: 'sky', gap: 5 }, { t: 'rect', x: 54, y: 28, w: 40, h: 40, r: 8, fill: 'pink', c: 'pink', gap: 5 }, { t: 'text', x: 28, y: 56, text: 'T', s: 24, c: C.ink, a: 'middle' }, { t: 'text', x: 74, y: 56, text: 'D', s: 24, c: C.ink, a: 'middle' }, wavy(14, 82, 74, 'grey', 1.5, 2)],
  bar: [{ t: 'rect', x: 6, y: 34, w: 88, h: 32, r: 16, c: 'white', sw: 3.4 }, { t: 'ell', cx: 24, cy: 49, rx: 7, c: 'sun', sw: 3, passes: 1 }, { t: 'line', c: 'sun', sw: 3, passes: 1, pts: [[29, 54], [34, 59]] }, wavy(42, 50, 40, 'grey', 1.5, 2.2)],
  split: [{ t: 'rect', x: 8, y: 22, w: 40, h: 58, r: 7, fill: 'grass', c: 'grass', gap: 5 }, { t: 'rect', x: 54, y: 22, w: 40, h: 58, r: 7, fill: 'lilac', c: 'lilac', gap: 5 }],
  mem: [{ t: 'line', c: 'white', sw: 3, passes: 1, pts: [[10, 86], [92, 86]] }, { t: 'rect', x: 16, y: 56, w: 16, h: 30, r: 3, fill: 'sky', c: 'sky', gap: 4 }, { t: 'rect', x: 42, y: 30, w: 16, h: 56, r: 3, fill: 'pink', c: 'pink', gap: 4 }, { t: 'rect', x: 68, y: 66, w: 16, h: 20, r: 3, fill: 'grass', c: 'grass', gap: 4 }, { t: 'text', x: 68, y: 50, text: 'z', s: 20, c: 'lilac' }],
  pip: [{ t: 'rect', x: 10, y: 20, w: 80, h: 58, r: 8 }, { t: 'rect', x: 48, y: 46, w: 38, h: 28, r: 5, fill: 'pink', c: 'pink', gap: 5 }, { t: 'poly', pts: [[62, 53], [62, 67], [74, 60]], fill: 'white', c: 'white', sw: 2, gap: 3 }],
  mini: [{ t: 'rect', x: 18, y: 30, w: 64, h: 42, r: 8, fill: 'sky', c: 'sky', gap: 6 }, { t: 'poly', pts: [[44, 41], [44, 61], [60, 51]], fill: 'white', c: 'white', sw: 2, gap: 3 }, wavy(18, 86, 64, 'grey', 1.5, 2)],
  reader: [{ t: 'poly', pts: [[50, 30], [14, 22], [14, 78], [50, 86]], fill: 'sun', c: 'sun', gap: 6 }, { t: 'poly', pts: [[50, 30], [86, 22], [86, 78], [50, 86]] }, wavy(58, 42, 20, 'grey', 1.5, 2), wavy(58, 56, 20, 'grey', 1.5, 2), wavy(58, 70, 16, 'grey', 1.5, 2)],
  peek: [{ t: 'rect', x: 36, y: 14, w: 56, h: 46, r: 8, fill: 'lilac', c: 'lilac', gap: 5 }, wavy(8, 80, 48, 'sky', 2, 3), { t: 'line', c: 'white', sw: 3, pts: [[30, 72], [42, 62]] }],
  ext: [{ t: 'poly', pts: [[20, 34], [40, 34], [40, 24], [52, 20], [58, 34], [80, 34], [80, 54], [90, 58], [86, 70], [80, 70], [80, 86], [20, 86]], fill: 'lilac', c: 'lilac', gap: 6 }],
  find: [{ t: 'ell', cx: 42, cy: 42, rx: 24, fill: 'sky', c: 'white', sw: 4, gap: 6, op: 0.5 }, { t: 'line', c: 'tang', sw: 7, pts: [[60, 60], [84, 84]] }],
  private: [{ t: 'rect', x: 24, y: 44, w: 52, h: 42, r: 8, fill: 'lilac', c: 'lilac', gap: 5 }, { t: 'line', c: 'white', sw: 4, pts: [[34, 44], [34, 30], [50, 16], [66, 30], [66, 44]] }, dot(50, 64, 5, C.ink, C.ink)],
  dns: [{ t: 'ell', cx: 50, cy: 50, rx: 34, fill: 'sky', c: 'sky', gap: 7 }, { t: 'ell', cx: 50, cy: 50, rx: 14, ry: 34, c: 'white', sw: 2.4, passes: 1 }, { t: 'line', c: 'white', sw: 2.4, passes: 1, pts: [[18, 50], [82, 50]] }],
  https: [{ t: 'poly', pts: shieldPts(18, 10, 2.7), fill: 'grass', c: 'grass', gap: 7 }, tick(36, 40, 1, 'white')],
  clean: [{ t: 'ell', cx: 28, cy: 72, rx: 12, c: 'pink', sw: 4 }, { t: 'ell', cx: 72, cy: 72, rx: 12, c: 'pink', sw: 4 }, { t: 'line', sw: 4, pts: [[36, 62], [72, 16]] }, { t: 'line', sw: 4, pts: [[64, 62], [28, 16]] }],
  dark: [{ t: 'poly', pts: [[56, 14], [34, 24], [24, 48], [34, 74], [58, 86], [80, 80], [56, 66], [46, 48], [50, 28]], fill: 'sun', c: 'sun', gap: 6 }, star(78, 28, 8, 'white')],
  hide: [{ t: 'poly', pts: [[20, 60], [56, 24], [82, 50], [46, 86]], fill: 'pink', c: 'pink', gap: 6 }, { t: 'line', sw: 3, pts: [[38, 42], [64, 68]] }, dot(20, 88, 3, 'grey'), dot(30, 92, 2, 'grey'), dot(12, 82, 2, 'grey')],
  translate: [{ t: 'poly', pts: [[12, 18], [88, 18], [88, 66], [44, 66], [28, 84], [30, 66], [12, 66]], c: 'sky', sw: 3.4 }, { t: 'text', x: 24, y: 54, text: 'A', s: 30, c: 'sun', rot: -4 }, { t: 'text', x: 52, y: 54, text: 'あ', s: 24, c: 'pink', rot: 4 }],
  panel: [{ t: 'rect', x: 10, y: 20, w: 80, h: 60, r: 8 }, { t: 'rect', x: 60, y: 26, w: 24, h: 48, r: 5, fill: 'tang', c: 'tang', gap: 4 }, wavy(18, 40, 34, 'grey', 1.5, 2), wavy(18, 56, 28, 'grey', 1.5, 2)],
  sync: [{ t: 'poly', pts: [[12, 30], [38, 30], [46, 40], [88, 40], [88, 82], [12, 82]], fill: 'sun', c: 'sun', gap: 6 }, { t: 'line', c: C.ink, sw: 3, pts: [[34, 66], [44, 56], [60, 56], [66, 62]] }, { t: 'line', c: C.ink, sw: 3, passes: 1, pts: [[58, 68], [66, 62], [72, 70]] }],
  tabs: [{ t: 'rect', x: 10, y: 34, w: 80, h: 52, r: 6 }, { t: 'rect', x: 14, y: 18, w: 24, h: 18, r: 5, fill: 'sky', c: 'sky', gap: 4 }, { t: 'rect', x: 40, y: 20, w: 22, h: 16, r: 5, fill: 'grey', c: 'grey', gap: 4 }, { t: 'rect', x: 64, y: 20, w: 22, h: 16, r: 5, fill: 'grey', c: 'grey', gap: 4 }],
};
$$('[data-doodle]').forEach(svg => show(crayon(svg, DOODLES[svg.dataset.doodle], 'doodle-' + svg.dataset.doodle)));

// ── Little drawn marks: ticks, crosses, squiggles, underlines, the rainbow ──
const MARKS = {
  yes: () => [tick(8, 12, 1.05)],
  no: () => cross(10, 10, 1.1),
  some: () => [{ t: 'line', c: '#d39b12', sw: 4.5, pts: [[6, 22], [14, 14], [22, 24], [30, 14], [38, 22]] }],
  box: () => [{ t: 'rect', x: 4, y: 8, w: 28, h: 28, r: 5, sw: 2.8 }, tick(8, 14, 1.05)],
  under: () => [{ t: 'line', c: 'pink', sw: 7, pts: [[4, 14], [120, 8], [240, 13], [380, 7], [500, 12]] }, { t: 'line', c: 'pink', sw: 4, passes: 1, pts: [[60, 22], [250, 17], [440, 21]] }],
  aplus: () => [{ t: 'ell', cx: 70, cy: 60, rx: 58, ry: 46, c: 'red', sw: 4.5 }, { t: 'text', x: 70, y: 82, text: 'A+', s: 56, c: 'red', a: 'middle', rot: -8 }],
  rainbow: () => ['red', 'tang', 'sun', 'grass', 'sky', 'lilac'].map((c, k) => {
    const r = 280 - k * 26, pts = Array.from({ length: 25 }, (_, n) => { const a = Math.PI + n / 24 * Math.PI; return [320 + Math.cos(a) * r, 300 + Math.sin(a) * r]; });
    return { t: 'line', c, sw: 24, pts, j: 2.5, passes: 1 };
  }).concat([[50, 286], [496, 292]].flatMap(([x, y]) => [dot(x, y, 34, 'white'), dot(x + 42, y - 16, 38, 'white'), dot(x + 84, y, 30, 'white')])),
  q: () => [{ t: 'text', x: 8, y: 34, text: '?', s: 38, c: 'sun', rot: 8 }],
};
$$('[data-mark]').forEach(svg => show(crayon(svg, MARKS[svg.dataset.mark](), 'mark-' + svg.dataset.mark + (svg.dataset.seed || ''))));

// Wobbly crayon letters for the big headings
$$('.kid').forEach((h, n) => {
  const R = seeded(hash('kid' + n + h.textContent));
  const words = h.textContent.trim().split(/\s+/);
  h.setAttribute('aria-label', h.textContent.trim());
  h.replaceChildren(...words.flatMap((w, k) => {
    const span = document.createElement('span');
    span.className = 'w';
    span.setAttribute('aria-hidden', 'true');
    for (const ch of w) {
      const b = document.createElement('b');
      b.textContent = ch;
      b.style.cssText = `--r:${((R() - 0.5) * 9).toFixed(1)}deg;--y:${((R() - 0.5) * 0.09).toFixed(3)}em`;
      span.append(b);
    }
    return k < words.length - 1 ? [span, document.createTextNode(' ')] : [span];
  }));
});

// ── The umbrella: ads rain down and bounce off ──
{
  const cv = $('#rain'), ctx = cv.getContext('2d'), count = $('#adCount');
  let W = 0, H = 0, ads = [], blocked = 0, running = false, last = 0, spawnT = 0;
  const R = seeded(42);
  const colors = [C.red, C.tang, C.sun, C.pink];
  const words = ['AD', 'BUY!', 'AD', 'WIN!', 'AD', 'CLICK', 'SALE'];
  const fit = () => {
    const r = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    W = r.width; H = r.height; cv.width = W * d; cv.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0);
  };
  const um = () => ({ x: W / 2, y: H * 0.56, r: Math.min(W * 0.36, 250) });
  const add = x => {
    const u = um();
    ads.push({ x: x ?? u.x + (R() - 0.5) * u.r * 1.7, y: -40, vx: (R() - 0.5) * 30, vy: 60 + R() * 60, a: (R() - 0.5) * 0.6, va: 0, c: colors[(R() * colors.length) | 0], w: words[(R() * words.length) | 0], hit: false, life: 1 });
  };
  // Pre-drawn wobble offsets so the scene doesn't shimmer
  const J = Array.from({ length: 8 }, () => [(R() - 0.5) * 1.6, (R() - 0.5) * 1.6]);
  const wob = fn => J.slice(0, 2).forEach(([x, y], k) => { ctx.save(); ctx.translate(x, y); ctx.globalAlpha *= k ? 0.55 : 1; fn(k); ctx.restore(); });
  const scene = () => {
    const u = um();
    ctx.lineCap = ctx.lineJoin = 'round';
    const px = u.x - u.r * 0.62, py = u.y + 40, pw = u.r * 1.24, ph = H - py - 16;
    wob(k => { ctx.strokeStyle = C.white; ctx.lineWidth = k ? 2 : 3.4; ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 10); ctx.stroke(); });
    ctx.strokeStyle = C.grey; ctx.lineWidth = 2.4;
    for (let k = 0; k < 4; k++) {
      const y = py + 28 + k * 22; if (y > H - 30) break;
      ctx.beginPath(); for (let x = px + 18, s = 0; x < px + pw - 18 - k * 20; x += 12, s ^= 1) ctx.lineTo(x, y + (s ? 2 : -2)); ctx.stroke();
    }
    wob(k => { ctx.strokeStyle = C.white; ctx.lineWidth = k ? 3 : 5; ctx.beginPath(); ctx.moveTo(u.x, u.y); ctx.lineTo(u.x, py - 8); ctx.arc(u.x - 10, py - 8, 10, 0, Math.PI * 0.9); ctx.stroke(); });
    // canopy: three scribbled-in panels with a scalloped hem
    const rim = k => u.x - u.r + k * (2 * u.r / 3);
    const top = [u.x, u.y - u.r], far = u.r + 14;
    const panel = k => {
      ctx.beginPath(); ctx.moveTo(...top);
      if (k === 0) ctx.lineTo(u.x - far, u.y - far);
      ctx.lineTo(rim(k) - (k === 0 ? 14 : 0), u.y + 14); ctx.lineTo(rim(k + 1) + (k === 2 ? 14 : 0), u.y + 14);
      if (k === 2) ctx.lineTo(u.x + far, u.y - far);
      ctx.closePath();
    };
    const canopy = () => { ctx.beginPath(); ctx.arc(u.x, u.y, u.r, Math.PI, 0); for (let k = 3; k > 0; k--) ctx.quadraticCurveTo((rim(k) + rim(k - 1)) / 2, u.y - u.r * 0.16, rim(k - 1), u.y); };
    [C.sky, C.lilac, C.pink].forEach((c, k) => {
      ctx.save(); canopy(); ctx.clip(); panel(k); ctx.clip();
      ctx.fillStyle = c; ctx.globalAlpha = 0.3; ctx.fillRect(u.x - u.r, u.y - u.r, u.r * 2, u.r);
      ctx.globalAlpha = 0.95; ctx.strokeStyle = c; ctx.lineWidth = 9;
      ctx.beginPath();
      for (let y = u.y - u.r - 20, s = 0; y < u.y + 20; y += 5.5, s ^= 1) ctx.lineTo(s ? u.x + u.r + 20 : u.x - u.r - 20, y + (s ? 22 : -22) + J[(y | 0) % 8][0] * 3);
      ctx.stroke(); ctx.restore();
    });
    wob(k => { ctx.strokeStyle = C.white; ctx.lineWidth = k ? 2 : 3.6; canopy(); ctx.stroke(); });
    wob(k => { ctx.strokeStyle = C.white; ctx.lineWidth = k ? 1.6 : 2.6; ctx.beginPath(); for (const n of [1, 2]) { ctx.moveTo(...top); ctx.lineTo(rim(n), u.y - 2); } ctx.stroke(); });
    ctx.fillStyle = C.white; ctx.beginPath(); ctx.arc(u.x, u.y - u.r - 6, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = C.ink; ctx.font = `700 ${Math.round(u.r / 5.5)}px "Segoe Print", "Comic Sans MS", cursive`; ctx.textAlign = 'center';
    ctx.fillText('aura', u.x, u.y - u.r * 0.5);
  };
  const frame = dt => {
    spawnT -= dt;
    if (spawnT <= 0) { add(); spawnT = calm ? 2.4 : 0.9; }
    const u = um();
    ctx.clearRect(0, 0, W, H);
    scene();
    for (const a of ads) {
      a.vy += 260 * dt; a.x += a.vx * dt; a.y += a.vy * dt; a.a += a.va * dt;
      const dx = a.x - u.x, dy = a.y - u.y, d = Math.hypot(dx, dy) || 1;
      if (!a.hit && dy < 0 && d < u.r + 20) {
        const nx = dx / d, ny = dy / d, v = a.vx * nx + a.vy * ny;
        a.vx = (a.vx - 2 * v * nx) * 0.9 + nx * 140; a.vy = (a.vy - 2 * v * ny) * 0.75 - 60; a.va = (R() - 0.5) * 9; a.hit = true;
        a.x = u.x + nx * (u.r + 21); a.y = u.y + ny * (u.r + 21);
        blocked++; count.textContent = blocked;
      }
      if (a.hit) a.life -= dt * 0.7;
      ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.a); ctx.globalAlpha = Math.max(0, a.life);
      ctx.fillStyle = a.c; ctx.beginPath(); ctx.roundRect(-27, -17, 54, 34, 4); ctx.fill();
      ctx.strokeStyle = C.ink; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = C.ink; ctx.font = '700 13px "Segoe Print", "Comic Sans MS", cursive'; ctx.textAlign = 'center'; ctx.fillText(a.w, 0, 5);
      ctx.restore();
    }
    ads = ads.filter(a => a.life > 0 && a.y < H + 60 && a.x > -80 && a.x < W + 80);
  };
  const step = t => {
    if (!running) return;
    frame(Math.min(0.05, (t - last) / 1000 || 0)); last = t;
    requestAnimationFrame(step);
  };
  fit(); scene();
  addEventListener('resize', () => { fit(); if (!running) scene(); });
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !running) { running = true; last = performance.now(); requestAnimationFrame(step); } else if (!e.isIntersecting) running = false;
  }).observe(cv);
  cv.addEventListener('click', e => { const r = cv.getBoundingClientRect(); for (let k = 0; k < 6; k++) add(e.clientX - r.left + (R() - 0.5) * 140); });
  $('#moreAds').addEventListener('click', () => { for (let k = 0; k < 8; k++) add(); });
}

// The nav gets a backing once you scroll
const nav = $('.nav');
addEventListener('scroll', () => nav.classList.toggle('scrolled', scrollY > 10), { passive: true });
document.documentElement.classList.add('ready');
