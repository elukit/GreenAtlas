/**
 * SMVDU Green Atlas — Desktop self-update bar
 * Version: 3.4.2
 *
 * Runs only inside the packaged Tauri desktop app. On launch it asks the
 * signed update feed whether a newer release exists; if one does, a slim bar
 * slides in at the bottom of the window, downloads the update with a live
 * progress animation, announces that the app will relaunch, and the updater
 * restarts the process with the new version.
 *
 * Security: nothing is downloaded unless the build ships a minisign public
 * key, and the Tauri updater verifies the signature of the downloaded
 * artifact before installing it. The website build never runs this script.
 */
(function () {
    'use strict';

    const tauri = window.__TAURI__;
    const invoke = tauri && tauri.core && typeof tauri.core.invoke === 'function'
        ? tauri.core.invoke.bind(tauri.core)
        : (window.__TAURI_INTERNALS__ && typeof window.__TAURI_INTERNALS__.invoke === 'function'
            ? window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__)
            : null);

    /* The website build has no Tauri runtime: do nothing at all. */
    if (!invoke) return;
    if (window.__greenAtlasUpdateBar) return;
    window.__greenAtlasUpdateBar = true;

    const CHECK_DELAY_MS = 2200;
    const PHASE = {
        idle: 'idle',
        available: 'available',
        downloading: 'downloading',
        installing: 'installing',
        relaunching: 'relaunching',
        error: 'error'
    };

    const state = {
        phase: PHASE.idle,
        version: null,
        downloaded: 0,
        total: null,
        percent: null,
        error: null
    };

    let elements = null;

    function formatBytes(bytes) {
        if (!Number.isFinite(bytes) || bytes <= 0) return '';
        if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
        if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
        return `${bytes} B`;
    }

    function ensureBar() {
        if (elements) return elements;
        if (!document.body) return null;

        const bar = document.createElement('div');
        bar.className = 'app-update-bar';
        bar.id = 'appUpdateBar';
        bar.setAttribute('role', 'status');
        bar.setAttribute('aria-live', 'polite');
        bar.hidden = true;

        const inner = document.createElement('div');
        inner.className = 'app-update-inner';

        const icon = document.createElement('span');
        icon.className = 'app-update-icon';
        icon.setAttribute('aria-hidden', 'true');

        const body = document.createElement('div');
        body.className = 'app-update-body';

        const title = document.createElement('p');
        title.className = 'app-update-title';

        const detail = document.createElement('p');
        detail.className = 'app-update-detail';

        const track = document.createElement('div');
        track.className = 'app-update-track';

        const fill = document.createElement('div');
        fill.className = 'app-update-fill';
        track.appendChild(fill);

        body.appendChild(title);
        body.appendChild(detail);
        body.appendChild(track);

        const actions = document.createElement('div');
        actions.className = 'app-update-actions';

        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'app-update-btn';
        retry.textContent = 'Retry';
        retry.hidden = true;
        retry.addEventListener('click', () => startInstall());

        const dismiss = document.createElement('button');
        dismiss.type = 'button';
        dismiss.className = 'app-update-btn app-update-btn-ghost';
        dismiss.textContent = 'Dismiss';
        dismiss.hidden = true;
        dismiss.addEventListener('click', () => {
            state.phase = PHASE.idle;
            if (bar) bar.hidden = true;
        });

        actions.appendChild(retry);
        actions.appendChild(dismiss);

        inner.appendChild(icon);
        inner.appendChild(body);
        inner.appendChild(actions);
        bar.appendChild(inner);
        document.body.appendChild(bar);

        elements = { bar, icon, title, detail, track, fill, retry, dismiss };
        return elements;
    }

    function render() {
        const ui = ensureBar();
        if (!ui) return;

        const version = state.version ? ` v${state.version}` : '';
        ui.bar.dataset.phase = state.phase;
        ui.retry.hidden = state.phase !== PHASE.error;
        ui.dismiss.hidden = state.phase !== PHASE.error;

        if (state.phase === PHASE.idle) {
            ui.bar.hidden = true;
            return;
        }

        ui.bar.hidden = false;

        if (state.phase === PHASE.available) {
            ui.title.textContent = `Update${version} available`;
            ui.detail.textContent = 'Preparing the download…';
            ui.track.classList.add('is-indeterminate');
            ui.fill.style.width = '0%';
            return;
        }

        if (state.phase === PHASE.downloading) {
            ui.title.textContent = `Downloading update${version}`;
            if (typeof state.percent === 'number') {
                const percent = Math.max(0, Math.min(100, state.percent));
                ui.track.classList.remove('is-indeterminate');
                ui.fill.style.width = `${percent}%`;
                const size = state.total ? ` of ${formatBytes(state.total)}` : '';
                ui.detail.textContent = `${percent.toFixed(percent < 10 ? 1 : 0)}%${size ? ` — ${formatBytes(state.downloaded)}${size}` : ''}`;
            } else {
                ui.track.classList.add('is-indeterminate');
                ui.fill.style.width = '40%';
                ui.detail.textContent = state.downloaded
                    ? `${formatBytes(state.downloaded)} downloaded — keep the app open.`
                    : 'Starting the download — keep the app open.';
            }
            return;
        }

        if (state.phase === PHASE.installing) {
            ui.title.textContent = `Installing update${version}`;
            ui.detail.textContent = 'Verifying the signed package and preparing the new version…';
            ui.track.classList.add('is-indeterminate');
            ui.fill.style.width = '100%';
            return;
        }

        if (state.phase === PHASE.relaunching) {
            ui.title.textContent = `Update${version} installed`;
            ui.detail.textContent = 'SMVDU Green Atlas will relaunch now to finish updating.';
            ui.track.classList.remove('is-indeterminate');
            ui.fill.style.width = '100%';
            return;
        }

        if (state.phase === PHASE.error) {
            ui.title.textContent = 'Update could not be installed';
            ui.detail.textContent = state.error || 'Something went wrong while downloading the update.';
            ui.track.classList.remove('is-indeterminate');
            ui.fill.style.width = '0%';
        }
    }

    function applyProgress(payload) {
        if (!payload || typeof payload !== 'object') return;
        const phase = payload.phase;
        if (phase === 'downloading') {
            state.phase = PHASE.downloading;
            state.downloaded = Number(payload.downloaded) || 0;
            state.total = Number.isFinite(payload.total) ? payload.total : null;
            state.percent = Number.isFinite(payload.percent)
                ? payload.percent
                : (state.total ? (state.downloaded / state.total) * 100 : null);
        } else if (phase === 'installing') {
            state.phase = PHASE.installing;
        } else if (phase === 'relaunching') {
            state.phase = PHASE.relaunching;
            state.percent = 100;
        }
        render();
    }

    function listenForProgress() {
        const eventApi = tauri && tauri.event;
        if (!eventApi || typeof eventApi.listen !== 'function') return;
        try {
            eventApi.listen('smvdu:update-progress', (event) => applyProgress(event && event.payload));
        } catch (error) {
            console.warn('[Green Atlas] update progress listener unavailable:', error);
        }
    }

    async function startInstall() {
        if (state.phase === PHASE.downloading || state.phase === PHASE.installing || state.phase === PHASE.relaunching) {
            return;
        }
        state.phase = PHASE.downloading;
        state.error = null;
        state.downloaded = 0;
        state.total = null;
        state.percent = null;
        render();

        try {
            await invoke('app_update_install');
            /* The backend emits `relaunching` and restarts the process; show
               the notice here too in case the event arrives late. */
            if (state.phase !== PHASE.relaunching) {
                state.phase = PHASE.relaunching;
                state.percent = 100;
                render();
            }
        } catch (error) {
            state.phase = PHASE.error;
            state.error = (error && (error.message || String(error))) || 'The update could not be downloaded.';
            render();
        }
    }

    async function checkForUpdate() {
        let status = null;
        try {
            status = await invoke('app_update_status');
        } catch (error) {
            console.warn('[Green Atlas] update check failed:', error);
            return { ok: false, error: (error && (error.message || String(error))) || 'Update check failed.' };
        }

        if (!status) return { ok: false, error: 'The updater did not return a status.' };
        const currentVersion = typeof status.currentVersion === 'string' ? status.currentVersion : null;
        if (!status.configured) {
            return { ok: true, configured: false, available: false, currentVersion };
        }
        if (!status.available) {
            return { ok: true, configured: true, available: false, currentVersion };
        }

        state.version = typeof status.version === 'string' ? status.version : null;
        state.phase = PHASE.available;
        render();
        startInstall();
        return { ok: true, configured: true, available: true, version: state.version, currentVersion };
    }

    /* Settings -> About uses this for a manual check. */
    window.GreenAtlasUpdate = {
        check: checkForUpdate,
        install: startInstall,
        getState: () => ({ ...state })
    };

    function boot() {
        listenForProgress();
        window.setTimeout(() => { checkForUpdate(); }, CHECK_DELAY_MS);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot, { once: true });
    } else {
        boot();
    }
})();
