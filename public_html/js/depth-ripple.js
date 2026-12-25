/* Refract the original vortex texture. Every pixel comes from depth.webp. */
(() => {
    'use strict';
    const surface = document.querySelector('.depth-surface');
    if (!surface) return;

    const motion = matchMedia('(min-width: 768px) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    const source = new Image();
    source.src = new URL('../assets/depth.webp', document.currentScript.src);
    const canvas = document.createElement('canvas');
    const interval = 1000 / 30;
    let draw, frame, last = 0, elapsed = 0, loading = false;

    function renderer() {
        const gl = canvas.getContext('webgl2', {
            alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power'
        });
        if (!gl) return null;

        const program = gl.createProgram();
        function attach(type, code) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, code);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
            gl.deleteShader(shader);
        }
        attach(gl.VERTEX_SHADER, `#version 300 es
            out vec2 uv;
            void main() {
                vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
                uv = vec2(corner.x, 1.0 - corner.y);
                gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
            }`);
        attach(gl.FRAGMENT_SHADER, `#version 300 es
            precision highp float;
            uniform sampler2D original;
            uniform vec2 crop;
            uniform float time;
            in vec2 uv;
            out vec4 pixel;
            void main() {
                vec2 p = (uv - 0.5) * crop;
                float r = length(p);
                // A soft travelling crest bends the folds, tapering off near the texture edges.
                float phase = 53.0 * r - 1.75 * time + 1.6 * sin(7.0 * p.x + 4.0 * p.y);
                float wave = sin(phase) + 0.32 * sin(1.76 * phase + 5.0 * p.y);
                float envelope = smoothstep(0.08, 0.25, r) * (1.0 - smoothstep(0.4, 0.5, r));
                float strength = 0.019 * envelope * smoothstep(0.0, 1.2, time);
                pixel = texture(original, 0.5 + p * (1.0 + strength * wave));
            }`);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            gl.deleteProgram(program);
            return null;
        }
        gl.useProgram(program);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        const crop = gl.getUniformLocation(program, 'crop');
        const time = gl.getUniformLocation(program, 'time');
        function resize() {
            const w = surface.clientWidth, h = surface.clientHeight;
            if (!w || !h) return;
            const ratio = Math.min(1, Math.sqrt(1400000 / (w * h)));
            const width = Math.round(w * ratio), height = Math.round(h * ratio);
            if (canvas.width !== width) canvas.width = width;
            if (canvas.height !== height) canvas.height = height;
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.uniform2f(crop, w / Math.max(w, h), h / Math.max(w, h));
        }
        return { resize, paint(seconds) {
            gl.uniform1f(time, seconds);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        } };
    }

    function tick(now) {
        frame = requestAnimationFrame(tick);
        if (now - last < interval - 0.5) return;
        if (last) elapsed += Math.min(80, now - last);
        last = now;
        draw.paint(elapsed / 1000);
    }

    async function sync() {
        cancelAnimationFrame(frame);
        last = 0;
        if (!motion.matches || document.hidden) {
            canvas.remove();
            return;
        }
        if (!draw) {
            if (loading) return;
            loading = true;
            try {
                await source.decode();
                if (!motion.matches || document.hidden) return;
                draw = renderer();
            } catch { return; } finally { loading = false; }
            if (!draw) return;
        }
        draw.resize();
        draw.paint(elapsed / 1000);
        surface.append(canvas);
        frame = requestAnimationFrame(tick);
    }

    canvas.addEventListener('webglcontextlost', event => {
        event.preventDefault();
        cancelAnimationFrame(frame);
        canvas.remove();
        draw = null;
    });
    canvas.addEventListener('webglcontextrestored', sync);
    new ResizeObserver(() => {
        if (!canvas.isConnected) return;
        draw.resize();
        draw.paint(elapsed / 1000);
    }).observe(surface);
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    if (document.documentElement.classList.contains('page-arriving')) {
        document.addEventListener('bio:arrivalend', sync, { once: true });
    } else sync();
})();
