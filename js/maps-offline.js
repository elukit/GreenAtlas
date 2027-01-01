/**
 * SMVDU Green Atlas — Offline map pack
 * ====================================
 * Keeps a high-resolution, offline copy of the campus basemap for every
 * basemap mode (Street, Satellite, Topographic and the locally drawn Atlas
 * Grid) and keeps it current.
 *
 *  - Tiles enter the pack as the map is viewed, in whatever mode and zoom the
 *    user is on. Nothing is prefetched and no area is bulk-downloaded: the
 *    pack only ever holds tiles that were actually rendered, which keeps us
 *    inside the usage policy of the free tile servers.
 *  - The pack lives in the Cache Storage bucket `smvdu-green-atlas-map-pack`
 *    (a stable name, so it survives app version updates) and is capped by the
 *    service worker.
 *  - Once a week the atlas "sync" feature refreshes a small rotating slice of
 *    the pack, so provider imagery updates reach offline users without
 *    re-downloading everything.
 *  - While the user is offline a small, quiet pill appears on the map:
 *    "Offline map · Last synced <date, time>".
 *
 * Public API: window.GreenAtlas.mapPack
 *   getState()      synchronous snapshot for the Settings > Data panel
 *   countTiles()    live tile count in the pack
 *   refresh()       refresh the next slice of the pack now
 *   refreshIfDue()  refresh only when the weekly interval has elapsed
 */

(function () {
    'use strict';

    const PACK_CACHE = 'smvdu-green-atlas-map-pack';
    const META_KEY = 'smvdu_map_pack_v1';
    const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
    const REFRESH_BATCH = 90;          // tiles re-fetched per weekly run
    const REFRESH_CONCURRENCY = 4;
    const TILE_TIMEOUT_MS = 12000;
    const BOOT_DELAY_MS = 4000;
    const OFFLINE_PING_THRESHOLD = 2;      // failed tiles before calling it offline
    const OFFLINE_PING_WINDOW_MS = 30000;

    let meta = readMeta();
    let running = false;
    let networkDown = false;
    let offlinePings = 0;
    let firstOfflinePingAt = 0;
    let syncWasBusy = false;
    let badge = null;

    /* ---------- metadata ---------- */

    function readMeta() {
        try {
            const raw = window.localStorage.getItem(META_KEY);
            const parsed = raw ? JSON.parse(raw) : null;
            if (parsed && typeof parsed === 'object') return parsed;
        } catch (error) {
            /* storage disabled or corrupt — start fresh */
        }
        return {};
    }

    function writeMeta(patch) {
        const next = Object.assign({}, meta, patch);
        meta = next;
        try {
            window.localStorage.setItem(META_KEY, JSON.stringify(next));
        } catch (error) {
            /* storage disabled — the pack still works, it just forgets its stamp */
        }
        return next;
    }

    /* ---------- helpers ---------- */

    function packSupported() {
        return typeof caches !== 'undefined' && typeof caches.open === 'function';
    }

    function isOffline() {
        return navigator.onLine === false || networkDown;
    }

    function formatWhen(iso) {
        if (!iso) return '';
        const date = new Date(iso);
        if (Number.isNaN(date.getTime())) return '';
        return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    }

    function notify() {
        try {
            window.dispatchEvent(new CustomEvent('smvdu:mappack', { detail: getState() }));
        } catch (error) {
            /* CustomEvent unavailable — nothing to announce */
        }
    }

    /* ---------- offline pill ---------- */

    function ensureBadge() {
        if (badge && badge.isConnected) return badge;
        // Anchor to the map viewport (the positioned element that holds the
        // canvas), never the outer wrapper: the wrapper is `position: static`,
        // so the pill would escape and stick to the page viewport instead of
        // the map.
        const host = document.querySelector('.map-viewport-container')
            || document.getElementById('map-fullscreen-wrapper');
        if (!host) return null;

        badge = document.createElement('div');
        badge.id = 'map-offline-pill';
        badge.className = 'map-offline-pill';
        badge.setAttribute('role', 'status');
        badge.setAttribute('aria-live', 'polite');
        badge.hidden = true;

        const icon = document.createElement('i');
        icon.className = 'fa-solid fa-cloud-arrow-down';
        icon.setAttribute('aria-hidden', 'true');
        const text = document.createElement('span');
        text.textContent = 'Offline map';

        badge.append(icon, text);
        host.appendChild(badge);
        return badge;
    }

    function renderBadge() {
        const pill = ensureBadge();
        if (!pill) return;
        const label = pill.querySelector('span');

        if (running) {
            pill.hidden = false;
            pill.classList.remove('is-offline');
            pill.classList.add('is-syncing');
            if (label) label.textContent = 'Updating offline map…';
            return;
        }

        pill.classList.remove('is-syncing');
        if (!isOffline()) {
            pill.hidden = true;
            return;
        }

        pill.hidden = false;
        pill.classList.add('is-offline');
        const when = formatWhen(meta.lastSyncedAt);
        if (label) {
            label.textContent = when
                ? `Offline map · Last synced ${when}`
                : 'Offline map · Not synced yet';
        }
    }

    /* ---------- pack refresh ---------- */

    async function countTiles() {
        if (!packSupported()) return 0;
        try {
            const cache = await caches.open(PACK_CACHE);
            const keys = await cache.keys();
            // Keep the stored count honest: tiles keep arriving after the last
            // refresh, so the Settings panel would otherwise show a stale number.
            if (Number(meta.tiles) !== keys.length) writeMeta({ tiles: keys.length });
            return keys.length;
        } catch (error) {
            return 0;
        }
    }

    async function refreshOne(cache, request) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), TILE_TIMEOUT_MS);
        try {
            // `cache: 'reload'` tells the service worker to bypass its cache-first
            // tile branch and go to the network, then store the fresh copy.
            const fresh = await fetch(new Request(request, {
                cache: 'reload',
                signal: controller.signal
            }));
            if (fresh && (fresh.ok || fresh.type === 'opaque')) {
                await cache.put(request, fresh.clone());
                return 'ok';
            }
            if (fresh && (fresh.status === 404 || fresh.status === 410)) {
                await cache.delete(request);
                return 'dropped';
            }
            return 'failed';
        } catch (error) {
            return 'failed';
        } finally {
            clearTimeout(timer);
        }
    }

    async function refresh() {
        if (running) return { ok: false, error: 'busy' };
        if (!packSupported()) return { ok: false, error: 'unsupported' };
        if (navigator.onLine === false) return { ok: false, offline: true };

        running = true;
        renderBadge();
        notify();

        try {
            const cache = await caches.open(PACK_CACHE);
            const keys = await cache.keys();
            const total = keys.length;

            if (!total) {
                // Nothing viewed yet, or the browser evicted the cache — there
                // is no pack to refresh, so clear any stale count.
                if (Number(meta.tiles)) writeMeta({ tiles: 0, cursor: 0 });
                return { ok: true, tiles: 0, refreshed: 0, empty: true };
            }

            if (!meta.lastSyncedAt) {
                // First run: these tiles were fetched as the map was viewed, so
                // record the pack as fresh instead of re-downloading it at once.
                writeMeta({ lastSyncedAt: new Date().toISOString(), tiles: total, cursor: 0 });
                return { ok: true, tiles: total, refreshed: 0, stamped: true };
            }

            const start = (Number(meta.cursor) || 0) % total;
            const batch = [];
            const size = Math.min(REFRESH_BATCH, total);
            for (let i = 0; i < size; i += 1) {
                batch.push(keys[(start + i) % total]);
            }

            let refreshed = 0;
            let dropped = 0;
            let failed = 0;
            let cursor = 0;

            const workers = Array.from(
                { length: Math.min(REFRESH_CONCURRENCY, batch.length) },
                async () => {
                    while (cursor < batch.length) {
                        const request = batch[cursor];
                        cursor += 1;
                        const outcome = await refreshOne(cache, request);
                        if (outcome === 'ok') refreshed += 1;
                        else if (outcome === 'dropped') dropped += 1;
                        else failed += 1;
                    }
                }
            );
            await Promise.all(workers);

            const remaining = Math.max(0, total - dropped);
            writeMeta({
                lastSyncedAt: new Date().toISOString(),
                tiles: remaining,
                cursor: remaining ? (start + batch.length) % remaining : 0
            });

            return { ok: true, tiles: remaining, refreshed, dropped, failed };
        } catch (error) {
            return { ok: false, error: (error && error.message) || 'refresh-failed' };
        } finally {
            running = false;
            renderBadge();
            notify();
        }
    }

    async function refreshIfDue() {
        if (running) return { ok: false, error: 'busy' };
        if (navigator.onLine === false) return { ok: false, offline: true };
        const last = meta.lastSyncedAt ? Date.parse(meta.lastSyncedAt) : 0;
        if (last && Date.now() - last < WEEK_MS) {
            return { ok: true, skipped: 'fresh', lastSyncedAt: meta.lastSyncedAt };
        }
        return refresh();
    }

    function getState() {
        const last = meta.lastSyncedAt ? Date.parse(meta.lastSyncedAt) : 0;
        return {
            supported: packSupported(),
            online: navigator.onLine !== false,
            offline: isOffline(),
            running,
            tiles: Number(meta.tiles) || 0,
            lastSyncedAt: meta.lastSyncedAt || null,
            nextDueAt: last ? new Date(last + WEEK_MS).toISOString() : null,
            intervalDays: Math.round(WEEK_MS / 86400000)
        };
    }

    /* ---------- wiring ---------- */

    window.addEventListener('offline', () => {
        networkDown = false;
        renderBadge();
    });

    window.addEventListener('online', () => {
        networkDown = false;
        offlinePings = 0;
        firstOfflinePingAt = 0;
        renderBadge();
        refreshIfDue().catch(() => {});
    });

    // The service worker reports whether the last tile request reached the
    // network, which catches "online but unreachable" cases (captive portals).
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('message', (event) => {
            const type = event.data && event.data.type;
            if (type === 'atlas:tile-offline') {
                // A single failed tile is a blip, not an outage: only call the
                // map offline once a few requests in a row have failed.
                const now = Date.now();
                if (!offlinePings || now - firstOfflinePingAt > OFFLINE_PING_WINDOW_MS) {
                    offlinePings = 1;
                    firstOfflinePingAt = now;
                } else {
                    offlinePings += 1;
                }
                if (offlinePings >= OFFLINE_PING_THRESHOLD && !networkDown) {
                    networkDown = true;
                    renderBadge();
                }
            } else if (type === 'atlas:tile-online') {
                offlinePings = 0;
                firstOfflinePingAt = 0;
                if (networkDown) {
                    networkDown = false;
                    renderBadge();
                }
            }
        });
    }

    // Ride along with the dataset sync: when a sync or update check finishes,
    // bring the offline map pack along if the week has elapsed.
    window.addEventListener('smvdu:syncstatus', (event) => {
        const busy = Boolean(event.detail && event.detail.busy);
        if (syncWasBusy && !busy) {
            refreshIfDue().catch(() => {});
        }
        syncWasBusy = busy;
    });

    window.addEventListener('smvdu:basemap-preference', () => renderBadge());

    function boot() {
        renderBadge();
        if (!packSupported()) return;
        setTimeout(() => {
            refreshIfDue().catch(() => {});
        }, BOOT_DELAY_MS);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot, { once: true });
    } else {
        boot();
    }

    window.GreenAtlas = window.GreenAtlas || {};
    window.GreenAtlas.mapPack = {
        getState,
        countTiles,
        refresh,
        refreshIfDue,
        renderBadge
    };
})();
