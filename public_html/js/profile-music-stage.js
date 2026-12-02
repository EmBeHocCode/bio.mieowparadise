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
        let artworkBackground = null, artworkVisible = false, artworkInView = true;
        const cover = panel.querySelector('.music-cover');
        const mediaLayers = [];
        function videoFor(name, className) {
            const video = document.createElement('video'); video.className = className;
            video.muted = video.defaultMuted = true; video.loop = true;
            video.playsInline = true; video.preload = 'none'; video.disablePictureInPicture = true;
            video.setAttribute('aria-hidden', 'true');
            video.poster = new URL(`./assets/musiceffect/${name}-poster.jpg`, document.baseURI).href;
            video.src = new URL(`./assets/musiceffect/${name}.mp4`, document.baseURI).href;
            return video;
        }
        function addLayer(name, className, parent, tint = true) {
            const surface = document.createElement('div'); surface.className = className;
            surface.setAttribute('aria-hidden', 'true');
            const video = videoFor(name, tint ? 'artwork-reactive-video' : 'artwork-water-video');
            surface.append(video); parent.prepend(surface); mediaLayers.push({ surface, video });
        }
        function fitHalo() {
            if (!cover?.clientWidth) return;
            const coverSize = cover.clientWidth;
            const area = host.querySelector('.artwork-cover-halo');
            const maxScale = 1 + Math.max(0, window.MeowLiveContent?.config?.appearance?.coverPulsePercent ?? 5) / 100;
            const room = ((area?.clientWidth || host.clientWidth) - 24) / maxScale;
            const size = Math.max(coverSize, Math.min(coverSize * 1.45, room));
            host.style.setProperty('--artwork-cover-size', `${coverSize}px`);
            host.style.setProperty('--artwork-network-size', `${size}px`);
            // Reserve space for the ENTIRE animation at the cover's maximum beat scale.
            host.style.setProperty('--artwork-art-height', `${Math.ceil(size * maxScale + 24)}px`);
        }
        function syncBackground() {
            if (artworkVisible && !artworkBackground) {
                const card = host.closest('#overview-music');
                artworkBackground = videoFor('bg-fx', 'overview-artwork-background artwork-reactive-video');
                card.prepend(artworkBackground);
                mediaLayers.push({ surface: artworkBackground, video: artworkBackground });
                addLayer('nebula-fx', 'overview-artwork-nebula', card);
                addLayer('network-fx', 'artwork-cover-halo', host);
                addLayer('water-surface-natural', 'overview-artwork-water', card, false);
                fitHalo();
            }
            for (const { surface, video } of mediaLayers) {
                surface.hidden = !artworkVisible;
                if (artworkVisible && artworkInView && !document.hidden && !reduced.matches) void video.play().catch(() => {});
                else video.pause();
            }
            if (artworkVisible) fitHalo();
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
            const inline = document.documentElement.dataset.profileView === 'overview' &&
                document.documentElement.dataset.overviewMusic !== 'hidden' && !consoleOpen;
            const destination = inline ? host : panel;
            if (!inline && nodes[0]?.parentNode === host && host.offsetHeight) host.style.minHeight = `${host.offsetHeight}px`;
            for (const node of nodes) if (node.parentNode !== destination) {
                if (inline) host.append(node); else panel.insertBefore(node, marker);
            }
            if (inline) host.style.minHeight = '';
            const spectrum = nodes.find(node => node.id === 'music-visualizer');
            const layout = inline && document.documentElement.dataset.musicLayout === 'album' ? 'split' : 'bars';
            artworkVisible = layout === 'split'; syncBackground();
            volumeCompact = layout === 'split';
            setVolumeOpen(false); volumeLabel();
            if (spectrum && spectrum.dataset.layout !== layout) {
                spectrum.dataset.layout = layout;
                spectrum.dispatchEvent(new Event('bio:musiclayoutchange'));
            }
            host.closest('#overview-music').inert = !inline;
            const nextVisible = inline || consoleOpen;
            if (nextVisible !== visible) { visible = nextVisible; onVisible(visible); }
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
            artworkInView = entries.some(entry => entry.isIntersecting); syncBackground();
        });
        backgroundView.observe(host.closest('#overview-music'));
        document.addEventListener('visibilitychange', syncBackground, { signal: events.signal });
        document.addEventListener('bio:contentchange', fitHalo, { signal: events.signal });
        reduced.addEventListener('change', syncBackground, { signal: events.signal });
        window.addEventListener('pagehide', () => mediaLayers.forEach(({ video }) => video.pause()), { signal: events.signal });
        window.addEventListener('pageshow', syncBackground, { signal: events.signal });
        document.addEventListener('bio:profileviewchange', sync, { signal: events.signal });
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
        return {
            setConsoleOpen(value) { consoleOpen = value; sync(); },
            dispose() { events.abort(); size.disconnect(); backgroundView.disconnect(); mediaLayers.forEach(({ surface, video }) => { video.pause(); surface.remove(); }); ['--artwork-cover-size', '--artwork-network-size', '--artwork-art-height'].forEach(name => host.style.removeProperty(name)); volumeCompact = false; setVolumeOpen(false); for (const node of nodes) panel.insertBefore(node, marker); host.style.minHeight = ''; marker.remove(); }
        };
    };
})();
