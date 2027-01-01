/**
 * SMVDU Green Atlas: Startup loading screen (js/boot.js)
 *
 * Loaded from <head> on every page so the full-screen curtain exists before
 * the first paint — the atlas never flashes an unstyled or half-hydrated page.
 *
 * The curtain lifts once BOTH are true (or after a safety timeout):
 *   1. the local database finished hydrating  → `smvdu:dataready` event
 *   2. the page itself finished loading       → window `load` event
 *
 * In the packaged desktop app the native window starts hidden
 * (tauri.conf.json → windows[0].visible = false) and is shown here as soon as
 * the curtain is on screen, so the very first frame the user sees is the
 * loading screen rather than a blank webview.
 */
(() => {
    'use strict';

    const MIN_VISIBLE_MS = 420;
    const MAX_WAIT_MS = 8000;
    const startedAt = Date.now();

    let screen = null;
    let statusEl = null;
    let dataReady = false;
    let pageLoaded = document.readyState === 'complete';
    let finished = false;

    function desktopWindow() {
        try {
            const api = window.__TAURI__;
            if (api && api.window && typeof api.window.getCurrentWindow === 'function') {
                return api.window.getCurrentWindow();
            }
        } catch (error) {
            /* not running inside Tauri */
        }
        return null;
    }

    function revealDesktopWindow() {
        const win = desktopWindow();
        if (!win || typeof win.show !== 'function') return;
        try {
            const result = win.show();
            if (result && typeof result.catch === 'function') result.catch(() => {});
        } catch (error) {
            /* ignore */
        }
    }

    function setStatus(message) {
        if (statusEl) statusEl.textContent = message;
    }

    function markup() {
        return `
            <div class="ga-boot-inner">
                <svg class="ga-boot-mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
                    <circle class="ga-boot-ring" cx="32" cy="32" r="27" fill="none" stroke-width="3"></circle>
                    <circle class="ga-boot-ring-progress" cx="32" cy="32" r="27" fill="none" stroke-width="3"
                            stroke-dasharray="42 128"></circle>
                    <path class="ga-boot-leaf" d="M32 18c8 4 12 10 12 17a12 12 0 0 1-24 0c0-7 4-13 12-17zm0 6v22"></path>
                </svg>
                <p class="ga-boot-eyebrow">SMVDU</p>
                <p class="ga-boot-title">Green Atlas</p>
                <div class="ga-boot-bar" role="presentation"><span class="ga-boot-bar-fill"></span></div>
                <p class="ga-boot-status" id="gaBootStatus">Opening the campus herbarium…</p>
            </div>`;
    }

    function mount() {
        if (screen || document.getElementById('gaBootScreen')) return;
        screen = document.createElement('div');
        screen.id = 'gaBootScreen';
        screen.setAttribute('role', 'status');
        screen.setAttribute('aria-live', 'polite');
        screen.setAttribute('aria-label', 'Loading SMVDU Green Atlas');
        screen.innerHTML = markup();
        statusEl = screen.querySelector('#gaBootStatus');

        /* Append as early as possible: <html> exists while <head> is parsed. */
        const host = document.body || document.documentElement;
        host.appendChild(screen);
        revealDesktopWindow();
    }

    function lift(reason) {
        if (finished) return;
        finished = true;
        const element = screen || document.getElementById('gaBootScreen');
        const elapsed = Date.now() - startedAt;
        const wait = Math.max(0, MIN_VISIBLE_MS - elapsed);

        const hide = () => {
            if (!element) {
                window.dispatchEvent(new CustomEvent('smvdu:booted', { detail: { reason } }));
                return;
            }
            element.classList.add('is-finishing', 'is-hiding');
            const remove = () => {
                if (element.parentNode) element.parentNode.removeChild(element);
            };
            element.addEventListener('transitionend', remove, { once: true });
            setTimeout(remove, 700);
            window.dispatchEvent(new CustomEvent('smvdu:booted', { detail: { reason } }));
        };

        setTimeout(hide, wait);
    }

    function maybeLift() {
        if (!dataReady || !pageLoaded) return;
        lift('ready');
    }

    /* ---------- wire up ---------- */

    mount();

    window.addEventListener('smvdu:dataready', (event) => {
        dataReady = true;
        const detail = event && event.detail;
        const count = Array.isArray(detail) ? detail.length : 0;
        setStatus(count ? `Catalogue ready — ${count} specimens` : 'Catalogue ready');
        maybeLift();
    });

    window.addEventListener('load', () => {
        pageLoaded = true;
        maybeLift();
    }, { once: true });

    /* Pages without the data engine (or a stalled database) must never hang. */
    setTimeout(() => {
        if (finished) return;
        setStatus('Continuing without the local catalogue…');
        lift('timeout');
    }, MAX_WAIT_MS);

    /* The curtain must never survive a failed script load. */
    window.addEventListener('error', (event) => {
        if (event && event.target && event.target.tagName === 'SCRIPT' && !dataReady) {
            dataReady = true;
            maybeLift();
        }
    }, true);

    if (document.readyState === 'complete') {
        pageLoaded = true;
        maybeLift();
    }
})();
