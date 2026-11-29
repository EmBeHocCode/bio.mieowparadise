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
        let bins = null, waveform = null, levels = new Float32Array(24), peaks = new Float32Array(24), bands = [];
        let width = 1, height = 78, color = '#ff0066', gradient = null, reflection = null;
        let bassAverage = 0, rmsAverage = 0, pulse = 0;
        let open = false, inView = true, disposed = false, raf = 0, last = 0;
        const visible = () => !disposed && open && inView && !document.hidden;
        const audible = () => !audio.paused && !audio.ended && !audio.seeking &&
            !audio.muted && audio.volume > 0 && (!gain || gain.gain.value > 0) && audio.readyState >= 2;

        function cancelFrame() { cancelAnimationFrame(raf); raf = 0; last = 0; }

        function draw() {
            paint.clearRect(0, 0, width, height);
            const baseline = height * .76;
            const maxHeight = baseline - 7;
            const count = levels.length * 2;
            const step = width / count;
            const barWidth = Math.max(2, step * .6);
            paint.shadowColor = color;
            paint.shadowBlur = 5 + pulse * 7;
            for (let i = 0; i < count; i++) {
                // Bass meets at the center; higher frequencies spread toward both edges.
                const band = i < levels.length ? levels.length - 1 - i : i - levels.length;
                const level = levels[band];
                const barHeight = 2 + level * maxHeight;
                const x = step * i + (step - barWidth) / 2;
                paint.fillStyle = gradient || color;
                paint.globalAlpha = .16 + Math.min(.84, level * 1.1);
                paint.beginPath();
                paint.roundRect(x, baseline - barHeight, barWidth, barHeight, Math.min(2, barWidth / 2));
                paint.fill();
                if (level > .01) {
                    paint.fillStyle = reflection || color;
                    paint.globalAlpha = .12 + level * .12;
                    paint.fillRect(x, baseline + 4, barWidth, barHeight * .25);
                }
                if (peaks[band] > .07) {
                    paint.fillStyle = '#f7f7f7';
                    paint.globalAlpha = .22 + level * .6;
                    paint.fillRect(x, baseline - 2 - peaks[band] * maxHeight, barWidth, 1.3);
                }
            }
            paint.globalAlpha = 1;
            paint.shadowBlur = 0;
        }

        function rest(state = 'idle') {
            cancelFrame(); levels.fill(0); peaks.fill(0);
            bassAverage = rmsAverage = pulse = 0;
            canvas.dataset.state = state;
            draw();
        }

        function resize() {
            width = Math.max(1, canvas.clientWidth);
            height = Math.max(1, canvas.clientHeight);
            const count = width < 420 ? 18 : 24;
            if (levels.length !== count) { levels = new Float32Array(count); peaks = new Float32Array(count); }
            const ratio = Math.min(2, window.devicePixelRatio || 1);
            canvas.width = Math.round(width * ratio);
            canvas.height = Math.round(height * ratio);
            paint.setTransform(ratio, 0, 0, ratio, 0, 0);
            updateColors();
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

        function updateColors() {
            color = getComputedStyle(canvas).color;
            const baseline = height * .76;
            gradient = paint.createLinearGradient(0, baseline, 0, 4);
            gradient.addColorStop(0, color);
            gradient.addColorStop(.65, color);
            gradient.addColorStop(1, '#fff7fb');
            reflection = paint.createLinearGradient(0, baseline + 4, 0, height);
            reflection.addColorStop(0, color);
            reflection.addColorStop(1, 'rgba(0, 0, 0, 0)');
        }

        function frame(now) {
            raf = 0;
            if (!visible() || reduced.matches || !analyser || context.state !== 'running') {
                rest(reduced.matches ? 'reduced' : 'idle');
                return;
            }
            // Fast attacks on desktop; cap phones at thirty draws/second.
            const interval = 1000 / (width < 420 ? 30 : 60);
            if (last && now - last < interval - 1) { raf = requestAnimationFrame(frame); return; }
            const dt = last ? Math.min(.1, (now - last) / 1000) : interval / 1000;
            last = now;
            const playing = audible();
            let rms = 0, bass = 0;
            if (playing) {
                analyser.getByteFrequencyData(bins);
                analyser.getFloatTimeDomainData(waveform);
                for (const sample of waveform) rms += sample * sample;
                rms = Math.sqrt(rms / waveform.length);
                const bassStart = Math.max(1, Math.floor(40 * analyser.fftSize / context.sampleRate));
                const bassEnd = Math.max(bassStart + 1, Math.ceil(180 * analyser.fftSize / context.sampleRate));
                for (let b = bassStart; b < bassEnd; b++) bass += (bins[b] / 255) ** 2;
                bass = Math.sqrt(bass / (bassEnd - bassStart));
            }
            // PCM loudness supplies real soft/loud contrast; spectral rise catches kicks.
            const transient = Math.min(1, Math.max(0, bass - bassAverage) * 4 + Math.max(0, rms - rmsAverage) * 6);
            pulse = Math.max(transient, pulse * Math.exp(-dt * 13));
            const follow = 1 - Math.exp(-dt * 5);
            bassAverage += (bass - bassAverage) * follow;
            rmsAverage += (rms - rmsAverage) * follow;
            const loudness = Math.min(1, Math.max(0, (rms - .006) / .25));
            let moving = false;
            for (let i = 0; i < levels.length; i++) {
                let power = 0, peak = 0;
                const [start, end] = bands[i];
                if (playing) {
                    for (let b = start; b < end; b++) {
                        const magnitude = bins[b] / 255;
                        power += magnitude ** 2; peak = Math.max(peak, magnitude);
                    }
                }
                const magnitude = Math.sqrt(power / Math.max(1, end - start)) * .65 + peak * .35;
                const shape = Math.max(0, (magnitude - .2) / .8) ** 1.15;
                const bassWeight = 1 - i / levels.length;
                const drive = shape * (.22 + loudness * 1.2 + pulse * bassWeight * .5) * 1.15;
                // Soft saturation preserves different heights through sustained loud drops.
                const target = playing && rms > .004 ? Math.tanh(drive * .95) : 0;
                const blend = 1 - Math.exp(-(target > levels[i] ? 72 : 12) * dt);
                levels[i] += (target - levels[i]) * blend;
                if (levels[i] < .002) levels[i] = 0;
                peaks[i] = Math.max(levels[i], peaks[i] - dt * 1.8);
                moving ||= levels[i] > 0 || peaks[i] > 0;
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
                    analyser.minDecibels = -90;
                    analyser.maxDecibels = -12;
                    analyser.smoothingTimeConstant = .12;
                    bins = new Uint8Array(analyser.frequencyBinCount);
                    waveform = new Float32Array(analyser.fftSize);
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
            updateColors(); draw();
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
