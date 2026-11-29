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
    const image = { src: coverFolder + 'avt1.png', alt: '', addEventListener() {}, removeEventListener() {}, ...options.image };
    const document = Object.assign(new EventTarget(), { baseURI: base });
    vm.runInNewContext(readFileSync(new URL('../js/image-framing.js', import.meta.url), 'utf8'), { window });
    vm.runInNewContext(source, {
        window, document, URL, AbortController, setTimeout, clearTimeout,
        fetch: async (url, options) => { requests.push(url); return fetcher(url, options); },
    });
    const controller = window.createMusicCoverController(image);
    await new Promise(resolve => setImmediate(resolve));
    return { image, controller, requests, window, document };
}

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

test('covers stay stable per track and do not repeat before the available bag is exhausted', async () => {
    const { image, controller } = await create(() => response([{ file: 'a.png' }, { file: 'b.png' }]));
    controller.setTrack('one', 'One');
    const first = image.src;
    controller.setTrack('two', 'Two');
    assert.notEqual(image.src, first);
    controller.setTrack('one', 'One');
    assert.equal(image.src, first);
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
