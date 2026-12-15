// Tiny JSON persistence. Everything stays on this machine.
const fs = require('fs');
const path = require('path');

class JsonFile {
  constructor(file, defaults) {
    this.file = file;
    this.timer = null;
    this.writing = false;
    this.dirty = false;
    let data = {};
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
    this.data = merge(structuredClone(defaults), data);
  }
  save(delay = 400) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flushAsync(), delay);
  }
  async flushAsync() {
    clearTimeout(this.timer);
    if (this.writing) { this.dirty = true; return; }
    this.writing = true;
    this.dirty = false;
    const tmp = this.file + '.tmp';
    try {
      const payload = JSON.stringify(this.serialize ? this.serialize() : this.data);
      await fs.promises.mkdir(path.dirname(this.file), { recursive: true });
      await fs.promises.writeFile(tmp, payload);
      await fs.promises.rename(tmp, this.file);
    } catch (e) { console.error('save failed', e); }
    finally {
      this.writing = false;
      if (this.dirty) { this.dirty = false; this.flushAsync(); }
    }
  }
  flush() {
    clearTimeout(this.timer);
    this.dirty = false;
    const tmp = this.file + '.tmp';
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(this.serialize ? this.serialize() : this.data));
      fs.renameSync(tmp, this.file);
    } catch (e) { console.error('save failed', e); }
  }
}

// Fill missing keys from defaults without clobbering saved values.
function merge(defaults, saved) {
  if (Array.isArray(defaults) || typeof defaults !== 'object' || defaults === null) {
    return saved === undefined ? defaults : saved;
  }
  const out = { ...defaults };
  for (const k of Object.keys(saved || {})) {
    out[k] = k in defaults ? merge(defaults[k], saved[k]) : saved[k];
  }
  return out;
}

module.exports = { JsonFile };
