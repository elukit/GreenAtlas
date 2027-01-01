/**
 * SMVDU Green Atlas: Download Center logic (js/download.js)
 *
 * - Detects whether the page is running inside the packaged desktop app
 *   (Tauri v2) and explains that installer links open in the system browser.
 * - Reads the latest published GitHub Release and lists every installer
 *   asset (Windows x86 / x64 / ARM64, Linux .deb / .rpm / .AppImage) with
 *   direct download links. Falls back to the release page when offline or
 *   rate-limited.
 */
(() => {
    'use strict';

    const REPO_OWNER = 'elukit';
    const REPO_NAME = 'GreenAtlas';
    const RELEASES_PAGE = `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/latest`;
    const API_URL = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`;

    const isDesktopApp = Boolean(
        window.__TAURI__?.core?.invoke || window.__TAURI_INTERNALS__
    );

    function formatBytes(bytes) {
        if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) {
            return '';
        }
        const units = ['B', 'KB', 'MB', 'GB'];
        const exponent = Math.min(
            Math.floor(Math.log(bytes) / Math.log(1024)),
            units.length - 1
        );
        const value = bytes / Math.pow(1024, exponent);
        return `${value.toFixed(value >= 10 || exponent === 0 ? 0 : 1)} ${units[exponent]}`;
    }

    function describeAsset(name) {
        const lower = name.toLowerCase();

        if (lower.endsWith('.exe')) {
            if (lower.includes('arm64')) return 'Windows · ARM64 installer (NSIS)';
            if (lower.includes('x86') || lower.includes('i686')) return 'Windows · 32-bit installer (NSIS)';
            return 'Windows · 64-bit installer (NSIS)';
        }
        if (lower.endsWith('.msi')) {
            if (lower.includes('arm64')) return 'Windows · ARM64 package (MSI)';
            if (lower.includes('x86') || lower.includes('i686')) return 'Windows · 32-bit package (MSI)';
            return 'Windows · 64-bit package (MSI)';
        }
        if (lower.endsWith('.deb')) {
            if (lower.includes('arm64')) return 'Linux · Debian/Ubuntu ARM64 package';
            return 'Linux · Debian/Ubuntu package (.deb)';
        }
        if (lower.endsWith('.rpm')) {
            if (lower.includes('aarch64')) return 'Linux · Fedora/RHEL/openSUSE ARM64 package';
            return 'Linux · Fedora/RHEL/openSUSE package (.rpm)';
        }
        if (lower.endsWith('.appimage')) {
            if (lower.includes('aarch64')) return 'Linux · Universal AppImage (ARM64)';
            return 'Linux · Universal AppImage';
        }
        if (lower.endsWith('.dmg') || lower.endsWith('.app.tar.gz')) {
            return 'macOS · Disk image';
        }
        return 'Release asset';
    }

    function setStatus(message, isError = false) {
        const status = document.getElementById('dl-asset-status');
        if (!status) return;
        status.textContent = message;
        status.hidden = false;
        status.style.borderColor = isError ? 'var(--icon-fg-red)' : '';
        status.style.color = isError ? 'var(--icon-fg-red)' : '';
    }

    function renderAssets(assets) {
        const list = document.getElementById('dl-asset-list');
        const status = document.getElementById('dl-asset-status');
        if (!list) return;

        if (!Array.isArray(assets) || assets.length === 0) {
            list.hidden = true;
            setStatus(
                'No installers have been published for the latest release yet — open the releases page to check again.'
            );
            return;
        }

        const order = ['.exe', '.msi', '.deb', '.rpm', '.appimage', '.dmg'];
        const sorted = [...assets].sort((a, b) => {
            const rank = (asset) => {
                const lower = asset.name.toLowerCase();
                const index = order.findIndex((ext) => lower.endsWith(ext));
                return index === -1 ? order.length : index;
            };
            return rank(a) - rank(b) || a.name.localeCompare(b.name);
        });

        list.textContent = '';
        sorted.forEach((asset) => {
            const row = document.createElement('li');
            row.className = 'dl-asset-row';

            const meta = document.createElement('div');
            meta.className = 'dl-asset-meta';

            const name = document.createElement('span');
            name.className = 'dl-asset-name';
            name.textContent = asset.name;

            const size = document.createElement('span');
            size.className = 'dl-asset-size';
            const kind = describeAsset(asset.name);
            const humanSize = formatBytes(asset.size);
            size.textContent = humanSize ? `${kind} · ${humanSize}` : kind;

            meta.append(name, size);

            // AppImages downloaded from GitHub lose their executable bit, so a
            // plain double-click does nothing. Offer the exact one-line fix.
            if (asset.name.toLowerCase().endsWith('.appimage')) {
                const cmd = `chmod +x ${asset.name} && ./${asset.name}`;
                const hint = document.createElement('button');
                hint.type = 'button';
                hint.className = 'dl-asset-cmd';
                hint.textContent = cmd;
                hint.title = 'Copy this command and run it in the folder where the AppImage was downloaded';
                hint.addEventListener('click', () => {
                    const reset = () => { hint.textContent = cmd; };
                    if (navigator.clipboard?.writeText) {
                        navigator.clipboard.writeText(cmd).then(() => {
                            hint.textContent = 'Copied — paste in a terminal';
                            setTimeout(reset, 2500);
                        }, reset);
                    }
                });
                meta.append(hint);
            }

            const link = document.createElement('a');
            link.href = asset.browser_download_url;
            link.rel = 'noopener noreferrer';
            link.target = '_blank';
            link.setAttribute('download', '');
            link.innerHTML = '<i class="fa-solid fa-download" aria-hidden="true"></i> Get';

            row.append(meta, link);
            list.appendChild(row);
        });

        list.hidden = false;
        if (status) status.hidden = true;
    }

    async function loadLatestRelease() {
        setStatus('Checking GitHub Releases for the latest installers…');

        try {
            const response = await fetch(API_URL, {
                headers: { Accept: 'application/vnd.github+json' },
                cache: 'no-store'
            });

            if (!response.ok) {
                throw new Error(`GitHub API responded with ${response.status}`);
            }

            const release = await response.json();
            renderAssets(release.assets || []);
        } catch (error) {
            const list = document.getElementById('dl-asset-list');
            if (list) list.hidden = true;
            setStatus(
                'Could not reach the GitHub release feed right now. Use the “Latest release on GitHub” button above to download the installers.',
                true
            );
            console.warn('[Green Atlas] Release feed unavailable:', error);
        }
    }

    function applyContext() {
        const bannerTitle = document.getElementById('dl-context-title');
        const bannerText = document.getElementById('dl-context-text');
        const chip = document.getElementById('dl-context-chip');

        if (isDesktopApp) {
            document.documentElement.setAttribute('data-desktop-app', 'true');
            if (chip) chip.textContent = 'DESKTOP APP · 3.4.0';
            if (bannerTitle) bannerTitle.textContent = 'You are running the SMVDU Green Atlas desktop app';
            if (bannerText) {
                bannerText.textContent =
                    'Installer links below open in your system browser so the download is handled by Windows or Linux. The web version stays available for any device with a browser.';
            }
        } else if (bannerTitle && bannerText) {
            bannerTitle.textContent = 'Choose your platform';
            bannerText.textContent =
                'Every package below wraps the same offline-capable atlas that runs on this website. Windows (32-bit, 64-bit and ARM64) and Ubuntu/Debian, Fedora/RHEL and AppImage builds are published on GitHub Releases.';
        }
    }

    function init() {
        applyContext();

        const year = document.getElementById('dl-year');
        if (year) year.textContent = String(new Date().getFullYear());

        if (typeof window.fetch === 'function') {
            loadLatestRelease();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
