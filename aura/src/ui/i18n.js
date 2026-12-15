// Aura's interface languages. English is written in the code. Every other language is a word list in
// ui/locales: keys.txt numbers each English text once, and <code>.txt gives the same numbers in that language.
// Shared by the main process (menus, dialogs, toasts, notifications) and the window (everything drawn in HTML).
(function (root) {
  // code, name shown in Settings (in its own language), Windows language prefixes it answers to
  const LANGS = [
    ['en', 'English', ['en']],
    ['pt-PT', 'Português (Portugal)', ['pt-PT', 'pt-AO', 'pt-MZ', 'pt-CV', 'pt']],
    ['pt-BR', 'Português (Brasil)', ['pt-BR']],
    ['es', 'Español', ['es']],
    ['fr', 'Français', ['fr']],
    ['de', 'Deutsch', ['de']],
    ['it', 'Italiano', ['it']],
    ['nl', 'Nederlands', ['nl']],
    ['pl', 'Polski', ['pl']],
    ['tr', 'Türkçe', ['tr']],
    ['ru', 'Русский', ['ru']],
    ['ja', '日本語', ['ja']],
    ['zh-CN', '中文（简体）', ['zh-CN', 'zh-SG', 'zh-Hans', 'zh']],
  ];

  // Text with changing parts. The second value is the English template in keys.txt; {1}, {2}… are the parts.
  const PATTERNS = [
    [/^(.+?) of (.+?) · (\d+)%$/, '{1} of {2} · {3}%'],
    [/^(\d[\d.,]* ?[KMGT]?B) of (\d[\d.,]* ?[KMGT]?B)$/, '{1} of {2}'],
    [/^(\d+) of (\d+)$/, '{1} of {2}'],
    [/^(\d[\d.,]* ?[KMGT]?B) · can make changes to your PC$/, '{1} · can make changes to your PC'],
    [/^Stopped at (.+)$/, 'Stopped at {1}'],
    [/^Downloaded (.+)$/, 'Downloaded {1}'],
    [/^(\d+) tabs$/, '{1} tabs'],
    [/^(\d+) blocked$/, '{1} blocked'],
    [/^Close (\d+) tabs?$/, 'Close {1} tabs'],
    [/^Search (.+) or enter website$/, 'Search {1} or enter website'],
    [/^since (.+)$/, 'since {1}'],
    [/^Since (.+) · (\d+) of (\d+) protections on$/, 'Since {1} · {2} of {3} protections on'],
    [/^Memory · (.+) in use$/, 'Memory · {1} in use'],
    [/^Colour of “(.+)”$/, 'Colour of “{1}”'],
    [/^(\d+) (?:ads and trackers|trackers and ads) blocked$/, '{1} ads and trackers blocked'],
    [/^(.*) · Found in data leaks \((.+)×\)$/, '{1} · Found in data leaks ({2}×)'],
    [/^Checked (\d+)$/, 'Checked {1}'],
    [/^(.+) · Use a different password on each site$/, '{1} · Use a different password on each site'],
    [/^Saved · (\d+)$/, 'Saved · {1}'],
    [/^(.+?) wants to (.+)$/, '{1} wants to {2}'],
  ];

  // 'auto' follows the Windows display language.
  function pick(pref, locale) {
    const want = pref && pref !== 'auto' ? pref : (locale || 'en');
    const low = want.toLowerCase();
    for (const [code] of LANGS) if (code.toLowerCase() === low) return code;
    for (const [code, , prefixes] of LANGS) if (prefixes.some(p => low === p.toLowerCase() || low.startsWith(p.toLowerCase() + '-'))) return code;
    const base = low.split('-')[0];
    for (const [code, , prefixes] of LANGS) if (prefixes.some(p => p.toLowerCase() === base)) return code;
    return 'en';
  }

  // Turns keys.txt and a language file into { English: translation }.
  function parse(keysText, langText) {
    const en = {}, out = {};
    for (const line of String(keysText || '').split(/\r?\n/)) { const i = line.indexOf('\t'); if (i > 0) en[line.slice(0, i)] = line.slice(i + 1); }
    for (const line of String(langText || '').split(/\r?\n/)) { const i = line.indexOf('\t'); if (i > 0 && en[line.slice(0, i)] != null) { const v = line.slice(i + 1).trim(); if (v) out[en[line.slice(0, i)]] = v; } }
    return out;
  }

  function make(lang, dict) {
    if (!lang || lang === 'en' || !dict) { const t = s => s; t.lang = 'en'; t.html = undefined; return t; }
    const t = s => {
      if (typeof s !== 'string') return s;
      if (s.includes('\n')) return s.split('\n').map(t).join('\n');
      const k = s.trim();
      if (!k) return s;
      if (dict[k]) return s.replace(k, dict[k]);
      // "Label  Shortcut": translate the label, keep the keys.
      const m = k.match(/^(.+?)(\s{2,}.+)$/);
      if (m && dict[m[1]]) return s.replace(m[1], dict[m[1]]);
      for (const [re, key] of PATTERNS) {
        const g = k.match(re);
        if (!g || !dict[key]) continue;
        return s.replace(k, dict[key].replace(/\{(\d)\}/g, (_, n) => t(g[+n] ?? '')));
      }
      return s;
    };
    t.lang = lang; t.html = lang;
    return t;
  }

  // Window side: translate text and labels as the interface draws them.
  const ATTRS = ['title', 'placeholder', 'aria-label', 'data-tip'];
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE', 'PRE']);
  // Each translated text remembers its English original, so switching from one language to another (or back
  // to English) starts from English again instead of from the previous translation.
  const textSrc = new WeakMap(), attrSrc = new WeakMap();
  const source = (mem, cur) => (mem && mem.out === cur ? mem.src : cur);
  function one(node, t) {
    if (node.nodeType === 3) {
      const p = node.parentNode;
      if (!p || SKIP.has(p.nodeName) || p.closest('[data-no-tr]')) return;
      const v = node.nodeValue, src = source(textSrc.get(node), v), n = t(src);
      if (n !== v) node.nodeValue = n;
      if (n !== src) textSrc.set(node, { src, out: n }); else textSrc.delete(node);
    } else if (node.nodeType === 1 && !node.closest('[data-no-tr]')) {
      let mem = attrSrc.get(node);
      for (const a of ATTRS) if (node.hasAttribute(a)) {
        const v = node.getAttribute(a), src = source(mem && mem[a], v), n = t(src);
        if (n !== v) node.setAttribute(a, n);
        if (n !== src) { if (!mem) attrSrc.set(node, (mem = {})); mem[a] = { src, out: n }; } else if (mem) delete mem[a];
      }
    }
  }
  function translateNode(node, t) {
    one(node, t);
    if (node.nodeType !== 1 || SKIP.has(node.nodeName)) return;
    const w = node.ownerDocument.createTreeWalker(node, 5);
    let c = w.nextNode();
    while (c) { one(c, t); c = w.nextNode(); }
  }
  let observer = null;
  function watch(doc, t) {
    observer?.disconnect();
    observer = null;
    doc.documentElement.lang = t.html || 'en';
    translateNode(doc.body, t);   // in English this puts back the originals
    if (t.lang === 'en') return;
    observer = new MutationObserver(list => {
      for (const m of list) {
        if (m.type === 'characterData' || m.type === 'attributes') translateNode(m.target, t);
        else m.addedNodes.forEach(n => translateNode(n, t));
      }
    });
    observer.observe(doc.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  const api = { LANGS, PATTERNS, pick, parse, make, watch, translateNode };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AuraI18n = api;
})(typeof self !== 'undefined' ? self : this);
