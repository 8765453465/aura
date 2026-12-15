// Screenshot editor: Capture Page opens here. Draw, point, box, highlight or type on the capture,
// then copy it, save it to Pictures › Aura Captures, or save it somewhere else.
(() => {
  const COLORS = ['#ff5c7a', '#ffa45c', '#ffd35c', '#8fe388', '#7cc6fe', '#c4a7ff', '#1b1822', '#ffffff'];
  const TOOLS = [['pen', 'pen', 'Draw'], ['arrow', 'arrow', 'Arrow'], ['box', 'square', 'Box'], ['marker', 'marker', 'Highlight'], ['text', 'type', 'Text']];
  let shot = null, img = null, shapes = [], tool = 'arrow', color = COLORS[0], size = 4, drawing = null, scale = 1, open = false;
  const root = document.createElement('div');
  root.id = 'shot';
  root.hidden = true;
  root.innerHTML = `
    <div class="shot-bar" role="toolbar" aria-label="Screenshot">
      <div class="shot-group shot-tools">${TOOLS.map(([k, i, label]) => `<button class="ib" data-tool="${k}" title="${label}" aria-label="${label}">${icon(i)}</button>`).join('')}</div>
      <div class="shot-group shot-colors">${COLORS.map(c => `<button class="swatch" data-color="${c}" style="--c:${c}" title="${c}" aria-label="${c}"></button>`).join('')}</div>
      <div class="shot-group">
        <button class="ib" data-shot="size" title="Line width" aria-label="Line width"><span class="dotsz"></span></button>
        <button class="ib" data-shot="undo" title="Undo  Ctrl+Z" aria-label="Undo">${icon('undo')}</button>
        <button class="ib" data-shot="full" title="Capture full page" aria-label="Capture full page">${icon('expand')}</button>
      </div>
      <span class="shot-spacer"></span>
      <div class="shot-group">
        <button class="btn" data-shot="saveAs">Save As…</button>
        <button class="btn" data-shot="save">${icon('save')}<span>Save</span></button>
        <button class="btn primary" data-shot="copy">${icon('copy')}<span>Copy</span></button>
        <button class="ib" data-shot="close" title="Close  Esc" aria-label="Close">${icon('x')}</button>
      </div>
    </div>
    <div class="shot-stage"><canvas></canvas><input class="shot-text" hidden spellcheck="false"></div>`;
  document.body.appendChild(root);
  const stage = root.querySelector('.shot-stage'), canvas = root.querySelector('canvas'), ctx = canvas.getContext('2d'), textIn = root.querySelector('.shot-text');

  function sync() {
    root.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === tool));
    root.querySelectorAll('[data-color]').forEach(b => b.classList.toggle('on', b.dataset.color === color));
    root.querySelector('.dotsz').style.setProperty('--s', `${4 + size}px`);
    root.querySelector('[data-shot="full"]').classList.toggle('on', !!shot?.full);
    canvas.style.cursor = tool === 'text' ? 'text' : 'crosshair';
  }
  function fit() {
    if (!img) return;
    const r = stage.getBoundingClientRect();
    scale = Math.min(1, (r.width - 48) / img.naturalWidth);
    // Full-page captures are taller than the window: the stage scrolls.
    canvas.style.width = img.naturalWidth * scale + 'px';
    canvas.style.height = img.naturalHeight * scale + 'px';
    canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
    draw();
  }
  function arrowHead(c, x1, y1, x2, y2, w) {
    const a = Math.atan2(y2 - y1, x2 - x1), l = 10 + w * 3;
    c.beginPath(); c.moveTo(x2, y2);
    c.lineTo(x2 - l * Math.cos(a - 0.45), y2 - l * Math.sin(a - 0.45));
    c.moveTo(x2, y2);
    c.lineTo(x2 - l * Math.cos(a + 0.45), y2 - l * Math.sin(a + 0.45));
    c.stroke();
  }
  function paint(c, s) {
    c.save();
    c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = s.color; c.fillStyle = s.color; c.lineWidth = s.w;
    if (s.t === 'pen' || s.t === 'marker') {
      if (s.t === 'marker') { c.globalAlpha = 0.35; c.lineWidth = s.w * 5; c.lineCap = 'square'; }
      c.beginPath(); s.pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke();
    } else if (s.t === 'arrow') {
      c.beginPath(); c.moveTo(s.x1, s.y1); c.lineTo(s.x2, s.y2); c.stroke(); arrowHead(c, s.x1, s.y1, s.x2, s.y2, s.w);
    } else if (s.t === 'box') {
      c.beginPath(); c.roundRect(Math.min(s.x1, s.x2), Math.min(s.y1, s.y2), Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1), 6); c.stroke();
    } else if (s.t === 'text') {
      const px = 14 + s.w * 4;
      c.font = `600 ${px}px ${document.body.classList.contains('crayon') ? '"Segoe Print", "Comic Sans MS", cursive' : '"Segoe UI Variable Text", "Segoe UI", sans-serif'}`;
      c.textBaseline = 'top';
      // A soft outline keeps text readable on any background.
      c.lineWidth = Math.max(3, px / 5); c.strokeStyle = s.color === '#1b1822' ? '#ffffff' : 'rgba(0,0,0,.55)'; c.strokeText(s.text, s.x, s.y);
      c.fillText(s.text, s.x, s.y);
    }
    c.restore();
  }
  function draw(target = ctx) {
    target.clearRect(0, 0, canvas.width, canvas.height);
    if (img) target.drawImage(img, 0, 0);
    for (const s of shapes) paint(target, s);
    if (drawing) paint(target, drawing);
  }
  const pos = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale]; };

  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    commitText();
    const [x, y] = pos(e);
    const w = size * 2 + 2;
    if (tool === 'text') return startText(x, y, e);
    canvas.setPointerCapture(e.pointerId);
    drawing = tool === 'pen' || tool === 'marker' ? { t: tool, color, w, pts: [[x, y]] } : { t: tool, color, w, x1: x, y1: y, x2: x, y2: y };
  });
  canvas.addEventListener('pointermove', e => {
    if (!drawing) return;
    const [x, y] = pos(e);
    if (drawing.pts) drawing.pts.push([x, y]); else { drawing.x2 = x; drawing.y2 = y; }
    draw();
  });
  canvas.addEventListener('pointerup', () => {
    if (!drawing) return;
    const d = drawing; drawing = null;
    const tiny = d.pts ? d.pts.length < 2 : Math.hypot(d.x2 - d.x1, d.y2 - d.y1) < 4;
    if (!tiny) shapes.push(d);
    draw();
  });
  let textAt = null;
  function startText(x, y, e) {
    textAt = { x, y };
    const r = stage.getBoundingClientRect();
    textIn.hidden = false;
    textIn.value = '';
    textIn.style.left = e.clientX - r.left + stage.scrollLeft + 'px';
    textIn.style.top = e.clientY - r.top + stage.scrollTop + 'px';
    textIn.style.color = color;
    textIn.style.fontSize = (14 + (size * 2 + 2) * 4) * scale + 'px';
    setTimeout(() => textIn.focus(), 0);
  }
  function commitText() {
    if (!textAt || textIn.hidden) return;
    const v = textIn.value.trim();
    if (v) shapes.push({ t: 'text', color, w: size * 2 + 2, x: textAt.x, y: textAt.y, text: v });
    textAt = null; textIn.hidden = true; draw();
  }
  textIn.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); commitText(); }
    if (e.key === 'Escape') { e.stopPropagation(); textAt = null; textIn.hidden = true; }
  });
  textIn.addEventListener('blur', commitText);

  const output = () => { commitText(); draw(); return canvas.toDataURL('image/png'); };
  async function act(a) {
    if (a === 'close') return close();
    if (a === 'undo') { shapes.pop(); return draw(); }
    if (a === 'size') { size = (size + 1) % 4; return sync(); }
    if (a === 'full') {
      if (shot?.full) return;
      // The page has to be visible again for a moment to be captured whole.
      root.classList.add('busy');
      await cmd('modal', false);
      const s = await cmd('shotCapture', true);
      await cmd('modal', true);
      root.classList.remove('busy');
      if (s) load(s, true);
      return;
    }
    if (a === 'copy') { if (await cmd('shotCopy', output())) close(); return; }
    if (a === 'save') { if (await cmd('shotSave', output(), shot?.url)) close(); return; }
    if (a === 'saveAs') { if (await cmd('shotSaveAs', output(), shot?.url)) close(); }
  }
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-tool]'); if (t) { commitText(); tool = t.dataset.tool; return sync(); }
    const c = e.target.closest('[data-color]'); if (c) { color = c.dataset.color; if (textAt) textIn.style.color = color; return sync(); }
    const b = e.target.closest('[data-shot]'); if (b) act(b.dataset.shot);
  });
  document.addEventListener('keydown', e => {
    if (!open || e.target === textIn) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); shapes.pop(); draw(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'c') { e.preventDefault(); act('copy'); }
    else if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); act(e.shiftKey ? 'saveAs' : 'save'); }
  }, true);
  window.addEventListener('resize', () => { if (open) fit(); });

  function load(s, keepShapes) {
    shot = s;
    if (!keepShapes) shapes = [];
    img = new Image();
    img.onload = () => { fit(); sync(); };
    img.src = s.data;
  }
  async function show(s) {
    if (typeof closeOverlay === 'function' && typeof overlay !== 'undefined' && overlay) closeOverlay();
    if (typeof closePage === 'function') closePage();
    if (!open) await cmd('modal', true);
    open = true;
    root.hidden = false;
    root.classList.add('in');
    load(s);
    sync();
  }
  function close() {
    if (!open) return;
    open = false; drawing = null; textAt = null; textIn.hidden = true;
    root.hidden = true; root.classList.remove('in');
    img = null; shot = null; shapes = [];
    cmd('modal', false);
  }
  window.openShot = show;
  window.shotOpen = () => open;
})();
