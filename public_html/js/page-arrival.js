/* Short, non-blocking page arrival. Loaded early to avoid a clear/blur flash. */
(() => {
    const root = document.documentElement;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let skip = false;
    try {
        skip = sessionStorage.getItem('bio_skip_arrival_once') === '1';
        sessionStorage.removeItem('bio_skip_arrival_once');
    } catch { /* Entrance remains optional when storage is unavailable. */ }
    if (skip || reduced.matches) return;
    const navigation = performance.getEntriesByType('navigation')[0];
    if (navigation?.type === 'back_forward') return;

    const events = new AbortController();
    const on = (node, type, fn, options = {}) => node.addEventListener(type, fn, { ...options, signal: events.signal });
    root.classList.add('page-arriving');
    let timeout = 0, frame = 0;
    const finish = () => {
        clearTimeout(timeout);
        cancelAnimationFrame(frame);
        root.classList.remove('page-arriving', 'page-arrival-running');
        events.abort();
        document.dispatchEvent(new Event('bio:arrivalend'));
    };
    // Always settle even if animation events or the main application fail to load.
    timeout = setTimeout(finish, 5000);
    on(document, 'DOMContentLoaded', () => {
        frame = requestAnimationFrame(() => root.classList.add('page-arrival-running'));
    }, { once: true });
    on(document, 'animationstart', event => {
        if (event.animationName !== 'arrival-scene') return;
        clearTimeout(timeout);
        timeout = setTimeout(finish, 1450);
    }, { capture: true });
    on(document, 'animationend', event => {
        if (event.animationName === 'arrival-scene' && event.target.classList.contains('app-container')) finish();
    }, { capture: true });
    // Intentional input immediately clears the visual effect; input is never blocked.
    on(document, 'pointerdown', finish, { capture: true, passive: true });
    on(document, 'wheel', finish, { passive: true });
    on(document, 'keydown', finish, { capture: true });
    on(reduced, 'change', finish);
    on(window, 'pagehide', finish);
})();
