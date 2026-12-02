/* Brief, nonblocking entrance without moving fixed ancestors. */
(() => {
    const root = document.documentElement;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let skip = false;
    try {
        skip = sessionStorage.getItem('bio_skip_arrival_once') === '1' || localStorage.getItem('bio_owner_intro_disabled') === '1';
        sessionStorage.removeItem('bio_skip_arrival_once');
    } catch { /* The entrance is optional. */ }
    if (skip || reduced.matches || window.MeowMotionProfile?.lite || performance.getEntriesByType('navigation')[0]?.type === 'back_forward') return;
    const events = new AbortController(), targets = [], timers = new Set();
    let finished = false, revealing = false;
    const on = (node, name, fn, options = {}) => node.addEventListener(name, fn, { ...options, signal: events.signal });
    const later = (fn, ms) => {
        const timer = setTimeout(() => { timers.delete(timer); fn(); }, ms);
        timers.add(timer); return timer;
    };
    root.classList.add('page-arriving');
    root.dataset.arrivalPhase = 'waiting';
    window.MeowArrival = { registerLayer() { /* Renderers wake independently at bio:arrivalend. */ } };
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
        }, 180);
        later(() => finish(), 650);
    }
    on(document, 'DOMContentLoaded', () => {
        if (finished) return;
        root.dataset.arrivalPhase = 'preparing';
        document.querySelector('.profile-card')?.classList.add('in-view');
        [...document.querySelectorAll('main .section-header, main .glass-card')].filter(el => {
            const rect = el.getBoundingClientRect();
            return rect.top < innerHeight + 50 && rect.bottom > 0 && !el.parentElement.closest('.glass-card');
        }).forEach((el, index) => {
            el.classList.add('in-view', 'arrival-reveal');
            el.style.setProperty('--arrival-delay', `${40 + Math.min(index, 5) * 25}ms`); targets.push(el);
        });
        // No font, image or GPU preparation blocks the first usable viewport.
        // Decorative renderers already start from bio:arrivalend on their own.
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
    later(() => finish('timeout'), 1800);
})();
