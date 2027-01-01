# SMVDU Green Atlas — Desktop App (Tauri v2)

Native desktop wrapper around the same static website (`index.html`, `css/`, `js/`, …)
that powers <https://elukit.github.io/GreenAtlas/>. The app lives in `ga-app/`
inside the repository, next to the website files, so GitHub Actions can build the
installers for every platform and publish them to GitHub Releases.
Version **3.4.2** adds the **Esri Terrain Relief** basemap and caps
Street/Topographic native zoom at 17 so tiles upscale instead of blanking.
It keeps the signed **in-app updates** of the desktop shell and the
**Download App** navigation entry: external links (GitHub Releases
installers) are handed to the OS default browser through the Rust
`open_external` command, so the WebView never navigates away from the atlas.

## Supported platforms

| Platform | Architectures | Installer formats |
|---|---|---|
| **Ubuntu / Debian / Linux Mint** | x86_64, arm64 | `.deb` (apt), `.rpm` (Fedora/RHEL/openSUSE), `.AppImage` (universal) |
| **Windows 11 / 10** | x64 (Intel/AMD), x86 (32-bit), ARM64 (Snapdragon) | NSIS `setup.exe`, MSI |

Linux builds target glibc 2.35 (Ubuntu 22.04+ / Debian 12+ / Linux Mint 21+).
On Debian/Ubuntu the WebView comes from `libwebkit2gtk-4.1-0` (installed
automatically by the `.deb`; on Ubuntu 20.04 or older use the `.AppImage`).

## Running the Linux AppImage

Files downloaded from a browser are **not executable**, so double-clicking a
fresh `SMVDU.Green.Atlas_<version>_amd64.AppImage` does nothing at all (no
window, no error). Fix it once per download:

```bash
chmod +x SMVDU.Green.Atlas_3.4.2_amd64.AppImage   # exact name of the file you saved
./SMVDU.Green.Atlas_3.4.2_amd64.AppImage          # first run from a terminal
```

In the file manager the same thing is *right-click → Properties → Permissions →
Allow executing file as program*.

**Or let the installer do it** — no sudo, everything stays in your home folder:

```bash
curl -fsSL https://elukit.github.io/GreenAtlas/install-linux.sh | bash
```

It fetches the AppImage matching your CPU, sets the execute bit, drops it in
`~/.local/bin/smvdu-green-atlas.AppImage`, adds a **SMVDU Green Atlas** entry to
your application menu, and writes a launcher that uses
`--appimage-extract-and-run` automatically when FUSE 2 is missing. Remove it
again with `... | bash -s -- --uninstall`.

Other causes of a silent no-op, in order of likelihood:

| Symptom | Cause | Fix |
|---|---|---|
| Nothing happens on double-click, file is not executable | Browser strips the exec bit | `chmod +x <file>.AppImage` |
| Nothing happens, terminal says `dlopen(): error loading libfuse.so.2` | FUSE 2 missing (Mint/Ubuntu 24.04+ may need it) | `sudo apt install libfuse2t64` **or** run with `--appimage-extract-and-run` |
| Nothing happens, terminal says `cannot execute binary file` / `No such file` | Wrong architecture (e.g. `arm64` build on x64) | Download `*_amd64.AppImage` |
| Window opens but stays blank/white on NVIDIA | WebKitGTK DMA-BUF renderer | `WEBKIT_DISABLE_DMABUF_RENDERER=1 ./<file>.AppImage` |

The `.deb` package has none of these failure modes and is the recommended
install on Ubuntu / Debian / Mint: `sudo apt install ./SMVDU.Green.Atlas_3.4.2_amd64.deb`.

## Build locally

Run these commands from the **repository root** (the folder that contains
`index.html` and `ga-app/`).

### Ubuntu / Debian

```bash
cd ga-app
./build-linux.sh            # .deb + .rpm + .AppImage for the host CPU
./build-linux.sh deb        # only the .deb
```

The script installs the required apt packages (`libwebkit2gtk-4.1-dev`,
`libgtk-3-dev`, `librsvg2-dev`, `patchelf`, …) if they are missing.

Manual equivalent:

```bash
sudo apt-get install -y libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev \
  libxdo-dev libssl-dev libayatana-appindicator3-dev patchelf build-essential
npm ci
npm run build:linux
```

### Windows (PowerShell)

```powershell
cd ga-app
.\build-windows.ps1          # x64 (setup.exe + .msi)
.\build-windows.ps1 all      # x64 + 32-bit x86 + ARM64
```

Manual equivalent:

```powershell
rustup target add i686-pc-windows-msvc aarch64-pc-windows-msvc   # optional targets
npm ci
npm run build:windows             # x64  -> nsis + msi
npm run build:windows:x86         # x86  -> nsis + msi
npm run build:windows:arm64       # arm64 -> nsis
```

Installers land in `src-tauri/target/<target>/release/bundle/`.

## Continuous builds

`.github/workflows/desktop-release.yml` (repository root) builds **all five**
targets — Linux x64, Linux arm64, Windows x64, Windows x86 and Windows ARM64 —
and attaches every installer to the GitHub Release when a `v*` tag is pushed.
The website's **Download App** page reads
`https://api.github.com/repos/elukit/GreenAtlas/releases/latest` and lists
whatever assets are published there.

## In-app updates

The desktop app ships with the Tauri v2 updater plugin (`tauri-plugin-updater`).
On launch — and from **Settings → About → Check for app updates** — the app asks
`app_update_status` whether
`https://github.com/elukit/GreenAtlas/releases/latest/download/latest.json`
advertises a version newer than the running build.

When an update exists, `js/app-update.js` shows a progress bar, the user starts
the download, the package is downloaded and its minisign signature is verified
against `tauri.conf.json → plugins.updater.pubkey`. The app then installs the
update, announces that it will relaunch and restarts itself (`app.restart()`).

To publish signed updates:

1. Generate a signing key **once** and keep the private key out of the repository:
   `npx tauri signer generate -w ~/.tauri/greenatlas.key`
2. Paste the printed public key into `tauri.conf.json → plugins.updater.pubkey`.
3. Export `TAURI_SIGNING_PRIVATE_KEY` (and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`
   if one was set) in the release workflow before `npm run build:*`.
   `bundle.createUpdaterArtifacts` is already enabled, so each signed build emits
   `.sig` files and `latest.json`. Local builds **without** the key automatically
   pass `--config src-tauri/tauri.unsigned.json`, which turns updater artifacts
   off so `build-linux.sh` / `build-windows.ps1` still succeed unsigned.
4. Upload `latest.json` and the signed bundles to the GitHub Release.

Until a public key is configured the app reports `configured: false` and the
update bar only offers the releases page — nothing is downloaded or executed
without a verified signature. On Linux the updater replaces the `.AppImage` in
place; `.deb` and `.rpm` installs are updated by installing the new package.

## How the desktop shell works

* `scripts/prepare-frontend.mjs` stages the website (repository root: `*.html`,
  `css/`, `js/`, `icons/`, `manifest.json`, `sw.js`) into `ga-app/dist/`. It runs
  automatically through `beforeBuildCommand` / `beforeDevCommand`, so
  `npm run tauri build` and `tauri dev` always bundle the current site. Tauri
  cannot point `frontendDist` at the repository root directly because that folder
  also contains `src-tauri/target`, hence the staging step. `ga-app/dist/` is
  git-ignored.
* `src-tauri/src/lib.rs` → `open_external(url)` validates the URL and launches
  `xdg-open` (Linux), `cmd /C start` (Windows) or `open` (macOS);
  `app_update_status` / `app_update_install` drive the signed self-update.
* `js/main.js` intercepts `http(s)` link clicks when running inside Tauri and
  routes them through `open_external`.
* `js/download.js` detects the desktop runtime and adjusts the Download Center
  wording accordingly.
* `js/app-update.js` renders the update bar (download progress, install,
  relaunch notice) and calls the two updater commands.
