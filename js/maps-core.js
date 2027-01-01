/**
 * SMVDU Green Atlas — GIS map core
 * Map initialization, WGS84 geodesy, campus/sector geometry, basemaps and markers.
 */

document.addEventListener('DOMContentLoaded', () => {
    const geo = window.GeographicLib?.Geodesic?.WGS84;
    if (!geo) {
        console.error('[SMVDU GIS] GeographicLib failed to load; map geodesy is unavailable.');
    }

    // ----------------------------------------------------
    // WGS84 ellipsoidal geodesy
    // ----------------------------------------------------
    function calculateGeodesicMetrics(coords) {
        if (!Array.isArray(coords) || coords.length < 2 || !geo) {
            return { areaM2: 0, perimeterM: 0 };
        }

        const polygon = geo.Polygon(false);
        coords.forEach(([lat, lng]) => polygon.AddPoint(lat, lng));
        const result = polygon.Compute(false, true);

        return {
            areaM2: Math.abs(Number(result.area) || 0),
            perimeterM: Number(result.perimeter) || 0
        };
    }

    function calculateGeodesicArea(coords) {
        return calculateGeodesicMetrics(coords).areaM2;
    }

    function calculatePerimeter(coords) {
        return calculateGeodesicMetrics(coords).perimeterM;
    }

    function formatArea(m2) {
        return `${(m2 / 10000).toFixed(2)} Ha (${(m2 / 1e6).toFixed(3)} km²)`;
    }

    function formatLength(m) {
        if (m >= 1000) return `${(m / 1000).toFixed(2)} km`;
        return `${Math.round(m)} m`;
    }

    function isValidCoordinate(coords) {
        if (!Array.isArray(coords) || coords.length !== 2) return false;
        if (coords[0] === null || coords[1] === null || coords[0] === '' || coords[1] === '') return false;
        const lat = Number(coords[0]);
        const lng = Number(coords[1]);
        return Number.isFinite(lat) && Number.isFinite(lng) &&
            lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
    }

    // ----------------------------------------------------
    // Campus boundary & ecological sectors
    // ----------------------------------------------------
    const CAMPUS_CENTER = [32.94133, 74.95307];
    const DEFAULT_ZOOM = 15;

    /*
     * Official SMVDU campus boundary.
     * Source: OpenStreetMap way 304758845 — "Shri Mata Vaishno Devi University",
     * amenity=university, Kakryal, Reasi 182320 (© OpenStreetMap contributors, ODbL 1.0).
     * 30 vertices in a closed ring. Leaflet and GeographicLib close it automatically.
     */
    const CAMPUS_BOUNDARY_SOURCE = {
        name: 'Shri Mata Vaishno Devi University',
        osmWayId: 304758845,
        osmUrl: 'https://www.openstreetmap.org/way/304758845',
        license: '© OpenStreetMap contributors, ODbL 1.0'
    };

    const CAMPUS_BOUNDARY = [
        [32.932793, 74.950059],
        [32.931622, 74.953943],
        [32.931731, 74.955766],
        [32.934810, 74.954350],
        [32.936719, 74.954028],
        [32.936305, 74.955809],
        [32.936036, 74.957052],
        [32.938682, 74.957784],
        [32.939204, 74.956732],
        [32.939997, 74.957569],
        [32.941311, 74.958277],
        [32.943022, 74.957526],
        [32.945057, 74.955595],
        [32.946245, 74.954436],
        [32.947650, 74.954200],
        [32.949991, 74.954028],
        [32.950569, 74.954118],
        [32.951050, 74.952346],
        [32.949893, 74.951670],
        [32.950307, 74.950195],
        [32.949650, 74.949712],
        [32.948511, 74.949439],
        [32.947560, 74.948836],
        [32.943850, 74.950102],
        [32.941509, 74.950016],
        [32.939853, 74.950939],
        [32.938610, 74.950767],
        [32.937187, 74.949866],
        [32.934720, 74.950145],
        [32.934018, 74.949823],
        [32.932793, 74.950059]
    ];

    const SECTOR_DEFINITIONS = {
        "Pine Ridge Belt": {
            color: "#15803d", fillColor: "#22c55e",
            bounds: [
                [32.943850, 74.950102], [32.947560, 74.948836], [32.948511, 74.949439],
                [32.949650, 74.949712], [32.950307, 74.950195], [32.949893, 74.951670],
                [32.951050, 74.952346], [32.950569, 74.954118], [32.949991, 74.954028],
                [32.947650, 74.954200], [32.946245, 74.954436], [32.945057, 74.955595],
                [32.943805, 74.956783], [32.942559, 74.955332], [32.943791, 74.950100]
            ],
            dominant: "Pinus roxburghii, Mallotus philippensis, Quercus leucotrichophora",
            soil: "Sandstone ridge with acidic pine mulch layer",
            desc: "Coniferous high-ridge canopy running along the northern perimeter."
        },
        "Academic Avenue": {
            color: "#a16207", fillColor: "#eab308",
            bounds: [
                [32.943791, 74.950100], [32.942559, 74.955332],
                [32.939079, 74.955393], [32.941841, 74.950028]
            ],
            dominant: "Bauhinia variegata, Dalbergia sissoo, Cassia fistula",
            soil: "Engineered loam and landscaped garden alluvium",
            desc: "Central campus boulevard corridor uniting administrative and lecture complexes."
        },
        "Lower Scrublands": {
            color: "#c2410c", fillColor: "#f97316",
            bounds: [
                [32.936036, 74.957052], [32.936305, 74.955809], [32.936719, 74.954028],
                [32.934810, 74.954350], [32.931731, 74.955766], [32.931622, 74.953943],
                [32.932793, 74.950059], [32.934018, 74.949823], [32.934720, 74.950145],
                [32.937187, 74.949866], [32.938610, 74.950767], [32.939853, 74.950939],
                [32.941509, 74.950016], [32.941841, 74.950028], [32.939079, 74.955393],
                [32.936622, 74.957214]
            ],
            dominant: "Acacia modesta, Calotropis procera, Ziziphus mauritiana",
            soil: "Dry stony sandstone scree with skeletal soil",
            desc: "Arid south-facing terraces and boundary zones with drought-adapted thickets."
        },
        "Ravine Corridors": {
            color: "#0e7490", fillColor: "#06b6d4",
            bounds: [
                [32.943022, 74.957526], [32.941311, 74.958277], [32.939997, 74.957569],
                [32.939204, 74.956732], [32.938682, 74.957784], [32.936622, 74.957214],
                [32.939079, 74.955393], [32.942559, 74.955332], [32.943805, 74.956783]
            ],
            dominant: "Equisetum ramosissimum, Adiantum capillus-veneris, Salix tetrasperma",
            soil: "Humid alluvial silt with active water seepages",
            desc: "Deep shaded nullah channels and seasonal drainage corridors."
        }
    };

    const campusMetrics = calculateGeodesicMetrics(CAMPUS_BOUNDARY);
    let totalCampusAreaM2 = campusMetrics.areaM2;
    let totalCampusPerimeterM = campusMetrics.perimeterM;

    Object.keys(SECTOR_DEFINITIONS).forEach(key => {
        const sec = SECTOR_DEFINITIONS[key];
        const metrics = calculateGeodesicMetrics(sec.bounds);
        sec.areaM2 = metrics.areaM2;
        sec.perimeterM = metrics.perimeterM;
    });

    const mapElement = document.getElementById('campus-full-map');
    if (!mapElement || typeof L === 'undefined') return;

    const map = L.map('campus-full-map', {
        center: CAMPUS_CENTER,
        zoom: DEFAULT_ZOOM,
        minZoom: 12,
        maxZoom: 20,
        zoomControl: true,
        attributionControl: true,
        preferCanvas: true
    });

    /*
     * Basemaps: keyless services that stay free of cost permanently.
     * No API keys, tokens, trial quotas or paid tiers are involved.
     *
     * maxNativeZoom is always lower than the map's maxZoom, so Leaflet upscales
     * the deepest tile the provider actually serves instead of requesting tiles
     * that do not exist. Zooming in therefore never blanks the canvas or throws
     * up a "no data / API key required" overlay. Attribution is always rendered
     * in the map's attribution control.
     *
     * The packaged desktop build opens on the self-drawn offline Atlas grid so
     * it is useful with no network at all; every other basemap stays selectable
     * because none of them touch OpenStreetMap's volunteer tile servers.
     */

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

    // Layers served by OpenStreetMap's volunteer tile servers. None of the
    // basemaps below use them any more (Esri's keyless tiles are used instead),
    // so the packaged desktop build can expose every basemap.
    const OSM_HOSTED_LAYERS = [];
    const OSM_ATTRIBUTION =
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';

    const TILE_CONFIG = {
        maxZoom: 20,
        keepBuffer: 2,
        updateWhenZooming: false,
        updateWhenIdle: true
    };

    /*
     * Offline Atlas grid.
     *
     * A transparent canvas graticule drawn in the browser: zero network
     * requests, so the map is never blank offline, behind a firewall, or when a
     * tile server refuses us with HTTP 403. Grid spacing adapts to the zoom
     * level, from campus overview down to a single specimen.
     */
    const GRID_STEPS = [1, 0.5, 0.25, 0.2, 0.1, 0.05, 0.025, 0.02, 0.01, 0.005, 0.0025, 0.002, 0.001, 0.0005, 0.0002, 0.0001];

    function gridStepForZoom(zoom) {
        const pxPerDegree = (256 * Math.pow(2, zoom)) / 360;
        return GRID_STEPS.find((candidate) => candidate * pxPerDegree <= 260) || GRID_STEPS[GRID_STEPS.length - 1];
    }

    function latToWorldY(lat, scale) {
        const clamped = Math.max(-85.05112878, Math.min(85.05112878, lat));
        const rad = (clamped * Math.PI) / 180;
        return (0.5 - Math.log(Math.tan(Math.PI / 4 + rad / 2)) / (2 * Math.PI)) * scale;
    }

    function worldYToLat(y, scale) {
        const merc = Math.PI - (2 * Math.PI * y) / scale;
        return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(merc) - Math.exp(-merc)));
    }

    const AtlasGridLayer = L.GridLayer.extend({
        createTile(coords) {
            const size = this.getTileSize();
            const tile = document.createElement('canvas');
            tile.width = size.x;
            tile.height = size.y;
            const ctx = tile.getContext('2d');
            if (!ctx) return tile;

            const zoomFactor = Math.pow(2, coords.z);
            const scale = 256 * zoomFactor;
            const step = gridStepForZoom(coords.z);
            const originX = coords.x * size.x;
            const originY = coords.y * size.y;
            const dark = document.documentElement.getAttribute('data-theme') === 'dark';
            const ink = dark ? 'rgba(163, 214, 168, ' : 'rgba(30, 70, 32, ';
            const crisp = (value) => Math.round(value) + 0.5;

            ctx.lineWidth = 1;
            ctx.strokeStyle = `${ink}0.16)`;

            // Meridians (constant longitude → straight vertical lines).
            const west = (coords.x / zoomFactor) * 360 - 180;
            const east = ((coords.x + 1) / zoomFactor) * 360 - 180;
            for (let i = Math.ceil(west / step); i * step <= east; i += 1) {
                const x = ((i * step + 180) / 360) * scale - originX;
                if (x < 0 || x > size.x) continue;
                ctx.beginPath();
                ctx.moveTo(crisp(x), 0);
                ctx.lineTo(crisp(x), size.y);
                ctx.stroke();
            }

            // Parallels (constant latitude → straight horizontal lines).
            const north = worldYToLat(originY, scale);
            const south = worldYToLat(originY + size.y, scale);
            for (let i = Math.ceil(south / step); i * step <= north; i += 1) {
                const y = latToWorldY(i * step, scale) - originY;
                if (y < 0 || y > size.y) continue;
                ctx.beginPath();
                ctx.moveTo(0, crisp(y));
                ctx.lineTo(size.x, crisp(y));
                ctx.stroke();
            }

            return tile;
        }
    });

    const basemaps = {
        atlas: new AtlasGridLayer({
            maxZoom: 20,
            attribution: `${OSM_ATTRIBUTION} (campus boundary, ODbL) · offline field grid`
        }),
        // Street and Topographic use Esri's keyless public basemap tiles. They are
        // free of charge, need no API key and carry no per-application ban, so the
        // packaged desktop build can offer them exactly like the website does.
        street: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
            ...TILE_CONFIG,
            // Esri returns a blank placeholder above z17 over the campus, so cap
            // native tiles there and let Leaflet upscale instead of blanking out.
            maxNativeZoom: 17,
            attribution: 'Street map &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener noreferrer">Esri</a>, HERE, OpenStreetMap contributors'
        }),
        satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
            ...TILE_CONFIG,
            maxNativeZoom: 18,
            attribution: 'Imagery &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener noreferrer">Esri</a>, Maxar, Earthstar Geographics'
        }),
        topo: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', {
            ...TILE_CONFIG,
            maxNativeZoom: 17,
            attribution: 'Topographic &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener noreferrer">Esri</a>, HERE, OpenStreetMap contributors'
        }),
        // Esri's shaded relief base stops at z13, so let Leaflet upscale above it.
        terrain: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Terrain_Base/MapServer/tile/{z}/{y}/{x}', {
            ...TILE_CONFIG,
            maxNativeZoom: 13,
            attribution: 'Terrain &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener noreferrer">Esri</a>, HERE, OpenStreetMap contributors'
        })
    };

    const DEFAULT_BASEMAP_ID = IS_DESKTOP_APP ? 'atlas' : 'street';
    basemaps[DEFAULT_BASEMAP_ID].addTo(map);

    // The grid tiles are painted once; repaint them when the theme flips.
    if (typeof MutationObserver !== 'undefined') {
        new MutationObserver(() => {
            if (map.hasLayer(basemaps.atlas)) basemaps.atlas.redraw();
        }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }

    // Campus boundary overlay. It is deliberately separate from sector polygons.
    const campusBoundaryLayer = L.polygon(CAMPUS_BOUNDARY, {
        color: '#14532d',
        weight: 2.5,
        opacity: 0.95,
        fillColor: '#22c55e',
        fillOpacity: 0.035,
        dashArray: '8, 5'
    }).addTo(map);
    campusBoundaryLayer.bindTooltip('<strong>SMVDU Campus Boundary</strong><br><span style="font-size:0.7rem;">OpenStreetMap way 304758845 · © OpenStreetMap contributors (ODbL)</span>', {
        sticky: true,
        className: 'sector-map-tooltip'
    });

    // Tile error feedback — small, non-blocking field notification.
    let tileErrorTimer = null;
    function showMapNotification(message, type = 'info') {
        document.querySelector('.map-inline-notification')?.remove();
        const note = document.createElement('div');
        const allowedType = ['info', 'warning', 'error', 'success'].includes(type) ? type : 'info';
        note.className = `map-inline-notification ${allowedType}`;
        note.setAttribute('role', 'status');

        const icon = document.createElement('i');
        icon.className = 'fa-solid fa-circle-exclamation';
        const text = document.createElement('span');
        text.textContent = message;
        note.append(icon, text);

        // Anchor the note to the map canvas, not the whole wrapper, so it never
        // covers the control strip above the map.
        const host = document.querySelector('.map-viewport-container')
            || document.getElementById('map-fullscreen-wrapper');
        if (host) host.appendChild(note);
        clearTimeout(tileErrorTimer);
        tileErrorTimer = setTimeout(() => note.remove(), 5000);
    }

    // Tile failures arrive in bursts when a provider is unreachable or refuses
    // the request (HTTP 403). One note per burst, then hand over to the offline
    // grid via smvdu:basemap-unreachable instead of leaving a blank canvas.
    const tileFailureState = new Map();
    Object.entries(basemaps).forEach(([layerId, layer]) => {
        if (layerId === 'atlas') return;
        layer.on('tileerror', () => {
            const now = Date.now();
            const state = tileFailureState.get(layerId) || { count: 0, since: now };
            if (now - state.since > 8000) {
                state.count = 0;
                state.since = now;
            }
            state.count += 1;
            tileFailureState.set(layerId, state);

            if (state.count === 1) {
                showMapNotification('Map imagery is temporarily unavailable. Check your connection and try again.', 'warning');
            }
            if (state.count >= 4) {
                state.count = 0;
                window.dispatchEvent(new CustomEvent('smvdu:basemap-unreachable', { detail: { id: layerId } }));
            }
        });
    });

    map.invalidateSize(true);
    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => map.invalidateSize(true));
    }
    window.addEventListener('load', () => map.invalidateSize(true));

    if (typeof ResizeObserver !== 'undefined') {
        const mapResizeObserver = new ResizeObserver(() => map.invalidateSize());
        mapResizeObserver.observe(mapElement);
    } else {
        [50, 250, 600, 1200, 2000].forEach(delay => setTimeout(() => map.invalidateSize(true), delay));
    }
    window.addEventListener('resize', () => map.invalidateSize());

    const sectorLayerGroup = L.featureGroup().addTo(map);
    const sectorPolygonMap = {};

    Object.keys(SECTOR_DEFINITIONS).forEach(sectorKey => {
        const info = SECTOR_DEFINITIONS[sectorKey];
        const polygon = L.polygon(info.bounds, {
            color: info.color,
            weight: 1.5,
            opacity: 0.9,
            fillColor: info.fillColor,
            fillOpacity: 0.16
        });
        polygon.on('click', () => window.dispatchEvent(new CustomEvent('smvdu:sector-select', { detail: sectorKey })));
        polygon.bindTooltip(`<strong>${sectorKey}</strong><br><span style="font-size: 0.7rem;">Area: ${formatArea(info.areaM2)}</span>`, {
            sticky: true,
            className: 'sector-map-tooltip'
        });
        sectorPolygonMap[sectorKey] = polygon;
        sectorLayerGroup.addLayer(polygon);
    });

    const markerCluster = L.markerClusterGroup({
        showCoverageOnHover: false,
        maxClusterRadius: 35,
        spiderfyOnMaxZoom: true,
        chunkedLoading: true
    }).addTo(map);

    let allSpecimenMarkers = [];

    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function getToxicityPresentation(value) {
        const tier = typeof normalizeStoredToxicity === 'function'
            ? normalizeStoredToxicity(value)
            : String(value == null ? '' : value).trim();

        if (tier === 'Toxic') {
            return { markerClass: 'marker-toxic', chipClass: 'hazard-toxic', label: 'Toxic', tier };
        }
        if (tier === 'Mild Irritant') {
            return { markerClass: 'marker-irritant', chipClass: 'hazard-irritant', label: 'Mild Irritant', tier };
        }
        if (tier === 'Safe') {
            return { markerClass: 'marker-safe', chipClass: 'hazard-safe', label: 'Safe', tier };
        }
        return { markerClass: 'marker-unknown', chipClass: 'hazard-unknown', label: 'Unknown / Not assessed', tier: 'Unknown' };
    }

    function renderMapMarkers(records) {
        markerCluster.clearLayers();
        allSpecimenMarkers = [];

        records.filter(item => isValidCoordinate(item.coords)).forEach(item => {
            const toxicity = getToxicityPresentation(item.toxicity);
            const colorClass = toxicity.markerClass;
            const badgeClass = toxicity.chipClass;

            const icon = L.divIcon({
                className: 'custom-gis-pin-wrap',
                html: `<div class="gis-pin-node ${colorClass}"><i class="fa-solid fa-seedling"></i></div>`,
                iconSize: [26, 26],
                iconAnchor: [13, 13]
            });
            const marker = L.marker(item.coords, { icon, title: item.botanicalName });

            const popupHtml = `
                <div class="plant-hover-card" style="width: 270px; padding: 0.5rem;">
                    <div class="ph-header" style="border-bottom: 1px solid var(--border-subtle); padding-bottom: 0.5rem; margin-bottom: 0.5rem; display: flex; justify-content: space-between; align-items: flex-start;">
                        <div>
                            <div class="ph-botanical" style="font-family: 'Playfair Display', Georgia, serif; font-size: 1rem; font-weight: 700; font-style: italic; color: var(--primary);">${escapeHtml(item.botanicalName)}</div>
                            <div class="ph-common" style="font-size: 0.8rem; color: var(--text-muted);">${escapeHtml(item.commonName || '')}</div>
                        </div>
                        <span class="hazard-chip ${badgeClass}" style="font-size: 0.65rem; padding: 0.15rem 0.4rem;">${escapeHtml(toxicity.label)}</span>
                    </div>
                    <div class="ph-details" style="font-size: 0.8rem; font-family: 'JetBrains Mono', monospace; margin-bottom: 0.75rem;">
                        <div>ID: <strong>${escapeHtml(item.id)}</strong></div>
                        <div>Zone: <strong>${escapeHtml(item.zone)}</strong></div>
                    </div>
                    <a href="database.html?q=${encodeURIComponent(item.id)}" class="ph-btn" style="display: block; text-align: center; background: var(--primary); color: #fff; padding: 0.4rem; border-radius: 4px; font-size: 0.8rem; text-decoration: none;">Open Flora Record</a>
                </div>
            `;
            marker.bindPopup(popupHtml, { maxWidth: 300, className: 'persistent-flora-popup' });
            marker.specimenData = item;
            allSpecimenMarkers.push(marker);
            markerCluster.addLayer(marker);
        });
    }

    window.SmvdUMaps = {
        map,
        mapElement,
        basemaps,
        defaultBasemapId: DEFAULT_BASEMAP_ID,
        isDesktopApp: IS_DESKTOP_APP,
        osmHostedLayers: OSM_HOSTED_LAYERS,
        campusCenter: CAMPUS_CENTER,
        defaultZoom: DEFAULT_ZOOM,
        campusBoundary: CAMPUS_BOUNDARY,
        campusBoundarySource: CAMPUS_BOUNDARY_SOURCE,
        campusBoundaryBounds: campusBoundaryLayer.getBounds(),
        campusBoundaryLayer,
        campusAreaM2: totalCampusAreaM2,
        campusPerimeterM: totalCampusPerimeterM,
        sectorDefinitions: SECTOR_DEFINITIONS,
        sectorPolygonMap,
        sectorLayerGroup,
        markerCluster,
        getAllSpecimenMarkers: () => allSpecimenMarkers,
        getToxicityPresentation,
        renderMapMarkers,
        formatArea,
        formatLength,
        isValidCoordinate,
        showMapNotification,
        calculateGeodesicArea,
        calculatePerimeter,
        getFloraRecords: () => (typeof getFloraData === 'function' ? getFloraData() : [])
    };
});