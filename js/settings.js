/* =========================================================
   SMVDU GREEN ATLAS — SETTINGS PANEL (js/settings.js)
   Institutional settings dialog opened from the header gear button.

   Sections are declared in SECTIONS below and rendered into a
   tabbed dialog, so new settings can be added by extending the
   markup/state helpers without touching any page.

   Stored keys (localStorage, device-local only):
     smvdu_floris_theme     'light' | 'dark'  (absent = follow system)
     smvdu_floris_motion    'reduce' | 'full' (absent = follow system)
     smvdu_floris_basemap   'atlas' | 'street' | 'topo' | 'satellite' | 'terrain'
   ========================================================= */
(() => {
    'use strict';

    const KEYS = {
        theme: 'smvdu_floris_theme',
        motion: 'smvdu_floris_motion',
        basemap: 'smvdu_floris_basemap',
        mapSession: 'smvdu_floris_map_session'
    };

    const VERSION = '3.4.2';

    const THEMES = [
        { id: 'light', label: 'Light', meta: 'Warm herbarium parchment', icon: 'fa-sun' },
        { id: 'dark', label: 'Dark', meta: 'Low-light field mode', icon: 'fa-moon' },
        { id: 'system', label: 'System', meta: 'Follow this device', icon: 'fa-circle-half-stroke' }
    ];

    // The packaged desktop build opens on the offline Atlas grid (it works with
    // no network) but can still pick every basemap: all of them are keyless
    // public services that permit bundled applications.
    const IS_DESKTOP_APP = (() => {
        try {
            if (window.__TAURI__ || window.__TAURI_INTERNALS__) return true;
            const protocol = window.location.protocol;
            if (protocol !== 'http:' && protocol !== 'https:') return true;
            return /(^|\.)tauri\.localhost$/i.test(window.location.hostname);
        } catch (error) {
            return false;
        }
    })();

    const DEFAULT_BASEMAP = IS_DESKTOP_APP ? 'atlas' : 'street';

    const BASEMAPS = [
        { id: 'atlas', label: 'Atlas Grid (offline)', meta: 'Self-drawn coordinate grid — no network requests' },
        { id: 'street', label: 'Street Map', meta: 'Esri World Street Map — roads, labels and campus approach' },
        { id: 'topo', label: 'Topographic', meta: 'Esri World Topographic — contours, terrain and relief context' },
        { id: 'satellite', label: 'Satellite Imagery', meta: 'Esri World Imagery — canopy and terrain context' },
        { id: 'terrain', label: 'Terrain Relief', meta: 'Esri World Terrain Base — shaded relief for regional context' }
    ];

    // Legacy value from earlier builds (OSM Germany style, now retired).
    const BASEMAP_ALIASES = { detailed: 'topo' };

    const SECTIONS = [
        { id: 'appearance', label: 'Appearance', icon: 'fa-palette' },
        { id: 'map', label: 'Map', icon: 'fa-map' },
        { id: 'data', label: 'Data', icon: 'fa-database' },
        { id: 'about', label: 'About', icon: 'fa-circle-info' }
    ];

    let backdrop = null;
    let dialog = null;
    let lastFocused = null;
    let activeTab = SECTIONS[0].id;
    let statusTimer = null;
    let resetArmed = false;
    let resetTimer = null;
    let dataStatusMessage = '';
    let dataStatusIsError = false;
    let dataStatusOffline = false;

    /* ---------- storage helpers ---------- */

    function readKey(key) {
        try {
            return localStorage.getItem(key);
        } catch (error) {
            return null;
        }
    }

    function writeKey(key, value) {
        try {
            localStorage.setItem(key, value);
            return true;
        } catch (error) {
            return false;
        }
    }

    function removeKey(key) {
        try {
            localStorage.removeItem(key);
        } catch (error) {
            /* ignore */
        }
    }

    function systemTheme() {
        return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light';
    }

    function systemMotion() {
        return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'reduce'
            : 'full';
    }

    function themeApi() {
        return window.GreenAtlas && window.GreenAtlas.theme ? window.GreenAtlas.theme : null;
    }

    /* ---------- preference state ---------- */

    function currentThemePreference() {
        const api = themeApi();
        if (api && typeof api.getPreference === 'function') {
            return api.getPreference();
        }
        const stored = readKey(KEYS.theme);
        return stored === 'light' || stored === 'dark' ? stored : 'system';
    }

    function applyThemePreference(pref) {
        const api = themeApi();
        if (api && typeof api.set === 'function') {
            api.set(pref, true);
            return;
        }
        document.documentElement.setAttribute(
            'data-theme',
            pref === 'system' ? systemTheme() : pref
        );
        if (pref === 'system') {
            removeKey(KEYS.theme);
        } else {
            writeKey(KEYS.theme, pref);
        }
    }

    function currentMotion() {
        return document.documentElement.getAttribute('data-motion') === 'reduce'
            ? 'reduce'
            : 'full';
    }

    function applyMotion(pref) {
        document.documentElement.setAttribute(
            'data-motion',
            pref === 'reduce' ? 'reduce' : 'full'
        );
        writeKey(KEYS.motion, pref === 'reduce' ? 'reduce' : 'full');
    }

    function currentBasemap() {
        const stored = readKey(KEYS.basemap);
        const resolved = BASEMAP_ALIASES[stored] || stored;
        return BASEMAPS.some((item) => item.id === resolved) ? resolved : DEFAULT_BASEMAP;
    }

    function applyBasemap(id) {
        const next = BASEMAPS.some((item) => item.id === id) ? id : DEFAULT_BASEMAP;
        writeKey(KEYS.basemap, next);
        window.dispatchEvent(
            new CustomEvent('smvdu:basemap-preference', { detail: { id: next } })
        );
    }

    /* ---------- markup ---------- */

    function buildMarkup() {
        const tabs = SECTIONS.map(
            (section) => `
                <button type="button" class="settings-tab" id="settingsTab-${section.id}"
                        role="tab" aria-selected="false" aria-controls="settingsPanel-${section.id}"
                        tabindex="-1" data-tab="${section.id}">
                    <i class="fa-solid ${section.icon}" aria-hidden="true"></i>${section.label}
                </button>`
        ).join('');

        const themeChoices = THEMES.map(
            (theme) => `
                <label class="settings-choice" data-theme-choice="${theme.id}">
                    <input type="radio" name="ga-theme" value="${theme.id}">
                    <i class="fa-solid ${theme.icon}" aria-hidden="true"></i>
                    <span class="settings-choice-label">${theme.label}</span>
                    <span class="settings-choice-meta">${theme.meta}</span>
                </label>`
        ).join('');

        const basemapOptions = BASEMAPS.map(
            (item) => `<option value="${item.id}">${item.label}</option>`
        ).join('');

        return `
        <div class="settings-backdrop" id="settingsBackdrop" hidden>
            <div class="settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settingsTitle">
                <header class="settings-header">
                    <div>
                        <p class="settings-eyebrow">SMVDU Green Atlas</p>
                        <h2 class="settings-title" id="settingsTitle">Settings</h2>
                    </div>
                    <button type="button" class="settings-close" id="settingsCloseBtn"
                            aria-label="Close settings" title="Close (Esc)">
                        <i class="fa-solid fa-xmark" aria-hidden="true"></i>
                    </button>
                </header>

                <div class="settings-body">
                    <div class="settings-nav" role="tablist" aria-orientation="vertical"
                         aria-label="Settings sections">${tabs}</div>

                    <div class="settings-panels">
                        <section class="settings-panel" id="settingsPanel-appearance" role="tabpanel"
                                 aria-labelledby="settingsTab-appearance" data-panel="appearance">
                            <div class="settings-group">
                                <h3 class="settings-group-title">Theme</h3>
                                <div class="settings-choices" role="radiogroup"
                                     aria-label="Colour theme">${themeChoices}</div>
                                <p class="settings-note">Applies instantly across every page and is remembered on this device.</p>
                            </div>
                            <div class="settings-group">
                                <h3 class="settings-group-title">Motion</h3>
                                <div class="settings-row">
                                    <div class="settings-row-text">
                                        <span class="settings-row-label">Reduce motion</span>
                                        <span class="settings-row-meta">Turn off page transitions and animated effects.</span>
                                    </div>
                                    <button type="button" class="settings-btn" id="settingsMotionToggle"
                                            role="switch" aria-checked="false">
                                        <i class="fa-solid fa-xmark" aria-hidden="true"></i><span>Off</span>
                                    </button>
                                </div>
                            </div>
                        </section>

                        <section class="settings-panel" id="settingsPanel-map" role="tabpanel"
                                 aria-labelledby="settingsTab-map" data-panel="map" hidden>
                            <div class="settings-group">
                                <h3 class="settings-group-title">Default basemap</h3>
                                <div class="settings-row">
                                    <div class="settings-row-text">
                                        <span class="settings-row-label">When the map opens</span>
                                        <span class="settings-row-meta">The Maps page also has a quick switcher in its toolbar.</span>
                                    </div>
                                    <select class="settings-select" id="settingsBasemap"
                                            aria-label="Default basemap">${basemapOptions}</select>
                                </div>
                            </div>
                            <div class="settings-group">
                                <h3 class="settings-group-title">Campus boundary</h3>
                                <div class="settings-row">
                                    <div class="settings-row-text">
                                        <span class="settings-row-label">Official SMVDU campus outline</span>
                                        <span class="settings-row-meta">OpenStreetMap campus boundary (way 304758845, ODbL) — the same outline used for area figures and the sampling grid.</span>
                                    </div>
                                </div>
                            </div>
                            <p class="settings-note">All basemaps are free and keyless, always shown with full attribution. The Atlas Grid is drawn locally and needs no network, so it works offline and in the desktop app. Street, Topographic, Terrain and Satellite tiles come from Esri's keyless public tile service — if a server refuses the request, the map switches to the Atlas Grid automatically.</p>
                        </section>

                        <section class="settings-panel" id="settingsPanel-data" role="tabpanel"
                                 aria-labelledby="settingsTab-data" data-panel="data" hidden>
                            <div class="settings-group">
                                <h3 class="settings-group-title">Catalogue dataset</h3>
                                <div class="settings-row">
                                    <div class="settings-row-text">
                                        <span class="settings-row-label">Stored on this device</span>
                                        <span class="settings-row-meta" id="settingsDatasetMeta">Reading the local database…</span>
                                    </div>
                                    <span class="settings-pill" id="settingsConnBadge">Online</span>
                                </div>
                                <div class="settings-row">
                                    <div class="settings-row-text">
                                        <span class="settings-row-label">GitHub repository</span>
                                        <span class="settings-row-meta" id="settingsRemoteMeta">elukit/GreenAtlas — not checked yet.</span>
                                    </div>
                                </div>
                                <div class="settings-sync-actions">
                                    <button type="button" class="settings-btn" id="settingsCheckBtn">
                                        <i class="fa-solid fa-cloud-arrow-down" aria-hidden="true"></i><span>Check for updates</span>
                                    </button>
                                    <button type="button" class="settings-btn settings-btn--primary" id="settingsSyncBtn">
                                        <i class="fa-solid fa-rotate" aria-hidden="true"></i><span>Sync now</span>
                                    </button>
                                </div>
                                <div class="settings-sync-progress" id="settingsSyncProgress" hidden>
                                    <span class="settings-sync-progress-fill"></span>
                                </div>
                                <p class="settings-sync-result" id="settingsSyncResult" role="status" aria-live="polite"></p>
                                <p class="settings-note">Sync pulls the latest dataset from the GitHub repository, adds or updates specimens, and removes catalogue records the repository no longer ships. Observations logged on this device are never deleted. When offline, the atlas keeps working on the dataset already stored here.</p>
                            </div>
                            <div class="settings-group">
                                <h3 class="settings-group-title">Offline map pack</h3>
                                <div class="settings-row">
                                    <div class="settings-row-text">
                                        <span class="settings-row-label">Cached map tiles</span>
                                        <span class="settings-row-meta" id="settingsMapPackMeta">Reading the offline map pack…</span>
                                    </div>
                                </div>
                                <p class="settings-note">Every basemap you view is stored for offline use, and the sync above refreshes a slice of it once a week. While you are offline the map shows a small “Offline map · Last synced” note.</p>
                            </div>
                            <div class="settings-group">
                                <h3 class="settings-group-title">Saved on this device</h3>
                                <div class="settings-row">
                                    <div class="settings-row-text">
                                        <span class="settings-row-label">Saved map view</span>
                                        <span class="settings-row-meta">Last basemap, zoom, centre and active layer on the Maps page.</span>
                                    </div>
                                    <button type="button" class="settings-btn" id="settingsClearMapBtn">
                                        <i class="fa-solid fa-trash-can" aria-hidden="true"></i>Clear
                                    </button>
                                </div>
                                <div class="settings-row">
                                    <div class="settings-row-text">
                                        <span class="settings-row-label">All preferences</span>
                                        <span class="settings-row-meta">Theme, motion and default basemap return to their defaults.</span>
                                    </div>
                                    <button type="button" class="settings-btn settings-btn--danger" id="settingsResetBtn">
                                        <i class="fa-solid fa-rotate-left" aria-hidden="true"></i><span>Reset</span>
                                    </button>
                                </div>
                            </div>
                            <p class="settings-note">Specimen records and logged observations stay in this browser's local database and are never uploaded. Use the Database page to export them as CSV or JSON.</p>
                        </section>

                        <section class="settings-panel" id="settingsPanel-about" role="tabpanel"
                                 aria-labelledby="settingsTab-about" data-panel="about" hidden>
                            <dl class="settings-about-list">
                                <dt>Version</dt>
                                <dd>${VERSION} · web and desktop</dd>
                                <dt>Institution</dt>
                                <dd>Shri Mata Vaishno Devi University, Katra — Jammu &amp; Kashmir</dd>
                                <dt>Purpose</dt>
                                <dd>Campus flora, fauna and ecology documentation for teaching, research and landscape stewardship.</dd>
                                <dt>Map data</dt>
                                <dd>© OpenStreetMap contributors (ODbL) · Esri World Imagery</dd>
                                <dt>License</dt>
                                <dd>GNU General Public License v3 — free and open source</dd>
                            </dl>
                            <div class="settings-sync-actions" id="settingsAppUpdateRow" hidden>
                                <button type="button" class="settings-btn" id="settingsAppUpdateBtn">
                                    <i class="fa-solid fa-cloud-arrow-down" aria-hidden="true"></i><span>Check for app updates</span>
                                </button>
                            </div>
                            <p class="settings-note"><a href="download.html">Download the desktop app</a> for offline field use on Windows and Linux.</p>
                        </section>
                    </div>
                </div>

                <footer class="settings-footer">
                    <span class="settings-footer-text">SMVDU Green Atlas · v${VERSION}</span>
                    <span class="settings-status" id="settingsStatus" role="status" aria-live="polite"></span>
                </footer>
            </div>
        </div>`;
    }

    /* ---------- state sync ---------- */

    function announce(message) {
        if (!dialog) return;
        const status = dialog.querySelector('#settingsStatus');
        if (!status) return;
        status.textContent = message;
        if (statusTimer) clearTimeout(statusTimer);
        statusTimer = setTimeout(() => {
            status.textContent = '';
        }, 2400);
    }

    function syncThemeChoices() {
        const pref = currentThemePreference();
        dialog.querySelectorAll('[data-theme-choice]').forEach((label) => {
            const input = label.querySelector('input');
            const active = label.dataset.themeChoice === pref;
            label.classList.toggle('is-active', active);
            if (input) input.checked = active;
        });
    }

    function syncMotionToggle() {
        const button = dialog.querySelector('#settingsMotionToggle');
        if (!button) return;
        const reduce = currentMotion() === 'reduce';
        button.setAttribute('aria-checked', reduce ? 'true' : 'false');
        const icon = button.querySelector('i');
        if (icon) icon.className = reduce ? 'fa-solid fa-check' : 'fa-solid fa-xmark';
        const text = button.querySelector('span');
        if (text) text.textContent = reduce ? 'On' : 'Off';
    }

    function syncBasemapSelect() {
        const select = dialog.querySelector('#settingsBasemap');
        if (select) select.value = currentBasemap();
    }

    /* ---------- data / sync section ---------- */

    function syncApi() {
        return window.GreenAtlas && window.GreenAtlas.sync ? window.GreenAtlas.sync : null;
    }

    function formatTimestamp(iso) {
        if (!iso) return '';
        const date = new Date(iso);
        if (Number.isNaN(date.getTime())) return '';
        return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    }

    function setDataResult(message, isError, offlineNote) {
        dataStatusMessage = message || '';
        dataStatusIsError = Boolean(isError);
        dataStatusOffline = Boolean(offlineNote);
        const element = dialog && dialog.querySelector('#settingsSyncResult');
        if (!element) return;
        element.textContent = dataStatusMessage;
        element.classList.toggle('is-error', dataStatusIsError);
        element.classList.toggle('is-ok', Boolean(dataStatusMessage) && !dataStatusIsError);
    }

    function describeCheckResult(result) {
        if (!result || !result.ok) return (result && result.error) || 'Check failed.';
        const where = result.source === 'github' ? 'GitHub' : 'the bundled copy';
        if (result.stale) {
            return `The dataset stored here (v${result.localVersion}) is newer than ${where} (v${result.remoteVersion}). Nothing will be replaced.`;
        }
        if (result.updateAvailable) {
            return `Update available — v${result.remoteVersion} on ${where} (currently v${result.localVersion}). Press “Sync now” to download it.`;
        }
        if (result.needsApply) {
            return `The bundled catalogue already matches v${result.remoteVersion}. Press “Sync now” to store the verified copy from ${where}.`;
        }
        return `Up to date — dataset v${result.localVersion} matches ${where}.`;
    }

    function describeSyncResult(result) {
        if (!result) return '';
        if (!result.ok) return result.error || 'Sync failed.';
        if (result.stale) {
            return `The dataset stored here is newer than the repository copy (v${result.version}). Nothing was changed.`;
        }
        if (!result.applied) {
            return `Already up to date — dataset v${result.version}, nothing to download.`;
        }
        const parts = [];
        if (result.added) parts.push(`${result.added} added`);
        if (result.updated) parts.push(`${result.updated} updated`);
        if (result.removed) parts.push(`${result.removed} removed`);
        if (result.unchanged) parts.push(`${result.unchanged} unchanged`);
        return `Synced dataset v${result.version}${parts.length ? ` — ${parts.join(', ')}` : ''}.`;
    }

    function renderMapPackMeta() {
        if (!dialog) return;
        const element = dialog.querySelector('#settingsMapPackMeta');
        if (!element) return;
        const pack = window.GreenAtlas && window.GreenAtlas.mapPack;
        if (!pack || typeof pack.getState !== 'function') {
            element.textContent = 'Offline map caching is unavailable in this browser.';
            return;
        }
        const describe = (tiles) => {
            const state = pack.getState();
            const synced = state.lastSyncedAt ? `last synced ${formatTimestamp(state.lastSyncedAt)}` : 'not synced yet';
            return `${tiles} tile${tiles === 1 ? '' : 's'} cached · ${synced} · refreshes weekly`;
        };
        element.textContent = describe(pack.getState().tiles || 0);
        if (typeof pack.countTiles === 'function') {
            pack.countTiles().then((count) => {
                element.textContent = describe(count);
            }).catch(() => {});
        }
    }

    function renderDataPanel(state) {
        if (!dialog) return;
        renderMapPackMeta();
        const api = syncApi();
        const snapshot = state || (api && typeof api.getState === 'function' ? api.getState() : null);

        const datasetMeta = dialog.querySelector('#settingsDatasetMeta');
        const remoteMeta = dialog.querySelector('#settingsRemoteMeta');
        const badge = dialog.querySelector('#settingsConnBadge');
        const checkBtn = dialog.querySelector('#settingsCheckBtn');
        const syncBtn = dialog.querySelector('#settingsSyncBtn');
        const progress = dialog.querySelector('#settingsSyncProgress');

        if (!snapshot) {
            if (datasetMeta) datasetMeta.textContent = 'Sync is unavailable on this page.';
            if (checkBtn) checkBtn.disabled = true;
            if (syncBtn) syncBtn.disabled = true;
            return;
        }

        const local = snapshot.local || {};
        const online = snapshot.online !== false;

        if (datasetMeta) {
            const sourceLabel = local.source === 'github' ? 'downloaded from GitHub' : 'bundled with the app';
            const syncedLabel = local.syncedAt ? `last synced ${formatTimestamp(local.syncedAt)}` : 'not synced yet';
            datasetMeta.textContent = `Version ${local.version || '—'} · ${local.count || 0} specimens · ${sourceLabel} · ${syncedLabel}`;
        }

        if (badge) {
            badge.textContent = online ? 'Online' : 'Offline';
            badge.classList.toggle('is-online', online);
            badge.classList.toggle('is-offline', !online);
        }

        if (remoteMeta) {
            const remote = snapshot.remote;
            if (remote && remote.version) {
                const checked = snapshot.lastCheckedAt ? ` · checked ${formatTimestamp(snapshot.lastCheckedAt)}` : '';
                const sourceLabel = snapshot.source === 'github' ? 'GitHub' : 'bundled manifest';
                remoteMeta.textContent = `Latest on ${sourceLabel}: v${remote.version}${remote.releasedAt ? ` (${remote.releasedAt})` : ''}${checked}`;
            } else {
                remoteMeta.textContent = online
                    ? 'elukit/GreenAtlas — not checked yet.'
                    : 'Offline — the dataset stored on this device is in use.';
            }
        }

        const busy = Boolean(snapshot.busy);
        if (checkBtn) checkBtn.disabled = busy || !online;
        if (syncBtn) {
            syncBtn.disabled = busy || !online;
            const label = syncBtn.querySelector('span');
            if (label) {
                const phaseLabels = {
                    checking: 'Checking…',
                    downloading: 'Downloading…',
                    applying: 'Applying…'
                };
                label.textContent = busy ? (phaseLabels[snapshot.phase] || 'Syncing…') : 'Sync now';
            }
        }
        if (progress) progress.hidden = !busy;

        if (!online && !busy) {
            if (!dataStatusMessage) {
                setDataResult(
                    'Offline — the atlas keeps working on the dataset stored on this device. Reconnect to check GitHub for updates.',
                    false,
                    true
                );
            } else {
                dataStatusOffline = true;
            }
        } else if (online && dataStatusOffline) {
            setDataResult('', false, false);
        }

        if (dataStatusMessage) setDataResult(dataStatusMessage, dataStatusIsError, dataStatusOffline);
    }

    function syncAll() {
        syncThemeChoices();
        syncMotionToggle();
        syncBasemapSelect();
        renderDataPanel();
    }

    function selectTab(id) {
        const exists = SECTIONS.some((section) => section.id === id);
        activeTab = exists ? id : SECTIONS[0].id;

        dialog.querySelectorAll('[data-tab]').forEach((tab) => {
            const selected = tab.dataset.tab === activeTab;
            tab.setAttribute('aria-selected', selected ? 'true' : 'false');
            tab.setAttribute('tabindex', selected ? '0' : '-1');
        });

        dialog.querySelectorAll('[data-panel]').forEach((panel) => {
            panel.hidden = panel.dataset.panel !== activeTab;
        });
    }

    /* ---------- reset helpers ---------- */

    function disarmReset() {
        resetArmed = false;
        if (resetTimer) clearTimeout(resetTimer);
        resetTimer = null;
        const button = dialog && dialog.querySelector('#settingsResetBtn');
        if (button) {
            button.querySelector('span').textContent = 'Reset';
        }
    }

    function resetPreferences() {
        removeKey(KEYS.theme);
        removeKey(KEYS.motion);
        removeKey(KEYS.basemap);

        document.documentElement.setAttribute('data-theme', systemTheme());
        document.documentElement.setAttribute('data-motion', systemMotion());
        window.dispatchEvent(
            new CustomEvent('smvdu:basemap-preference', { detail: { id: DEFAULT_BASEMAP } })
        );

        const api = themeApi();
        if (api && typeof api.sync === 'function') {
            api.sync();
        }

        syncAll();
        announce('Preferences reset to defaults.');
    }

    /* ---------- focus management ---------- */

    function focusableElements() {
        if (!dialog) return [];
        return Array.from(
            dialog.querySelectorAll(
                'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
            )
        ).filter((element) => element.offsetParent !== null);
    }

    /* ---------- open / close ---------- */

    function ensureDialog() {
        if (dialog) return;
        const wrapper = document.createElement('div');
        wrapper.innerHTML = buildMarkup().trim();
        backdrop = wrapper.firstElementChild;
        dialog = backdrop.querySelector('.settings-dialog');
        document.body.appendChild(backdrop);

        backdrop.addEventListener('mousedown', (event) => {
            if (event.target === backdrop) closeSettings();
        });

        backdrop.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                closeSettings();
                return;
            }

            if (event.key === 'Tab') {
                const items = focusableElements();
                if (!items.length) return;
                const first = items[0];
                const last = items[items.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
            }
        });

        dialog.querySelector('#settingsCloseBtn').addEventListener('click', closeSettings);

        // Tabs
        const nav = dialog.querySelector('.settings-nav');
        nav.addEventListener('click', (event) => {
            const tab = event.target.closest('[data-tab]');
            if (tab) selectTab(tab.dataset.tab);
        });
        nav.addEventListener('keydown', (event) => {
            const keys = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'];
            if (!keys.includes(event.key)) return;
            event.preventDefault();
            const tabs = Array.from(nav.querySelectorAll('[data-tab]'));
            const index = tabs.findIndex((tab) => tab.dataset.tab === activeTab);
            let next = index;
            if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
                next = (index + 1) % tabs.length;
            } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
                next = (index - 1 + tabs.length) % tabs.length;
            } else if (event.key === 'Home') {
                next = 0;
            } else if (event.key === 'End') {
                next = tabs.length - 1;
            }
            selectTab(tabs[next].dataset.tab);
            tabs[next].focus();
        });

        // Theme
        dialog.querySelector('.settings-choices').addEventListener('change', (event) => {
            const input = event.target.closest('input[name="ga-theme"]');
            if (!input) return;
            applyThemePreference(input.value);
            syncThemeChoices();
            const chosen = THEMES.find((theme) => theme.id === input.value);
            announce(`Theme set to ${chosen ? chosen.label : input.value}.`);
        });

        // Motion
        dialog.querySelector('#settingsMotionToggle').addEventListener('click', () => {
            const next = currentMotion() === 'reduce' ? 'full' : 'reduce';
            applyMotion(next);
            syncMotionToggle();
            announce(next === 'reduce' ? 'Reduced motion on.' : 'Reduced motion off.');
        });

        // Basemap
        dialog.querySelector('#settingsBasemap').addEventListener('change', (event) => {
            applyBasemap(event.target.value);
            const chosen = BASEMAPS.find((item) => item.id === event.target.value);
            announce(`Default basemap: ${chosen ? chosen.label : event.target.value}.`);
        });

        // Dataset sync (GitHub)
        dialog.querySelector('#settingsCheckBtn').addEventListener('click', async () => {
            const api = syncApi();
            if (!api) {
                setDataResult('The sync engine is not available on this page.', true);
                return;
            }
            setDataResult('Contacting the GitHub repository for the latest dataset manifest…', false);
            const result = await api.check();
            setDataResult(describeCheckResult(result), !result.ok);
            renderDataPanel();
            announce(result.ok ? 'Update check finished.' : 'Update check failed.');
        });

        dialog.querySelector('#settingsSyncBtn').addEventListener('click', async () => {
            const api = syncApi();
            if (!api) {
                setDataResult('The sync engine is not available on this page.', true);
                return;
            }
            setDataResult('Syncing with the GitHub repository…', false);
            const result = await api.sync();
            setDataResult(describeSyncResult(result), !result.ok);
            renderDataPanel();
            announce(result.ok ? 'Dataset sync finished.' : 'Dataset sync failed.');
        });

        // Desktop app self-update (Tauri runtime only)
        const appUpdateRow = dialog.querySelector('#settingsAppUpdateRow');
        const appUpdateBtn = dialog.querySelector('#settingsAppUpdateBtn');
        const appUpdateApi = window.GreenAtlasUpdate;
        if (appUpdateRow && appUpdateBtn && appUpdateApi) {
            appUpdateRow.hidden = false;
            appUpdateBtn.addEventListener('click', async () => {
                announce('Checking for app updates…');
                const result = await appUpdateApi.check();
                if (!result || !result.ok) {
                    announce(`App update check failed: ${(result && result.error) || 'unknown error'}.`);
                    return;
                }
                if (!result.configured) {
                    announce('This build has no update signing key, so in-app updates are disabled.');
                    return;
                }
                if (result.available) {
                    announce(`Update v${result.version} found — downloading in the update bar.`);
                    return;
                }
                announce(`SMVDU Green Atlas is up to date (v${result.currentVersion || VERSION}).`);
            });
        }

        // Clear saved map view
        dialog.querySelector('#settingsClearMapBtn').addEventListener('click', () => {
            removeKey(KEYS.mapSession);
            announce('Saved map view cleared.');
        });

        // Reset (two-step confirmation; no native dialogs, which Tauri blocks)
        dialog.querySelector('#settingsResetBtn').addEventListener('click', (event) => {
            const button = event.currentTarget;
            if (!resetArmed) {
                resetArmed = true;
                button.querySelector('span').textContent = 'Confirm reset';
                announce('Press again to reset all preferences.');
                resetTimer = setTimeout(disarmReset, 4000);
                return;
            }
            disarmReset();
            resetPreferences();
        });
    }

    function openSettings(trigger) {
        ensureDialog();
        lastFocused = trigger || document.activeElement;
        disarmReset();
        syncAll();
        selectTab(activeTab);
        backdrop.hidden = false;
        document.body.style.overflow = 'hidden';

        const api = syncApi();
        if (api && typeof api.refresh === 'function') {
            Promise.resolve(api.refresh()).then(() => renderDataPanel()).catch(() => {});
        }

        const selectedTab = dialog.querySelector(`[data-tab="${activeTab}"]`);
        if (selectedTab) selectedTab.focus();
    }

    function closeSettings() {
        if (!backdrop || backdrop.hidden) return;
        disarmReset();
        backdrop.hidden = true;
        document.body.style.overflow = '';
        if (lastFocused && typeof lastFocused.focus === 'function' && lastFocused.isConnected) {
            lastFocused.focus();
        } else {
            const button = document.getElementById('settingsBtn');
            if (button) button.focus();
        }
    }

    /* ---------- bootstrap ---------- */

    window.GreenAtlas = Object.assign(window.GreenAtlas || {}, {
        settings: {
            open: () => openSettings(document.getElementById('settingsBtn')),
            close: closeSettings,
            version: VERSION
        }
    });

    window.addEventListener('smvdu:syncstatus', (event) => {
        renderDataPanel(event.detail);
    });

    window.addEventListener('smvdu:mappack', () => {
        renderMapPackMeta();
    });

    document.addEventListener('DOMContentLoaded', () => {
        const button = document.getElementById('settingsBtn');
        if (!button) return;
        button.addEventListener('click', () => openSettings(button));
    });
})();
