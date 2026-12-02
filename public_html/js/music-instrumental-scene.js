/* Media-cued artwork focus. One audio, original cover/rails/halo, no idle RAF. */
(() => {
    window.createInstrumentalScene = ({ audio, host, card, cover, getHalo, getEffects }) => {
        if (!audio || !host || !card || !cover) return null;
        const lyrics = document.getElementById('music-lyrics'), spectrum = document.getElementById('music-visualizer');
        const controls = [host.querySelector('.music-info'), lyrics, host.querySelector('.music-progress-block'), host.querySelector('.music-player-transport'), card.querySelector('.overview-music-heading')].filter(Boolean);
        const events = new AbortController(), reduced = matchMedia('(prefers-reduced-motion: reduce)');
        const saved = new Map(), glow = document.createElement('div');
        glow.className = 'instrumental-focus-glow'; glow.setAttribute('aria-hidden', 'true'); card.prepend(glow);
        let enabled = false, progress = 0, target = 0, movement = null, frame = 0, textHidden = false, disposed = false;
        let geometry = { x: 0, y: 0, zoom: 1 };
        const on = (node, name, fn) => node.addEventListener(name, fn, { signal: events.signal });
        function measure() {
            const art = getHalo() || spectrum;
            if (!art?.offsetWidth || !host.clientWidth) return;
            const extent = Math.max(spectrum.clientWidth, parseFloat(host.style.getPropertyValue('--artwork-network-size')) * (1 + (window.MeowLiveContent?.config?.appearance?.coverPulsePercent ?? 5) / 100) || 0);
            geometry = { x: card.clientWidth / 2 - host.offsetLeft - (art.offsetLeft + art.offsetWidth / 2),
                y: card.clientHeight / 2 - host.offsetTop - (art.offsetTop + art.offsetHeight / 2),
                zoom: Math.max(.8, Math.min(1.12, (card.clientWidth - 32) / Math.max(1, extent), (card.clientHeight - 48) / Math.max(1, extent))) };
        }
        function paint(value) {
            progress = Math.max(0, Math.min(1, value));
            host.style.setProperty('--scene-x', `${geometry.x * progress}px`);
            host.style.setProperty('--scene-y', `${geometry.y * progress}px`);
            host.style.setProperty('--scene-zoom', String(1 + (geometry.zoom - 1) * progress));
            card.style.setProperty('--scene-progress', String(progress));
            card.dataset.instrumentalScene = progress > .001 ? target ? 'instrumental' : 'returning' : 'vocal';
            const hidden = progress >= .28;
            if (hidden !== textHidden) { textHidden = hidden; document.dispatchEvent(new CustomEvent('bio:instrumentaltextchange', { detail: { hidden } })); }
            if (!movement) getEffects()?.resize();
        }
        function lock(value) {
            for (const node of controls) {
                if (value && !saved.has(node)) {
                    saved.set(node, { inert: node.inert, aria: node.getAttribute('aria-hidden') });
                    if (node.contains(document.activeElement)) document.activeElement.blur();
                    node.inert = true; node.setAttribute('aria-hidden', 'true');
                } else if (!value && saved.has(node)) {
                    const old = saved.get(node); node.inert = old.inert;
                    if (old.aria === null) node.removeAttribute('aria-hidden'); else node.setAttribute('aria-hidden', old.aria);
                    saved.delete(node);
                }
            }
        }
        function stop() { cancelAnimationFrame(frame); frame = 0; movement = null; getEffects()?.setTracking?.(false); card.classList.remove('instrumental-scene-moving'); }
        function tick() {
            frame = 0;
            if (!movement || !enabled || document.hidden || disposed) return;
            const elapsed = Math.max(0, (audio.currentTime - movement.start) / movement.duration);
            paint(movement.from + (movement.to - movement.from) * (1 - (1 - Math.min(1, elapsed)) ** 4));
            if (elapsed >= 1) { const destination = movement.to; stop(); paint(destination); if (!destination) lock(false); }
            else if (!audio.paused && !audio.ended) frame = requestAnimationFrame(tick);
        }
        function reconcile(snap = false) {
            const phase = lyrics?.musicLyricsController?.phase;
            const wanted = enabled && phase?.kind === 'instrumental' && phase.end - phase.start >= 6 && !audio.ended;
            const next = wanted ? 1 : 0;
            if (next === target && !snap) { if (movement && !frame && !audio.paused) frame = requestAnimationFrame(tick); return; }
            stop(); target = next; measure();
            if (next) lock(true);
            if (snap || reduced.matches || audio.paused || Math.abs(progress - next) < .001) { paint(next); if (!next) lock(false); return; }
            movement = { from: progress, to: next, start: audio.currentTime, duration: next ? .95 : .7 };
            card.classList.add('instrumental-scene-moving'); getEffects()?.setTracking?.(true);
            frame = requestAnimationFrame(tick);
        }
        on(document, 'bio:lyricphasechange', event => { if (event.target === lyrics) reconcile(!!event.detail?.reset || audio.seeking); });
        on(audio, 'playing', () => reconcile()); on(audio, 'pause', () => { cancelAnimationFrame(frame); frame=0; tick(); });
        on(audio, 'seeking', () => reconcile(true)); on(audio, 'seeked', () => reconcile(true));
        on(audio, 'ended', () => reconcile(true)); on(audio, 'emptied', () => { stop(); target = 0; paint(0); lock(false); });
        on(document, 'visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(frame); frame = 0; } else reconcile(true); });
        on(reduced, 'change', () => reconcile(true));
        on(window, 'pagehide', () => { stop(); });
        on(window, 'pageshow', () => reconcile(true));
        const observer = new ResizeObserver(() => { measure(); paint(progress); }); observer.observe(host);
        return { setEnabled(value) { if (enabled === value) return; enabled = value; reconcile(true); },
            get progress() { return progress; },
            dispose() { disposed = true; stop(); enabled = false; target = 0; paint(0); lock(false); events.abort(); observer.disconnect(); glow.remove();
                ['--scene-x','--scene-y','--scene-zoom'].forEach(key => host.style.removeProperty(key)); card.style.removeProperty('--scene-progress'); delete card.dataset.instrumentalScene; }
        };
    };
})();
