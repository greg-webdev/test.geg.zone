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
  const scriptMatches = [...wrapped.matchAll(/<script(?![^>]*\bid="__PROTECTED_PAYLOAD__")(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(scriptMatches.length > 0, 'expected gate script in wrapped HTML');
  for (const m of scriptMatches) {
    new vm.Script(m[1], { filename: '401-gate.html' });
  }
  assert.ok(wrapped.includes('/assets/shared/error-screen.css'), 'Access Gate should reference shared error-screen CSS');
  assert.ok(wrapped.includes('/assets/shared/error-screen.js'), 'Access Gate should reference shared error-screen JS');

  const decryptedAlice = await decryptProtectedGate(wrapped, 'alice', 's3cr3t');
  assert.equal(decryptedAlice, '<!DOCTYPE html><html><body><p>secret payload 🎉</p></body></html>');

  const decryptedBob = await decryptProtectedGate(wrapped, 'bob', 'p:w:2');
  assert.equal(decryptedBob, decryptedAlice);

  await assert.rejects(() => decryptProtectedGate(wrapped, 'alice', 'wrong'), /Invalid credentials/);
});

test('access-gate session helpers enforce TTL, clear expired/corrupt data, and round-trip credentials', () => {
  const {
    SESSION_KEY,
    SESSION_TTL_MS,
    writeSavedSession,
    readSavedSession,
    clearSavedSession
  } = require('../scripts/access-gate');

  const makeStore = () => {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k)
    };
  };

  const sessionStore = makeStore();
  const localStore = makeStore();
  const t0 = 1_700_000_000_000;

  writeSavedSession(sessionStore, 'alice', 'pw1', t0);
  assert.deepEqual(readSavedSession(sessionStore, localStore, t0 + 1000), { user: 'alice', pass: 'pw1' });

  // Expired session is evicted
  assert.equal(readSavedSession(sessionStore, localStore, t0 + SESSION_TTL_MS), null);
  assert.equal(sessionStore.getItem(SESSION_KEY), null);

  // Corrupt JSON is evicted
  sessionStore.setItem(SESSION_KEY, '{bad json');
  localStore.setItem(SESSION_KEY, 'stale');
  assert.equal(readSavedSession(sessionStore, localStore, t0), null);
  assert.equal(sessionStore.getItem(SESSION_KEY), null);
  assert.equal(localStore.getItem(SESSION_KEY), null);

  // Explicit clear
  writeSavedSession(sessionStore, 'bob', 'pw2', t0);
  clearSavedSession(sessionStore, localStore);
  assert.equal(readSavedSession(sessionStore, localStore, t0), null);
});

test('access-gate wipeGateElements clears DOM nodes and __ng_401* storage keys only', () => {
  const { wipeGateElements } = require('../scripts/access-gate');

  let payloadRemoved = false;
  let gateRemoved = false;
  const payloadNode = { textContent: 'secret', remove: () => { payloadRemoved = true; } };
  const gateNode = { textContent: 'code', remove: () => { gateRemoved = true; } };

  const makeStore = (entries) => {
    const map = new Map(entries);
    return {
      get length() { return map.size; },
      key: (i) => Array.from(map.keys())[i],
      removeItem: (k) => map.delete(k),
      has: (k) => map.has(k)
    };
  };

  const sessionStore = makeStore([['__ng_401_tmp', '1'], ['keep_me', 'yes']]);
  const localStore = makeStore([['__ng_401_old', '2'], ['other', 'ok']]);

  wipeGateElements(payloadNode, gateNode, sessionStore, localStore);

  assert.equal(payloadNode.textContent, '');
  assert.equal(gateNode.textContent, '');
  assert.equal(payloadRemoved, true);
  assert.equal(gateRemoved, true);
  assert.equal(sessionStore.has('__ng_401_tmp'), false);
  assert.equal(sessionStore.has('keep_me'), true);
  assert.equal(localStore.has('__ng_401_old'), false);
  assert.equal(localStore.has('other'), true);
});
