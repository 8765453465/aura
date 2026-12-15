// First-run welcome, drawn in wax crayon on black paper. Shown once, over everything, until the person finishes or skips it.
// Every choice applies the moment it is made, so what they see behind it is real.
'use strict';
let ob = null; // { step, dir, imported: {browser: count} }

const OB_SWATCHES = SPACE_SWATCHES.filter(([, n]) => n !== 'Graphite').slice(0, 7);
const OB_STEPS = ['welcome', 'look', 'tabs', 'privacy', 'bring', 'done'];

// ── The crayon drawing for each step ──
const OB_ART = {
  welcome: () => [
    cr.arc(180, 120, 74, 0, Math.PI * 2.08, 'sky', 22, 40), cr.arc(180, 120, 70, 0.4, Math.PI * 2.1, 'lilac', 13, 40), cr.arc(180, 120, 67, 1, Math.PI * 2.2, 'pink', 6, 40),
    cr.star(60, 52, 16, 'sun'), cr.star(300, 70, 11, 'pink'), cr.star(290, 190, 14, 'sky'), cr.star(80, 196, 9, 'lilac'), cr.star(330, 140, 6, 'white'), cr.star(30, 130, 7, 'white'),
    ...[[100, 40], [250, 30]].map(([x, y]) => ({ t: 'line', c: 'sun', sw: 2.6, passes: 1, pts: [[x, y], [x + 8, y - 12]] })),
  ],
  look: s => {
    const c = sp().color || CRAYON.sky, light = s.theme === 'light';
    return [
      { t: 'rect', x: 20, y: 14, w: 320, h: 196, r: 18, sw: 3.6 },
      { t: 'rect', x: 30, y: 24, w: 80, h: 176, r: 12, fill: c, c, gap: 7 },
      ...[0, 1, 2, 3].map(k => cr.dot(46, 50 + k * 28, 5, CRAYON.ink, CRAYON.ink)), ...[0, 1, 2, 3].map(k => cr.wavy(58, 50 + k * 28, 40 - (k % 2) * 8, CRAYON.ink, 1.6, 2.2)),
      { t: 'rect', x: 120, y: 46, w: 210, h: 154, r: 12, sw: 2.8, ...(light ? { fill: '#f3efe6', gap: 9, op: 0.6 } : {}) },
      { t: 'rect', x: 160, y: 22, w: 130, h: 16, r: 8, c: 'grey', sw: 2.2, passes: 1 },
      cr.dot(296, 80, 16, 'sun'),
      { t: 'poly', pts: [[122, 170], [180, 138], [240, 160], [300, 130], [328, 150], [328, 198], [122, 198]], fill: 'grass', c: 'grass', gap: 6 },
      cr.wavy(140, 80, 90, light ? CRAYON.ink : 'white', 2, 2.4), cr.wavy(140, 102, 60, 'grey', 2, 2.2),
    ];
  },
  side: () => [{ t: 'rect', x: 8, y: 8, w: 144, h: 84, r: 10, sw: 3 }, { t: 'rect', x: 14, y: 14, w: 40, h: 72, r: 7, fill: 'sky', c: 'sky', gap: 5 },
    ...[0, 1, 2, 3].map(k => cr.wavy(20, 26 + k * 15, 26, CRAYON.ink, 1.3, 2)), cr.wavy(66, 30, 70, 'grey', 1.6, 2), cr.wavy(66, 48, 50, 'grey', 1.6, 2)],
  top: () => [{ t: 'rect', x: 8, y: 22, w: 144, h: 70, r: 10, sw: 3 },
    ...[[12, 'sky'], [50, 'grey'], [88, 'grey']].map(([x, c]) => ({ t: 'rect', x, y: 8, w: 34, h: 16, r: 5, fill: c, c, gap: 4, sw: 2 })),
    cr.wavy(22, 44, 100, 'grey', 1.6, 2), cr.wavy(22, 62, 70, 'grey', 1.6, 2)],
  privacy: () => {
    const cx = 180, cy = 120, r = 92, out = [];
    const rim = k => [cx - r + k * (2 * r / 3), cy], mid = k => [cx - r + (k + 0.5) * (2 * r / 3), cy - 12], top = [cx, cy - r];
    const arcPts = (a0, a1) => Array.from({ length: 9 }, (_, n) => { const a = a0 + (a1 - a0) * n / 8; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
    out.push({ t: 'poly', pts: [top, ...arcPts(-Math.PI / 2, -Math.PI).slice(1), mid(0), rim(1)], fill: 'sky', c: 'white', sw: 3, gap: 7 });
    out.push({ t: 'poly', pts: [top, rim(1), mid(1), rim(2)], fill: 'lilac', c: 'white', sw: 3, gap: 7 });
    out.push({ t: 'poly', pts: [top, rim(2), mid(2), ...arcPts(0, -Math.PI / 2).slice(0, -1)], fill: 'pink', c: 'white', sw: 3, gap: 7 });
    out.push({ t: 'line', c: 'white', sw: 4, pts: [[cx, cy], [cx, cy + 56], [cx - 10, cy + 64]] });
    out.push({ t: 'rect', x: cx - 50, y: cy + 70, w: 100, h: 44, r: 6, sw: 2.6 }, cr.wavy(cx - 38, cy + 86, 70, 'grey', 1.6, 2), cr.wavy(cx - 38, cy + 100, 46, 'grey', 1.6, 2));
    [[44, 26, -12], [298, 34, 14], [310, 110, 8]].forEach(([x, y, rot]) => out.push(
      { t: 'rect', x, y, w: 42, h: 28, r: 4, fill: 'red', c: 'red', sw: 2, gap: 4 }, { t: 'text', x: x + 21, y: y + 19, text: 'AD', s: 13, c: CRAYON.ink, a: 'middle', rot },
      { t: 'line', c: 'white', sw: 1.8, passes: 1, pts: x < cx ? [[x + 46, y + 32], [x + 58, y + 42]] : [[x - 4, y + 32], [x - 16, y + 42]] }));
    return out;
  },
  bring: () => [
    { t: 'rect', x: 20, y: 40, w: 120, h: 90, r: 12, sw: 3.2 }, { t: 'rect', x: 28, y: 48, w: 104, h: 14, r: 5, c: 'grey', sw: 2, passes: 1 },
    cr.star(56, 92, 13, 'sun'), cr.star(92, 100, 10, 'pink'), cr.star(118, 84, 7, 'sky'),
    { t: 'line', c: 'white', sw: 3.4, pts: [[150, 96], [190, 80], [228, 96]] }, { t: 'line', c: 'white', sw: 3.4, passes: 1, pts: [[214, 84], [228, 96], [212, 104]] },
    { t: 'rect', x: 244, y: 92, w: 96, h: 70, r: 6, fill: 'tang', c: 'tang', gap: 7 },
    { t: 'poly', pts: [[244, 92], [226, 66], [272, 66], [290, 92]], fill: 'tang', c: 'tang', gap: 6, op: 0.7 }, { t: 'poly', pts: [[340, 92], [358, 66], [312, 66], [290, 92]], fill: 'tang', c: 'tang', gap: 6, op: 0.7 },
    cr.star(292, 52, 9, 'sun'),
  ],
  done: () => ['red', 'tang', 'sun', 'grass', 'sky', 'lilac'].map((c, k) => cr.arc(180, 170, 140 - k * 13, Math.PI, Math.PI * 2, c, 12)).concat(
    [[30, 166], [262, 168]].flatMap(([x, y]) => [cr.dot(x, y, 18, 'white'), cr.dot(x + 22, y - 9, 20, 'white'), cr.dot(x + 44, y, 16, 'white')]),
    [cr.star(180, 72, 14, 'sun')]),
};

function maybeOnboard() {
  if (ob || !st || st.settings.onboarded) return;
  openOnboarding();
}

function openOnboarding() {
  if (ob) return;
  if (pageKind) closePage();
  if (overlay) closeOverlay();
  ob = { step: 0, dir: 1, imported: {} };
  const el = document.createElement('div');
  el.id = 'onboard';
  el.innerHTML = `<div class="ob-drag"></div><div class="ob-card" role="dialog" aria-modal="true" aria-label="Welcome to Aura">
    <div class="ob-progress" aria-hidden="true">${OB_STEPS.slice(1).map(() => '<i></i>').join('')}</div>
    <div class="ob-stage"></div>
    <div class="ob-foot"></div></div>`;
  document.body.appendChild(el);
  cmd('modal', true);
  drawOnboarding();
  requestAnimationFrame(() => el.classList.add('in'));
}

function closeOnboarding() {
  if (!ob) return;
  ob = null;
  cmd('set', 'onboarded', true);
  const el = $('#onboard');
  el.classList.remove('in'); el.classList.add('out');
  setTimeout(() => { el.remove(); if (!pageKind && !overlay) cmd('modal', false); }, 320);
}

function obGo(delta) {
  const next = ob.step + delta;
  if (next < 0) return;
  if (next >= OB_STEPS.length) return closeOnboarding();
  ob.dir = Math.sign(delta); ob.step = next;
  drawOnboarding();
}

function drawOnboarding(redrawArt = true) {
  const root = $('#onboard');
  if (!root || !ob) return;
  const s = st.settings, name = OB_STEPS[ob.step];
  root.style.setProperty('--ob-c', sp().color || CRAYON.sky);
  root.dataset.step = name;
  root.querySelectorAll('.ob-progress i').forEach((d, i) => d.classList.toggle('on', i < ob.step));
  root.querySelector('.ob-progress').style.visibility = ob.step === 0 ? 'hidden' : '';

  const art = (k, vb = '0 0 360 220') => `<svg class="ob-art" data-art="${k}" viewBox="${vb}" aria-hidden="true"></svg>`;
  const pick = (on, attrs, inner) => `<button class="ob-pick ${on ? 'on' : ''}" ${attrs} aria-pressed="${!!on}">${inner}</button>`;
  const views = {
    welcome: () => `<div class="ob-hero">${art('welcome', '0 0 360 230')}
        <h1>${crayonWords('Welcome to Aura', 1)}</h1>
        <p>A calm, private browser for Windows. Ads and trackers are blocked from the very first page you open.</p></div>`,
    look: () => `${art('look')}<h2>${crayonWords('Make it yours', 2)}</h2><p class="ob-sub">Changes show up right away. You can adjust them later in Settings.</p>
      <div class="ob-label">Appearance</div>
      <div class="ob-themes">${[['system', 'Auto', 'Follows Windows'], ['light', 'Light', 'Bright and airy'], ['dark', 'Dark', 'Easy at night']].map(([v, l, d]) =>
        pick(s.theme === v, `data-ob="theme" data-v="${v}"`, `<span class="ob-pl">${l}</span><small>${d}</small>`)).join('')}</div>
      <div class="ob-label">Colour of your first space</div>
      <div class="ob-swatches">${OB_SWATCHES.map(([c, n]) => `<button class="ob-sw ${(sp().color || '').toLowerCase() === c ? 'on' : ''}" data-ob="color" data-v="${c}" style="--c:${c}" title="${n}" aria-label="${n}"></button>`).join('')}</div>`,
    tabs: () => `<h2>${crayonWords('Where should tabs live?', 3)}</h2><p class="ob-sub">Press Ctrl+Shift+S to switch whenever you like.</p>
      <div class="ob-layouts">
        ${pick(s.tabLayout !== 'top', 'data-ob="layout" data-v="side"', `${art('side', '0 0 160 100')}<span class="ob-pl">Sidebar</span><small>Tabs stack down the left, with room for long titles.</small>`)}
        ${pick(s.tabLayout === 'top', 'data-ob="layout" data-v="top"', `${art('top', '0 0 160 100')}<span class="ob-pl">Top</span><small>Classic tabs across the top of the window.</small>`)}
      </div>`,
    privacy: () => `${art('privacy', '0 0 360 200')}<h2>${crayonWords('Ads bounce right off', 4)}</h2><p class="ob-sub">Nothing about your browsing leaves this computer unless you send it.</p>
      <div class="ob-row"><span class="ob-rt"><b>Block ads and trackers</b><small>Pages load faster and follow you around less.</small></span>
        <button class="switch ${s.adblock ? 'on' : ''}" data-ob="adblock" role="switch" aria-checked="${!!s.adblock}" aria-label="Block ads and trackers"></button></div>
      <div class="ob-label">Search with</div>
      <div class="ob-engines">${Object.entries(st.engines).map(([k, n]) => pick(s.searchEngine === k, `data-ob="engine" data-v="${k}"`, `<span class="ob-radio"></span>${esc(n)}${k === 'duckduckgo' ? '<small>Recommended</small>' : ''}`)).join('')}</div>`,
    bring: () => `${art('bring', '0 0 360 180')}<h2>${crayonWords('Bring your bookmarks', 5)}</h2><p class="ob-sub">Copy them from the browser you used before. Your old browser is left untouched.</p>
      <div class="ob-browsers">${[['chrome', 'Chrome'], ['edge', 'Edge'], ['brave', 'Brave'], ['vivaldi', 'Vivaldi'], ['opera', 'Opera']].map(([k, n]) => {
        const r = ob.imported[k];
        return `<button class="ob-br ${r ? 'done' : r === 0 ? 'none' : ''}" data-ob="import" data-v="${k}">${r ? icon('check') : icon('importIn')}<span>${n}</span>${r ? `<small>${r} added</small>` : r === 0 ? '<small>None found</small>' : ''}</button>`;
      }).join('')}</div>
      <div class="ob-row"><span class="ob-rt"><b>Open links in Aura</b><small>Windows will open its Default apps page so you can choose Aura.</small></span>
        <button class="btn" data-ob="default">Set as Default…</button></div>`,
    done: () => `<div class="ob-hero done">${art('done', '0 0 360 190')}<h1>${crayonWords('You’re all set', 6)}</h1><p>A few shortcuts worth knowing:</p></div>
      <div class="ob-keys">${[['Ctrl T', 'New tab or search'], ['Ctrl Shift D', 'Split view'], ['Ctrl \\', 'Hide the sidebar'], ['Ctrl Shift P', 'Float a video']].map(([k, d]) =>
        `<div class="ob-key"><span>${k.split(' ').map(x => `<kbd>${esc(x)}</kbd>`).join('')}</span><small>${d}</small></div>`).join('')}</div>`,
  };

  const stage = root.querySelector('.ob-stage');
  const old = stage.firstElementChild;
  const pane = document.createElement('div');
  pane.className = 'ob-pane';
  pane.style.setProperty('--d', ob.dir);
  pane.innerHTML = views[name]();
  if (old && old.dataset.name !== name) {
    old.classList.add('leave'); old.style.setProperty('--d', ob.dir);
    setTimeout(() => old.remove(), 260);
    stage.appendChild(pane);
  } else { stage.replaceChildren(pane); pane.classList.add('still'); }
  pane.dataset.name = name;
  pane.querySelectorAll('.ob-art').forEach(svg => {
    const k = svg.dataset.art;
    crayon(svg, OB_ART[k](s), 'ob-' + k + (k === 'look' ? sp().color + s.theme : ''));
    if (redrawArt || k === 'look') crayonDrawIn(svg); else svg.classList.add('drawn');
  });

  const last = ob.step === OB_STEPS.length - 1;
  root.querySelector('.ob-foot').innerHTML = ob.step === 0
    ? `<button class="ob-link" data-ob="skip">Skip setup</button><button class="btn primary ob-next" data-ob="next">Get Started</button>`
    : `<button class="ob-link" data-ob="back">Back</button><button class="btn primary ob-next" data-ob="next">${last ? 'Start Browsing' : 'Continue'}</button>`;
  root.querySelector('.ob-next').focus({ preventScroll: true });
}

// Redraw in place (no slide) after a setting changes. Only the picture that shows the choice draws itself again.
function refreshOnboarding() {
  if (!ob) return;
  const stage = $('#onboard .ob-stage');
  const keep = stage?.firstElementChild?.dataset.name;
  if (keep !== OB_STEPS[ob.step]) return;
  stage.replaceChildren();
  drawOnboarding(false);
}

document.addEventListener('click', async e => {
  const b = e.target.closest('#onboard [data-ob]');
  if (!b || !ob) return;
  e.stopPropagation();
  const v = b.dataset.v;
  switch (b.dataset.ob) {
    case 'next': return obGo(1);
    case 'back': return obGo(-1);
    case 'skip': return closeOnboarding();
    case 'theme': await cmd('set', 'theme', v); break;
    case 'color': await cmd('updateSpace', st.activeSpaceId, { color: v }); break;
    case 'layout': await cmd('set', 'tabLayout', v); break;
    case 'adblock': await cmd('set', 'adblock', !st.settings.adblock); break;
    case 'engine': await cmd('set', 'searchEngine', v); break;
    case 'default': cmd('makeDefault'); return;
    case 'import': {
      if (ob.imported[v] !== undefined) return;
      b.classList.add('busy');
      ob.imported[v] = (await cmd('importBookmarks', v)) || 0;
      break;
    }
  }
  setTimeout(refreshOnboarding, 60);
}, true);

document.addEventListener('keydown', e => {
  if (!ob) return;
  if (e.key === 'Enter' && !e.target.closest?.('.ob-pick, .ob-sw, .ob-br, [data-ob="default"], .switch')) { e.preventDefault(); obGo(1); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); }
  else if (e.key === 'ArrowLeft' && !e.target.closest?.('input')) obGo(-1);
  else if (e.key === 'ArrowRight' && !e.target.closest?.('input')) obGo(1);
}, true);
