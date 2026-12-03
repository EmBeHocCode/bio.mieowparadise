/* Lifecycle and rendering regression checks; not a substitute for a real phone. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
(async () => {
    const config = JSON.parse(await fs.readFile(path.join(root, 'server/admin/seed.json'), 'utf8')).config;
    config.music.playlists = config.music.playlists.slice(0, 1);
    config.music.playlists[0].tracks = config.music.playlists[0].tracks.slice(0, 1);
    config.music.playlists[0].tracks[0].lyricsUrl = 'https://bio-admin.mieowparadise.io.vn/lyrics/mobile-performance.lrc';
    config.music.startupPlaylist = config.music.playlists[0].id;
    config.music.startupRandomPlaylists = [config.music.startupPlaylist];
    const engine = process.env.BIO_ENGINE === 'webkit' ? webkit : chromium;
    const browser = await engine.launch({ headless: true, ...(engine === chromium ? { ...(process.env.BIO_BROWSER ? { executablePath: process.env.BIO_BROWSER } : {}), args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] } : {}) });
    try {
        const full = process.env.BIO_FULL_FX === '1';
        const page = await browser.newPage({ viewport: { width: full ? 1440 : 390, height: 1000 }, deviceScaleFactor: full ? 2 : 3, isMobile: !full, hasTouch: !full });
        const errors = [], requests = [];
        page.on('pageerror', e => errors.push(e.message));
        page.on('request', r => requests.push(r.url()));
        await page.route('**/api/public/site', r => r.fulfill({ json: { version: 'mobile-performance', config } }));
        await page.route('**/api/public/events', r => r.abort());
        await page.route('**/api/public/visits', r => r.fulfill({ json: { count: 1 } }));
        await page.route('**/lyrics/mobile-performance.lrc', r => r.fulfill({ contentType: 'text/plain; charset=utf-8', body: '[00:00.00]Lời kiểm tra giữ tên bài và điều khiển hiển thị.\n' }));
        await page.addInitScript(() => {
            window.__videos = []; window.__glyphDraws = 0; window.__fxDraws = 0; window.__codeDraws = 0;
            const make = document.createElement.bind(document);
            document.createElement = (name, ...args) => { const el = make(name, ...args); if (name === 'video') __videos.push(el); return el; };
            const attempts = new WeakSet(), play = HTMLMediaElement.prototype.play;
            HTMLMediaElement.prototype.play = function (...args) {
                if (this instanceof HTMLVideoElement && !attempts.has(this)) { attempts.add(this); return Promise.reject(new DOMException('Test initial autoplay rejection', 'NotAllowedError')); }
                return play.apply(this, args);
            };
            const fill = CanvasRenderingContext2D.prototype.fillText;
            CanvasRenderingContext2D.prototype.fillText = function (...args) { __glyphDraws++; return fill.apply(this, args); };
            const draw = WebGLRenderingContext.prototype.drawArrays;
            WebGLRenderingContext.prototype.drawArrays = function (...args) { if (this.canvas.classList.contains('artwork-effects-canvas')) __fxDraws++; return draw.apply(this, args); };
            const code = WebGL2RenderingContext.prototype.drawArrays;
            WebGL2RenderingContext.prototype.drawArrays = function (...args) { if (this.canvas.classList.contains('letter-glitch-canvas')) __codeDraws++; return code.apply(this, args); };
        });
        if (process.env.BIO_TRACE_RESIZE) await page.addInitScript(() => {
            window.__resizeCalls = []; window.__resizeLoops = [];
            const Native = ResizeObserver;
            window.ResizeObserver = class extends Native {
                constructor(callback) {
                    const caller = new Error().stack.split('\n').find(line => line.includes('/js/'));
                    super((entries, observer) => {
                        __resizeCalls.push({ caller, callback: callback.name, entries: entries.map(e => ({ node: e.target.id || e.target.className, width: e.contentRect.width, height: e.contentRect.height })) });
                        if (__resizeCalls.length > 30) __resizeCalls.shift();
                        callback(entries, observer);
                    });
                }
            };
            addEventListener('error', event => { if (event.message.includes('ResizeObserver')) __resizeLoops.push({ at: performance.now(), calls: __resizeCalls.slice(-12) }); });
        });
        await page.goto(process.env.BIO_PREVIEW || 'http://127.0.0.1:8787/', { waitUntil: 'domcontentloaded' });
        await page.evaluate(() => MeowLiveContent.ready);
        await page.waitForFunction(() => document.querySelector('audio').readyState >= 2);
        await page.locator('audio').evaluate(a => { a.pause(); a.currentTime = 60; });
        await page.waitForFunction(() => !document.querySelector('audio').seeking);
        await page.evaluate(() => MeowProfileLayout.setMusicHidden(false, { motion: false }));
        if (!full) {
            await page.waitForFunction(() => document.querySelector('.artwork-network-still'));
            await page.evaluate(() => document.fonts.ready);
            await page.waitForTimeout(300);
            assert.equal(await page.evaluate(() => MeowMotionProfile.lite), true);
            assert.equal(await page.locator('.artwork-effects-canvas,.identity-shards,.music-title-shards').count(), 0);
            assert.equal(await page.locator('#section-particles').getAttribute('data-renderer'), 'disabled-mobile');
            assert.equal(await page.locator('#global-letter-glitch').getAttribute('data-motion'), 'static');
            const before = await page.evaluate(() => ({ glyphs: __glyphDraws, code: __codeDraws }));
            await page.locator('audio').evaluate(a => { a.pause(); a.muted = false; a.volume = 1; });
            await page.locator('#music-play-pause').click();
            const audioAnalysisSupported = await page.evaluate(() => !!(window.AudioContext || window.webkitAudioContext));
            if (audioAnalysisSupported) await page.waitForFunction(() => document.getElementById('music-visualizer').dataset.state === 'playing');
            await page.waitForTimeout(1000);
            assert.deepEqual(await page.evaluate(() => ({ glyphs: __glyphDraws, code: __codeDraws })), before, 'No decorative text or code animation while music plays');
            assert.equal(await page.evaluate(() => __videos.length), 0, 'Mobile never creates FX video decoders');
            for (const width of [320, 390, 768]) {
                await page.setViewportSize({ width, height: 1000 }); await page.waitForTimeout(150);
                assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
                assert.equal(await page.locator('.music-info').evaluate(el => getComputedStyle(el).opacity), '1');
            }
            const color = await page.locator('.artwork-network-still').evaluate(el => getComputedStyle(el).backgroundColor);
            await page.evaluate(() => applyAccentTheme('#15d9c5'));
            assert.notEqual(await page.locator('.artwork-network-still').evaluate(el => getComputedStyle(el).backgroundColor), color, 'Static FX still follows the selected color');
            await page.evaluate(() => MeowProfileLayout.setMusicHidden(true, { motion: false }));
            await page.evaluate(() => MeowProfileLayout.setMusicHidden(false, { motion: false }));
            assert.equal(await page.locator('.artwork-network-still').count(), 1);
            assert.ok(!requests.some(url => /musiceffect\/.*\.(?:mp4|gif)(?:\?|$)/.test(url)), 'Mobile requests no animated FX media');
            assert.equal(await page.locator('audio').count(), 1);
            assert.deepEqual(errors, []);
            if (process.env.BIO_QA_OUTPUT) {
                await fs.mkdir(process.env.BIO_QA_OUTPUT, { recursive: true });
                await page.setViewportSize({ width: 390, height: 1000 }); await page.waitForTimeout(150);
                await page.locator('#overview-music').screenshot({ path: path.join(process.env.BIO_QA_OUTPUT, 'mobile-lite-music.png') });
            }
            console.log(JSON.stringify({ passed: true, engine: engine.name(), profile: 'lite', audioAnalysisSupported, zeroFxVideos: true, staticCode: true, noShatterCanvases: true, spectrumRetained: audioAnalysisSupported, colorAndReopen: true, responsive: true, errors }));
            return;
        }
        await page.waitForFunction(() => __videos.length === 2);
        await page.waitForTimeout(600);
        assert.ok(await page.evaluate(() => __videos.every(v => v.paused && v.readyState === 0)), 'Initial rejected plays leave cold video elements');
        await page.locator('#overview-music').click({ position: { x: 25, y: 25 } });
        await page.waitForFunction(() => __videos.every(v => !v.paused && v.readyState >= 2));
        await page.waitForFunction(() => document.querySelector('.artwork-effects-canvas.is-ready'));
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(700);
        assert.equal(await page.locator('.music-info').evaluate(el => getComputedStyle(el).opacity), '1');
        const shaped = await page.evaluate(() => __glyphDraws);
        await page.waitForTimeout(1400);
        assert.equal(await page.evaluate(() => __glyphDraws), shaped, 'Sweeps and shard motion reuse the glyph mask without re-shaping text');
        const budget = await page.evaluate(() => ({
            fx: { width: document.querySelector('.artwork-effects-canvas').width, css: document.querySelector('.artwork-effects-canvas').clientWidth },
            letter: { width: document.querySelector('.letter-glitch-canvas').width, css: document.querySelector('.letter-glitch-canvas').clientWidth },
            particle: { width: document.querySelector('.section-particles-canvas').width, css: document.querySelector('.section-particles-canvas').clientWidth },
            blur: getComputedStyle(document.getElementById('section-particles')).backdropFilter,
            sources: __videos.map(v => v.currentSrc)
        }));
        assert.ok(budget.fx.width <= budget.fx.css + 1);
        assert.ok(budget.letter.width <= budget.letter.css * 1.5 + 1 && budget.particle.width <= budget.particle.css * 1.25 + 1);
        assert.ok(budget.sources.every(url => url.includes('-lite.mp4')));
        await page.locator('audio').evaluate(a => { a.pause(); a.muted = false; a.volume = 1; });
        await page.locator('#music-play-pause').click();
        const audioAnalysisSupported = await page.evaluate(() => !!(window.AudioContext || window.webkitAudioContext));
        // Playwright's Windows WebKit build has no Web Audio. Still verify its
        // real media/compositor lifecycle; Chromium exercises the real analyser.
        if (audioAnalysisSupported) await page.waitForFunction(() => Number(document.querySelector('.music-cover').style.getPropertyValue('--artwork-beat-scale')) > 1, null, { timeout: 5000 });
        assert.equal(await page.locator('#overview-music-slot').evaluate(el => el.style.getPropertyValue('--artwork-beat-scale')), '', 'Beat must not dirty the title/control ancestor');
        assert.equal(await page.locator('#overview-music').evaluate(el => el.style.getPropertyValue('--artwork-beat-scale')), '');
        if (audioAnalysisSupported) assert.ok(await page.locator('.music-cover').evaluate(el => Number(el.style.getPropertyValue('--artwork-beat-scale')) > 1));
        for (const width of [1024, 1440]) {
            await page.setViewportSize({ width, height: 900 });
            await page.waitForTimeout(120);
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
        }
        await page.evaluate(() => MeowProfileLayout.setMusicHidden(true, { motion: false }));
        await page.waitForFunction(() => __videos.every(v => v.paused));
        const stopped = await page.evaluate(() => __fxDraws);
        await page.waitForTimeout(200);
        assert.equal(await page.evaluate(() => __fxDraws), stopped, 'Hidden artwork stops drawing and decoding');
        await page.evaluate(() => MeowProfileLayout.setMusicHidden(false, { motion: false }));
        await page.waitForFunction(n => __fxDraws > n + 2 && __videos.every(v => !v.paused), stopped);
        await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
        await page.waitForFunction(() => __videos.every(v => v.paused));
        await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
        await page.waitForFunction(() => __videos.every(v => !v.paused));
        const lostAt = await page.evaluate(() => { const gl = document.querySelector('.artwork-effects-canvas').getContext('webgl'); window.__loseFx = gl.getExtension('WEBGL_lose_context'); __loseFx.loseContext(); return __fxDraws; });
        await page.waitForFunction(() => __videos.every(v => v.paused));
        await page.waitForTimeout(150);
        await page.evaluate(() => __loseFx.restoreContext());
        await page.waitForFunction(n => __fxDraws > n + 2 && document.querySelector('.artwork-effects-canvas.is-ready'), lostAt);
        await page.setViewportSize({ width: 390, height: 1000 });
        await page.waitForFunction(() => document.querySelector('.artwork-network-still') && !document.querySelector('.artwork-effects-canvas'));
        assert.ok(await page.evaluate(() => __videos.every(v => v.paused)), 'Full-to-lite releases desktop video playback');
        assert.equal(await page.locator('.music-title-shards').count(), 0);
        await page.setViewportSize({ width: 1440, height: 1000 });
        await page.waitForFunction(() => __videos.length === 4 && document.querySelector('.artwork-effects-canvas'));
        await page.waitForTimeout(500);
        await page.locator('#overview-music').click({ position: { x: 25, y: 25 } });
        await page.waitForFunction(() => __videos.slice(-2).every(v => !v.paused && v.readyState >= 2));
        assert.equal(await page.locator('.artwork-network-still').count(), 0);
        assert.equal(await page.locator('audio').count(), 1);
        assert.ok(!requests.some(url => /musiceffect\/.*\.gif(?:\?|$)/.test(url)));
        assert.ok(!requests.some(url => /musiceffect\/bg-fx/.test(url)), 'Removed background FX is never loaded');
        if (errors.length && process.env.BIO_TRACE_RESIZE) console.error(JSON.stringify(await page.evaluate(() => __resizeLoops)));
        assert.deepEqual(errors, []);
        if (process.env.BIO_QA_OUTPUT) {
            await fs.mkdir(process.env.BIO_QA_OUTPUT, { recursive: true });
            await page.setViewportSize({ width: 390, height: 1000 });
            await page.waitForTimeout(250);
            await page.locator('#overview-music').screenshot({ path: path.join(process.env.BIO_QA_OUTPUT, 'mobile-optimized-music.png') });
        }
        console.log(JSON.stringify({ passed: true, engine: engine.name(), audioAnalysisSupported, initialPlayRecovery: true, cachedGlyphs: true, budget, noAncestorBeatWrites: true, hiddenDecodersStop: true, visibilityResume: true, contextRestored: true, fullLiteFull: true, responsive: true, oneAudio: true, errors }));
    } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
