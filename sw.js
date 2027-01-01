/**
 * SMVDU Green Atlas — Progressive Web App Service Worker
 * Offline app shell + bounded GIS tile cache.
 *
 * Every asset is served from this origin: no CDN, no Google Fonts, no
 * third-party scripts. Map tiles come from keyless, permanently free
 * providers (OpenStreetMap, OpenTopoMap, Esri World Imagery) and are cached
 * on demand into a bounded offline map pack that js/maps-offline.js refreshes
 * once a week.
 *
 * Shri Mata Vaishno Devi University, Kakryal, Katra
 */

const VERSION = '3.4.2';
/* Bump when shell assets change without an app-version change, so returning
   clients purge stale scripts instead of mixing an old js/data.js with a new
   js/data-sync.js. */
const CACHE_REVISION = '0';
const CACHE_NAME = `smvdu-green-atlas-v${VERSION}-r${CACHE_REVISION}`;
/* The offline map pack keeps a stable, unversioned name on purpose: its
   contents are provider imagery, not app code, so an app update must never
   throw the user's offline map away. js/maps-offline.js opens this same
   cache to refresh it. */
const MAP_PACK_CACHE = 'smvdu-green-atlas-map-pack';
const MAX_GIS_TILES = 900;
const NAV_TIMEOUT_MS = 4000;
const CLIENT_PING_INTERVAL_MS = 15000;

// 1. Self-hosted application shell (everything the UI needs offline).
const APP_SHELL = [
    './',
    './index.html',
    './database.html',
    './maps.html',
    './research.html',
    './safety.html',
    './download.html',
    './manifest.json',
    './css/fonts.css',
    './css/icons.css',
    './css/style.css',
    './css/database.css',
    './css/maps.css',
    './css/research.css',
    './css/safety.css',
    './css/download.css',
    './css/settings.css',
    './css/boot.css',
    './data/manifest.json',
    './data/flora.json',
    './js/theme-init.js',
    './js/boot.js',
    './js/data.js',
    './js/main.js',
    './js/settings.js',
    './js/data-sync.js',
    './js/app-update.js',
    './js/database.js',
    './js/qrcode.min.js',
    './js/maps-offline.js',
    './js/maps-core.js',
    './js/maps-controls.js',
    './js/research.js',
    './js/safety.js',
    './js/download.js',
    './vendor/leaflet/leaflet.css',
    './vendor/leaflet/leaflet.js',
    './vendor/leaflet/markercluster/MarkerCluster.css',
    './vendor/leaflet/markercluster/MarkerCluster.Default.css',
    './vendor/leaflet/markercluster/leaflet.markercluster.js',
    './vendor/geographiclib.min.js',
    './vendor/fonts/inter.woff2',
    './vendor/fonts/jetbrains-mono.woff2',
    './vendor/fonts/playfair-display.woff2',
    './vendor/fonts/playfair-display-italic.woff2',
    './vendor/leaflet/images/layers.png',
    './vendor/leaflet/images/layers-2x.png',
    './vendor/leaflet/images/marker-icon.png',
    './vendor/leaflet/images/marker-icon-2x.png',
    './vendor/leaflet/images/marker-shadow.png',
    './icons/favicon-32x32.png',
    './icons/icon.svg',
    './icons/icon-192x192.png',
    './icons/icon-512x512.png'
];

/* 2. Keyless, permanently free tile hosts.
   Offline map pack policy: a tile is stored only when the user actually views
   it in one of the basemap modes — this worker never prefetches or bulk-
   downloads an area. The pack is capped at MAX_GIS_TILES, and serving it
   cache-first also spares the volunteer OpenStreetMap and OpenTopoMap servers
   repeat requests. */
const TILE_HOSTS = [
    'tile.openstreetmap.org',
    'tile.opentopomap.org',
    'server.arcgisonline.com'
];

function isTileRequest(url) {
    if (url.origin === self.location.origin) return false;
    const host = url.hostname;
    const match = TILE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
    if (!match) return false;
    return /\/tile\/|\/\d+\/\d+\/\d+(?:@\d+x)?\.(?:png|jpg|jpeg|webp)$/i.test(url.pathname) ||
        /\/mapserver\/tile\//i.test(url.pathname);
}

let lastPingAt = 0;
let lastPingType = '';

/* Tell open tabs whether the last tile request reached the network, so the map
   can show its quiet "offline map" note even when navigator.onLine lies. */
function pingClients(type) {
    const now = Date.now();
    if (type === lastPingType && now - lastPingAt < CLIENT_PING_INTERVAL_MS) return;
    lastPingAt = now;
    lastPingType = type;
    self.clients.matchAll({ includeUncontrolled: true }).then((clients) => {
        clients.forEach((client) => {
            try {
                client.postMessage({ type });
            } catch (error) {
                /* the tab went away */
            }
        });
    }).catch(() => {});
}

async function trimTileCache(cache) {
    const keys = await cache.keys();
    if (keys.length <= MAX_GIS_TILES) return;
    const excess = keys.length - MAX_GIS_TILES;
    for (let i = 0; i < excess; i += 1) {
        await cache.delete(keys[i]);
    }
}

function fetchWithTimeout(request, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return fetch(request, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

// INSTALL — pre-cache the shell. Individual misses are logged, never fatal.
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(async (cache) => {
            await Promise.all(
                APP_SHELL.map(async (url) => {
                    try {
                        const response = await fetch(new Request(url, { cache: 'no-cache' }));
                        if (response && response.ok) {
                            await cache.put(url, response);
                        }
                    } catch (error) {
                        console.warn(`[Service Worker] Could not pre-cache ${url}`, error);
                    }
                })
            );
        }).then(() => self.skipWaiting())
    );
});

// ACTIVATE — drop outdated caches and take over open tabs.
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) =>
            Promise.all(
                cacheNames.map((name) => {
                    if (name !== CACHE_NAME && name !== MAP_PACK_CACHE) {
                        return caches.delete(name);
                    }
                    return undefined;
                })
            )
        ).then(() => self.clients.claim())
    );
});

// FETCH
self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);

    // STRATEGY 1 — offline map pack: cache-first with a bounded, self-trimming
    // cache. A request made with `cache: 'reload'` (the weekly pack refresh in
    // js/maps-offline.js) skips the cache read and goes straight to the network.
    if (isTileRequest(url)) {
        const forceNetwork = request.cache === 'reload' || request.cache === 'no-store';

        event.respondWith(
            caches.open(MAP_PACK_CACHE).then(async (tileCache) => {
                const cachedTile = forceNetwork ? null : await tileCache.match(request);
                if (cachedTile) return cachedTile;

                try {
                    const networkTile = await fetch(request);
                    if (networkTile && (networkTile.ok || networkTile.type === 'opaque')) {
                        await tileCache.put(request, networkTile.clone());
                        await trimTileCache(tileCache).catch(() => {});
                        pingClients('atlas:tile-online');
                    }
                    return networkTile;
                } catch (fetchError) {
                    pingClients('atlas:tile-offline');
                    const fallback = await tileCache.match(request);
                    if (fallback) return fallback;
                    return new Response('', { status: 408, statusText: 'Tile request failed' });
                }
            })
        );
        return;
    }

    // Cross-origin requests that are not tiles are left untouched.
    if (url.origin !== self.location.origin) return;

    // STRATEGY 2 — page navigations: network-first with offline fallback.
    if (request.mode === 'navigate') {
        event.respondWith(
            fetchWithTimeout(request, NAV_TIMEOUT_MS)
                .then(async (networkResponse) => {
                    if (networkResponse && networkResponse.status === 200) {
                        const cache = await caches.open(CACHE_NAME);
                        cache.put(request, networkResponse.clone());
                    }
                    return networkResponse;
                })
                .catch(async () => {
                    const cachedPage = await caches.match(request, { ignoreSearch: true });
                    if (cachedPage) return cachedPage;
                    return caches.match('./index.html');
                })
        );
        return;
    }

    // STRATEGY 3 — same-origin static assets: stale-while-revalidate.
    event.respondWith(
        caches.match(request).then((cached) => {
            const refresh = fetch(request)
                .then((response) => {
                    if (response && response.status === 200) {
                        const copy = response.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
                    }
                    return response;
                })
                .catch(() => cached);
            return cached || refresh;
        })
    );
});
