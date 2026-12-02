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
        let width = 1, height = 78, color = '#ff0066', reflection = null;
        let bassAverage = 0, rmsAverage = 0, pulse = 0;
        let artBounds = null;
        let splitField = null, splitMode = false, railPresence = 0;
        let tipFlex = new Float32Array(24);
        let open = false, inView = true, disposed = false, raf = 0, last = 0;
        const visible = () => !disposed && open && inView && !document.hidden;
        const audible = () => !audio.paused && !audio.ended && !audio.seeking &&
            !audio.muted && audio.volume > 0 && (!gain || gain.gain.value > 0) && audio.readyState >= 2;

        function cancelFrame() { cancelAnimationFrame(raf); raf = 0; last = 0; }

        // Exclude ALL column interiors at once. A later column's bloom can
        // never tint an earlier white core or fill its transparent square tip.
        function drawOutsideGlow(bars) {
            if (!bars.length) return;
            paint.save(); paint.beginPath(); paint.rect(0, 0, width, height);
            for (const bar of bars) paint.rect(bar.x, bar.y, bar.w, bar.h);
            paint.clip('evenodd');
            paint.fillStyle = color; paint.strokeStyle = color; paint.shadowColor = color;
            const glow = window.MeowLiveContent?.config?.appearance?.musicGlow ?? 1;
            // Rasterize three shared bloom paths, rather than a separate blurred
            // bitmap for every bar. The original white cores/tip holes stay intact.
            for (let bucket = 0; bucket < 3; bucket++) {
                let count = 0, strength = 0, pressure = 0;
                paint.beginPath();
                for (const bar of bars) {
                    if (Math.min(2, Math.floor(bar.glow * 3)) !== bucket) continue;
                    paint.rect(bar.x, bar.y, bar.w, bar.h);
                    strength += bar.glow; pressure = Math.max(pressure, bar.limitGlow || 0); count++;
                }
                if (!count) continue;
                paint.globalAlpha = Math.min(1, (strength / count + pressure * pulse * .12) * glow);
                paint.shadowBlur = ((splitMode ? 16 + pressure * 12 : 7) + pulse * 8) * glow;
                paint.fill();
            }
            paint.shadowBlur = 0; paint.lineWidth = 1.2;
            for (const bar of bars) {
                paint.globalAlpha = bar.alpha * .7 * Math.min(1, window.MeowLiveContent?.config?.appearance?.musicGlow ?? 1);
                paint.strokeRect(bar.x, bar.y, bar.w, bar.h);
                if (!bar.direction || !bar.gap || bar.alpha < .01) continue;
                // Paired tapered streaks at the upper/lower tip edges of each column.
                const x = bar.direction > 0 ? bar.x + bar.w : bar.x;
                const available = bar.direction > 0 ? width - x - 2 : x - 2;
                const reach = Math.min(available, 10 + bar.level * 13 + pulse * 7);
                if (reach < 2) continue;
                const tip = x + bar.direction * reach;
                for (const y of [bar.y, bar.y + bar.h]) {
                    const shine = paint.createLinearGradient(x, y, tip, y);
                    shine.addColorStop(0, '#ffffff'); shine.addColorStop(.24, color); shine.addColorStop(1, '#0000');
                    paint.fillStyle = shine;
                    paint.globalAlpha = bar.alpha * (.16 + bar.level * .4 + pulse * .2);
                    paint.beginPath(); paint.moveTo(x - bar.direction, y);
                    paint.lineTo(x + bar.direction * 1.2, y - .65);
                    paint.lineTo(tip, y); paint.lineTo(x + bar.direction * 1.2, y + .65);
                    paint.closePath(); paint.fill();
                }
            }
            paint.restore(); paint.shadowBlur = 0; paint.globalAlpha = 1;
        }

        function draw() {
            paint.clearRect(0, 0, width, height);
            if (canvas.dataset.layout === 'split') { drawSplit(); return; }
            const baseline = height * .76, maxHeight = baseline - 7;
            const count = levels.length * 2, step = width / count;
            const barWidth = Math.max(2, step * .6), bars = [];
            for (let i = 0; i < count; i++) {
                const band = i < levels.length ? levels.length - 1 - i : i - levels.length;
                const level = levels[band], h = 2 + level * maxHeight;
                bars.push({x: step * i + (step - barWidth) / 2, y: baseline - h, w: barWidth, h, band, level,
                    alpha: level > .008 ? 1 : .18, glow: .16 + Math.min(.84, level * 1.1)});
            }
            drawOutsideGlow(bars);
            for (const bar of bars) {
                paint.fillStyle = '#ffffff'; paint.globalAlpha = bar.alpha;
                paint.beginPath(); paint.roundRect(bar.x, bar.y, bar.w, bar.h, Math.min(2, bar.w / 2)); paint.fill();
                if (bar.level > .01) {
                    paint.fillStyle = reflection || '#ffffff'; paint.globalAlpha = .12 + bar.level * .12;
                    paint.fillRect(bar.x, baseline + 4, bar.w, bar.h * .25);
                }
                if (peaks[bar.band] > .07) {
                    paint.fillStyle = '#ffffff'; paint.globalAlpha = 1;
                    paint.fillRect(bar.x, baseline - 2 - peaks[bar.band] * maxHeight, bar.w, 1.3);
                }
            }
            paint.globalAlpha = 1; paint.shadowBlur = 0;
        }

        function drawSplit() {
            const art = artBounds;
            if (!art) return;
            // Both the bars and their bloom stay behind the rounded cover.
            paint.save(); paint.beginPath(); paint.rect(0, 0, width, height);
            paint.roundRect(art.x, art.y, art.width, art.height, art.radius);
            paint.clip('evenodd');
            const count = levels.length;
            const barCount = Math.max(12, Math.min(24, Math.floor(art.height / 12.4)));
            const barStep = art.height / barCount, barHeight = Math.min(10.5, barStep * .85);
            const radius = Math.min(art.radius, art.width / 2, art.height / 2), bars = [];
            for (let side = 0; side < 2; side++) {
                const direction = side ? 1 : -1;
                for (let row = 0; row < barCount; row++) {
                    const position = (row + .5) / barCount * (count - 1);
                    const band = side ? position : count - 1 - position;
                    const index = Math.floor(band), f = band - index;
                    const level = levels[index] * (1 - f) + levels[Math.min(count - 1, index + 1)] * f;
                    const flex = tipFlex[index] * (1 - f) + tipFlex[Math.min(count - 1, index + 1)] * f;
                    if (level < .008 && railPresence < .001) continue;
                    const rail = side ? art.x + art.width : art.x;
                    // Long roots meet underneath the artwork, so no inner end-cap
                    // or vertical root outline can show along its rounded edge.
                    const root = art.x + art.width / 2;
                    const room = Math.max(0, (side ? width - rail : rail) - barHeight - 7);
                    const base = Math.min(14, room * .35) * railPresence;
                    const crest = Math.min(1, (Math.max(0, level - .1) / .86) ** 1.6 * 1.15);
                    const pressure = Math.max(0, (crest - .78) / .22);
                    const limitGlow = pressure * pressure * (3 - 2 * pressure);
                    const length = base + (room - base) * crest;
                    // Stretch only the hollow tip, at most 18% (~1.9 CSS px).
                    // The single expanded footprint also keeps every halo outside the hole.
                    const cap = length >= barHeight ? barHeight * (1 + flex * .18) : 0;
                    const extendedLength = length + (cap ? cap - barHeight : 0);
                    const end = rail + direction * extendedLength;
                    const alpha = Math.min(1, railPresence + level);
                    bars.push({x: side ? root : end, y: art.y + (row + .5) * barStep - barHeight / 2,
                        w: Math.abs(end - root), h: barHeight, cap, level, alpha, direction, limitGlow,
                        gap: barStep - barHeight, glow: Math.min(.98, .42 * railPresence + level * .45 + pulse * .15)});
                }
            }
            drawOutsideGlow(bars);
            // Paint white bodies AFTER every colored halo. Tips are holes, not black paint.
            for (const bar of bars) {
                const cap = bar.cap;
                const capX = bar.direction > 0 ? bar.x + bar.w - cap : bar.x;
                const bodyX = bar.direction > 0 ? bar.x : bar.x + cap;
                paint.shadowBlur = 0; paint.globalAlpha = bar.alpha; paint.fillStyle = '#ffffff';
                paint.fillRect(bodyX, bar.y, bar.w - cap, bar.h);
                if (cap) {
                    paint.strokeStyle = '#ffffff'; paint.lineWidth = 1;
                    paint.strokeRect(capX + .5, bar.y + .5, cap - 1, bar.h - 1);
                }
            }
            paint.globalAlpha = 1; paint.shadowBlur = 0;
            // A continuous shade hides the end rows AND their halo together.
            // Remove only spectrum pixels: no black paint in the hollow tips,
            // and the separate cover image can never be darkened by this veil.
            const shadeDepth = Math.min(art.height * .22, Math.max(radius * 1.8, barStep * 2.7));
            paint.globalCompositeOperation = 'destination-out';
            for (const [edge, direction] of [[art.y, 1], [art.y + art.height, -1]]) {
                const shade = paint.createLinearGradient(0, edge, 0, edge + direction * shadeDepth);
                shade.addColorStop(0, '#000'); shade.addColorStop(.3, 'rgba(0,0,0,.94)');
                shade.addColorStop(.7, 'rgba(0,0,0,.3)'); shade.addColorStop(1, '#0000');
                paint.fillStyle = shade;
                const start = direction > 0 ? 0 : edge - shadeDepth;
                const end = direction > 0 ? edge + shadeDepth : height;
                paint.fillRect(0, start, width, end - start);
            }
            // Bloom and tapered tips dissolve before the canvas boundary instead
            // of being chopped into a visible vertical line at a strong peak.
            const edgeSoftness = Math.min(26, Math.max(1, Math.min(art.x, width - art.x - art.width) * .4));
            for (const [edge, direction] of [[0, 1], [width, -1]]) {
                const shade = paint.createLinearGradient(edge, 0, edge + direction * edgeSoftness, 0);
                shade.addColorStop(0, '#000'); shade.addColorStop(.08, '#000');
                shade.addColorStop(.4, 'rgba(0,0,0,.7)'); shade.addColorStop(.75, 'rgba(0,0,0,.12)');
                shade.addColorStop(1, '#0000');
                paint.fillStyle = shade;
                paint.fillRect(direction > 0 ? 0 : width - edgeSoftness, 0, edgeSoftness, height);
            }
            paint.restore();
        }

        // Cover and rails share a center and scale, driven by the same real beat.
        // A damped spring gives expansion/recovery without a vertical jump.
        let beatAmount = 0, beatVelocity = 0, beatHost = null, beatCover = null, paintedBeat = '';
        function resetBeat() {
            if (beatHost) beatHost.artworkBeatScale = 1;
            beatCover?.style.removeProperty('--artwork-beat-scale');
            canvas.style.removeProperty('--artwork-beat-scale');
            beatAmount = beatVelocity = 0; beatHost = null; paintedBeat = '';
            beatCover = null;
            railPresence = 0;
        }
        function updateBeat(dt, playing, loudness) {
            const host = splitMode ? canvas.parentElement : null;
            if (host !== beatHost) { resetBeat(); beatHost = host; beatCover = host?.querySelector('.music-cover'); }
            if (!host) return false;
            railPresence += ((playing ? 1 : 0) - railPresence) * (1 - Math.exp(-dt / .12));
            if (!playing && railPresence < .001) railPresence = 0;
            const target = playing ? (Math.min(1, loudness) * .005 + pulse * .045) * ((window.MeowLiveContent?.config?.appearance?.coverPulsePercent ?? 5) / 5) : 0;
            const steps = Math.ceil(dt / .008), step = dt / steps;
            for (let i = 0; i < steps; i++) {
                beatVelocity += ((target - beatAmount) * 280 - beatVelocity * 34) * step;
                beatAmount += beatVelocity * step;
            }
            if (!playing && Math.abs(beatAmount) < .0001 && Math.abs(beatVelocity) < .0002) beatAmount = beatVelocity = 0;
            const value = String(+(1 + beatAmount).toFixed(4));
            if (paintedBeat !== value) {
                // Keep beat writes out of the title/lyrics/control ancestors.
                host.artworkBeatScale = Number(value);
                beatCover?.style.setProperty('--artwork-beat-scale', value); canvas.style.setProperty('--artwork-beat-scale', value); paintedBeat = value;
            }
            return beatAmount !== 0 || beatVelocity !== 0 || railPresence > 0;
        }

        function measureArtwork() {
            artBounds = null;
            if (canvas.dataset.layout !== 'split') return;
            const cover = canvas.parentElement?.querySelector('.music-cover');
            if (!cover) return;
            const c = canvas.getBoundingClientRect(), r = cover.getBoundingClientRect();
            if (c.width && c.height) artBounds = {
                x: (r.x - c.x) * width / c.width, y: (r.y - c.y) * height / c.height,
                width: r.width * width / c.width, height: r.height * height / c.height,
                radius: parseFloat(getComputedStyle(cover).borderTopLeftRadius) || 18
            };
        }

        let orbitHost = null, orbitAngle = 0, orbitSpeed = 0, orbitOpacity = 0;
        function resetOrbit() {
            orbitHost?.style.removeProperty('--cover-orbit-angle');
            orbitHost?.style.removeProperty('--cover-orbit-opacity');
            orbitHost = null; orbitAngle = orbitSpeed = orbitOpacity = 0;
        }
        function updateOrbit(dt, playing, loudness) {
            if (window.MeowMotionProfile?.lite) { if (orbitHost) resetOrbit(); return false; }
            const host = document.getElementById('music-cover');
            if (host !== orbitHost) { resetOrbit(); orbitHost = host; }
            if (!host) return false;
            const strength = playing ? Math.min(1, loudness * audio.volume * (gain?.gain.value ?? 1)) : 0;
            const activity = Math.min(1, strength * 12);
            const targetSpeed = playing ? (12 + strength * 100 + pulse * 110) * activity : 0;
            orbitSpeed = playing ? orbitSpeed + (targetSpeed - orbitSpeed) * (1 - Math.exp(-dt / .08)) : 0;
            orbitAngle = (orbitAngle + orbitSpeed * dt) % 360;
            const opacity = (.35 + strength * .65) * activity;
            orbitOpacity += (opacity - orbitOpacity) * (1 - Math.exp(-dt / .09));
            if (orbitOpacity < .001) orbitOpacity = 0;
            host.style.setProperty('--cover-orbit-angle', `${orbitAngle.toFixed(2)}deg`);
            host.style.setProperty('--cover-orbit-opacity', orbitOpacity.toFixed(3));
            return orbitOpacity > 0;
        }

        function rest(state = 'idle') {
            cancelFrame(); resetBeat(); resetOrbit(); levels.fill(0); peaks.fill(0);
            tipFlex.fill(0);
            bassAverage = rmsAverage = pulse = 0;
            splitField?.reset();
            canvas.dataset.state = state;
            draw();
        }

        function resize() {
            width = Math.max(1, canvas.clientWidth);
            height = Math.max(1, canvas.clientHeight);
            const nextSplit = canvas.dataset.layout === 'split';
            if (nextSplit !== splitMode) { splitField?.reset(); tipFlex.fill(0); resetBeat(); }
            splitMode = nextSplit;
            const count = splitMode ? (compact.matches ? 40 : 52) : width < 420 ? 18 : 24;
            if (levels.length !== count) { levels = new Float32Array(count); peaks = new Float32Array(count); }
            if (tipFlex.length !== count) tipFlex = new Float32Array(count);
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
            reflection = paint.createLinearGradient(0, baseline + 4, 0, height);
            reflection.addColorStop(0, '#ffffff');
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
                const sensitivity = window.MeowLiveContent?.config?.appearance?.musicSensitivity ?? 1;
                rms = sample.rms * sensitivity;
                bass = sample.bass * sensitivity;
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
                for (let i = 0; i < tipFlex.length; i++) {
                    // Actual attacks and the band's recent peak supply the small flex;
                    // no timer-driven wobble, and adjacent bars retain their shared rhythm.
                    const target = playing ? Math.min(1, pulse * (.4 + levels[i] * .6) + Math.max(0, peaks[i] - levels[i]) * 1.8) : 0;
                    tipFlex[i] += (target - tipFlex[i]) * (1 - Math.exp(-dt / (target > tipFlex[i] ? .018 : .1)));
                    if (tipFlex[i] < .001) tipFlex[i] = 0;
                    moving ||= tipFlex[i] > 0;
                }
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
            moving = updateBeat(dt, playing, loudness) || moving;
            moving = updateOrbit(dt, playing, loudness) || moving;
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
