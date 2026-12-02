// Real reported track; only browser config is filtered, no public data is written.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const api = 'https://bio-admin.mieowparadise.io.vn';
const id = 'track-6101253e-0daf-4d43-856e-02393c5e73d9';
(async () => {
    const payload = await (await fetch(api + '/api/public/site')).json();
    const playlist = payload.config.music.playlists.find(p => p.tracks.some(t => t.id === id));
    assert.ok(playlist);
    playlist.tracks = [playlist.tracks.find(t => t.id === id)];
    payload.config.music.playlists = [playlist];
    payload.config.music.startupPlaylist = playlist.id;
    payload.config.music.startupRandomPlaylists = [playlist.id];
    const browser = await chromium.launch({ ...(process.env.BIO_BROWSER ? { executablePath: process.env.BIO_BROWSER } : {}), headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
    try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
        const errors = [], samples = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.route('**/api/public/site', route => route.fulfill({ json: payload }));
        await page.route('**/api/public/events', route => route.abort());
        await page.route('**/api/public/visits', route => route.fulfill({ json: { count: 1 } }));
        if (!process.env.BIO_LIVE_LRC) await page.route('**/lyrics/' + id + '.lrc*', route => route.fulfill({ path: path.join(root, 'assets/music/Remix-music/03-doanduyenbolo-remix.lrc'), contentType: 'text/plain; charset=utf-8' }));
        await page.goto(process.env.BIO_PREVIEW || 'http://127.0.0.1:8787/', { waitUntil: 'domcontentloaded' });
        await page.evaluate(() => MeowLiveContent.ready);
        await page.waitForFunction(() => document.querySelector('audio').readyState >= 2);
        await page.evaluate(() => MeowProfileLayout.setMusicHidden(false, { motion: false }));
        await page.waitForFunction(() => document.getElementById('music-lyrics').dataset.state === 'ready');
        const seek = async time => {
            await page.locator('audio').evaluate((a, time) => { a.pause(); a.currentTime = time; }, time);
            await page.waitForFunction(() => !document.querySelector('audio').seeking);
            await page.waitForTimeout(80);
        };
        for (const width of [1440, 390]) {
            await page.setViewportSize({ width, height: 1100 });
            await seek(150);
            assert.equal(await page.locator('#overview-music').evaluate(el => el.style.getPropertyValue('--scene-progress')), '1', 'An actual marked break still centers artwork');
            for (const time of [279, 280, 290, 310, 330, 334.42, 334.43, 335]) {
                await seek(time);
                const state = await page.evaluate(() => ({
                    progress: Number(document.getElementById('overview-music').style.getPropertyValue('--scene-progress')),
                    phase: document.getElementById('music-lyrics').musicLyricsController.phase.kind,
                    current: document.querySelector('.music-lyric-current').textContent,
                    opacity: Number(getComputedStyle(document.querySelector('.music-info')).opacity),
                    inert: document.querySelector('.music-player-transport').inert,
                    overflow: document.documentElement.scrollWidth > innerWidth + 1
                }));
                assert.equal(state.progress, 0, JSON.stringify({ width, time, state }));
                assert.notEqual(state.phase, 'instrumental');
                assert.ok(state.opacity === 1 && !state.inert && !state.overflow, JSON.stringify(state));
                assert.ok(!state.current.includes('Unverified') && !state.current.includes('Nhạc dạo'));
                samples.push({ width, time, phase: state.phase });
            }
        }
        // Also cross the old 04:39.14 boundary during actual playback.
        await seek(278.8);
        await page.locator('audio').evaluate(a => a.play());
        await page.waitForFunction(() => document.querySelector('audio').currentTime >= 280.2);
        assert.equal(await page.locator('#overview-music').evaluate(el => el.style.getPropertyValue('--scene-progress')), '0');
        await page.locator('audio').evaluate(a => a.pause());
        if (process.env.BIO_QA_OUTPUT) {
            await fs.mkdir(process.env.BIO_QA_OUTPUT, { recursive: true });
            await seek(290);
            await page.locator('#overview-music').screenshot({ path: path.join(process.env.BIO_QA_OUTPUT, 'reported-vocal-mobile.png') });
            await page.setViewportSize({ width: 1440, height: 1000 });
            await seek(290);
            await page.locator('#overview-music').screenshot({ path: path.join(process.env.BIO_QA_OUTPUT, 'reported-vocal-desktop.png') });
        }
        assert.equal(await page.locator('audio').count(), 1);
        assert.deepEqual(errors, []);
        console.log(JSON.stringify({ passed: true, realTrack: playlist.tracks[0].title, liveLrc: !!process.env.BIO_LIVE_LRC, samples, playbackBoundarySafe: true, noServerWrites: true, errors }));
    } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
