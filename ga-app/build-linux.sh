#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# SMVDU Green Atlas — Linux (Ubuntu / Debian / Fedora) desktop build script
#
# Produces, for the current CPU architecture (x86_64 or aarch64):
#   src-tauri/target/release/bundle/deb/*.deb        Ubuntu / Debian / Mint
#   src-tauri/target/release/bundle/rpm/*.rpm        Fedora / RHEL / openSUSE
#   src-tauri/target/release/bundle/appimage/*.AppImage   universal Linux
#
# Usage:  ./build-linux.sh            (all bundles)
#         ./build-linux.sh deb        (only .deb)
# ---------------------------------------------------------------------------
set -euo pipefail

cd "$(dirname "$0")"

BUNDLES="${1:-deb,rpm,appimage}"

if ! command -v cargo >/dev/null 2>&1; then
    echo "Rust/cargo not found. Install it with: curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh" >&2
    exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
    echo "Node.js/npm not found. Install Node 20+ first." >&2
    exit 1
fi

# Tauri v2 on Ubuntu/Debian needs WebKitGTK 4.1 and the GTK3 stack.
if command -v apt-get >/dev/null 2>&1; then
    MISSING=()
    for pkg in libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf; do
        dpkg -s "$pkg" >/dev/null 2>&1 || MISSING+=("$pkg")
    done
    if [ "${#MISSING[@]}" -gt 0 ]; then
        echo "Installing missing Ubuntu/Debian packages: ${MISSING[*]}"
        sudo apt-get update
        sudo apt-get install -y "${MISSING[@]}"
    fi
fi

[ -d node_modules ] || npm ci

# Signed releases set TAURI_SIGNING_PRIVATE_KEY so updater artifacts (.sig + latest.json)
# are produced. Local builds without a key use tauri.unsigned.json, which disables
# createUpdaterArtifacts so the bundle step does not fail looking for a private key.
TAURI_ARGS=(--bundles "$BUNDLES")
if [ -z "${TAURI_SIGNING_PRIVATE_KEY:-}" ]; then
    echo "TAURI_SIGNING_PRIVATE_KEY not set — building without updater artifacts."
    TAURI_ARGS+=(--config src-tauri/tauri.unsigned.json)
fi

echo "Building Linux bundles ($BUNDLES) for $(uname -m)..."
npm run tauri build -- "${TAURI_ARGS[@]}"

echo
echo "Build finished. Installers:"
find src-tauri/target/release/bundle -maxdepth 2 -type f \( -name '*.deb' -o -name '*.rpm' -o -name '*.AppImage' \) -printf '  %p\n' 2>/dev/null || true
