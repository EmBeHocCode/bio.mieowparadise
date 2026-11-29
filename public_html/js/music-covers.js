/* Folder-driven covers; unique per track until the available image bag is used. */
(() => {
    const extensions = /\.(png|jpe?g|webp|gif|avif)$/i;
    const folder = new URL('./assets/cover-png/', document.baseURI);
    const catalog = new URL('catalog.json', folder);
    const placeholder = new URL('./assets/music/cover-placeholder.svg', document.baseURI).href;
    const shuffle = (items) => {
        const copy = [...items];
        for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
    };

    window.createMusicCoverController = (image) => {
        if (!image) return null;
        const frame = image.parentElement;
        let fitMode = 'cover', zoom = 1, panX = 0, panY = 0;
        function fitCover() {
            if (!frame || !image.naturalWidth || !frame.clientWidth || !frame.clientHeight) return;
            // Fill small images too; preserve aspect ratio and clip inside the frame.
            const factor = fitMode === 'contain' ? Math.min : Math.max;
            const scale = factor(frame.clientWidth / image.naturalWidth, frame.clientHeight / image.naturalHeight) * zoom;
            const dpr = window.devicePixelRatio || 1;
            image.style.setProperty('--cover-image-width', `${Math.floor(image.naturalWidth * scale * dpr) / dpr}px`);
            image.style.setProperty('--cover-image-height', `${Math.floor(image.naturalHeight * scale * dpr) / dpr}px`);
            const g = window.MeowImageFraming?.geometry(image.naturalWidth, image.naturalHeight, frame.clientWidth, frame.clientHeight, { fit: fitMode, scale: zoom, x: panX, y: panY });
            image.style.setProperty('--cover-image-x', `${g?.x || 0}px`);
            image.style.setProperty('--cover-image-y', `${g?.y || 0}px`);
        }
        const fitObserver = frame && window.ResizeObserver ? new ResizeObserver(fitCover) : null;
        fitObserver?.observe(frame);
        image.addEventListener('load', fitCover);
        window.addEventListener('resize', fitCover);
        fitCover();
        const assignments = new Map();
        const failed = new Set();
        let files = [], bag = [], last = null, current = null;
        let signature = '', lastFetch = 0, request = null, disposed = false;

        function pick(key) {
            if (assignments.has(key)) return assignments.get(key);
            if (!files.length) return null;
            if (!bag.length) {
                bag = shuffle(files);
                // Do not repeat the last cover immediately across bag boundaries.
                if (bag.length > 1 && bag[bag.length - 1].file === last) {
                    [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
                }
            }
            const cover = bag.pop();
            assignments.set(key, cover);
            last = cover.file;
            return cover;
        }

        function paint() {
            if (!current || disposed) return;
            const cover = pick(current.id);
            fitMode = cover?.fit === 'contain' ? 'contain' : 'cover';
            zoom = Math.max(.5, Math.min(3, Number(cover?.scale) || 1));
            panX = cover?.x || 0; panY = cover?.y || 0;
            const source = cover ? cover.src : placeholder;
            image.alt = `Ảnh bìa: ${current.title}`;
            if (image.src !== source) image.src = source;
            fitCover();
        }

        async function readCatalog(response) {
            if (!response.ok) throw new Error('Cover catalog unavailable');
            if ((response.headers.get('Content-Type') || '').includes('application/json')) {
                const data = await response.json();
                return Array.isArray(data.images) ? data.images : [];
            }
            // Python's local preview exposes a directory listing instead of PHP.
            // Only same-folder image links are accepted; remote/parent links fail.
            const page = new DOMParser().parseFromString(await response.text(), 'text/html');
            return [...page.querySelectorAll('a[href]')].flatMap(link => {
                try {
                    const url = new URL(link.getAttribute('href'), folder);
                    if (url.origin !== folder.origin || !url.pathname.startsWith(folder.pathname)) return [];
                    const name = decodeURIComponent(url.pathname.slice(folder.pathname.length));
                    return [{ file: name, version: String(lastFetch) }];
                } catch { return []; }
            });
        }

        async function refresh(force = false) {
            const managed = window.MeowLiveContent?.config?.covers;
            if (managed) { applyCatalog(managed.map(c => ({ file: c.id, src: new URL(c.url, document.baseURI).href, fit: c.fit, scale: c.scale, x: c.x, y: c.y }))); return; }
            if (disposed || request || (!force && Date.now() - lastFetch < 30000)) return;
            lastFetch = Date.now();
            const controller = new AbortController();
            request = controller;
            const timeout = setTimeout(() => controller.abort(), 8000);
            try {
                let response = await fetch(catalog.href, { cache: 'no-cache', signal: controller.signal });
                // Keep PHP/directory-listing previews compatible outside Pages.
                if (!response.ok) {
                    response = await fetch(folder.href, { cache: 'no-store', signal: controller.signal });
                }
                const entries = await readCatalog(response);
                if (disposed || controller.signal.aborted) return;
                if (window.MeowLiveContent?.config) { refreshManaged(); return; }
                const unique = new Map();
                entries.forEach(entry => {
                    const name = entry && entry.file;
                    if (typeof name !== 'string' || name.startsWith('.') || /[\\/]/.test(name) || !extensions.test(name)) return;
                    const src = new URL(encodeURIComponent(name), folder);
                    src.searchParams.set('v', String(entry.version || '1'));
                    if (!failed.has(src.href)) unique.set(name, { file: name, src: src.href });
                });
                applyCatalog([...unique.values()].sort((a, b) => a.file.localeCompare(b.file)));
            } catch {
                // Keep the current artwork if the host is temporarily unavailable.
            } finally {
                clearTimeout(timeout);
                if (request === controller) request = null;
            }
        }

        function applyCatalog(next) {
                next = next.filter(file => !failed.has(file.src));
                // Local listing timestamps are cache versions, not catalog changes.
                const nextSignature = next.map(file => file.file + ':' + file.src).join('\n');
                if (nextSignature !== signature) {
                    signature = nextSignature;
                    files = next;
                    const byName = new Map(next.map(file => [file.file, file]));
                    assignments.forEach((file, key) => {
                        if (byName.has(file.file)) assignments.set(key, byName.get(file.file));
                        else assignments.delete(key);
                    });
                    const assignedNames = new Set([...assignments.values()].map(file => file.file));
                    bag = shuffle(files.filter(file => !assignedNames.has(file.file)));
                    // If extra pictures arrive after a shortage, retire duplicate
                    // assignments as spare images become available. Keep unique ones.
                    let spares = bag.length;
                    const seen = new Set();
                    assignments.forEach((file, key) => {
                        if (seen.has(file.file) && spares > 0) { assignments.delete(key); spares--; }
                        else seen.add(file.file);
                    });
                } else {
                    // Keep track assignments while refreshing changed image contents.
                    const byName = new Map(next.map(file => [file.file, file]));
                    files = next;
                    bag = bag.map(file => byName.get(file.file)).filter(Boolean);
                    assignments.forEach((file, key) => assignments.set(key, byName.get(file.file)));
                }
                paint();
        }
        const refreshManaged = () => refresh(true);

        function onError() {
            if (disposed || image.src === placeholder) return;
            const source = image.src;
            failed.add(source);
            files = files.filter(file => file.src !== source);
            bag = bag.filter(file => file.src !== source);
            assignments.forEach((file, key) => { if (file.src === source) assignments.delete(key); });
            paint();
        }
        const onPageHide = () => request?.abort();
        const onPageShow = event => { if (event.persisted) refresh(true); };
        image.addEventListener('error', onError);
        document.addEventListener('bio:coverschange', refreshManaged);
        window.addEventListener('pagehide', onPageHide);
        window.addEventListener('pageshow', onPageShow);
        refresh(true);
        return {
            clearTrack(title = '') {
                current = null;
                fitMode = 'cover'; zoom = 1; panX = panY = 0;
                image.alt = title;
                image.src = placeholder;
                fitCover();
            },
            setTrack(id, title) {
                current = { id, title };
                if (files.length || signature) paint();
                else image.alt = `Ảnh bìa: ${title}`;
                refresh();
            },
            dispose() {
                disposed = true; request?.abort();
                fitObserver?.disconnect();
                image.removeEventListener('load', fitCover);
                window.removeEventListener('resize', fitCover);
                image.removeEventListener('error', onError);
                document.removeEventListener('bio:coverschange', refreshManaged);
                window.removeEventListener('pagehide', onPageHide);
                window.removeEventListener('pageshow', onPageShow);
            }
        };
    };
})();
