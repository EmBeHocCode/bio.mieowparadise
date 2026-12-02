/* Save lyric size through a temporary admin and compare actual Bio/preview CSS. */
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..'),url=process.env.BIO_PREVIEW||'http://127.0.0.1:8787/';
(async()=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'bio-lyric-size-'));
 const {createAdminServer}=await import(pathToFileURL(path.join(root,'server/admin/server.mjs'))),app=await createAdminServer({dataDir:directory});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const api=`http://127.0.0.1:${app.server.address().port}`,password=crypto.randomBytes(24).toString('hex');let headers={};
 const call=async(route,method='GET',body,extra={})=>{const r=await fetch(api+route,{method,headers:{Origin:api,'Content-Type':'application/json',...headers,...extra},body:body&&JSON.stringify(body)});assert.ok(r.ok,`${route}: ${r.status}`);return r;};
 await call('/api/admin/setup','POST',{username:'lyric-owner',password});const login=await call('/api/admin/login','POST',{username:'lyric-owner',password});headers={Cookie:login.headers.getSetCookie()[0].split(';')[0],'X-CSRF-Token':(await login.json()).csrf};
 const browser=await chromium.launch({...(process.env.BIO_BROWSER?{executablePath:process.env.BIO_BROWSER}:{}),headless:true,args:['--mute-audio','--autoplay-policy=no-user-gesture-required']});
 try {
  const context=await browser.newContext({viewport:{width:1440,height:1100},permissions:['local-network-access']}),bio=await context.newPage(),owner=await context.newPage(),errors=[],results=[];
  for(const p of [bio,owner])p.on('pageerror',e=>errors.push(e.message));
  await bio.route(url,async route=>{const r=await route.fetch();await route.fulfill({response:r,body:(await r.text()).replace('https://bio-admin.mieowparadise.io.vn',api)});});
  await bio.route('**/*.ttf',route=>route.fulfill({contentType:'font/ttf',path:path.join(root,decodeURIComponent(new URL(route.request().url()).pathname))}));
  await bio.goto(url,{waitUntil:'domcontentloaded'});await bio.evaluate(()=>MeowLiveContent.ready);await bio.waitForFunction(()=>document.querySelector('audio').readyState>=2);
  await bio.locator('audio').evaluate(a=>{a.pause();a.currentTime=33.25;});const before=await bio.locator('audio').evaluate(a=>({src:a.src,time:a.currentTime}));
  await bio.evaluate(()=>MeowProfileLayout.setMusicHidden(false,{motion:false}));
  await owner.goto(api,{waitUntil:'domcontentloaded'});await owner.getByLabel('Tên đăng nhập',{exact:true}).fill('lyric-owner');await owner.getByLabel('Mật khẩu',{exact:true}).fill(password);await owner.locator('#login-submit').click();await owner.locator('#app').waitFor({state:'visible'});await owner.locator('[data-tab="appearance"]').click();
  const measure=el=>{const line=el.querySelector('.music-lyric-current'),context=el.querySelector('.music-lyric-context');return{width:el.clientWidth,font:parseFloat(getComputedStyle(line).fontSize),context:parseFloat(getComputedStyle(context).fontSize),fontFamily:getComputedStyle(line).fontFamily,contextHeight:context.offsetHeight,overflow:document.documentElement.scrollWidth>innerWidth+1};};
  for(const size of [12,24,32]){
   await owner.getByLabel('Cỡ chữ lyrics',{exact:true}).evaluate((input,value)=>{input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));},size);await owner.locator('#save-button').click();
   await bio.evaluate(()=>MeowLiveContent.refresh());await bio.waitForFunction(size=>MeowLiveContent.config.appearance.musicLyricSize===size,size);
   assert.equal((await(await call('/api/public/site')).json()).config.appearance.musicLyricSize,size);
   for(const width of [1440,390,320]){
    await bio.setViewportSize({width,height:1100});await owner.getByLabel('Màn hình xem trước lyrics',{exact:true}).selectOption(String(width));
    for(const mode of ['album','classic','console']){
     await bio.bringToFront();await bio.evaluate(async mode=>{const panel=document.getElementById('music-content'),open=panel.classList.contains('active');if(open!==(mode==='console'))document.getElementById('music-toggle-btn').click();if(mode!=='console')await MeowProfileLayout.setMusicLayout(mode,{motion:false});const box=document.getElementById('music-lyrics');box.querySelector('.music-lyrics-window').hidden=false;box.querySelector('.music-lyrics-status').hidden=true;box.querySelector('.music-lyric-current').classList.remove('is-instrumental');box.querySelector('.music-lyric-current').textContent='Đừng nói chi';box.querySelectorAll('.music-lyric-context').forEach(line=>line.textContent='Mình uống đi');},mode);
     await owner.bringToFront();await owner.getByLabel('Bố cục xem trước lyrics',{exact:true}).selectOption(mode);const frame=owner.frameLocator('.lyric-preview-frame');
     await owner.waitForFunction(({width,size,mode})=>{const w=document.querySelector('.lyric-preview-frame').contentWindow;return w.innerWidth===width&&w.document.documentElement.style.getPropertyValue('--music-lyric-size')===`${size}px`&&w.document.getElementById('music-content').classList.contains('active')===(mode==='console');},{width,size,mode});await owner.waitForTimeout(80);
     const actual=await bio.locator('#music-lyrics').evaluate(measure),shown=await frame.locator('#music-lyrics').evaluate(measure);
     assert.equal(actual.font,size,JSON.stringify({size,width,mode,actual}));assert.equal(shown.font,size);assert.ok(Math.abs(actual.width-shown.width)<=1&&Math.abs(actual.context-shown.context)<.02,JSON.stringify({size,width,mode,actual,shown}));assert.ok(!actual.overflow&&!shown.overflow&&actual.context<size&&actual.fontFamily.includes('Tapestry'));results.push({size,width,mode,widthPx:actual.width});
    }
   }
  }
  const after=await bio.locator('audio').evaluate(a=>({src:a.src,time:a.currentTime}));assert.equal(after.src,before.src);assert.ok(Math.abs(after.time-before.time)<.05);assert.deepEqual(errors,[]);
  if(process.env.BIO_QA_OUTPUT){await fs.mkdir(process.env.BIO_QA_OUTPUT,{recursive:true});await owner.locator('.lyric-preview-shell').screenshot({path:path.join(process.env.BIO_QA_OUTPUT,'lyric-size-admin.png')});}
  console.log(JSON.stringify({passed:true,combinations:results.length,liveSave:true,exactFontSize:true,previewMatchesBio:true,audioPreserved:true,errors}));
 }finally{await browser.close();app.server.closeAllConnections();await app.close();if(path.dirname(directory)!==path.resolve(os.tmpdir())||!path.basename(directory).startsWith('bio-lyric-size-'))throw Error('Invalid cleanup target');await fs.rm(directory,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
