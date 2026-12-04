const test = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const path = require('node:path');

const MODULE_PATH = require.resolve('../scripts/protect-content');

function loadFreshProtectContent(envCreds) {
  delete require.cache[MODULE_PATH];
  const prev = process.env.PROTECTED_CREDS;
  if (envCreds === undefined) delete process.env.PROTECTED_CREDS;
  else process.env.PROTECTED_CREDS = envCreds;
  try {
    return require(MODULE_PATH);
  } finally {
    if (prev === undefined) delete process.env.PROTECTED_CREDS;
    else process.env.PROTECTED_CREDS = prev;
  }
}

async function decryptGateHtml(wrappedHtml, user, pass) {
  const match = wrappedHtml.match(/<script id="__PROTECTED_PAYLOAD__"[^>]*>([\s\S]*?)<\/script>/);
  assert.ok(match, 'wrapped HTML should include __PROTECTED_PAYLOAD__');
  const envelope = JSON.parse(Buffer.from(match[1].trim(), 'base64').toString('utf8'));
  const enc = new TextEncoder();
  const subtle = webcrypto.subtle;
  const keyMaterial = await subtle.importKey('raw', enc.encode(`${user}\0${pass}`), { name: 'PBKDF2' }, false, ['deriveKey']);

  let cekBytes = null;
  for (const wrappedB64 of envelope.keys) {
    try {
      const packedKey = Buffer.from(wrappedB64, 'base64');
      const salt = packedKey.subarray(0, 16);
      const iv = packedKey.subarray(16, 28);
      const data = packedKey.subarray(28);
      const kek = await subtle.deriveKey(
        { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
        keyMaterial,
        { name: 'AES-GCM', length: 256 },
        false,
        ['decrypt']
      );
      const unwrapped = await subtle.decrypt({ name: 'AES-GCM', iv, tagLength: 128 }, kek, data);
      cekBytes = new Uint8Array(unwrapped);
      break;
    } catch (_) {}
  }
  if (!cekBytes) throw new Error('Invalid credentials');

  const packedPayload = Buffer.from(envelope.payload, 'base64');
  const payloadIv = packedPayload.subarray(0, 12);
  const payloadData = packedPayload.subarray(12);
  const cekKey = await subtle.importKey('raw', cekBytes, { name: 'AES-GCM' }, false, ['decrypt']);
  const plainBuf = await subtle.decrypt({ name: 'AES-GCM', iv: payloadIv, tagLength: 128 }, cekKey, payloadData);
  return new TextDecoder().decode(plainBuf);
}

test('addValidCred parses user:pass, preserves colons in password, deduplicates, and validates', () => {
  const pc = loadFreshProtectContent('alice:secret1,bob:pass:with:colons\nalice:secret1');
  assert.deepEqual(pc.VALID_CREDS, [
    { user: 'alice', pass: 'secret1' },
    { user: 'bob', pass: 'pass:with:colons' }
  ]);

  pc.addValidCred('carol', 'pw3');
  assert.equal(pc.VALID_CREDS.length, 3);
  assert.throws(() => pc.addValidCred('nocolon'), /Invalid credential format/);
  assert.throws(() => pc.addValidCred('', 'pw'), /username cannot be empty/);
});

test('isProtectedContent detects // protected-content header and encrypted/ paths', () => {
  const pc = loadFreshProtectContent('u:p');
  const root = '/site';
  assert.equal(pc.isProtectedContent('// protected-content\n<p>hi</p>', '/site/foo.html', root), true);
  assert.equal(pc.isProtectedContent('\uFEFF//  PROTECTED-CONTENT\r\n<p>hi</p>', '/site/foo.html', root), true);
  assert.equal(pc.isProtectedContent('<p>public</p>', '/site/encrypted/index.html', root), true);
  assert.equal(pc.isProtectedContent('<p>public</p>', path.join(root, 'index.html'), root), false);
});

test('wrapWith401Gate throws when no credentials are configured', () => {
  const pc = loadFreshProtectContent(undefined);
  assert.throws(() => pc.wrapWith401Gate('<p>secret</p>'), /no credentials configured/i);
});

test('wrapWith401Gate encrypts HTML and decrypts round-trip with WebCrypto', async () => {
  const pc = loadFreshProtectContent('alice:s3cr3t,bob:p:w:2');
  const sourceHtml = '// protected-content\n<!DOCTYPE html><html><body><p>secret payload 🎉</p></body></html>';
  const wrapped = pc.wrapWith401Gate(sourceHtml);

  assert.ok(!wrapped.includes('secret payload'), 'plaintext must not leak into wrapped HTML');
  assert.ok(!wrapped.includes('notgreg.space'), '401 page should link to / instead of hardcoded domain');

  const decryptedAlice = await decryptGateHtml(wrapped, 'alice', 's3cr3t');
  assert.equal(decryptedAlice, '<!DOCTYPE html><html><body><p>secret payload 🎉</p></body></html>');

  const decryptedBob = await decryptGateHtml(wrapped, 'bob', 'p:w:2');
  assert.equal(decryptedBob, decryptedAlice);

  await assert.rejects(() => decryptGateHtml(wrapped, 'alice', 'wrong'), /Invalid credentials/);
});
