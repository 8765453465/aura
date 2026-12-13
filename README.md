<div align="center">

<img src="aura-site/logo.svg" alt="Aura Browser Logo" width="110" height="110" />

# Aura Browser

**The internet, minus the noise.**  
A calm, private, open-source web browser for Windows — drawn in bright wax crayon on graphite paper.

[![License: MIT](https://img.shields.io/badge/License-MIT-ffd35c.svg?style=flat-square)](LICENSE)
[![Platform: Windows 10 & 11 (x64)](https://img.shields.io/badge/Windows-10%20%26%2011%20(64--bit)-7cc6fe.svg?style=flat-square)](https://github.com/8765453465/aura/releases/latest)
[![Website](https://img.shields.io/badge/Website-aura.itsmello.cloud-c4a7ff.svg?style=flat-square)](https://aura.itsmello.cloud)
[![Aura Search](https://img.shields.io/badge/Search-aurasearch.itsmello.cloud-8fe388.svg?style=flat-square)](https://aurasearch.itsmello.cloud)
[![GitHub Release](https://img.shields.io/github/v/release/8765453465/aura?style=flat-square&color=ff9ecf)](https://github.com/8765453465/aura/releases/latest)

[Download for Windows](https://github.com/8765453465/aura/releases/latest) · [Website](https://aura.itsmello.cloud) · [Aura Search](https://aurasearch.itsmello.cloud) · [Report a Bug](https://github.com/8765453465/aura/issues/new?template=bug_report.md) · [Request a Feature](https://github.com/8765453465/aura/issues/new?template=feature_request.md)

</div>

---

<p align="center">
  <img src="docs/mockups/aura-browser-hero.jpg" alt="Aura Browser desktop mockup in bright wax crayon style" width="100%" />
</p>

## Why Aura?

Modern browsers feel crowded, loud, and hungry for your data. **Aura** is built to feel like a calm desk instead of a billboard:

- **Ads & trackers blocked from page one** — powered by `@ghostery/adblocker-electron`, stripping ads, trackers, and tracking query parameters (`utm_*`, `fbclid`, `gclid`, etc.) out of the box.
- **Zero telemetry** — nothing is phoned home. No usage analytics, no crash-report spam, no account required.
- **Colorful Spaces** — keep *Personal*, *Work*, and *Games* in separate color-coded workspaces, each with its own tabs and pinned favorites.
- **Split View** — open two pages side by side inside a single window without juggling windows.
- **Game Mode** — automatically steps aside and puts background tabs to sleep while you play so your CPU and RAM stay free.
- **Aura Search built in** — a fast, private, public metasearch engine ([aurasearch.itsmello.cloud](https://aurasearch.itsmello.cloud)) with zero logs, zero cookies, live domain discovery, and instant answers.
- **Auto-updates via GitHub Releases** — installed builds quietly check this repository for new versions and let you restart when ready.
- **100% Open Source (MIT)** — the browser, the marketing website, and the search engine all live right here in one repository.

---

## Visual Tour

### Colorful Spaces, Split View & Game Mode

<p align="center">
  <img src="docs/mockups/aura-spaces-splitview.jpg" alt="Aura Browser Split View and Colorful Spaces mockup" width="100%" />
</p>

### Built-In Private Search (`Aura Search`)

<p align="center">
  <img src="docs/mockups/aura-search-mockup.jpg" alt="Aura Search UI mockup in bright wax crayon style" width="100%" />
</p>

---

## Download & Install

Grab the latest Windows 10/11 (64-bit) build directly from **[GitHub Releases](https://github.com/8765453465/aura/releases/latest)** or from **[aura.itsmello.cloud](https://aura.itsmello.cloud)**:

| Build | Best For | Direct Download |
| :--- | :--- | :--- |
| **Windows Installer** (`Aura-Setup-0.1.0.exe`) | Standard install, Start Menu shortcut, file associations, and automatic updates | [Download Installer](https://github.com/8765453465/aura/releases/latest/download/Aura-Setup-0.1.0.exe) |
| **Portable** (`Aura-Portable-0.1.0.exe`) | Try Aura immediately with no installation required | [Download Portable](https://github.com/8765453465/aura/releases/latest/download/Aura-Portable-0.1.0.exe) |

> **Windows SmartScreen note:** Because Aura is brand new and unsigned, Windows may display *"Windows protected your PC"* on the first launch. Click **More info** → **Run anyway**. You can also inspect the source code and build Aura yourself using the steps below.

---

## Repository Structure

This monorepo contains everything that powers Aura:

```text
aura/
├── aura/                  # Electron + Chromium desktop browser for Windows
│   ├── src/
│   │   ├── main.js        # Main process, Spaces, privacy hardening, sessions, search
│   │   ├── features.js    # Auto-updater (GitHub Releases), reader mode, downloads, extras
│   │   ├── store.js       # Local settings & workspace persistence
│   │   └── ui/            # Crayon UI shell, settings pages, onboarding, menus
│   ├── build/             # App icons, NSIS installer scripts, WinGet manifests
│   └── package.json       # Dependencies & electron-builder config
├── aura-site/             # Static website (https://aura.itsmello.cloud) on Cloudflare Workers
├── aura-search/           # Private public search engine (https://aurasearch.itsmello.cloud)
├── docs/mockups/          # Bright wax-crayon UI mockups
├── .github/               # Bug report & feature request templates
└── LICENSE                # MIT License
```

---

## Building From Source

### Prerequisites

- **Windows 10 or 11 (64-bit)**
- **Node.js 20+** (includes `npm`) — [nodejs.org](https://nodejs.org/)
- **Git** — [git-scm.com](https://git-scm.com/)

### 1. Clone the repository

```powershell
git clone https://github.com/8765453465/aura.git
cd aura
```

### 2. Run Aura in development mode

```powershell
cd aura
npm install
npm start
```

For verbose debug logging:

```powershell
npm run dev
```

### 3. Build Windows Installer & Portable `.exe`

```powershell
cd aura
npm run dist
```

Built artifacts are placed in `aura/dist/`:
- `Aura-Setup-<version>.exe` (NSIS installer)
- `Aura-Portable-<version>.exe` (standalone portable executable)
- `Aura-Setup-<version>.exe.blockmap` & `latest.yml` (used by `electron-updater` for differential auto-updates)

> **Windows `MAX_PATH` tip:** NSIS (`makensis.exe`) has a 260-character path limit. If you clone this repo into a very deep folder path, either clone closer to `C:\dev\aura` or temporarily map a short drive letter:
> ```powershell
> subst Y: .
> cd Y:\aura
> npm run dist
> cd $env:USERPROFILE
> subst Y: /D
> ```

---

## Deploying the Website & Aura Search

Both `aura-site` and `aura-search` run on **Cloudflare Workers**.

### Aura Website (`aura-site/`)

```powershell
cd aura-site
npx wrangler deploy
```

The download buttons automatically pull the latest `Aura-Setup-*.exe` and `Aura-Portable-*.exe` directly from this repository's GitHub Releases.

### Aura Search (`aura-search/`)

```powershell
cd aura-search
npx wrangler deploy
```

Aura Search works out of the box with zero API keys (using live domain resolution, Google News RSS, Google Suggest, Wikipedia, Brave, Bing, and Mwmbl).  
To upgrade it to **1:1 real-time Google Search** (including sitelinks, Answer Boxes, Knowledge Panels, News, and Images), add a free API key from [serper.dev](https://serper.dev) as a Worker secret:

```powershell
npx wrangler secret put SERPER_API_KEY
```

*(It also supports `BRAVE_API_KEY` or `GOOGLE_API_KEY` + `GOOGLE_CX`.)*

---

## Reporting Bugs & Requesting Features

Found a bug, visual glitch, or a site that doesn't behave properly in Aura?

1. **Search existing issues** first at [github.com/8765453465/aura/issues](https://github.com/8765453465/aura/issues) to see if it's already reported.
2. **Open a Bug Report** using our [Bug Report Template](https://github.com/8765453465/aura/issues/new?template=bug_report.md) and include:
   - Your **Aura version** (Installer or Portable) and **Windows version**.
   - Clear **steps to reproduce** the issue.
   - Any screenshots or DevTools console errors.
3. **Request a Feature** using our [Feature Request Template](https://github.com/8765453465/aura/issues/new?template=feature_request.md).

### Security Vulnerabilities

If you discover a security or privacy issue (such as a sandbox escape, XSS in internal `aura://` pages, or unexpected network telemetry), please open an issue labeled `security` or contact the maintainer directly before posting public exploit details.

---

## Contributing

Contributions of all sizes are welcome — bug fixes, UI polish, privacy improvements, docs, and translations!

1. **Fork** this repository and create a feature branch:
   ```powershell
   git checkout -b fix/my-improvement
   ```
2. **Keep changes focused and clean** — Aura intentionally avoids heavy build toolchains and external runtime trackers.
3. **Test locally** with `npm start` inside `aura/`.
4. **Open a Pull Request** describing what you changed, why, and screenshots if it touches the UI.

---

## Auto-Updates

Installed copies of Aura automatically check `https://github.com/8765453465/aura/releases/latest` using `electron-updater`:
- When a new release is published with `latest.yml`, `Aura-Setup-<version>.exe`, and its `.blockmap`, Aura downloads the update in the background and shows a toast prompting you to restart.
- You can also check manually or toggle automatic updates in **Settings → About / Updates**.

---

## License

Aura Browser, its website, and Aura Search are open source under the **[MIT License](LICENSE)**.  
You are free to use, modify, distribute, and build upon this project with attribution.
