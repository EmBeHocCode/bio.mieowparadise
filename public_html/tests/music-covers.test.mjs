import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../js/music-covers.js', import.meta.url), 'utf8');
const base = 'https://embehoccode.github.io/bio.mieowparadise/';
const coverFolder = base + 'assets/cover-png/';
const response = (images, ok = true) => ({ ok, headers: { get: () => 'application/json' }, json: async () => ({ images }) });

test('small and non-square managed covers fill the frame; each saved scale applies without changing assignment', async () => {
    const values = {}, cover = { id: 'owner-cover', url: 'https://media.example/cover.png', fit: 'cover', scale: 1 };
    const fixture = await create(() => { throw new Error('Managed covers must not fetch a static catalog'); }, {
        window: { MeowLiveContent: { config: { covers: [cover] } } },
        image: { parentElement: { clientWidth: 320, clientHeight: 320 }, naturalWidth: 64, naturalHeight: 32, style: { setProperty(key, value) { values[key] = value; } } }
    });
    fixture.controller.setTrack('track-one', 'Track');
    assert.equal(values['--cover-image-width'], '640px'); assert.equal(values['--cover-image-height'], '320px');
    assert.equal(fixture.image.src, cover.url);
    cover.fit = 'contain'; cover.scale = 1.5;
    cover.x = 100; cover.y = -100;
    fixture.document.dispatchEvent(new Event('bio:coverschange'));
    assert.equal(values['--cover-image-width'], '480px'); assert.equal(values['--cover-image-height'], '240px');
    assert.equal(values['--cover-image-x'], '80px'); assert.equal(values['--cover-image-y'], '-40px');
    assert.equal(fixture.image.src, cover.url); assert.equal(fixture.requests.length, 0);
    fixture.controller.dispose();
});

async function create(fetcher, options = {}) {
    const requests = [];
    const window = { addEventListener() {}, removeEventListener() {}, ...options.window };
    const image = Object.assign(new EventTarget(), { src: coverFolder + 'avt1.png', alt: '', ...options.image });
    const audio = Object.assign(new EventTarget(), { currentTime: 0, paused: false }, options.audio);
    const document = Object.assign(new EventTarget(), { baseURI: base });
    vm.runInNewContext(readFileSync(new URL('../js/image-framing.js', import.meta.url), 'utf8'), { window });
    vm.runInNewContext(source, {
        window, document, URL, AbortController, setTimeout, clearTimeout,
        fetch: async (url, options) => { requests.push(url); return fetcher(url, options); },
    });
    const controller = window.createMusicCoverController(image, { audio });
    await new Promise(resolve => setImmediate(resolve));
    const seek = seconds => { audio.currentTime = seconds; audio.dispatchEvent(new Event('timeupdate')); };
    return { image, controller, requests, window, document, audio, seek };
}

test('pending audio starts before cover downloads; only the current song paints when audio becomes ready', async () => {
    const probes = [];
    class Probe { constructor() { probes.push(this); } decode() { return Promise.resolve(); } }
    const fixture = await create(() => response(['a','b','c','d'].map(file => ({ file: file + '.png' }))), {
        window: { Image: Probe }, audio: { readyState: 0 }
    });
    fixture.controller.setTrack('one', 'One');
    fixture.controller.setTrack('two', 'Two');
    assert.equal(probes.length, 0, 'Decorative images must not compete with initial audio');
    fixture.audio.readyState = 2;
    fixture.audio.dispatchEvent(new Event('loadeddata'));
    assert.equal(probes.length, 2);
    await probes[0].onload(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(fixture.image.alt, 'Ảnh bìa: Two');
    fixture.controller.dispose();
});

test('static cover catalog works under a GitHub project subpath without PHP', async () => {
    const { image, controller, requests } = await create(() => response([{ file: 'cover a.png', version: 'hash1' }]));
    controller.setTrack('one', 'One');
    assert.deepEqual(requests, [coverFolder + 'catalog.json']);
    assert.equal(image.src, coverFolder + 'cover%20a.png?v=hash1');
    controller.dispose();
});

test('missing static catalog falls back to the existing PHP folder contract', async () => {
    const { image, controller, requests } = await create(url => url.endsWith('catalog.json') ? response([], false) : response([{ file: 'old.png', version: '2' }]));
    controller.setTrack('one', 'One');
    assert.deepEqual(requests, [coverFolder + 'catalog.json', coverFolder]);
    assert.equal(image.src, coverFolder + 'old.png?v=2');
    controller.dispose();
});

test('catalog cannot select external, parent, hidden or executable paths', async () => {
    const { image, controller } = await create(() => response([
        { file: '../outside.png' }, { file: 'https://example.com/a.png' },
        { file: '.hidden.png' }, { file: 'index.php' }, { file: 'valid.png', version: '1' },
    ]));
    controller.setTrack('one', 'One');
    assert.equal(image.src, coverFolder + 'valid.png?v=1');
    controller.dispose();
});

test('each track keeps two distinct covers; all images are used before repeating across tracks', async () => {
    const { image, controller, seek } = await create(() => response(['a','b','c','d','e','f'].map(file => ({ file: file + '.png' }))));
    const pairs = [];
    for (const id of ['one', 'two', 'three']) {
        seek(0); controller.setTrack(id, id);
        const first = image.src;
        seek(9.99); assert.equal(image.src, first);
        seek(10); const second = image.src; assert.notEqual(second, first);
        seek(20); assert.equal(image.src, first);
        pairs.push([first, second]);
    }
    assert.equal(new Set(pairs.flat()).size, 6);
    seek(0); controller.setTrack('two', 'Two'); assert.equal(image.src, pairs[1][0]);
    seek(30); assert.equal(image.src, pairs[1][1]);
    controller.dispose();
});

test('an odd-sized pool uses its final unused image before refilling and never duplicates within a pair', async () => {
    const { image, controller, seek } = await create(() => response(['a','b','c','d','e'].map(file => ({ file: file + '.png' }))));
    const drawn = [];
    for (const id of ['one', 'two', 'three']) {
        seek(0); controller.setTrack(id, id); drawn.push(image.src);
        seek(10); assert.notEqual(image.src, drawn.at(-1)); drawn.push(image.src);
    }
    assert.equal(new Set(drawn.slice(0, 5)).size, 5);
    assert.ok(drawn.slice(0, 5).includes(drawn[5]));
    controller.dispose();
});

test('one available image stays stable; pause, seek, clear and disposal do not run a wall-clock slideshow', async () => {
    const { image, controller, audio, seek } = await create(() => response([{ file: 'only.png' }]));
    controller.setTrack('one', 'One'); const source = image.src;
    audio.paused = true; seek(10); assert.equal(image.src, source);
    seek(0); assert.equal(image.src, source);
    controller.clearTrack(); seek(30); assert.ok(image.src.endsWith('cover-placeholder.svg'));
    controller.setTrack('one', 'One'); assert.equal(image.src, source);
    controller.dispose(); seek(20); assert.equal(image.src, source);
});

test('new managed images retire old shortage duplicates while keeping the first stable pair', async () => {
    const covers = ['a','b'].map(id => ({ id, url: `https://media.example/${id}.png` }));
    const { image, controller, seek, document } = await create(() => response([]), { window: { MeowLiveContent: { config: { covers } } } });
    const pair = id => { seek(0); controller.setTrack(id, id); const a = image.src; seek(10); return [a, image.src]; };
    const first = pair('one'); pair('two'); pair('three');
    covers.push(...['c','d','e','f'].map(id => ({ id, url: `https://media.example/${id}.png` })));
    document.dispatchEvent(new Event('bio:coverschange'));
    const updated = [pair('one'), pair('two'), pair('three')];
    assert.deepEqual(updated[0], first);
    assert.equal(new Set(updated.flat()).size, 6);
    covers.splice(0, covers.length, ...covers.filter(cover => cover.url !== image.src));
    document.dispatchEvent(new Event('bio:coverschange'));
    assert.ok(covers.some(cover => cover.url === image.src));
    controller.dispose();
});

test('a slow preload from a skipped track cannot replace the active track artwork', async () => {
    const probes = [];
    class Probe { constructor() { probes.push(this); } decode() { return Promise.resolve(); } }
    const { image, controller, seek } = await create(() => response(['a','b','c','d'].map(file => ({ file: file + '.png' }))), { window: { Image: Probe } });
    controller.setTrack('one', 'One'); const stale = probes[0];
    controller.setTrack('two', 'Two'); const active = probes[2];
    await active.onload(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(image.src, active.src);
    await stale.onload(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(image.src, active.src);
    seek(10); const second = probes[3];
    seek(0);
    await second.onload(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(image.src, active.src);
    controller.dispose();
});

test('failed preloads are replaced from unused images and clearing a track cancels pending swaps', async () => {
    const probes = [];
    class Probe { constructor() { probes.push(this); } decode() { return Promise.resolve(); } }
    const fixture = await create(() => response(['a','b','c'].map(file => ({ file: file + '.png' }))), { window: { Image: Probe } });
    fixture.controller.setTrack('one', 'One');
    const failed = probes[0]; failed.onerror();
    await new Promise(resolve => setImmediate(resolve));
    const replacement = probes[1];
    await replacement.onload(); await new Promise(resolve => setImmediate(resolve));
    assert.notEqual(fixture.image.src, failed.src);
    assert.equal(fixture.image.src, replacement.src);
    fixture.seek(10); const pending = probes[2];
    fixture.controller.clearTrack();
    await pending.onload(); await new Promise(resolve => setImmediate(resolve));
    assert.ok(fixture.image.src.endsWith('cover-placeholder.svg'));
    fixture.controller.dispose();
});

test('crossfades fit the decoded incoming aspect ratio before the visible image fires load', async () => {
    const probes = [], values = {};
    class Probe { constructor() { probes.push(this); } decode() { return Promise.resolve(); } }
    const { controller, seek } = await create(() => response([{ file: 'a.png' }, { file: 'b.png' }]), {
        window: { Image: Probe },
        image: { parentElement: { clientWidth: 320, clientHeight: 320 }, naturalWidth: 800, naturalHeight: 400,
            style: { setProperty(key, value) { values[key] = value; } } }
    });
    controller.setTrack('one', 'One');
    Object.assign(probes[0], { naturalWidth: 1600, naturalHeight: 400 });
    await probes[0].onload(); await new Promise(resolve => setImmediate(resolve));
    assert.equal(values['--cover-image-width'], '1280px'); assert.equal(values['--cover-image-height'], '320px');
    Object.assign(probes[1], { naturalWidth: 400, naturalHeight: 1600 });
    await probes[1].onload(); await new Promise(resolve => setImmediate(resolve));
    seek(10);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(values['--cover-image-width'], '320px'); assert.equal(values['--cover-image-height'], '1280px');
    controller.dispose();
});

test('empty catalogs preserve initial artwork; clearing a track uses the placeholder', async () => {
    const { image, controller } = await create(() => response([]));
    controller.setTrack('one', 'One');
    assert.equal(image.src, coverFolder + 'avt1.png');
    controller.clearTrack();
    assert.equal(image.src, base + 'assets/music/cover-placeholder.svg');
    controller.dispose();
});
