/* =========================================================
   SMVDU GREEN ATLAS — FIRST-PAINT PREFERENCES (js/theme-init.js)
   Loaded synchronously in <head> so the stored theme and motion
   preference are applied before the first pixel is painted.
   Kept as an external file (not inline) so the CSP can stay
   script-src 'self' without hashes.
   ========================================================= */
(function () {
    'use strict';

    var root = document.documentElement;
    var theme = 'light';
    var motion = 'full';

    try {
        var storedTheme = localStorage.getItem('smvdu_floris_theme');
        if (storedTheme === 'light' || storedTheme === 'dark') {
            theme = storedTheme;
        } else if (
            window.matchMedia &&
            window.matchMedia('(prefers-color-scheme: dark)').matches
        ) {
            theme = 'dark';
        }

        var storedMotion = localStorage.getItem('smvdu_floris_motion');
        if (storedMotion === 'reduce' || storedMotion === 'full') {
            motion = storedMotion;
        } else if (
            window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ) {
            motion = 'reduce';
        }
    } catch (error) {
        /* Storage can be unavailable in private mode; defaults are safe. */
    }

    root.setAttribute('data-theme', theme);
    root.setAttribute('data-motion', motion);
})();
