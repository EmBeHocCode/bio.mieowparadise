/* Real MP3 spectrum, using the player's existing audio graph. No simulated bars. */
(() => {
    window.createMusicVisualizer = ({ audio, panel, canvas, analysis }) => {
        if (!audio || !panel || !canvas) return null;
        const paint = canvas.getContext('2d');
        if (!paint || !analysis || !(window.AudioContext || window.webkitAudioContext)) {
            canvas.hidden = true;
            return null;
        }

        const events = new AbortController();
        const on = (node, name, callback) => node.addEventListener(name, callback, { signal: events.signal });
        const reduced = matchMedia('(prefers-reduced-motion: reduce)');
        const compact = matchMedia('(max-width: 767px), (pointer: coarse)');
        let analyser = null, source = null, context = null, gain = null, pending = null;
        let bins = null, waveform = null, levels = new Float32Array(24), peaks = new Float32Array(24), bands = [];
        let width = 1, height = 78, color = '#ff0066', gradient = null, reflection = null;
        let bassAverage = 0, rmsAverage = 0, pulse = 0;
        let artBounds = null;
        let splitField = null, splitMode = false;
        let open = false, inView = true, disposed = false, raf = 0, last = 0;
        const visible = () => !disposed && open && inView && !document.hidden;
        const audible = () => !audio.paused && !audio.ended && !audio.seeking &&
            !audio.muted && audio.volume > 0 && (!gain || gain.gain.value > 0) && audio.readyState >= 2;

        function cancelFrame() { cancelAnimationFrame(raf); raf = 0; last = 0; }

        function draw() {
            paint.clearRect(0, 0, width, height);
            if (canvas.dataset.layout === 'split') { drawSplit(); return; }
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

        // Two complementary frequency rails: bass at bottom-left and top-right.
        // These are the same FFT levels as the original spectrum, with no extra graph or loop.
        function drawSplit() {
            const art = artBounds || { x: width * .13, y: height * .12, width: width * .74, height: height * .76 };
            const count = levels.length, step = art.height / count;
            // Keep substantial bars like the existing player; the smooth contour uses more samples.
            const barCount = Math.max(12, Math.min(24, Math.floor(art.height / 9)));
            const barStep = art.height / barCount, barHeight = Math.min(7.2, barStep * .72);
            const gap = Math.min(8, width * .02);
            const room = Math.max(2, Math.min(art.x - gap - 3, width - art.x - art.width - gap - 3));
            const top = art.y + step * .5;
            const strength = Math.max(...levels);
            const curve = points => {
                paint.beginPath(); paint.moveTo(points[0][0], points[0][1]);
                for (let i = 1; i < points.length - 1; i++) paint.quadraticCurveTo(points[i][0], points[i][1], (points[i][0] + points[i + 1][0]) / 2, (points[i][1] + points[i + 1][1]) / 2);
                paint.lineTo(...points[points.length - 1]);
            };
            paint.lineCap = 'round'; paint.lineJoin = 'round';
            for (let side = 0; side < 2; side++) {
                const rail = side ? art.x + art.width + gap : art.x - gap;
                const points = [], echo = [], direction = side ? 1 : -1;
                paint.globalAlpha = .08; paint.strokeStyle = color; paint.shadowBlur = 0; paint.lineWidth = .7;
                paint.beginPath(); paint.moveTo(rail, art.y); paint.lineTo(rail, art.y + art.height); paint.stroke();
                for (let row = 0; row < count; row++) {
                    const band = side ? row : count - 1 - row;
                    const level = levels[band], length = level * room, y = top + row * step;
                    points.push([rail + direction * length, y]); echo.push([rail + direction * peaks[band] * room, y]);
                }
                for (let row = 0; row < barCount; row++) {
                    const position = (row + .5) / barCount * (count - 1);
                    const band = side ? position : count - 1 - position;
                    const index = Math.floor(band), f = band - index;
                    const level = levels[index] * (1 - f) + levels[Math.min(count - 1, index + 1)] * f;
                    const length = level * room, y = art.y + (row + .5) * barStep;
                    if (level < .008) continue;
                    paint.shadowColor = color; paint.shadowBlur = 3.5 + pulse * 2;
                    paint.globalAlpha = Math.min(.92, .4 + level * .65); paint.fillStyle = '#fffafc';
                    paint.fillRect(side ? rail : rail - length, y - barHeight / 2, Math.max(.6, length), barHeight);
                }
                if (strength > .008) {
                    paint.shadowBlur = 0; paint.globalAlpha = .14; paint.strokeStyle = color; paint.lineWidth = 1;
                    curve(echo); paint.stroke();
                    paint.shadowColor = color; paint.shadowBlur = 5 + pulse * 3;
                    paint.globalAlpha = .6; paint.strokeStyle = color; paint.lineWidth = 2.7;
                    curve(points); paint.stroke();
                    paint.globalAlpha = .9; paint.strokeStyle = '#fffafc'; paint.lineWidth = 1.65;
                    curve(points); paint.stroke();
                }
            }
            paint.globalAlpha = 1; paint.shadowBlur = 0;
        }

        function measureArtwork() {
            artBounds = null;
            if (canvas.dataset.layout !== 'split') return;
            const cover = canvas.parentElement?.querySelector('.music-cover');
            if (!cover) return;
            const c = canvas.getBoundingClientRect(), r = cover.getBoundingClientRect();
            if (c.width && c.height) artBounds = {
                x: (r.x - c.x) * width / c.width, y: (r.y - c.y) * height / c.height,
                width: r.width * width / c.width, height: r.height * height / c.height
            };
        }

        function rest(state = 'idle') {
            cancelFrame(); levels.fill(0); peaks.fill(0);
            bassAverage = rmsAverage = pulse = 0;
            splitField?.reset();
            canvas.dataset.state = state;
            draw();
        }

        function resize() {
            width = Math.max(1, canvas.clientWidth);
            height = Math.max(1, canvas.clientHeight);
            const nextSplit = canvas.dataset.layout === 'split';
            if (nextSplit !== splitMode) splitField?.reset();
            splitMode = nextSplit;
            const count = splitMode ? (compact.matches ? 40 : 52) : width < 420 ? 18 : 24;
            if (levels.length !== count) { levels = new Float32Array(count); peaks = new Float32Array(count); }
            const ratio = Math.min(2, window.devicePixelRatio || 1);
            canvas.width = Math.round(width * ratio);
            canvas.height = Math.round(height * ratio);
            paint.setTransform(ratio, 0, 0, ratio, 0, 0);
            measureArtwork();
            updateColors();
            if (analyser) {
                if (splitMode && window.createArtworkSpectrumField) {
                    if (!splitField || splitField.levels.length !== count) splitField = window.createArtworkSpectrumField({ count, sampleRate: context.sampleRate, fftSize: analyser.fftSize, minDb: analyser.minDecibels, maxDb: analyser.maxDecibels });
                    levels = splitField.levels; peaks = splitField.peaks;
                }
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
            const interval = 1000 / (splitMode ? (compact.matches ? 30 : 60) : width < 420 ? 30 : 60);
            if (last && now - last < interval - 1) { raf = requestAnimationFrame(frame); return; }
            const dt = last ? Math.min(.1, (now - last) / 1000) : interval / 1000;
            last = now;
            const playing = audible();
            let rms = 0, bass = 0;
            if (playing) {
                const sample = analysis.read(now);
                rms = sample.rms;
                bass = sample.bass;
            }
            // PCM loudness supplies real soft/loud contrast; spectral rise catches kicks.
            const transient = Math.min(1, Math.max(0, bass - bassAverage) * 4 + Math.max(0, rms - rmsAverage) * 6);
            pulse = Math.max(transient, pulse * Math.exp(-dt * 13));
            const follow = 1 - Math.exp(-dt * 5);
            bassAverage += (bass - bassAverage) * follow;
            rmsAverage += (rms - rmsAverage) * follow;
            const loudness = Math.min(1, Math.max(0, (rms - .006) / .25));
            let moving = false;
            if (splitMode && splitField) {
                splitField.update(bins, { rms, pulse, dt, playing, gain: audio.volume * (gain?.gain.value ?? 1) });
                moving = levels.some(v => v > 0) || peaks.some(v => v > 0);
            } else for (let i = 0; i < levels.length; i++) {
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
            // Shared analysis checks autoplay policy before routing the audio source.
            if (analyser) {
                if (context.state === 'suspended') context.resume().then(wake).catch(() => {});
                else wake();
                return;
            }
            if (pending) return pending;
            pending = (async () => {
                try {
                    const graph = await analysis.connect();
                    if (disposed || !graph?.context || !graph.source) return;
                    context = graph.context; source = graph.source; gain = graph.gain;
                    analyser = graph.analyser; bins = graph.bins; waveform = graph.waveform;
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
        }, { root: null });
        intersection.observe(canvas);
        const themeObserver = new MutationObserver(() => {
            updateColors(); draw();
        });
        themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });
        ['playing', 'pause', 'ended', 'seeking', 'seeked', 'waiting', 'emptied', 'volumechange', 'ratechange'].forEach(name => on(audio, name, sync));
        on(document, 'visibilitychange', sync);
        on(reduced, 'change', sync);
        on(compact, 'change', resize);
        on(window, 'pagehide', () => rest('idle'));
        on(window, 'pageshow', sync);
        on(canvas, 'bio:musiclayoutchange', resize);
        color = getComputedStyle(canvas).color;
        resize(); rest();

        return {
            setOpen(value) { open = value; sync(); },
            dispose() {
                disposed = true; rest(); events.abort();
                resizeObserver.disconnect(); intersection.disconnect(); themeObserver.disconnect();
                // The shared analysis branch belongs to the player, not this panel.
                analyser = source = context = gain = null;
            }
        };
    };
})();
