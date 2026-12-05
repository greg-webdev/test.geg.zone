const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  generateSitemap,
  generateAboutRepo,
  injectAndProtect,
  cleanDist,
  buildSite,
  auditSite
} = require('../scripts/site-build');
const { decryptProtectedGate, isAlreadyProtected } = require('../scripts/protect-content');

function withTempDir(fn) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'geg-site-build-'));
  return Promise.resolve()
    .then(() => fn(tmp))
    .finally(() => fs.rmSync(tmp, { recursive: true, force: true }));
}

test('generateSitemap defaults to https://geg.zone, excludes Protected Pages, and escapes XML/HTML', async () => {
  await withTempDir((tmp) => {
    fs.mkdirSync(path.join(tmp, 'encrypted'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'secret'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'a&b'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'index.html'), '<h1>home</h1>');
    fs.writeFileSync(path.join(tmp, '404.html'), '<h1>404</h1>');
    fs.writeFileSync(path.join(tmp, 'google123.html'), 'google-site-verification');
    fs.writeFileSync(path.join(tmp, 'encrypted', 'index.html'), '<h1>encrypted dir</h1>');
    fs.writeFileSync(path.join(tmp, 'secret', 'index.html'), '// protected-content\n<h1>header secret</h1>');
    fs.writeFileSync(path.join(tmp, 'a&b', 'index.html'), '<h1>amp</h1>');

    const res = generateSitemap({ rootDir: tmp });
    const xml = fs.readFileSync(res.xmlPath, 'utf8');
    const html = fs.readFileSync(res.htmlPath, 'utf8');

    assert.ok(xml.includes('https://geg.zone</loc>'), 'default SITE_URL should be https://geg.zone');
    assert.ok(xml.includes('https://geg.zone/a&amp;b'), 'sitemap.xml must escape &');
    assert.ok(html.includes('a&amp;b/'), 'sitemap.html must escape & in folder names');
    assert.ok(!xml.includes('encrypted'), 'sitemap.xml must not expose encrypted/');
    assert.ok(!xml.includes('secret'), 'sitemap.xml must not expose // protected-content pages');
    assert.ok(!html.includes('secret'), 'sitemap.html must not expose // protected-content pages');
    assert.ok(!xml.includes('404'), 'sitemap.xml must exclude 404.html');
    assert.ok(!xml.includes('google123'), 'sitemap.xml must exclude google verification files');
  });
});

test('buildSite orders sitemap before runtime injection & protection and is idempotent on re-run', async () => {
  await withTempDir(async (tmp) => {
    fs.mkdirSync(path.join(tmp, 'mc2'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'private'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'index.html'), '<!DOCTYPE html><html><body><h1>home</h1></body></html>');
    fs.writeFileSync(path.join(tmp, 'google999.html'), 'verify');
    fs.writeFileSync(path.join(tmp, 'mc2', 'game.html'), '<body>ignored</body>');
    fs.writeFileSync(
      path.join(tmp, 'private', 'vault.html'),
      '// protected-content\n<!DOCTYPE html><html><body><p>top secret</p></body></html>'
    );

    const fakeRuntime = path.join(tmp, 'fake-runtime.js');
    fs.writeFileSync(fakeRuntime, 'window.__NG_GLOBAL_LOADED__ = true;');

    const first = buildSite({
      rootDir: tmp,
      siteUrl: 'https://example.test',
      credentials: 'alice:pw1',
      siteGlobalPath: fakeRuntime
    });

    assert.deepEqual(first.sitemap.pages.map((p) => p.path), ['/', '/mc2/game']);
    assert.equal(first.inject.protectedCount, 1);

    const homeHtml = fs.readFileSync(path.join(tmp, 'index.html'), 'utf8');
    const sitemapHtml = fs.readFileSync(path.join(tmp, 'sitemap.html'), 'utf8');
    const mc2Html = fs.readFileSync(path.join(tmp, 'mc2', 'game.html'), 'utf8');
    const googleHtml = fs.readFileSync(path.join(tmp, 'google999.html'), 'utf8');
    const vaultHtml = fs.readFileSync(path.join(tmp, 'private', 'vault.html'), 'utf8');

    assert.ok(homeHtml.includes('__NG_GLOBAL_LOADED__'), 'home page should get Global Runtime');
    assert.ok(sitemapHtml.includes('__NG_GLOBAL_LOADED__'), 'generated sitemap.html should get Global Runtime');
    assert.ok(!mc2Html.includes('__NG_GLOBAL_LOADED__'), 'ignored dirs must be skipped');
    assert.equal(googleHtml, 'verify', 'google verification files must be untouched');
    assert.ok(isAlreadyProtected(vaultHtml), 'Protected Page should be wrapped with Access Gate');
    assert.ok(!vaultHtml.includes('top secret'), 'Protected Page plaintext must not leak');

    const decryptedVault = await decryptProtectedGate(vaultHtml, 'alice', 'pw1');
    assert.ok(decryptedVault.includes('top secret'), 'decrypted page should preserve body');
    assert.ok(
      decryptedVault.includes('__NG_GLOBAL_LOADED__'),
      'Global Runtime must be injected before encrypting Protected Pages'
    );

    // Re-running injectAndProtect must be idempotent (zero updates, no double encryption)
    const second = injectAndProtect({
      rootDir: tmp,
      credentials: 'alice:pw1',
      siteGlobalPath: fakeRuntime
    });
    assert.equal(second.updated, 0);
    assert.equal(second.protectedCount, 0);
  });
});

test('auditSite reports insecure http:// src assets and inline JS syntax errors', async () => {
  await withTempDir((tmp) => {
    fs.writeFileSync(path.join(tmp, 'good.html'), '<script>const ok = 1;</script><img src="https://geg.zone/a.png">');
    fs.writeFileSync(path.join(tmp, 'bad-http.html'), '<img src="http://example.com/a.png">');
    fs.writeFileSync(path.join(tmp, 'bad-js.html'), '<script>function broken( {</script>');

    const res = auditSite({ rootDir: tmp });
    assert.equal(res.filesScanned, 3);
    assert.equal(res.errors.length, 2);
    assert.ok(res.errors.some((e) => e.file === 'bad-http.html' && e.type === 'insecure-asset'));
    assert.ok(res.errors.some((e) => e.file === 'bad-js.html' && e.type === 'syntax-error'));
  });
});

test('generateAboutRepo and cleanDist integrate into buildSite in pipeline order', async () => {
  await withTempDir((tmp) => {
    fs.mkdirSync(path.join(tmp, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'index.html'), '<!DOCTYPE html><html><body><h1>home</h1></body></html>');
    fs.writeFileSync(path.join(tmp, 'AGENTS.md'), '# agents');
    fs.writeFileSync(path.join(tmp, 'helper.sh'), '#!/bin/sh');
    fs.writeFileSync(path.join(tmp, 'scripts', 'site-global.js'), 'window.__NG_GLOBAL_LOADED__ = true;');

    const res = buildSite({
      rootDir: tmp,
      siteGlobalPath: path.join(tmp, 'scripts', 'site-global.js'),
      includeAboutRepo: true,
      gitStats: { totalCommits: 42, repoSizeGb: '0.0123', daysSinceLastCommit: 3 },
      clean: true
    });

    const aboutHtml = fs.readFileSync(res.aboutRepo.htmlPath, 'utf8');
    assert.ok(aboutHtml.includes('42'), 'aboutrepo should render commit count');
    assert.ok(aboutHtml.includes('0.0123'), 'aboutrepo should render repo size');
    assert.ok(aboutHtml.includes('__NG_GLOBAL_LOADED__'), 'aboutrepo must get Global Runtime before cleanup');
    assert.ok(!fs.existsSync(path.join(tmp, 'scripts')), 'cleanDist must remove scripts/');
    assert.ok(!fs.existsSync(path.join(tmp, 'docs')), 'cleanDist must remove docs/');
    assert.ok(!fs.existsSync(path.join(tmp, 'AGENTS.md')), 'cleanDist must remove AGENTS.md');
    assert.ok(!fs.existsSync(path.join(tmp, 'helper.sh')), 'cleanDist must remove *.sh files');
    assert.ok(fs.existsSync(path.join(tmp, 'index.html')), 'cleanDist must preserve built HTML');
  });
});
