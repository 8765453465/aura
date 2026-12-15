// Bridge for Aura's floating menu layer.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('menu', {
  onShow: fn => ipcRenderer.on('menu', (_e, d) => fn(d)),
  pick: (id, keepOpen) => ipcRenderer.send('menu:pick', id, !!keepOpen),
  close: () => ipcRenderer.send('menu:close'),
  onPatch: fn => ipcRenderer.on('menu-patch', (_e, d) => fn(d)),
  onBackdrop: fn => ipcRenderer.on('menu-bg', (_e, d) => fn(d)),
});
