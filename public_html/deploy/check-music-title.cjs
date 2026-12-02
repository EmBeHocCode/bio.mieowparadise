/* Full font/layout + admin publication check using disposable local data only. */
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const assert = require('node:assert/strict'), { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..'), preview = process.env.BIO_PREVIEW || 'http://127.0.0.1:8787/';
(async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bio-title-check-'));
    const { createAdminServer } = await import(pathToFileURL(path.join(root, 'server/admin/server.mjs')));
    const app = await createAdminServer({ dataDir: directory });
    await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
    const api = `http://127.0.0.1:${app.server.address().port}`, password = crypto.randomBytes(24).toString('hex');
    const request = async (route, method = 'GET', body, headers = {}) => {
        const r = await fetch(api + route, { method, headers: { Origin: api, 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
        assert.ok(r.ok, `${method} ${route}: ${r.status}`); return r;
    };
    await request('/api/admin/setup', 'POST', { username: 'title-owner', password });
    const login = await request('/api/admin/login', 'POST', { username: 'title-owner', password });
    const headers = { Cookie: login.headers.getSetCookie()[0].split(';')[0], 'X-CSRF-Token': (await login.json()).csrf };
    const browser = await chromium.launch({ ...(process.env.BIO_BROWSER ? { executablePath: process.env.BIO_BROWSER } : {}), headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
    try {
        const context = await browser.newContext({ viewport: { width: 1440, height: 1050 }, permissions: ['local-network-access'] });
        const page = await context.newPage(), owner = await context.newPage(), errors = [], samples = [];
        for (const p of [page, owner]) p.on('pageerror', e => errors.push(e.message));
        // The simple local preview may not have a TTF MIME mapping yet.
        await page.route('**/assets/vendor/bungee-shade/BungeeShade-Regular.ttf', async route => route.fulfill({ contentType: 'font/ttf', body: await fs.readFile(path.join(root, 'assets/vendor/bungee-shade/BungeeShade-Regular.ttf')) }));
        await page.route(preview, async route => { const r = await route.fetch(); await route.fulfill({ response: r, body: (await r.text()).replace('https://bio-admin.mieowparadise.io.vn', api) }); });
        await page.goto(preview, { waitUntil: 'domcontentloaded' });
        await page.evaluate(() => MeowLiveContent.ready);
        await page.waitForFunction(() => document.querySelector('audio').readyState >= 2);
        await page.evaluate(() => { const a = document.querySelector('audio'); a.pause(); a.currentTime = 23.45; });
        const initial = await page.locator('audio').evaluate(a => ({ src: a.src, time: a.currentTime }));
        await page.locator('#profile-summary > .profile-card-grip').focus();await page.keyboard.press('ArrowUp');
        await page.waitForFunction(() => document.documentElement.dataset.overviewMusic === 'shown' && !document.documentElement.classList.contains('profile-layout-moving'));
        await page.evaluate(() => document.fonts.load('18px "Bungee Shade"'));
        await page.waitForFunction(() => document.fonts.check('18px "Bungee Shade"'));
        await owner.goto(api, { waitUntil: 'domcontentloaded' });
        await owner.getByLabel('Tên đăng nhập', { exact: true }).fill('title-owner');
        await owner.getByLabel('Mật khẩu', { exact: true }).fill(password);
        await owner.locator('#login-submit').click(); await owner.locator('#app').waitFor({ state: 'visible' });
        await owner.locator('[data-tab="appearance"]').click();
        await owner.evaluate(() => document.fonts.load('18px "Bungee Shade"'));
        for (const size of [12, 32, 18]) {
            await owner.getByLabel('Cỡ chữ gốc tên bài hát', { exact: true }).evaluate((input, size) => { input.value = size; input.dispatchEvent(new Event('input', { bubbles: true })); }, size);
            assert.equal(await owner.getByLabel('Nhập cỡ chữ tên bài hát', { exact: true }).inputValue(), String(size));
            await owner.locator('#save-button').click();
            await page.waitForFunction(size => MeowLiveContent.config.appearance.musicTitleSize === size, size);
            for (const title of ['Tìm em', 'Lệ Lưu Ly', 'Anh Chỉ Là Người Thay Thế - HuyPT Remix - MeowDev']) {
                const state = await (await request('/api/admin/bootstrap', 'GET', undefined, headers)).json();
                const track = state.config.music.playlists.flatMap(p => p.tracks).find(t => new URL(t.url, preview).href === initial.src);
                assert.ok(track); track.title = title;
                await request('/api/admin/config', 'PUT', { config: state.config }, { ...headers, 'If-Match': state.revision });
                await page.waitForFunction(title => document.querySelector('#music-title').textContent === title, title);
                await page.bringToFront();
                for (const width of [1440, 910, 390, 320]) {
                    await page.setViewportSize({ width, height: 1050 });
                    for (const mode of ['album', 'compact', 'console']) {
                        await page.evaluate(mode => {
                            const open = document.getElementById('music-content').classList.contains('active');
                            if (open !== (mode === 'console')) document.getElementById('music-toggle-btn').click();
                            if (mode !== 'console' && (document.documentElement.dataset.musicLayout === 'album') !== (mode === 'album')) document.querySelector('.profile-music-layout-toggle').click();
                        }, mode);
                        await page.waitForFunction(() => !document.documentElement.classList.contains('profile-layout-moving'));
                        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
                        await page.waitForTimeout(80);
                        const sample = await page.locator('#music-title').evaluate(el => {
                            const spans = [...el.children], r = el.getBoundingClientRect();
                            return { font: getComputedStyle(el).fontFamily, loaded: document.fonts.check('18px "Bungee Shade"'), px: parseFloat(getComputedStyle(el).fontSize), rows: new Set(spans.map(s => s.offsetTop)).size, phrases: spans.map(s => s.textContent), clipped: spans.some(s => s.scrollWidth > s.clientWidth + 1), overflow: document.documentElement.scrollWidth > innerWidth + 1, width: r.width, height: r.height, clientWidth: el.clientWidth, inline: el.getAttribute('style'), spans: spans.map(s => ({text:s.textContent,w:s.offsetWidth,scroll:s.scrollWidth,top:s.offsetTop})) };
                        });
                        assert.ok(sample.loaded && sample.font.includes('Bungee Shade'));
                        assert.ok(sample.rows <= 3 && !sample.clipped && !sample.overflow, JSON.stringify({ width, mode, title, size, ...sample }));
                        assert.ok(sample.phrases.every(p => p.split(' ').filter(w => /[\p{L}\p{N}]/u.test(w)).length >= 2));
                        samples.push({ width, mode, title, size, ...sample });
                    }
                }
                // Refresh the owner's editor revision after changes made by this test.
                await owner.reload({ waitUntil: 'domcontentloaded' });
                await owner.locator('#app').waitFor({ state: 'visible' });
                await owner.locator('[data-tab="appearance"]').click();
            }
        }
        const after = await page.locator('audio').evaluate(a => ({ src: a.src, time: a.currentTime }));
        assert.equal(after.src, initial.src); assert.ok(Math.abs(after.time - initial.time) < .05);
        for (const width of [1440, 390, 320]) {
            await owner.setViewportSize({ width, height: 1050 });
            assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
            for (const sample of ['Lệ Lưu Ly', 'Giới hạn của nỗi đau', 'Anh Chỉ Là Người Thay Thế - HuyPT Remix - MeowDev']) await owner.getByLabel('Mẫu tên bài hát', { exact: true }).selectOption(sample);
        }
        if (process.env.BIO_QA_OUTPUT) {
            await fs.mkdir(process.env.BIO_QA_OUTPUT, { recursive: true });
            await page.screenshot({ path: path.join(process.env.BIO_QA_OUTPUT, 'bio-song-title.png'), fullPage: true });
            await owner.screenshot({ path: path.join(process.env.BIO_QA_OUTPUT, 'admin-song-title.png'), fullPage: true });
        }
        assert.deepEqual(errors, []);
        console.log(JSON.stringify({ passed: true, font: 'Bungee Shade', combinations: samples.length, sizes: [12, 18, 32], widths: [320, 390, 910, 1440], modes: ['album', 'compact', 'console'], noSingleWordWrap: true, noClipping: true, audioPreserved: true, errors }));
        await context.close();
    } finally {
        await browser.close(); app.server.closeAllConnections(); await app.close();
        if (path.dirname(path.resolve(directory)) !== path.resolve(os.tmpdir()) || !path.basename(directory).startsWith('bio-title-check-')) throw new Error('Invalid test directory');
        await fs.rm(directory, { recursive: true, force: true });
    }
})().catch(e => { console.error(e); process.exitCode = 1; });
