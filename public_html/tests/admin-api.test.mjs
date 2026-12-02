import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import { createAdminServer } from '../server/admin/server.mjs';
import { ContentStore } from '../server/admin/store.mjs';
import { seed, validateConfig } from '../server/admin/schema.mjs';

async function fixture(t, options = {}) {
    const parent = resolve(tmpdir()), directory = await mkdtemp(join(parent, 'meow-bio-admin-test-'));
    const app = await createAdminServer({ dataDir: directory, ...options });
    await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${app.server.address().port}`;
    t.after(async () => {
        app.server.closeAllConnections(); await app.close();
        if (dirname(resolve(directory)) !== parent || !basename(directory).startsWith('meow-bio-admin-test-')) throw new Error('Test cleanup path escaped its dedicated directory.');
        await rm(directory, { recursive: true, force: true });
    });
    let cookie = '', csrf = '';
    const request = (path, method = 'GET', body, headers = {}) => fetch(base + path, { method, headers: { ...(method !== 'GET' ? { Origin: options.publicOrigin || base } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(csrf ? { 'X-CSRF-Token': csrf } : {}), ...(body && !(body instanceof Uint8Array) ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body) });
    async function login() {
        const password = randomBytes(20).toString('hex');
        assert.equal((await request('/api/admin/setup', 'POST', { username: 'owner-test', password }, { Origin: base })).status, 201);
        const result = await request('/api/admin/login', 'POST', { username: 'owner-test', password }); assert.equal(result.status, 200);
        cookie = result.headers.getSetCookie()[0].split(';')[0]; csrf = (await result.json()).csrf;
        const account = await readFile(join(directory, 'account.json'), 'utf8'); assert.equal(account.includes(password), false);
        return result;
    }
    const snapshot = async () => (await request('/api/admin/bootstrap')).json();
    return { app, base, directory, request, login, snapshot, anonymous: (path, options) => fetch(base + path, options) };
}

test('song title size is backward compatible, validated, published and persisted', async t => {
    const legacy = structuredClone(seed.config); delete legacy.appearance.musicTitleSize;
    assert.equal(validateConfig(legacy).appearance.musicTitleSize, 18);
    for (const value of [11, 33, '24', null]) {
        const invalid = structuredClone(seed.config); invalid.appearance.musicTitleSize = value;
        if (value === null) assert.equal(validateConfig(invalid).appearance.musicTitleSize, 18);
        else assert.throws(() => validateConfig(invalid), /musicTitleSize/);
    }
    const f = await fixture(t); await f.login();
    const before = await f.snapshot(); before.config.appearance.musicTitleSize = 28;
    const saved = await f.request('/api/admin/config', 'PUT', { config: before.config }, { 'If-Match': before.revision });
    assert.equal(saved.status, 200);
    assert.equal((await (await f.request('/api/public/site')).json()).config.appearance.musicTitleSize, 28);
    assert.equal((await new ContentStore(f.directory).init()).state.config.appearance.musicTitleSize, 28);
    const font = await f.request('/music-title-font.ttf'); assert.equal(font.status, 200); assert.equal(font.headers.get('content-type'), 'font/ttf');
    assert.ok((await font.arrayBuffer()).byteLength > 10000);
    assert.equal((await f.request('/music-title.js')).status, 200);
    const preview = await f.request('/title-preview.html');
    assert.equal(preview.status, 200); assert.match(preview.headers.get('content-security-policy'), /frame-ancestors 'self'/);
    assert.match((await f.request('/')).headers.get('content-security-policy'), /frame-ancestors 'none'/);
    for (const route of ['/title-preview.js','/title-preview.css','/css/music-artwork.css','/css/music-instrumental-scene.css','/profile-music-stage.js']) assert.equal((await f.request(route)).status, 200);
    const source = await f.request('/title-preview-source.txt'); assert.match(source.headers.get('content-type'), /text\/plain/);
});

test('lyric font size defaults for legacy data, validates, publishes and persists', async t => {
    const legacy = structuredClone(seed.config); delete legacy.appearance.musicLyricSize;
    assert.equal(validateConfig(legacy).appearance.musicLyricSize, 18);
    for (const value of [11, 33, '24', NaN]) {
        const config = structuredClone(seed.config); config.appearance.musicLyricSize = value;
        assert.throws(() => validateConfig(config), /musicLyricSize/);
    }
    const f = await fixture(t); await f.login();
    const before = await f.snapshot(); before.config.appearance.musicLyricSize = 24;
    assert.equal((await f.request('/api/admin/config', 'PUT', { config: before.config }, { 'If-Match': before.revision })).status, 200);
    assert.equal((await (await f.request('/api/public/site')).json()).config.appearance.musicLyricSize, 24);
    assert.equal((await new ContentStore(f.directory).init()).state.config.appearance.musicLyricSize, 24);
});

test('admin is closed before login; setup requires localhost and passwords are hashed', async t => {
    const f = await fixture(t);
    assert.equal((await f.request('/api/admin/bootstrap')).status, 401);
    assert.equal((await f.request('/api/admin/setup', 'POST', { username: 'owner', password: 'not-used-fixture' }, { Origin: 'https://outside.example' })).status, 403);
    const login = await f.login();
    assert.match(login.headers.getSetCookie()[0], /HttpOnly/); assert.match(login.headers.getSetCookie()[0], /SameSite=Strict/);
    const publicData = await (await f.request('/api/public/site')).json();
    assert.equal(publicData.config.profile.displayName, seed.config.profile.displayName); assert.equal('account' in publicData, false); assert.equal('csrf' in publicData, false);
    assert.equal((await f.request('/api/admin/setup', 'POST', { username: 'owner', password: 'not-used-fixture' })).status, 409);
});

test('public visitor counter deduplicates, restricts registration origins and leaves owner content untouched', async t => {
    const f = await fixture(t, { publicBase: 'https://bio.example/' }); await f.login();
    const before = await f.snapshot(), visitorId = '5d9d5b10-8ae6-4fa6-a353-93b913d550da';
    assert.deepEqual(await (await f.request('/api/public/visits')).json(), { count: 0 });
    assert.equal((await f.request('/api/public/visits', 'OPTIONS', undefined, { Origin: 'https://bio.example' })).status, 204);
    assert.equal((await f.request('/api/public/visits', 'OPTIONS', undefined, { Origin: 'https://outside.example' })).status, 403);
    assert.equal((await f.request('/api/public/visits', 'POST', { visitorId }, { Origin: 'https://outside.example' })).status, 403);
    assert.equal((await f.request('/api/public/visits', 'POST', { visitorId: '../x' }, { Origin: 'https://bio.example' })).status, 400);
    const first = await f.request('/api/public/visits', 'POST', { visitorId }, { Origin: 'https://bio.example' });
    assert.equal(first.headers.get('Access-Control-Allow-Origin'), 'https://bio.example');
    assert.deepEqual(await first.json(), { count: 1, counted: true });
    const repeats = await Promise.all(Array.from({ length: 8 }, () => f.request('/api/public/visits', 'POST', { visitorId }, { Origin: 'https://bio.example' }).then(r => r.json())));
    assert.ok(repeats.every(value => value.count === 1 && value.counted === false));
    assert.deepEqual(await (await f.request('/api/public/visits', 'POST', { visitorId: '818e8854-6f55-473a-9924-4a1d3cffaf30' }, { Origin: 'https://bio.example' })).json(), { count: 2, counted: true });
    assert.deepEqual(await (await f.request('/api/public/visits')).json(), { count: 2 });
    const after = await f.snapshot();
    assert.equal(after.revision, before.revision); assert.equal(after.publicVersion, before.publicVersion); assert.deepEqual(after.config, before.config);
});

test('CSRF and Origin checks protect writes, and stale tabs cannot overwrite a new revision', async t => {
    const f = await fixture(t); await f.login(); const snapshot = await f.snapshot();
    const config = structuredClone(snapshot.config); config.profile.displayName = 'Updated owner';
    assert.equal((await f.request('/api/admin/config', 'PUT', config, { 'If-Match': snapshot.revision, 'X-CSRF-Token': 'wrong' })).status, 403);
    assert.equal((await f.request('/api/admin/config', 'PUT', config, { 'If-Match': snapshot.revision, Origin: 'https://outside.example' })).status, 403);
    const writes = await Promise.all([f.request('/api/admin/config', 'PUT', config, { 'If-Match': snapshot.revision }), f.request('/api/admin/config', 'PUT', snapshot.config, { 'If-Match': snapshot.revision })]);
    assert.deepEqual(writes.map(r => r.status).sort(), [200, 409]);
    const saved = await f.snapshot(); assert.equal(saved.history.length, 1);
    const restarted = await new ContentStore(f.directory).init(); assert.equal(restarted.state.revision, saved.revision);
});

test('schema rejects executable URLs, traversal and duplicate object IDs', () => {
    for (const value of ['javascript:alert(1)', 'data:text/html,<script>1</script>', './assets/../account.json', '/assets/%2e%2e/account.json']) {
        const config = structuredClone(seed.config); config.projects[0].image = value;
        assert.throws(() => validateConfig(config));
    }
    const duplicate = structuredClone(seed.config); duplicate.projects.push(structuredClone(duplicate.projects[0])); assert.throws(() => validateConfig(duplicate));
    const text = structuredClone(seed.config); text.profile.displayName = '<img src=x onerror=alert(1)>';
    assert.equal(validateConfig(text).profile.displayName, text.profile.displayName, 'Text is stored as text and must be escaped by the renderer.');
});

test('new media is private until referenced; public audio/image delivery supports CORS and Range', async t => {
    const f = await fixture(t); await f.login();
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lV8AAAAASUVORK5CYII=', 'base64');
    const upload = await f.request('/api/admin/upload', 'POST', png, { 'X-File-Name': 'sample.png', 'Content-Type': 'image/png' }); assert.equal(upload.status, 201);
    const media = (await upload.json()).media;
    assert.equal((await f.anonymous(`/media/${media.id}`)).status, 404);
    const partial = await f.request(`/media/${media.id}`, 'GET', undefined, { Range: 'bytes=0-7' }); assert.equal(partial.status, 206);
    assert.equal(partial.headers.get('Access-Control-Allow-Origin'), '*'); assert.match(partial.headers.get('Content-Range'), /^bytes 0-7\//);
    assert.deepEqual(Buffer.from(await partial.arrayBuffer()), png.subarray(0, 8));
    const snapshot = await f.snapshot(); snapshot.config.covers.push({ id: 'test-cover', name: 'Sample', url: media.url, enabled: true });
    assert.equal((await f.request('/api/admin/config', 'PUT', snapshot.config, { 'If-Match': snapshot.revision })).status, 200);
    assert.equal((await f.anonymous(`/media/${media.id}`)).status, 200);
    assert.equal((await f.request(`/media/${media.id}`, 'GET', undefined, { Range: 'bytes=999999-' })).status, 416);
    assert.equal((await f.anonymous('/media/%2e%2e/account.json')).status, 404);
    assert.equal((await f.request(`/api/admin/media/${media.id}`, 'PATCH', { trashed: true })).status, 409);
});

test('upload rejects unexpected bytes and filename traversal without publishing a file', async t => {
    const f = await fixture(t); await f.login();
    assert.equal((await f.request('/api/admin/upload', 'POST', Buffer.from('not an image'), { 'X-File-Name': 'bad.png' })).status, 400);
    assert.equal((await f.request('/api/admin/upload', 'POST', Buffer.from('bad'), { 'X-File-Name': '../account.png' })).status, 400);
    assert.equal((await f.snapshot()).media.length, 0);
});

test('a new track and its timed lyrics publish atomically and can be restored', async t => {
    const f = await fixture(t); await f.login(); const before = await f.snapshot();
    const config = structuredClone(before.config), id = 'new-test-track', text = '[00:01.35]Dòng lời có dấu.\n[00:03.20]Dòng thứ hai.\n';
    config.music.playlists[0].tracks.push({ id, file: 'new.mp3', title: 'Bài mới', url: './assets/music/Remix-music/01-anhchilanguoithaythe.mp3', enabled: true });
    assert.equal((await f.request('/api/admin/config', 'PUT', { config, lyrics: { [id]: text } }, { 'If-Match': before.revision })).status, 200);
    const published = await (await f.request('/api/public/site')).json(), track = published.config.music.playlists[0].tracks.find(t => t.id === id);
    assert.ok(track.lyricsUrl); assert.equal(await (await f.anonymous(new URL(track.lyricsUrl).pathname)).text(), text);
    const after = await f.snapshot(); assert.equal(after.history.length, 1);
    assert.equal((await f.request(`/api/admin/restore/${after.history[0].id}`, 'POST', {}, { 'If-Match': after.revision })).status, 200);
    assert.equal((await f.anonymous(`/lyrics/${id}.lrc`)).status, 404); assert.equal((await f.snapshot()).history.length, 2);
});

test('disabled entries stay in the editor but are removed from public data', async t => {
    const f = await fixture(t); await f.login(); const before = await f.snapshot();
    before.config.projects[0].enabled = false; before.config.music.playlists[0].enabled = false; before.config.covers[0].enabled = false;
    assert.equal((await f.request('/api/admin/config', 'PUT', before.config, { 'If-Match': before.revision })).status, 200);
    const publicData = await (await f.request('/api/public/site')).json();
    assert.equal(publicData.config.projects.some(p => p.id === before.config.projects[0].id), false);
    assert.equal(publicData.config.music.playlists.some(p => p.id === before.config.music.playlists[0].id), false);
    assert.equal(publicData.config.covers.some(c => c.id === before.config.covers[0].id), false);
    assert.equal((await f.snapshot()).config.projects.length, before.config.projects.length);
});

test('production sessions use Secure cookies and do not expose setup to the public host', async t => {
    const f = await fixture(t, { publicOrigin: 'https://bio-admin.example' });
    assert.equal((await f.request('/api/admin/setup', 'POST', { username: 'owner', password: 'not-used-fixture' }, { Origin: 'https://bio-admin.example', Host: 'bio-admin.example' })).status, 403);
    const login = await f.login(); assert.match(login.headers.getSetCookie()[0], /; Secure/); assert.match(login.headers.getSetCookie()[0], /^__Host-/);
});

test('profile and cover image adjustments persist; invalid zoom or fit are refused', async t => {
    const f = await fixture(t); await f.login(); const before = await f.snapshot();
    before.config.covers[0].fit = 'contain'; before.config.covers[0].scale = 1.65;
    before.config.profile.imageAdjustments.avatar = { fit: 'cover', scale: 1.4, x: 20, y: -45 };
    before.config.profile.imageAdjustments.frame = { fit: 'contain', scale: 1.1 };
    before.config.covers[0].x = -35; before.config.covers[0].y = 80;
    assert.equal((await f.request('/api/admin/config', 'PUT', before.config, { 'If-Match': before.revision })).status, 200);
    const data = await (await f.request('/api/public/site')).json();
    assert.equal(data.config.covers[0].fit, 'contain'); assert.equal(data.config.covers[0].scale, 1.65);
    assert.equal(data.config.profile.imageAdjustments.avatar.scale, 1.4); assert.equal(data.config.profile.imageAdjustments.frame.scale, 1.1);
    assert.equal(data.config.profile.imageAdjustments.avatar.y, -45); assert.equal(data.config.covers[0].x, -35); assert.equal(data.config.covers[0].y, 80);
    const invalid = structuredClone(before.config); invalid.covers[0].scale = 9;
    assert.throws(() => validateConfig(invalid)); invalid.covers[0].scale = 1; invalid.covers[0].fit = 'stretch';
    assert.throws(() => validateConfig(invalid));
    invalid.profile.imageAdjustments.frame.scale = 1; invalid.covers[0].y = 101;
    assert.throws(() => validateConfig(invalid));
    invalid.covers[0].fit = 'cover'; invalid.profile.imageAdjustments.frame.scale = 8;
    assert.throws(() => validateConfig(invalid));
});
