const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { decryptPayloadEnvelope } = require('./access-gate');

const SALT_BYTES = 16;
const IV_BYTES = 12;
const PBKDF2_ITERATIONS = 100000;
const PROTECTED_PAYLOAD_MARKER = '__PROTECTED_PAYLOAD__';
const ACCESS_GATE_TEMPLATE_PATH = path.join(__dirname, 'access-gate.html');
const ACCESS_GATE_SCRIPT_PATH = path.join(__dirname, 'access-gate.js');

function formatCred({ user, pass }) {
  return `${user}\0${pass}`;
}

function normalizeCredEntry(entry) {
  if (entry && typeof entry === 'object' && 'user' in entry && 'pass' in entry) {
    const pair = { user: String(entry.user), pass: String(entry.pass) };
    if (!pair.user) throw new Error('Invalid credential: username cannot be empty');
    return pair;
  }
  const raw = String(entry || '');
  const sep = raw.indexOf(':');
  if (sep === -1) {
    throw new Error('Invalid credential format; expected "user:pass" or { user, pass }');
  }
  const pair = { user: raw.slice(0, sep), pass: raw.slice(sep + 1) };
  if (!pair.user) {
    throw new Error('Invalid credential: username cannot be empty');
  }
  return pair;
}

/**
 * Parse credentials from a comma/newline-delimited string or an array of entries.
 * @param {string | Array<string | { user: string, pass: string }> | undefined | null} input
 * @returns {Array<{ user: string, pass: string }>}
 */
function parseCredentials(input) {
  if (!input) return [];
  const rawEntries = Array.isArray(input)
    ? input
    : String(input)
        .split(/[\r\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);

  const creds = [];
  for (const entry of rawEntries) {
    const pair = normalizeCredEntry(entry);
    if (!creds.some((c) => c.user === pair.user && c.pass === pair.pass)) {
      creds.push(pair);
    }
  }
  return creds;
}

function hasProtectedHeader(html) {
  if (!html) return false;
  const clean = html.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0].trim();
  return /^\/\/\s*protected-content$/i.test(firstLine);
}

function isInEncryptedDir(filePath, rootDir) {
  if (!filePath) return false;
  const rel = path.relative(rootDir || process.cwd(), filePath).replace(/\\/g, '/');
  return rel === 'encrypted' || rel.startsWith('encrypted/');
}

function isProtectedContent(html, filePath, rootDir) {
  return hasProtectedHeader(html) || isInEncryptedDir(filePath, rootDir);
}

function isAlreadyProtected(html) {
  return Boolean(html && html.includes(PROTECTED_PAYLOAD_MARKER));
}

function stripProtectedHeader(html) {
  const clean = html.replace(/^\uFEFF/, '');
  if (!hasProtectedHeader(clean)) return clean;
  const idx = clean.search(/\r?\n/);
  return idx === -1 ? '' : clean.slice(idx).replace(/^\r?\n/, '');
}

async function decryptProtectedGate(wrappedHtml, user, pass) {
  const match = String(wrappedHtml).match(
    /<script id="__PROTECTED_PAYLOAD__"[^>]*>([\s\S]*?)<\/script>/
  );
  if (!match) {
    throw new Error('Wrapped HTML does not include __PROTECTED_PAYLOAD__');
  }
  return decryptPayloadEnvelope(match[1].trim(), user, pass, crypto.webcrypto.subtle);
}

function encryptProtectedHtml(plaintext, credentials) {
  const creds = parseCredentials(credentials);
  if (creds.length === 0) {
    throw new Error('Cannot encrypt protected content: no credentials configured');
  }
  const cek = crypto.randomBytes(32);
  const payloadIv = crypto.randomBytes(IV_BYTES);
  const payloadCipher = crypto.createCipheriv('aes-256-gcm', cek, payloadIv);
  const ciphertext = Buffer.concat([payloadCipher.update(plaintext, 'utf8'), payloadCipher.final()]);
  const payloadTag = payloadCipher.getAuthTag();
  const payload = Buffer.concat([payloadIv, ciphertext, payloadTag]).toString('base64');

  const keys = creds.map((cred) => {
    const salt = crypto.randomBytes(SALT_BYTES);
    const wrapIv = crypto.randomBytes(IV_BYTES);
    const kek = crypto.pbkdf2Sync(formatCred(cred), salt, PBKDF2_ITERATIONS, 32, 'sha256');
    const wrapCipher = crypto.createCipheriv('aes-256-gcm', kek, wrapIv);
    const wrappedCek = Buffer.concat([wrapCipher.update(cek), wrapCipher.final()]);
    const wrapTag = wrapCipher.getAuthTag();
    return Buffer.concat([salt, wrapIv, wrappedCek, wrapTag]).toString('base64');
  });

  return Buffer.from(JSON.stringify({ keys, payload }), 'utf8').toString('base64');
}

function wrapWith401Gate(rawHtml, credentials) {
  const cleanHtml = stripProtectedHeader(rawHtml);
  const encryptedBase64 = encryptProtectedHtml(cleanHtml, credentials);
  const template = fs.readFileSync(ACCESS_GATE_TEMPLATE_PATH, 'utf8');
  const gateScript = fs.readFileSync(ACCESS_GATE_SCRIPT_PATH, 'utf8');

  return template
    .replace('{{ENCRYPTED_PAYLOAD}}', () => encryptedBase64)
    .replace('{{ACCESS_GATE_SCRIPT}}', () => gateScript);
}

module.exports = {
  PROTECTED_PAYLOAD_MARKER,
  parseCredentials,
  isProtectedContent,
  isAlreadyProtected,
  encryptProtectedHtml,
  decryptPayloadEnvelope,
  wrapWith401Gate,
  decryptProtectedGate
};
