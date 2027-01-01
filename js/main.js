(() => {
    'use strict';

    const THEME_STORAGE_KEY = 'smvdu_floris_theme';
    const VALID_THEMES = new Set(['dark', 'light']);
    const THEME_PREFERENCES = new Set(['dark', 'light', 'system']);
    const APP_VERSION = '3.4.2';

    function getStoredPreference() {
        try {
            const storedTheme = localStorage.getItem(THEME_STORAGE_KEY);
            return THEME_PREFERENCES.has(storedTheme) ? storedTheme : null;
        } catch (error) {
            return null;
        }
    }

    function getStoredTheme() {
        const preference = getStoredPreference();
        return VALID_THEMES.has(preference) ? preference : null;
    }

    function getSystemTheme() {
        return window.matchMedia?.('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light';
    }

    function getInitialTheme() {
        return getStoredTheme() || getSystemTheme();
    }

    function applyTheme(theme, persist = false) {
        const preference = THEME_PREFERENCES.has(theme) ? theme : 'system';
        const nextTheme = VALID_THEMES.has(preference)
            ? preference
            : getSystemTheme();

        document.documentElement.setAttribute('data-theme', nextTheme);

        if (persist) {
            try {
                if (preference === 'system') {
                    localStorage.removeItem(THEME_STORAGE_KEY);
                } else {
                    localStorage.setItem(THEME_STORAGE_KEY, preference);
                }
            } catch (error) {
                // Ignore storage errors.
            }
        }

        return nextTheme;
    }

    // Apply the theme as soon as this shared script loads.
    applyTheme(getInitialTheme());

    /*
     * Shared theme API (used by the Settings panel and future surfaces).
     */
    window.GreenAtlas = Object.assign(window.GreenAtlas || {}, {
        version: APP_VERSION,
        theme: {
            get: () =>
                document.documentElement.getAttribute('data-theme') ||
                getSystemTheme(),
            getPreference: () => getStoredPreference() || 'system',
            set: (theme, persist = true) => applyTheme(theme, persist),
            sync: () => applyTheme(getStoredPreference() || 'system'),
            system: getSystemTheme
        }
    });

    // Shared HTML escaping helper.
    window.escapeHtml = function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    };

    document.addEventListener('DOMContentLoaded', () => {
        /*
         * Desktop App (Tauri) Back Navigation Button when history exists.
         */
        const isTauriApp = Boolean(
            window.__TAURI__ ||
            window.__TAURI_INTERNALS__ ||
            window.location.hostname === 'tauri.localhost' ||
            window.location.protocol === 'tauri:'
        );

        if (isTauriApp && window.history.length > 1) {
            const headerControls =
                document.querySelector('.header-controls') ||
                document.getElementById('settingsBtn')?.parentElement ||
                document.querySelector('.home-header');

            if (headerControls && !document.getElementById('tauriBackBtn')) {
                const backBtn = document.createElement('button');
                backBtn.id = 'tauriBackBtn';
                backBtn.type = 'button';
                backBtn.className = 'theme-toggle-btn';
                backBtn.setAttribute('aria-label', 'Go back to previous page');
                backBtn.setAttribute('title', 'Back (Alt + Left Arrow)');
                backBtn.innerHTML = '<i class="fa-solid fa-arrow-left" aria-hidden="true"></i>';
                backBtn.addEventListener('click', () => window.history.back());
                headerControls.prepend(backBtn);
            }
        }

        /*
         * Highlight the current navigation item.
         */
        const currentPage = window.location.pathname
            .split('/')
            .pop()
            .toLowerCase();

        document.querySelectorAll('nav a[href]').forEach((link) => {
            const linkPage = link.getAttribute('href')
                ?.split('/')
                .pop()
                .split('?')[0]
                .toLowerCase();

            if (
                linkPage &&
                (
                    linkPage === currentPage ||
                    (currentPage === '' && linkPage === 'index.html')
                )
            ) {
                link.classList.add('active');
            }
        });

        /*
         * Retractable Navigation Drawer Handler (Hover + Click Support)
         */
        const menuBtn = document.getElementById('btn-toggle-menu');
        const navDrawer = document.getElementById('retractable-nav-drawer');
        const menuIcon = document.getElementById('menu-icon');

        if (menuBtn && navDrawer) {
            let closeTimer = null;

            function openDrawer() {
                if (closeTimer) clearTimeout(closeTimer);
                navDrawer.classList.add('open');
                navDrawer.setAttribute('aria-hidden', 'false');
                menuBtn.setAttribute('aria-expanded', 'true');
                if (menuIcon) {
                    menuIcon.className = 'fa-solid fa-xmark';
                }
            }

            function closeDrawer() {
                navDrawer.classList.remove('open');
                navDrawer.setAttribute('aria-hidden', 'true');
                menuBtn.setAttribute('aria-expanded', 'false');
                if (menuIcon) {
                    menuIcon.className = 'fa-solid fa-bars';
                }
            }

            // Hover behavior is only helpful on devices with a real pointer, and
            // only once that pointer has actually moved on this page. A fresh
            // document fires a synthetic `mouseenter` for whatever happens to
            // sit under the resting cursor, which used to leave the drawer stuck
            // open after following a link from inside it.
            const supportsHover = window.matchMedia?.('(hover: hover)').matches;
            let pointerMoved = false;
            function queueClose() {
                closeTimer = setTimeout(closeDrawer, 180);
            }

            if (supportsHover) {
                window.addEventListener('pointermove', (event) => {
                    if (event && (event.movementX || event.movementY)) pointerMoved = true;
                }, { passive: true });
                const hoverOpen = () => {
                    if (pointerMoved) openDrawer();
                };
                menuBtn.addEventListener('mouseenter', hoverOpen);
                navDrawer.addEventListener('mouseenter', hoverOpen);
                menuBtn.addEventListener('mouseleave', queueClose);
                navDrawer.addEventListener('mouseleave', queueClose);
            }

            // The drawer must never outlive the page it was opened on: close it
            // when a link inside it is followed, and whenever the document is
            // hidden, restored from the back/forward cache, or unloaded.
            navDrawer.querySelectorAll('a[href]').forEach((link) => {
                link.addEventListener('click', () => {
                    if (closeTimer) clearTimeout(closeTimer);
                    closeDrawer();
                });
            });
            window.addEventListener('pagehide', closeDrawer);
            window.addEventListener('pageshow', closeDrawer);
            document.addEventListener('visibilitychange', () => {
                if (document.hidden) closeDrawer();
            });

            // Manual toggle for click / touch devices
            menuBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (navDrawer.classList.contains('open')) {
                    closeDrawer();
                } else {
                    openDrawer();
                }
            });

            // Close when clicking anywhere outside the drawer.
            document.addEventListener('click', (e) => {
                if (
                    !navDrawer.contains(e.target) &&
                    !menuBtn.contains(e.target)
                ) {
                    closeDrawer();
                }
            });
        }

        /*
         * Sticky navigation state. The header remains in document flow, while
         * the wordmark/controls row eases to the viewport edge once scrolled.
         */
        const pageHeader = document.querySelector('.home-header');
        if (pageHeader) {
            let headerFrame = null;

            const syncHeaderState = () => {
                pageHeader.classList.toggle('is-scrolled', window.scrollY > 2);
                headerFrame = null;
            };

            const requestHeaderSync = () => {
                if (headerFrame !== null) return;
                headerFrame = window.requestAnimationFrame(syncHeaderState);
            };

            syncHeaderState();
            window.addEventListener('scroll', requestHeaderSync, { passive: true });
            window.addEventListener('resize', requestHeaderSync);
            window.addEventListener('pageshow', syncHeaderState);
        }

        /*
         * Home page live telemetry sync (when js/data.js is loaded).
         */
        function syncHomeTelemetry() {
            const heroTaxa = document.getElementById('hero-stat-taxa');
            const heroTaxaMeta = document.getElementById('hero-stat-taxa-meta');
            const heroFamilies = document.getElementById('hero-stat-families');
            if (!heroTaxa || typeof window.getCampusTelemetry !== 'function') return;

            const telemetry = window.getCampusTelemetry();
            if (!telemetry) return;

            heroTaxa.textContent = String(telemetry.totalSpecies);
            if (heroTaxaMeta) {
                const obsSuffix = telemetry.loggedObservationCount > 0
                    ? ` · ${telemetry.loggedObservationCount} logged`
                    : '';
                heroTaxaMeta.textContent = `${telemetry.verifiedCount} verified · ${telemetry.mappedCount} georeferenced${obsSuffix}`;
            }
            if (heroFamilies) {
                heroFamilies.textContent = String(telemetry.totalFamilies);
            }
        }

        syncHomeTelemetry();
        window.addEventListener('smvdu:dataready', syncHomeTelemetry);
        window.addEventListener('smvdu:datachanged', syncHomeTelemetry);

        /*
         * Synchronize theme changes between open tabs/windows.
         */
        window.addEventListener('storage', (event) => {
            if (event.key !== THEME_STORAGE_KEY) {
                return;
            }

            if (VALID_THEMES.has(event.newValue)) {
                applyTheme(event.newValue);
            } else {
                applyTheme(getSystemTheme());
            }
        });

        /*
         * Operating system theme change synchronization.
         */
        const mediaQuery = window.matchMedia?.('(prefers-color-scheme: dark)');
        mediaQuery?.addEventListener?.('change', () => {
            if (!getStoredTheme()) {
                applyTheme(getSystemTheme());
            }
        });

        /*
         * Register service worker (skip inside Tauri desktop/mobile shell).
         */
        if ('serviceWorker' in navigator && !isTauriApp) {
            navigator.serviceWorker.register('sw.js').catch(() => {});
        }
    });
})();

/* =========================================================
   PAGE & WINDOW TRANSITIONS
   ========================================================= */
(() => {
    const reduceMotion =
        window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        document.documentElement.getAttribute('data-motion') === 'reduce';

    if (!reduceMotion) {
        document.body.classList.add('page-enter');
        window.addEventListener('pageshow', () => {
            document.body.classList.remove('page-exit');
            document.body.classList.add('page-enter');
        });
    }

    document.addEventListener('click', (event) => {
        const link = event.target.closest('a[href]');
        if (!link || reduceMotion) return;

        const href = link.getAttribute('href');
        if (
            !href ||
            href.startsWith('#') ||
            href.startsWith('mailto:') ||
            href.startsWith('tel:') ||
            link.target === '_blank' ||
            link.hasAttribute('download')
        ) {
            return;
        }

        const destination = new URL(href, window.location.href);
        if (destination.origin !== window.location.origin) return;

        if (
            destination.pathname === window.location.pathname &&
            destination.search === window.location.search &&
            destination.hash
        ) {
            return;
        }

        event.preventDefault();
        document.body.classList.remove('page-enter');
        document.body.classList.add('page-exit');

        setTimeout(() => {
            window.location.href = destination.href;
        }, 180);
    });

    window.addEventListener('pageshow', (event) => {
        if (event.persisted) {
            document.body.classList.remove('page-exit');
        }
    });

    /* ------------------------------------------------------------------
       Desktop (Tauri) shell: send external links to the system browser
       ------------------------------------------------------------------
       The packaged app bundles these same pages. Release/download links
       (e.g. the Download App page) must not navigate the WebView away
       from the atlas, so they are handed to the Rust `open_external`
       command, which launches the OS default browser. */
    const desktopInvoke =
        window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === 'function'
            ? window.__TAURI__.core.invoke.bind(window.__TAURI__.core)
            : null;

    const isDesktopApp = Boolean(desktopInvoke || window.__TAURI_INTERNALS__);

    function openInSystemBrowser(url) {
        if (desktopInvoke) {
            return desktopInvoke('open_external', { url }).catch((error) => {
                console.error('[Green Atlas] open_external failed:', error);
                window.open(url, '_blank', 'noopener');
            });
        }
        window.open(url, '_blank', 'noopener');
        return Promise.resolve();
    }

    function showDesktopNotice(message) {
        let host = document.getElementById('ga-desktop-notice');
        if (!host) {
            host = document.createElement('div');
            host.id = 'ga-desktop-notice';
            host.className = 'ga-desktop-notice';
            host.setAttribute('role', 'status');
            host.setAttribute('aria-live', 'polite');
            document.body.appendChild(host);
        }
        host.textContent = message;
        host.classList.add('is-visible');
        clearTimeout(showDesktopNotice.timer);
        showDesktopNotice.timer = setTimeout(() => host.classList.remove('is-visible'), 5000);
    }

    function copyToClipboard(text) {
        try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                return navigator.clipboard.writeText(text).then(() => true).catch(() => false);
            }
        } catch (error) {
            /* clipboard API unavailable */
        }
        return Promise.resolve(false);
    }

    if (isDesktopApp) {
        document.addEventListener(
            'click',
            (event) => {
                const link = event.target && event.target.closest ? event.target.closest('a[href]') : null;
                if (!link) return;

                const href = link.getAttribute('href') || '';
                const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(href);
                const protocol = scheme ? scheme[1].toLowerCase() : '';

                /* tel: / mailto: cannot be loaded by the WebView — navigating to
                   them replaces the atlas with a dead "URL can't be shown" page
                   and the app has to be restarted. Copy the target instead and
                   tell the user, so the page is never lost. */
                if (protocol === 'tel' || protocol === 'mailto') {
                    event.preventDefault();
                    event.stopPropagation();

                    const target = href.slice(href.indexOf(':') + 1).split('?')[0];
                    const value = protocol === 'mailto' ? target : decodeURIComponent(target);
                    copyToClipboard(value).then((copied) => {
                        showDesktopNotice(
                            copied
                                ? `${protocol === 'tel' ? 'Number' : 'Address'} copied: ${value} — dial or write from your phone.`
                                : `${protocol === 'tel' ? 'Number' : 'Address'}: ${value}`
                        );
                    });
                    return;
                }

                if (protocol !== 'http' && protocol !== 'https') return;

                event.preventDefault();
                event.stopPropagation();
                openInSystemBrowser(href);
            },
            true
        );
    }

    window.GreenAtlas = Object.assign(window.GreenAtlas || {}, {
        isDesktopApp,
        openInSystemBrowser
    });
})();