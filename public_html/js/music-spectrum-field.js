/* Pure spectral envelopes for the artwork rails. No audio nodes, timers or random motion. */
(() => {
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    window.createArtworkSpectrumField = ({ count = 52, sampleRate = 48000, fftSize = 2048, minDb = -90, maxDb = -12 } = {}) => {
        count = Math.round(clamp(count, 24, 64));
        const levels = new Float32Array(count), peaks = new Float32Array(count);
        const frequencyLevels = new Float32Array(count);
        const spatial = new Float32Array(count);
        const profile = new Float32Array(count), hills = new Float32Array(count);
        const raw = new Float32Array(count), previous = new Float32Array(count);
        const centers = new Float32Array(count), spans = new Float32Array(count), tilt = new Float32Array(count);
        const amplitude = Float32Array.from({ length: 256 }, (_, i) => i ? 10 ** ((minDb + i / 255 * (maxDb - minDb)) / 20) : 0);
        const binHz = sampleRate / fftSize, low = 55, high = Math.min(14000, sampleRate * .46);
        for (let i = 0; i < count; i++) {
            const t = i / (count - 1), hz = low * (high / low) ** t;
            const next = low * (high / low) ** Math.min(1, t + .65 / (count - 1));
            centers[i] = hz / binHz;
            spans[i] = Math.max(.6, (next - hz) / binHz);
            tilt[i] = (hz / 110) ** .19;
        }
        let reference = .09, phase = 0, sharedAmplitude = 0, profileReady = false;
        function reset() { levels.fill(0); peaks.fill(0); frequencyLevels.fill(0); spatial.fill(0); profile.fill(0); hills.fill(0); raw.fill(0); previous.fill(0); reference = .09; phase = sharedAmplitude = 0; profileReady = false; }
        function update(bins, { rms = 0, pulse = 0, gain = 1, dt = 1 / 60, playing = true } = {}) {
            dt = clamp(Number.isFinite(dt) ? dt : 1 / 60, 0, .1);
            gain = clamp(gain, 0, 2);
            const active = playing && rms * gain > .0035 && bins?.length > 1;
            let maximum = 0;
            let flux = 0;
            for (let i = 0; i < count; i++) {
                let power = 0;
                if (active) for (let j = 0; j < 4; j++) {
                    const x = clamp(centers[i] + (j - 1.5) * spans[i] / 2, 0, bins.length - 1);
                    const index = Math.floor(x), f = x - index;
                    const value = amplitude[bins[index]] * (1 - f) + amplitude[bins[Math.min(index + 1, bins.length - 1)]] * f;
                    power += value * value;
                }
                raw[i] = Math.sqrt(power / 4) * tilt[i] * gain;
                maximum = Math.max(maximum, raw[i]);
            }
            // Slow gain recovery keeps a quiet passage quiet; it never normalizes silence to a drop.
            reference += (maximum - reference) * (1 - Math.exp(-dt / (maximum > reference ? .09 : 1.8)));
            const sensitivity = .9 / Math.max(.065, reference);
            const loudness = .18 + .82 * Math.min(1, Math.max(0, rms * gain / .22) ** .7);
            for (let i = 0; i < count; i++) {
                let broad = 0, weight = 0;
                for (let k = Math.max(0, i - 4); k <= Math.min(count - 1, i + 4); k++) { broad += raw[k]; weight++; }
                const ridge = Math.max(raw[i] * .34, raw[i] - broad / weight * .55);
                const rise = Math.max(0, raw[i] - previous[i]); previous[i] = raw[i];
                flux += rise;
                const bass = 1 - i / (count - 1);
                const drive = ridge * sensitivity * loudness * 1.8;
                const accent = active ? Math.min(.16, rise * sensitivity * .16 + pulse * bass * raw[i] / Math.max(.025, maximum) * .12) : 0;
                const target = active ? Math.min(.96, 1 - Math.exp(-drive) + accent) : 0;
                const attack = .012 + (1 - bass) * .005;
                const release = active ? .10 + Math.sin(i / (count - 1) * Math.PI) * .09 : .065;
                frequencyLevels[i] += (target - frequencyLevels[i]) * (1 - Math.exp(-dt / (target > frequencyLevels[i] ? attack : release)));
            }
            // Translate measured envelopes through the rail. Musical energy and spectral
            // onsets drive travel; a held bass note is no longer pinned to one corner.
            if (active) phase = (phase + dt * (rms * gain * .27 + Math.min(1, flux * sensitivity / count) * .16)) % 1;
            const sample = position => {
                const x = ((position % count) + count) % count, i = Math.floor(x), f = x - i;
                return frequencyLevels[i] * (1 - f) + frequencyLevels[(i + 1) % count] * f;
            };
            let maximumHill = 0;
            for (let i = 0; i < count; i++) {
                spatial[i] = sample(i - phase * count) * .88 + sample(count - 1 - i - phase * count * .73 + count * .31) * .24;
            }
            for (let i = 0; i < count; i++) {
                // Adjacent bars share one envelope: a peak raises a coherent hill,
                // rather than unrelated columns firing on their own.
                let hill = 0;
                for (let k = -3; k <= 3; k++) hill += spatial[(i + k + count) % count] * (4 - Math.abs(k));
                hills[i] = hill / 16 * 1.85;
                maximumHill = Math.max(maximumHill, hills[i]);
            }
            // One attack/release envelope drives every column in phase. Spectral
            // detail only reshapes the shared profile slowly between beats.
            const targetAmplitude = active ? Math.min(.96, maximumHill * (.9 + pulse * .4)) : 0;
            const envelopeTime = !active ? .065 : targetAmplitude > sharedAmplitude ? .03 : .14;
            sharedAmplitude += (targetAmplitude - sharedAmplitude) * (1 - Math.exp(-dt / envelopeTime));
            if (sharedAmplitude < .0008) sharedAmplitude = 0;
            let profileMaximum = 0;
            for (let i = 0; i < count; i++) {
                if (active && maximumHill > .0001) {
                    const shape = hills[i] / maximumHill;
                    profile[i] = profileReady ? profile[i] + (shape - profile[i]) * (1 - Math.exp(-dt / .22)) : shape;
                }
                profileMaximum = Math.max(profileMaximum, profile[i]);
            }
            // Profile motion must not change the loudness of the shared beat.
            if (active && profileMaximum > 0) for (let i = 0; i < count; i++) profile[i] /= profileMaximum;
            for (let i = 0; i < count; i++) {
                levels[i] = profile[i] * sharedAmplitude;
                if (levels[i] < .0008) levels[i] = 0;
                peaks[i] = Math.max(levels[i], peaks[i] * Math.exp(-dt / (active ? .26 : .09)));
                if (peaks[i] < .0008) peaks[i] = 0;
            }
            if (active && maximumHill > .0001) profileReady = true;
            else if (!sharedAmplitude) profileReady = false;
            return levels;
        }
        return { levels, peaks, frequencyLevels, profile, get amplitude() { return sharedAmplitude; }, update, reset };
    };
})();
