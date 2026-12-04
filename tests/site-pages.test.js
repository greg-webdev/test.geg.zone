const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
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

test('404.html uses root-relative home link and no Tailwind Play CDN', () => {
  const html = fs.readFileSync(path.join(ROOT, '404.html'), 'utf8');
  assert.ok(!html.includes('notgreg.space'), '404.html should not hardcode stale notgreg.space domain');
  assert.ok(!html.includes('cdn.tailwindcss.com'), '404.html should not load Tailwind Play CDN');
  assert.ok(html.includes('href="/"'), '404.html should link home to /');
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

test('extracted homepage and shared JS modules parse cleanly', () => {
  const relFiles = [
    'assets/shared/error-screen.js',
    'assets/home/url-state.js',
    'assets/home/scene-runner.js',
    'assets/home/scenes-2d.js',
    'assets/home/scenes-webgl.js',
    'assets/home/backrooms.js',
    'assets/home/app.js'
  ];
  for (const rel of relFiles) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    // Validate syntax via vm.Script (classic) or module-stripped check for ESM
    if (/^\s*(import|export)\b/m.test(src)) {
      const stripped = src
        .replace(/^\s*import\s+[\s\S]*?;\s*$/gm, '')
        .replace(/^\s*export\s+(default\s+)?/gm, '');
      new vm.Script(stripped, { filename: rel });
    } else {
      new vm.Script(src, { filename: rel });
    }
  }
});
