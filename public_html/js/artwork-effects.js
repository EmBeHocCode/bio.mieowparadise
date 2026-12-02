/* One transparent compositor, three small video textures, no SVG video filters. */
(() => {
    window.createArtworkEffects = ({ card, host, halo }) => {
        if (window.MeowMotionProfile?.lite) {
            const still = document.createElement('div'), network = document.createElement('div');
            still.className = 'artwork-effects-still'; network.className = 'artwork-network-still';
            still.setAttribute('aria-hidden', 'true'); network.setAttribute('aria-hidden', 'true');
            card.prepend(still); halo.append(network);
            return {
                setVisible(value) { still.hidden = network.hidden = !value; },
                setRunning() { still.dataset.state = 'static'; },
                resize() {}, setTracking() {},
                dispose() { still.remove(); network.remove(); }
            };
        }
        const canvas = document.createElement('canvas'); canvas.className = 'artwork-effects-canvas';
        canvas.setAttribute('aria-hidden', 'true'); card.prepend(canvas);
        const events = new AbortController(), compact = matchMedia('(max-width: 767px), (pointer: coarse)');
        const gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: false, powerPreference: 'low-power' });
        const ctx = gl ? null : canvas.getContext('2d');
        if (!gl && !ctx) { canvas.remove(); return null; }
        let disposed = false, running = false, lost = false, raf = 0, last = 0, width = 1, height = 1, tracking = false;
        let program, buffer, textures = [], uniforms = {}, ready = false;
        let rect = [0, 0, 1, 1], tint = [1, 1, 1], timers = [];
        const names = ['bg-fx-lite', 'nebula-fx-lite', 'network-fx-lite'];
        const videos = names.map(name => {
            const video = document.createElement('video');
            video.muted = video.defaultMuted = true; video.loop = true; video.playsInline = true; video.preload = 'none';
            video.disablePictureInPicture=true;
            const asset = compact.matches ? name.replace('-lite', '-mobile') : name;
            const source = new URL(`./assets/musiceffect/${asset}.mp4`, document.baseURI);
            source.searchParams.set('v', '3-mobile-budget'); video.src = source.href;
            return video;
        });
        const uploaded = [-1, -1, -1], fadeStart = [-1, -1, -1], uploadAt = [-Infinity, -Infinity, -Infinity];
        const mediaTimes = [-1,-1,-1], progressAt = [0,0,0], recoveryAt = [-Infinity,-Infinity,-Infinity];
        let uploadCursor = 0;
        const layerFade = (index, now) => {
            if (fadeStart[index] < 0) fadeStart[index] = now;
            const t = Math.max(0, Math.min(1, (now - fadeStart[index]) / 750));
            return t * t * (3 - 2 * t);
        };
        function setupGL() {
            const shader = (type, source) => {
                const value = gl.createShader(type); gl.shaderSource(value, source); gl.compileShader(value);
                if (!gl.getShaderParameter(value, gl.COMPILE_STATUS)) throw new Error('Artwork shader unavailable');
                return value;
            };
            const vs = shader(gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 uv;void main(){uv=vec2((p.x+1.)*.5,(1.-p.y)*.5);gl_Position=vec4(p,0.,1.);}');
            const fs = shader(gl.FRAGMENT_SHADER, `precision mediump float;
                varying vec2 uv;uniform sampler2D bg;uniform sampler2D neb;uniform sampler2D net;
                uniform vec2 view;uniform vec2 bgSize;uniform vec2 nebSize;uniform vec4 netRect;
                uniform vec3 tint;uniform float beat;uniform vec3 loaded;
                vec2 cover(vec2 q,vec2 size){float a=view.x/view.y;float b=size.x/size.y;return(q-.5)*vec2(min(1.,a/b),min(1.,b/a))+.5;}
                float light(vec4 c){return max(0.,(c.r-.035)/.965);}
                void main(){
                    float bl=light(texture2D(bg,cover(uv,bgSize)));
                    float nl=light(texture2D(neb,cover((uv-.5)/beat+.5,nebSize)));
                    float b=bl*(1.15-.15*bl)*.52*(1.-.4*uv.x)*loaded.x;
                    float n=nl*(1.25-.25*nl)*.42*(1.-.4*uv.x)*loaded.y;
                    vec2 q=(uv-netRect.xy)/netRect.zw;float h=0.;
                    // Crop empty source margins so the network extends past
                    // the cover. Black source pixels contribute zero alpha.
                    if(q.x>=0.&&q.x<=1.&&q.y>=0.&&q.y<=1.){
                        vec2 nq=(q-.5)*.58+.5;
                        float edge=smoothstep(0.,.1,min(min(q.x,q.y),min(1.-q.x,1.-q.y)));
                        h=min(1.,light(texture2D(net,nq))*1.7)*.82*edge*loaded.z;
                    }
                    float alpha=1.-(1.-b)*(1.-n)*(1.-h);
                    // Keep bright details visible in red/purple themes while
                    // the softer surrounding light carries the chosen hue.
                    vec3 bc=mix(tint,vec3(1.),.42+.28*bl);
                    vec3 nc=mix(tint,vec3(1.),.56+.24*nl);
                    vec3 hc=mix(tint,vec3(1.),.40);
                    vec3 color=(bc*b+nc*n+hc*h)/max(.001,b+n+h);
                    gl_FragColor=vec4(color,alpha);
                }`);
            program = gl.createProgram(); gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program);
            gl.deleteShader(vs); gl.deleteShader(fs);
            if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Artwork program unavailable');
            gl.useProgram(program); buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
            const position = gl.getAttribLocation(program, 'p'); gl.enableVertexAttribArray(position); gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
            for (const name of ['view','bgSize','nebSize','netRect','tint','beat','loaded']) uniforms[name] = gl.getUniformLocation(program, name);
            textures = videos.map((_, index) => {
                const texture = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + index); gl.bindTexture(gl.TEXTURE_2D, texture);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0,0,0,255]));
                gl.uniform1i(gl.getUniformLocation(program, ['bg','neb','net'][index]), index); return texture;
            });
            uploaded.fill(-1); uploadAt.fill(-Infinity); uploadCursor = 0;
            fadeStart.fill(-1); ready = false; canvas.classList.remove('is-ready');
        }
        if (gl) { try { setupGL(); } catch { canvas.remove(); videos.forEach(v => { v.removeAttribute('src'); v.load(); }); return null; } }
        else canvas.style.mixBlendMode = 'screen';
        const colorCanvas = document.createElement('canvas'); colorCanvas.width = colorCanvas.height = 1;
        const colorPaint = colorCanvas.getContext('2d');
        function updateTint() {
            colorPaint.clearRect(0,0,1,1); colorPaint.fillStyle = getComputedStyle(card).getPropertyValue('--effect-accent-color') || '#fff';
            colorPaint.fillRect(0,0,1,1); tint = [...colorPaint.getImageData(0,0,1,1).data].slice(0,3).map(v => v / 255);
            const peak = Math.max(...tint);
            tint = tint.map(v => peak > .01 ? v / peak : 1);
        }
        function resize() {
            width = Math.max(1, card.clientWidth - 2); height = Math.max(1, card.clientHeight - 2);
            // Background decoration stays at CSS resolution; spectrum keeps its own DPR.
            const scale = compact.matches ? .8 : 1;
            const pixelsWide = Math.max(1, Math.round(width * scale)), pixelsHigh = Math.max(1, Math.round(height * scale));
            if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) { canvas.width = pixelsWide; canvas.height = pixelsHigh; }
            const c = canvas.getBoundingClientRect(), a = halo.getBoundingClientRect();
            const zoom = a.width / Math.max(1, halo.offsetWidth) / (c.width / Math.max(1, canvas.clientWidth));
            const size = (parseFloat(host.style.getPropertyValue('--artwork-network-size')) || 300) * zoom;
            if (c.width && c.height) rect = [((a.x + a.width/2 - c.x)/c.width), ((a.y + a.height/2 - c.y)/c.height), size/width, size/height];
            if (gl) gl.viewport(0,0,canvas.width,canvas.height);
            else ctx.setTransform(scale,0,0,scale,0,0);
        }
        function draw2D(beat, now) {
            ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#000'; ctx.fillRect(0,0,width,height);
            ctx.globalCompositeOperation = 'screen';
            videos.forEach((video,index) => {
                if (video.readyState < 2) return;
                ctx.globalAlpha = [.48,.40,.82][index] * layerFade(index, now);
                if (index === 2) { const w=rect[2]*width*beat,h=rect[3]*height*beat; ctx.drawImage(video,video.videoWidth*.21,video.videoHeight*.21,video.videoWidth*.58,video.videoHeight*.58,rect[0]*width-w/2,rect[1]*height-h/2,w,h); }
                else { const ratio=Math.max(width/video.videoWidth,height/video.videoHeight)*(index===1?beat:1),w=video.videoWidth*ratio,h=video.videoHeight*ratio;ctx.drawImage(video,(width-w)/2,(height-h)/2,w,h); }
            });
            ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = `rgb(${tint.map(v=>Math.round((.55+.45*v)*255)).join(',')})`; ctx.fillRect(0,0,width,height);
            ctx.globalCompositeOperation = 'source-over';
        }
        function frame(now) {
            raf = 0; if (!running || disposed || lost) return;
            const interval = 1000 / (gl ? compact.matches ? 16 : 20 : 12);
            videos.forEach((video, index) => {
                if (mediaTimes[index] !== video.currentTime) { mediaTimes[index] = video.currentTime; progressAt[index] = now; }
                // Repair media backends parked at the last frame of a loop.
                // Normal playback and intentionally paused video are untouched.
                if (!video.paused && !video.seeking && video.readyState >= 2 && Number.isFinite(video.duration) && video.duration > 0 &&
                    video.currentTime >= video.duration - .04 && now - progressAt[index] > 350 && now - recoveryAt[index] > 1500) {
                    recoveryAt[index] = now;
                    try { video.currentTime = 0; } catch { /* The decoder may be temporarily unseekable. */ }
                }
            });
            if (gl) {
                // Upload one fresh video frame per browser paint, instead of
                // blocking the audio/UI with three uploads in the same paint.
                for (let offset = 0; offset < videos.length; offset++) {
                    const index = (uploadCursor + offset) % videos.length, video = videos[index];
                    // Playback statistics may be stale for detached video.
                    // They must never gate texture freshness.
                    const stamp = Math.floor(video.currentTime * (compact.matches ? 16 : 24));
                    if (video.readyState < 2 || uploaded[index] === stamp || now - uploadAt[index] < interval - 1) continue;
                    gl.activeTexture(gl.TEXTURE0 + index); gl.bindTexture(gl.TEXTURE_2D, textures[index]);
                    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video); uploaded[index] = stamp; uploadAt[index] = now; } catch { /* Keep the last valid texture. */ }
                    uploadCursor = (index + 1) % videos.length;
                    break;
                }
            }
            if (last && now-last < interval-1) { raf=requestAnimationFrame(frame); return; } last=now;
            if (tracking) resize();
            const beat = Math.max(1, host.artworkBeatScale || 1);
            if (gl) {
                gl.useProgram(program);
                const loaded = videos.map((_, index) => uploaded[index] < 0 ? 0 : layerFade(index, now));
                gl.uniform2f(uniforms.view,width,height);
                gl.uniform2f(uniforms.bgSize,videos[0].videoWidth||640,videos[0].videoHeight||360);
                gl.uniform2f(uniforms.nebSize,videos[1].videoWidth||400,videos[1].videoHeight||400);
                gl.uniform4f(uniforms.netRect,rect[0]-rect[2]*beat/2,rect[1]-rect[3]*beat/2,rect[2]*beat,rect[3]*beat);
                gl.uniform3fv(uniforms.tint,tint);gl.uniform1f(uniforms.beat,beat);gl.uniform3fv(uniforms.loaded,loaded);
                gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
                ready ||= loaded.some(Boolean);
            } else { draw2D(beat, now); ready ||= videos.some(v=>v.readyState>=2); }
            if (ready) canvas.classList.add('is-ready');
            raf=requestAnimationFrame(frame);
        }
        function setRunning(value) {
            if (running === value || disposed) return; running=value;last=0;
            mediaTimes.fill(-1); progressAt.fill(performance.now());
            timers.forEach(clearTimeout);timers=[];
            if (!value) { cancelAnimationFrame(raf);raf=0;videos.forEach(v=>v.pause());canvas.dataset.state='paused';return; }
            fadeStart.fill(-1); ready = false; canvas.classList.remove('is-ready');
            videos.forEach((video,index)=>timers.push(setTimeout(()=>playVideo(video),index*180)));
            canvas.dataset.state=gl?'playing':'fallback';raf=requestAnimationFrame(frame);
        }
        const size = new ResizeObserver(resize);size.observe(card);size.observe(halo);
        const theme = new MutationObserver(updateTint);theme.observe(document.documentElement,{attributes:true,attributeFilter:['style','class']});
        const starting = new Set();
        function playVideo(video) {
            if (!running || disposed || lost || document.hidden || !video.paused || starting.has(video)) return;
            starting.add(video);
            void video.play().catch(()=>{}).finally(()=>{ starting.delete(video); if (!running || disposed || lost || document.hidden) video.pause(); });
        }
        // Retry after media becomes ready and on the next gesture, including a
        // first play rejected before metadata loaded. Never reload a live video.
        const resumeWarmMedia = () => videos.forEach(playVideo);
        videos.forEach(video => ['loadeddata','canplay'].forEach(name => video.addEventListener(name, () => playVideo(video), {signal:events.signal})));
        card.addEventListener('pointerdown',resumeWarmMedia,{signal:events.signal});
        card.addEventListener('keydown',resumeWarmMedia,{signal:events.signal});
        canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();lost=true;cancelAnimationFrame(raf);raf=0;videos.forEach(v=>v.pause());},{signal:events.signal});
        canvas.addEventListener('webglcontextrestored',()=>{
            lost=false;
            try { setupGL();resize();if(running){videos.forEach(playVideo);raf=requestAnimationFrame(frame);} }
            catch { setRunning(false);canvas.hidden=true;canvas.dataset.state='unavailable'; }
        },{signal:events.signal});
        updateTint();resize();
        return { setVisible(value) { canvas.hidden=!value; }, setRunning, resize, setTracking(value) { tracking=value; resize(); },
            dispose() { setRunning(false);disposed=true;events.abort();size.disconnect();theme.disconnect();videos.forEach(v=>{v.removeAttribute('src');v.load();v.remove();});if(gl){textures.forEach(t=>gl.deleteTexture(t));gl.deleteBuffer(buffer);gl.deleteProgram(program);}canvas.remove(); }
        };
    };
})();
