/* Shared title wrapping for the Bio player and its owner preview. */
(() => {
    function groupWords(value) {
        const words = String(value || '').trim().split(/\s+/u).filter(Boolean);
        const groups = [], pending = [];
        const isWord = word => /[\p{L}\p{N}]/u.test(word);
        let remaining = words.filter(isWord).length, count = 0;
        for (const word of words) {
            pending.push(word);
            if (isWord(word)) { count++; remaining--; }
            if (count >= 2 && remaining !== 1) { groups.push(pending.join(' ')); pending.length = 0; count = 0; }
        }
        if (pending.length) {
            if (groups.length) groups[groups.length - 1] += ' ' + pending.join(' ');
            else groups.push(pending.join(' '));
        }
        return groups;
    }
    function create(element, { getSize = () => 18 } = {}) {
        if (!element) return null;
        let text = '', phrases = [], cache = '', disposed = false, resizeFrame = 0;
        function update(force = false) {
            if (disposed || !element.clientWidth || !phrases.length) return;
            const base = Math.max(12, Math.min(32, Number(getSize()) || 18));
            const style = getComputedStyle(element);
            const available = Math.max(1, element.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0));
            const key = `${text}/${available}/${base}/${style.fontFamily}`;
            if (!force && key === cache) return;
            cache = key;
            const length = [...text].length;
            const density = length <= 18 ? 'short' : length > 44 ? 'long' : 'normal';
            const target = Math.min(36, Math.max(12, base * (density === 'short' ? 1.18 : length > 70 ? .8 : density === 'long' ? .9 : 1)));
            element.dataset.titleDensity = density;
            element.style.fontSize = `${target}px`;
            const widths = phrases.map(span => Math.max(span.offsetWidth, span.scrollWidth));
            let scale = Math.min(1, available / Math.max(1, ...widths));
            const rows = ratio => {
                let lines = 1, width = 0;
                for (const value of widths) {
                    const next = value * ratio + (width ? target * .35 * ratio : 0);
                    if (width && width + next > available) { lines++; width = value * ratio; }
                    else width += next;
                }
                return lines;
            };
            while (rows(scale) > 3 && target * scale > 10) scale *= .95;
            element.style.fontSize = `${Math.max(10, Math.floor(target * scale * 100) / 100)}px`;
            // Confirm real font spacing after layout, including Vietnamese glyphs.
            for (let attempt = 0; attempt < 4 && new Set(phrases.map(span => span.offsetTop)).size > 3; attempt++) {
                const size = parseFloat(element.style.fontSize);
                if (size <= 10) break;
                element.style.fontSize = `${Math.max(10, Math.floor(size * .95 * 100) / 100)}px`;
            }
        }
        // Fitting changes this element's own height. Leave the observer delivery
        // before writing font size, so WebKit does not enter a resize loop.
        const observer = new ResizeObserver(() => {
            if (!resizeFrame) resizeFrame = requestAnimationFrame(() => { resizeFrame = 0; update(); });
        }); observer.observe(element);
        const refresh = () => update(true);
        document.addEventListener('bio:appearancechange', refresh);
        document.fonts?.addEventListener('loadingdone', refresh);
        function set(value) {
            text = String(value || '').trim().replace(/\s+/gu, ' ');
            element.title = text; element.setAttribute('aria-label', text);
            // A short name is one phrase: fit its entire width before wrapping.
            const groups = [...text].length <= 18 && text ? [text] : groupWords(text);
            phrases = groups.map(phrase => { const span = document.createElement('span'); span.className = 'music-title-phrase'; span.textContent = phrase; return span; });
            element.replaceChildren(...phrases.flatMap((span, index) => index ? [document.createTextNode(' '), span] : [span]));
            cache = ''; update();
        }
        element.classList.add('music-title-balanced'); set(element.textContent);
        document.fonts?.ready.then(() => update(true));
        return { set, update: refresh, dispose() { disposed = true; cancelAnimationFrame(resizeFrame); observer.disconnect(); document.removeEventListener('bio:appearancechange', refresh); document.fonts?.removeEventListener('loadingdone', refresh); } };
    }
    window.MeowMusicTitle = { groupWords, create };
})();
