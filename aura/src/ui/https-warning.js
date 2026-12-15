// Fills the HTTPS-only warning page from its address (Aura passes the translated text).
// The buttons talk to Aura through the tab preload; the page itself has no special powers.
const q = new URLSearchParams(location.search);
for (const id of ['t', 'h', 'b', 'r', 'back', 'go', 'n']) document.getElementById(id).textContent = q.get(id) || '';
if (q.get('lang')) document.documentElement.lang = q.get('lang');
document.title = q.get('t') || document.title;
document.getElementById('back').addEventListener('click', () => window.postMessage({ aura: 'warnBack' }, '*'));
document.getElementById('go').addEventListener('click', () => window.postMessage({ aura: 'allowHttp' }, '*'));
