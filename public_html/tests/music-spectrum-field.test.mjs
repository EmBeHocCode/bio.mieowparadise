import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

const window = {};
vm.runInNewContext(readFileSync(new URL('../js/music-spectrum-field.js', import.meta.url), 'utf8'), { window });
const create = options => window.createArtworkSpectrumField({ sampleRate: 48000, fftSize: 2048, ...options });
function tone(hz, value = 225) {
    const bins = new Uint8Array(1024), center = hz / (48000 / 2048);
    for (let i = Math.max(0, Math.floor(center - 2)); i <= Math.min(1023, Math.ceil(center + 2)); i++) bins[i] = Math.round(value * (1 - Math.abs(i - center) / 4));
    return bins;
}
const step = (field, bins, frames, options = {}) => { for (let i = 0; i < frames; i++) field.update(bins, { rms: .25, dt: 1 / 60, ...options }); return [...field.levels]; };
const maximum = field => Math.max(...field.levels);

test('real spectral peaks move from bass rows to vocal rows without random motion', () => {
    const bass = create(), vocal = create(), duplicate = create();
    const low = step(bass, tone(130), 35), mid = step(vocal, tone(1400), 35);
    assert.ok(mid.indexOf(Math.max(...mid)) > low.indexOf(Math.max(...low)) + 12);
    assert.deepEqual(step(duplicate, tone(130), 35), low);
    assert.ok(low.filter(v => v > .04).length < low.length / 2);
});

test('soft passages stay visibly smaller than strong passages', () => {
    const soft = create(), loud = create();
    step(soft, tone(600, 155), 60, { rms: .02 });
    step(loud, tone(600, 245), 60, { rms: .35, pulse: .5 });
    assert.ok(maximum(loud) > maximum(soft) * 4);
    assert.ok(maximum(loud) > .35);
    assert.ok([...loud.levels].every(v => Number.isFinite(v) && v >= 0 && v <= .96));
});

test('attacks are quick, release is smooth, and pause or zero gain settle to silence', () => {
    const field = create(), bins = tone(180, 245);
    step(field, bins, 4, { rms: .35, pulse: .6 });
    const hit = maximum(field); assert.ok(hit > .25);
    field.update(new Uint8Array(1024), { rms: 0, playing: false, dt: 1 / 60 });
    const falling = maximum(field); assert.ok(falling > 0 && falling < hit);
    step(field, bins, 90, { rms: .35, gain: 0 });
    assert.ok([...field.levels, ...field.peaks].every(v => v === 0));
});

test('mobile envelopes remain close to desktop at the same elapsed time and reset cleanly', () => {
    const desktop = create({ count: 40 }), mobile = create({ count: 40 }), bins = tone(900, 235);
    step(desktop, bins, 60, { dt: 1 / 60 }); step(mobile, bins, 30, { dt: 1 / 30 });
    assert.ok(Math.abs(maximum(desktop) - maximum(mobile)) < .06);
    mobile.reset(); assert.ok([...mobile.levels, ...mobile.peaks].every(v => v === 0));
    assert.equal(create({ count: 52 }).levels.length, 52);
});
