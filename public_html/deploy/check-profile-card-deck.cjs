/* Browser checks for the real deck: gestures, cancellation and media continuity. */
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..'),url=process.env.BIO_PREVIEW||'http://127.0.0.1:8787/';
(async()=>{
 const config=JSON.parse(await fs.readFile(path.join(root,'server/admin/seed.json'),'utf8')).config;
 config.music.playlists=config.music.playlists.slice(0,1);config.music.playlists[0].tracks=config.music.playlists[0].tracks.slice(0,1);
 config.music.startupPlaylist=config.music.playlists[0].id;config.music.startupRandomPlaylists=[config.music.startupPlaylist];
 const browser=await chromium.launch({...(process.env.BIO_BROWSER?{executablePath:process.env.BIO_BROWSER}:{}),headless:true,args:['--mute-audio','--autoplay-policy=no-user-gesture-required']});
 try {
  const context=await browser.newContext({viewport:{width:1440,height:1000},hasTouch:true}),page=await context.newPage(),errors=[],samples=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/public/site',route=>route.fulfill({json:{version:'deck-test',config}}));
  await page.route('**/api/public/events',route=>route.abort());
  await page.route('**/*.ttf',route=>route.fulfill({contentType:'font/ttf',path:path.join(root,decodeURIComponent(new URL(route.request().url()).pathname))}));
  await page.goto(url,{waitUntil:'domcontentloaded'});await page.evaluate(()=>MeowLiveContent.ready);
  await page.waitForFunction(()=>document.querySelector('audio').readyState>=2);
  await page.locator('audio').evaluate(a=>{a.pause();a.currentTime=33.25;a.dataset.deckToken='original';});
  const media=()=>page.locator('audio').evaluate(a=>({src:a.src,time:a.currentTime,token:a.dataset.deckToken,count:document.querySelectorAll('audio').length}));
  const before=await media();
  const settled=async card=>{await page.waitForFunction(card=>document.documentElement.dataset.overviewMusic===(card==='music'?'shown':'hidden')&&!document.documentElement.classList.contains('profile-layout-moving'),card);await page.waitForTimeout(60);};
  const check=async card=>{
   const state=await page.evaluate(()=>{const p=document.getElementById('profile-summary'),m=document.getElementById('overview-music'),h=p.parentElement,a=p.hidden?m:p,b=a.getBoundingClientRect(),d=h.getBoundingClientRect();return{profile:p.hidden,music:m.hidden,width:b.width,height:b.height,hostHeight:d.height,center:Math.abs((b.left+b.width/2)-(d.left+d.width/2)),overflow:document.documentElement.scrollWidth>innerWidth+1,preview:document.documentElement.dataset.cardPreview,focusHidden:!!document.activeElement.closest('[hidden],[inert]')};});
   assert.equal(state.profile,card==='music',JSON.stringify(state));assert.equal(state.music,card==='profile');assert.ok(!state.overflow&&state.center<1&&Math.abs(state.height-state.hostHeight)<2&&!state.preview&&!state.focusHidden,JSON.stringify(state));
   const after=await media();assert.equal(after.src,before.src);assert.equal(after.token,'original');assert.equal(after.count,1);assert.ok(Math.abs(after.time-before.time)<.05,JSON.stringify(after));return state;
  };
  const drag=async(card,delta,{cancel=false}={})=>{
   const grip=page.locator(`#${card==='music'?'overview-music':'profile-summary'} > .profile-card-grip`);await grip.scrollIntoViewIfNeeded();const box=await grip.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
   await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x,y+delta,{steps:10});
   await page.waitForTimeout(80);
   const live=await page.evaluate(()=>({switching:document.querySelector('.profile-card-deck').classList.contains('card-deck-switching'),cards:[...document.querySelectorAll('.profile-card-deck > .glass-card')].map(el=>({height:el.getBoundingClientRect().height,opacity:Number(getComputedStyle(el).opacity),transform:getComputedStyle(el).transform}))}));
   assert.ok(live.switching&&live.cards.every(c=>c.height>0),JSON.stringify(live));
   if(cancel)await page.keyboard.press('Escape');
   await page.mouse.up();return live;
  };
  await settled('profile');await check('profile');
  assert.equal(await page.locator('.profile-music-toggle, .profile-restore').count(),0,'The three redundant card toggle buttons must be removed');
  assert.equal(await page.locator('.profile-music-layout-toggle[hidden]').count(),1,'Keep the Compact toggle implemented but hidden');
  assert.equal(await page.locator('.profile-actions .profile-view-toggle').isVisible(),false,'No Detail button in compact profile');
  await page.locator('#profile-summary > .profile-card-grip').click();await settled('profile');await check('profile');
  for(const width of [1440,768,390,320]){
   await page.setViewportSize({width,height:width<500?844:1000});
   for(const mode of ['album','classic']){
    await page.evaluate(mode=>MeowProfileLayout.setMusicLayout(mode,{motion:false}),mode);
    await page.locator('#profile-summary > .profile-card-grip').focus();await page.keyboard.press('ArrowUp');await settled('music');
    const music=await check('music');
    assert.equal(await page.locator('.profile-music-layout-toggle').isVisible(),false,'Compact must have no visible public toggle');
    assert.equal(await page.locator('.profile-music-layout-toggle').evaluate(el=>getComputedStyle(el).display),'none');
    assert.equal(await page.locator('#overview-music .card-grip-arrow').isVisible(),false,'The grip has no chevron');
    await page.locator('#overview-music > .profile-card-grip').click();await settled('music');await check('music');
    const handle=await page.locator('#overview-music > .profile-card-grip').evaluate(el=>({width:el.offsetWidth,outline:getComputedStyle(el).outlineStyle,border:getComputedStyle(el).borderWidth,before:getComputedStyle(el,'::before').content,label:el.getAttribute('aria-label')}));
    assert.ok(handle.width<=80&&handle.outline==='none'&&handle.border==='0px'&&handle.before==='none'&&!/click|bấm/.test(handle.label),JSON.stringify(handle));
    const partial=await drag('music',12);await settled('music');await check('music');
    assert.ok(partial.cards.some(c=>c.opacity>0&&c.opacity<1));
    await drag('music',100);await settled('profile');await check('profile');
    await drag('profile',-100);await settled('music');await check('music');
    assert.equal(await page.evaluate(()=>MeowProfileLayout.musicLayout),mode);
    await drag('music',80,{cancel:true});await settled('music');await check('music');
    await page.locator('#overview-music > .profile-card-grip').focus();await page.keyboard.press('ArrowDown');await settled('profile');await check('profile');
    samples.push({width,mode,musicHeight:music.height});
   }
  }
  // A touch gesture uses the same grip and must not scroll the document.
  await page.setViewportSize({width:390,height:844});await page.evaluate(()=>MeowProfileLayout.setMusicLayout('album',{motion:false}));
  const touch=await context.newCDPSession(page),grip=page.locator('#profile-summary > .profile-card-grip');await grip.scrollIntoViewIfNeeded();const box=await grip.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2,scroll=await page.evaluate(()=>scrollY);
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  for(let i=1;i<=8;i++)await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-i*13}]});
  assert.equal(await page.evaluate(()=>scrollY),scroll);
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await settled('music');await check('music');
  // Reduced motion keeps drag/keyboard controls, and still ignores a plain click.
  await page.emulateMedia({reducedMotion:'reduce'});await page.locator('#overview-music > .profile-card-grip').click();await settled('music');
  await page.keyboard.press('ArrowDown');await settled('profile');
  await page.locator('#profile-summary > .profile-card-grip').focus();await page.keyboard.press('ArrowUp');await settled('music');await check('music');
  // Details remains the original sidebar and returns to the selected music card.
  await page.evaluate(()=>MeowProfileLayout.setDetails(true,{motion:false}));
  assert.equal(await page.locator('#profile-summary').isVisible(),true);assert.equal(await page.locator('#profile-details').isVisible(),true);
  const close=await page.locator('.profile-actions .profile-view-toggle').boundingBox(),profile=await page.locator('#profile-summary').boundingBox();
  assert.ok(close&&close.y-profile.y<=12&&profile.x+profile.width-close.x-close.width<=12,'Collapse control stays at the top right of the detail sidebar');
  assert.equal(await page.locator('.detail-view-toolbar').isVisible(),false,'No duplicate collapse toolbar');
  await page.evaluate(()=>MeowProfileLayout.setDetails(false,{motion:false}));await settled('music');await check('music');
  await page.locator('#music-toggle-btn').click();
  assert.equal(await page.locator('#music-content').evaluate(p=>p.classList.contains('active')),true);
  assert.equal(await page.locator('#music-title').evaluate(el=>!!el.closest('#music-content')),true);
  await page.locator('#music-toggle-btn').click();await check('music');
  assert.equal(await page.locator('#music-title').evaluate(el=>!!el.closest('#overview-music')),true);
  await page.emulateMedia({reducedMotion:'no-preference'});await page.locator('audio').evaluate(a=>a.play());
  const playing=await page.locator('audio').evaluate(a=>a.currentTime);await page.evaluate(()=>MeowProfileLayout.setMusicHidden(true));await page.evaluate(()=>MeowProfileLayout.setMusicHidden(false));
  assert.ok(await page.locator('audio').evaluate((a,t)=>!a.paused&&a.currentTime>t,playing));
  await page.locator('audio').evaluate(a=>a.pause());
  if(process.env.BIO_QA_OUTPUT){await fs.mkdir(process.env.BIO_QA_OUTPUT,{recursive:true});await page.screenshot({path:path.join(process.env.BIO_QA_OUTPUT,'music-card-mobile.png'),fullPage:true});await page.evaluate(()=>MeowProfileLayout.setMusicHidden(true));await page.screenshot({path:path.join(process.env.BIO_QA_OUTPUT,'profile-card-mobile.png'),fullPage:true});await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:path.join(process.env.BIO_QA_OUTPUT,'profile-card-desktop.png'),fullPage:true});await page.evaluate(()=>MeowProfileLayout.setMusicHidden(false));await page.screenshot({path:path.join(process.env.BIO_QA_OUTPUT,'music-card-desktop.png'),fullPage:true});}
  assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,samples,dragOnly:true,clickIgnored:true,compactGripWithoutRing:true,touch:true,canceledDrag:true,keyboard:true,reducedMotion:true,details:true,mediaPreserved:true,playingContinuously:true,errors}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
