/* Move the original player nodes; keep one audio, cover assignment, lyrics and analyser. */
(() => {
    window.createProfileMusicStage = ({ panel, onVisible }) => {
        const host = document.getElementById('overview-music-slot');
        if (!host || !panel) return null;
        const nodes = [panel.querySelector('.music-player-top'), panel.querySelector('#music-visualizer'), panel.querySelector('#music-lyrics')].filter(Boolean);
        const marker = document.createComment('shared music presentation'); panel.insertBefore(marker, panel.querySelector('.music-extras'));
        const events = new AbortController();
        let consoleOpen = false, visible = null, inlineWidth = 0;
        function sync() {
            const inline = document.documentElement.dataset.profileView === 'overview' &&
                document.documentElement.dataset.overviewMusic !== 'hidden' && !consoleOpen;
            const destination = inline ? host : panel;
            if (!inline && nodes[0]?.parentNode === host && host.offsetHeight) host.style.minHeight = `${host.offsetHeight}px`;
            for (const node of nodes) if (node.parentNode !== destination) {
                if (inline) host.append(node); else panel.insertBefore(node, marker);
            }
            const spectrum = nodes.find(node => node.id === 'music-visualizer');
            const layout = inline && document.documentElement.dataset.musicLayout === 'album' ? 'split' : 'bars';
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
        });
        size.observe(host);
        document.addEventListener('bio:profileviewchange', sync, { signal: events.signal });
        window.addEventListener('pageshow', sync, { signal: events.signal });
        sync();
        return {
            setConsoleOpen(value) { consoleOpen = value; sync(); },
            dispose() { events.abort(); size.disconnect(); for (const node of nodes) panel.insertBefore(node, marker); host.style.minHeight = ''; marker.remove(); }
        };
    };
})();
