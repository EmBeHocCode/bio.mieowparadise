/* Move the original player nodes; keep one audio, cover assignment, lyrics and analyser. */
(() => {
    window.createProfileMusicStage = ({ panel, onVisible }) => {
        const host = document.getElementById('overview-music-slot');
        if (!host || !panel) return null;
        const nodes = [panel.querySelector('.music-player-top'), panel.querySelector('#music-visualizer'), panel.querySelector('#music-lyrics')].filter(Boolean);
        const marker = document.createComment('shared music presentation'); panel.insertBefore(marker, panel.querySelector('.music-extras'));
        const events = new AbortController();
        const volumeButton = document.getElementById('music-volume-toggle');
        const volumePanel = document.getElementById('music-volume-controls');
        const volumeInput = document.getElementById('music-volume');
        const transport = volumeButton?.parentElement;
        let volumeCompact = false, volumeOpen = false;
        let consoleOpen = false, visible = null, inlineWidth = 0;
        const reduced = matchMedia('(prefers-reduced-motion: reduce)');
        let effects = null, halo = null, artworkVisible = false, artworkInView = true;
        let instrumentalScene = null;
        let effectsTimer = 0, effectsIdle = 0, disposed = false;
        const cover = panel.querySelector('.music-cover');
        const audio = document.getElementById('bg-music');
        function fitHalo() {
            if (!cover?.clientWidth) return;
            const coverSize = cover.clientWidth;
            const maxScale = 1 + Math.max(0, window.MeowLiveContent?.config?.appearance?.coverPulsePercent ?? 5) / 100;
            // Extend beyond the cover even in a narrow art column. Transparent
            // network edges can overlap the spectrum without covering it.
            const size = coverSize * 1.5;
            host.style.setProperty('--artwork-cover-size', `${coverSize}px`);
            host.style.setProperty('--artwork-network-size', `${size}px`);
            // Reserve space for the ENTIRE animation at the cover's maximum beat scale.
            host.style.setProperty('--artwork-art-height', `${Math.ceil(size * maxScale + 24)}px`);
            effects?.resize();
        }
        function canRunEffects() { const lite = window.MeowMotionProfile?.lite; return artworkVisible && artworkInView && !document.hidden && (!reduced.matches || lite) && !disposed && (lite || !audio || audio.readyState >= 2 || !!audio.error); }
        function cancelEffectsStart() {
            clearTimeout(effectsTimer); effectsTimer = 0;
            if (effectsIdle) window.cancelIdleCallback?.(effectsIdle);
            effectsIdle = 0;
        }
        function syncBackground() {
            if (artworkVisible && !halo) {
                halo = document.createElement('div');halo.className='artwork-cover-halo';halo.setAttribute('aria-hidden','true');host.prepend(halo);
                fitHalo();
            }
            if (halo) halo.hidden=!artworkVisible;
            effects?.setVisible(artworkVisible);
            effects?.setRunning(canRunEffects());
            if (artworkVisible) fitHalo();
            if (!canRunEffects()) cancelEffectsStart();
            else if (!effects && !effectsTimer && !effectsIdle) {
                // Paint the controls and finish opening before compiling GL.
                effectsTimer = setTimeout(() => {
                    effectsTimer = 0;
                    const start = () => {
                        effectsIdle = 0;
                        if (!canRunEffects()) return;
                        effects = window.createArtworkEffects?.({ card:host.closest('#overview-music'),host,halo });
                        effects?.setVisible(true); effects?.setRunning(true);
                    };
                    if (!window.MeowMotionProfile?.lite && window.requestIdleCallback) effectsIdle = window.requestIdleCallback(start, { timeout: 800 });
                    else start();
                }, window.MeowMotionProfile?.lite ? 0 : 600);
            }
        }
        function volumeLabel() {
            if (!volumeButton || !volumeInput) return;
            const percent = `${Math.round(Number(volumeInput.value) * 100)}%`;
            volumeButton.querySelector('span').textContent = percent;
            const label = `${document.documentElement.lang.startsWith('en') ? 'Volume' : 'Âm lượng'}: ${percent}`;
            volumeButton.setAttribute('aria-label', label); volumeButton.title = label;
        }
        function setVolumeOpen(value, focus = false) {
            if (!volumePanel || !volumeButton) return;
            volumeOpen = volumeCompact && value;
            const below = volumeOpen && transport.getBoundingClientRect().top < volumePanel.offsetHeight + 16;
            transport.classList.toggle('volume-opens-below', below);
            transport.classList.toggle('volume-is-open', volumeOpen);
            volumeButton.setAttribute('aria-expanded', String(volumeOpen));
            volumePanel.inert = volumeCompact && !volumeOpen;
            volumePanel.setAttribute('aria-hidden', String(volumePanel.inert));
            if (focus && volumeCompact) (volumeOpen ? volumeInput : volumeButton)?.focus({ preventScroll: true });
        }
        function sync() {
            // Keep the one player in the deck while Profile is frontmost, so a
            // drag can reveal it without recreating media or moving live nodes.
            const inline = document.documentElement.dataset.profileView === 'overview' && !consoleOpen;
            const inlineVisible = inline && (document.documentElement.dataset.overviewMusic !== 'hidden' || document.documentElement.dataset.cardPreview === 'music');
            const destination = inline ? host : panel;
            if (!inline && nodes[0]?.parentNode === host && host.offsetHeight) host.style.minHeight = `${host.offsetHeight}px`;
            for (const node of nodes) if (node.parentNode !== destination) {
                if (inline) host.append(node); else panel.insertBefore(node, marker);
            }
            if (inline) host.style.minHeight = '';
            const spectrum = nodes.find(node => node.id === 'music-visualizer');
            const layout = inline && document.documentElement.dataset.musicLayout === 'album' ? 'split' : 'bars';
            artworkVisible = inlineVisible && layout === 'split'; syncBackground();
            volumeCompact = layout === 'split';
            setVolumeOpen(false); volumeLabel();
            if (spectrum && spectrum.dataset.layout !== layout) {
                spectrum.dataset.layout = layout;
                spectrum.dispatchEvent(new Event('bio:musiclayoutchange'));
            }
            host.closest('#overview-music').inert = !inlineVisible || host.closest('#overview-music').hidden;
            const nextVisible = inlineVisible || consoleOpen;
            if (nextVisible !== visible) { visible = nextVisible; onVisible(visible); }
            instrumentalScene?.setEnabled(artworkVisible && artworkInView);
            document.dispatchEvent(new CustomEvent('bio:musicpresentationchange', { detail: { visible: nextVisible } }));
        }
        const size = new ResizeObserver(() => {
            if (host.clientWidth && Math.abs(host.clientWidth - inlineWidth) > 1) {
                inlineWidth = host.clientWidth; host.style.minHeight = '';
            }
            fitHalo();
        });
        size.observe(host);
        if (cover) size.observe(cover);
        const backgroundView = new IntersectionObserver(entries => {
            artworkInView = entries.some(entry => entry.isIntersecting); syncBackground(); instrumentalScene?.setEnabled(artworkVisible && artworkInView);
        });
        backgroundView.observe(host.closest('#overview-music'));
        document.addEventListener('visibilitychange', syncBackground, { signal: events.signal });
        document.addEventListener('bio:motionprofilechange', () => { cancelEffectsStart(); effects?.dispose(); effects = null; syncBackground(); }, { signal: events.signal });
        audio?.addEventListener('loadeddata', syncBackground, { signal: events.signal });
        audio?.addEventListener('error', syncBackground, { signal: events.signal });
        document.addEventListener('bio:contentchange', fitHalo, { signal: events.signal });
        reduced.addEventListener('change', syncBackground, { signal: events.signal });
        window.addEventListener('pagehide', () => effects?.setRunning(false), { signal: events.signal });
        window.addEventListener('pageshow', syncBackground, { signal: events.signal });
        document.addEventListener('bio:profileviewchange', sync, { signal: events.signal });
        document.addEventListener('bio:cardpreviewchange', sync, { signal: events.signal });
        volumeButton?.addEventListener('click', () => setVolumeOpen(!volumeOpen, true), { signal: events.signal });
        volumeInput?.addEventListener('input', volumeLabel, { signal: events.signal });
        document.addEventListener('bio:languagechange', volumeLabel, { signal: events.signal });
        document.addEventListener('pointerdown', event => {
            if (volumeOpen && !volumePanel.contains(event.target) && !volumeButton.contains(event.target)) setVolumeOpen(false);
        }, { capture: true, signal: events.signal });
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && volumeOpen) {
                event.preventDefault(); event.stopPropagation(); setVolumeOpen(false, true);
            }
        }, { capture: true, signal: events.signal });
        transport?.addEventListener('focusout', () => queueMicrotask(() => {
            if (!events.signal.aborted && volumeOpen && !transport.contains(document.activeElement)) setVolumeOpen(false);
        }), { signal: events.signal });
        window.addEventListener('pageshow', sync, { signal: events.signal });
        sync();
        instrumentalScene = window.createInstrumentalScene?.({ audio, host, card: host.closest('#overview-music'), cover,
            getHalo: () => halo, getEffects: () => effects });
        instrumentalScene?.setEnabled(artworkVisible && artworkInView);
        return {
            setConsoleOpen(value) { consoleOpen = value; sync(); },
            dispose() { disposed = true; instrumentalScene?.dispose(); cancelEffectsStart(); events.abort(); size.disconnect(); backgroundView.disconnect(); effects?.dispose();halo?.remove(); ['--artwork-cover-size', '--artwork-network-size', '--artwork-art-height'].forEach(name => host.style.removeProperty(name)); volumeCompact = false; setVolumeOpen(false); for (const node of nodes) panel.insertBefore(node, marker); host.style.minHeight = ''; marker.remove(); }
        };
    };
})();
