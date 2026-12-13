// Pages, drawn in Aura's crayon style: graphite paper, wax-crayon outlines, handwritten headings.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const COLORS = ['var(--sky)', 'var(--lilac)', 'var(--pink)', 'var(--sun)', 'var(--grass)', 'var(--tang)'];
export function kid(text, seed = 7, colored = true) {
  let r = seed;
  const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  let n = 0;
  return [...text].map(ch => {
    if (ch === ' ') return '<i> </i>';
    const a = ((rnd() - .5) * 12).toFixed(1), y = ((rnd() - .5) * 6).toFixed(1);
    const c = colored ? `;color:${COLORS[n++ % COLORS.length]}` : '';
    return `<b style="--r:${a}deg;--y:${y}px${c}">${esc(ch)}</b>`;
  }).join('');
}

const GRAIN = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300'%3E%3Cfilter id='p'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.75' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .08 0'/%3E%3C/filter%3E%3Crect width='300' height='300' filter='url(%23p)'/%3E%3C/svg%3E\")";

const CSS = `
:root { color-scheme: dark; --bg: #1c1c1e; --card: #232326; --fg: #f3efe6; --fg2: #cdc9c1; --muted: #8f8b94; --line: rgba(243,239,230,.16);
  --sky: #7cc6fe; --lilac: #c4a7ff; --pink: #ff9ecf; --sun: #ffd35c; --grass: #8fe388; --tang: #ffa45c; --red: #ff6f6f; --ink: #1b1822;
  --link: var(--sky); --visited: var(--lilac);
  --hand: "Segoe Print", "Comic Sans MS", "Chalkboard SE", cursive; --font: "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
  --wob: 16px 9px 15px 8px / 9px 15px 8px 16px; }
@media (prefers-color-scheme: light) { :root { color-scheme: light; --bg: #f5f4f0; --card: #fffefb; --fg: #1b1822; --fg2: #3e3a45; --muted: #6e6a75; --line: rgba(27,24,34,.16);
  --link: #1d6db0; --visited: #6a45c6; --sun: #e0a800; --grass: #2f9c4a; } }
* { box-sizing: border-box; }
html { background: var(--bg) ${GRAIN}; }
body { margin: 0; color: var(--fg); font: 15px/1.55 var(--font); -webkit-font-smoothing: antialiased; min-height: 100vh; display: flex; flex-direction: column; }
a { color: inherit; }
.hand { font-family: var(--hand); }
.kid { font-family: var(--hand); font-weight: 700; white-space: nowrap; filter: url(#wax-light); }
.kid b { display: inline-block; transform: translateY(var(--y)) rotate(var(--r)); font-weight: 700; }
.kid i { font-style: normal; display: inline-block; width: .3em; }
:focus-visible { outline: 2.5px solid var(--sky); outline-offset: 3px; border-radius: 6px; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }

/* crayon outline helper */
.crayon { position: relative; isolation: isolate; border-radius: var(--wob); }
.crayon::before { content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; z-index: 2;
  box-shadow: inset 0 0 0 2.5px color-mix(in srgb, var(--fg) 45%, transparent); filter: url(#wax-light); }

/* search box */
.box { display: flex; align-items: center; background: var(--card); height: 48px; padding: 0 6px 0 18px; }
.box:focus-within::before { box-shadow: inset 0 0 0 3px var(--sky); }
.box input[type=search], .box input[type=text] { flex: 1; min-width: 0; border: 0; background: none; color: var(--fg); font: 16px var(--font); outline: 0; height: 100%; }
.box input::-webkit-search-cancel-button { display: none; }
.box button { width: 38px; height: 38px; border: 0; border-radius: 50% 46% 52% 48%; background: none; color: var(--fg2); cursor: pointer; display: grid; place-items: center; }
.box button:hover { color: var(--fg); background: color-mix(in srgb, var(--fg) 8%, transparent); }
.box svg { width: 20px; height: 20px; filter: url(#wax-light); }

/* home */
.home { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 40px 20px 12vh; text-align: center; }
.home .logo { width: 92px; height: 92px; filter: drop-shadow(0 10px 24px rgba(0,0,0,.35)); }
.home h1 { font-size: clamp(40px, 7vw, 62px); margin: 10px 0 26px; line-height: 1.1; }
.home .box { width: min(600px, 100%); height: 56px; }
.home .box input { font-size: 17px; }
.home p { color: var(--fg2); margin: 22px 0 0; font-size: 15px; }
.promises { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; margin-top: 18px; padding: 0; list-style: none; }
.promises li { font: 700 13px var(--hand); padding: 4px 12px; border-radius: var(--wob); transform: rotate(var(--r)); color: var(--ink);
  background: repeating-linear-gradient(-28deg, var(--c) 0 5px, color-mix(in srgb, var(--c) 80%, #000) 5px 8px); filter: url(#wax-light); }

/* results header */
.top { display: flex; align-items: center; gap: 18px; padding: 18px 28px 10px; }
.brand { display: flex; align-items: center; gap: 8px; text-decoration: none; flex: none; }
.brand img { width: 34px; height: 34px; }
.brand .kid { font-size: 22px; }
.top .box { flex: 1; max-width: 660px; }
.tabs { display: flex; gap: 6px; padding: 0 28px 0 calc(28px + 34px + 8px + 72px + 18px); border-bottom: 2px dashed var(--line); }
.tabs a { font: 700 14.5px var(--hand); color: var(--fg2); text-decoration: none; padding: 8px 12px 10px; }
.tabs a:hover { color: var(--fg); }
.tabs a.on { color: var(--fg); text-decoration: underline wavy var(--sky) 2.5px; text-underline-offset: 8px; text-decoration-skip-ink: none; }

.page { display: grid; grid-template-columns: minmax(0, 660px) minmax(0, 340px); gap: 48px; padding: 18px 28px 40px calc(28px + 34px + 8px + 72px + 18px); flex: 1; }
.page.wide { grid-template-columns: minmax(0, 1fr); padding-right: 28px; }
.meta { color: var(--muted); font-size: 13px; margin: 0 0 14px; }

/* web results */
.r { margin: 0 0 26px; }
.r .site { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--fg2); text-decoration: none; min-width: 0; }
.r .site img { width: 18px; height: 18px; border-radius: 5px; background: color-mix(in srgb, var(--fg) 10%, transparent); flex: none; }
.r .site span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.r .site .path { color: var(--muted); }
.r h2 { margin: 4px 0 4px; font: 700 18px/1.4 var(--hand); }
.r h2 a { color: var(--link); text-decoration: none; }
.r h2 a:visited { color: var(--visited); }
.r h2 a:hover { text-decoration: underline wavy 1.5px; text-underline-offset: 5px; text-decoration-skip-ink: none; }
.r p { margin: 0; color: var(--fg2); font-size: 14.5px; max-width: 64ch; }
.r .age { color: var(--muted); }
.r .age::after { content: " — "; }
.r.first h2 { font-size: 20px; }
.r .sitelinks { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 6px; font-size: 13.5px; }
.r .sitelinks a { color: var(--link); text-decoration: none; }
.r .sitelinks a:hover { text-decoration: underline wavy 1.5px; text-underline-offset: 4px; }

/* answer card */
.side { position: relative; }
.card { background: var(--card); padding: 18px 20px 20px; position: sticky; top: 18px; }
.card h3 { font: 700 22px/1.3 var(--hand); margin: 0; }
.card .desc { color: var(--muted); font-size: 13px; margin: 2px 0 10px; }
.card p { font-size: 14px; color: var(--fg2); margin: 0 0 12px; display: -webkit-box; -webkit-line-clamp: 9; -webkit-box-orient: vertical; overflow: hidden; }
.card .pic { float: right; width: 110px; max-height: 150px; object-fit: cover; margin: 2px 0 8px 14px; border-radius: 12px 8px 13px 7px; }
.card a.more { font: 700 14px var(--hand); color: var(--link); text-decoration: underline wavy 1.5px; text-underline-offset: 5px; }
.card .src { color: var(--muted); font-size: 12px; margin-top: 14px; clear: both; }
.card .big { font: 700 40px/1.2 var(--hand); color: var(--sun); margin: 4px 0 0; word-break: break-all; }
.card .expr { color: var(--fg2); font-size: 15px; }
.wx { display: flex; align-items: center; gap: 14px; margin: 6px 0 10px; }
.wx svg { width: 64px; height: 64px; flex: none; }
.wx .big { margin: 0; }
.days { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 12px; }
.days div { text-align: center; font-size: 13px; color: var(--fg2); padding: 8px 4px; border-radius: 12px 8px 13px 7px; background: color-mix(in srgb, var(--fg) 5%, transparent); }
.days b { display: block; font: 700 13px var(--hand); color: var(--fg); }
.days svg { width: 30px; height: 30px; display: block; margin: 2px auto; }
.doodle { fill: none; stroke-linecap: round; stroke-linejoin: round; filter: url(#wax); }

/* news */
.n { display: flex; gap: 16px; margin: 0 0 24px; }
.n > div { flex: 1; min-width: 0; }
.n h2 { margin: 2px 0 4px; font: 700 17px/1.4 var(--hand); }
.n h2 a { color: var(--link); text-decoration: none; }
.n h2 a:hover { text-decoration: underline wavy 1.5px; text-underline-offset: 5px; }
.n .by { font-size: 13px; color: var(--muted); }
.n p { margin: 0; font-size: 14px; color: var(--fg2); }
.n img { width: 132px; height: 84px; object-fit: cover; border-radius: 14px 8px 13px 9px; flex: none; background: var(--card); }

/* images */
.grid { columns: 5 210px; column-gap: 14px; }
.grid a { display: block; break-inside: avoid; margin: 0 0 14px; text-decoration: none; position: relative; border-radius: var(--wob); overflow: hidden; background: var(--card); }
.grid img { display: block; width: 100%; height: auto; }
.grid span { position: absolute; left: 0; right: 0; bottom: 0; padding: 22px 10px 8px; font-size: 12px; color: #fff; background: linear-gradient(transparent, rgba(0,0,0,.72)); opacity: 0; transition: opacity .15s; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.grid a:hover span, .grid a:focus-visible span { opacity: 1; }

/* pager + buttons */
.pager { display: flex; gap: 12px; margin: 10px 0 0; }
.btn { display: inline-flex; align-items: center; height: 40px; padding: 0 20px; font: 700 14px var(--hand); text-decoration: none; color: var(--fg); position: relative; isolation: isolate; border-radius: var(--wob); }
.btn::before { content: ""; position: absolute; inset: 0; z-index: -1; border-radius: inherit; box-shadow: inset 0 0 0 2.5px color-mix(in srgb, var(--fg) 45%, transparent); filter: url(#wax-light); }
.btn.go { color: var(--ink); }
.btn.go::before { box-shadow: none; background: repeating-linear-gradient(-28deg, var(--sun) 0 6px, color-mix(in srgb, var(--sun) 80%, #000) 6px 9px); }
.btn:hover { transform: rotate(-1.5deg); }

.empty { padding: 30px 0; }
.empty h2 { font: 700 24px var(--hand); margin: 0 0 6px; }
.empty p { color: var(--fg2); margin: 0; }

footer { color: var(--muted); font-size: 12.5px; padding: 18px 28px 22px; border-top: 2px dashed var(--line); text-align: center; }
footer b { font-family: var(--hand); color: var(--fg2); }

@media (max-width: 1100px) { .page { grid-template-columns: minmax(0, 1fr); } .side { order: -1; } .card { position: static; } }
@media (max-width: 760px) {
  .top { padding: 12px 14px 8px; gap: 10px; } .brand .kid { display: none; }
  .tabs, .page { padding-left: 14px; padding-right: 14px; } .page { gap: 18px; }
  .n img { width: 92px; height: 64px; }
}
@media (prefers-reduced-motion: reduce) { * { transition: none !important; } .btn:hover { transform: none; } }
`;

const FILTERS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">
<filter id="wax" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="3" result="g"/><feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.6 1.62" result="h"/><feComposite in="SourceGraphic" in2="h" operator="in" result="c"/><feDisplacementMap in="c" in2="g" scale="2.5"/></filter>
<filter id="wax-light" x="-5%" y="-10%" width="110%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="2" seed="5" result="g"/><feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.3 1.45" result="h"/><feComposite in="SourceGraphic" in2="h" operator="in"/></filter>
</svg>`;

const LENS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.2"/><path d="M15.2 15.4 20.5 20.6"/></svg>';

export function page({ title, body, status = 200, indexable = false }) {
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="referrer" content="no-referrer">${indexable ? '' : '<meta name="robots" content="noindex,nofollow">'}
<link rel="icon" href="/favicon-32.png"><style>${CSS}</style></head><body>${FILTERS}${body}</body></html>`;
  return new Response(html, { status, headers: {
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
    'content-security-policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    'x-content-type-options': 'nosniff', 'permissions-policy': 'interest-cohort=(), browsing-topics=()',
  } });
}

const searchBox = (q = '', t = 'web', big = false) => `<form class="box crayon" action="/search" role="search">
<label class="sr" for="q">Search</label><input id="q" type="search" name="q" value="${esc(q)}" placeholder="${big ? 'Search the web privately' : ''}" autocomplete="off" spellcheck="false" ${big ? 'autofocus' : ''} enterkeyhint="search">
${t !== 'web' ? `<input type="hidden" name="t" value="${esc(t)}">` : ''}<button type="submit" aria-label="Search">${LENS}</button></form>`;

const FOOT = `<footer><b>Aura Search</b> keeps no logs and sets no cookies. Private web, news, and image search for everyone.</footer>`;

export function home() {
  const pr = [['No ads', 'var(--sun)', -3], ['No tracking', 'var(--grass)', 2], ['No search history', 'var(--pink)', -1.5]];
  return page({ title: 'Aura Search', indexable: true, body: `<main class="home">
<img class="logo" src="/logo.svg" alt="" width="92" height="92">
<h1 class="kid">${kid('aura search', 11)}</h1>
${searchBox('', 'web', true)}
<ul class="promises">${pr.map(([t, c, r]) => `<li style="--c:${c};--r:${r}deg">${t}</li>`).join('')}</ul>
</main>${FOOT}` });
}

export function locked() {
  return page({ status: 403, title: 'Aura Search', body: `<main class="home">
<img class="logo" src="/logo.svg" alt="" width="92" height="92">
<h1 class="kid">${kid('aura search', 11)}</h1>
<p style="font-size:17px;margin:0 0 22px">Aura Search only works inside the Aura browser.</p>
<a class="btn go" href="https://aura.itsmello.cloud/">Get Aura</a>
</main>` });
}

function shell(q, t, inner, wide = false) {
  const tab = (k, n) => `<a href="/search?q=${encodeURIComponent(q)}${k === 'web' ? '' : '&t=' + k}"${t === k ? ' class="on" aria-current="page"' : ''}>${n}</a>`;
  return page({ title: `${q} — Aura Search`, body: `<header class="top"><a class="brand" href="/" aria-label="Aura Search home"><img src="/logo.svg" alt="" width="34" height="34"><span class="kid">${kid('aura', 11)}</span></a>${searchBox(q, t)}</header>
<nav class="tabs" aria-label="Search type">${tab('web', 'Web')}${tab('images', 'Images')}${tab('news', 'News')}</nav>
<main class="page${wide ? ' wide' : ''}">${inner}</main>${FOOT}` });
}

const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const crumbs = u => { try { const p = new URL(u).pathname.split('/').filter(Boolean).map(s => { try { return decodeURIComponent(s); } catch { return s; } }); return p.length ? ' › ' + p.slice(0, 3).join(' › ').slice(0, 60) : ''; } catch { return ''; } };

function pager(q, t, p, more) {
  const href = n => `/search?q=${encodeURIComponent(q)}${t === 'web' ? '' : '&t=' + t}${n > 1 ? '&p=' + n : ''}`;
  if (p <= 1 && !more) return '';
  return `<nav class="pager" aria-label="More results">${p > 1 ? `<a class="btn" href="${href(p - 1)}">Previous page</a>` : ''}${more ? `<a class="btn go" href="${href(p + 1)}">More results</a>` : ''}</nav>`;
}

const empty = (q, down) => down
  ? `<div class="empty"><h2>The search sources didn't answer</h2><p>Search sources are temporarily busy. Try again in a moment.</p></div>`
  : `<div class="empty"><h2>Nothing found for “${esc(q)}”</h2><p>Try fewer or different words, or check the spelling.</p></div>`;

// ── doodled weather icons ──
const WX = {
  sun: '<circle cx="32" cy="32" r="11" stroke="var(--sun)" stroke-width="4"/><path stroke="var(--sun)" stroke-width="3.5" d="M32 8v8M32 48v8M8 32h8M48 32h8M15 15l5.5 5.5M43.5 43.5 49 49M49 15l-5.5 5.5M20.5 43.5 15 49"/>',
  cloud: '<path stroke="var(--fg)" stroke-width="3.5" d="M18 44h28a9 9 0 0 0 0-18 13 13 0 0 0-25-3 10 10 0 0 0-3 21z"/>',
  fog: '<path stroke="var(--muted)" stroke-width="3.5" d="M12 26h40M8 34h44M14 42h36"/>',
  rain: '<path stroke="var(--fg)" stroke-width="3.5" d="M18 36h28a9 9 0 0 0 0-18 13 13 0 0 0-25-3 10 10 0 0 0-3 21z"/><path stroke="var(--sky)" stroke-width="3.5" d="M22 44l-3 8M32 44l-3 8M42 44l-3 8"/>',
  snow: '<path stroke="var(--fg)" stroke-width="3.5" d="M18 36h28a9 9 0 0 0 0-18 13 13 0 0 0-25-3 10 10 0 0 0-3 21z"/><path stroke="var(--sky)" stroke-width="3" d="M22 46v6M19 49h6M32 46v6M29 49h6M42 46v6M39 49h6"/>',
  storm: '<path stroke="var(--fg)" stroke-width="3.5" d="M18 36h28a9 9 0 0 0 0-18 13 13 0 0 0-25-3 10 10 0 0 0-3 21z"/><path stroke="var(--sun)" stroke-width="3.5" d="M33 38l-6 9h8l-5 9"/>',
};
const wxIcon = k => `<svg viewBox="0 0 64 64" class="doodle" aria-hidden="true">${WX[k] || WX.cloud}</svg>`;

function answerCard(a) {
  if (!a) return '';
  if (a.kind === 'calc') return `<aside class="side"><div class="card crayon"><div class="expr">${esc(a.expr)} =</div><div class="big">${esc(a.value)}</div></div></aside>`;
  if (a.kind === 'convert') return `<aside class="side"><div class="card crayon"><div class="expr">${esc(a.from)} =</div><div class="big">${esc(a.to)}</div></div></aside>`;
  if (a.kind === 'weather') return `<aside class="side"><div class="card crayon"><h3>${esc(a.place)}</h3>
<div class="wx">${wxIcon(a.icon)}<div><div class="big">${esc(a.temp)}</div><div class="expr">${esc(a.label)}</div></div></div>
<div class="desc">Wind ${esc(a.wind)} · Humidity ${esc(a.humidity)}</div>
<div class="days">${a.days.map(d => `<div><b>${esc(d.day)}</b>${wxIcon(d.icon)}${esc(d.hi)} / ${esc(d.lo)}</div>`).join('')}</div>
<div class="src">Forecast from Open-Meteo</div></div></aside>`;
  if (a.kind === 'wiki') return `<aside class="side"><div class="card crayon">${a.img ? `<img class="pic" src="/img?u=${encodeURIComponent(a.img)}" alt="">` : ''}
<h3>${esc(a.title)}</h3>${a.desc ? `<div class="desc">${esc(a.desc)}</div>` : ''}<p>${esc(a.text)}</p>
${a.url ? `<a class="more" href="${esc(a.url)}" rel="noreferrer">${a.sourceLabel ? 'Read more' : 'Read more on Wikipedia'}</a>` : ''}<div class="src">${esc(a.sourceLabel || 'From Wikipedia, the free encyclopedia')}</div></div></aside>`;
  return '';
}

export function webPage(q, p, results, answer, down) {
  const list = results.length ? results.map((r, i) => {
    const host = hostOf(r.url) || r.host;
    const href = r.url || `/go?b=${encodeURIComponent(r.go)}`;
    const sl = r.sitelinks?.length ? `<div class="sitelinks">${r.sitelinks.map(s => `<a href="${esc(s.url)}" rel="noreferrer">${esc(s.title)}</a>`).join('')}</div>` : '';
    return `<article class="r${i === 0 && p === 1 ? ' first' : ''}"><a class="site" href="${esc(href)}" rel="noreferrer" tabindex="-1"><img src="/ico?h=${encodeURIComponent(host)}" alt="" width="18" height="18" loading="lazy"><span>${esc(host)}</span><span class="path">${esc(r.url ? crumbs(r.url) : (r.path ? ' ' + r.path : ''))}</span></a>
<h2><a href="${esc(href)}" rel="noreferrer">${esc(r.title)}</a></h2>${r.snippet || r.age ? `<p>${r.age ? `<span class="age">${esc(r.age)}</span>` : ''}${esc(r.snippet)}</p>` : ''}${sl}</article>`;
  }).join('') : empty(q, down);
  return shell(q, 'web', `<section aria-label="Results">${list}${pager(q, 'web', p, results.length >= 8)}</section>${answerCard(answer)}`);
}

export function newsPage(q, p, items, down) {
  const list = items.length ? items.map(n => `<article class="n"><div><div class="by">${esc(n.by)}${n.age ? ' · ' + esc(n.age) : ''}</div>
<h2><a href="${esc(n.url)}" rel="noreferrer">${esc(n.title)}</a></h2><p>${esc(n.snippet)}</p></div>${n.thumb ? `<img src="/img?u=${encodeURIComponent(n.thumb)}" alt="" loading="lazy">` : ''}</article>`).join('') : empty(q, down);
  return shell(q, 'news', `<section aria-label="News">${list}${pager(q, 'news', p, items.length >= 8)}</section>`);
}

export function imagesPage(q, p, items) {
  const grid = items.length ? `<div class="grid">${items.map(x => `<a href="${esc(x.page)}" rel="noreferrer"><img src="/img?u=${encodeURIComponent(x.thumb)}" alt="${esc(x.title)}" loading="lazy"${x.w && x.h ? ` width="${x.w}" height="${x.h}"` : ''}><span>${esc(x.title || x.src)}</span></a>`).join('')}</div>` : empty(q, false);
  return shell(q, 'images', `<section aria-label="Images"><p class="meta">Free-to-use pictures from Openverse and Wikimedia Commons.</p>${grid}${pager(q, 'images', p, items.length >= 20)}</section>`, true);
}
