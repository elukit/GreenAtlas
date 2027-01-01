/**
 * SMVDU Green Atlas: Dataset sync engine (js/data-sync.js)
 *
 * Keeps the catalogue on this device in step with the public GitHub repository
 * (elukit/GreenAtlas), so the atlas works both online and offline:
 *
 *   online  → reads data/manifest.json from the repository, downloads any file
 *             whose version/checksum changed, applies it to the local database
 *             and deletes records the repository no longer ships (redundant on
 *             this device).
 *   offline → nothing is fetched or deleted; the app keeps running on the last
 *             synced dataset stored in IndexedDB (or the bundled seed).
 *
 * Locally logged field observations are never touched by a sync.
 *
 * Public API (window.GreenAtlas.sync):
 *   getState()  – synchronous snapshot for the Settings > Data panel
 *   refresh()   – re-reads persisted sync metadata
 *   check()     – fetches the manifest and reports whether an update exists
 *   sync()      – downloads, verifies, applies and prunes
 *   subscribe() – listener for state changes (also smvdu:syncstatus events)
 */
(() => {
    'use strict';

    const REPO_OWNER = 'elukit';
    const REPO_NAME = 'GreenAtlas';
    const BRANCHES = ['main', 'master'];
    const MANIFEST_PATH = 'data/manifest.json';
    /* data/manifest.json is committed to the repository and served from
       raw.githubusercontent.com, so online sync reads it first and falls back
       to the bundled copy when GitHub is unreachable. */
    const REMOTE_MANIFEST_PUBLISHED = true;
    const FETCH_TIMEOUT_MS = 15000;
    const AUTO_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

    /* Security ceilings for anything the sync engine is allowed to download.
       A manifest (or the file it points at) that breaks any of these rules is
       refused before a single byte reaches the local database. */
    const MAX_MANIFEST_BYTES = 64 * 1024;          // manifest: 64 KB
    const MAX_DATASET_BYTES = 4 * 1024 * 1024;     // dataset: 4 MB
    const MAX_DATASET_RECORDS = 5000;
    const MAX_MANIFEST_FILES = 8;
    const SAFE_PATH = /^data\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/;
    const SHA256_PATTERN = /^[0-9a-f]{64}$/;
    const VERSION_PATTERN = /^\d+(?:\.\d+){0,3}$/;
    const TRUSTED_REMOTE_HOST = 'raw.githubusercontent.com';

    const state = {
        online: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
        busy: false,
        phase: 'idle',
        manifest: null,
        source: null,
        lastCheckedAt: null,
        lastResult: null,
        error: null
    };

    const listeners = new Set();
    let autoCheckStarted = false;

    /* ---------- helpers ---------- */

    function dataApi() {
        return window.GreenAtlasData || null;
    }

    function engineCanApply(api) {
        return Boolean(api && typeof api.applyDataset === 'function');
    }

    /* A freshly deployed data-sync.js can be paired with an older cached
       js/data.js (a page served from a stale service-worker cache), and that
       engine has no applyDataset(). Reloading picks up the current engine, so
       say so instead of dead-ending the user. */
    function engineUnavailableError() {
        const error = new Error(
            'This page is still running an older cached copy of the data engine. '
            + 'Reload the page (Ctrl/Cmd+Shift+R) to finish updating, then sync again'
        );
        error.code = 'engine';
        return error;
    }

    function localInfo() {
        const api = dataApi();
        if (api && typeof api.getDatasetInfo === 'function') {
            return api.getDatasetInfo();
        }
        return { version: null, source: 'bundled', sha256: null, syncedAt: null, count: 0 };
    }

    function getState() {
        const local = localInfo();
        return {
            online: state.online,
            busy: state.busy,
            phase: state.phase,
            source: state.source,
            lastCheckedAt: state.lastCheckedAt,
            lastResult: state.lastResult,
            error: state.error,
            local: {
                version: local.version,
                source: local.source,
                sha256: local.sha256,
                syncedAt: local.syncedAt,
                count: local.count,
                bundledVersion: local.bundledVersion || null
            },
            remote: state.manifest
                ? {
                    version: state.manifest.datasetVersion,
                    releasedAt: state.manifest.releasedAt || null,
                    notes: state.manifest.notes || '',
                    files: (state.manifest.files || []).map((file) => ({
                        id: file.id,
                        path: file.path,
                        bytes: file.bytes || null,
                        records: file.records || null
                    }))
                }
                : null
        };
    }

    function emit() {
        const snapshot = getState();
        listeners.forEach((listener) => {
            try {
                listener(snapshot);
            } catch (error) {
                console.error('[Sync] Listener failed:', error);
            }
        });
        window.dispatchEvent(new CustomEvent('smvdu:syncstatus', { detail: snapshot }));
    }

    function subscribe(listener) {
        if (typeof listener !== 'function') return () => {};
        listeners.add(listener);
        return () => listeners.delete(listener);
    }

    function offlineError() {
        const error = new Error('This device is offline.');
        error.code = 'offline';
        return error;
    }

    async function fetchText(url, maxBytes = MAX_MANIFEST_BYTES) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
        try {
            const response = await fetch(url, {
                cache: 'no-store',
                signal: controller.signal,
                headers: { Accept: 'application/json, text/plain, */*' }
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const declared = parseInt(response.headers.get('content-length') || '', 10);
            if (Number.isFinite(declared) && declared > maxBytes) {
                throw new Error(`Refused a ${declared}-byte response (limit ${maxBytes} bytes).`);
            }
            const text = await response.text();
            if (new TextEncoder().encode(text).length > maxBytes) {
                throw new Error(`Refused a response larger than ${maxBytes} bytes.`);
            }
            return text;
        } finally {
            clearTimeout(timer);
        }
    }

    async function sha256Hex(text) {
        if (!window.crypto || !window.crypto.subtle) return null;
        try {
            const bytes = new TextEncoder().encode(text);
            const digest = await window.crypto.subtle.digest('SHA-256', bytes);
            return [...new Uint8Array(digest)]
                .map((byte) => byte.toString(16).padStart(2, '0'))
                .join('');
        } catch (error) {
            return null;
        }
    }

    function compareVersions(a, b) {
        const parse = (value) => String(value || '')
            .split(/[.\-+]/)
            .map((part) => parseInt(part, 10))
            .map((part) => (Number.isFinite(part) ? part : 0));
        const left = parse(a);
        const right = parse(b);
        const length = Math.max(left.length, right.length);
        for (let i = 0; i < length; i += 1) {
            const diff = (left[i] || 0) - (right[i] || 0);
            if (diff !== 0) return diff > 0 ? 1 : -1;
        }
        return 0;
    }

    /**
     * A manifest is only trusted when every file it lists can be verified:
     * - the dataset version is a plain dotted number,
     * - at most MAX_MANIFEST_FILES entries are listed,
     * - every path stays inside the repository's data/ folder,
     * - every entry carries a lowercase hex SHA-256 checksum.
     * A manifest without checksums is rejected outright, so a tampered or
     * malicious file can never be applied automatically.
     */
    function validManifest(value) {
        if (!value || typeof value !== 'object') return false;
        if (typeof value.datasetVersion !== 'string' || !VERSION_PATTERN.test(value.datasetVersion)) return false;
        if (!Array.isArray(value.files) || value.files.length === 0 || value.files.length > MAX_MANIFEST_FILES) return false;
        return value.files.every((file) => (
            Boolean(file) &&
            typeof file === 'object' &&
            typeof file.id === 'string' &&
            typeof file.path === 'string' &&
            SAFE_PATH.test(file.path) &&
            typeof file.sha256 === 'string' &&
            SHA256_PATTERN.test(file.sha256)
        ));
    }

    /**
     * Looks for the manifest on GitHub first (main, then master) and falls back
     * to the copy bundled with the site/app so the desktop build still works
     * when GitHub is unreachable.
     */
    async function loadManifest() {
        if (navigator.onLine === false) throw offlineError();

        const attempts = [];
        if (REMOTE_MANIFEST_PUBLISHED) {
            for (const branch of BRANCHES) {
                const base = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${branch}/`;
                const url = `${base}${MANIFEST_PATH}`;
                try {
                    const manifest = JSON.parse(await fetchText(url));
                    if (!validManifest(manifest)) throw new Error('Malformed manifest');
                    return { manifest, source: 'github', base, url, branch };
                } catch (error) {
                    attempts.push(`${branch}: ${error.message}`);
                }
            }
        }

        try {
            const url = `./${MANIFEST_PATH}`;
            const manifest = JSON.parse(await fetchText(url));
            if (!validManifest(manifest)) throw new Error('Malformed manifest');
            return { manifest, source: 'bundled', base: './', url, branch: null };
        } catch (error) {
            attempts.push(`bundled: ${error.message}`);
        }

        const error = new Error('Could not reach the GitHub repository or the bundled dataset manifest.');
        error.code = 'network';
        error.attempts = attempts;
        throw error;
    }

    function describePlan(manifest, local, remoteSource) {
        const entry = (manifest.files || []).find((file) => file.id === 'flora') || manifest.files[0];
        const remoteVersion = manifest.datasetVersion;
        const comparison = compareVersions(remoteVersion, local.version);
        const stale = comparison < 0;
        const checksumChanged = Boolean(entry && entry.sha256 && local.sha256 && entry.sha256 !== local.sha256);
        const updateAvailable = !stale && (comparison > 0 || checksumChanged);
        /* Even when the versions match, adopting the GitHub copy marks the
           dataset as synced so the device no longer depends on the bundled
           seed. The bundled copy is never re-applied over itself. */
        const canAdopt = remoteSource !== 'bundled';
        const needsApply = !stale && (updateAvailable || (canAdopt && local.source !== 'github'));
        return { entry, remoteVersion, comparison, stale, updateAvailable, needsApply };
    }

    /* ---------- check ---------- */

    async function check(options = {}) {
        if (state.busy) return { ok: false, error: 'A sync is already running.' };
        if (navigator.onLine === false) {
            state.online = false;
            state.error = 'offline';
            emit();
            return {
                ok: false,
                offline: true,
                error: 'This device is offline. Green Atlas keeps running on the data already stored here.'
            };
        }

        state.busy = true;
        state.phase = 'checking';
        state.error = null;
        emit();

        try {
            const remote = await loadManifest();
            const local = localInfo();
            const plan = describePlan(remote.manifest, local, remote.source);
            const checkedAt = new Date().toISOString();

            const api = dataApi();
            if (api && typeof api.writeSyncRecord === 'function') {
                await api.writeSyncRecord({
                    key: 'manifest',
                    manifest: remote.manifest,
                    source: remote.source,
                    url: remote.url,
                    checkedAt,
                    datasetVersion: remote.manifest.datasetVersion
                });
            }

            state.manifest = remote.manifest;
            state.source = remote.source;
            state.lastCheckedAt = checkedAt;
            state.busy = false;
            state.phase = 'idle';
            emit();

            return {
                ok: true,
                silent: Boolean(options.silent),
                source: remote.source,
                checkedAt,
                remoteVersion: plan.remoteVersion,
                remoteReleasedAt: remote.manifest.releasedAt || null,
                localVersion: local.version,
                updateAvailable: plan.updateAvailable,
                needsApply: plan.needsApply,
                stale: plan.stale,
                records: plan.entry && plan.entry.records ? plan.entry.records : null
            };
        } catch (error) {
            const offline = error && error.code === 'offline';
            state.busy = false;
            state.phase = 'idle';
            state.error = offline ? 'offline' : (error.message || 'check-failed');
            emit();
            return {
                ok: false,
                offline,
                error: offline
                    ? 'This device is offline. Green Atlas keeps running on the data already stored here.'
                    : 'Could not reach the GitHub repository. Check your connection and try again.'
            };
        }
    }

    /* ---------- sync ---------- */

    /**
     * Resolve a manifest path against the trusted base. Remote sync may only
     * read over HTTPS from this project's own raw.githubusercontent.com folder;
     * bundled sync may only read from the page's own origin. Anything else is
     * refused before a request is made.
     */
    function resolveDatasetUrl(base, file) {
        const root = new URL(base, window.location.href);
        const url = new URL(file.path, root);
        if (url.origin !== root.origin) {
            throw new Error(`Refused to download ${file.path}: it leaves the trusted origin.`);
        }
        if (root.hostname === TRUSTED_REMOTE_HOST) {
            if (url.protocol !== 'https:' || !url.pathname.startsWith(`/${REPO_OWNER}/${REPO_NAME}/`)) {
                throw new Error(`Refused to download ${file.path}: it is not inside the ${REPO_OWNER}/${REPO_NAME} repository.`);
            }
        } else if (url.origin !== window.location.origin) {
            throw new Error(`Refused to download ${file.path}: it is not served from this site.`);
        }
        return url.href;
    }

    async function downloadDatasetFile(base, file) {
        if (!file || typeof file.path !== 'string' || !SAFE_PATH.test(file.path)) {
            throw new Error('The manifest lists a file outside the data/ folder — refusing to download it.');
        }
        if (typeof file.sha256 !== 'string' || !SHA256_PATTERN.test(file.sha256)) {
            throw new Error(`The manifest has no SHA-256 checksum for ${file.path} — refusing to download it.`);
        }

        const url = resolveDatasetUrl(base, file);
        const text = await fetchText(url, MAX_DATASET_BYTES);

        const digest = await sha256Hex(text);
        if (!digest) {
            throw new Error('Secure checksum verification is unavailable here — refusing to apply the download.');
        }
        if (digest !== file.sha256) {
            throw new Error(`Checksum mismatch for ${file.path} — the download was incomplete or altered.`);
        }

        let payload;
        try {
            payload = JSON.parse(text);
        } catch (error) {
            throw new Error(`${file.path} is not valid JSON.`);
        }
        const records = payload && Array.isArray(payload.records) ? payload.records : null;
        if (!records || records.length === 0) {
            throw new Error(`${file.path} does not contain any specimen records.`);
        }
        if (records.length > MAX_DATASET_RECORDS) {
            throw new Error(`${file.path} lists ${records.length} records (limit ${MAX_DATASET_RECORDS}) — refusing to apply it.`);
        }
        return payload;
    }

    async function sync() {
        if (state.busy) return { ok: false, error: 'A sync is already running.' };
        if (navigator.onLine === false) {
            state.online = false;
            state.error = 'offline';
            emit();
            return {
                ok: false,
                offline: true,
                error: 'This device is offline. Nothing was changed — the stored dataset is still in use.'
            };
        }

        state.busy = true;
        state.phase = 'checking';
        state.error = null;
        emit();

        try {
            const remote = await loadManifest();
            const local = localInfo();
            const plan = describePlan(remote.manifest, local, remote.source);
            const api = dataApi();
            const checkedAt = new Date().toISOString();

            /* Fail fast: never download a dataset that could not be applied. */
            if (plan.needsApply && !plan.stale && !engineCanApply(api)) {
                throw engineUnavailableError();
            }

            const totals = { added: 0, updated: 0, removed: 0, unchanged: 0, kept: 0 };
            const files = [];

            if (plan.stale) {
                files.push({ id: 'flora', skipped: true, reason: 'local-newer' });
            } else if (!plan.needsApply) {
                files.push({ id: 'flora', skipped: true, reason: 'up-to-date' });
            } else {
                for (const file of remote.manifest.files) {
                    if (file.id !== 'flora') {
                        files.push({ id: file.id || file.path, path: file.path, skipped: true, reason: 'unsupported' });
                        continue;
                    }
                    state.phase = 'downloading';
                    emit();
                    const payload = await downloadDatasetFile(remote.base, file);

                    state.phase = 'applying';
                    emit();
                    if (!engineCanApply(api)) {
                        throw engineUnavailableError();
                    }
                    const applied = await api.applyDataset(payload, {
                        version: remote.manifest.datasetVersion,
                        sha256: file.sha256 || null,
                        source: remote.source
                    });
                    if (!applied || !applied.ok) {
                        throw new Error((applied && applied.error) || 'The dataset could not be applied.');
                    }
                    totals.added += applied.added || 0;
                    totals.updated += applied.updated || 0;
                    totals.removed += applied.removed || 0;
                    totals.unchanged += applied.unchanged || 0;
                    totals.kept += applied.kept || 0;
                    files.push({
                        id: 'flora',
                        path: file.path,
                        records: applied.count,
                        added: applied.added,
                        updated: applied.updated,
                        removed: applied.removed
                    });
                }
            }

            if (api && typeof api.writeSyncRecord === 'function') {
                await api.writeSyncRecord({
                    key: 'manifest',
                    manifest: remote.manifest,
                    source: remote.source,
                    url: remote.url,
                    checkedAt,
                    datasetVersion: remote.manifest.datasetVersion
                });
            }

            const result = {
                ok: true,
                source: remote.source,
                version: remote.manifest.datasetVersion,
                releasedAt: remote.manifest.releasedAt || null,
                syncedAt: checkedAt,
                stale: plan.stale,
                applied: plan.needsApply && !plan.stale,
                count: localInfo().count,
                files,
                ...totals
            };

            state.manifest = remote.manifest;
            state.source = remote.source;
            state.lastCheckedAt = checkedAt;
            state.lastResult = result;
            state.busy = false;
            state.phase = 'idle';
            emit();
            return result;
        } catch (error) {
            const offline = error && error.code === 'offline';
            state.busy = false;
            state.phase = 'idle';
            state.error = offline ? 'offline' : (error.message || 'sync-failed');
            emit();
            return {
                ok: false,
                offline,
                error: offline
                    ? 'This device is offline. Nothing was changed — the stored dataset is still in use.'
                    : `Sync failed: ${String(error.message || 'unknown error').replace(/\.+$/, '')}. The stored dataset was left untouched.`
            };
        }
    }

    /* ---------- boot ---------- */

    async function refresh() {
        const api = dataApi();
        if (!api || typeof api.readSyncRecord !== 'function') return getState();
        const stored = await api.readSyncRecord('manifest');
        if (stored && stored.manifest) {
            state.manifest = stored.manifest;
            state.source = stored.source || null;
            state.lastCheckedAt = stored.checkedAt || null;
        }
        emit();
        return getState();
    }

    /**
     * Silent background check after startup: at most once every six hours and
     * only when the browser reports a connection. It never downloads or deletes
     * anything — the user triggers that from Settings > Data.
     */
    async function autoCheck() {
        if (autoCheckStarted) return;
        autoCheckStarted = true;
        if (navigator.onLine === false) return;
        await refresh();
        const last = state.lastCheckedAt ? Date.parse(state.lastCheckedAt) : 0;
        if (last && Date.now() - last < AUTO_CHECK_INTERVAL_MS) return;
        await check({ silent: true });
    }

    window.addEventListener('online', () => {
        state.online = true;
        state.error = null;
        emit();
    });

    window.addEventListener('offline', () => {
        state.online = false;
        state.error = 'offline';
        emit();
    });

    const ready = dataApi() && dataApi().ready
        ? dataApi().ready
        : Promise.resolve();

    Promise.resolve(ready).then(() => {
        refresh().then(() => {
            /* Give the boot screen a moment to finish before any network work. */
            setTimeout(() => { autoCheck().catch(() => {}); }, 1500);
        }).catch(() => {});
    });

    window.GreenAtlas = Object.assign(window.GreenAtlas || {}, {
        sync: {
            getState,
            refresh,
            check,
            sync,
            subscribe,
            repository: `${REPO_OWNER}/${REPO_NAME}`
        }
    });
})();
