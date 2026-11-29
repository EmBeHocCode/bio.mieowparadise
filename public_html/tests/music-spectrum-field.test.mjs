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

test('raw envelopes preserve frequency information; group positions are deterministic', () => {
    const bass = create(), vocal = create(), duplicate = create();
    const low = step(bass, tone(130), 35), mid = step(vocal, tone(1400), 35);
    const rawLow = [...bass.frequencyLevels], rawMid = [...vocal.frequencyLevels];
    assert.ok(rawMid.indexOf(Math.max(...rawMid)) > rawLow.indexOf(Math.max(...rawLow)) + 12);
    assert.deepEqual(step(duplicate, tone(130), 35), low);
    assert.ok(low.filter(v => v > .04).length < low.length / 2);
});

test('frequency changes choose group positions; a sustained tone never travels on a loop', () => {
    const positions = new Set();
    for (const hz of [65, 90, 130, 200, 300, 450, 620, 900, 1800, 3600, 7200]) {
        const field = create(); step(field, tone(hz, 245), 45, { rms: .3, pulse: .4 });
        positions.add([...field.levels].indexOf(maximum(field)));
    }
    assert.ok(positions.size >= 7);
    assert.ok(Math.min(...positions) < 8 && Math.max(...positions) > 43);
    const held = create(), bins = tone(180, 245), steadyPositions = new Set();
    step(held, bins, 60, { rms: .3, pulse: .4 });
    for (let frame = 0; frame < 720; frame++) {
        held.update(bins, { rms: .3, pulse: .4, dt: 1 / 60 });
        if (frame % 15 === 0) steadyPositions.add([...held.levels].indexOf(maximum(held)));
    }
    assert.ok(Math.max(...steadyPositions) - Math.min(...steadyPositions) <= 1);
    step(held, bins, 150, { playing: false, rms: 0 });
    assert.ok([...held.levels, ...held.peaks].every(v => v === 0));
});

test('soft passages stay visibly smaller than strong passages', () => {
    const soft = create(), loud = create();
    step(soft, tone(600, 155), 60, { rms: .02 });
    step(loud, tone(600, 245), 60, { rms: .35, pulse: .5 });
    assert.ok(maximum(loud) > maximum(soft) * 4);
    assert.ok(maximum(loud) > .35);
    assert.ok([...loud.levels].every(v => Number.isFinite(v) && v >= 0 && v <= .96));
});

test('neighboring bars share a broad crest instead of isolated one-column spikes', () => {
    const field = create();
    step(field, tone(130, 245), 45, { rms: .3, pulse: .4 });
    const values = [...field.levels], top = Math.max(...values), center = values.indexOf(top);
    const at = offset => values[(center + offset + values.length) % values.length];
    assert.ok(at(-1) > top * .75 && at(1) > top * .75);
    assert.ok(at(-2) > top * .4 && at(2) > top * .4);
});

test('all columns share one beat envelope while connected groups follow the current spectrum', () => {
    const field = create(), bins = tone(180, 245);
    for (let frame = 0; frame < 120; frame++) {
        field.update(bins, { rms: .25, pulse: frame % 30 < 6 ? .8 : 0, dt: 1 / 60 });
        for (let i = 0; i < field.levels.length; i++) {
            if (field.levels[i] > .001) assert.ok(Math.abs(field.levels[i] / field.profile[i] - field.amplitude) < .000001);
        }
        assert.ok(Math.abs(maximum(field) - field.amplitude) < .000001);
    }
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

test('group attacks and recovery are fast enough for short percussion hits', () => {
    const field = create();
    step(field, tone(180, 245), 2, { rms: .35, pulse: .8 });
    const hit = maximum(field); assert.ok(hit > .25);
    step(field, new Uint8Array(1024), 8, { rms: 0, pulse: 0 });
    assert.ok(maximum(field) < hit * .1);
});
