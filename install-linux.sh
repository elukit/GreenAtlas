#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# SMVDU Green Atlas — one-command Linux installer
#
#   curl -fsSL https://elukit.github.io/GreenAtlas/install-linux.sh | bash
#
# What it does (all inside your home folder — no sudo, no root):
#   1. Downloads the latest AppImage for your CPU architecture.
#   2. Makes it executable (this is the step that makes double-click work —
#      files downloaded through a browser arrive as 0644, so the file manager
#      silently refuses to launch them).
#   3. Installs it to ~/.local/bin/smvdu-green-atlas.AppImage.
#   4. Adds a "SMVDU Green Atlas" launcher to your application menu, so you
#      can start it like any other app instead of hunting for the file.
#   5. If your system has no FUSE 2 library (Ubuntu 24.04+ / Mint 22+), the
#      launcher transparently falls back to `--appimage-extract-and-run`.
#
# Options:
#   ./install-linux.sh --uninstall     remove the app and its launcher
#   ./install-linux.sh --dir <path>    install somewhere else
# ---------------------------------------------------------------------------
set -euo pipefail

REPO="elukit/GreenAtlas"
APP_ID="smvdu-green-atlas"
BIN_DIR="${HOME}/.local/bin"
APP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/greenatlas"
DESKTOP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ICON_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/256x256/apps"
SITE="https://elukit.github.io/GreenAtlas"

say()  { printf '  %s\n' "$*"; }
fail() { printf '\nError: %s\n' "$*" >&2; exit 1; }

UNINSTALL=0
DIR_SET=0
while [ $# -gt 0 ]; do
    case "$1" in
        --uninstall) UNINSTALL=1; shift ;;
        --dir) [ $# -ge 2 ] || fail "--dir needs a path"; BIN_DIR="$2"; DIR_SET=1; shift 2 ;;
        -h|--help) sed -n '2,22p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *) fail "unknown option: $1 (try --help)" ;;
    esac
done

APPIMAGE="${BIN_DIR}/${APP_ID}.AppImage"
LAUNCHER="${BIN_DIR}/${APP_ID}"
DESKTOP_FILE="${DESKTOP_DIR}/${APP_ID}.desktop"

if [ "$UNINSTALL" = "1" ]; then
    # Reuse the directory the app was installed into (recorded at install time)
    # unless --dir was passed again.
    if [ "$DIR_SET" = "0" ] && [ -f "${APP_DIR}/install.path" ]; then
        BIN_DIR="$(cat "${APP_DIR}/install.path")"
        APPIMAGE="${BIN_DIR}/${APP_ID}.AppImage"
        LAUNCHER="${BIN_DIR}/${APP_ID}"
    fi
    echo "Removing SMVDU Green Atlas..."
    rm -f "$APPIMAGE" "$LAUNCHER" "$DESKTOP_FILE" "$ICON_DIR/${APP_ID}.png"
    rm -rf "$APP_DIR"
    command -v update-desktop-database >/dev/null 2>&1 && \
        update-desktop-database "$DESKTOP_DIR" >/dev/null 2>&1 || true
    say "Done. The app and its menu launcher are gone."
    exit 0
fi

# --- pick the right download -------------------------------------------------
case "$(uname -m)" in
    x86_64|amd64)  ARCH="amd64" ;;
    aarch64|arm64) ARCH="aarch64" ;;
    *) fail "unsupported CPU architecture: $(uname -m). Build from source: https://github.com/${REPO}/tree/main/ga-app" ;;
esac

command -v curl >/dev/null 2>&1 || fail "curl is required (install it, or use the .deb from ${SITE}/download.html)"
command -v tar  >/dev/null 2>&1 || true

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "SMVDU Green Atlas — Linux installer (${ARCH})"

URL="https://github.com/${REPO}/releases/latest/download/SMVDU.Green.Atlas_${ARCH}.AppImage"

# GitHub release asset names include the version (SMVDU.Green.Atlas_3.4.0_amd64.AppImage),
# so ask the API for the exact name; fall back to the direct pattern if the API is
# rate-limited or offline.
API="https://api.github.com/repos/${REPO}/releases/latest"
RESOLVED=""
if command -v python3 >/dev/null 2>&1; then
    RESOLVED="$(curl -fsSL "$API" 2>/dev/null | python3 -c '
import json, sys
try:
    data = json.load(sys.stdin)
except Exception:
    sys.exit(0)
arch = sys.argv[1]
for asset in data.get("assets", []):
    name = asset.get("name", "")
    if name.endswith("_" + arch + ".AppImage"):
        print(asset.get("browser_download_url", ""))
        break
' "$ARCH" 2>/dev/null || true)"
fi
if [ -n "$RESOLVED" ]; then
    URL="$RESOLVED"
else
    # Fallback when the API is rate-limited or python3 is missing: read the tag
    # from the /releases/latest redirect and build the asset URL ourselves.
    TAG="$(curl -fsSLI -o /dev/null -w '%{url_effective}' \
        "https://github.com/${REPO}/releases/latest" 2>/dev/null | sed 's#.*/##' || true)"
    if [ -n "$TAG" ] && [ "$TAG" != "latest" ]; then
        VER="${TAG#v}"
        URL="https://github.com/${REPO}/releases/download/${TAG}/SMVDU.Green.Atlas_${VER}_${ARCH}.AppImage"
    fi
fi

echo "Downloading $(basename "$URL") ..."
curl -fL --retry 3 --progress-bar -o "$TMP/greenatlas.AppImage" "$URL" \
    || fail "download failed. Check your connection, or grab the .deb from ${SITE}/download.html"

SIZE="$(wc -c < "$TMP/greenatlas.AppImage" | tr -d ' ')"
[ "$SIZE" -gt 1000000 ] || fail "downloaded file is only ${SIZE} bytes — the download did not complete"

# --- install -----------------------------------------------------------------
mkdir -p "$BIN_DIR" "$DESKTOP_DIR" "$ICON_DIR" "$APP_DIR"
mv -f "$TMP/greenatlas.AppImage" "$APPIMAGE"
chmod 755 "$APPIMAGE"          # <-- the fix for "double-click does nothing"
printf '%s\n' "$BIN_DIR" > "$APP_DIR/install.path"   # remembered for --uninstall

# FUSE 2 is what the AppImage runtime mounts through. Ubuntu 24.04+ and Mint 22+
# no longer ship it by default, so fall back to the extract-and-run mode.
HAVE_FUSE=0
if command -v ldconfig >/dev/null 2>&1 && ldconfig -p 2>/dev/null | grep -q 'libfuse\.so\.2'; then
    HAVE_FUSE=1
fi

cat > "$LAUNCHER" <<EOF
#!/usr/bin/env bash
# Launcher generated by install-linux.sh
set -e
export WEBKIT_DISABLE_COMPOSITING_MODE="\${WEBKIT_DISABLE_COMPOSITING_MODE:-1}"
if [ "${HAVE_FUSE}" = "1" ]; then
    exec "${APPIMAGE}" "\$@"
else
    exec "${APPIMAGE}" --appimage-extract-and-run "\$@"
fi
EOF
chmod 755 "$LAUNCHER"

# Icon for the menu entry (best effort — the launcher works without it).
if curl -fsSL -o "$ICON_DIR/${APP_ID}.png" "${SITE}/icons/icon-192x192.png" 2>/dev/null; then
    ICON_PATH="$ICON_DIR/${APP_ID}.png"
else
    ICON_PATH="$APPIMAGE"
fi

cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Type=Application
Name=SMVDU Green Atlas
GenericName=Digital Herbarium & GIS Atlas
Comment=Offline-capable campus flora database and vegetation GIS atlas
Exec=${LAUNCHER} %U
Icon=${ICON_PATH}
Terminal=false
Categories=Education;Science;Geography;
Keywords=herbarium;flora;gis;atlas;botany;smvdu;
StartupWMClass=SMVDU Green Atlas
EOF
chmod 644 "$DESKTOP_FILE"

command -v update-desktop-database >/dev/null 2>&1 && \
    update-desktop-database "$DESKTOP_DIR" >/dev/null 2>&1 || true

echo
echo "Installed:"
say "app       ${APPIMAGE}"
say "launcher  ${LAUNCHER}"
say "menu entry ${DESKTOP_FILE}"
echo
if [ "$HAVE_FUSE" = "1" ]; then
    echo "Start it from your application menu (search \"Green Atlas\"), or run:"
else
    echo "Note: libfuse2 was not found on this system, so the launcher uses"
    echo "      --appimage-extract-and-run automatically (slightly slower start,"
    echo "      identical behaviour). Install libfuse2 if you want the fast path."
    echo
    echo "Start it from your application menu (search \"Green Atlas\"), or run:"
fi
say "${LAUNCHER}"
echo
echo "Uninstall at any time with:  curl -fsSL ${SITE}/install-linux.sh | bash -s -- --uninstall"
