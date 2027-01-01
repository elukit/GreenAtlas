# Changelog

All notable changes to **SMVDU Green Atlas**

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

_No unreleased changes._

## [3.4.2] - 2027-01-01

### Added
- **Terrain Relief basemap (`js/maps-core.js`, `js/maps-controls.js`, `maps.html`, `js/settings.js`):** a fifth keyless Esri layer (`World_Terrain_Base`, capped at its native z13) is now selectable from the map layer switcher and the default-basemap setting, alongside Atlas Grid, Street, Topographic and Satellite.

### Fixed
- **Street/Topographic blank tiles past zoom 17 in the packaged app (`js/maps-core.js`):** the shipped v3.4.1 desktop build predates this fix, so both layers now ship with `maxNativeZoom: 17` (Terrain 13) and Leaflet upscales the last real tile instead of showing blank placeholders.
- **Version alignment:** web pages (`js/main.js`, `js/settings.js`, `js/download.js`), the service-worker cache (`smvdu-green-atlas-v3.4.2-r0`), desktop manifests (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`) and documentation all report **3.4.2**.
- **"E: Unsupported file … given on commandline" from `apt` (`download.html`, `README.md`):** the Debian card told users to run `sudo apt install ./SMVDU.Green.Atlas_3.4.2_amd64.deb` without saying the shell must already be in the download folder, so pasting it from `~` fails with apt's misleading *Unsupported file* error (apt prints that whenever the path does not exist). The card now starts with `cd ~/Downloads`, explains the error, and the service-worker cache revision (`smvdu-green-atlas-v3.4.2-r1`) ships the corrected page.

## [3.4.1] - 2027-01-01

### Fixed
- **Dataset sync on stale PWA caches (`js/data-sync.js`, `sw.js`):** A page that paired the new `js/data-sync.js` with an older cached `js/data.js` failed with *"The local data engine is not available on this page."* Sync now checks that the data engine can apply a dataset **before** downloading anything and, if the page is still running a stale cached engine, tells the user to reload. The service-worker cache revision (`smvdu-green-atlas-v3.4.1-r6`) purges the stale mix.
- **Online sync actually reaches GitHub:** `data/manifest.json` is published on `raw.githubusercontent.com`, so sync now reads the manifest from the repository (falling back to the bundled copy when offline) instead of always comparing against the bundled manifest.
- **AppImage "does nothing on double-click" instructions (`download.html`, `ga-app/README.md`):** The install steps named a file that does not exist (`GreenAtlas_3.4.0_amd64.AppImage` (now `SMVDU.Green.Atlas_3.4.1_amd64.AppImage`)), so the copy-pasted `chmod +x` failed with *No such file or directory* and the download stayed non-executable — the AppImage then silently ignores double-clicks. Commands now use the real asset name (`SMVDU.Green.Atlas_3.4.1_amd64.AppImage`) and a troubleshooting table covers the other silent-failure causes (missing FUSE 2 → `--appimage-extract-and-run`, wrong architecture, blank window on NVIDIA → `WEBKIT_DISABLE_DMABUF_RENDERER=1`).
- **Navigation drawer stuck open after page change (`js/main.js`):** The drawer now closes when a link inside it is followed and on `pagehide` / `pageshow` / tab hide, and the hover-to-open handler ignores the synthetic `mouseenter` a fresh document fires under the resting cursor — the menu no longer stays centred over the new page until the app is restarted.
- **Street and Topographic basemaps were dead in the desktop app (`js/maps-core.js`, `js/maps-controls.js`, `maps.html`):** Both layers pointed at OpenStreetMap-hosted tiles, which the desktop build disabled, so only Atlas Grid and Satellite worked and the buttons ignored clicks. Atlas Grid, Street, Topographic, Terrain and Satellite now all work everywhere — the four tile layers use keyless Esri endpoints that allow embedding, and the desktop-only disabling is gone, so every basemap button switches the map. **Terrain Relief** (`World_Terrain_Base`, capped at its native z13) was added as a fifth provider.
- **Street/Topographic blank tiles past zoom 17 (`js/maps-core.js`):** Esri returns blank placeholder tiles above z17 over the campus, so both layers now cap `maxNativeZoom` at 17 (Terrain at 13) and Leaflet upscales instead of blanking out. Settings copy updated to describe the Esri basemaps.
- **Sluggish scrolling (`css/style.css`):** Dropped the sticky header's `backdrop-filter: blur(16px)`, which re-blurred the full width on every scroll frame; the dock background is already ~92% opaque so it looks the same and scrolls smoothly.
- **`tel:` / `mailto:` links bricked the desktop app (`js/main.js`, `css/style.css`):** The WebView cannot render those schemes and replaced the atlas with *"The URL can't be shown"*. They are now intercepted, the number/address is copied to the clipboard, and a toast confirms it — the page is never lost.

## [3.4.0] - 2027-01-01

### Added
- **Desktop self-update (`ga-app/src-tauri`, `js/app-update.js`):** The packaged app checks the signed Tauri update feed on launch and from **Settings → About → Check for app updates**. When a newer release exists it shows a download progress bar, verifies the minisign signature, installs the update, announces that the app will relaunch and then restarts itself.
- **Settings panel (`js/settings.js`, `css/settings.css`):** Theme, motion, default basemap, dataset sync and app information consolidated behind the settings button.
- **Download Center (`download.html`, `js/download.js`, `css/download.css`):** Lists the installers published on the latest GitHub Release and detects the desktop runtime.
- **Dataset sync hardening (`js/data-sync.js`, `js/data.js`):** Sync manifests must carry a SHA-256 checksum for every file, paths are restricted to the repository's `data/` folder, downloads are capped in size, remote files are only fetched over HTTPS from the project's own GitHub raw host, and records are sanitised before they reach the local database.

### Changed
- **Version alignment:** Web pages, the service worker cache (`smvdu-green-atlas-v3.4.0`), desktop manifests (`package.json`, `Cargo.toml`, `tauri.conf.json`) and documentation all report **3.4.0**.
- **Self-hosted assets:** Fonts, icons and Leaflet are served from `vendor/` and `icons/`; no CDN requests remain.
- **Root `.gitignore`:** Build output (`ga-app/dist`, `ga-app/release`, `src-tauri/target`), dependencies (`node_modules`), virtual environments and editor folders are ignored.

## [3.2.0] - 2026-11-20

### Added
- **Native Windows Desktop Application (Tauri v2):** Built and published native Windows desktop installers for **x64** (`.exe` / `.msi`), **x86 32-bit** (`.exe` / `.msi`), and **ARM64** (`.exe`) alongside the Progressive Web App for offline campus workstation deployment.

### Changed
- **Service Worker Cache Bump (`v3.2.0`):** Updated `sw.js` cache namespaces (`smvdu-green-atlas-v3.2.0` and `smvdu-green-atlas-gis-tiles-v3.2.0`) so returning PWA clients automatically purge stale `v3.1.5` assets and fetch the updated database scripts and stylesheets.

### Fixed
- **QR Deep-Link Resolution in Local & Tauri Environments (`js/database.js`):** Resolved `localhost`, `127.0.0.1`, `tauri.localhost`, `tauri:`, and `file:` origins to the public GitHub Pages base URL (`https://elukit.github.io/GreenAtlas/`) so generated specimen QR codes and printable plaques always point to a scannable public link.
- **Offline QR Download Fallback (`js/database.js`):** Prevented blocked `window.open(..., '_blank')` popup attempts inside Tauri desktop and mobile WebViews when remote QR image fallback downloads fail, displaying an inline offline status message instead.
- **Stylesheet Deduplication & Print Orientation (`css/database.css`):** Removed duplicate `.hazard-unknown` and `.qr-frame img` CSS declarations already defined in `style.css` and aligned plaque print engine documentation with the `6in x 4in` landscape plate layout.

## [3.1.5] - 2026-11-18

### Added
- **Botanical Synonyms & Voucher Cross-Referencing**: Added `synonyms` and `duplicateOf` schema fields in `js/data.js`, enabling search, CSV exports, `research.html` hovercards, and the Specimen Inspection Modal to resolve legacy binomial synonyms and duplicate voucher records to their canonical taxon.
- **Toxicological Agent & First-Aid Visibility**: Updated the Specimen Inspection Modal in `js/database.js` to display active chemical compounds (`toxicAgent`) and field first-aid notes (`firstAid`) for `Toxic` and `Mild Irritant` specimens.
- **Live Home Page Telemetry Sync**: Connected `index.html` and `js/main.js` to `getCampusTelemetry()` via `smvdu:dataready` and `smvdu:datachanged` events so catalogued taxa, verified counts, georeferenced counts, and family totals reflect newly logged field observations automatically.
- **ID & Synonym Search in Safety Triage**: Extended `js/safety.js` filtering to match specimen IDs and botanical synonyms alongside binomials, common names, Dogri names, and active toxins.

### Changed
- **Service Worker Cache Hardening (`v3.1.5`)**: Upgraded `sw.js` (`smvdu-green-atlas-v3.1.5`) to fetch app-shell and CDN assets with `cache: 'no-cache'` during installation, added LRU tile trimming (`500` tile cap) for ArcGIS basemaps, and enabled query-safe navigation fallback (`ignoreSearch: true`) for offline QR deep links.
- **Documentation & Repository Metadata**: Updated `README.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, and `.gitignore` for `v3.1.5` and the `elukit/GreenAtlas` repository path.

### Fixed
- **Strict Toxicity Fallback Normalization**: Updated `normalizeStoredToxicity()` so unassessed or unrecognized toxicity strings resolve consistently to `Unknown / Not assessed` across `js/data.js`, `js/database.js`, `js/maps-core.js`, `js/maps-controls.js`, and `js/safety.js`.

---

## [3.1.1] - 2026-10-19

### Added
- **Rebrand to SMVDU Green Atlas**: Transitioned platform branding from *SMVDU Floris* across all five HTML pages, navigation headers, footers, `manifest.json`, and `SECURITY.md`. Added a centred **GREEN ATLAS** wordmark to the sticky, scroll-aware navigation header.
- **Expanded & Verified Flora Catalogue**: Increased total records from 116 to **175 taxa** (`SMVDU-FL-001` through `SMVDU-FL-175`) across **69 documented families**, adding 59 new verified entries (`FL-117` to `FL-175`) and a per-record `verified` flag covering 73 records.
- **Verified Filtering & Datasheet Exports**: Added a **Verified Only** quick toggle, dynamic sector/habit dropdown filters, an **Unknown / Not assessed** toxicity filter, a separate **Verified CSV** export action, and bundled `master-datasheet.csv` (175 records) and `verified-datasheet.xlsx` (73 records).
- **Local QR Generation**: Added locally vendored `js/qrcode.min.js` (`qrcode-generator` v1.4.4) for offline-first QR code generation and 4×6 printable botanical plaques, keeping the remote QR API strictly as a fallback.
- **WGS84 Geodesy & Campus Boundary**: Added GeographicLib (`v1.52.1`) ellipsoidal geodesy calculations for sector and campus areas/perimeters, a distinct campus boundary polygon, a retractable map legend, fullscreen mode, a **Clear** pinpoint button, and sector deep linking (`maps.html?sector=…`).
- **Evidence-Based Ecological Audit**: Added a data-scope and limitations notice to `research.html`, live data-derived metrics, a sector composition table (including an *Unassigned* row), a 6-phase field survey timetable, interactive plant hovercards, and one-click institutional citation copying with `aria-live` feedback.
- **Safety Disclaimer & Unknown Toxicity Tier**: Added a clinical-limitation notice and a fourth **Unknown / Not assessed** toxicity tier to `safety.html` so missing values are never defaulted to *Safe*.
- **PWA Icon Suite**: Added 10 physical favicon, Apple touch, and PWA icon assets under `icons/` (`32×32`, SVG, Apple touch icon, and `72` to `512 px` PNGs).
- **Security Hardening**: Implemented an enforcing `Content-Security-Policy` meta tag and `strict-origin-when-cross-origin` referrer policy across all five pages, plus SHA-512 Subresource Integrity (`SRI`) attributes on Font Awesome, Leaflet, MarkerCluster, and GeographicLib.

### Changed
- **Home Page Architecture**: Redesigned the hero into a stacked "SMVDU / Green Atlas" title with the tagline *Identify – Document – Map – Connect* and contained release telemetry cards, removing IndexedDB initialization from the landing page to speed up initial load.
- **Modular GIS Architecture**: Split the monolithic `js/maps.js` into `js/maps-core.js` (map setup, WGS84 geodesy, layers, markers) and `js/maps-controls.js` (sector controls, accessibility, export, pinpoint, session restore), retaining `js/maps.js` as a documentation stub.
- **GeoJSON Export**: Upgraded GeoJSON export to respect the active sector filter and include sector polygons, the campus boundary polygon, area/perimeter properties, and generation metadata alongside flora points.
- **IndexedDB Schema & Migration (v4)**: Upgraded `SMVDU_BIO_INDEXED_DB` to schema version 4 with a verification index, automatically relocating legacy user observations with IDs `117+` to prevent collisions with the 59 new seed records.
- **CSV Export Hardening**: Upgraded CSV generation to 16 columns with full text quoting, doubled internal quotes, spreadsheet formula-injection prefixing (`=`, `+`, `-`, `@`), UTF-8 BOM encoding for Dogri script compatibility, and Blob-based downloads.
- **Accessibility & Responsive Design**: Expanded ARIA attributes across the site from 20 to 184, added 25 `:focus-visible` style rules, skip links, `aria-current` navigation states, modal focus trapping, inert backgrounds, `prefers-reduced-motion` support, native `<details>`/`<summary>` hazard cards, and horizontal table scroll hints.
- **Service Worker Cache**: Bumped service worker cache to `smvdu-green-atlas-v3.1.1`, caching the new icon set, local QR library, and split GIS modules while removing the unused `html5-qrcode` dependency.

### Fixed
- **Unsupported Research Claims**: Removed unsubstantiated hardcoded claims from `research.html` (1,420 tCO₂e/yr sequestration, 3.18 Shannon–Wiener index, 14.2% invasive pressure, "PEER REVIEWED" badge, and 6/6 survey completion).
- **Data Coercion & Observation Validation**: Stopped coercing missing toxicity to *Safe* or missing IUCN status to *Least Concern*; removed fallback coordinates from observation intake in favor of strict global/campus bounds validation, duplicate-entry warnings, image MIME/size validation (`10 MB` cap), and confirmed IndexedDB write reporting.
- **XSS & Injection Prevention**: Replaced unescaped HTML notification injection in the map controller with `textContent` and enforced HTML escaping across table rows, map popups, hazard cards, hovercards, and print plaques.
- **Medical Emergency Dialler**: Updated the SMVDU Medical Centre link on `safety.html` to `+91 1991 285524` without automatic DTMF pause dialling (`,,2222`), instructing callers to request extension `2222` manually.

---

## [2.3.0] - Baseline Release (SMVDU Floris)

### Added
- **5-Page Static PWA Architecture**: Built a zero-build progressive web app (`index.html`, `database.html`, `maps.html`, `research.html`, `safety.html`) with a web app manifest (`manifest.json`) and offline service worker (`sw.js`, cache `smvdu-floris-v2.3.0`) featuring network-first navigation, cache-first static assets, and a dedicated ArcGIS tile cache (`smvdu-floris-gis-tiles-v2`).
- **116-Taxa Master Botanical Dataset**: Curated 116 georeferenced vascular plant records (`SMVDU-FL-001` to `SMVDU-FL-116`) across 60 botanical families spanning four ecological zones (*Pine Ridge Belt*, *Academic Avenue*, *Lower Scrublands*, and *Ravine Corridors*) with scientific names, Dogri vernacular names, phenology, IUCN status, and toxicity metadata.
- **IndexedDB Storage Engine (`js/data.js`)**: Implemented `SMVDU_BIO_INDEXED_DB` (v2) with in-memory synchronous caching, automatic baseline seeding, live telemetry aggregation, and client-side field observation persistence.
- **Herbarium Database & Plaque Engine (`database.html`, `js/database.js`)**:
  - 15-item paginated ledger with live search and multi-facet filtering (Sector Zone, Plant Habit, Toxicity Profile).
  - Specimen detail inspection modal and dedicated QR code modal with `?q=ID` deep linking.
  - Field observation intake form with one-tap HTML5 Geolocation GPS capture and client-side canvas image resizing/compression (`1600px` HD JPEG).
  - Printable 4×6 inch physical botanical plaque generator (`@page` print layout) and full-catalogue CSV export.
- **Interactive Vegetation GIS Atlas (`maps.html`, `js/maps.js`)**:
  - Leaflet (`v1.9.4`) and Leaflet.markercluster (`v1.5.3`) map with Street, Satellite, and Topographic ArcGIS basemaps.
  - Interactive sector polygons with geodesic area/perimeter calculations, collapsible Sector Inspector sidebar, coordinate pinpoint dropper, GeoJSON point export, and 24-hour `localStorage` session recovery toast.
- **Sustainability Audit & Safety Triage (`research.html`, `safety.html`)**:
  - Ecological sampling methodology overview, sector biomass breakdown, 6-phase DYD Batch of 2026 survey timetable, and click-to-select institutional citation box.
  - Clinical toxicity filter pills (*Safe*, *Mild Irritant*, *Toxic*), searchable hazard profile cards with active chemical compounds and first-aid actions, exposure triage table, and SMVDU Medical Centre quick-call action.
- **Theme & Navigation System (`css/style.css`, `js/main.js`)**: Implemented instant light/dark theme loading (`smvdu_floris_theme`) with OS `prefers-color-scheme` detection, cross-tab storage sync, retractable navigation drawer, and smooth page transitions.