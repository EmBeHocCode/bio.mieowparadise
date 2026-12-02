/* Reuse the profile name's sweep and shard motion on the existing title DOM. */
(() => {
    let dispose = null;
    function mount() {
        const root = document.getElementById('music-title'), factory = window.MeowTextEffects;
        if (!root || !factory?.shine || !factory?.shatter) return null;
        const reduced = matchMedia('(prefers-reduced-motion: reduce)'), forced = matchMedia('(forced-colors: active)');
        let visible = false, pending = 0, effects = [], alive = true;
        let presented = !!root.closest('#music-content.active') || !!root.closest('#overview-music:not([hidden])');
        root.classList.add('music-title-effects');
        function clear() { cancelAnimationFrame(pending); pending = 0; effects.splice(0).forEach(stop => stop()); }
        function sync() {
            clear();
            if (!alive || !visible || !presented || document.hidden || reduced.matches || forced.matches) return;
            pending = requestAnimationFrame(() => {
                pending = 0;
                if (!alive || !root.clientWidth || !root.querySelector('.music-title-phrase')) return;
                effects.push(factory.shine(root, { base: [224, 222, 228], shine: [255, 255, 255] }));
                effects.push(factory.shatter(root, { overlay: true, maxCells: 180, fps: 30,
                    colors: ['#e0dee4', '#e6e4e9', '#eceaef', '#f2f0f5', '#f9f8fb', '#ffffff'] }));
            });
        }
        // Only direct phrase replacement means a new title. The shard renderer's
        // baseline probes live inside phrases and never retrigger this observer.
        const text = new MutationObserver(sync); text.observe(root, { childList: true });
        const view = new IntersectionObserver(entries => { visible = entries.some(entry => entry.isIntersecting); sync(); }); view.observe(root);
        const presentation = event => { presented = !!event.detail?.visible; sync(); };
        document.addEventListener('visibilitychange', sync);
        document.addEventListener('bio:musicpresentationchange', presentation);
        reduced.addEventListener('change', sync); forced.addEventListener('change', sync);
        return () => {
            alive = false; clear(); text.disconnect(); view.disconnect();
            document.removeEventListener('visibilitychange', sync);
            document.removeEventListener('bio:musicpresentationchange', presentation);
            reduced.removeEventListener('change', sync); forced.removeEventListener('change', sync);
            root.classList.remove('music-title-effects');
        };
    }
    function start() { if (!dispose) dispose = mount(); }
    window.addEventListener('pagehide', () => { dispose?.(); dispose = null; });
    window.addEventListener('pageshow', start);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
