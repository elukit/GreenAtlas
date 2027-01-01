# 🌿 SMVDU Green Atlas

> **Identify • Document • Map • Connect**

[![Release](https://img.shields.io/badge/Release-v3.4.2-10b981.svg)](https://github.com/elukit/GreenAtlas/releases/tag/v3.4.2)
[![Live Portal](https://img.shields.io/badge/Live%20Portal-GitHub%20Pages-1e4620.svg)](https://elukit.github.io/GreenAtlas/)
[![Desktop](https://img.shields.io/badge/Desktop-Windows%20x64%20%7C%20x86%20%7C%20ARM64%20%7C%20Linux-0284c7.svg)](https://github.com/elukit/GreenAtlas/releases/tag/v3.4.2)
[![Architecture](https://img.shields.io/badge/Architecture-Static%20PWA%20%2B%20Tauri%20v2-b5835a.svg)](#-tech-stack--architecture)
[![License](https://img.shields.io/badge/License-GPLv3-6b7280.svg)](LICENSE)

**SMVDU Green Atlas** is an offline-capable Progressive Web Application (PWA), native desktop application, and digital botanical database built to catalog, georeference, and analyze vascular flora across the **Shri Mata Vaishno Devi University (SMVDU)** campus in Kakryal, Katra, Jammu & Kashmir.

---

## 🌐 Live Portal & Desktop Downloads

* **Web Application (PWA):** [elukit.github.io/GreenAtlas](https://elukit.github.io/GreenAtlas/)
* **Desktop App (`v3.4.2`):** Installers are published on the [GitHub Releases](https://github.com/elukit/GreenAtlas/releases/tag/v3.4.2) page and listed on the in-app **Download App** page:
  * **Windows 64-bit (`x64` — Intel/AMD):** `SMVDU.Green.Atlas_3.4.2_x64-setup.exe` (NSIS) or `SMVDU.Green.Atlas_3.4.2_x64_en-US.msi`
  * **Windows 32-bit (`x86`):** `SMVDU.Green.Atlas_3.4.2_x86-setup.exe` (NSIS) or `SMVDU.Green.Atlas_3.4.2_x86_en-US.msi`
  * **Windows ARM64 (Snapdragon):** `SMVDU.Green.Atlas_3.4.2_arm64-setup.exe`
  * **Linux:** `SMVDU.Green.Atlas_3.4.2_amd64.deb`, `SMVDU.Green.Atlas-3.4.2-1.x86_64.rpm`, `SMVDU.Green.Atlas_3.4.2_amd64.AppImage`
    * AppImage: run `chmod +x SMVDU.Green.Atlas_3.4.2_amd64.AppImage` once, then double-click. Without the execute bit the file manager does nothing. If it still fails, run it in a terminal to see the error and add `--appimage-extract-and-run` when FUSE (`libfuse2t64`) is missing; on Ubuntu/Debian/Mint the `.deb` is the most reliable option — `cd ~/Downloads` first, then `sudo apt install ./SMVDU.Green.Atlas_3.4.2_amd64.deb` (apt reports *E: Unsupported file … given on commandline* when that path does not exist).
    * **Skip the manual steps:** `curl -fsSL https://elukit.github.io/GreenAtlas/install-linux.sh | bash` ([`install-linux.sh`](install-linux.sh)) downloads the right AppImage, sets the execute bit, adds a **SMVDU Green Atlas** menu launcher and falls back to `--appimage-extract-and-run` when FUSE 2 is absent. Add `--uninstall` to remove it again.
* **In-app updates (desktop):** on launch the app checks the signed update feed; when a newer release exists it shows a download progress bar, verifies the signature, installs the update and relaunches itself.

---

## ✨ Core Modules & Capabilities

| Module | File | Capabilities |
|---|---|---|
| **Portal & Telemetry** | `index.html` | Live campus flora metrics synchronized with IndexedDB (`smvdu:dataready` / `smvdu:datachanged`), project scope, and quick module routing. |
| **Herbarium Database** | `database.html` | 175 catalogued taxa across 69 families (73 verified, 116 georeferenced); multi-facet search (botanical name, synonyms, voucher cross-references, Dogri/English vernacular, family, sector, toxicity, IUCN, phenology); offline field observation intake with GPS & canvas image compression (`1600px`); UTF-8 BOM CSV exports with formula-injection protection. |
| **QR & Plaque Engine** | `database.html` | Local offline QR generation (`js/qrcode.min.js`) resolving to public deep links (`database.html?q=ID`) and printable `6" × 4"` landscape botanical field plaques. |
| **Vegetation GIS Map** | `maps.html` | Interactive Leaflet (`v1.9.4`) + MarkerCluster map across 4 ecological sectors (*Pine Ridge Belt*, *Academic Avenue*, *Lower Scrublands*, *Ravine Corridors*), WGS84 geodesy (`GeographicLib v1.52.1`), campus boundary polygon, pinpoint dropper, and GeoJSON export. |
| **Ecological Audit** | `research.html` | Data-derived sector composition breakdown, 6-phase field survey timetable, interactive specimen hovercards, and one-click institutional citation copy. |
| **Toxicology & Safety** | `safety.html` | Four-tier clinical toxicity classification (*Safe*, *Mild Irritant*, *Toxic*, *Unknown / Not assessed*), active chemical agents, first-aid actions, and SMVDU Medical Centre emergency routing. |
| **Settings & Data Sync** | `js/settings.js`, `js/data-sync.js` | Theme, motion, default basemap, dataset status and a manual **Sync now** action that pulls a SHA-256 verified `data/flora.json` from the project repository. |
| **Download Center** | `download.html`, `js/download.js` | Live list of published installers from the latest GitHub Release, platform guidance and desktop-runtime detection. |
| **Desktop Shell & Updater** | `ga-app/` | Tauri v2 wrapper for Windows (x64 / x86 / ARM64) and Linux (`.deb` / `.rpm` / `.AppImage`) with signed in-app updates (`js/app-update.js`). |

---

## 🛠️ Tech Stack & Architecture

* **Frontend:** HTML5, CSS3 (Custom Properties, Light/Dark Theme Engine, Print Media Queries), Vanilla JavaScript (ES6+)
* **Desktop Wrapper:** [Tauri v2](https://v2.tauri.app/) (Rust backend + Microsoft Edge WebView2 on Windows, WebKitGTK on Linux) with `tauri-plugin-updater`
* **GIS & Geodesy:** [Leaflet.js](https://leafletjs.com/) (`v1.9.4`), [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster) (`v1.5.3`), [GeographicLib](https://geographiclib.sourceforge.io/) (`v1.52.1`) — all vendored locally in `vendor/`
* **Offline & Storage:** Service Worker API (`sw.js`, cache `smvdu-green-atlas-v3.4.2` + 900-tile bounded offline map pack refreshed weekly by `js/maps-offline.js`), IndexedDB (`SMVDU_BIO_INDEXED_DB` v5), Web App Manifest (`manifest.json`)
* **Assets:** Self-hosted Inter, Playfair Display and JetBrains Mono (`vendor/fonts/`) and an inline icon font (`css/icons.css`) — no CDN requests
* **Security:** Enforcing Content Security Policy (CSP), SHA-256 verified dataset sync, minisign-verified desktop updates, HTML output escaping, and spreadsheet formula guards

---

## 📁 Repository Structure

```text
.
├── .gitignore               # Git ignore rules (build output, deps, tooling)
├── index.html               # Landing page & live campus ecological telemetry
├── database.html            # Searchable flora database, QR plaques & observation intake
├── maps.html                # Interactive GIS vegetation map interface
├── research.html            # Evidence-based ecological audit & sector composition
├── safety.html              # Clinical toxicity reference & emergency protocols
├── download.html            # Download center for the desktop app
├── manifest.json            # PWA web app manifest & shortcuts
├── sw.js                    # Offline service worker & GIS tile cache (v3.4.2)
├── css/
│   ├── style.css            # Core design tokens, layout, dark mode & navigation
│   ├── boot.css             # Startup screen and desktop update progress bar
│   ├── fonts.css            # Self-hosted @font-face declarations
│   ├── icons.css            # Inline icon font
│   ├── settings.css         # Settings dialog
│   ├── database.css         # Ledger table, modals & 6"x4" plaque print stylesheet
│   ├── maps.css             # GIS map viewport, legend & sidebar styles
│   ├── research.css         # Ecological audit tables, hovercards & timeline
│   ├── safety.css           # Clinical hazard cards & emergency triage layout
│   └── download.css         # Download center layout
├── js/
│   ├── data.js              # 175-taxa dataset & IndexedDB v5 persistence layer
│   ├── data-sync.js         # Verified dataset sync from the GitHub repository
│   ├── app-update.js        # Desktop self-update UI (progress bar + relaunch)
│   ├── boot.js              # Startup curtain
│   ├── theme-init.js        # Pre-paint theme resolution
│   ├── main.js              # Theme controller, navigation drawer & home telemetry sync
│   ├── settings.js          # Settings dialog (theme, motion, map, data, about)
│   ├── database.js          # Search, pagination, QR/plaque generator, CSV export & intake
│   ├── qrcode.min.js        # Local QR code generator (qrcode-generator v1.4.4)
│   ├── maps-core.js         # Leaflet initialization, WGS84 geodesy & marker layers
│   ├── maps-controls.js     # Sector filters, pinpoint tool, GeoJSON export & session state
│   ├── maps-offline.js      # Offline map-pack status, weekly tile refresh & offline badge
│   ├── research.js          # Sector metrics, hovercards & citation copier
│   ├── safety.js            # Toxicity filter pills & hazard triage search
│   └── download.js          # Download center logic & GitHub Release listing
├── data/
│   ├── flora.json           # Dataset (v3.5.0) distributed to the web and desktop apps
│   └── manifest.json        # Dataset manifest with SHA-256 checksums
├── icons/                   # Favicons, Apple touch icon & maskable PWA icons
├── vendor/                  # Leaflet, MarkerCluster, GeographicLib and self-hosted fonts
├── ga-app/                  # Tauri v2 desktop shell, build scripts & updater
├── CHANGELOG.md             # Version history and release notes
├── CONTRIBUTING.md          # Local setup and contribution guidelines
├── SECURITY.md              # Vulnerability disclosure policy
└── LICENSE                  # GNU General Public License v3.0
```

---

## 🚀 Local Development & Preview

Service Workers and IndexedDB require an HTTP(S) origin. Serve the repository root using any local static web server:

```bash
python -m http.server 8080
```

Then open `http://localhost:8080` in your browser.

---

## 🤝 Contributing & Security

* See [`CONTRIBUTING.md`](CONTRIBUTING.md) for local setup, data schema conventions, and pull request guidelines.
* See [`SECURITY.md`](SECURITY.md) for reporting vulnerabilities or data-integrity issues.

---

## 📄 License

Distributed under the terms specified in [`LICENSE`](LICENSE).
