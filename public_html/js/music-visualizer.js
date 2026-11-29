/* Real MP3 spectrum, using the player's existing audio graph. No simulated bars. */
(() => {
    window.createMusicVisualizer = ({ audio, panel, canvas, getAudioGraph }) => {
        if (!audio || !panel || !canvas) return null;
        const paint = canvas.getContext('2d');
        if (!paint || !(window.AudioContext || window.webkitAudioContext)) {
            canvas.hidden = true;
            return null;
        }

        const events = new AbortController();
        const on = (node, name, callback) => node.addEventListener(name, callback, { signal: events.signal });
        const reduced = matchMedia('(prefers-reduced-motion: reduce)');
        let analyser = null, source = null, context = null, gain = null, pending = null;
        let bins = null, levels = new Float32Array(48), bands = [];
        let width = 1, height = 52, color = '#ff0066';
        let open = false, inView = true, disposed = false, raf = 0, last = 0;
        const visible = () => !disposed && open && inView && !document.hidden;
        const audible = () => !audio.paused && !audio.ended && !audio.seeking &&
            !audio.muted && audio.volume > 0 && (!gain || gain.gain.value > 0) && audio.readyState >= 2;

        function cancelFrame() { cancelAnimationFrame(raf); raf = 0; last = 0; }

        function draw() {
            paint.clearRect(0, 0, width, height);
            const step = width / levels.length;
            const barWidth = Math.max(2, step * .56);
            paint.fillStyle = color;
            paint.shadowColor = color;
            paint.shadowBlur = 5;
            for (let i = 0; i < levels.length; i++) {
                const level = levels[i];
                const barHeight = 2 + level * (height - 9);
                const x = step * i + (step - barWidth) / 2;
                paint.globalAlpha = .22 + level * .72;
                paint.beginPath();
                paint.roundRect(x, height - 3 - barHeight, barWidth, barHeight, Math.min(2, barWidth / 2));
                paint.fill();
            }
            paint.globalAlpha = 1;
            paint.shadowBlur = 0;
        }

        function rest(state = 'idle') {
            cancelFrame(); levels.fill(0);
            canvas.dataset.state = state;
            draw();
        }

        function resize() {
            width = Math.max(1, canvas.clientWidth);
            height = Math.max(1, canvas.clientHeight);
            const count = width < 420 ? 32 : 48;
            if (levels.length !== count) levels = new Float32Array(count);
            const ratio = Math.min(2, window.devicePixelRatio || 1);
            canvas.width = Math.round(width * ratio);
            canvas.height = Math.round(height * ratio);
            paint.setTransform(ratio, 0, 0, ratio, 0, 0);
            if (analyser) {
                const hzPerBin = context.sampleRate / analyser.fftSize;
                const top = Math.min(14000, context.sampleRate / 2);
                bands = Array.from({ length: count }, (_, i) => {
                    const start = Math.max(1, Math.floor(40 * (top / 40) ** (i / count) / hzPerBin));
                    const end = Math.min(bins.length, Math.max(start + 1, Math.ceil(40 * (top / 40) ** ((i + 1) / count) / hzPerBin)));
                    return [start, end];
                });
            }
            draw();
        }

        function frame(now) {
            raf = 0;
            if (!visible() || reduced.matches || !analyser || context.state !== 'running') {
                rest(reduced.matches ? 'reduced' : 'idle');
                return;
            }
            // Thirty draws/second keeps the panel responsive on phones.
            if (last && now - last < 1000 / 30) { raf = requestAnimationFrame(frame); return; }
            const dt = last ? Math.min(.1, (now - last) / 1000) : 1 / 30;
            last = now;
            const playing = audible();
            if (playing) analyser.getByteFrequencyData(bins);
            let moving = false;
            for (let i = 0; i < levels.length; i++) {
                let power = 0;
                const [start, end] = bands[i];
                if (playing) {
                    for (let b = start; b < end; b++) power += (bins[b] / 255) ** 2;
                }
                const target = playing ? Math.max(0, (Math.sqrt(power / Math.max(1, end - start)) - .04) / .96) : 0;
                const blend = 1 - Math.exp(-(target > levels[i] ? 28 : 9) * dt);
                levels[i] += (target - levels[i]) * blend;
                if (levels[i] < .002) levels[i] = 0;
                moving ||= levels[i] > 0;
            }
            canvas.dataset.state = playing ? 'playing' : 'paused';
            draw();
            if (playing || moving) raf = requestAnimationFrame(frame);
            else last = 0;
        }

        function wake() {
            if (!raf && visible() && !reduced.matches && analyser && context.state === 'running') {
                last = 0; raf = requestAnimationFrame(frame);
            }
        }

        async function connect() {
            if (!visible() || reduced.matches || disposed) return;
            // Do not route autoplay through a new suspended context before interaction.
            if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
            if (analyser) {
                if (context.state === 'suspended') context.resume().then(wake).catch(() => {});
                else wake();
                return;
            }
            if (pending) return pending;
            pending = (async () => {
                try {
                    const graph = await getAudioGraph();
                    if (disposed || !graph.context || !graph.source) return;
                    context = graph.context; source = graph.source; gain = graph.gain;
                    analyser = context.createAnalyser();
                    analyser.fftSize = 2048;
                    analyser.minDecibels = -85;
                    analyser.maxDecibels = -20;
                    analyser.smoothingTimeConstant = .55;
                    bins = new Uint8Array(analyser.frequencyBinCount);
                    // Analysis is a side branch; the existing gain/output path stays singular.
                    source.connect(analyser);
                    on(context, 'statechange', () => {
                        if (context.state === 'running') wake();
                        else rest('idle');
                    });
                    resize(); wake();
                } catch {
                    // An unavailable visual effect must never stop music playback.
                    rest('unavailable');
                } finally { pending = null; }
            })();
            return pending;
        }

        function sync() {
            if (!visible() || reduced.matches) {
                rest(reduced.matches ? 'reduced' : 'idle');
            } else connect();
        }

        const resizeObserver = new ResizeObserver(resize);
        resizeObserver.observe(canvas);
        const intersection = new IntersectionObserver(entries => {
            inView = entries.some(entry => entry.isIntersecting); sync();
        }, { root: panel });
        intersection.observe(canvas);
        const themeObserver = new MutationObserver(() => {
            color = getComputedStyle(canvas).color; draw();
        });
        themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });
        ['playing', 'pause', 'ended', 'seeking', 'seeked', 'waiting', 'emptied', 'volumechange', 'ratechange'].forEach(name => on(audio, name, sync));
        on(document, 'visibilitychange', sync);
        on(reduced, 'change', sync);
        on(window, 'pagehide', () => rest('idle'));
        on(window, 'pageshow', sync);
        color = getComputedStyle(canvas).color;
        resize(); rest();

        return {
            setOpen(value) { open = value; sync(); },
            dispose() {
                disposed = true; rest(); events.abort();
                resizeObserver.disconnect(); intersection.disconnect(); themeObserver.disconnect();
                if (analyser) { source.disconnect(analyser); analyser.disconnect(); }
                analyser = source = context = gain = null;
            }
        };
    };
})();
