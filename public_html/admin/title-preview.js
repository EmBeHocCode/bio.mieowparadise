/* Use the real public markup, layout styles and title fitter; no media or API. */
(() => {
    let size = 18, mode = 'album', title = null, stage = null, controller = null, pending = 0;
    function notify() {
        cancelAnimationFrame(pending);
        pending = requestAnimationFrame(() => {
            if (!title?.clientWidth) return;
            const box = title.getBoundingClientRect();
            parent.postMessage({ type: 'bio:title-preview-metrics', x: box.x, y: box.y, width: box.width, height: box.height,
                fontSize: parseFloat(getComputedStyle(title).fontSize), rows: new Set([...title.children].map(s => s.offsetTop)).size }, location.origin);
        });
    }
    async function set(value) {
        await ready;
        size = Math.max(12, Math.min(32, Number(value.size) || 18));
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
        const app = document.createElement('div'), side = document.createElement('aside'); app.className='app-container'; side.className='sidebar-wrapper';
        overview.hidden = false; side.append(overview); app.append(side); document.body.append(app,panel);
        stage = createProfileMusicStage({ panel, onVisible() {} });
        title = document.getElementById('music-title'); title.classList.add('music-title-effects');
        controller = MeowMusicTitle.create(title,{getSize:()=>size});
        await document.fonts.load('18px "Bungee Shade"'); controller.update();
        const resize = new ResizeObserver(notify); resize.observe(title);
        document.fonts.addEventListener('loadingdone',()=>{controller.update();notify();});
        notify();
    })();
    window.MeowTitlePreview = {ready,set};
    ready.catch(()=>parent.postMessage({type:'bio:title-preview-error'},location.origin));
})();
