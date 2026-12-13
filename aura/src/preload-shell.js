// Bridge for Aura's own interface. Pages never get this.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('aura', {
  cmd: (name, ...args) => ipcRenderer.invoke('cmd', name, args),
  on: (channel, fn) => {
    if (!['state', 'ui'].includes(channel)) return;
    ipcRenderer.on(channel, (_e, data) => fn(data));
  },
});

// Extension buttons (<browser-action-list>) in the toolbar.
try { require('electron-chrome-extensions/browser-action').injectBrowserAction(); } catch (e) { console.error(e); }
