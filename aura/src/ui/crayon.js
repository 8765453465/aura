// Crayon: draws simple shapes the way a kid with wax crayons would (wobbly doubled outlines, scribbled-in fills).
// Used by the welcome screens and a few small touches in the window. Same look as the Aura website.
'use strict';
const CRAYON = { sky: '#7cc6fe', lilac: '#c4a7ff', pink: '#ff9ecf', sun: '#ffd35c', grass: '#8fe388', tang: '#ffa45c', red: '#ff6f6f', white: '#f3efe6', grey: '#8f8a99', ink: '#1b1822' };

(() => {
  // The grainy edge a crayon leaves on rough paper. Two strengths: drawings, and text/buttons.
  const defs = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
    <filter id="wax" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="3" result="grain"/>
      <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.6 1.62" result="holes"/>
      <feComposite in="SourceGraphic" in2="holes" operator="in" result="waxed"/>
      <feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="2" seed="9" result="warp"/>
      <feDisplacementMap in="waxed" in2="warp" scale="2.5" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id="wax-light" x="-5%" y="-10%" width="110%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="2" seed="5" result="grain"/>
      <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.3 1.45" result="holes"/>
      <feComposite in="SourceGraphic" in2="holes" operator="in"/>
    </filter></svg>`;
  document.body.insertAdjacentHTML('afterbegin', defs);
})();

const crayonRand = seed => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const crayonHash = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483647, 7) || 1;

function crayon(svg, shapes, seedName) {
  const NS = 'http://www.w3.org/2000/svg', C = CRAYON;
  const R = crayonRand(crayonHash(seedName));
  const f = p => p[0].toFixed(1) + ' ' + p[1].toFixed(1);
  const mk = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]); parent?.append(e); return e; };
  const smooth = (pts, closed) => {
    if (pts.length < 3) return 'M' + pts.map(f).join('L');
    const n = pts.length, P = closed ? [pts[n - 1], ...pts, pts[0], pts[1]] : [pts[0], ...pts, pts[n - 1]];
    let d = 'M' + f(P[1]);
    for (let i = 1; i < P.length - 2; i++) {
      const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
      d += 'C' + f([p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]) + ' ' + f([p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]) + ' ' + f(p2);
    }
    return d;
  };
  const densify = (pts, closed, step) => {
    const out = [], list = closed ? [...pts, pts[0]] : pts;
    for (let i = 0; i < list.length - 1; i++) {
      const [a, b] = [list[i], list[i + 1]], k = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
      for (let j = 0; j < k; j++) out.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]);
    }
    if (!closed) out.push(list[list.length - 1]);
    return out;
  };
  const rectPts = ({ x, y, w, h, r = 10 }) => {
    r = Math.min(r, w / 2, h / 2);
    const pts = [], arc = (cx, cy, a0) => { for (let i = 0; i <= 3; i++) { const a = a0 + i * Math.PI / 6; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
    arc(x + w - r, y + r, -Math.PI / 2); arc(x + w - r, y + h - r, 0); arc(x + r, y + h - r, Math.PI / 2); arc(x + r, y + r, Math.PI);
    return pts;
  };
  const ellPts = ({ cx, cy, rx, ry = rx }, overshoot) => {
    const n = Math.max(14, Math.round((rx + ry) / 5)), a0 = R() * Math.PI * 2, over = overshoot ? 0.08 + R() * 0.2 : 0, pts = [];
    for (let i = 0; i <= n * (1 + over); i++) { const a = a0 + i / n * Math.PI * 2, k = 1 + (R() - 0.5) * 0.05; pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]); }
    return pts;
  };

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
    const base = densify(p.t === 'rect' ? rectPts(p) : p.t === 'ell' ? ellPts(p, !p.fill) : p.pts, closed, 24);
    if (p.fill) {
      const fc = C[p.fill] || p.fill, id = 'cl' + crayon.n++;
      const cp = mk('clipPath', { id }, defs);
      const a = p.t === 'rect' ? ['rect', { x: p.x, y: p.y, width: p.w, height: p.h, rx: Math.min(p.r ?? 10, p.w / 2, p.h / 2) }]
        : p.t === 'ell' ? ['ellipse', { cx: p.cx, cy: p.cy, rx: p.rx, ry: p.ry ?? p.rx }] : ['polygon', { points: p.pts.map(q => q.join(',')).join(' ') }];
      mk(a[0], a[1], cp);
      const box = base.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [1e9, 1e9, -1e9, -1e9]);
      const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2, D = Math.hypot(box[2] - box[0], box[3] - box[1]) / 2 + 6;
      const gap = p.gap ?? Math.max(5, Math.min(9, D / 6)), ang = p.ang ?? (R() * 50 - 25);
      const fg = mk('g', { 'clip-path': `url(#${id})` }, g);
      mk(a[0], { ...a[1], fill: fc, opacity: 0.25, class: 'k-t', style: `--i:${i}` }, fg);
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
crayon.n = 0;

// Little building blocks
const cr = {
  wavy: (x, y, w, c = 'white', amp = 2.5, sw = 2.6) => ({ t: 'line', c, sw, passes: 1, pts: (n => Array.from({ length: n + 1 }, (_, k) => [x + w * k / n, y + (k % 2 ? amp : -amp)]))(Math.max(3, Math.round(w / 14))) }),
  dot: (cx, cy, r, fill, c) => ({ t: 'ell', cx, cy, rx: r, fill, c: c || fill, sw: 2 }),
  tick: (x, y, s = 1, c = 'grass') => ({ t: 'line', c, sw: 4.5 * Math.min(1.4, s), pts: [[x, y + 10 * s], [x + 9 * s, y + 20 * s], [x + 26 * s, y - 4 * s]] }),
  cross: (x, y, s = 1, c = 'red') => [{ t: 'line', c, sw: 4.5, passes: 1, pts: [[x, y], [x + 20 * s, y + 20 * s]] }, { t: 'line', c, sw: 4.5, passes: 1, pts: [[x + 20 * s, y], [x, y + 20 * s]] }],
  star: (cx, cy, r, c) => ({ t: 'poly', c, fill: c, sw: 2.4, gap: 4, pts: Array.from({ length: 10 }, (_, k) => { const a = -Math.PI / 2 + k * Math.PI / 5, q = k % 2 ? r * 0.45 : r; return [cx + Math.cos(a) * q, cy + Math.sin(a) * q]; }) }),
  arc: (cx, cy, r, a0, a1, c, sw, n = 24) => ({ t: 'line', c, sw, passes: 1, j: 2, pts: Array.from({ length: n + 1 }, (_, k) => { const a = a0 + (a1 - a0) * k / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; }) }),
};

// Crooked crayon letters for a heading: returns HTML.
function crayonWords(text, seed) {
  const R = crayonRand(crayonHash('w' + seed + text));
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<span class="kid" aria-label="${esc(text)}">` + text.split(' ').map(w => `<span class="w" aria-hidden="true">${[...w].map(ch =>
    `<b style="--r:${((R() - 0.5) * 9).toFixed(1)}deg;--y:${((R() - 0.5) * 0.09).toFixed(3)}em">${esc(ch)}</b>`).join('')}</span>`).join(' ') + '</span>';
}

// Draw now, with the stroke-by-stroke animation.
function crayonDrawIn(svg) {
  svg.classList.remove('drawn');
  void svg.getBoundingClientRect();
  requestAnimationFrame(() => requestAnimationFrame(() => svg.classList.add('drawn')));
}
