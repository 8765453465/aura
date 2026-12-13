// Instant answers shown beside the results: maths, unit conversion, weather and Wikipedia.

const fmt = (n, max = 6) => Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: max }) : '—';

// ── Calculator: a tiny parser, never eval ──
export function calc(q) {
  const src = q.replace(/[×x]/g, '*').replace(/÷/g, '/').replace(/,/g, '.').replace(/\s+/g, '').replace(/=$/, '');
  if (!/^[\d.+\-*/^%()]+$/.test(src) && !/^(sqrt|√)\(?[\d.]+\)?$/.test(src)) return null;
  if (!/\d/.test(src) || !/[+\-*/^%√]|sqrt/.test(src) || /^-?[\d.]+$/.test(src)) return null;
  let i = 0;
  const peek = () => src[i];
  const num = () => {
    if (src.startsWith('sqrt', i) || peek() === '√') { i += peek() === '√' ? 1 : 4; return Math.sqrt(unary()); }
    if (peek() === '(') { i++; const v = add(); if (peek() !== ')') throw 0; i++; return v; }
    const m = src.slice(i).match(/^\d*\.?\d+/); if (!m) throw 0; i += m[0].length;
    let v = parseFloat(m[0]); if (peek() === '%') { i++; v /= 100; } return v;
  };
  const unary = () => { if (peek() === '-') { i++; return -unary(); } if (peek() === '+') { i++; return unary(); } return num(); };
  const pow = () => { const b = unary(); if (peek() === '^') { i++; return Math.pow(b, pow()); } return b; };
  const mul = () => { let v = pow(); while (peek() === '*' || peek() === '/') { const o = src[i++]; const r = pow(); v = o === '*' ? v * r : v / r; } return v; };
  const add = () => { let v = mul(); while (peek() === '+' || peek() === '-') { const o = src[i++]; const r = mul(); v = o === '+' ? v + r : v - r; } return v; };
  try { const v = add(); if (i !== src.length || !Number.isFinite(v)) return null; return { kind: 'calc', expr: q.trim(), value: fmt(v, 10) }; } catch { return null; }
}

// ── Units ──
const U = {
  m: ['length', 1], meter: ['length', 1], meters: ['length', 1], metre: ['length', 1], km: ['length', 1000], kilometers: ['length', 1000], kilometres: ['length', 1000],
  cm: ['length', .01], mm: ['length', .001], mi: ['length', 1609.344], mile: ['length', 1609.344], miles: ['length', 1609.344],
  ft: ['length', .3048], foot: ['length', .3048], feet: ['length', .3048], in: ['length', .0254], inch: ['length', .0254], inches: ['length', .0254], yd: ['length', .9144], yards: ['length', .9144],
  kg: ['mass', 1], kilograms: ['mass', 1], g: ['mass', .001], grams: ['mass', .001], lb: ['mass', .45359237], lbs: ['mass', .45359237], pounds: ['mass', .45359237], oz: ['mass', .028349523], ounces: ['mass', .028349523], st: ['mass', 6.35029318], stone: ['mass', 6.35029318],
  l: ['volume', 1], liter: ['volume', 1], liters: ['volume', 1], litres: ['volume', 1], ml: ['volume', .001], gal: ['volume', 3.785411784], gallons: ['volume', 3.785411784], cup: ['volume', .2365882365], cups: ['volume', .2365882365],
  'km/h': ['speed', 1], kmh: ['speed', 1], kph: ['speed', 1], mph: ['speed', 1.609344], 'm/s': ['speed', 3.6], knots: ['speed', 1.852],
  gb: ['data', 1e9], mb: ['data', 1e6], tb: ['data', 1e12], kb: ['data', 1e3], gib: ['data', 2 ** 30], mib: ['data', 2 ** 20],
};
const TEMP = { c: 'C', celsius: 'C', '°c': 'C', f: 'F', fahrenheit: 'F', '°f': 'F', k: 'K', kelvin: 'K' };
export function convert(q) {
  const m = q.trim().toLowerCase().match(/^(-?[\d.,]+)\s*([a-z°/]+)\s+(?:to|in|em|para|into)\s+([a-z°/]+)$/);
  if (!m) return null;
  const n = parseFloat(m[1].replace(',', '.'));
  const a = m[2], b = m[3];
  if (TEMP[a] && TEMP[b]) {
    const c = TEMP[a] === 'C' ? n : TEMP[a] === 'F' ? (n - 32) * 5 / 9 : n - 273.15;
    const v = TEMP[b] === 'C' ? c : TEMP[b] === 'F' ? c * 9 / 5 + 32 : c + 273.15;
    return { kind: 'convert', from: `${fmt(n)} °${TEMP[a]}`, to: `${fmt(v, 2)} °${TEMP[b]}` };
  }
  if (!U[a] || !U[b] || U[a][0] !== U[b][0]) return null;
  return { kind: 'convert', from: `${fmt(n)} ${a}`, to: `${fmt(n * U[a][1] / U[b][1], 4)} ${b}` };
}

// ── Weather (Open-Meteo, free and keyless) ──
const WMO = { 0: ['Clear sky', 'sun'], 1: ['Mostly clear', 'sun'], 2: ['Partly cloudy', 'cloud'], 3: ['Overcast', 'cloud'], 45: ['Fog', 'fog'], 48: ['Fog', 'fog'],
  51: ['Light drizzle', 'rain'], 53: ['Drizzle', 'rain'], 55: ['Heavy drizzle', 'rain'], 61: ['Light rain', 'rain'], 63: ['Rain', 'rain'], 65: ['Heavy rain', 'rain'],
  71: ['Light snow', 'snow'], 73: ['Snow', 'snow'], 75: ['Heavy snow', 'snow'], 80: ['Showers', 'rain'], 81: ['Showers', 'rain'], 82: ['Heavy showers', 'rain'], 95: ['Thunderstorm', 'storm'], 96: ['Thunderstorm', 'storm'], 99: ['Thunderstorm', 'storm'] };
export async function weather(q, lang) {
  const m = q.trim().match(/^(?:weather|forecast|tempo|clima)(?:\s+(?:in|for|em|at))?\s+(.{2,60})$/i) || q.trim().match(/^(.{2,60}?)\s+(?:weather|forecast)$/i);
  if (!m) return null;
  const g = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=${(lang || 'en').slice(0, 2)}&name=${encodeURIComponent(m[1])}`).then(r => r.json()).catch(() => null);
  const p = g?.results?.[0];
  if (!p) return null;
  const f = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=4&timezone=auto`).then(r => r.json()).catch(() => null);
  if (!f?.current) return null;
  const us = /^en-US/i.test(lang || '');
  const T = c => us ? `${Math.round(c * 9 / 5 + 32)}°F` : `${Math.round(c)}°C`;
  const days = (f.daily?.time || []).slice(1, 4).map((d, i) => ({ day: new Date(d + 'T12:00').toLocaleDateString('en-US', { weekday: 'short' }), hi: T(f.daily.temperature_2m_max[i + 1]), lo: T(f.daily.temperature_2m_min[i + 1]), icon: (WMO[f.daily.weather_code[i + 1]] || ['', 'cloud'])[1] }));
  const [label, icon] = WMO[f.current.weather_code] || ['', 'cloud'];
  return { kind: 'weather', place: [p.name, p.admin1, p.country].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(', '), temp: T(f.current.temperature_2m), label, icon, wind: `${Math.round(f.current.wind_speed_10m)} km/h`, humidity: `${f.current.relative_humidity_2m}%`, days };
}

// ── Wikipedia ──
const norm = s => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
export async function wiki(q, lang) {
  const l = /^[a-z]{2}/i.test(lang || '') ? lang.slice(0, 2).toLowerCase() : 'en';
  const host = `${l}.wikipedia.org`;
  const UAH = { 'User-Agent': 'AuraSearch/1.0 (+https://aura.itsmello.cloud)' };
  const s = await fetch(`https://${host}/w/api.php?action=query&list=search&srlimit=3&srprop=&format=json&srsearch=${encodeURIComponent(q)}`, { headers: UAH }).then(r => r.json()).catch(() => null);
  const hits = s?.query?.search || [];
  const nq = norm(q);
  const hit = hits.find(h => { const t = norm(h.title); return t === nq || (nq.length > 3 && (t.startsWith(nq) || nq.startsWith(t)) && Math.abs(t.length - nq.length) < 12); });
  if (!hit) return null;
  const sum = await fetch(`https://${host}/api/rest_v1/page/summary/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`, { headers: UAH }).then(r => r.ok ? r.json() : null).catch(() => null);
  if (!sum?.extract || sum.type === 'disambiguation') return null;
  return { kind: 'wiki', title: sum.title, desc: sum.description || '', text: sum.extract, url: sum.content_urls?.desktop?.page || `https://${host}/wiki/${encodeURIComponent(hit.title)}`, img: sum.thumbnail?.source || null };
}
