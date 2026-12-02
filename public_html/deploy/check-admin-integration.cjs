/* Run against a local Bio preview. Uses only a disposable owner account/data dir. */
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const assert = require('node:assert/strict'), crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..'), preview = process.env.BIO_PREVIEW || 'http://127.0.0.1:8787/';
(async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bio-admin-integration-'));
    const { createAdminServer } = await import(pathToFileURL(path.join(root, 'server/admin/server.mjs')));
    const app = await createAdminServer({ dataDir: directory });
    await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
    const api = `http://127.0.0.1:${app.server.address().port}`;
    const password = crypto.randomBytes(24).toString('hex');
    const call = async (route, method = 'GET', body, extra = {}) => {
        const response = await fetch(api + route, { method, headers: { Origin: api, ...extra }, body });
        assert.ok(response.ok, `${method} ${route}: ${response.status} ${response.ok ? '' : await response.text()}`); return response;
    };
    await call('/api/admin/setup', 'POST', JSON.stringify({ username: 'integration-owner', password }));
    const login = await call('/api/admin/login', 'POST', JSON.stringify({ username: 'integration-owner', password }));
    const headers = { Cookie: login.headers.getSetCookie()[0].split(';')[0], 'X-CSRF-Token': (await login.json()).csrf, 'Content-Type': 'application/json' };
    const browser = await chromium.launch({ ...(process.env.BIO_BROWSER ? { executablePath: process.env.BIO_BROWSER } : {}), headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
    try {
        const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ['local-network-access'] });
        const page = await context.newPage(), errors = [];
        page.on('pageerror', error => { errors.push(error.message); console.error('Browser error:', error.message); });
        page.on('requestfailed', request => { if (request.url().includes('/api/public/')) console.error('API request failed:', request.url(), request.failure()); });
        page.on('response', async response => { if (response.url().includes('/api/public/site')) console.log('Public API response:', response.status()); });
        page.on('console', message => { if (message.type() === 'error') console.error('Console:', message.text()); });
        await page.route(preview, async route => {
            const response = await route.fetch();
            await route.fulfill({ response, body: (await response.text()).replace('https://bio-admin.mieowparadise.io.vn', api) });
        });
        await page.goto(preview, { waitUntil: 'domcontentloaded' });
        console.log('Public API direct:', (await call('/api/public/site')).status);
        try { await page.waitForFunction(() => window.MeowLiveContent?.config && document.querySelector('#bg-music').getAttribute('src')); }
        catch (error) { console.error(await page.evaluate(() => ({ endpoint: document.querySelector('[name="bio-content-api"]')?.content, config: !!window.MeowLiveContent?.config, music: window.MEOW_MUSIC_LIBRARY?.playlists?.length, src: document.querySelector('#bg-music')?.getAttribute('src') }))); throw error; }
        assert.equal(await page.locator('#experience .project-item').count(), 6);
        assert.equal(await page.locator('#skills .tech-item').count(), 6);
        await page.waitForFunction(() => document.querySelector('#bg-music').readyState >= 1);
        await page.evaluate(() => { const audio = document.querySelector('#bg-music'); audio.pause(); audio.currentTime = 23.45; });
        let state = await (await call('/api/admin/bootstrap', 'GET', undefined, headers)).json();
        const audioBefore = await page.locator('#bg-music').evaluate(audio => ({ src: audio.src, time: audio.currentTime }));
        state.config.profile.displayName = 'Meow Live Test';
        state.config.content['about.paragraph.0.0'].vi = '<img src=x onerror="window.cmsInjection=true"> Nội dung được giữ dạng chữ.';
        state.config.projects[0].title = 'Project updated live';
        state.config.appearance.coverPulsePercent = 4;
        const save = async lyrics => call('/api/admin/config', 'PUT', JSON.stringify({ config: state.config, lyrics }), { ...headers, 'If-Match': state.revision });
        await save({});
        await page.waitForFunction(() => document.querySelector('.name').textContent.includes('Meow Live Test'));
        await page.waitForFunction(() => document.querySelector('#experience .project-title').textContent === 'Project updated live');
        assert.equal(await page.locator('[data-content-key="about.paragraph.0.0"] img').count(), 0);
        assert.equal(await page.evaluate(() => window.cmsInjection), undefined);
        assert.match(await page.title(), /^Meow Live Test/);
        const audioAfter = await page.locator('#bg-music').evaluate(audio => ({ src: audio.src, time: audio.currentTime }));
        assert.equal(audioAfter.src, audioBefore.src); assert.ok(Math.abs(audioAfter.time - audioBefore.time) < .05);
        state = await (await call('/api/admin/bootstrap', 'GET', undefined, headers)).json();
        const sourceTrack = state.config.music.playlists.flatMap(p => p.tracks).find(t => new URL(t.url, preview).href === audioBefore.src);
        sourceTrack.title = 'Renamed without interrupting audio';
        await save({ [sourceTrack.id]: '[00:00.00] Dòng mới\n[00:23.00] Lời đã sửa trực tiếp.' });
        await page.waitForFunction(() => document.querySelector('#music-title').textContent === 'Renamed without interrupting audio');
        assert.ok(Math.abs((await page.locator('#bg-music').evaluate(a => a.currentTime)) - audioBefore.time) < .05);
        await page.locator('#music-toggle-btn').click({ force: true });
        await page.waitForFunction(() => document.querySelector('#music-lyrics').textContent.includes('Lời đã sửa trực tiếp.'));
        await page.locator('#music-close').click({ force: true });
        const png = Buffer.from(await page.evaluate(() => {
            const canvas = document.createElement('canvas'); canvas.width = 80; canvas.height = 320;
            const c = canvas.getContext('2d'); ['#ec3369', '#13ac99', '#3956cd', '#e6be3c'].forEach((color, index) => { c.fillStyle = color; c.fillRect(0, index * 80, 80, 80); });
            return canvas.toDataURL('image/png').split(',')[1];
        }), 'base64');
        const uploaded = await (await call('/api/admin/upload', 'POST', png, { ...headers, 'X-File-Name': 'integration.png', 'Content-Type': 'image/png' })).json();
        state = await (await call('/api/admin/bootstrap', 'GET', undefined, headers)).json();
        state.config.covers = [{ id: 'test-cover', name: 'Live cover', url: uploaded.media.url, enabled: true }];
        state.config.profile.avatar = uploaded.media.url;
        state.config.profile.frame = uploaded.media.url + '?frame=1';
        state.config.appearance.letterGlitchEnabled = false; state.config.appearance.particlesEnabled = false;
        await save({});
        await page.waitForFunction(() => document.querySelector('#music-cover-image').src.includes('/media/'));
        assert.equal(await page.locator('#global-letter-glitch').evaluate(el => el.hidden), true);
        assert.equal(await page.locator('#section-particles').evaluate(el => el.hidden), true);
        assert.ok(Math.abs((await page.locator('#bg-music').evaluate(a => a.currentTime)) - audioBefore.time) < .05);
        const owner = await context.newPage();
        await owner.goto(api, { waitUntil: 'domcontentloaded' });
        await owner.getByLabel('Tên đăng nhập', { exact: true }).fill('integration-owner');
        await owner.getByLabel('Mật khẩu', { exact: true }).fill(password);
        await owner.locator('#login-submit').click(); await owner.locator('#app').waitFor({ state: 'visible' });
        await owner.locator('[data-tab="music"]').click();
        await owner.locator('.cover-editor input[type="range"]').first().evaluate(input => { input.value = '1.75'; input.dispatchEvent(new Event('input', { bubbles: true })); });
        await owner.locator('.cover-editor select').first().selectOption('cover');
        assert.equal(await owner.locator('.cover-scale-value').first().textContent(), '175%');
        const surface = owner.locator('.cover-crop-preview').first(); await surface.scrollIntoViewIfNeeded();
        const bounds = await surface.boundingBox();
        await owner.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2); await owner.mouse.down();
        await owner.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2 + 45, { steps: 4 }); await owner.mouse.up();
        const vertical = owner.locator('.cover-editor .image-pan-controls input[type="range"]').nth(1);
        const dragged = Number(await vertical.inputValue()); assert.ok(dragged > 0, 'Mouse drag must pan tall artwork');
        await surface.focus(); await owner.keyboard.press('ArrowDown'); assert.ok(Number(await vertical.inputValue()) > dragged, 'Keyboard must pan too');
        const touchSession = await context.newCDPSession(owner);
        await touchSession.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
        const touchBox = await surface.boundingBox(), touchBefore = Number(await vertical.inputValue());
        const touchPoint = { x: touchBox.x + touchBox.width / 2, y: touchBox.y + touchBox.height / 2, id: 1 };
        await touchSession.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touchPoint] });
        await touchSession.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...touchPoint, y: touchPoint.y + 30 }] });
        await touchSession.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        assert.ok(Number(await vertical.inputValue()) > touchBefore, 'Touch drag must pan tall artwork');
        await touchSession.send('Emulation.setTouchEmulationEnabled', { enabled: false }); await touchSession.detach();
        await owner.locator('#save-button').click();
        await page.waitForFunction(() => window.MeowLiveContent.config.covers[0].scale === 1.75);
        await page.waitForFunction(() => window.MeowLiveContent.config.covers[0].y > 0);
        await page.evaluate(() => window.MeowProfileLayout.setMusicHidden(false));
        await page.waitForFunction(() => document.querySelector('#music-cover-image').naturalWidth > 0 && document.querySelector('.music-cover').clientWidth > 0);
        assert.ok(parseFloat(await page.locator('#music-cover-image').evaluate(img => img.style.getPropertyValue('--cover-image-y'))) > 0);
        const coverSize = await page.locator('#music-cover-image').evaluate(image => ({ image: image.getBoundingClientRect().width, frame: image.parentElement.getBoundingClientRect().width }));
        assert.ok(coverSize.image > coverSize.frame * 1.65 && coverSize.image < coverSize.frame * 1.85);
        await owner.locator('[data-tab="content"]').click();
        await owner.waitForFunction(() => [...document.querySelectorAll('[data-owner-preview] img')].every(img => img.hidden || img.complete && img.naturalWidth > 0));
        for (const [key, scale] of [['avatar', 1.4], ['frame', 1.1], ['focusAvatar', 1.2]]) {
            await owner.locator(`[data-image-editor="${key}"] input[type="range"]`).first().evaluate((input, value) => { input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); }, String(scale));
        }
        await owner.locator('[data-owner-preview="frame"]').focus(); await owner.keyboard.press('ArrowRight');
        await owner.locator('#save-button').click();
        await page.waitForFunction(() => window.MeowLiveContent.config.profile.imageAdjustments?.avatar.scale === 1.4);
        const profileSizes = await page.evaluate(() => {
            const avatar = document.querySelector('img.avatar'), frame = document.querySelector('img.avatar-frame');
            return { avatar: avatar.getBoundingClientRect().width / avatar.parentElement.clientWidth, frame: frame.getBoundingClientRect().height / frame.parentElement.clientHeight };
        });
        assert.ok(Math.abs(profileSizes.avatar - 1.4) < .03); assert.ok(Math.abs(profileSizes.frame - 1.1) < .03);
        const flash = await context.newPage();
        await flash.route(preview, async route => { const response = await route.fetch(); await route.fulfill({ response, body: (await response.text()).replace('https://bio-admin.mieowparadise.io.vn', api) }); });
        await flash.route(api + '/api/public/site', async route => { await new Promise(resolve => setTimeout(resolve, 800)); await route.continue(); });
        await flash.addInitScript(() => {
            window.avatarFrames = []; window.sampleAvatar = true;
            function sample() { const img = document.querySelector('img.avatar'); if (img && window.avatarFrames.length < 600) window.avatarFrames.push({ src: img.currentSrc || img.src, visible: getComputedStyle(img).visibility !== 'hidden' }); if (window.sampleAvatar) requestAnimationFrame(sample); }
            requestAnimationFrame(sample);
        });
        await flash.goto(preview, { waitUntil: 'domcontentloaded' });
        assert.equal(await flash.locator('img.avatar').getAttribute('src'), uploaded.media.url, 'Cached owner artwork is usable before the API responds');
        await flash.waitForFunction(() => window.MeowLiveContent?.config && !document.documentElement.classList.contains('owner-images-pending'));
        await flash.waitForTimeout(80);
        const painted = await flash.evaluate(() => { window.sampleAvatar = false; return window.avatarFrames.filter(frame => frame.visible); });
        assert.ok(painted.length > 0, 'Owner artwork must eventually become visible');
        assert.ok(painted.every(frame => frame.src === uploaded.media.url), 'Bundled avatar must never flash before owner artwork');
        assert.ok((await flash.evaluate(() => localStorage.getItem('bio_owner_images_v1'))).includes(uploaded.media.id));
        await flash.reload({ waitUntil: 'domcontentloaded' });
        assert.equal(await flash.locator('img.avatar').getAttribute('src'), uploaded.media.url, 'Returning visitors preload their owner image from cache');
        assert.equal(await flash.locator('img.avatar').getAttribute('src'), uploaded.media.url, 'Cached owner artwork is usable before the API responds');
        await flash.waitForFunction(() => !document.documentElement.classList.contains('owner-images-pending'));
        for (const width of [1440, 900, 780, 390, 320]) {
            await page.setViewportSize({ width, height: 1000 });
            await owner.setViewportSize({ width, height: 1000 });
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Bio overflow at ${width}`);
            assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Cover editor overflow at ${width}`);
        }
        if (process.env.BIO_QA_OUTPUT) {
            await page.screenshot({ path: path.join(process.env.BIO_QA_OUTPUT, 'bio-cms-mobile.png'), fullPage: true });
            await owner.locator('[data-image-editor="avatar"]').screenshot({ path: path.join(process.env.BIO_QA_OUTPUT, 'admin-avatar-scale-mobile.png') });
            await owner.locator('[data-tab="music"]').click();
            await owner.locator('.cover-editor').first().screenshot({ path: path.join(process.env.BIO_QA_OUTPUT, 'admin-cover-scale-mobile.png') });
        }
        await page.evaluate(() => window.MeowProfileLayout.setDetails(true));
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'Expanded mobile Bio overflow');
        assert.deepEqual(errors, []);
        await Promise.all(context.pages().map(p => p.close())); app.server.closeAllConnections();
        await app.close();
        const fallback = await context.newPage();
        await fallback.route(preview, async route => {
            const response = await route.fetch(); await route.fulfill({ response, body: (await response.text()).replace('https://bio-admin.mieowparadise.io.vn', api) });
        });
        await fallback.goto(preview, { waitUntil: 'domcontentloaded' });
        await fallback.waitForFunction(() => document.querySelector('#bg-music').getAttribute('src'), { timeout: 12000 });
        assert.equal(await fallback.locator('.name').textContent(), 'Meow Live Test', 'Offline visits keep the last published owner data');
        const freshContext = await browser.newContext();
        const freshFallback = await freshContext.newPage();
        await freshFallback.route(preview, async route => { const response = await route.fetch(); await route.fulfill({ response, body: (await response.text()).replace('https://bio-admin.mieowparadise.io.vn', api) }); });
        await freshFallback.goto(preview, { waitUntil: 'domcontentloaded' });
        await freshFallback.waitForFunction(() => document.querySelector('#bg-music').getAttribute('src'));
        assert.equal(await freshFallback.locator('.name').textContent(), 'Meow Bebyboi', 'A first offline visit still has bundled content');
        await freshContext.close();
        console.log(JSON.stringify({ passed: true, liveContent: true, noHtmlInjection: true, metadata: true, audioTimePreserved: true, lyricsLive: true, coverUpload: true, coverScale: true, dragPan: true, touchPan: true, noDefaultAvatarFlash: true, backgroundsToggle: true, mobile: [1440, 900, 780, 390, 320], offlineFallback: true, errors }));
    } finally {
        await browser.close(); app.server.closeAllConnections();
        if (app.server.listening) await app.close();
        if (path.dirname(path.resolve(directory)) !== path.resolve(os.tmpdir()) || !path.basename(directory).startsWith('bio-admin-integration-')) throw new Error('Invalid test cleanup target');
        await fs.rm(directory, { recursive: true, force: true });
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
