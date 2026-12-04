const crypto = require('crypto');
const path = require('path');

const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const PBKDF2_ITERATIONS = 100000;
const PROTECTED_PAYLOAD_MARKER = '__PROTECTED_PAYLOAD__';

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

async function decryptPayloadEnvelope(encodedPayload, user, pass, subtle) {
  const b64ToBytes = (b64) => {
    const bin = atob(String(b64).replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  };

  const envelope = JSON.parse(new TextDecoder().decode(b64ToBytes(encodedPayload)));
  if (!envelope || !Array.isArray(envelope.keys) || !envelope.payload) {
    throw new Error('Invalid payload');
  }

  const SALT_LEN = 16;
  const IV_LEN = 12;
  const TAG_LEN = 16;
  const PBKDF2_ITERS = 100000;
  const MIN_KEY_LEN = SALT_LEN + IV_LEN + TAG_LEN;
  const MIN_PAYLOAD_LEN = IV_LEN + TAG_LEN;

  const enc = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    enc.encode(user + '\0' + pass),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  let cekBytes = null;
  for (const wrappedB64 of envelope.keys) {
    try {
      const packedKey = b64ToBytes(wrappedB64);
      if (packedKey.length < MIN_KEY_LEN) continue;
      const salt = packedKey.slice(0, SALT_LEN);
      const wrapIv = packedKey.slice(SALT_LEN, SALT_LEN + IV_LEN);
      const wrappedData = packedKey.slice(SALT_LEN + IV_LEN);
      const kek = await subtle.deriveKey(
        { name: 'PBKDF2', salt, iterations: PBKDF2_ITERS, hash: 'SHA-256' },
        keyMaterial,
        { name: 'AES-GCM', length: 256 },
        false,
        ['decrypt']
      );
      const unwrapped = await subtle.decrypt(
        { name: 'AES-GCM', iv: wrapIv, tagLength: 128 },
        kek,
        wrappedData
      );
      cekBytes = new Uint8Array(unwrapped);
      break;
    } catch (_) {}
  }

  if (!cekBytes) throw new Error('Invalid credentials');

  const packedPayload = b64ToBytes(envelope.payload);
  if (packedPayload.length < MIN_PAYLOAD_LEN) throw new Error('Corrupted payload');
  const payloadIv = packedPayload.slice(0, IV_LEN);
  const payloadData = packedPayload.slice(IV_LEN);
  const cekKey = await subtle.importKey(
    'raw',
    cekBytes,
    { name: 'AES-GCM' },
    false,
    ['decrypt']
  );
  const plainBuf = await subtle.decrypt(
    { name: 'AES-GCM', iv: payloadIv, tagLength: 128 },
    cekKey,
    payloadData
  );
  return new TextDecoder().decode(plainBuf);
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

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Redirecting</title>
  <style id="__ng_401_style__">
    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background-color: #18181b;
      color: #d4d4d8;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, monospace;
      overflow: hidden;
    }

    a {
      color: #71717a;
      text-decoration: none;
      transition: color 0.15s ease;
    }

    a:hover {
      color: #ffffff;
    }

    .login-bg {
      position: fixed;
      inset: 0;
      width: 100vw;
      height: 100vh;
      object-fit: cover;
      object-position: top center;
      z-index: 0;
      pointer-events: none;
      user-select: none;
      opacity: 0.45;
    }

    .login-card {
      position: relative;
      z-index: 1;
      width: 100%;
      max-width: 320px;
      margin: 16px;
      padding: 24px 22px;
      background: rgba(28, 28, 32, 0.92);
      border: 1px solid #2e2e34;
      border-radius: 4px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      transform: translate(max(0px, min(25vw, calc(50vw - 180px))), 7vh);
    }

    .login-title {
      margin: 0 0 2px 0;
      font-size: 13px;
      font-weight: 500;
      color: #a1a1aa;
      letter-spacing: 0.04em;
    }

    .login-input {
      width: 100%;
      padding: 8px 10px;
      border-radius: 3px;
      border: 1px solid #2e2e34;
      background: #141417;
      color: #e4e4e7;
      font-size: 13px;
      font-family: inherit;
      outline: none;
      transition: border-color 0.15s ease, background 0.15s ease;
    }

    .login-input:focus {
      border-color: #52525b;
      background: #18181c;
    }

    .login-input::placeholder {
      color: #52525b;
    }

    .login-actions {
      display: flex;
      justify-content: flex-end;
      margin-top: 2px;
    }

    .login-btn {
      background: transparent;
      border: none;
      outline: none;
      padding: 2px 4px;
      color: #8a8a93;
      font-size: 13px;
      font-weight: 500;
      font-family: inherit;
      cursor: pointer;
      transition: color 0.15s ease, opacity 0.15s ease;
    }

    .login-btn:hover,
    .login-btn:focus-visible {
      color: #ffffff;
    }

    .login-btn:disabled {
      opacity: 0.5;
      cursor: wait;
    }

    .denied-wrap {
      position: fixed;
      inset: 0;
      z-index: 10;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0 24px;
      background-color: #161618;
      color: #8e8e93;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      -webkit-font-smoothing: antialiased;
    }

    .denied-bg {
      position: fixed;
      inset: 0;
      width: 100%;
      height: 100%;
      display: block;
      pointer-events: none;
      z-index: 0;
    }

    .denied-vignette {
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 0;
      background: radial-gradient(circle at center, rgba(22, 22, 24, 0.35) 0%, rgba(22, 22, 24, 0.88) 100%);
    }

    .denied-main {
      position: relative;
      z-index: 10;
      max-width: 32rem;
      width: 100%;
    }

    .denied-code {
      margin: 0;
      font-size: clamp(4.5rem, 11vw, 8rem);
      font-weight: 300;
      letter-spacing: -0.05em;
      line-height: 1;
      color: #f5f5f7;
      user-select: none;
    }

    .denied-sub {
      margin: 24px 0 0 0;
      font-size: 1.125rem;
      font-weight: 400;
      color: #d1d1d6;
      letter-spacing: -0.015em;
    }

    .denied-desc {
      margin: 8px 0 0 0;
      font-size: 0.875rem;
      line-height: 1.625;
      color: #8e8e93;
      max-width: 28rem;
    }

    .denied-nav {
      padding-top: 24px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 24px;
      font-size: 0.875rem;
    }

    .denied-nav a,
    .denied-nav button {
      background: transparent;
      border: 0;
      padding: 0;
      border-radius: 3px;
      color: #6e6e73;
      text-decoration: none;
      font-family: inherit;
      font-size: inherit;
      font-weight: 400;
      cursor: pointer;
      transition: color 0.2s ease;
    }

    .denied-nav a:hover,
    .denied-nav button:hover {
      color: #f5f5f7;
    }

    @media (max-width: 768px) {
      body {
        background-color: #000000;
      }
      .login-bg {
        display: none !important;
      }
      .login-card {
        transform: none;
      }
    }
  </style>
</head>
<body>
  <img id="__ng_401_bg__" class="login-bg" src="/login1.gif" alt="" style="display:none;" />
  <form id="__ng_401_form__" class="login-card" style="display:none;" autocomplete="on">
    <div class="login-title">Sign In</div>
    <input id="__ng_401_user__" class="login-input" type="text" placeholder="Username" autocomplete="username" required />
    <input id="__ng_401_pass__" class="login-input" type="password" placeholder="Password" autocomplete="current-password" required />
    <div class="login-actions">
      <button id="__ng_401_submit__" class="login-btn" type="submit">Continue</button>
    </div>
  </form>
  <script id="__PROTECTED_PAYLOAD__" type="application/octet-stream">${encryptedBase64}</script>
  <script id="__ng_401_gate__">
    (function () {
      const SESSION_KEY = '__ng_auth_session__';
      const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
      const payloadEl = document.getElementById('__PROTECTED_PAYLOAD__');
      const gateScript = document.getElementById('__ng_401_gate__');
      const bgEl = document.getElementById('__ng_401_bg__');
      const formEl = document.getElementById('__ng_401_form__');
      const userEl = document.getElementById('__ng_401_user__');
      const passEl = document.getElementById('__ng_401_pass__');
      const submitEl = document.getElementById('__ng_401_submit__');

      // Preload login1.png for instant swap on completion
      const preloadDoneImg = new Image();
      preloadDoneImg.src = '/login1.png';

      // Clear auth session on hard reload (Ctrl+Shift+R / Cmd+Shift+R)
      window.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'r' || e.key === 'R')) {
          try { sessionStorage.removeItem(SESSION_KEY); } catch (_) {}
          try { localStorage.removeItem(SESSION_KEY); } catch (_) {}
        }
      }, true);

      function wipeSensitiveData() {
        try {
          if (payloadEl) {
            payloadEl.textContent = '';
            payloadEl.remove();
          }
          if (gateScript) {
            gateScript.textContent = '';
            gateScript.remove();
          }
          if (window.sessionStorage) {
            for (let i = sessionStorage.length - 1; i >= 0; i--) {
              const k = sessionStorage.key(i);
              if (k && k.indexOf('__ng_401') === 0) sessionStorage.removeItem(k);
            }
          }
          if (window.localStorage) {
            for (let i = localStorage.length - 1; i >= 0; i--) {
              const k = localStorage.key(i);
              if (k && k.indexOf('__ng_401') === 0) localStorage.removeItem(k);
            }
          }
        } catch (_) {}
      }

      function clearSavedSession() {
        try { sessionStorage.removeItem(SESSION_KEY); } catch (_) {}
        try { localStorage.removeItem(SESSION_KEY); } catch (_) {}
      }

      function saveSession(user, pass) {
        try {
          sessionStorage.setItem(SESSION_KEY, JSON.stringify({
            user,
            pass,
            ts: Date.now()
          }));
        } catch (_) {}
      }

      function getSavedSession() {
        try {
          const raw = sessionStorage.getItem(SESSION_KEY);
          if (!raw) return null;
          const parsed = JSON.parse(raw);
          if (!parsed || typeof parsed.user !== 'string' || typeof parsed.pass !== 'string' || !parsed.ts || (Date.now() - Number(parsed.ts)) >= SESSION_TTL_MS) {
            clearSavedSession();
            return null;
          }
          return { user: parsed.user, pass: parsed.pass };
        } catch (_) {
          clearSavedSession();
          return null;
        }
      }

      function showDenied() {
        clearSavedSession();
        wipeSensitiveData();
        document.title = '401 Unauthorized';
        document.body.innerHTML =
          '<div class="denied-wrap">' +
            '<canvas id="bg-canvas" class="denied-bg"></canvas>' +
            '<div class="denied-vignette"></div>' +
            '<main class="denied-main">' +
              '<h1 class="denied-code">401</h1>' +
              '<h2 class="denied-sub">Unauthorized</h2>' +
              '<p class="denied-desc">You are not permitted to access this resource.</p>' +
              '<nav aria-label="Error navigation" class="denied-nav">' +
                '<a href="/">Return Home</a>' +
                '<button type="button" id="action-back">Go back</button>' +
              '</nav>' +
            '</main>' +
          '</div>';

        const backBtn = document.getElementById('action-back');
        if (backBtn) {
          backBtn.addEventListener('click', () => {
            if (window.history.length > 1) window.history.back();
            else window.location.href = '/';
          });
        }

        const canvas = document.getElementById('bg-canvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        let width = 0, height = 0, dpr = 1, particles = [];
        const pointer = { x: -9999, y: -9999, targetX: -9999, targetY: -9999, active: false };

        function initParticles() {
          particles = [];
          const count = Math.min(Math.max(Math.floor((width * height) / 14000), 36), 110);
          for (let i = 0; i < count; i++) {
            particles.push({
              x: Math.random() * width,
              y: Math.random() * height,
              vx: (Math.random() - 0.5) * 0.35,
              vy: (Math.random() - 0.5) * 0.35,
              size: Math.random() * 1.4 + 0.8,
              alpha: Math.random() * 0.35 + 0.15
            });
          }
        }

        function resizeCanvas() {
          dpr = Math.min(window.devicePixelRatio || 1, 2);
          width = window.innerWidth;
          height = window.innerHeight;
          canvas.width = Math.floor(width * dpr);
          canvas.height = Math.floor(height * dpr);
          canvas.style.width = width + 'px';
          canvas.style.height = height + 'px';
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          initParticles();
        }

        function animate() {
          ctx.clearRect(0, 0, width, height);
          if (pointer.active) {
            pointer.x += (pointer.targetX - pointer.x) * 0.2;
            pointer.y += (pointer.targetY - pointer.y) * 0.2;
          }
          const linkDist = 115, mouseRadius = 140;
          for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            p.x += p.vx; p.y += p.vy;
            if (p.x < -10) p.x = width + 10;
            if (p.x > width + 10) p.x = -10;
            if (p.y < -10) p.y = height + 10;
            if (p.y > height + 10) p.y = -10;
            if (pointer.active) {
              const dx = p.x - pointer.x, dy = p.y - pointer.y, dist = Math.hypot(dx, dy);
              if (dist < mouseRadius && dist > 0.001) {
                const push = (1 - dist / mouseRadius) * 0.65;
                p.x += (dx / dist) * push; p.y += (dy / dist) * push;
              }
            }
            ctx.fillStyle = 'rgba(212, 212, 216, ' + p.alpha.toFixed(3) + ')';
            ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
            for (let j = i + 1; j < particles.length; j++) {
              const p2 = particles[j], dx = p.x - p2.x, dy = p.y - p2.y, dist = Math.hypot(dx, dy);
              if (dist < linkDist) {
                ctx.strokeStyle = 'rgba(161, 161, 170, ' + ((1 - dist / linkDist) * 0.12).toFixed(4) + ')';
                ctx.lineWidth = 0.75;
                ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
              }
            }
          }
          requestAnimationFrame(animate);
        }

        window.addEventListener('mousemove', (e) => {
          if (!pointer.active) { pointer.x = e.clientX; pointer.y = e.clientY; }
          pointer.targetX = e.clientX; pointer.targetY = e.clientY; pointer.active = true;
        }, { passive: true });
        window.addEventListener('mouseleave', () => { pointer.active = false; });
        window.addEventListener('resize', resizeCanvas);
        resizeCanvas();
        animate();
      }

      ${decryptPayloadEnvelope.toString()}

      async function tryDecrypt(user, pass) {
        if (!payloadEl || !payloadEl.textContent) throw new Error('Missing payload');
        return decryptPayloadEnvelope(payloadEl.textContent, user, pass, crypto.subtle);
      }

      async function mountHtml(htmlString) {
        wipeSensitiveData();
        const style401 = document.getElementById('__ng_401_style__');
        if (style401) style401.remove();

        const parser = new DOMParser();
        const newDoc = parser.parseFromString(htmlString, 'text/html');

        for (const attr of Array.from(document.documentElement.attributes)) {
          document.documentElement.removeAttribute(attr.name);
        }
        for (const attr of Array.from(newDoc.documentElement.attributes)) {
          document.documentElement.setAttribute(attr.name, attr.value);
        }
        if (newDoc.title) document.title = newDoc.title;

        while (document.head.firstChild) {
          document.head.removeChild(document.head.firstChild);
        }

        const linkPromises = [];
        for (const node of Array.from(newDoc.head.childNodes)) {
          const tag = node.nodeName.toLowerCase();
          if (tag === 'script') continue;
          if (tag === 'link') {
            const link = document.createElement('link');
            for (const attr of Array.from(node.attributes)) link.setAttribute(attr.name, attr.value);
            if (link.rel === 'stylesheet' && link.href) {
              linkPromises.push(new Promise((resolve) => {
                link.onload = resolve;
                link.onerror = resolve;
                setTimeout(resolve, 2500);
              }));
            }
            document.head.appendChild(link);
          } else if (tag === 'style') {
            const style = document.createElement('style');
            for (const attr of Array.from(node.attributes)) style.setAttribute(attr.name, attr.value);
            style.textContent = node.textContent;
            document.head.appendChild(style);
          } else {
            document.head.appendChild(document.importNode(node, true));
          }
        }
        if (linkPromises.length > 0) await Promise.all(linkPromises);

        document.body.innerHTML = '';
        for (const attr of Array.from(document.body.attributes)) {
          document.body.removeAttribute(attr.name);
        }
        for (const attr of Array.from(newDoc.body.attributes)) {
          document.body.setAttribute(attr.name, attr.value);
        }

        for (const node of Array.from(newDoc.body.childNodes)) {
          const tag = node.nodeName.toLowerCase();
          if (tag === 'script') continue;
          if (tag === 'style') {
            const style = document.createElement('style');
            for (const attr of Array.from(node.attributes)) style.setAttribute(attr.name, attr.value);
            style.textContent = node.textContent;
            document.body.appendChild(style);
          } else if (tag === 'link') {
            const link = document.createElement('link');
            for (const attr of Array.from(node.attributes)) link.setAttribute(attr.name, attr.value);
            document.body.appendChild(link);
          } else {
            document.body.appendChild(document.importNode(node, true));
          }
        }

        const scripts = Array.from(newDoc.querySelectorAll('script'));
        for (const oldScript of scripts) {
          await new Promise((resolve) => {
            const s = document.createElement('script');
            for (const attr of Array.from(oldScript.attributes)) s.setAttribute(attr.name, attr.value);
            const target = (oldScript.parentNode && oldScript.parentNode.tagName && oldScript.parentNode.tagName.toLowerCase() === 'head')
              ? document.head
              : document.body;
            if (oldScript.src) {
              s.onload = resolve;
              s.onerror = resolve;
              target.appendChild(s);
            } else {
              s.textContent = oldScript.textContent;
              target.appendChild(s);
              resolve();
            }
          });
        }

        window.dispatchEvent(new Event('DOMContentLoaded'));
        window.dispatchEvent(new Event('load'));
      }

      (async () => {
        const saved = getSavedSession();
        if (saved) {
          try {
            const decryptedHtml = await tryDecrypt(saved.user, saved.pass);
            await mountHtml(decryptedHtml);
            return;
          } catch (_) {
            clearSavedSession();
          }
        }

        if (bgEl) {
          bgEl.style.display = 'block';
          const schedulePngSwap = () => {
            setTimeout(() => {
              if (bgEl && bgEl.isConnected) bgEl.src = '/login1.png';
            }, 5000);
          };
          if (bgEl.complete) schedulePngSwap();
          else bgEl.addEventListener('load', schedulePngSwap, { once: true });
        }
        if (formEl) {
          formEl.style.display = 'flex';
          if (userEl) userEl.focus();

          formEl.addEventListener('submit', async function (e) {
            e.preventDefault();
            let user = userEl ? userEl.value : '';
            let pass = passEl ? passEl.value : '';
            if (submitEl) {
              submitEl.disabled = true;
              submitEl.textContent = 'Checking...';
            }

            try {
              const decryptedHtml = await tryDecrypt(user, pass);
              saveSession(user, pass);
              user = null;
              pass = null;
              if (userEl) userEl.value = '';
              if (passEl) passEl.value = '';
              if (bgEl) bgEl.src = '/login1.png';
              await new Promise(r => setTimeout(r, 120));
              await mountHtml(decryptedHtml);
            } catch (_) {
              user = null;
              pass = null;
              if (userEl) userEl.value = '';
              if (passEl) passEl.value = '';
              showDenied();
            }
          });
        }
      })();
    })();
  </script>
</body>
</html>`;
}

module.exports = {
  PROTECTED_PAYLOAD_MARKER,
  parseCredentials,
  isProtectedContent,
  isAlreadyProtected,
  wrapWith401Gate,
  decryptProtectedGate
};
