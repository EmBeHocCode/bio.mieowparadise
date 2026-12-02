/* Two stable random covers per track; reuse starts only after the image bag runs out. */
(() => {
    const SWAP_SECONDS = 10;
    const TRANSITION_MS = 950;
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

    window.createMusicCoverController = (image, { audio = null } = {}) => {
        if (!image) return null;
        const frame = image.parentElement;
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
        let displayedCover = null, outgoing = null, animations = [];
        let generation = 0, desiredSource = '', pageAway = false;
        const loaded = new Map();
        const decodedSizes = new Map();
        function fitImage(node, cover) {
            const decoded = decodedSizes.get(cover?.src);
            const naturalWidth = decoded?.width || node.naturalWidth;
            const naturalHeight = decoded?.height || node.naturalHeight;
            if (!frame || !naturalWidth || !naturalHeight || !frame.clientWidth || !frame.clientHeight) return;
            const fitMode = cover?.fit === 'contain' ? 'contain' : 'cover';
            const zoom = Math.max(.5, Math.min(3, Number(cover?.scale) || 1));
            // Fill small images too; preserve aspect ratio and clip inside the frame.
            const factor = fitMode === 'contain' ? Math.min : Math.max;
            const scale = factor(frame.clientWidth / naturalWidth, frame.clientHeight / naturalHeight) * zoom;
            const dpr = window.devicePixelRatio || 1;
            node.style.setProperty('--cover-image-width', `${Math.floor(naturalWidth * scale * dpr) / dpr}px`);
            node.style.setProperty('--cover-image-height', `${Math.floor(naturalHeight * scale * dpr) / dpr}px`);
            const g = window.MeowImageFraming?.geometry(naturalWidth, naturalHeight, frame.clientWidth, frame.clientHeight, { fit: fitMode, scale: zoom, x: cover?.x || 0, y: cover?.y || 0 });
            node.style.setProperty('--cover-image-x', `${g?.x || 0}px`);
            node.style.setProperty('--cover-image-y', `${g?.y || 0}px`);
        }
        function fitCover() {
            fitImage(image, displayedCover);
            if (outgoing) fitImage(outgoing.node, outgoing.cover);
        }
        function finishTransition() {
            animations.forEach(animation => animation.cancel()); animations = [];
            outgoing?.node.remove(); outgoing = null;
        }
        function preload(source) {
            if (!window.Image) return Promise.resolve(true);
            if (!loaded.has(source)) loaded.set(source, new Promise(resolve => {
                const probe = new window.Image(); probe.decoding = 'async';
                probe.onload = async () => {
                    try { await probe.decode?.(); } catch {}
                    if (!disposed) decodedSizes.set(source, { width: probe.naturalWidth, height: probe.naturalHeight });
                    resolve(true);
                };
                probe.onerror = () => resolve(false);
                probe.src = source;
            }));
            return loaded.get(source);
        }
        function show(cover) {
            const source = cover?.src || placeholder;
            image.alt = `Ảnh bìa: ${current.title}`;
            if (image.src === source) {
                const changed = displayedCover !== cover;
                if (desiredSource !== source) generation++;
                displayedCover = cover; desiredSource = source;
                if (changed) fitCover();
                return;
            }
            if (desiredSource === source) return;
            desiredSource = source;
            const token = ++generation;
            const swap = (decodedImage = null) => {
                if (disposed || token !== generation || !current) return;
                finishTransition();
                if (displayedCover && !reduced?.matches && !document.hidden && !pageAway && image.complete && image.naturalWidth && image.cloneNode && image.animate) {
                    const node = decodedImage ? image : image.cloneNode(false);
                    node.removeAttribute('id'); node.alt = ''; node.setAttribute('aria-hidden', 'true');
                    node.classList.add('music-cover-outgoing');
                    outgoing = { node, cover: displayedCover }; frame.appendChild(node);
                }
                if (decodedImage) {
                    const previous = image;
                    previous.removeEventListener('load', fitCover);
                    previous.removeEventListener('error', onError);
                    image = decodedImage;
                    image.classList.remove('music-cover-outgoing');
                    image.removeAttribute('aria-hidden');
                    image.alt = `Ảnh bìa: ${current.title}`;
                    image.addEventListener('load', fitCover);
                    image.addEventListener('error', onError);
                    if (outgoing?.node === previous) frame.appendChild(image);
                    else previous.replaceWith(image);
                } else image.src = source;
                displayedCover = cover; fitCover();
                if (!outgoing) return;
                const options = { duration: TRANSITION_MS, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' };
                // Keep each image's crop anchored while blending different aspect ratios.
                const fade = outgoing.node.animate([{ opacity: 1, filter: 'blur(0px)' }, { opacity: 0, filter: 'blur(2px)' }], options);
                const reveal = image.animate([{ filter: 'blur(2px)' }, { filter: 'blur(0px)' }], options);
                const transition = outgoing;
                animations = [fade, reveal];
                Promise.all(animations.map(a => a.finished.catch(() => {}))).then(() => { if (outgoing === transition) finishTransition(); });
            };
            if (!window.Image || source === placeholder) swap();
            else void preload(source).then(async ok => {
                if (!ok) { rejectSource(source); return; }
                if (disposed || token !== generation || !current) return;
                // Decode the incoming DOM node while detached. The old pixels
                // never share the incoming crop, including during slow loads.
                let next = null;
                if (image.cloneNode && image.decode) {
                    next = image.cloneNode(false); next.src = source;
                    try { await next.decode(); } catch { rejectSource(source); return; }
                }
                swap(next);
            });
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

        function take(excluded) {
            let index = bag.length - 1;
            while (index >= 0 && excluded.has(bag[index].file)) index--;
            if (index < 0) {
                bag = shuffle(files.filter(file => !excluded.has(file.file)));
                // Do not repeat the last cover immediately across bag boundaries.
                if (bag.length > 1 && bag[bag.length - 1].file === last) {
                    [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
                }
                index = bag.length - 1;
            }
            const cover = index < 0 ? null : bag.splice(index, 1)[0];
            if (!cover) return null;
            last = cover.file;
            return cover;
        }

        function pick(key) {
            if (!files.length) return [];
            const pair = assignments.get(key) || [];
            while (pair.length < Math.min(2, files.length)) {
                const cover = take(new Set(pair.map(file => file.file)));
                if (!cover) break;
                pair.push(cover);
            }
            assignments.set(key, pair);
            return pair;
        }

        function paint(time = audio?.currentTime || 0) {
            if (!current || disposed) return;
            // Audio gets the first network/decoder budget, ahead of two photos.
            if (audio && typeof audio.readyState === 'number' && audio.readyState < 2 && !audio.error) return;
            const pair = pick(current.id);
            const slot = Math.floor(Math.max(0, time) / SWAP_SECONDS) % (pair.length || 1);
            show(pair[slot]);
            pair.forEach(cover => { void preload(cover.src).then(ok => { if (!ok) rejectSource(cover.src); }); });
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
                    assignments.forEach((pair, key) => {
                        assignments.set(key, pair.map(file => byName.get(file.file)).filter(Boolean));
                    });
                    const assignedNames = new Set([...assignments.values()].flat().map(file => file.file));
                    bag = shuffle(files.filter(file => !assignedNames.has(file.file)));
                    // If extra pictures arrive after a shortage, retire duplicate
                    // assignments as spare images become available. Keep unique ones.
                    let spares = bag.length;
                    const seen = new Set();
                    assignments.forEach((pair, key) => {
                        assignments.set(key, pair.filter(file => {
                            if (seen.has(file.file) && spares > 0) { spares--; return false; }
                            seen.add(file.file); return true;
                        }));
                    });
                } else {
                    // Keep track assignments while refreshing changed image contents.
                    const byName = new Map(next.map(file => [file.file, file]));
                    files = next;
                    bag = bag.map(file => byName.get(file.file)).filter(Boolean);
                    assignments.forEach((pair, key) => assignments.set(key, pair.map(file => byName.get(file.file)).filter(Boolean)));
                }
                paint();
        }
        const refreshManaged = () => refresh(true);

        function rejectSource(source) {
            if (disposed || source === placeholder || failed.has(source)) return;
            failed.add(source);
            files = files.filter(file => file.src !== source);
            bag = bag.filter(file => file.src !== source);
            assignments.forEach((pair, key) => assignments.set(key, pair.filter(file => file.src !== source)));
            if (desiredSource === source) { desiredSource = ''; generation++; }
            paint();
        }
        const onError = () => rejectSource(image.src);
        const onTime = () => paint();
        const onVisibility = () => { if (document.hidden) finishTransition(); else paint(); };
        const onPageHide = () => { pageAway = true; request?.abort(); finishTransition(); };
        const onPageShow = event => { pageAway = false; if (event.persisted) refresh(true); paint(); };
        image.addEventListener('error', onError);
        audio?.addEventListener('timeupdate', onTime);
        audio?.addEventListener('loadeddata', onTime);
        audio?.addEventListener('error', onTime);
        audio?.addEventListener('seeked', onTime);
        audio?.addEventListener('emptied', onTime);
        reduced?.addEventListener('change', finishTransition);
        document.addEventListener('visibilitychange', onVisibility);
        document.addEventListener('bio:coverschange', refreshManaged);
        window.addEventListener('pagehide', onPageHide);
        window.addEventListener('pageshow', onPageShow);
        refresh(true);
        return {
            clearTrack(title = '') {
                current = null;
                generation++; desiredSource = ''; finishTransition(); displayedCover = null;
                image.alt = title;
                image.src = placeholder;
                fitCover();
            },
            setTrack(id, title) {
                const changed = current?.id !== id;
                current = { id, title };
                if (files.length || signature) paint(changed ? 0 : audio?.currentTime || 0);
                else image.alt = `Ảnh bìa: ${title}`;
                refresh();
            },
            dispose() {
                disposed = true; request?.abort();
                generation++; finishTransition(); loaded.clear(); decodedSizes.clear();
                fitObserver?.disconnect();
                image.removeEventListener('load', fitCover);
                window.removeEventListener('resize', fitCover);
                image.removeEventListener('error', onError);
                audio?.removeEventListener('timeupdate', onTime);
                audio?.removeEventListener('loadeddata', onTime);
                audio?.removeEventListener('error', onTime);
                audio?.removeEventListener('seeked', onTime);
                audio?.removeEventListener('emptied', onTime);
                reduced?.removeEventListener('change', finishTransition);
                document.removeEventListener('visibilitychange', onVisibility);
                document.removeEventListener('bio:coverschange', refreshManaged);
                window.removeEventListener('pagehide', onPageHide);
                window.removeEventListener('pageshow', onPageShow);
            }
        };
    };
})();
