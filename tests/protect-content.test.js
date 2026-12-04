const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const {
  parseCredentials,
  isProtectedContent,
  isAlreadyProtected,
  wrapWith401Gate,
  decryptProtectedGate
} = require('../scripts/protect-content');

test('parseCredentials parses user:pass, preserves colons in password, deduplicates, and validates', () => {
  const creds = parseCredentials('alice:secret1,bob:pass:with:colons\nalice:secret1');
  assert.deepEqual(creds, [
    { user: 'alice', pass: 'secret1' },
    { user: 'bob', pass: 'pass:with:colons' }
  ]);

  assert.deepEqual(parseCredentials([{ user: 'carol', pass: 'pw3' }]), [{ user: 'carol', pass: 'pw3' }]);
  assert.deepEqual(parseCredentials(undefined), []);
  assert.throws(() => parseCredentials('nocolon'), /Invalid credential format/);
  assert.throws(() => parseCredentials(':pw'), /username cannot be empty/);
});

test('isProtectedContent detects // protected-content header and encrypted/ paths', () => {
  const root = '/site';
  assert.equal(isProtectedContent('// protected-content\n<p>hi</p>', '/site/foo.html', root), true);
  assert.equal(isProtectedContent('\uFEFF//  PROTECTED-CONTENT\r\n<p>hi</p>', '/site/foo.html', root), true);
  assert.equal(isProtectedContent('<p>public</p>', '/site/encrypted/index.html', root), true);
  assert.equal(isProtectedContent('<p>public</p>', path.join(root, 'index.html'), root), false);
});

test('wrapWith401Gate throws when no credentials are provided', () => {
  assert.throws(() => wrapWith401Gate('<p>secret</p>', undefined), /no credentials configured/i);
  assert.throws(() => wrapWith401Gate('<p>secret</p>', ''), /no credentials configured/i);
});

test('wrapWith401Gate emits valid gate JS and round-trips through the shared decryptor', async () => {
  const creds = 'alice:s3cr3t,bob:p:w:2';
  const sourceHtml = '// protected-content\n<!DOCTYPE html><html><body><p>secret payload 🎉</p></body></html>';
  const wrapped = wrapWith401Gate(sourceHtml, creds);

  assert.equal(isAlreadyProtected(wrapped), true);
  assert.ok(!wrapped.includes('secret payload'), 'plaintext must not leak into wrapped HTML');
  assert.ok(!wrapped.includes('notgreg.space'), '401 page should link to / instead of hardcoded domain');

  // Verify the emitted gate script (including serialized decryptPayloadEnvelope) parses cleanly
  const scriptMatches = [...wrapped.matchAll(/<script(?![^>]*\bid="__PROTECTED_PAYLOAD__")[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(scriptMatches.length > 0, 'expected gate script in wrapped HTML');
  for (const m of scriptMatches) {
    new vm.Script(m[1], { filename: '401-gate.html' });
  }

  const decryptedAlice = await decryptProtectedGate(wrapped, 'alice', 's3cr3t');
  assert.equal(decryptedAlice, '<!DOCTYPE html><html><body><p>secret payload 🎉</p></body></html>');

  const decryptedBob = await decryptProtectedGate(wrapped, 'bob', 'p:w:2');
  assert.equal(decryptedBob, decryptedAlice);

  await assert.rejects(() => decryptProtectedGate(wrapped, 'alice', 'wrong'), /Invalid credentials/);
});
