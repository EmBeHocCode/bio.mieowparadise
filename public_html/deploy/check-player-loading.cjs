/* Browser regression checks; uses local preview and public seed data only. */
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..'), preview = process.env.BIO_PREVIEW || 'http://127.0.0.1:8787/';
const config = JSON.parse(fs.readFileSync(path.join(root, 'server/admin/seed.json'), 'utf8')).config;
config.profile.avatar = config.profile.focusAvatar = './assets/music/cover-placeholder.svg';
config.profile.frame = '';
(async () => {
    const browser = await chromium.launch({ ...(process.env.BIO_BROWSER ? { executablePath: process.env.BIO_BROWSER } : {}), headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
    try {
        const context = await browser.newContext({ viewport: { width: 390, height: 1000 } });
        const page = await context.newPage(), errors = [], defaults = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('request', request => { if (/\/(girl-ai\.png|tichtuyetavt\.png|a176\.png|avatar\.gif)(?:\?|$)/.test(request.url())) defaults.push(request.url()); });
        await page.addInitScript(() => {
            window.__audioLoads = 0;
            const load = HTMLMediaElement.prototype.load;
            HTMLMediaElement.prototype.load = function (...args) { if (this.id === 'bg-music') window.__audioLoads++; return load.apply(this, args); };
        });
        // Neither a slow CMS nor slow optional font/icon styles may block controls.
        let offline = false;
        await page.route('**/api/public/site', async route => {
            await new Promise(resolve => setTimeout(resolve, 2500));
            if (offline) return route.abort('failed');
            await route.fulfill({ json: { version: 'loading-fixture', config } });
        });
        await page.route('**/api/public/events', route => route.abort());
        await page.route(/https:\/\/(fonts\.googleapis\.com|cdnjs\.cloudflare\.com)\//, async route => {
            await new Promise(resolve => setTimeout(resolve, 2500));
            await route.fulfill({ contentType: 'text/css', body: '' });
        });
        const results = [];
        for (const mode of ['fresh', 'cached', 'offline']) {
            offline = mode === 'offline';
            await page.goto(preview, { waitUntil: 'domcontentloaded' });
            const boot = await page.evaluate(() => ({ ms: Math.round(performance.now()), src: document.querySelector('audio').src, cached: !!window.MeowLiveContent.config, loads: __audioLoads }));
            assert.ok(boot.src, `${mode}: audio has no source before API`);
            assert.ok(boot.ms < 2000, `${mode}: page waited for optional network: ${boot.ms}ms`);
            assert.equal(boot.cached, mode !== 'fresh');
            assert.equal(boot.loads, 1, 'play() must not reload a pending media source');
            await page.locator('#profile-summary > .profile-card-grip').focus();await page.keyboard.press('ArrowUp');
            assert.ok(await page.locator('#overview-music').isVisible());
            assert.equal(await page.locator('.artwork-effects-canvas').count(), 0, 'FX must wait until the form paints');
            await page.waitForFunction(() => document.querySelector('audio').readyState >= 2);
            const playableMs = await page.evaluate(() => Math.round(performance.now()));
            const before = await page.evaluate(() => ({ src: document.querySelector('audio').src, loads: __audioLoads }));
            await page.evaluate(() => MeowLiveContent.ready);
            const after = await page.evaluate(() => ({ src: document.querySelector('audio').src, loads: __audioLoads, cache: !!localStorage.getItem('bio_public_site_v1:https://bio-admin.mieowparadise.io.vn'), overflow: document.documentElement.scrollWidth > innerWidth + 1 }));
            if (mode !== 'fresh') { assert.equal(after.src, before.src); assert.equal(after.loads, before.loads); }
            assert.ok(after.cache); assert.equal(after.overflow, false);
            results.push({ mode, ...boot, playableMs, controlsBeforeAPI: true, noReloadOnSamePublication: mode !== 'fresh' });
        }
        assert.deepEqual(errors, []);
        assert.deepEqual(defaults, [], 'default identity images must not compete with owner media');
        console.log(JSON.stringify({ results, errors, redundantIdentityDownloads: defaults.length }));
        await context.close();
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
