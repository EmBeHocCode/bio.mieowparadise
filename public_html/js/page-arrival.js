/* Prepare the first viewport, then reveal without moving fixed ancestors. */
(() => {
    const root = document.documentElement;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let skip = false;
    try {
        skip = sessionStorage.getItem('bio_skip_arrival_once') === '1' || localStorage.getItem('bio_owner_intro_disabled') === '1';
        sessionStorage.removeItem('bio_skip_arrival_once');
    } catch { /* The entrance is optional. */ }
    if (skip || reduced.matches || performance.getEntriesByType('navigation')[0]?.type === 'back_forward') return;
    const events = new AbortController(), layers = [], targets = [], timers = new Set();
    let finished = false, revealing = false;
    const on = (node, name, fn, options = {}) => node.addEventListener(name, fn, { ...options, signal: events.signal });
    const later = (fn, ms) => {
        const timer = setTimeout(() => { timers.delete(timer); fn(); }, ms);
        timers.add(timer); return timer;
    };
    root.classList.add('page-arriving');
    root.dataset.arrivalPhase = 'waiting';
    window.MeowArrival = { registerLayer(container, start) { layers.push({ container, start }); } };
    on(document, 'bio:appearancechange', event => { if (!event.detail.introEnabled) finish('owner-setting'); });
    function finish(reason = 'complete') {
        if (finished) return;
        finished = true;
        timers.forEach(clearTimeout); timers.clear();
        root.classList.remove('page-arriving', 'page-arrival-running', 'page-arrival-backgrounds');
        root.dataset.arrivalPhase = 'complete'; root.dataset.arrivalExit = reason;
        targets.forEach(el => { el.classList.remove('arrival-reveal'); el.style.removeProperty('--arrival-delay'); });
        events.abort();
        document.dispatchEvent(new CustomEvent('bio:arrivalend', { detail: reason }));
    }
    function reveal() {
        if (finished || revealing) return;
        revealing = true;
        root.dataset.arrivalPhase = 'revealing'; root.classList.add('page-arrival-running');
        document.dispatchEvent(new Event('bio:arrivalrunning'));
        later(() => {
            root.classList.add('page-arrival-backgrounds');
            document.dispatchEvent(new Event('bio:arrivalbackgrounds'));
        }, 1050);
        later(() => finish(), 2050);
    }
    const bounded = (work, ms) => new Promise(resolve => {
        const timer = later(resolve, ms);
        Promise.resolve(work).catch(() => {}).finally(() => { clearTimeout(timer); timers.delete(timer); resolve(); });
    });
    function readyLayer({ container, start }) {
        return new Promise(resolve => {
            const observer = new MutationObserver(check), timer = setTimeout(done, 1400);
            function done() { clearTimeout(timer); observer.disconnect(); resolve(); }
            function check() { if (container.dataset.arrivalReady === 'true' || container.dataset.renderer === 'unavailable') done(); }
            observer.observe(container, { attributes: true, attributeFilter: ['data-arrival-ready', 'data-renderer'] });
            try { start(); check(); } catch { done(); }
        });
    }
    on(document, 'DOMContentLoaded', async () => {
        if (finished) return;
        root.dataset.arrivalPhase = 'preparing';
        document.querySelector('.profile-card')?.classList.add('in-view');
        [...document.querySelectorAll('main .section-header, main .glass-card')].filter(el => {
            const rect = el.getBoundingClientRect();
            return rect.top < innerHeight + 50 && rect.bottom > 0 && !el.parentElement.closest('.glass-card');
        }).forEach((el, index) => {
            el.classList.add('in-view', 'arrival-reveal');
            el.style.setProperty('--arrival-delay', `${760 + Math.min(index, 5) * 75}ms`); targets.push(el);
        });
        const assets = bounded(Promise.allSettled([
            ...[...document.querySelectorAll('.avatar, .avatar-frame')].map(img => img.decode?.()),
            document.fonts?.load('600 16px Inter'), document.fonts?.load('500 14px "JetBrains Mono"')
        ]), 2400);
        const preparationLimit = later(reveal, 3000);
        for (const layer of layers) {
            if (finished || revealing) break;
            await readyLayer(layer);
        }
        await assets;
        clearTimeout(preparationLimit); timers.delete(preparationLimit);
        requestAnimationFrame(() => { if (!finished) requestAnimationFrame(reveal); });
    }, { once: true });
    on(document, 'animationend', event => {
        if (event.animationName === 'arrival-scene' && event.target.classList.contains('page-arrival-mist')) finish();
    }, { capture: true });
    on(document, 'pointerdown', () => finish('interaction'), { capture: true, passive: true });
    on(document, 'wheel', () => finish('interaction'), { passive: true });
    on(document, 'keydown', () => finish('interaction'), { capture: true });
    on(reduced, 'change', () => finish('reduced-motion'));
    on(window, 'pagehide', () => finish('pagehide'));
    later(() => finish('timeout'), 6500);
})();
