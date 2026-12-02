/* Media-cued artwork focus. One audio, original cover/rails/halo, no idle RAF. */
(() => {
    window.createInstrumentalScene = ({ audio, host, card, cover, getHalo, getEffects }) => {
        if (!audio || !host || !card || !cover) return null;
        const lyrics = document.getElementById('music-lyrics'), spectrum = document.getElementById('music-visualizer');
        const controls = [host.querySelector('.music-info'), lyrics, host.querySelector('.music-progress-block'), host.querySelector('.music-player-transport'), card.querySelector('.overview-music-heading')].filter(Boolean);
        const events = new AbortController(), reduced = matchMedia('(prefers-reduced-motion: reduce)');
        const saved = new Map(), glow = document.createElement('div');
        glow.className = 'instrumental-focus-glow'; glow.setAttribute('aria-hidden', 'true'); card.prepend(glow);
        let enabled = false, progress = 0, conceal = 0, target = 0, movement = null, frame = 0, textHidden = false, disposed = false;
        let handoff = null, handoffTimer = 0;
        const dissolves = new Set();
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
        function paint(value, textValue = value) {
            progress = Math.max(0, Math.min(1, value));
            conceal = Math.max(0, Math.min(1, textValue));
            host.style.setProperty('--scene-x', `${geometry.x * progress}px`);
            host.style.setProperty('--scene-y', `${geometry.y * progress}px`);
            host.style.setProperty('--scene-zoom', String(1 + (geometry.zoom - 1) * progress));
            card.style.setProperty('--scene-progress', String(progress));
            card.style.setProperty('--scene-text', String(conceal));
            card.dataset.instrumentalScene = progress > .001 ? target ? 'instrumental' : 'returning' : 'vocal';
            const hidden = conceal >= .995;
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
        function clearHandoff() { clearTimeout(handoffTimer); handoffTimer = 0; handoff = null; delete card.dataset.trackScene; }
        function handoffWantsFocus() {
            if (!handoff || !enabled) return false;
            const now = performance.now(), controller = lyrics?.musicLyricsController;
            clearTimeout(handoffTimer); handoffTimer = 0;
            // A real vocal cue in the new song always wins over its introduction.
            if (controller?.trackId === handoff.id && controller.state === 'ready' && controller.phase.kind === 'vocal') { clearHandoff(); return false; }
            if (now < handoff.minimum) {
                handoffTimer = setTimeout(() => reconcile(false, true), handoff.minimum - now);
                return true;
            }
            if (controller?.state === 'loading' && now < handoff.deadline) {
                card.dataset.trackScene = 'loading';
                handoffTimer = setTimeout(() => reconcile(false, true), handoff.deadline - now);
                return true;
            }
            if (controller?.trackId === handoff.id && controller.state === 'ready' && controller.phase.kind === 'instrumental' &&
                controller.phase.end - controller.phase.start >= 6 && audio.currentTime < controller.phase.start + 1) return true;
            clearHandoff(); return false;
        }
        function dissolveCover() {
            dissolves.forEach(animation => animation.cancel()); dissolves.clear();
            if (!enabled || reduced.matches || document.hidden) return;
            for (const node of [cover, spectrum]) {
                const animation = node.animate([{ opacity: 1 }, { opacity: .62, offset: .3 }, { opacity: 1 }], { duration: 650, easing: 'ease-in-out' });
                dissolves.add(animation); animation.finished.catch(() => {}).finally(() => { dissolves.delete(animation); animation.cancel(); });
            }
        }
        function tick() {
            frame = 0;
            if (!movement || !enabled || document.hidden || disposed) return;
            const passed = Math.max(0, (movement.wall ? performance.now() / 1000 : audio.currentTime) - movement.start);
            const elapsed = passed / movement.duration, textTime = Math.min(1, passed / .52), smooth = textTime * textTime * (3 - 2 * textTime);
            paint(movement.from + (movement.to - movement.from) * (1 - (1 - Math.min(1, elapsed)) ** 4), movement.fromText + (movement.to - movement.fromText) * smooth);
            if (elapsed >= 1) { const destination = movement.to; stop(); paint(destination); if (!destination) lock(false); }
            else if (movement.wall || !audio.paused && !audio.ended) frame = requestAnimationFrame(tick);
        }
        function reconcile(snap = false, wall = false) {
            const phase = lyrics?.musicLyricsController?.phase;
            const transitioning = handoffWantsFocus();
            wall ||= transitioning;
            if (transitioning) snap = false;
            const wanted = enabled && !audio.error && (transitioning || phase?.kind === 'instrumental' && phase.focus && !audio.ended);
            const next = wanted ? 1 : 0;
            if (next === target && !snap) {
                if (movement && wall && !movement.wall) {
                    // A new source resets currentTime even during an existing entrance.
                    movement = { from: progress, fromText: conceal, to: next, start: performance.now() / 1000, duration: .65, wall: true };
                }
                if (movement && !frame && (movement.wall || !audio.paused)) frame = requestAnimationFrame(tick);
                return;
            }
            stop(); target = next; measure();
            if (next) lock(true);
            if (snap || reduced.matches || audio.paused && !wall || Math.abs(progress - next) < .001 && Math.abs(conceal - next) < .001) { paint(next); if (!next) lock(false); return; }
            movement = { from: progress, fromText: conceal, to: next, start: wall ? performance.now() / 1000 : audio.currentTime, duration: transitioning ? .65 : next ? .95 : .7, wall };
            card.classList.add('instrumental-scene-moving'); getEffects()?.setTracking?.(true);
            frame = requestAnimationFrame(tick);
        }
        on(audio, 'bio:musictrackchange', event => {
            clearHandoff();
            handoff = { id: event.detail?.id, minimum: performance.now() + 650, deadline: performance.now() + 3000 };
            card.dataset.trackScene = 'entering';
            dissolveCover();
            if (enabled) reconcile(false, true);
        });
        on(document, 'bio:lyricphasechange', event => {
            if (event.target !== lyrics) return;
            if (audio.ended) queueMicrotask(() => reconcile(true));
            else reconcile(!!event.detail?.reset || audio.seeking);
        });
        on(audio, 'playing', () => reconcile()); on(audio, 'pause', () => { cancelAnimationFrame(frame); frame=0; tick(); });
        on(audio, 'seeking', () => { clearHandoff(); reconcile(true); }); on(audio, 'seeked', () => reconcile(true));
        on(audio, 'ended', () => queueMicrotask(() => reconcile(true)));
        on(audio, 'emptied', () => { if (handoff) { reconcile(false, true); return; } stop(); target = 0; paint(0); lock(false); });
        on(audio, 'error', () => { clearHandoff(); reconcile(true); });
        on(document, 'visibilitychange', () => { if (document.hidden) { clearTimeout(handoffTimer);handoffTimer=0;cancelAnimationFrame(frame); frame = 0; } else reconcile(true); });
        on(reduced, 'change', () => reconcile(true));
        on(window, 'pagehide', () => { clearTimeout(handoffTimer); handoffTimer=0; stop(); });
        on(window, 'pageshow', () => reconcile(true));
        const observer = new ResizeObserver(() => { measure(); paint(progress, conceal); }); observer.observe(host);
        return { setEnabled(value) { if (enabled === value) return; enabled = value; if (!value) { clearTimeout(handoffTimer); handoffTimer=0;dissolves.forEach(animation=>animation.cancel());dissolves.clear(); } reconcile(true); },
            get progress() { return progress; },
            dispose() { disposed = true; clearHandoff(); dissolves.forEach(animation=>animation.cancel());dissolves.clear();stop(); enabled = false; target = 0; paint(0); lock(false); events.abort(); observer.disconnect(); glow.remove();
                ['--scene-x','--scene-y','--scene-zoom'].forEach(key => host.style.removeProperty(key)); card.style.removeProperty('--scene-progress');card.style.removeProperty('--scene-text'); delete card.dataset.instrumentalScene; }
        };
    };
})();
