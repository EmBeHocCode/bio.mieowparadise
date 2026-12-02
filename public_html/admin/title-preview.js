/* Use the real public markup, layout styles and title fitter; no media or API. */
(() => {
    let size = 18, mode = 'album', title = null, stage = null, controller = null, pending = 0;
    const lyricPreview = new URLSearchParams(location.search).get('section') === 'lyrics';
    function notify() {
        cancelAnimationFrame(pending);
        pending = requestAnimationFrame(() => {
            if (!title?.clientWidth) return;
            const target = lyricPreview ? document.getElementById('music-lyrics') : title;
            const line = lyricPreview ? target.querySelector('.music-lyric-current') : title;
            const box = target.getBoundingClientRect();
            parent.postMessage({ type: lyricPreview ? 'bio:lyric-preview-metrics' : 'bio:title-preview-metrics', x: box.x, y: box.y, width: box.width, height: box.height,
                fontSize: parseFloat(getComputedStyle(line).fontSize), rows: lyricPreview ? Math.round(line.offsetHeight / parseFloat(getComputedStyle(line).lineHeight)) : new Set([...title.children].map(s => s.offsetTop)).size }, location.origin);
        });
    }
    async function set(value) {
        await ready;
        size = Math.max(12, Math.min(32, Number(value.size) || 18));
        document.documentElement.style.setProperty('--music-lyric-size', `${Math.max(12, Math.min(32, Number(value.lyricSize) || 18))}px`);
        mode = ['album','classic','console'].includes(value.mode) ? value.mode : 'album';
        document.documentElement.dataset.musicLayout = mode === 'classic' ? 'classic' : 'album';
        const panel = document.getElementById('music-content');
        stage.setConsoleOpen(mode === 'console'); panel.classList.toggle('active', mode === 'console'); panel.inert = mode !== 'console';
        document.body.classList.toggle('music-is-open', mode === 'console');
        document.getElementById('overview-music').hidden = mode === 'console';
        controller.set(String(value.title || 'Giới hạn của nỗi đau')); controller.update(); notify();
    }
    const ready = (async () => {
        const response = await fetch('/title-preview-source.txt', {cache:'no-cache'});
        if (!response.ok) throw new Error('Preview source unavailable');
        const template = document.createElement('template'); template.innerHTML = await response.text();
        const overview = template.content.querySelector('#overview-music'), panel = template.content.querySelector('#music-content');
        if (!overview || !panel) throw new Error('Preview player unavailable');
        for (const image of panel.querySelectorAll('img')) image.removeAttribute('src');
        const app = document.createElement('div'), side = document.createElement('aside'); app.className='app-container'; side.className='sidebar-wrapper profile-card-deck';
        overview.hidden = false; side.append(overview); app.append(side); document.body.append(app,panel);
        stage = createProfileMusicStage({ panel, onVisible() {} });
        title = document.getElementById('music-title'); title.classList.add('music-title-effects');
        if (lyricPreview) {
            const lyrics = document.getElementById('music-lyrics');
            lyrics.querySelector('.music-lyrics-window').hidden = false;
            lyrics.querySelector('.music-lyrics-status').hidden = true;
            lyrics.querySelector('.music-lyric-current').classList.remove('is-instrumental');
            lyrics.querySelector('.music-lyric-current').textContent = 'Đừng nói chi';
            lyrics.querySelectorAll('.music-lyric-context').forEach(line => { line.textContent = 'Mình uống đi'; });
        }
        controller = MeowMusicTitle.create(title,{getSize:()=>size});
        await Promise.all([document.fonts.load('18px "Bungee Shade"'), document.fonts.load('18px Tapestry')]); controller.update();
        const resize = new ResizeObserver(notify); resize.observe(title);
        if (lyricPreview) resize.observe(document.getElementById('music-lyrics'));
        document.fonts.addEventListener('loadingdone',()=>{controller.update();notify();});
        notify();
    })();
    window.MeowTitlePreview = {ready,set};
    ready.catch(()=>parent.postMessage({type:'bio:title-preview-error'},location.origin));
})();
