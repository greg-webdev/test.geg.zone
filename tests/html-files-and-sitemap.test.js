const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { walkHtmlFiles } = require('../scripts/lib/html-files');

test('walkHtmlFiles discovers nested HTML files and respects ignoreDirs/excludeNames', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'geg-walk-'));
  try {
    fs.mkdirSync(path.join(tmp, 'sub'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'encrypted'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'index.html'), '<h1>root</h1>');
    fs.writeFileSync(path.join(tmp, '404.html'), '<h1>404</h1>');
    fs.writeFileSync(path.join(tmp, 'sub', 'page.html'), '<h1>sub</h1>');
    fs.writeFileSync(path.join(tmp, 'encrypted', 'secret.html'), '<h1>secret</h1>');
    fs.writeFileSync(path.join(tmp, 'scripts', 'ignored.html'), '<h1>ignored</h1>');

    const files = walkHtmlFiles(tmp, {
      ignoreDirs: ['encrypted'],
      excludeNames: ['404.html']
    }).map((f) => path.relative(tmp, f).replace(/\\/g, '/')).sort();

    assert.deepEqual(files, ['index.html', 'sub/page.html']);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('generate-sitemap.js excludes encrypted/ and escapes special characters in XML/HTML', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'geg-sitemap-'));
  try {
    // Copy scripts needed by generate-sitemap.js into temp repo root
    fs.mkdirSync(path.join(tmp, 'scripts', 'lib'), { recursive: true });
    fs.copyFileSync(
      path.join(__dirname, '..', 'scripts', 'generate-sitemap.js'),
      path.join(tmp, 'scripts', 'generate-sitemap.js')
    );
    fs.copyFileSync(
      path.join(__dirname, '..', 'scripts', 'lib', 'html-files.js'),
      path.join(tmp, 'scripts', 'lib', 'html-files.js')
    );

    fs.mkdirSync(path.join(tmp, 'encrypted'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'a&b'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'index.html'), '<h1>home</h1>');
    fs.writeFileSync(path.join(tmp, '404.html'), '<h1>404</h1>');
    fs.writeFileSync(path.join(tmp, 'encrypted', 'index.html'), '<h1>secret</h1>');
    fs.writeFileSync(path.join(tmp, 'a&b', 'index.html'), '<h1>amp</h1>');

    execFileSync(process.execPath, [path.join(tmp, 'scripts', 'generate-sitemap.js')], {
      cwd: tmp,
      env: { ...process.env, SITE_URL: 'https://example.test' }
    });

    const xml = fs.readFileSync(path.join(tmp, 'sitemap', 'sitemap.xml'), 'utf8');
    const html = fs.readFileSync(path.join(tmp, 'sitemap.html'), 'utf8');

    assert.ok(!xml.includes('encrypted'), 'sitemap.xml must not expose encrypted/');
    assert.ok(!xml.includes('404'), 'sitemap.xml must exclude 404.html');
    assert.ok(xml.includes('https://example.test/a&amp;b'), 'sitemap.xml must escape &');
    assert.ok(html.includes('a&amp;b/'), 'sitemap.html must escape & in folder names');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
