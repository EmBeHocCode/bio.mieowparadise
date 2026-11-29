import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
const source = readFileSync(new URL('../js/music-analysis.js', import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture({ activated = true, fail = false, requiresGesture = false } = {}) {
    const window = new EventTarget(), document = new EventTarget(), audio = new EventTarget(), context = new EventTarget();
    const reduced = Object.assign(new EventTarget(), { matches: false });
    const activation = { hasBeenActive: activated };
    document.hidden = false;
    Object.assign(audio, { paused: false, ended: false, seeking: false, muted: false, volume: 1, readyState: 4 });
    Object.assign(context, { state: 'running', sampleRate: 48000 });
    const counters = { creates: 0, connects: 0, disconnects: 0, reads: 0, graphRequests: 0 };
    const signal = { amplitude: .2, bass: 200, mid: 100, treble: 50 };
    const analyser = {
        fftSize: 2048, frequencyBinCount: 1024,
        getByteFrequencyData(bins) {
            counters.reads++;
            for (let i = 0; i < bins.length; i++) { const hz = i * 48000 / 2048; bins[i] = hz < 180 ? signal.bass : hz < 3500 ? signal.mid : signal.treble; }
        },
        getFloatTimeDomainData(wave) { wave.fill(signal.amplitude); },
        disconnect() { counters.disconnects++; }
    };
    context.createAnalyser = () => { counters.creates++; return analyser; };
    const sourceNode = { connect(node) { assert.equal(node, analyser); counters.connects++; }, disconnect(node) { assert.equal(node, analyser); counters.disconnects++; } };
    const gain = { gain: { value: 1 } };
    vm.runInNewContext(source, { window, document, navigator: { userActivation: activation }, matchMedia: query => query.includes('reduced-motion') ? reduced : { matches: false }, AbortController, performance });
    const service = window.createMusicAnalysis({ audio, getAudioGraph: async ({ allowResume } = {}) => { counters.graphRequests++; if (fail) throw Error('unavailable'); if (requiresGesture && !allowResume) return null; return { context, source: sourceNode, gain }; } });
    return { service, audio, context, document, window, reduced, counters, signal, gain, activation };
}
test('suspended audio is not routed before a gesture, then one branch shares cached FFT reads', async () => {
    const f = fixture({ activated: false, requiresGesture: true });
    await tick(); assert.equal(f.counters.graphRequests, 1); assert.equal(f.counters.connects, 0); assert.equal(f.service.read(900).active, false);
    f.activation.hasBeenActive = true; f.document.dispatchEvent(new Event('pointerdown')); await tick();
    await Promise.all([f.service.connect(), f.service.connect()]);
    assert.equal(f.counters.creates, 1); assert.equal(f.counters.connects, 1);
    assert.equal(f.service.read(1000).active, true);
    f.service.read(1001); assert.equal(f.counters.reads, 1);
    f.service.dispose(); assert.equal(f.counters.disconnects, 2);
});
test('permitted autoplay starts analysis without a gesture or opening a player panel', async () => {
    const f = fixture({ activated: false }); await tick();
    assert.equal(f.activation.hasBeenActive, false);
    assert.equal(f.counters.creates, 1); assert.equal(f.counters.connects, 1);
    assert.equal(f.service.read(1000).active, true); assert.equal(f.audio.paused, false);
    f.service.dispose();
});
test('loud passages drive more energy than quiet passages; sustained tones do not generate repeated beats', async () => {
    const f = fixture(); await tick();
    f.signal.amplitude = .02;
    const soft = { ...f.service.read(1000) };
    f.signal.amplitude = .5;
    const strong = { ...f.service.read(1300) };
    assert.ok(strong.bass > soft.bass * 2); assert.ok(strong.loudness > soft.loudness * 5);
    const firstBeat = strong.beat;
    for (let t = 1320; t <= 4000; t += 20) f.service.read(t);
    assert.equal(f.service.read(4020).beat, firstBeat);
    f.signal.amplitude = 0; f.signal.bass = f.signal.mid = f.signal.treble = 0;
    for (let t = 4040; t < 5000; t += 20) f.service.read(t);
    assert.equal(f.service.read(5000).bass, 0);
    f.signal.amplitude = .5; f.signal.bass = 240;
    assert.equal(f.service.read(5300).beat, firstBeat + 1);
    f.service.dispose();
});
test('pause, mute, seek, hidden tabs, reduced motion and zero gain stop music reactions', async () => {
    const f = fixture(); await tick();
    for (const [object, key, stopped] of [[f.audio, 'paused', true], [f.audio, 'muted', true], [f.audio, 'seeking', true], [f.document, 'hidden', true], [f.reduced, 'matches', true], [f.gain.gain, 'value', 0]]) {
        const previous = object[key];
        assert.equal(f.service.read(1000).active, true);
        object[key] = stopped;
        const result = f.service.read(1001);
        assert.equal(result.active, false); assert.equal(result.bass, 0); assert.equal(result.pulse, 0);
        object[key] = previous;
    }
    f.service.dispose();
});
test('failed audio analysis leaves normal playback untouched', async () => {
    const f = fixture({ fail: true }); await tick();
    assert.equal(f.service.read(1000).active, false); assert.equal(f.audio.paused, false);
    assert.equal(f.counters.connects, 0); f.service.dispose();
});
