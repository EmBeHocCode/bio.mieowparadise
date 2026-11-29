/* Shared crop geometry for owner previews and the public site. No image rewriting. */
(() => {
    'use strict';
    const clamp = value => Math.max(-100, Math.min(100, Number(value) || 0));
    function geometry(naturalWidth, naturalHeight, frameWidth, frameHeight, settings = {}, freePan = false) {
        if (![naturalWidth, naturalHeight, frameWidth, frameHeight].every(n => Number.isFinite(n) && n > 0)) return null;
        const fit = settings.fit === 'contain' ? Math.min : Math.max;
        const scale = Math.max(.5, Math.min(3, Number(settings.scale) || 1));
        const ratio = fit(frameWidth / naturalWidth, frameHeight / naturalHeight) * scale;
        const width = naturalWidth * ratio, height = naturalHeight * ratio;
        const rangeX = freePan ? frameWidth * .25 : Math.abs(width - frameWidth) / 2;
        const rangeY = freePan ? frameHeight * .25 : Math.abs(height - frameHeight) / 2;
        return { width, height, rangeX, rangeY, x: rangeX * clamp(settings.x) / 100, y: rangeY * clamp(settings.y) / 100 };
    }
    function paint(image, frame, settings, freePan = false) {
        const g = geometry(image.naturalWidth, image.naturalHeight, frame.clientWidth, frame.clientHeight, settings, freePan);
        if (!g) return;
        Object.assign(image.style, { position: 'absolute', left: '50%', top: '50%', width: `${g.width}px`, height: `${g.height}px`, maxWidth: 'none', maxHeight: 'none', margin: '0',
            transform: `translate(calc(-50% + ${g.x}px), calc(-50% + ${g.y}px))` });
    }
    function watch(image, frame, getSettings, freePan = false) {
        const update = () => paint(image, frame, getSettings() || {}, freePan);
        const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null;
        resize?.observe(frame); image.addEventListener('load', update); update();
        return { update, dispose() { resize?.disconnect(); image.removeEventListener('load', update); } };
    }
    window.MeowImageFraming = { geometry, paint, watch, clamp };
})();
