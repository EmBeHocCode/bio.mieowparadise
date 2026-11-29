/* One analysis branch shared by the player and Letter Glitch. No extra audio output or RAF. */
(() => {
    window.createMusicAnalysis = ({ audio, getAudioGraph }) => {
        const events = new AbortController();
        const on = (target, name, fn, options = {}) => target.addEventListener(name, fn, { ...options, signal: events.signal });
        const reduced = matchMedia('(prefers-reduced-motion: reduce)');
        const listeners = new Set();
        const interval = matchMedia('(max-width: 768px), (pointer: coarse)').matches ? 1000 / 30 : 1000 / 60;
        const result = { active: false, rms: 0, bass: 0, mid: 0, treble: 0, loudness: 0, pulse: 0, beat: 0 };
        let graph = null, pending = null, disposed = false, away = false, last = -Infinity, lastBeat = -Infinity;
        let bassAverage = 0, rmsAverage = 0, beatArmed = true;
        let gestureSeen = navigator.userActivation?.hasBeenActive === true;
        const permitted = () => !disposed && !away && !document.hidden && !reduced.matches;
        const audible = () => permitted() && !audio.paused && !audio.ended && !audio.seeking && !audio.muted && audio.volume > 0 && audio.readyState >= 2 && (!graph?.gain || graph.gain.gain.value > 0);
        const notify = () => listeners.forEach(fn => fn());
        function reset() {
            result.active = false;
            result.rms = result.bass = result.mid = result.treble = result.loudness = result.pulse = 0;
            bassAverage = rmsAverage = 0; beatArmed = true; last = -Infinity;
            graph?.bins.fill(0); graph?.waveform.fill(0);
        }
        async function connect() {
            if (!permitted() || !audible()) return null;
            if (pending) return pending;
            if (graph?.context.state === 'running') return graph;
            pending = (async () => {
                try {
                    const next = await getAudioGraph({ allowResume: gestureSeen || navigator.userActivation?.hasBeenActive === true });
                    if (disposed || !next?.context || !next?.source) return null;
                    if (!graph) {
                        const analyser = next.context.createAnalyser();
                        analyser.fftSize = 2048;
                        analyser.minDecibels = -90; analyser.maxDecibels = -12;
                        analyser.smoothingTimeConstant = .12;
                        graph = { ...next, analyser, bins: new Uint8Array(analyser.frequencyBinCount), waveform: new Float32Array(analyser.fftSize) };
                        next.source.connect(analyser);
                        on(next.context, 'statechange', () => { if (next.context.state !== 'running') reset(); notify(); });
                    }
                    notify();
                    return graph;
                } catch { reset(); return null; }
                finally { pending = null; }
            })();
            return pending;
        }
        const band = (low, high) => {
            const binHz = graph.context.sampleRate / graph.analyser.fftSize;
            const start = Math.max(1, Math.floor(low / binHz)), end = Math.min(graph.bins.length, Math.max(start + 1, Math.ceil(high / binHz)));
            let power = 0;
            for (let i = start; i < end; i++) power += (graph.bins[i] / 255) ** 2;
            return Math.sqrt(power / Math.max(1, end - start));
        };
        function read(now = performance.now()) {
            if (!audible() || !graph || graph.context.state !== 'running') { reset(); return result; }
            if (now - last < interval - .5) return result;
            const dt = Number.isFinite(last) ? Math.min(.1, (now - last) / 1000) : interval / 1000;
            last = now;
            graph.analyser.getByteFrequencyData(graph.bins);
            graph.analyser.getFloatTimeDomainData(graph.waveform);
            let rms = 0;
            for (const value of graph.waveform) rms += value * value;
            rms = Math.sqrt(rms / graph.waveform.length);
            const volume = Math.min(1, audio.volume * (graph.gain?.gain.value ?? 1));
            const bass = band(40, 180), mid = band(180, 3500), treble = band(3500, 14000);
            const loudness = Math.min(1, Math.max(0, (rms * volume - .006) / .25));
            const onset = Math.min(1, Math.max(0, bass - bassAverage) * 4 + Math.max(0, rms - rmsAverage) * 6);
            const transient = onset * (.2 + .8 * loudness) * volume;
            result.pulse = Math.max(transient, result.pulse * Math.exp(-dt * 13));
            if (transient < .12) beatArmed = true;
            if (beatArmed && transient > .28 && now - lastBeat >= 240) { result.beat++; lastBeat = now; beatArmed = false; }
            const follow = 1 - Math.exp(-dt * 5);
            bassAverage += (bass - bassAverage) * follow; rmsAverage += (rms - rmsAverage) * follow;
            const gate = rms > .004 ? volume * (.2 + .8 * loudness) : 0;
            Object.assign(result, { active: true, rms, bass: bass * gate, mid: mid * gate, treble: treble * gate, loudness });
            return result;
        }
        function sync() {
            if (!audible()) reset();
            else if (!graph || graph.context.state !== 'running') void connect();
            notify();
        }
        ['playing', 'pause', 'ended', 'seeking', 'seeked', 'waiting', 'emptied', 'volumechange', 'ratechange'].forEach(name => on(audio, name, sync));
        // A plain click/keypress can unlock analysis while the music panel stays closed.
        const unlock = event => {
            if (event.isTrusted) gestureSeen = true;
            if (audible() && (!graph || graph.context.state !== 'running')) void connect();
        };
        on(document, 'pointerdown', unlock, { passive: true }); on(document, 'keydown', unlock);
        on(document, 'visibilitychange', sync); on(reduced, 'change', sync);
        on(window, 'pagehide', () => { away = true; reset(); });
        on(window, 'pageshow', () => { away = false; sync(); });
        sync();
        return {
            connect, read,
            subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
            dispose() {
                disposed = true; reset(); events.abort(); listeners.clear();
                if (graph) { graph.source.disconnect(graph.analyser); graph.analyser.disconnect(); }
                graph = null;
            }
        };
    };
})();
