// Aura Search — a fast, private, public metasearch engine.
// Nothing about a search is stored: no logs, no cookies, no cache of queries.
import {
  serperWeb, serperNews, serperImages,
  googleCseWeb, braveApiWeb,
  directSite, bingWeb, mwmbl, wikiWeb, braveWeb, braveResolve,
  googleNews, bingNews, images, suggestions, merge, relevantTo,
} from './engines.js';
import { calc, convert, weather, wiki } from './answers.js';
import { home, webPage, newsPage, imagesPage } from './render.js';

const BANGS = {
  w: 'https://en.wikipedia.org/w/index.php?search=%s', wiki: 'https://en.wikipedia.org/w/index.php?search=%s',
  yt: 'https://www.youtube.com/results?search_query=%s', gh: 'https://github.com/search?q=%s', r: 'https://www.reddit.com/search/?q=%s',
  map: 'https://www.openstreetmap.org/search?query=%s', maps: 'https://www.openstreetmap.org/search?query=%s',
  tw: 'https://www.twitch.tv/search?term=%s', steam: 'https://store.steampowered.com/search/?term=%s',
  a: 'https://www.amazon.com/s?k=%s', imdb: 'https://www.imdb.com/find/?q=%s', so: 'https://stackoverflow.com/search?q=%s',
  mdn: 'https://developer.mozilla.org/en-US/search?q=%s', npm: 'https://www.npmjs.com/search?q=%s', ddg: 'https://duckduckgo.com/?q=%s',
  b: 'https://search.brave.com/search?q=%s', g: 'https://www.google.com/search?q=%s', bing: 'https://www.bing.com/search?q=%s',
  tr: 'https://translate.google.com/?sl=auto&tl=en&text=%s', dict: 'https://en.wiktionary.org/w/index.php?search=%s',
};

const langOf = req => (req.headers.get('accept-language') || 'en-US').split(',')[0].trim().slice(0, 12);
const json = (d, h = {}) => new Response(JSON.stringify(d), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...h } });

const FRESH_QUERY = /\b(news|latest|today|202\d|breaking|update|updates|release|released|price|stock|score|live|recent|new)\b/i;

async function web(q, p, lang, env) {
  const answerPromise = p === 1
    ? Promise.resolve(calc(q) || convert(q))
        .then(a => a || weather(q, lang))
        .then(a => a || wiki(q, lang))
        .catch(() => null)
    : Promise.resolve(null);

  const directPromise = p === 1 ? directSite(q, lang).catch(() => []) : Promise.resolve([]);

  // 1. Official Google / Brave Search APIs when configured via Worker secrets
  if (env.SERPER_API_KEY) {
    const [serp, direct, localAnswer] = await Promise.all([
      serperWeb(q, p, lang, env.SERPER_API_KEY).catch(() => ({ results: [], answer: null })),
      directPromise,
      answerPromise,
    ]);
    const results = merge([direct, serp.results], [3, 1.5], q).slice(0, 20);
    return { results, answer: localAnswer || serp.answer, down: !results.length, mode: 'google' };
  }

  if (env.GOOGLE_API_KEY && env.GOOGLE_CX) {
    const [gRes, direct, answer] = await Promise.all([
      googleCseWeb(q, p, lang, env.GOOGLE_API_KEY, env.GOOGLE_CX).catch(() => []),
      directPromise,
      answerPromise,
    ]);
    if (gRes.length || direct.length) {
      const results = merge([direct, gRes], [3, 1.5], q).slice(0, 20);
      return { results, answer, down: false, mode: 'google' };
    }
  }

  if (env.BRAVE_API_KEY) {
    const [bRes, direct, answer] = await Promise.all([
      braveApiWeb(q, p, lang, env.BRAVE_API_KEY).catch(() => []),
      directPromise,
      answerPromise,
    ]);
    if (bRes.length || direct.length) {
      const results = merge([direct, bRes], [3, 1.5], q).slice(0, 20);
      return { results, answer, down: false, mode: 'brave-api' };
    }
  }

  // 2. Keyless multi-engine search: direct live site lookup + Brave + strictly-filtered Bing + Mwmbl + Wikipedia + fresh Google News
  const wantFreshNews = p === 1 && FRESH_QUERY.test(q);
  const [direct, brave, bing, open, wikiRes, newsRes, answer] = await Promise.all([
    directPromise,
    braveWeb(q, p, lang).catch(() => []),
    bingWeb(q, p, lang).catch(() => []),
    p === 1 ? mwmbl(q).catch(() => []) : Promise.resolve([]),
    p === 1 ? wikiWeb(q, lang).catch(() => []) : Promise.resolve([]),
    wantFreshNews ? googleNews(q, 1, lang).catch(() => []) : Promise.resolve([]),
    answerPromise,
  ]);

  const braveOk = brave.filter(r => r.url || r.go);
  // Bing occasionally returns decoy results to datacenter IPs; strict relevance drops any unrelated decoys.
  const bingOk = bing.filter(relevantTo(q, true));
  const openOk = open.filter(relevantTo(q));
  const wikiOk = wikiRes.filter(relevantTo(q));
  const newsOk = newsRes.slice(0, 5).map(n => ({
    title: n.title,
    url: n.url,
    snippet: n.by ? `${n.by}` : '',
    age: n.age,
    from: 'gnews',
  }));

  let merged = merge(
    [direct, braveOk, bingOk, newsOk, wikiOk, openOk],
    [3.0, 1.4, 1.15, 1.1, 0.75, braveOk.length || bingOk.length ? 0.45 : 0.9],
    q
  );

  // If still thin on page 1, check Google News as a real-time freshness safety net
  if (p === 1 && merged.length < 4 && !wantFreshNews) {
    const extraNews = await googleNews(q, 1, lang).catch(() => []);
    if (extraNews.length) {
      const mapped = extraNews.slice(0, 6).map(n => ({ title: n.title, url: n.url, snippet: n.by || '', age: n.age, from: 'gnews' }));
      merged = merge([merged, mapped], [1.5, 0.8], q);
    }
  }

  const results = merged.slice(0, 20);
  const down = !results.length && !brave.length && !bing.length && !open.length;
  return { results, answer, down, mode: 'multi' };
}

async function news(q, p, lang, env) {
  if (env.SERPER_API_KEY) {
    const s = await serperNews(q, p, lang, env.SERPER_API_KEY).catch(() => []);
    if (s.length) return { items: s, down: false };
  }
  const [gn, bn] = await Promise.all([
    googleNews(q, p, lang).catch(() => []),
    bingNews(q, p, lang).catch(() => []),
  ]);
  const items = gn.length ? gn : bn;
  return { items, down: !gn.length && !bn.length };
}

async function imageSearch(q, p, lang, env) {
  if (env.SERPER_API_KEY) {
    const s = await serperImages(q, p, lang, env.SERPER_API_KEY).catch(() => []);
    if (s.length) return s;
  }
  return images(q, p).catch(() => []);
}

async function proxyImage(url, ctx, ok) {
  let u;
  try { u = new URL(url); } catch { return new Response('Bad address', { status: 400 }); }
  if (u.protocol !== 'https:' || !ok(u.hostname)) return new Response('Not allowed', { status: 403 });
  const cache = caches.default;
  const key = new Request('https://img.cache/' + encodeURIComponent(u.href));
  let res = await cache.match(key);
  if (!res) {
    const r = await fetch(u.href, { headers: { 'User-Agent': 'AuraSearch/1.0 (+https://aura.itsmello.cloud)', 'Accept': 'image/*' } }).catch(() => null);
    const ct = r?.headers.get('content-type') || '';
    if (!r?.ok || !/^image\//.test(ct) || /svg/.test(ct)) return new Response(null, { status: 404 });
    res = new Response(r.body, { headers: { 'content-type': ct, 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' } });
    ctx.waitUntil(cache.put(key, res.clone()));
  }
  return res;
}

const IMG_HOSTS = h => /(^|\.)wikimedia\.org$|(^|\.)wikipedia\.org$|^th\.bing\.com$|^tse\d?\.mm\.bing\.net$|^encrypted-tbn\d+\.gstatic\.com$|^api\.openverse\.org$|(^|\.)staticflickr\.com$|(^|\.)flickr\.com$|^images\.rawpixel\.com$|(^|\.)nappy\.co$|(^|\.)stocksnap\.io$|(^|\.)wordpress\.com$|(^|\.)smithsonianmag\.com$|(^|\.)si\.edu$|(^|\.)europeana\.eu$|(^|\.)nasa\.gov$|(^|\.)metmuseum\.org$/.test(h);
const DOT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="#8f8b94"/></svg>';

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === '/robots.txt') {
      return new Response('User-agent: *\nAllow: /\nDisallow: /search\nDisallow: /go\n', { headers: { 'content-type': 'text/plain' } });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });

    const q = (url.searchParams.get('q') || '').trim().slice(0, 300);
    const lang = langOf(req);
    switch (url.pathname) {
      case '/': return home();
      case '/search': {
        if (!q) return Response.redirect(url.origin + '/', 302);
        const bang = q.match(/(?:^|\s)!([a-z]+)(?=\s|$)/i);
        if (bang && BANGS[bang[1].toLowerCase()]) {
          const rest = (q.slice(0, bang.index) + ' ' + q.slice(bang.index + bang[0].length)).trim();
          return Response.redirect(BANGS[bang[1].toLowerCase()].replace('%s', encodeURIComponent(rest)), 302);
        }
        const t = url.searchParams.get('t');
        const p = Math.min(10, Math.max(1, parseInt(url.searchParams.get('p') || '1', 10) || 1));
        if (t === 'images') return imagesPage(q, p, await imageSearch(q, p, lang, env));
        if (t === 'news') {
          const n = await news(q, p, lang, env);
          return newsPage(q, p, n.items, n.down);
        }
        const w = await web(q, p, lang, env);
        return webPage(q, p, w.results, w.answer, w.down);
      }
      case '/ac': return json([q, q ? await suggestions(q, lang).catch(() => []) : []]);
      case '/go': {
        const dest = await braveResolve(url.searchParams.get('b') || '');
        return dest ? Response.redirect(dest, 302) : new Response('That link could not be opened.', { status: 404 });
      }
      case '/ico': {
        const h = (url.searchParams.get('h') || '').toLowerCase();
        if (!/^[a-z0-9.-]{1,253}$/.test(h)) return new Response(DOT, { headers: { 'content-type': 'image/svg+xml' } });
        const cache = caches.default;
        const key = new Request('https://ico.cache/' + h);
        let res = await cache.match(key);
        if (!res) {
          const r = await fetch(`https://icons.duckduckgo.com/ip3/${h}.ico`).catch(() => null);
          const ct = r?.headers.get('content-type') || '';
          res = r?.ok && /^image\//.test(ct) && !/svg/.test(ct)
            ? new Response(r.body, { headers: { 'content-type': ct, 'cache-control': 'public, max-age=604800' } })
            : new Response(DOT, { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400' } });
          ctx.waitUntil(cache.put(key, res.clone()));
        }
        return res;
      }
      case '/img': return proxyImage(url.searchParams.get('u') || '', ctx, IMG_HOSTS);
      default: return env.ASSETS.fetch(req);
    }
  },
};
