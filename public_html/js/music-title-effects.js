/* Reuse the profile name's sweep and shard motion on the existing title DOM. */
(() => {
    let dispose = null;
    function mount() {
        const root = document.getElementById('music-title'), factory = window.MeowTextEffects;
        if (!root || !factory?.shine || !factory?.shatter) return null;
        const reduced = matchMedia('(prefers-reduced-motion: reduce)'), forced = matchMedia('(forced-colors: active)');
        let visible = false, pending = 0, effects = [], alive = true, renderer = null, textValue = root.textContent;
        let presented = !!root.closest('#music-content.active') || !!root.closest('#overview-music:not([hidden])'), sceneHidden = false;
        root.classList.add('music-title-effects');
        function clear() { cancelAnimationFrame(pending); pending = 0; effects.splice(0).forEach(stop => stop()); renderer = null; }
        function sync() {
            if (!alive || !visible || !presented || sceneHidden || document.hidden || reduced.matches || forced.matches || window.MeowMotionProfile?.lite) { clear(); return; }
            if (effects.length) { renderer?.rebuild?.(); return; }
            if (pending) return;
            pending = requestAnimationFrame(() => {
                pending = 0;
                if (!alive || !root.clientWidth || !root.querySelector('.music-title-phrase')) return;
                renderer = factory.shatter(root, { overlay: true, persistent: true, maxCells: 140,
                    colors: ['#e0dee4', '#e6e4e9', '#eceaef', '#f2f0f5', '#f9f8fb', '#ffffff'] });
                effects.push(factory.shine(root, { base: [224, 222, 228], shine: [255, 255, 255],
                    externalRenderer: !!renderer.invalidate, onPaint: renderer.invalidate }));
                effects.push(renderer);
            });
        }
        // Only direct phrase replacement means a new title. The shard renderer's
        // baseline probes live inside phrases and never retrigger this observer.
        const text = new MutationObserver(() => { const next = root.textContent; if (next !== textValue) { textValue = next; clear(); } sync(); }); text.observe(root, { childList: true });
        const view = new IntersectionObserver(entries => { visible = entries.some(entry => entry.isIntersecting); sync(); }); view.observe(root);
        const presentation = event => { presented = !!event.detail?.visible; sync(); };
        const instrumental = event => { sceneHidden = !!event.detail?.hidden; sync(); };
        document.addEventListener('visibilitychange', sync);
        document.addEventListener('bio:motionprofilechange', sync);
        document.addEventListener('bio:musicpresentationchange', presentation);
        document.addEventListener('bio:instrumentaltextchange', instrumental);
        reduced.addEventListener('change', sync); forced.addEventListener('change', sync);
        return () => {
            alive = false; clear(); text.disconnect(); view.disconnect();
            document.removeEventListener('visibilitychange', sync);
            document.removeEventListener('bio:motionprofilechange', sync);
            document.removeEventListener('bio:musicpresentationchange', presentation);
            document.removeEventListener('bio:instrumentaltextchange', instrumental);
            reduced.removeEventListener('change', sync); forced.removeEventListener('change', sync);
            root.classList.remove('music-title-effects');
        };
    }
    function start() { if (!dispose) dispose = mount(); }
    window.addEventListener('pagehide', () => { dispose?.(); dispose = null; });
    window.addEventListener('pageshow', start);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
