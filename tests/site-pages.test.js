const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { walkHtmlFiles } = require('../scripts/lib/html-files');

const ROOT = path.resolve(__dirname, '..');

test('all HTML pages have valid inline JS syntax and no insecure http:// src assets', () => {
  const htmlFiles = walkHtmlFiles(ROOT);
  assert.ok(htmlFiles.length > 0, 'expected HTML files in repo');

  for (const file of htmlFiles) {
    const rel = path.relative(ROOT, file);
    const html = fs.readFileSync(file, 'utf8');

    const insecure = [...html.matchAll(/src=["']http:\/\/(.*?)["']/gi)];
    assert.equal(insecure.length, 0, `${rel} contains insecure http:// src`);

    const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
    scripts.forEach((m, idx) => {
      try {
        new vm.Script(m[1], { filename: `${rel}#script${idx}` });
      } catch (err) {
        if (!/Cannot use import statement/.test(err.message)) {
          assert.fail(`Inline JS syntax error in ${rel}#script${idx}: ${err.message}`);
        }
      }
    });
  }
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

  // Extract normalizeUrl from urler.html and test edge cases directly
  const fnMatch = html.match(/const normalizeUrl = (\([\s\S]*?\n  \});/);
  assert.ok(fnMatch, 'expected normalizeUrl helper in urler.html');
  const normalizeUrl = vm.runInNewContext(`(${fnMatch[1]})`);

  assert.equal(normalizeUrl('javascript:alert(1)'), 'about:blank');
  assert.equal(normalizeUrl('java\tscript:alert(1)'), 'about:blank');
  assert.equal(normalizeUrl('data:text/html,<script>alert(1)</script>'), 'about:blank');
  assert.equal(normalizeUrl('data:image/png;base64,AAA', { allowData: true }), 'data:image/png;base64,AAA');
  assert.equal(normalizeUrl('example.com'), 'https://example.com');
  assert.equal(normalizeUrl('https://geg.zone'), 'https://geg.zone');
});

test('index.html stay URL format round-trips cleanly', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('`?=${name}&stay=1`'), 'syncUrlState should serialize &stay=1');
  assert.ok(!html.includes('`?=${name}&?=stay`'), 'syncUrlState must not emit broken &?=stay');
});
