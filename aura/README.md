# Aura

A calm, private browser for Windows on the Chromium engine (via Electron).

## Run

```powershell
npm start
```

## Package an installer

```powershell
npx electron-builder --win nsis portable
```

## What's in it

- **Privacy:** ads, trackers and cookie lists blocked by default (Ghostery engine); pop-up blocker; third-party cookies never sent; Global Privacy Control; HTTPS first; no telemetry, crash reports or pings; private tabs that forget everything.
- **Tabs:** spaces with colours, pinned tabs with unread badges, folders, live RSS folders, split view, peek (Alt+click), side or top tabs (Ctrl+Shift+S), and reopening closed tabs (Ctrl+Shift+T).
- **Memory and games:** tabs sleep after a while you choose, and only the visible tab loads at start. Game mode lowers Aura's priority and puts tabs to sleep when you switch away. Hardware acceleration can be turned off.
- **Extensions:** install from the Chrome Web Store with "Add to Chrome", or load an unpacked extension.
- **Tools:** reader, full-page capture, translate, find, per-site zoom, history, downloads, bookmarks bar, importing from Chrome, Edge, Brave, Vivaldi or Opera, and sync through a folder.

Source: `src/main.js` (engine), `src/ui/` (interface), `src/ui/menu.*` (styled menus).
