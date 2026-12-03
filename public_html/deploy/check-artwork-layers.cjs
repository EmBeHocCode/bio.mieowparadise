/* Test real decoded FX, alpha, theme visibility and reveal timing in Chromium. */
const fs = require('node:fs/promises'), path = require('node:path'), assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..'), preview = process.env.BIO_PREVIEW || 'http://127.0.0.1:8787/';
(async () => {
    const browser = await chromium.launch({ ...(process.env.BIO_BROWSER ? { executablePath: process.env.BIO_BROWSER } : {}), headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
    try {
        const page = await browser.newPage({ viewport: { width: 900, height: 650 } });
        await page.route(preview, route => route.fulfill({contentType:'text/html', body:'<!doctype html><html><body></body></html>'}));
        await page.goto(preview);
        await page.setContent(`<base href="${preview}"><style>body{background:#101010;margin:0}#card{position:relative;width:700px;height:450px;isolation:isolate}#host{position:relative;width:390px;height:450px;--artwork-network-size:360px}#halo{width:390px;height:450px}.artwork-effects-canvas{position:absolute;inset:1px;z-index:-1}</style><div id="card"><div id="host"><div id="halo"></div></div></div>`);
        await page.evaluate(() => {
            window.fxVideos = []; window.fxFades = []; window.fxPixelResult = null; window.fxCapture = false; window.fxOnly = -1;
            window.fxUploads = []; let paintId = 0;
            const raf = window.requestAnimationFrame;
            window.requestAnimationFrame = callback => raf.call(window, now => { paintId++; callback(now); });
            const upload = WebGLRenderingContext.prototype.texImage2D;
            WebGLRenderingContext.prototype.texImage2D = function (...args) {
                if (args.at(-1) instanceof HTMLVideoElement) fxUploads.push(paintId);
                return upload.apply(this, args);
            };
            const play = HTMLMediaElement.prototype.play;
            HTMLMediaElement.prototype.play = function (...args) { if (this instanceof HTMLVideoElement && !fxVideos.includes(this)) fxVideos.push(this); return play.apply(this, args); };
            const names = new WeakMap(), get = WebGLRenderingContext.prototype.getUniformLocation, uniform = WebGLRenderingContext.prototype.uniform2fv, draw = WebGLRenderingContext.prototype.drawArrays;
            WebGLRenderingContext.prototype.getUniformLocation = function (program, name) { const location = get.call(this, program, name); if (location) names.set(location, name); return location; };
            WebGLRenderingContext.prototype.uniform2fv = function (location, value) {
                if (names.get(location) === 'loaded') {
                    fxFades.push({ time: performance.now(), values: [...value] });
                    if (fxOnly >= 0) value = [...value].map((v, i) => i === fxOnly ? v : 0);
                }
                return uniform.call(this, location, value);
            };
            WebGLRenderingContext.prototype.drawArrays = function (...args) {
                const result = draw.apply(this, args);
                if (fxCapture) {
                    fxCapture = false;
                    const pixels = new Uint8Array(this.drawingBufferWidth * this.drawingBufferHeight * 4);
                    this.readPixels(0, 0, this.drawingBufferWidth, this.drawingBufferHeight, this.RGBA, this.UNSIGNED_BYTE, pixels);
                    let peak = 0, zero = 0, alphaMax = 0;
                    for (let i = 0; i < pixels.length; i += 4) { const alpha = pixels[i + 3] / 255; peak = Math.max(peak, alpha * (.2126 * pixels[i] + .7152 * pixels[i+1] + .0722 * pixels[i+2]) / 255); alphaMax = Math.max(alphaMax, pixels[i+3]); if (!alpha) zero++; }
                    fxPixelResult = { peak, alphaMax, transparentFraction: zero / (pixels.length / 4), glError: this.getError() };
                }
                return result;
            };
        });
        await page.addScriptTag({ content: await fs.readFile(path.join(root, 'js/artwork-effects.js'), 'utf8') });
        assert.ok(await page.evaluate(() => { window.effects = createArtworkEffects({ card: document.getElementById('card'), host: document.getElementById('host'), halo: document.getElementById('halo') }); effects.setVisible(true); effects.setRunning(true); return !!document.querySelector('canvas').getContext('webgl'); }));
        await page.waitForFunction(() => fxVideos.length === 2 && fxFades.some(f => f.values.every(v => v === 1)));
        assert.ok(await page.evaluate(() => fxVideos.every(v => !v.src.includes('bg-fx'))));
        const maxUploadsPerPaint = await page.evaluate(() => {
            const counts = new Map(); fxUploads.forEach(id => counts.set(id, (counts.get(id) || 0) + 1));
            return Math.max(0, ...counts.values());
        });
        assert.equal(maxUploadsPerPaint, 1, 'Decorative video uploads must not bunch into one browser paint');
        const fades = await page.evaluate(() => [0,1].map(index => {
            const frames = fxFades.filter(f => f.values[index] > 0 && f.values[index] < 1), full = fxFades.find(f => f.values[index] === 1);
            return { steps: new Set(frames.map(f => f.values[index])).size, duration: full.time - frames[0].time, monotonic: frames.every((f, i) => !i || f.values[index] >= frames[i-1].values[index]) };
        }));
        fades.forEach(f => { assert.ok(f.steps >= 6 && f.duration >= 600 && f.monotonic, JSON.stringify(f)); });
        // Detached video can report frozen playback statistics even while its
        // media clock advances. Texture uploads must keep following the clock.
        const uploadsBefore = await page.evaluate(() => { fxVideos.forEach(video => Object.defineProperty(video, 'getVideoPlaybackQuality', { configurable: true, value: () => ({ totalVideoFrames: 7, droppedVideoFrames: 0 }) })); return fxUploads.length; });
        await page.waitForTimeout(1100);
        assert.ok(await page.evaluate(n => fxUploads.length > n + 9, uploadsBefore), 'Frozen stats must not freeze the FX texture');
        await page.evaluate(() => {
            const video = fxVideos[0], time = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
            window.fxLoopRepaired = false;
            Object.defineProperty(video, 'currentTime', { configurable: true,
                get() { return fxLoopRepaired ? time.get.call(video) : video.duration; },
                set(value) { if (value === 0) fxLoopRepaired = true; time.set.call(video, value); }
            });
        });
        await page.waitForFunction(() => fxLoopRepaired, null, { timeout: 2000 });
        await page.evaluate(() => { delete fxVideos[0].currentTime; });
        await page.evaluate(() => fxVideos.forEach(v => v.pause()));
        const colors = [];
        for (const color of ['#ffffff', '#8b155b', '#b00000', '#63126a']) {
            await page.evaluate(color => document.documentElement.style.setProperty('--effect-accent-color', color), color);
            await page.waitForTimeout(90);
            for (const layer of [0,1]) {
                await page.evaluate(layer => { fxOnly = layer; fxPixelResult = null; fxCapture = true; }, layer);
                await page.waitForFunction(() => fxPixelResult);
                const pixels = await page.evaluate(() => fxPixelResult);
                assert.equal(pixels.glError, 0); assert.ok(pixels.peak > .10 && pixels.transparentFraction > 0, JSON.stringify({ color, layer, ...pixels }));
                colors.push({ color, layer, ...pixels });
            }
        }
        for (const sample of colors.filter(s => s.color !== '#ffffff' && s.layer !== 1)) assert.ok(sample.peak >= colors.find(s => s.color === '#ffffff' && s.layer === sample.layer).peak * .6, JSON.stringify(sample));
        await page.evaluate(() => { fxOnly = -1; effects.setRunning(false); });
        const count = await page.evaluate(() => fxFades.length); await page.waitForTimeout(220);
        assert.equal(await page.evaluate(() => fxFades.length), count);
        assert.ok(await page.evaluate(() => fxVideos.every(v => v.paused)));
        await page.evaluate(() => { effects.setRunning(true); });
        await page.waitForFunction(count => fxFades.length > count + 2, count);
        assert.ok(await page.evaluate(count => fxFades.slice(count, count+3).every(f => f.values.every(v => v < .15)), count));
        await page.evaluate(() => effects.dispose());
        assert.equal(await page.locator('.artwork-effects-canvas').count(), 0);
        console.log(JSON.stringify({ passed: true, maxUploadsPerPaint, fades, colors, frozenStatsSafe: true, endStallRepaired: true, pauseAndResume: true, transparentBackground: true }));
    } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
