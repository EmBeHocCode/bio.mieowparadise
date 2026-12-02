/* Regression checks for title renderer handoff, live time and compact lyrics. */
const fs = require('node:fs/promises'), path = require('node:path'), assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..'), preview = process.env.BIO_PREVIEW || 'http://127.0.0.1:8787/';
const seconds = value => { const m = value.match(/^(\d+):(\d{2})\.(\d{2})$/); assert.ok(m, value); return Number(m[1])*60+Number(m[2])+Number(m[3])/100; };
(async () => {
    const config = JSON.parse(await fs.readFile(path.join(root, 'server/admin/seed.json'), 'utf8')).config;
    const playlist = config.music.playlists.find(p => p.id === 'chill'); playlist.tracks = playlist.tracks.slice(0,1);
    config.music.playlists = [playlist]; config.music.startupPlaylist = 'chill'; config.music.startupRandomPlaylists = ['chill'];
    let version = 0;
    const browser = await chromium.launch({ ...(process.env.BIO_BROWSER ? { executablePath: process.env.BIO_BROWSER } : {}), headless: true, args: ['--mute-audio','--autoplay-policy=no-user-gesture-required'] });
    try {
        const page = await browser.newPage({ viewport: { width: 390, height: 1100 } }), errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.route('**/api/public/site', route => route.fulfill({ json: { version: String(version), config } }));
        await page.route('**/api/public/events', route => route.abort());
        await page.route('**/*.ttf', route => route.fulfill({ contentType:'font/ttf', path:path.join(root, new URL(route.request().url()).pathname) }));
        await page.route('**/*.lrc*', route => route.fulfill({contentType:'text/plain; charset=utf-8',body:'[00:00.00] Lời mở đầu.\n[00:30.00] Những tháng năm bên nhau, người vẫn là điều đẹp nhất.\n[01:30.00] Hãy để trái tim mình được nghỉ ngơi.'}));
        await page.goto(preview, {waitUntil:'domcontentloaded'});
        await page.locator('#profile-summary > .profile-card-grip').focus();await page.keyboard.press('ArrowUp');
        await page.waitForFunction(() => document.documentElement.dataset.overviewMusic === 'shown' && !document.documentElement.classList.contains('profile-layout-moving'));
        await page.evaluate(() => Promise.all([MeowLiveContent.ready,document.fonts.load('18px "Bungee Shade"'),document.fonts.load('16px Tapestry')]));
        await page.waitForFunction(() => document.querySelector('audio').readyState>=2 && document.getElementById('music-title').classList.contains('has-shard-renderer'));
        await page.locator('#music-title').evaluate(el => el.scrollIntoView({block:'center'}));
        await page.mouse.move(0,0); await page.waitForTimeout(2200);
        await page.locator('audio').evaluate(a => { a.pause(); a.currentTime=45.07; });
        await page.waitForFunction(() => !document.querySelector('audio').seeking);
        const shown = await page.locator('#music-current-time').textContent(), actual = await page.locator('audio').evaluate(a=>a.currentTime);
        assert.ok(Math.abs(seconds(shown)-actual)<.011, 'Pause/seek must show the real media time');
        await page.waitForTimeout(350); assert.equal(await page.locator('#music-current-time').textContent(),shown);
        // A late MP3 duration correction must update even while paused.
        await page.locator('audio').evaluate(a=>{Object.defineProperty(a,'duration',{configurable:true,value:a.duration+.37});a.dispatchEvent(new Event('durationchange'));});
        assert.ok(Math.abs(seconds(await page.locator('#music-duration').textContent())-await page.locator('audio').evaluate(a=>a.duration))<.011);
        await page.locator('audio').evaluate(a=>{delete a.duration;a.dispatchEvent(new Event('durationchange'));});
        // Losing focus after a canceled seek must release the preview clock.
        await page.locator('#music-progress').focus();
        await page.locator('#music-progress').evaluate(input=>{input.value=70;input.dispatchEvent(new Event('input',{bubbles:true}));input.blur();});
        assert.ok(Math.abs(seconds(await page.locator('#music-current-time').textContent())-await page.locator('audio').evaluate(a=>a.currentTime))<.011);
        await page.locator('audio').evaluate(a=>a.play()); await page.waitForTimeout(180);
        const clock = await page.evaluate(()=>new Promise(resolve=>{const a=document.querySelector('audio'),label=document.getElementById('music-current-time'),values=new Set(),errors=[],start=performance.now();function sample(now){const m=label.textContent.match(/^(\d+):(\d{2})\.(\d{2})$/);values.add(label.textContent);if(m)errors.push(Math.abs(a.currentTime-(Number(m[1])*60+Number(m[2])+Number(m[3])/100)));if(now-start<1500)requestAnimationFrame(sample);else{errors.sort((a,b)=>a-b);resolve({distinct:values.size,p95:errors[Math.floor(errors.length*.95)],max:Math.max(...errors)});}}requestAnimationFrame(sample);}));
        assert.ok(clock.distinct>=20 && clock.p95<.09,JSON.stringify(clock));
        await page.locator('audio').evaluate(a=>a.pause());
        await page.locator('.music-title-shards').evaluate(c=>c.dataset.rendererToken='same');
        const recording = page.evaluate(()=>new Promise(resolve=>{const title=document.getElementById('music-title'),start=performance.now(),samples=[];function sample(now){const c=document.querySelector('.music-title-shards');samples.push({owned:title.classList.contains('has-shard-renderer'),active:title.classList.contains('is-shattering'),same:c?.dataset.rendererToken==='same',size:title.style.fontSize});if(now-start<6500)requestAnimationFrame(sample);else resolve({gaps:samples.filter(s=>!s.owned).length,replacements:samples.filter(s=>!s.same).length,hasBurst:samples.some(s=>s.active),hasRest:samples.some(s=>!s.active),sizes:[...new Set(samples.map(s=>s.size))]});}requestAnimationFrame(sample);}));
        await page.waitForTimeout(800); playlist.name += ' metadata refresh'; version++;
        await page.evaluate(()=>MeowLiveContent.refresh());
        const title = await recording;
        assert.equal(title.gaps,0,JSON.stringify(title)); assert.equal(title.replacements,0,JSON.stringify(title));
        assert.ok(title.hasBurst&&title.hasRest&&title.sizes.length===1,JSON.stringify(title));
        const lyrics = await page.evaluate(()=>{const box=document.getElementById('music-lyrics'),host=document.getElementById('overview-music-slot'),line=box.querySelector('.music-lyric-current');return{width:box.getBoundingClientRect().width,available:host.clientWidth,font:parseFloat(getComputedStyle(line).fontSize),bodyHeight:box.querySelector('.music-lyrics-body').getBoundingClientRect().height,overflow:document.documentElement.scrollWidth>innerWidth+1};});
        assert.ok(lyrics.width<=lyrics.available*.94 && lyrics.font>=17 && !lyrics.overflow,JSON.stringify(lyrics));
        const lineBox=await page.locator('.music-lyric-current').boundingBox();
        await page.mouse.move(lineBox.x+2,lineBox.y+lineBox.height/2);await page.mouse.down();await page.mouse.move(lineBox.x+lineBox.width-2,lineBox.y+lineBox.height/2,{steps:10});await page.mouse.up();
        assert.equal(await page.evaluate(()=>getSelection().toString()),'', 'Player text must not become selected while dragging');
        await page.evaluate(()=>{const input=document.createElement('textarea');input.id='selection-edit-test';input.value='Editable input';input.style.cssText='position:fixed;left:0;top:0;z-index:99999';document.body.append(input);input.focus();});
        await page.keyboard.press('Control+a');assert.ok(await page.locator('#selection-edit-test').evaluate(el=>el.selectionEnd-el.selectionStart===el.value.length));await page.locator('#selection-edit-test').evaluate(el=>el.remove());
        await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>!document.querySelector('.music-title-shards'));
        assert.notEqual(await page.locator('#music-title').evaluate(el=>getComputedStyle(el).webkitTextFillColor),'rgba(0, 0, 0, 0)');
        if(process.env.BIO_QA_OUTPUT){await fs.mkdir(process.env.BIO_QA_OUTPUT,{recursive:true});await page.locator('#overview-music').screenshot({path:path.join(process.env.BIO_QA_OUTPUT,'compact-lyrics-stable-title.png')});}
        assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,clock,title,lyrics,pauseSeek:true,durationCorrection:true,canceledSeek:true,noAccidentalTextSelection:true,editableFieldsWork:true,errors}));
    } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
