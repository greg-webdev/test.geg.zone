const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { auditSite } = require('../scripts/site-build');

const ROOT = path.resolve(__dirname, '..');

test('all HTML pages have valid inline JS syntax and no insecure http:// src assets', () => {
  const result = auditSite({ rootDir: ROOT });
  assert.ok(result.filesScanned > 0, 'expected HTML files in repo');
  assert.deepEqual(
    result.errors,
    [],
    result.errors.map((e) => e.message).join('\n')
  );
});

test('404.html delegates markup to Error Screen with no Tailwind Play CDN', () => {
  const html = fs.readFileSync(path.join(ROOT, '404.html'), 'utf8');
  assert.ok(!html.includes('notgreg.space'), '404.html should not hardcode stale notgreg.space domain');
  assert.ok(!html.includes('cdn.tailwindcss.com'), '404.html should not load Tailwind Play CDN');
  assert.ok(html.includes('id="error-root"'), '404.html should mount via Error Screen root');
  assert.ok(html.includes('/assets/shared/error-screen.js'), '404.html should load Error Screen script');

  const { buildErrorScreenMarkup } = require('../assets/shared/error-screen');
  const markup = buildErrorScreenMarkup({ code: '404', sub: 'Page not found', desc: 'A & B <test>' });
  assert.ok(markup.includes('href="/"'), 'Error Screen should link home to /');
  assert.ok(markup.includes('A &amp; B &lt;test&gt;'), 'Error Screen should escape description markup');
});

test('urler.html blocks control-char javascript: URLs and uses sandboxed iframe for render mode', () => {
  const html = fs.readFileSync(path.join(ROOT, 'urler.html'), 'utf8');
  assert.ok(!html.includes('document.write('), 'urler.html must not use same-origin document.write');
  assert.ok(html.includes("setAttribute('sandbox'"), 'urler.html must sandbox rendered HTML');

  // Execute urler.html inline script in a minimal VM sandbox to test normalizeUrl without fragile regexes
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'expected inline script in urler.html');
  const sandbox = {
    document: { getElementById: () => null },
    location: { pathname: '/urler.html', origin: 'https://geg.zone', search: '', hash: '' },
    TextEncoder,
    TextDecoder,
  };
  vm.runInNewContext(scriptMatch[1], sandbox);
  const { normalizeUrl } = sandbox.__urler || {};
  assert.equal(typeof normalizeUrl, 'function', 'expected __urler.normalizeUrl export');

  assert.equal(normalizeUrl('javascript:alert(1)'), 'about:blank');
  assert.equal(normalizeUrl('java\tscript:alert(1)'), 'about:blank');
  assert.equal(normalizeUrl('data:text/html,<script>alert(1)</script>'), 'about:blank');
  assert.equal(normalizeUrl('data:image/png;base64,AAA', { allowData: true }), 'data:image/png;base64,AAA');
  assert.equal(normalizeUrl('example.com'), 'https://example.com');
  assert.equal(normalizeUrl('https://geg.zone'), 'https://geg.zone');
});

test('homepage url-state module parses, serializes, formats time, and picks next scene cleanly', async () => {
  const {
    parseQueryConfig,
    serializeQueryConfig,
    formatTime,
    pickNextIndex
  } = await import('../assets/home/url-state.js');

  const names = ['arcs', 'aurora', 'dither'];

  const serialized = serializeQueryConfig('aurora', true);
  assert.equal(serialized, '?=aurora&stay=1');
  assert.deepEqual(parseQueryConfig(serialized, names), { requestedName: 'aurora', stay: true });

  assert.deepEqual(parseQueryConfig('?=dither', names), { requestedName: 'dither', stay: false });
  assert.deepEqual(parseQueryConfig('?scene=arcs&stay=true', names), { requestedName: 'arcs', stay: true });
  assert.deepEqual(parseQueryConfig('?=backrooms', names), { requestedName: 'backrooms', stay: false });
  assert.deepEqual(parseQueryConfig('?=unknown', names), { requestedName: null, stay: false });

  assert.equal(formatTime(90_000), '01:30');
  assert.equal(formatTime(-500), '00:00');
  assert.equal(pickNextIndex(3, 1, () => 0.4), 2);
});

test('Scene Runner prepends shared GLSL prelude and WebGL shaders fall back to 2D scenes', async () => {
  const { prepareFragmentSource, createSceneRunner } = await import('../assets/home/scene-runner.js');
  const { createWebGLScenes } = await import('../assets/home/scenes-webgl.js');

  const wrapped = prepareFragmentSource('void main() { gl_FragColor = vec4(1.0); }');
  assert.ok(wrapped.includes('uniform vec2 u_res;'), 'prelude should supply shared uniforms');
  assert.ok(wrapped.includes('float noise(vec2 p)'), 'prelude should supply shared noise helper');

  const custom = 'precision mediump float;\nvoid main() {}';
  assert.equal(prepareFragmentSource(custom), custom, 'shaders with precision header should pass through');

  const fakeCanvas = { getContext: () => null };
  const runner = createSceneRunner({
    getCanvas: () => fakeCanvas,
    setCanvas: () => {},
    pointer: { x: 0, y: 0, active: false, down: false },
    pulses: [],
    getPalette: () => ({ bgVec: [0, 0, 0], midVec: [0, 0, 0], fgVec: [1, 1, 1] })
  });

  const called = [];
  const fallbacks = new Proxy({}, {
    get: (_, name) => () => called.push(String(name))
  });
  const webglScenes = createWebGLScenes(runner, fallbacks);
  const sceneNames = Object.keys(webglScenes);
  assert.equal(sceneNames.length, 13, 'expected 13 WebGL scenes including folded backrooms');
  assert.ok(sceneNames.includes('sceneBackroomsWalkShader'), 'backrooms should live in scenes-webgl.js');

  for (const name of sceneNames) {
    webglScenes[name]();
  }
  assert.equal(called.length, sceneNames.length, 'every WebGL scene must fall back cleanly to a 2D scene');
});

test('extracted homepage and shared JS modules pass native node --check syntax validation', () => {
  const relFiles = [
    'assets/shared/error-screen.js',
    'assets/shared/site-global.js',
    'assets/home/url-state.js',
    'assets/home/scene-runner.js',
    'assets/home/scenes-2d.js',
    'assets/home/scenes-webgl.js',
    'assets/home/app.js'
  ];
  for (const rel of relFiles) {
    execFileSync(process.execPath, ['--check', path.join(ROOT, rel)], { stdio: 'pipe' });
  }
});
