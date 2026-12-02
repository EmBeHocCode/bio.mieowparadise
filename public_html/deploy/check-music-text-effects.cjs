/* Real font, multiline fragments, theme glow and presentation lifecycle checks. */
const fs = require('node:fs/promises'), path = require('node:path'), assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..'), preview = process.env.BIO_PREVIEW || 'http://127.0.0.1:8787/';
(async () => {
    const config = JSON.parse(await fs.readFile(path.join(root, 'server/admin/seed.json'), 'utf8')).config;
    let version = 0;
    const browser = await chromium.launch({ ...(process.env.BIO_BROWSER ? { executablePath: process.env.BIO_BROWSER } : {}), headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
    try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } }), errors = [], results = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.route('**/api/public/site', route => route.fulfill({ json: { version: String(version), config } }));
        await page.route('**/api/public/events', route => route.abort());
        await page.route(/\.lrc(?:\?|$)/, route => route.fulfill({ contentType: 'text/plain; charset=utf-8', body: '[00:00.00]Lời dùng kiểm tra bố cục và font chữ.\n' }));
        await page.route('**/*.ttf', route => route.fulfill({ contentType: 'font/ttf', path: path.join(root, decodeURIComponent(new URL(route.request().url()).pathname)) }));
        await page.addInitScript(() => {
            window.__textCanvases = [];
            const get = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (type, ...args) { const context = get.call(this, type, ...args); if (type === '2d' && context) __textCanvases.push({ canvas: this, context }); return context; };
        });
        await page.goto(preview, { waitUntil: 'domcontentloaded' });
        await page.evaluate(() => MeowLiveContent.ready);
        assert.equal(await page.locator('.music-title-shards').count(), 0, 'Hidden music must not allocate title animation');
        await page.waitForFunction(() => document.querySelector('audio').readyState >= 2);
        await page.evaluate(() => { const a = document.querySelector('audio'); a.pause(); a.currentTime = 61.25; });
        const before = await page.locator('audio').evaluate(a => ({ src: a.src, time: a.currentTime }));
        await page.locator('#profile-summary > .profile-card-grip').focus();await page.keyboard.press('ArrowUp');
        await page.waitForFunction(() => document.documentElement.dataset.overviewMusic === 'shown' && !document.documentElement.classList.contains('profile-layout-moving'));
        await page.evaluate(() => Promise.all([document.fonts.load('18px "Bungee Shade"'), document.fonts.load('16px Tapestry')]));
        for (const [title, size] of [['Lệ Lưu Ly', 18], ['Anh Chỉ Là Người Thay Thế - HuyPT Remix - MeowDev', 32]]) {
            config.music.playlists.forEach(p => p.tracks.forEach(t => { t.title = title; })); config.appearance.musicTitleSize = size; version++;
            await page.evaluate(() => MeowLiveContent.refresh());
            await page.waitForFunction(title => document.getElementById('music-title').textContent === title, title);
            for (const width of [1440, 390, 320]) {
                await page.setViewportSize({ width, height: 1100 });
                for (const mode of ['album', 'classic', 'console']) {
                    await page.evaluate(mode => {
                        const open = document.getElementById('music-content').classList.contains('active');
                        if (open !== (mode === 'console')) document.getElementById('music-toggle-btn').click();
                        if (mode !== 'console') void MeowProfileLayout.setMusicLayout(mode);
                    }, mode);
                    await page.waitForFunction(() => !document.documentElement.classList.contains('profile-layout-moving'));
                    await page.locator('#music-title').evaluate(el => el.scrollIntoView({block:'nearest', inline:'nearest'}));
                    if (mode === 'album') await page.waitForFunction(() => document.querySelector('.artwork-effects-canvas,.artwork-effects-still'));
                    const lite = await page.evaluate(() => MeowMotionProfile.lite);
                    if (!lite) {
                        try { await page.waitForFunction(() => document.querySelector('.music-title-shards')?.width > 1); }
                        catch (error) { console.error(JSON.stringify({width,mode,title,state:await page.evaluate(()=>({profile:document.documentElement.dataset.motionProfile,scene:document.getElementById('overview-music').dataset.instrumentalScene,phase:document.getElementById('music-lyrics').dataset.lyricPhase,visible:getComputedStyle(document.getElementById('music-title')).visibility,opacity:getComputedStyle(document.querySelector('.music-info')).opacity,rect:document.getElementById('music-title').getBoundingClientRect().toJSON()}))}));throw error; }
                        await page.locator('#music-title').dispatchEvent('click', { detail: 0 });
                        await page.waitForFunction(() => document.getElementById('music-title').classList.contains('is-shattering'));
                    }
                    await page.waitForTimeout(100);
                    const sample = await page.evaluate(() => {
                        const title = document.getElementById('music-title'), spans = [...title.querySelectorAll('.music-title-phrase')], rows = [...new Set(spans.map(s => s.offsetTop))];
                        const canvas = document.querySelector('.music-title-shards');
                        const atlas = __textCanvases.findLast(item => !item.canvas.isConnected && item.context.font.includes('Bungee Shade'));
                        let inkPerRow = [];
                        if (atlas) {
                            const { canvas: a, context } = atlas, ratio = Math.min(devicePixelRatio || 1, 2), line = parseFloat(getComputedStyle(title).lineHeight), pixels = context.getImageData(0,0,a.width,a.height).data;
                            inkPerRow = rows.map(y => { let ink = 0; for (let py = Math.max(0, Math.floor(y*ratio)); py < Math.min(a.height, Math.ceil((y+line)*ratio)); py++) for (let x = 0; x < a.width; x++) if (pixels[(py*a.width+x)*4+3] > 20) ink++; return ink; });
                        }
                        return { text: title.textContent, titleFont: getComputedStyle(title).fontFamily, lyricFont: getComputedStyle(document.querySelector('.music-lyric-current')).fontFamily,
                            rows: rows.length, inkPerRow, layers: document.querySelectorAll('.music-title-shards').length, directChildren: title.children.length, phrases: spans.length,
                            canvasHeight: canvas?.height || 0, canvasWidth: canvas?.width || 0, overflow: document.documentElement.scrollWidth > innerWidth+1,
                            network: getComputedStyle(document.querySelector('.artwork-effects-canvas,.artwork-effects-still')).zIndex,
                            foreground: getComputedStyle(document.getElementById('overview-music-slot')).zIndex, originalName: document.querySelector('.shiny-text--identity').textContent };
                    });
                    assert.equal(sample.text, title); assert.equal(sample.layers, lite ? 0 : 1); assert.equal(sample.directChildren, sample.phrases);
                    assert.ok(sample.rows <= 3, JSON.stringify({ width, mode, ...sample }));
                    if (!lite) assert.ok(sample.inkPerRow.length === sample.rows && sample.inkPerRow.every(n => n > 30), JSON.stringify({ width, mode, ...sample }));
                    assert.ok(sample.titleFont.includes('Bungee Shade') && sample.lyricFont.includes('Tapestry'));
                    assert.equal(sample.overflow, false); assert.equal(sample.originalName, config.profile.displayName);
                    if (mode === 'album') assert.ok(Number(sample.network) < Number(sample.foreground));
                    results.push({ width, mode, title, rows: sample.rows, inkPerRow: sample.inkPerRow });
                }
            }
        }
        await page.setViewportSize({ width: 1440, height: 1100 });
        await page.waitForFunction(() => document.querySelector('.music-title-shards'));
        await page.evaluate(() => applyAccentTheme('#f01063'));
        const pink = await page.locator('.music-title-shards').evaluate(c => getComputedStyle(c).filter);
        await page.evaluate(() => applyAccentTheme('#15d9c5'));
        const teal = await page.locator('.music-title-shards').evaluate(c => getComputedStyle(c).filter);
        assert.notEqual(pink, teal, 'Title edge light follows the live palette');
        const after = await page.locator('audio').evaluate(a => ({ src: a.src, time: a.currentTime }));
        assert.equal(after.src, before.src); assert.ok(Math.abs(after.time - before.time) < .05);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.waitForFunction(() => !document.querySelector('.music-title-shards'));
        assert.notEqual(await page.locator('#music-title').evaluate(t => getComputedStyle(t).webkitTextFillColor), 'rgba(0, 0, 0, 0)');
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.waitForFunction(() => document.querySelector('.music-title-shards'));
        await page.locator('#music-close').click({ force: true });
        assert.equal(await page.locator('#music-content').evaluate(p => p.classList.contains('active')), false, 'Title overlay must not intercept the close button');
        await page.evaluate(() => MeowProfileLayout.setMusicHidden(true));
        await page.waitForFunction(() => !document.querySelector('.music-title-shards'));
        await page.evaluate(() => MeowProfileLayout.setMusicHidden(false));
        await page.waitForFunction(() => document.querySelector('.music-title-shards'));
        await page.locator('#music-progress').focus(); await page.keyboard.press('Space');
        await page.waitForFunction(() => !document.querySelector('audio').paused);
        await page.keyboard.press('Space'); await page.waitForFunction(() => document.querySelector('audio').paused);
        if (process.env.BIO_QA_OUTPUT) { await fs.mkdir(process.env.BIO_QA_OUTPUT, { recursive: true }); await page.waitForTimeout(1800); await page.locator('#overview-music').screenshot({path:path.join(process.env.BIO_QA_OUTPUT,'song-and-lyric-motion-mobile.png')}); }
        assert.deepEqual(errors, []);
        console.log(JSON.stringify({ passed: true, combinations: results.length, multilineInk: true, titleTextAndLayoutPreserved: true, originalNamePreserved: true, themeGlow: true, networkBelowSpectrum: true, fonts: ['Bungee Shade','Tapestry'], reducedMotion: true, hideAndReopen: true, spaceShortcut: true, audioTimePreserved: true, errors }));
    } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
