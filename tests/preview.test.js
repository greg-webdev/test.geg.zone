const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const {
  stagePreviewSite,
  resolveRequestPath,
  createPreviewServer,
  parsePortArg
} = require('../tools/preview');
const { isAlreadyProtected, decryptProtectedGate } = require('../scripts/protect-content');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(root, rel, content) {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

function httpGet(port, urlPath) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: urlPath, method: 'GET' }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8')
        });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

test('stagePreviewSite builds into distDir without mutating sourceDir and encrypts Protected Pages', async () => {
  const tmp = makeTempDir('geg-preview-stage-');
  const sourceDir = path.join(tmp, 'src');
  const distDir = path.join(tmp, 'dist');

  try {
    writeFile(sourceDir, 'index.html', '<!DOCTYPE html><html><body><h1>Home</h1></body></html>');
    writeFile(sourceDir, 'urler.html', '<!DOCTYPE html><html><body><h1>Urler</h1></body></html>');
    writeFile(sourceDir, '404.html', '<!DOCTYPE html><html><body><h1>404</h1></body></html>');
    writeFile(sourceDir, 'encrypted/index.html', '<!DOCTYPE html><html><body><p>secret page</p></body></html>');
    writeFile(sourceDir, 'tools/preview.js', '// dev tool');
    writeFile(sourceDir, '.gitignore', '.site-dist/\n');

    const res = stagePreviewSite({
      sourceDir,
      distDir,
      credentials: 'alice:s3cr3t'
    });

    assert.equal(res.credSource, 'PROTECTED_CREDS');
    assert.deepEqual(res.usernames, ['alice']);

    // Source remains untouched
    const srcEncrypted = fs.readFileSync(path.join(sourceDir, 'encrypted/index.html'), 'utf8');
    assert.equal(isAlreadyProtected(srcEncrypted), false);
    assert.ok(srcEncrypted.includes('secret page'));

    // Built dist has Access Gate and decrypts with configured credentials
    const builtEncrypted = fs.readFileSync(path.join(distDir, 'encrypted/index.html'), 'utf8');
    assert.equal(isAlreadyProtected(builtEncrypted), true);
    assert.ok(!builtEncrypted.includes('secret page'));
    const decrypted = await decryptProtectedGate(builtEncrypted, 'alice', 's3cr3t');
    assert.ok(decrypted.includes('secret page'));
    await assert.rejects(() => decryptProtectedGate(builtEncrypted, 'alice', 'wrong'), /Invalid credentials/);

    // Dev files excluded from dist
    assert.equal(fs.existsSync(path.join(distDir, 'tools')), false);
    assert.equal(fs.existsSync(path.join(distDir, '.gitignore')), false);

    // Fallback creds mode reports VALID_CREDS
    const fallbackRes = stagePreviewSite({ sourceDir, distDir });
    assert.equal(fallbackRes.credSource, 'VALID_CREDS (fallback)');
    assert.ok(fallbackRes.usernames.length > 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('createPreviewServer mirrors GitHub Pages routing and blocks path traversal', async () => {
  const tmp = makeTempDir('geg-preview-http-');
  const distDir = path.join(tmp, 'dist');
  writeFile(tmp, 'outside.txt', 'should not be served');
  writeFile(distDir, 'index.html', '<h1>Home</h1>');
  writeFile(distDir, 'urler.html', '<h1>Urler</h1>');
  writeFile(distDir, '404.html', '<h1>Not Found Page</h1>');
  writeFile(distDir, 'encrypted/index.html', '<h1>Access Gate</h1>');

  const server = createPreviewServer({ distDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const home = await httpGet(port, '/');
    assert.equal(home.status, 200);
    assert.match(home.headers['content-type'], /text\/html/);
    assert.equal(home.body, '<h1>Home</h1>');

    const redirect = await httpGet(port, '/encrypted');
    assert.equal(redirect.status, 301);
    assert.equal(redirect.headers.location, '/encrypted/');

    const dirIndex = await httpGet(port, '/encrypted/');
    assert.equal(dirIndex.status, 200);
    assert.equal(dirIndex.body, '<h1>Access Gate</h1>');

    const cleanUrl = await httpGet(port, '/urler');
    assert.equal(cleanUrl.status, 200);
    assert.equal(cleanUrl.body, '<h1>Urler</h1>');

    const missing = await httpGet(port, '/does-not-exist');
    assert.equal(missing.status, 404);
    assert.equal(missing.body, '<h1>Not Found Page</h1>');

    // Path traversal never escapes distDir
    const traversal = resolveRequestPath(distDir, '/%2e%2e/outside.txt');
    assert.notEqual(traversal.filePath, path.join(tmp, 'outside.txt'));
    const traversalRes = await httpGet(port, '/%2e%2e/outside.txt');
    assert.equal(traversalRes.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('parsePortArg parses default, --port, --port=, and rejects invalid args', () => {
  assert.equal(parsePortArg([]), 8000);
  assert.equal(parsePortArg(['--port', '3000']), 3000);
  assert.equal(parsePortArg(['--port=4567']), 4567);
  assert.throws(() => parsePortArg(['--port', 'abc']), /Invalid port/);
  assert.throws(() => parsePortArg(['--port', '99999']), /Invalid port/);
  assert.throws(() => parsePortArg(['--unknown']), /Unknown argument/);
});
