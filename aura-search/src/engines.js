// Where the results come from. Every request is made by this Worker, so the
// engines see Cloudflare, never the person searching.

export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const BOT_UA = 'AuraSearch/1.0 (+https://aura.itsmello.cloud)';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", hellip: '…', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', middot: '·' };
export const decode = s => String(s || '').replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
  return ENT[e.toLowerCase()] ?? m;
});
export const strip = s => decode(String(s || '').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();

function headers(lang) {
  return { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': lang || 'en-US,en;q=0.9' };
}

async function get(url, init = {}, ms = 4500) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...init, signal: ctl.signal }); } finally { clearTimeout(t); }
}

// ── Official Google Search via Serper.dev (optional SERPER_API_KEY secret) ──
export async function serperWeb(q, page, lang, apiKey) {
  if (!apiKey) return { results: [], answer: null };
  const gl = ((lang || '').match(/^[a-z]{2}-([a-z]{2})/i) || [])[1]?.toLowerCase() || 'us';
  const hl = ((lang || '').match(/^([a-z]{2})/i) || [])[1]?.toLowerCase() || 'en';
  const r = await get('https://google.serper.dev/search', {
    method: 'POST',
    headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ q, page, gl, hl, num: 15 }),
  }, 5000);
  if (!r.ok) return { results: [], answer: null };
  const j = await r.json();
  const results = (j.organic || []).filter(x => /^https?:\/\//.test(x.link)).map(x => ({
    title: x.title || x.link,
    url: x.link,
    snippet: x.snippet || '',
    age: x.date || '',
    sitelinks: Array.isArray(x.sitelinks) ? x.sitelinks.slice(0, 4).filter(s => s.title && /^https?:\/\//.test(s.link)).map(s => ({ title: s.title, url: s.link })) : [],
    from: 'google',
  }));
  let answer = null;
  if (j.answerBox?.answer || j.answerBox?.snippet) {
    answer = {
      kind: 'wiki',
      title: j.answerBox.title || q,
      desc: 'Quick answer',
      text: j.answerBox.answer || j.answerBox.snippet,
      url: j.answerBox.link || results[0]?.url || '',
      img: null,
      sourceLabel: 'From Google Search',
    };
  } else if (j.knowledgeGraph?.title && j.knowledgeGraph?.description) {
    answer = {
      kind: 'wiki',
      title: j.knowledgeGraph.title,
      desc: j.knowledgeGraph.type || '',
      text: j.knowledgeGraph.description,
      url: j.knowledgeGraph.descriptionLink || j.knowledgeGraph.website || '',
      img: null,
      sourceLabel: j.knowledgeGraph.descriptionSource ? `From ${j.knowledgeGraph.descriptionSource}` : 'Knowledge panel',
    };
  }
  return { results, answer };
}

export async function serperNews(q, page, lang, apiKey) {
  if (!apiKey) return [];
  const gl = ((lang || '').match(/^[a-z]{2}-([a-z]{2})/i) || [])[1]?.toLowerCase() || 'us';
  const hl = ((lang || '').match(/^([a-z]{2})/i) || [])[1]?.toLowerCase() || 'en';
  const r = await get('https://google.serper.dev/news', {
    method: 'POST',
    headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ q, page, gl, hl, num: 15 }),
  }, 5000);
  if (!r.ok) return [];
  const j = await r.json();
  return (j.news || []).filter(x => /^https?:\/\//.test(x.link)).map(x => ({
    title: x.title || '',
    url: x.link,
    by: x.source || '',
    snippet: x.snippet || '',
    age: x.date || '',
    thumb: null,
  }));
}

export async function serperImages(q, page, lang, apiKey) {
  if (!apiKey) return [];
  const gl = ((lang || '').match(/^[a-z]{2}-([a-z]{2})/i) || [])[1]?.toLowerCase() || 'us';
  const hl = ((lang || '').match(/^([a-z]{2})/i) || [])[1]?.toLowerCase() || 'en';
  const r = await get('https://google.serper.dev/images', {
    method: 'POST',
    headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ q, page, gl, hl, num: 30 }),
  }, 5000);
  if (!r.ok) return [];
  const j = await r.json();
  return (j.images || []).filter(x => x.thumbnailUrl && x.link).map(x => ({
    title: x.title || '',
    page: x.link,
    full: x.imageUrl || x.thumbnailUrl,
    thumb: x.thumbnailUrl,
    w: x.thumbnailWidth,
    h: x.thumbnailHeight,
    src: x.source || 'Google Images',
  }));
}

// ── Official Google Custom Search JSON API (optional GOOGLE_API_KEY + GOOGLE_CX) ──
export async function googleCseWeb(q, page, lang, apiKey, cx) {
  if (!apiKey || !cx) return [];
  const start = (page - 1) * 10 + 1;
  if (start > 91) return [];
  const hl = ((lang || '').match(/^([a-z]{2})/i) || [])[1]?.toLowerCase() || 'en';
  const r = await get(`https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(apiKey)}&cx=${encodeURIComponent(cx)}&q=${encodeURIComponent(q)}&start=${start}&hl=${hl}`, {}, 5000);
  if (!r.ok) return [];
  const j = await r.json();
  return (j.items || []).filter(x => /^https?:\/\//.test(x.link)).map(x => ({
    title: x.title || x.link,
    url: x.link,
    snippet: x.snippet || '',
    from: 'google',
  }));
}

// ── Official Brave Search API (optional BRAVE_API_KEY secret) ──
export async function braveApiWeb(q, page, lang, apiKey) {
  if (!apiKey) return [];
  const offset = Math.min(9, page - 1);
  const country = ((lang || '').match(/^[a-z]{2}-([a-z]{2})/i) || [])[1]?.toUpperCase() || 'US';
  const r = await get(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=15&offset=${offset}&country=${country}`, {
    headers: { 'Accept': 'application/json', 'X-Subscription-Token': apiKey },
  }, 4500);
  if (!r.ok) return [];
  const j = await r.json();
  return (j.web?.results || []).filter(x => /^https?:\/\//.test(x.url)).map(x => ({
    title: strip(x.title),
    url: x.url,
    snippet: strip(x.description),
    age: x.age || x.page_age || '',
    from: 'brave-api',
  }));
}

// ── Direct live domain lookup (surfaces brand-new websites like itsmello.cloud immediately) ──
const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|\[?::1\]?|172\.(1[6-9]|2\d|3[01])\.)/i;

export function extractDomainQuery(q) {
  const s = q.trim();
  const siteMatch = s.match(/^site:([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+)/i);
  if (siteMatch) return { host: siteMatch[1].toLowerCase(), path: '' };
  const clean = s.replace(/^https?:\/\//i, '');
  const m = clean.match(/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,24})(\/[^\s]*)?(?:\s|$)/i);
  if (!m) return null;
  const host = m[1].toLowerCase();
  if (PRIVATE_HOST.test(host) || /\.(js|ts|py|css|json|xml|png|jpg|jpeg|gif|svg|pdf|zip|exe|dll|txt|md)$/i.test(host)) return null;
  return { host, path: m[2] || '' };
}

export async function directSite(q, lang) {
  const d = extractDomainQuery(q);
  if (!d) return [];
  const urls = [`https://${d.host}${d.path || '/'}`];
  if (!d.host.startsWith('www.') && d.host.split('.').length === 2) urls.push(`https://www.${d.host}${d.path || '/'}`);
  for (const target of urls) {
    try {
      const r = await get(target, { headers: headers(lang), redirect: 'follow' }, 4000);
      if (!r.ok) continue;
      const ct = r.headers.get('content-type') || '';
      if (!/text\/html|application\/xhtml/i.test(ct)) continue;
      const html = (await r.text()).slice(0, 65000);
      const title = strip(
        (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] ||
        (html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) || [])[1] ||
        (html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i) || [])[1] ||
        d.host
      );
      const desc = strip(
        (html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) || [])[1] ||
        (html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i) || [])[1] ||
        (html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i) || [])[1] ||
        (html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:description["']/i) || [])[1] ||
        ''
      ).slice(0, 280);
      const finalUrl = r.url && /^https?:\/\//.test(r.url) ? r.url : target;
      return [{ title: title || d.host, url: finalUrl, snippet: desc || `Live website at ${d.host}.`, from: 'direct', exactDomain: true }];
    } catch {}
  }
  // If the site's firewall/CDN blocked our Worker fetch, verify it exists in public DNS so live new sites still appear.
  try {
    const dns = await get(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(d.host)}&type=A`, { headers: { Accept: 'application/dns-json' } }, 2000);
    if (dns.ok) {
      const j = await dns.json();
      if (j.Status === 0 && Array.isArray(j.Answer) && j.Answer.length) {
        return [{ title: d.host, url: `https://${d.host}${d.path || '/'}`, snippet: `Direct link to ${d.host}.`, from: 'direct', exactDomain: true }];
      }
    }
  } catch {}
  return [];
}

// ── Bing (web) ──
function bingTarget(href) {
  try {
    const u = new URL(decode(href), 'https://www.bing.com');
    if (!u.hostname.endsWith('bing.com')) return u.href;
    const x = u.searchParams.get('u');
    if (!x || !x.startsWith('a1')) return null;
    const b = x.slice(2).replace(/-/g, '+').replace(/_/g, '/');
    const out = decodeURIComponent(escape(atob(b + '='.repeat((4 - b.length % 4) % 4))));
    return /^https?:\/\//.test(out) ? out : null;
  } catch { return null; }
}

export async function bingWeb(q, page, lang) {
  const first = (page - 1) * 10 + 1;
  const r = await get(`https://www.bing.com/search?q=${encodeURIComponent(q)}&first=${first}&FORM=PERE`, { headers: headers(lang) }, 3500);
  if (!r.ok) return [];
  const html = await r.text();
  const out = [];
  for (const blk of html.split('<li class="b_algo"').slice(1)) {
    const h2 = blk.match(/<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!h2) continue;
    const url = bingTarget(h2[1]);
    if (!url) continue;
    const sn = blk.match(/<p[^>]*class="[^"]*b_lineclamp[^"]*"[^>]*>([\s\S]*?)<\/p>/) || blk.match(/<div class="b_caption"[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/);
    const snippet = sn ? strip(sn[1].replace(/<a[^>]*class="b_algoReadMore"[\s\S]*?<\/a>/g, '').replace(/<span class="algoSlug_icon"[\s\S]*?<\/span>/g, '')) : '';
    out.push({ title: strip(h2[2]), url, snippet, from: 'bing' });
  }
  return out;
}

// ── Mwmbl: a free, open, non-profit web index with a public API ──
export async function mwmbl(q) {
  const r = await get(`https://api.mwmbl.org/search?s=${encodeURIComponent(q)}`, { headers: { 'User-Agent': BOT_UA, 'Accept': 'application/json' } }, 3500);
  if (!r.ok) return [];
  const j = await r.json();
  const txt = a => Array.isArray(a) ? a.map(x => x.value).join('') : String(a || '');
  return (Array.isArray(j) ? j : []).filter(x => /^https?:\/\//.test(x.url)).slice(0, 20)
    .map(x => ({ title: txt(x.title).trim() || x.url, url: x.url, snippet: txt(x.extract).replace(/\s+/g, ' ').trim().slice(0, 300), from: 'mwmbl' }));
}

// ── Wikipedia Search (reliable web results for entities, concepts, people, places) ──
export async function wikiWeb(q, lang) {
  const l = /^[a-z]{2}/i.test(lang || '') ? lang.slice(0, 2).toLowerCase() : 'en';
  const host = `${l}.wikipedia.org`;
  const r = await get(`https://${host}/w/api.php?action=query&list=search&srlimit=5&format=json&srsearch=${encodeURIComponent(q)}`, { headers: { 'User-Agent': BOT_UA } }, 3000);
  if (!r.ok) return [];
  const j = await r.json();
  return (j?.query?.search || []).map(h => ({
    title: `${h.title} — Wikipedia`,
    url: `https://${host}/wiki/${encodeURIComponent(h.title.replace(/ /g, '_'))}`,
    snippet: strip(h.snippet),
    from: 'wiki',
  }));
}

// ── Brave (web HTML fallback when no API key is configured) ──
const jsStr = s => { try { return JSON.parse('"' + s + '"'); } catch { return s; } };

export async function braveWeb(q, page, lang) {
  const region = ((lang || '').match(/^[a-z]{2}-([a-z]{2})/i) || [])[1];
  const h = { ...headers(lang), Cookie: `country=${region ? region.toLowerCase() : 'all'}; ui_lang=${(lang || 'en-us').toLowerCase()}` };
  let r = await get(`https://search.brave.com/search?q=${encodeURIComponent(q)}&offset=${page - 1}&source=web`, { headers: h }, 3500);
  if (r.status === 429) { await new Promise(res => setTimeout(res, 600)); r = await get(`https://search.brave.com/search?q=${encodeURIComponent(q)}&offset=${page - 1}&source=web`, { headers: h }, 3500); }
  if (!r.ok) return [];
  const html = await r.text();
  const i = html.indexOf('web:{type:"search"');
  if (i < 0) return [];
  const seg = html.slice(i, i + 600000);
  const re = /\{title:"((?:[^"\\]|\\.)*)",url:"(\/go\/v1\/[^"]*|https?:[^"]*)",full_title:[^,]*,description:"((?:[^"\\]|\\.)*)"/g;
  const out = [];
  let m;
  while ((m = re.exec(seg)) && out.length < 20) {
    const tail = seg.slice(re.lastIndex, re.lastIndex + 1600);
    if (!/type:"search_result"/.test(tail.slice(0, 400))) continue;
    const host = (tail.match(/meta_url:\{scheme:"https?",netloc:"[^"]*",hostname:"([^"]+)"/) || [])[1] || '';
    const age = (tail.match(/,age:"([^"]{1,30})"/) || [])[1] || '';
    const path = jsStr((tail.match(/meta_url:\{[^}]*?path:"((?:[^"\\]|\\.)*)"/) || [])[1] || '').replace(/\s+/g, ' ').trim();
    const url = jsStr(m[2]);
    out.push({ title: strip(jsStr(m[1])), url: url.startsWith('/go/') ? null : url, go: url.startsWith('/go/') ? url : null, host, path, snippet: strip(jsStr(m[3])), age, from: 'brave' });
  }
  return out;
}

export async function braveResolve(go) {
  if (!/^\/go\/v1\/[\w-]+$/.test(go)) return null;
  try {
    const r = await get('https://search.brave.com' + go, { headers: headers(), redirect: 'manual' }, 2500);
    const loc = r.headers.get('location');
    if (loc && /^https?:\/\//.test(loc)) return loc;
    const html = await r.text();
    const m = html.match(/class="destination[^"]*"\s+href="([^"]+)"/) || html.match(/rel="noopener" class="button[^"]*"[^>]*href="([^"]+)"|href="([^"]+)" rel="noopener" class="button/);
    const u = m && decode(m[1] || m[2]);
    return u && /^https?:\/\//.test(u) ? u : null;
  } catch { return null; }
}

// ── Google News RSS (fresh, real-time news without an API key) ──
function relAge(pubDate) {
  const ms = Date.now() - Date.parse(pubDate);
  if (!Number.isFinite(ms) || ms < 0) return '';
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(pubDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export async function googleNews(q, page, lang) {
  const gl = ((lang || '').match(/^[a-z]{2}-([a-z]{2})/i) || [])[1]?.toUpperCase() || 'US';
  const hl = (lang || 'en-US').slice(0, 5);
  const hlShort = hl.slice(0, 2).toLowerCase();
  const r = await get(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=${encodeURIComponent(hl)}&gl=${gl}&ceid=${gl}:${hlShort}`, { headers: { 'User-Agent': UA } }, 4000);
  if (!r.ok) return [];
  const xml = await r.text();
  const items = [];
  for (const blk of xml.split('<item>').slice(1)) {
    const rawTitle = (blk.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '';
    const link = decode(((blk.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '').trim());
    const pub = ((blk.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '').trim();
    const src = strip((blk.match(/<source[^>]*>([\s\S]*?)<\/source>/) || [])[1] || '');
    const title = strip(rawTitle.replace(/<!\[CDATA\[|\]\]>/g, '')).replace(src ? new RegExp('\\s*-\\s*' + src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') : /^$/, '');
    if (!/^https?:\/\//.test(link) || !title) continue;
    items.push({ title, url: link, by: src || 'Google News', snippet: '', age: relAge(pub), thumb: null, from: 'gnews' });
  }
  const offset = (page - 1) * 15;
  return items.slice(offset, offset + 15);
}

// ── Bing (news fallback) ──
export async function bingNews(q, page, lang) {
  const r = await get(`https://www.bing.com/news/infinitescrollajax?InfiniteScroll=1&first=${(page - 1) * 10 + 1}&q=${encodeURIComponent(q)}`, { headers: headers(lang) }, 3500);
  if (!r.ok) return [];
  const html = await r.text();
  const out = [];
  for (const blk of html.split('<div class="news-card newsitem').slice(1)) {
    const url = decode((blk.match(/\burl="([^"]+)"/) || [])[1]);
    const title = decode((blk.match(/data-title="([^"]*)"/) || [])[1]);
    if (!/^https?:\/\//.test(url) || !title) continue;
    const by = decode((blk.match(/data-author="([^"]*)"/) || [])[1]);
    const snippet = decode((blk.match(/<div class="snippet"[^>]*title="([^"]*)"/) || [])[1]);
    const age = decode((blk.match(/aria-label="([^"]*ago[^"]*)"/) || [])[1]);
    const th = (blk.match(/<img[^>]*src="(\/th\?id=[^"]+)"[^>]*role="presentation"/) || [])[1];
    out.push({ title, url, by, snippet, age, thumb: th ? 'https://th.bing.com' + decode(th) : null });
  }
  return out;
}

// ── Images: Openverse and Wikimedia Commons (open libraries with real APIs) ──
export async function images(q, page) {
  const [ov, wc] = await Promise.all([
    get(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=30&page=${page}`, { headers: { 'User-Agent': BOT_UA, 'Accept': 'application/json' } })
      .then(r => r.ok ? r.json() : null).catch(() => null),
    get(`https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=30&gsroffset=${(page - 1) * 30}&gsrsearch=${encodeURIComponent(q + ' filetype:bitmap')}&prop=imageinfo&iiprop=url|size&iiurlwidth=360&format=json&origin=*`, { headers: { 'User-Agent': BOT_UA } })
      .then(r => r.ok ? r.json() : null).catch(() => null),
  ]);
  const a = (ov?.results || []).map(x => ({ title: x.title || '', page: x.foreign_landing_url || x.url, full: x.url, thumb: x.thumbnail || x.url, w: x.width, h: x.height, src: x.source || 'Openverse' }));
  const b = Object.values(wc?.query?.pages || {}).sort((x, y) => x.index - y.index).map(p => {
    const ii = p.imageinfo?.[0] || {};
    return { title: (p.title || '').replace(/^File:/, '').replace(/\.\w+$/, ''), page: ii.descriptionurl, full: ii.url, thumb: ii.thumburl, w: ii.thumbwidth, h: ii.thumbheight, src: 'Wikimedia Commons' };
  });
  const out = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) { if (b[i]) out.push(b[i]); if (a[i]) out.push(a[i]); }
  return out.filter(x => x.thumb && x.page);
}

// ── Suggestions (Google Suggest + DuckDuckGo fallback) ──
export async function suggestions(q, lang) {
  const hl = ((lang || '').match(/^([a-z]{2})/i) || [])[1]?.toLowerCase() || 'en';
  try {
    const r = await get(`https://suggestqueries.google.com/complete/search?client=firefox&hl=${hl}&q=${encodeURIComponent(q)}`, { headers: { 'User-Agent': UA } }, 2000);
    if (r.ok) {
      const j = await r.json();
      if (Array.isArray(j?.[1]) && j[1].length) return j[1].slice(0, 8);
    }
  } catch {}
  const r = await get(`https://duckduckgo.com/ac/?type=list&q=${encodeURIComponent(q)}`, { headers: { 'User-Agent': UA } }, 2000);
  if (!r.ok) return [];
  const j = await r.json();
  return Array.isArray(j?.[1]) ? j[1].slice(0, 8) : [];
}

// ── Relevance & Google-style ranking ──
export function keyOf(u) {
  try {
    const x = new URL(u);
    for (const k of [...x.searchParams.keys()]) if (/^(utm_|fbclid|gclid|mc_|ref$|ocid$)/i.test(k)) x.searchParams.delete(k);
    return (x.hostname.replace(/^(www|m)\./, '') + x.pathname.replace(/\/(index\.html?)?$/, '') + (x.search || '')).toLowerCase();
  } catch { return u; }
}

const STOP = new Set(['the', 'and', 'for', 'with', 'how', 'what', 'why', 'when', 'who', 'are', 'you', 'your', 'from', 'that', 'this', 'into', 'does', 'can', 'que', 'com', 'para', 'por', 'uma', 'como', 'latest', 'today', 'new', 'best']);

export function relevantTo(q, strict = false) {
  const ql = q.toLowerCase().trim();
  const words = ql.split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1 && !STOP.has(w));
  return r => {
    if (r.exactDomain) return true;
    const t = `${r.title || ''} ${r.snippet || ''} ${r.url || ''} ${r.host || ''}`.toLowerCase();
    if (words.length === 0) return true;
    if (words.length === 1) return t.includes(words[0]);
    const hits = words.filter(w => t.includes(w)).length;
    const need = strict ? Math.ceil(words.length * 0.75) : (words.length <= 2 ? words.length : Math.ceil(words.length * 0.6));
    return hits >= need;
  };
}

const hostKey = r => { try { return new URL(r.url).hostname.replace(/^(www|m)\./, '').toLowerCase(); } catch { return (r.host || '').replace(/^(www|m)\./, '').toLowerCase(); } };
const titleKey = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 48);

// Reciprocal-rank fusion with query-relevance & exact-domain boosts.
export function merge(lists, weights = [], q = '') {
  const map = new Map();
  const ql = q.toLowerCase().trim();
  const domainQ = extractDomainQuery(q)?.host?.replace(/^www\./, '') || '';
  const words = ql.split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2 && !STOP.has(w));

  lists.forEach((list, li) => list.forEach((r, i) => {
    const h = hostKey(r);
    const tk = h + '|' + titleKey(r.title);
    const uk = r.url ? keyOf(r.url) : tk;
    const k = map.has(uk) ? uk : (map.has(tk) ? tk : uk);
    let s = (weights[li] ?? 1) / (6 + i);

    // Exact domain match rises to #1
    if (r.exactDomain || (domainQ && (h === domainQ || h.endsWith('.' + domainQ)))) s += 2.5;
    // Title / URL match quality boost
    const tl = (r.title || '').toLowerCase();
    if (ql.length > 2 && tl.includes(ql)) s += 0.35;
    if (words.length) {
      const titleHits = words.filter(w => tl.includes(w) || h.includes(w)).length;
      s += (titleHits / words.length) * 0.25;
    }

    const cur = map.get(k);
    if (cur) {
      cur.score += s;
      cur.from.add(r.from);
      if (!cur.url && r.url) { cur.url = r.url; cur.go = null; }
      if (!cur.snippet || (r.snippet && r.snippet.length > cur.snippet.length && cur.snippet.length < 90)) cur.snippet = r.snippet;
      cur.age = cur.age || r.age;
      if (!cur.sitelinks?.length && r.sitelinks?.length) cur.sitelinks = r.sitelinks;
    } else {
      map.set(k, { ...r, score: s, from: new Set([r.from]) });
    }
  }));
  return [...map.values()].sort((a, b) => b.score - a.score);
}
