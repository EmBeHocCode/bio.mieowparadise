/**
 * Letter Glitch — React Bits, copyright (c) 2026 David Haz.
 * Source: https://github.com/DavidHDev/react-bits/blob/e2eb04d89d5be5a633dba7b2d4adfd274e053767/src/content/Backgrounds/LetterGlitch/LetterGlitch.jsx
 * MIT + Commons Clause. Full notice: ../assets/vendor/react-bits/LICENSE.md
 * Original WebGL2 renderer, glyph atlas, state textures, walkers and interactions.
 * Adapted lifecycle and fragment shader with local cursor elevation for Meow Bio.
 */
(() => {
  'use strict';
const DEFAULT_CHARACTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ!@#$&*()-_+=/[]{};:<>.,0123456789';
const MAX_COLORS = 8;
const INTRO_SECONDS = 1.4;
const REST_RATE = 0.2;
const GLITCH_RATE = 0.1;
const MAX_WALKERS = 48;
// Trial intensity: 1 = expanding field, 0.6 = softer, 0 = disable music reaction.
const MUSIC_REACTION_STRENGTH = 1;

const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uAtlas;
uniform sampler2D uState;
uniform ivec2 uCell;
uniform ivec2 uGrid;
uniform int uAtlasColumns;
uniform vec2 uResolution;
uniform vec2 uOrigin;
uniform vec3 uBase;
uniform float uBaseOpacity;
uniform vec3 uColors[8];
uniform float uEdge;
uniform float uCenter;
uniform vec2 uPointer;
uniform float uRadius;
uniform float uPresence;
uniform float uPixelRatio;
uniform vec2 uTilt;
uniform float uReveal;
uniform float uTime;
uniform float uFlow;
uniform float uFlowScale;
uniform vec4 uMusic;
uniform vec4 uMusicWaves[3];
uniform vec3 uMusicWaveGains;
uniform vec4 uBackground;
out vec4 outColor;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 w = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}

float smoother(float x) {
  x = clamp(x, 0.0, 1.0);
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

void main() {
  vec2 screen = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y);
  // One slim leading crest and a faint echo; old crests yield to the next onset.
  // Light touches glyph ink only, leaving space between musical accents.
  float drive = clamp(uMusic.x * 0.78 + uMusic.w * 0.95, 0.0, 1.0);
  float diagonal = max(1.0, length(uResolution * 0.5));
  float musicWave = 0.0;
  vec2 outward = vec2(0.0);
  for (int i = 0; i < 3; i++) {
    vec4 wave = uMusicWaves[i];
    if (wave.x >= 0.0 && wave.x < 1.0 && wave.y > 0.001 && uMusicWaveGains[i] > 0.001) {
      vec2 delta = screen - wave.zw * uResolution;
      float distance = length(delta) / diagonal;
      float reach = 0.035 + wave.x * (0.78 + 1.1 * wave.y);
      float width = 0.018 + 0.01 * wave.y;
      float front = 1.0 - smoothstep(width * 0.12, width, abs(distance - reach));
      float behind = reach - distance;
      float wake = (1.0 - smoothstep(width * 0.7, width * 3.2, behind)) * step(0.0, behind) * 0.10;
      float echoRadius = reach - 0.24;
      float echo = (1.0 - smoothstep(0.0, width * 0.75, abs(distance - echoRadius))) * step(0.02, echoRadius);
      echo *= smoothstep(0.65, 0.95, wave.y) * 0.25;
      front = max(max(front, wake), echo) * wave.y * uMusicWaveGains[i];
      front *= 1.0 - smoothstep(0.62, 1.0, wave.x);
      musicWave = max(musicWave, front);
      outward += delta / max(length(delta), 1.0) * front;
    }
  }
  outward /= max(1.0, length(outward));
  float musicLift = min(0.75, musicWave * 0.75);
  vec2 offset = screen - uPointer;
  float reliefRadius = max(1.0, uRadius * 1.6);
  vec2 radial = offset / reliefRadius;
  // Inverse projection of a soft raised surface. Only the glyph plane moves.
  // Gaussian support has no visible rim and remains stable at viewport edges.
  float lift = exp(-2.8 * dot(radial, radial)) * uPresence;
  float scale = 1.0 + 0.18 * lift;
  vec2 parallax = (vec2(0.0, 12.0) + uTilt * 5.0) * uPixelRatio * lift;
  vec2 surface = uPointer + (offset + parallax) / scale;
  surface -= (screen - uResolution * 0.5) * (0.003 * drive);
  surface += (vec2(0.0, 3.0) * musicLift + outward * 5.0) * uPixelRatio;
  // Small cell expansion adds depth without changing the page's layout or font size.
  vec2 localCell = mod(surface - uOrigin, vec2(uCell)) - vec2(uCell) * 0.5;
  surface -= localCell * (0.03 * musicLift);
  vec2 frag = clamp(surface - uOrigin, vec2(0.0), vec2(uGrid * uCell) - 1.0);
  ivec2 q = ivec2(floor(frag));
  ivec2 cell = q / uCell;
  vec4 color = vec4(0.0);
  if (all(greaterThanEqual(q, ivec2(0))) && all(lessThan(cell, uGrid))) {
    vec4 state = texelFetch(uState, cell, 0);
    int glyph = int(state.r * 255.0 + 0.5);
    ivec2 texel = ivec2(glyph % uAtlasColumns, glyph / uAtlasColumns) * uCell + (q - cell * uCell);
    float coverage = texelFetch(uAtlas, texel, 0).a;
    coverage = mix(coverage, smoothstep(0.12, 0.85, coverage), min(0.6, 0.35 * lift + 0.25 * musicLift));
    if (coverage > 0.0) {
      vec2 center = vec2(cell * uCell) + vec2(uCell) * 0.5 + uOrigin;
      float mask = 1.0;
      if (uEdge > 0.0) {
        vec2 edge = min(center, uResolution - center) / uEdge;
        mask = smoother(edge.x) * smoother(edge.y);
      }
      if (uCenter > 0.0) {
        vec2 room = max(abs(center - uResolution * 0.5) - uResolution * vec2(0.3, 0.24), 0.0);
        float soft = min(uResolution.x, uResolution.y) * 0.24;
        mask *= 1.0 - uCenter * (1.0 - smoother(length(room) / soft));
      }
      float seed = hash(vec2(cell) + 17.0);
      float rest = state.g * uBaseOpacity * (0.8 + 0.2 * sin(uTime * (0.5 + 1.2 * seed) + seed * 40.0));
      if (uFlow > 0.0) {
        vec2 p = center / uFlowScale;
        float n = 0.65 * noise(p + vec2(uTime * 0.05, uTime * 0.03)) + 0.35 * noise(p * 2.03 - vec2(uTime * 0.04, -uTime * 0.06));
        rest *= mix(1.0, 0.1 + 1.7 * smoothstep(0.25, 0.8, n), uFlow);
      }
      // Directional shading follows the slope; no circle, sphere or spotlight.
      vec3 normal = normalize(vec3(radial * (3.4 * lift), 1.0));
      float shading = 0.68 + 0.4 * max(0.0, dot(normal, normalize(vec3(-0.45, -0.65, 1.0))));
      float visibleGlyph = step(0.004, state.g);
      rest = mix(rest, max(rest, uReveal * 0.74 * shading * visibleGlyph), lift);
      float flicker = 0.78 + 0.22 * sin(uTime * (5.0 + seed * 7.0) + seed * 40.0);
      float heat = max(state.b, lift * 0.3 * flicker * visibleGlyph);
      float spark = step(0.978, seed) * (0.5 + 0.5 * sin(uTime * 9.0 + seed * 53.0));
      float musicHeat = min(0.76, musicWave * 0.72 + uMusic.z * spark * 0.055) * visibleGlyph;
      heat = max(heat, musicHeat);
      rest = min(rest, 1.0) * (1.0 - heat);
      vec3 tint = uColors[int(state.a * 255.0 + 0.5)];
      // Fixed white light for resting glyphs; native pink/cyan streaks keep their hue.
      float nativeHeat = max(state.b, lift * 0.3 * flicker * visibleGlyph);
      tint = mix(vec3(1.0), tint, smoothstep(0.01, 0.06, nativeHeat));
      float weight = coverage * mask;
      color = vec4((uBase * rest + tint * heat) * weight, (rest + heat) * weight);
    }
  }
  outColor = color + uBackground * (1.0 - color.a);
}`;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const smoother = value => {
  const x = clamp(value, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
};

const compile = (gl, type, source) => {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
};

const link = gl => {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (!info) continue;
    const name = info.name.replace(/\[0\]$/, '');
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  return { program, uniforms };
};


  function mountLetterGlitch(container, canvas) {
    const lite = !!window.MeowMotionProfile?.lite;
    const settingsRef = { current: {
      colors: ['#F01063', '#15D9C5'],
      baseColor: '#FFFFFF',
      characters: DEFAULT_CHARACTERS,
      fontFamily: "'JetBrains Mono', Consolas, monospace",
      fontSize: 8,
      spacing: 0.6,
      density: 0.9,
      baseOpacity: 0.32,
      glitchAmount: 0.5,
      speed: lite ? 0 : navigator.connection?.saveData ? 0.5 : 1,
      smooth: true,
      interactive: !lite,
      cursorRadius: 85,
      clickEffect: 'tear',
      flow: 0.64,
      edgeFade: 0,
      centerFade: 0,
      intro: !lite,
      backgroundColor: undefined,
      dpr: undefined
    }};
    const gl = canvas?.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false
    });
    if (!container || !canvas || !gl) {
      container.dataset.renderer = 'unavailable';
      return () => {};
    }

    const program = link(gl);
    if (!program) {
      container.dataset.renderer = 'unavailable';
      return () => {};
    }
    container.dataset.renderer = 'webgl2';
    const u = program.uniforms;
    const vao = gl.createVertexArray();
    const makeTexture = () => {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return texture;
    };
    const atlasTexture = makeTexture();
    const stateTexture = makeTexture();
    const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const atlas = document.createElement('canvas');
    const atlasContext = atlas.getContext('2d');
    const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!atlasContext) return undefined;

    const colorCache = new Map();
    const parse = value => {
      const key = String(value);
      const cached = colorCache.get(key);
      if (cached) return cached;
      let rgb = [1, 1, 1];
      if (probe) {
        probe.clearRect(0, 0, 1, 1);
        probe.fillStyle = '#ffffff';
        probe.fillStyle = key;
        probe.fillRect(0, 0, 1, 1);
        const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
        rgb = [r / 255, g / 255, b / 255];
      }
      colorCache.set(key, rgb);
      return rgb;
    };

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reduce = motionQuery.matches || lite;
    const compactQuery = window.matchMedia('(max-width: 768px), (pointer: coarse)');
    const frameInterval = () => 1000 / (navigator.connection?.saveData ? 18 : compactQuery.matches ? 24 : 30);
    const view = { width: 1, height: 1, ratio: 1 };
    const grid = { cols: 0, rows: 0, cellW: 0, cellH: 0, originX: 0, originY: 0, atlasColumns: 1 };
    const pointer = { x: 0, y: 0, sx: 0, sy: 0, tx: 0, ty: 0, inside: false, presence: 0, stir: 0, fresh: true };
    const walkers = [];
    const palette = new Float32Array(MAX_COLORS * 3);
    const music = new Float32Array(4);
    // [normalized age, onset strength, origin x, origin y], recycled in the existing RAF.
    const musicWaves = new Float32Array(12);
    const musicWaveGains = new Float32Array(3);
    for (let i = 0; i < 3; i++) musicWaves[i * 4] = -1;
    let musicWaveSlot = 0;
    let musicWaveLead = -1;
    let musicBeat = 0;
    let musicRate = 1;
    const loadedFonts = new Set();
    let pool = [0];
    let typeKey = '';
    let paletteKey = '';
    let colorCount = 1;
    let count = 0;
    let data = new Uint8Array(0);
    let heat = new Float32Array(0);
    let peak = new Float32Array(0);
    let hold = new Float32Array(0);
    let fade = new Float32Array(0);
    let wait = new Float32Array(0);
    let delay = new Float32Array(0);
    let luck = new Float32Array(0);
    let level = new Float32Array(0);
    let born = new Float32Array(0);
    let slot = new Int32Array(0);
    let active = new Int32Array(0);
    let activeCount = 0;
    let introLeft = settingsRef.current.intro && !reduce;
    let clock = 0;
    let time = 0;
    let density = -1;
    let restCarry = 0;
    let glitchCarry = 0;
    let cursorCarry = 0;
    let dirty = true;
    let raf = 0;
    let last = 0;
    let visible = true;
    let alive = true;

    const randomGlyph = () => pool[(Math.random() * pool.length) | 0];
    const randomColor = () => (Math.random() * colorCount) | 0;

    const restValue = (i, appear = 1) =>
      luck[i] < settingsRef.current.density ? Math.round(level[i] * 255 * appear) : 0;

    const cellAt = (x, y) => {
      const c = Math.floor((x - grid.originX) / grid.cellW);
      const r = Math.floor((y - grid.originY) / grid.cellH);
      if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return -1;
      return r * grid.cols + c;
    };

    const ignite = (i, strength, holdTime, fadeTime, color, after = 0) => {
      if (slot[i] < 0) {
        slot[i] = activeCount;
        active[activeCount++] = i;
        heat[i] = 0;
        hold[i] = holdTime;
        peak[i] = strength;
        fade[i] = fadeTime;
        wait[i] = 0;
        delay[i] = after;
        data[i * 4 + 3] = color;
        return;
      }
      if (heat[i] < 0.15) data[i * 4 + 3] = color;
      peak[i] = hold[i] > 0 ? Math.max(peak[i], strength) : strength;
      hold[i] = Math.max(hold[i], holdTime);
      fade[i] = Math.max(fade[i], fadeTime);
      delay[i] = Math.min(delay[i], after);
    };

    const release = k => {
      const i = active[k];
      const moved = active[--activeCount];
      active[k] = moved;
      slot[moved] = k;
      slot[i] = -1;
      heat[i] = 0;
      data[i * 4 + 2] = 0;
    };

    const buildType = () => {
      const s = settingsRef.current;
      const size = s.fontSize * view.ratio;
      const font = `${size}px ${s.fontFamily}`;
      const chars = Array.from(s.characters);
      const unique = Array.from(new Set(chars)).slice(0, 256);
      atlasContext.font = font;
      let advance = 1;
      unique.forEach(char => {
        advance = Math.max(advance, atlasContext.measureText(char).width);
      });
      const metrics = atlasContext.measureText('M');
      const cellW = Math.max(2, Math.ceil(advance + size * s.spacing));
      const cellH = Math.max(2, Math.ceil(size * (0.95 + s.spacing)));
      const columns = Math.max(1, Math.min(unique.length, Math.floor(maxSize / cellW)));
      atlas.width = columns * cellW;
      atlas.height = Math.ceil(unique.length / columns) * cellH;
      atlasContext.font = font;
      atlasContext.textAlign = 'center';
      atlasContext.textBaseline = 'alphabetic';
      atlasContext.fillStyle = '#ffffff';
      const baseline = cellH / 2 + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
      unique.forEach((char, i) => {
        atlasContext.fillText(char, (i % columns) * cellW + cellW / 2, Math.floor(i / columns) * cellH + baseline);
      });
      gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
      const lookup = new Map(unique.map((char, i) => [char, i]));
      const nextPool = chars.map(char => lookup.get(char)).filter(index => index !== undefined);
      const charsChanged = nextPool.length !== pool.length || nextPool.some((index, i) => index !== pool[i]);
      pool = nextPool.length ? nextPool : [0];
      const resized = cellW !== grid.cellW || cellH !== grid.cellH;
      grid.cellW = cellW;
      grid.cellH = cellH;
      grid.atlasColumns = columns;
      if (!loadedFonts.has(font) && document.fonts?.load) {
        loadedFonts.add(font);
        document.fonts
          .load(font, s.characters)
          .then(() => {
            if (!alive) return;
            typeKey = '';
            wake();
          })
          .catch(() => {});
      }
      return { resized, charsChanged };
    };

    const birthTime = (c, r, cols, rows) => {
      const dx = (c + 0.5) / cols - 0.5;
      const dy = (r + 0.5) / rows - 0.5;
      const radial = Math.min(1, Math.hypot(dx, dy * 0.8) * 1.6);
      return INTRO_SECONDS * (0.3 * radial + 0.7 * Math.random() ** 1.3);
    };

    const buildGrid = () => {
      const cols = Math.ceil(canvas.width / grid.cellW) + 1;
      const rows = Math.ceil(canvas.height / grid.cellH) + 1;
      grid.originX = Math.floor((canvas.width - cols * grid.cellW) / 2);
      grid.originY = Math.floor((canvas.height - rows * grid.cellH) / 2);
      if (cols === grid.cols && rows === grid.rows) return;
      const n = cols * rows;
      const nextData = new Uint8Array(n * 4);
      const nextLuck = new Float32Array(n);
      const nextLevel = new Float32Array(n);
      const nextBorn = new Float32Array(n);
      const shiftC = Math.floor((grid.cols - cols) / 2);
      const shiftR = Math.floor((grid.rows - rows) / 2);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          const oc = c + shiftC;
          const or = r + shiftR;
          if (oc >= 0 && or >= 0 && oc < grid.cols && or < grid.rows) {
            const j = or * grid.cols + oc;
            nextData[i * 4] = data[j * 4];
            nextData[i * 4 + 1] = data[j * 4 + 1];
            nextLuck[i] = luck[j];
            nextLevel[i] = level[j];
            nextBorn[i] = born[j];
          } else {
            nextData[i * 4] = randomGlyph();
            nextLuck[i] = Math.random();
            nextLevel[i] = 0.55 + 0.45 * Math.random();
            nextBorn[i] = introLeft ? birthTime(c, r, cols, rows) : -1;
          }
        }
      }
      grid.cols = cols;
      grid.rows = rows;
      count = n;
      data = nextData;
      luck = nextLuck;
      level = nextLevel;
      born = nextBorn;
      heat = new Float32Array(n);
      peak = new Float32Array(n);
      hold = new Float32Array(n);
      fade = new Float32Array(n);
      wait = new Float32Array(n);
      delay = new Float32Array(n);
      slot = new Int32Array(n).fill(-1);
      active = new Int32Array(n);
      activeCount = 0;
      walkers.length = 0;
      for (let i = 0; i < n; i++) data[i * 4 + 1] = born[i] >= 0 ? 0 : restValue(i);
      density = settingsRef.current.density;
      gl.bindTexture(gl.TEXTURE_2D, stateTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      dirty = false;
    };

    const syncType = () => {
      const s = settingsRef.current;
      const key = `${s.fontSize * view.ratio}|${s.fontFamily}|${s.spacing}|${s.characters}`;
      if (key === typeKey) return;
      typeKey = key;
      const { resized, charsChanged } = buildType();
      if (resized || !grid.cols) buildGrid();
      if (charsChanged) {
        for (let i = 0; i < count; i++) data[i * 4] = randomGlyph();
        dirty = true;
      }
    };

    const syncPalette = () => {
      const s = settingsRef.current;
      const key = s.colors.join(',');
      if (key === paletteKey) return;
      paletteKey = key;
      colorCount = Math.max(1, s.colors.length);
      for (let i = 0; i < MAX_COLORS; i++) {
        const rgb = parse(s.colors[Math.min(i, colorCount - 1)] ?? '#ffffff');
        palette[i * 3] = rgb[0];
        palette[i * 3 + 1] = rgb[1];
        palette[i * 3 + 2] = rgb[2];
      }
      for (let i = 0; i < count; i++) {
        if (data[i * 4 + 3] >= colorCount) data[i * 4 + 3] = randomColor();
      }
      dirty = true;
    };

    const addWalker = walker => {
      if (walkers.length < MAX_WALKERS) walkers.push({ carry: 0, after: 0, wiggle: 0, branch: 0, ...walker });
    };

    const spawnTear = (x, y) => {
      const center = cellAt(x, y);
      if (center < 0) return;
      const r0 = Math.floor(center / grid.cols);
      const width = grid.cols * grid.cellW;
      for (let dr = -2; dr <= 2; dr++) {
        const r = r0 + dr;
        if (r < 0 || r >= grid.rows) continue;
        const weight = 1 - Math.abs(dr) / 3;
        if (dr !== 0 && Math.random() > 0.3 + 0.6 * weight) continue;
        const color = randomColor();
        const rowY = grid.originY + (r + 0.5) * grid.cellH;
        const shift = (Math.random() - 0.5) * 6 * grid.cellW * (1 - weight);
        [0, Math.PI].forEach(angle => {
          const life = width * (0.12 + 0.5 * weight * (0.4 + 0.6 * Math.random()));
          addWalker({
            x: x + shift,
            y: rowY,
            angle,
            life,
            span: life,
            speed: (2200 + Math.random() * 1200) * view.ratio,
            after: Math.abs(dr) * 0.035 + Math.random() * 0.03,
            color
          });
        });
      }
    };

    const spawnRays = (x, y) => {
      const reach = Math.min(view.width, view.height) * view.ratio;
      const rays = 5 + ((Math.random() * 3) | 0);
      const turn = Math.random() * Math.PI * 2;
      for (let k = 0; k < rays; k++) {
        const life = reach * (0.25 + Math.random() * 0.3);
        addWalker({
          x,
          y,
          angle: turn + (k / rays) * Math.PI * 2 + (Math.random() - 0.5) * 0.4,
          life,
          span: life,
          speed: (700 + Math.random() * 400) * view.ratio,
          wiggle: 0.2,
          branch: 0.03,
          color: randomColor()
        });
      }
    };

    const spawnBurst = (x, y) => {
      const center = cellAt(x, y);
      if (center < 0) return;
      ignite(center, 1, 0.08, 0.8, randomColor());
      if (settingsRef.current.clickEffect === 'burst') spawnRays(x, y);
      else spawnTear(x, y);
    };

    const stepWalkers = dt => {
      for (let k = walkers.length - 1; k >= 0; k--) {
        const w = walkers[k];
        if (w.after > 0) {
          w.after -= dt;
          continue;
        }
        const step = Math.max(
          1,
          Math.abs(Math.cos(w.angle)) * grid.cellW + Math.abs(Math.sin(w.angle)) * grid.cellH * 0.6
        );
        w.carry += w.speed * dt;
        while (w.carry >= step && w.life > 0) {
          w.carry -= step;
          w.life -= step;
          w.angle += (Math.random() - 0.5) * w.wiggle;
          w.x += Math.cos(w.angle) * step;
          w.y += Math.sin(w.angle) * step;
          const i = cellAt(w.x, w.y);
          if (i < 0) {
            w.life = 0;
            break;
          }
          const left = w.life / w.span;
          ignite(i, 0.5 + 0.5 * left, 0.03 + Math.random() * 0.05, 0.5 + 0.5 * left, w.color);
          if (w.branch && Math.random() < w.branch) {
            const side = Math.random() < 0.5 ? -1 : 1;
            const life = w.life * (0.45 + Math.random() * 0.3);
            addWalker({
              x: w.x,
              y: w.y,
              angle: w.angle + side * (0.5 + Math.random() * 0.5),
              life,
              span: w.span,
              speed: w.speed,
              wiggle: w.wiggle,
              color: w.color
            });
          }
        }
        if (w.life <= 0) walkers.splice(k, 1);
      }
    };

    const ambient = dt => {
      const s = settingsRef.current;
      if (reduce || s.speed <= 0 || !count) return;
      restCarry += count * REST_RATE * s.speed * musicRate * dt;
      let changes = Math.min(count, restCarry | 0);
      restCarry -= changes;
      while (changes-- > 0) {
        const i = (Math.random() * count) | 0;
        if (slot[i] < 0) {
          data[i * 4] = randomGlyph();
          dirty = true;
        }
      }
      const tempo = Math.max(s.speed, 0.2) * musicRate;
      glitchCarry += count * s.glitchAmount ** 1.6 * GLITCH_RATE * s.speed * (1 + music[0] * 0.3 + music[2] * 0.2 + music[3] * 0.2) * dt;
      let events = Math.min(count, glitchCarry | 0);
      glitchCarry -= events;
      while (events-- > 0) {
        const i = (Math.random() * count) | 0;
        const color = randomColor();
        const strength = 0.45 + 0.55 * Math.random();
        const holdTime = (0.04 + Math.random() * 0.26) / tempo;
        const fadeTime = (0.45 + Math.random() * 0.6) / tempo;
        const roll = Math.random();
        if (roll < 0.24) {
          const c = i % grid.cols;
          const long = roll < 0.015;
          const length = Math.min(
            grid.cols - c,
            long ? 10 + ((Math.random() * 24) | 0) : 2 + ((Math.random() * 7) | 0)
          );
          const pace = (long ? 0.012 : 0.028) / tempo;
          for (let k = 0; k < length; k++) ignite(i + k, strength, holdTime, fadeTime, color, k * pace);
        } else {
          ignite(i, strength, holdTime, fadeTime, color);
        }
      }
    };

    const reactToMusic = (now, dt) => {
      const sample = !reduce && MUSIC_REACTION_STRENGTH > 0 ? window.MeowMusicAnalysis?.read(now) : null;
      const targets = sample?.active ? [sample.bass, sample.mid, sample.treble, sample.pulse] : [0, 0, 0, 0];
      for (let i = 0; i < 4; i++) {
        const target = clamp(targets[i] * MUSIC_REACTION_STRENGTH, 0, 1);
        music[i] += (target - music[i]) * (1 - Math.exp(-dt / (target > music[i] ? 0.035 : 0.22)));
        if (music[i] < 0.001 || reduce) music[i] = 0;
      }
      musicRate = 1 + music[0] * 0.55 + music[1] * 0.6 + music[3] * 1.5;
      for (let i = 0; i < 3; i++) {
        const offset = i * 4;
        const gainGoal = i === musicWaveLead && musicWaves[offset] >= 0 ? 1 : 0;
        musicWaveGains[i] += (gainGoal - musicWaveGains[i]) * (1 - Math.exp(-dt / (gainGoal ? 0.035 : 0.13)));
        if (reduce || MUSIC_REACTION_STRENGTH <= 0) { musicWaves[offset] = -1; musicWaveGains[i] = 0; }
        else if (musicWaves[offset] >= 0) {
          musicWaves[offset] += dt / (0.72 + (1 - musicWaves[offset + 1]) * 0.9);
          if (musicWaves[offset] >= 1 || musicWaveGains[i] < 0.025) { musicWaves[offset] = -1; musicWaveGains[i] = 0; }
        }
      }
      const state = reduce ? 'reduced' : sample?.active ? 'playing' : 'idle';
      if (container.dataset.musicReactive !== state) container.dataset.musicReactive = state;
      if (sample?.active && sample.beat !== musicBeat && count && !introLeft) {
        const strength = clamp((sample.pulse * 0.7 + sample.bass * 0.45) * MUSIC_REACTION_STRENGTH, 0, 1);
        const waveOffset = musicWaveSlot * 4;
        musicWaves.set([0, strength, 0.5, 0.5], waveOffset);
        musicWaveLead = musicWaveSlot;
        musicWaveGains[musicWaveSlot] = 0.35;
        musicWaveSlot = (musicWaveSlot + 1) % 3;
        // Distribute streaks over the viewport; stronger onsets reach more rows/cells.
        const streaks = 1 + Math.round(strength * (compactQuery.matches ? 1 : 2));
        for (let row = 0; row < streaks; row++) {
          const r = Math.min(grid.rows - 1, Math.floor((row + Math.random()) * grid.rows / streaks));
          const c = (Math.random() * Math.max(1, grid.cols - 8)) | 0;
          const length = Math.min(grid.cols - c, 6 + ((Math.random() * 8 + strength * 16) | 0));
          const color = randomColor();
          for (let k = 0; k < length; k++) ignite(r * grid.cols + c + k, 0.48 + strength * 0.4, 0.035, 0.42 / Math.sqrt(musicRate), color, k * 0.006 / musicRate);
        }
      }
      musicBeat = sample?.beat ?? musicBeat;
    };

    const excite = dt => {
      const s = settingsRef.current;
      if (pointer.presence < 0.02 || reduce || !count) return;
      const radius = s.cursorRadius * view.ratio;
      if (radius < 1) return;
      const c0 = Math.max(0, Math.floor((pointer.sx - radius - grid.originX) / grid.cellW));
      const c1 = Math.min(grid.cols - 1, Math.floor((pointer.sx + radius - grid.originX) / grid.cellW));
      const r0 = Math.max(0, Math.floor((pointer.sy - radius - grid.originY) / grid.cellH));
      const r1 = Math.min(grid.rows - 1, Math.floor((pointer.sy + radius - grid.originY) / grid.cellH));
      const chance = pointer.presence * (5 + 12 * pointer.stir) * dt;
      for (let r = r0; r <= r1; r++) {
        const dy = (grid.originY + (r + 0.5) * grid.cellH - pointer.sy) / radius;
        for (let c = c0; c <= c1; c++) {
          const dx = (grid.originX + (c + 0.5) * grid.cellW - pointer.sx) / radius;
          const d = dx * dx + dy * dy;
          if (d >= 1) continue;
          const i = r * grid.cols + c;
          if (slot[i] < 0 && Math.random() < (1 - d) * (1 - d) * chance) {
            data[i * 4] = randomGlyph();
            dirty = true;
          }
        }
      }
      const cells = (Math.PI * radius * radius) / (grid.cellW * grid.cellH);
      cursorCarry += cells * pointer.presence * (0.3 + 4 * pointer.stir) * dt;
      let sparks = Math.min(512, cursorCarry | 0);
      cursorCarry -= sparks;
      while (sparks-- > 0) {
        const angle = Math.random() * Math.PI * 2;
        const distance = Math.sqrt(Math.random());
        const falloff = (1 - distance * distance) ** 2;
        if (Math.random() > falloff) continue;
        const i = cellAt(
          pointer.sx + Math.cos(angle) * distance * radius,
          pointer.sy + Math.sin(angle) * distance * radius
        );
        if (i < 0) continue;
        ignite(
          i,
          (0.3 + 0.7 * Math.random()) * (0.45 + 0.55 * pointer.stir),
          0.02 + Math.random() * 0.08,
          0.35 + Math.random() * 0.4,
          randomColor()
        );
      }
    };

    const settle = dt => {
      const s = settingsRef.current;
      const tempo = Math.max(s.speed, 0.5) * musicRate;
      const attack = 1 - Math.exp(-dt / 0.05);
      for (let k = 0; k < activeCount; ) {
        const i = active[k];
        if (delay[i] > 0) {
          delay[i] -= dt;
          k++;
          continue;
        }
        let h = heat[i];
        if (hold[i] > 0) {
          hold[i] -= dt;
          h = s.smooth ? h + (peak[i] - h) * attack : peak[i];
        } else {
          h = s.smooth ? h * Math.exp((-dt * 4) / Math.max(fade[i], 0.05)) : 0;
        }
        if (h < 0.012 && hold[i] <= 0) {
          release(k);
          dirty = true;
          continue;
        }
        heat[i] = h;
        wait[i] -= dt;
        if (wait[i] <= 0) {
          data[i * 4] = randomGlyph();
          wait[i] = ((0.045 + 0.45 * (1 - h) * (1 - h)) * (0.6 + 0.8 * Math.random())) / tempo;
        }
        data[i * 4 + 2] = Math.round(h * 255);
        dirty = true;
        k++;
      }
    };

    const reveal = dt => {
      if (!introLeft) return;
      const s = settingsRef.current;
      let pending = false;
      for (let i = 0; i < count; i++) {
        const t = born[i];
        if (t < 0) continue;
        const age = clock - t;
        if (age < 0) {
          pending = true;
          continue;
        }
        if (age < dt && Math.random() < (luck[i] < s.density ? 0.45 : 0.12)) {
          ignite(i, 0.4 + 0.5 * Math.random(), 0.02, 0.35 + Math.random() * 0.35, randomColor());
        }
        const appear = s.smooth ? smoother(age / 0.35) : 1;
        data[i * 4 + 1] = restValue(i, appear);
        if (appear >= 1) born[i] = -1;
        else pending = true;
      }
      dirty = true;
      if (!pending) introLeft = false;
    };

    const frame = now => {
      raf = 0;
      if (!alive || !visible || document.hidden || gl.isContextLost()) return;
      if (last && now - last < frameInterval() - 0.5) {
        raf = requestAnimationFrame(frame);
        return;
      }
      const s = settingsRef.current;
      const dt = last ? clamp((now - last) / 1000, 0.0005, 0.05) : 1 / 60;
      last = now;
      clock += dt;
      reactToMusic(now, dt);
      if (!reduce) time += dt * s.speed * (1 + music[1] * 0.25);
      syncType();
      syncPalette();
      if (s.density !== density) {
        density = s.density;
        for (let i = 0; i < count; i++) if (born[i] < 0) data[i * 4 + 1] = restValue(i);
        dirty = true;
      }
      const goal = s.interactive && pointer.inside && !reduce ? 1 : 0;
      const presenceTime = goal ? 0.18 : 0.38;
      pointer.presence += (goal - pointer.presence) * (1 - Math.exp(-dt / presenceTime));
      if (Math.abs(goal - pointer.presence) < 0.002) pointer.presence = goal;
      const px = pointer.sx;
      const py = pointer.sy;
      const follow = 1 - Math.exp(-dt / 0.07);
      pointer.sx += (pointer.x - pointer.sx) * follow;
      pointer.sy += (pointer.y - pointer.sy) * follow;
      const moved = Math.hypot(pointer.sx - px, pointer.sy - py) / view.ratio / dt;
      const tiltFollow = 1 - Math.exp(-dt / 0.14);
      pointer.tx += (clamp((pointer.sx - px) / view.ratio / dt / 1100, -1, 1) - pointer.tx) * tiltFollow;
      pointer.ty += (clamp((pointer.sy - py) / view.ratio / dt / 1100, -1, 1) - pointer.ty) * tiltFollow;
      pointer.stir += (clamp(moved / 1400, 0, 1) - pointer.stir) * (1 - Math.exp(-dt / 0.12));
      if (pointer.stir < 0.001) pointer.stir = 0;
      reveal(dt);
      ambient(dt);
      excite(dt);
      stepWalkers(dt);
      settle(dt);

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.BLEND);
      gl.useProgram(program.program);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, stateTexture);
      if (dirty) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, grid.cols, grid.rows, gl.RGBA, gl.UNSIGNED_BYTE, data);
        dirty = false;
      }
      gl.uniform1i(u.uState, 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
      gl.uniform1i(u.uAtlas, 0);
      gl.uniform2i(u.uCell, grid.cellW, grid.cellH);
      gl.uniform2i(u.uGrid, grid.cols, grid.rows);
      gl.uniform1i(u.uAtlasColumns, grid.atlasColumns);
      gl.uniform2f(u.uResolution, canvas.width, canvas.height);
      gl.uniform2f(u.uOrigin, grid.originX, grid.originY);
      gl.uniform3fv(u.uBase, parse(s.baseColor));
      gl.uniform1f(u.uBaseOpacity, s.baseOpacity);
      gl.uniform3fv(u.uColors, palette);
      gl.uniform1f(u.uEdge, s.edgeFade * Math.min(canvas.width, canvas.height));
      gl.uniform1f(u.uCenter, s.centerFade);
      gl.uniform2f(u.uPointer, pointer.sx, pointer.sy);
      gl.uniform1f(u.uRadius, Math.max(1, s.cursorRadius * view.ratio));
      gl.uniform1f(u.uPresence, pointer.presence);
      gl.uniform1f(u.uPixelRatio, view.ratio);
      gl.uniform2f(u.uTilt, pointer.tx, pointer.ty);
      gl.uniform1f(u.uReveal, Math.min(1, s.baseOpacity * 3.5));
      gl.uniform1f(u.uTime, time);
      gl.uniform1f(u.uFlow, s.flow);
      gl.uniform1f(u.uFlowScale, Math.max(canvas.width, canvas.height) * 0.32);
      gl.uniform4fv(u.uMusic, music);
      gl.uniform4fv(u.uMusicWaves, musicWaves);
      gl.uniform3fv(u.uMusicWaveGains, musicWaveGains);
      if (s.backgroundColor) {
        const [r, g, b] = parse(s.backgroundColor);
        gl.uniform4f(u.uBackground, r, g, b, 1);
      } else {
        gl.uniform4f(u.uBackground, 0, 0, 0, 0);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (container.dataset.arrivalReady !== 'true') container.dataset.arrivalReady = 'true';
      if (lite) { last = 0; return; }
      if (document.documentElement.classList.contains('page-arriving') &&
          !document.documentElement.classList.contains('page-arrival-backgrounds')) { last = 0; return; }

      const busy =
        (!reduce && s.speed > 0) ||
        activeCount > 0 ||
        walkers.length > 0 ||
        introLeft ||
        (pointer.presence !== 0 && pointer.presence !== 1) ||
        pointer.stir > 0;
      if (busy) raf = requestAnimationFrame(frame);
      else last = 0;
    };

    function wake() {
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame);
    }

    const resize = () => {
      const s = settingsRef.current;
      const width = Math.max(1, container.clientWidth), height = Math.max(1, container.clientHeight);
      const ratio = Math.min(s.dpr || window.devicePixelRatio || 1, compactQuery.matches ? 1 : 1.5);
      if (view.width === width && view.height === height && view.ratio === ratio && grid.cols) return;
      view.width = width; view.height = height; view.ratio = ratio;
      canvas.width = Math.max(1, Math.round(view.width * view.ratio));
      canvas.height = Math.max(1, Math.round(view.height * view.ratio));
      syncType();
      if (grid.cols) buildGrid();
      wake();
    };

    const locate = event => {
      const rect = container.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      pointer.inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
      pointer.x = x * view.ratio;
      pointer.y = y * view.ratio;
      if (pointer.fresh || pointer.presence < 0.02) {
        pointer.sx = pointer.x;
        pointer.sy = pointer.y;
        pointer.fresh = false;
      }
    };

    const onPointerMove = event => {
      if (lite) return;
      locate(event);
      wake();
    };

    const onPointerDown = event => {
      if (lite) return;
      locate(event);
      const s = settingsRef.current;
      if ((event.button !== undefined && event.button !== 0) || !pointer.inside || s.clickEffect === 'none' || reduce || !count) return;
      spawnBurst(pointer.x, pointer.y);
      wake();
    };

    const onPointerUp = event => {
      if (event.pointerType !== 'mouse') pointer.inside = false;
    };

    const onPointerLeave = () => {
      pointer.inside = false;
      wake();
    };

    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf);
        raf = 0;
        for (let i = 0; i < 3; i++) musicWaves[i * 4] = -1;
        musicWaveGains.fill(0);
      }
      last = 0;
      wake();
    };

    const onMotion = () => {
      reduce = motionQuery.matches || lite;
      if (reduce) {
        introLeft = false;
        walkers.length = 0;
        for (let i = 0; i < count; i++) {
          born[i] = -1;
          data[i * 4 + 1] = restValue(i);
          data[i * 4 + 2] = 0;
          slot[i] = -1;
        }
        activeCount = 0;
        pointer.inside = false;
        pointer.presence = 0;
        pointer.stir = 0;
        pointer.tx = 0;
        pointer.ty = 0;
        dirty = true;
      }
      last = 0;
      wake();
    };

    const onContextLost = event => {
      event.preventDefault();
      cancelAnimationFrame(raf);
      raf = 0;
      container.dataset.renderer = 'unavailable';
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    motionQuery.addEventListener('change', onMotion);
    window.addEventListener('resize', resizeAfterViewportChange, { passive: true });
    function resizeAfterViewportChange() { resize(); }

    const onFonts = () => {
      typeKey = '';
      wake();
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    const intersection = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting);
      if (visible) {
        last = 0;
        wake();
      }
    });
    intersection.observe(container);
    window.addEventListener('pointermove', onPointerMove, { passive: true, capture: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true, capture: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    document.documentElement.addEventListener('pointerleave', onPointerLeave);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('bio:arrivalbackgrounds', wake);
    document.addEventListener('bio:arrivalend', wake);
    document.fonts?.addEventListener?.('loadingdone', onFonts);
    resize();

    container.dataset.motion = lite ? 'static' : 'animated';


    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      motionQuery.removeEventListener('change', onMotion);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      window.removeEventListener('resize', resizeAfterViewportChange);
      resizeObserver.disconnect();
      intersection.disconnect();
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      document.documentElement.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('bio:arrivalbackgrounds', wake);
      document.removeEventListener('bio:arrivalend', wake);
      document.fonts?.removeEventListener?.('loadingdone', onFonts);
      gl.deleteTexture(atlasTexture);
      gl.deleteTexture(stateTexture);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program.program);

    };
  }

  const container = document.getElementById('global-letter-glitch');
  if (!container) return;
  let dispose = null;
  let enabled = true;
  function start() {
    if (!enabled) return;
    if (document.documentElement.classList.contains('page-arriving') && document.documentElement.dataset.arrivalPhase !== 'preparing') return;
    if (dispose) return;
    const canvas = container.querySelector('canvas');
    try {
      dispose = mountLetterGlitch(container, canvas) || (() => {});
    } catch (error) {
      container.dataset.renderer = 'unavailable';
      console.warn('Letter Glitch could not start; base background remains available.', error);
    }
  }
  document.addEventListener('bio:appearancechange', event => {
    enabled = event.detail.letterGlitchEnabled; container.hidden = !enabled;
    if (!enabled) { dispose?.(); dispose = null; } else start();
  });
  window.addEventListener('pagehide', () => {
    dispose?.();
    dispose = null;
  });
  window.addEventListener('pageshow', start);
  document.addEventListener('bio:motionprofilechange', () => { dispose?.(); dispose = null; start(); });
  document.addEventListener('bio:arrivalend', () => setTimeout(start, 0), { once: true });
  container.querySelector('canvas').addEventListener('webglcontextrestored', () => {
    dispose?.();
    dispose = null;
    start();
  });
  if (window.MeowArrival && document.documentElement.classList.contains('page-arriving')) window.MeowArrival.registerLayer(container, start);
  else start();
})();
