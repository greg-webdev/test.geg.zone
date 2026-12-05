export const GLSL_PRELUDE = `
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform float u_seed;
uniform vec3 u_mouse;
uniform float u_pulse;
uniform vec3 u_bg;
uniform vec3 u_mid;
uniform vec3 u_fg;

mat2 rot(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float sdBox(vec3 p, vec3 b) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
}
`;

export function prepareFragmentSource(fragmentSource) {
  const src = String(fragmentSource || '');
  return /\bprecision\s+(lowp|mediump|highp)\s+float\s*;/.test(src)
    ? src
    : `${GLSL_PRELUDE}\n${src}`;
}

export function createSceneRunner({ getCanvas, setCanvas, pointer, pulses, getPalette }) {
  let activeRaf = null;
  let activeResize = null;
  let activeGL = null;

  function setRaf(id) {
    activeRaf = id;
    return id;
  }

  function resetCanvas() {
    if (activeRaf !== null) {
      cancelAnimationFrame(activeRaf);
      activeRaf = null;
    }
    if (activeResize) {
      window.removeEventListener('resize', activeResize);
      activeResize = null;
    }
    if (activeGL) {
      try {
        const loseExt = activeGL.getExtension('WEBGL_lose_context');
        if (loseExt) loseExt.loseContext();
      } catch (_) {}
      activeGL = null;
    }

    const current = getCanvas();
    const fresh = document.createElement('canvas');
    fresh.id = current.id || 'c';
    current.replaceWith(fresh);
    setCanvas(fresh);
    return fresh;
  }

  function chainResize(fn) {
    const prev = activeResize;
    const next = () => {
      if (prev) prev();
      fn();
    };
    if (prev) window.removeEventListener('resize', prev);
    activeResize = next;
    window.addEventListener('resize', activeResize);
  }

  function bind2DCanvas(onResize) {
    const canvas = getCanvas();
    const ctx = canvas.getContext('2d');
    const state = { width: 0, height: 0, dpr: 1 };

    function resize() {
      state.dpr = Math.min(window.devicePixelRatio || 1, 2);
      state.width = window.innerWidth;
      state.height = window.innerHeight;
      canvas.width = Math.floor(state.width * state.dpr);
      canvas.height = Math.floor(state.height * state.dpr);
      ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
      if (onResize) onResize(state);
    }

    activeResize = resize;
    window.addEventListener('resize', resize);
    resize();
    return { ctx, state };
  }

  function runWebGLShader(fragmentSource, fallbackFn) {
    const canvas = getCanvas();
    const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true }) || canvas.getContext('experimental-webgl', { preserveDrawingBuffer: true });
    if (!gl) {
      if (fallbackFn) fallbackFn();
      return;
    }
    activeGL = gl;

    function failToFallback() {
      resetCanvas();
      if (fallbackFn) fallbackFn();
    }

    function resizeGL() {
      const current = getCanvas();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      current.width = Math.floor(window.innerWidth * dpr);
      current.height = Math.floor(window.innerHeight * dpr);
      gl.viewport(0, 0, current.width, current.height);
    }

    activeResize = resizeGL;
    window.addEventListener('resize', resizeGL);
    resizeGL();

    const vertSource = `
      attribute vec2 a_pos;
      void main() {
        gl_Position = vec4(a_pos, 0.0, 1.0);
      }
    `;

    function compile(type, src) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        return null;
      }
      return s;
    }

    const vs = compile(gl.VERTEX_SHADER, vertSource);
    const fs = compile(gl.FRAGMENT_SHADER, prepareFragmentSource(fragmentSource));
    if (!vs || !fs) {
      failToFallback();
      return;
    }

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      failToFallback();
      return;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const posLoc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, 'u_res');
    const uTime = gl.getUniformLocation(prog, 'u_time');
    const uSeed = gl.getUniformLocation(prog, 'u_seed');
    const uMouse = gl.getUniformLocation(prog, 'u_mouse');
    const uPulse = gl.getUniformLocation(prog, 'u_pulse');
    const uBg = gl.getUniformLocation(prog, 'u_bg');
    const uMid = gl.getUniformLocation(prog, 'u_mid');
    const uFg = gl.getUniformLocation(prog, 'u_fg');

    const seedVal = Math.random() * 100.0;
    const start = performance.now();
    let smoothX = window.innerWidth * 0.5;
    let smoothY = window.innerHeight * 0.5;
    let smoothDown = 0;

    function render(now) {
      const current = getCanvas();
      const pal = getPalette();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      smoothX += (pointer.x - smoothX) * 0.12;
      smoothY += (pointer.y - smoothY) * 0.12;
      const targetDown = pointer.down ? 1.0 : pointer.active ? 0.35 : 0.0;
      smoothDown += (targetDown - smoothDown) * 0.1;

      const latestPulse = pulses.length > 0 ? pulses[pulses.length - 1] : null;
      const pulseVal = latestPulse ? 1.0 - latestPulse.age / latestPulse.maxAge : 0.0;

      gl.uniform2f(uRes, current.width, current.height);
      gl.uniform1f(uTime, (now - start) * 0.001);
      gl.uniform1f(uSeed, seedVal);
      gl.uniform3f(uMouse, smoothX * dpr, current.height - smoothY * dpr, smoothDown);
      gl.uniform1f(uPulse, pulseVal);
      gl.uniform3fv(uBg, pal.bgVec);
      gl.uniform3fv(uMid, pal.midVec);
      gl.uniform3fv(uFg, pal.fgVec);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      activeRaf = requestAnimationFrame(render);
    }
    activeRaf = requestAnimationFrame(render);
  }

  return {
    resetCanvas,
    bind2DCanvas,
    chainResize,
    runWebGLShader,
    setRaf,
    pointer,
    pulses,
    getPalette
  };
}
