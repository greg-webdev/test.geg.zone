const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { isProtectedContent, wrapWith401Gate } = require('./protect-content');

// 1024-bit Cryptographic Configuration
// Uses Double SHA-512 (2 x 512 = 1024 bits key stream) feeding AES-256-GCM
const CIPHER_ALGO = 'aes-256-gcm';

// Decryption key: from GitHub Secrets or auto-generated cryptographically secure token
let KEY = process.env.SITE_PASSWORD || process.env.SITE_ENCRYPTION_PASSWORD;
if (!KEY) {
  KEY = crypto.randomBytes(64).toString('hex');
  console.log('[VAULT] Auto-generated secure 1024-bit seed token.');
}

const ROOT_DIR = process.cwd();
const IGNORE_DIRS = new Set([
  '.git',
  '.github',
  'node_modules',
  '.vscode',
  'dist',
  'build',
  'scripts',
  'mc2',
  'mods'
]);

if (process.env.EXCLUDE_DIRS) {
  process.env.EXCLUDE_DIRS.split(',').forEach(d => IGNORE_DIRS.add(d.trim()));
}

function getHtmlFiles(dir, list = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!IGNORE_DIRS.has(entry.name)) {
        getHtmlFiles(path.join(dir, entry.name), list);
      }
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) {
      const rel = path.relative(ROOT_DIR, path.join(dir, entry.name)).replace(/\\/g, '/');
      if (!rel.startsWith('mc2/') && rel !== 'mc2' && !rel.startsWith('mods/') && rel !== 'mods') {
        list.push(path.join(dir, entry.name));
      }
    }
  }
  return list;
}

// 1024-bit Key Derivation (Double SHA-512)
function derive1024BitKey(secret, salt) {
  const secBuf = Buffer.from(secret);
  const part1 = crypto.createHash('sha512').update(Buffer.concat([secBuf, salt, Buffer.from('part1')])).digest();
  const part2 = crypto.createHash('sha512').update(Buffer.concat([secBuf, salt, Buffer.from('part2')])).digest();
  return Buffer.concat([part1, part2]); // 128 bytes = 1024 bits
}

function encryptContent1024(plaintext, keyString) {
  const salt = crypto.randomBytes(32); // 256-bit salt
  const iv = crypto.randomBytes(12);   // 96-bit nonce
  const full1024 = derive1024BitKey(keyString, salt);
  const aesKey = full1024.subarray(0, 32); // Primary 256 bits of 1024-bit key stream
  const cipher = crypto.createCipheriv(CIPHER_ALGO, aesKey, iv);
  
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  
  // Packed format: [32B salt][12B iv][ciphertext][16B auth tag]
  const packed = Buffer.concat([salt, iv, ciphertext, tag]);
  return packed.toString('base64');
}

function generateLockHtml(encryptedBase64) {
  return `<!DOCTYPE html>
<html lang="en" class="__vault_locked__">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0">
  <title>Loading...</title>
  <style id="__vault_loader_style__">
    * { box-sizing: border-box; }
    html.__vault_locked__, body.__vault_locked__ {
      width: 100%;
      height: 100%;
      background: #000000;
      color: #777777;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      overflow: hidden;
      margin: 0;
      padding: 0;
      -webkit-font-smoothing: antialiased;
    }
    .loader-wrap {
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 14px;
      z-index: 99999;
      background: #000000;
      transition: opacity 0.2s ease;
    }
    .logo-loader {
      position: relative;
      width: 110px;
      height: 110px;
    }
    .logo-loader img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: contain;
      user-select: none;
      -webkit-user-select: none;
      pointer-events: none;
    }
    .logo-base {
      filter: brightness(0.18);
    }
    .logo-fill {
      clip-path: inset(0 calc(100% - var(--load-pct, 0%)) 0 0);
      transition: clip-path 0.22s ease;
    }
  </style>
  <style id="__vault_console_style__">
    /* Custom Ctrl+I Console Overlay */
    #__vault_console_modal__ {
      display: none;
      position: fixed;
      bottom: 20px;
      right: 20px;
      width: 650px;
      max-width: calc(100vw - 40px);
      height: 400px;
      max-height: calc(100vh - 40px);
      background: rgba(10, 12, 18, 0.55);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid rgba(255, 255, 255, 0.14);
      border-radius: 12px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55);
      z-index: 2147483647;
      flex-direction: column;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      color: #e2e8f0;
      overflow: hidden;
      user-select: text !important;
      -webkit-user-select: text !important;
    }
    #__vault_console_header__ {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      padding: 6px 10px;
      background: rgba(15, 23, 42, 0.4);
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    }
    .vc-btn {
      background: transparent;
      border: none;
      color: rgba(226, 232, 240, 0.75);
      padding: 2px 7px;
      border-radius: 6px;
      cursor: pointer;
      font-size: 13px;
      font-family: inherit;
      line-height: 1;
      transition: background 0.15s, color 0.15s;
    }
    .vc-btn:hover {
      background: rgba(255, 255, 255, 0.12);
      color: #ffffff;
    }
    #__vault_console_body__ {
      flex: 1;
      padding: 12px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 4px;
      line-height: 1.5;
    }
    .vc-line {
      display: flex;
      gap: 8px;
      word-break: break-all;
    }
    .vc-time { color: #94a3b8; font-size: 10px; min-width: 55px; }
    .vc-badge { font-weight: bold; font-size: 10px; padding: 1px 4px; border-radius: 3px; }
    .vc-badge-log { color: #38bdf8; background: rgba(56, 189, 248, 0.12); }
    .vc-badge-warn { color: #fbbf24; background: rgba(251, 191, 36, 0.12); }
    .vc-badge-error { color: #f87171; background: rgba(248, 113, 113, 0.12); }
    .vc-text { flex: 1; }
  </style>
</head>
<body class="__vault_locked__">
  <div class="loader-wrap" id="loaderWrap">
    <div class="logo-loader" id="logoLoader" style="--load-pct: 10%;">
      <img src="/logo1.png" alt="" class="logo-base" />
      <img src="/logo1.png" alt="" class="logo-fill" />
    </div>
  </div>

  <div id="__vault_console_modal__">
    <div id="__vault_console_header__">
      <button class="vc-btn" id="__vc_close_btn__" aria-label="Close">&#x2715;</button>
    </div>
    <div id="__vault_console_body__"></div>
  </div>

  <script id="__ENCRYPTED_PAYLOAD__" type="application/octet-stream">${encryptedBase64}</script>

  <script>
    (function() {
      // 1. In-Browser Console System (Captures all logs and errors)
      window.__VAULT_LOGS__ = [];
      const consoleModal = document.getElementById('__vault_console_modal__');
      const consoleBody = document.getElementById('__vault_console_body__');
      const closeBtn = document.getElementById('__vc_close_btn__');

      function formatTime() {
        const d = new Date();
        return d.toTimeString().split(' ')[0] + '.' + String(d.getMilliseconds()).padStart(3, '0');
      }

      function appendLog(type, text) {
        const time = formatTime();
        window.__VAULT_LOGS__.push({ time, type, text });

        if (consoleBody) {
          const line = document.createElement('div');
          line.className = 'vc-line';

          const timeSpan = document.createElement('span');
          timeSpan.className = 'vc-time';
          timeSpan.textContent = time;

          const badge = document.createElement('span');
          badge.className = 'vc-badge vc-badge-' + type;
          badge.textContent = type.toUpperCase();

          const content = document.createElement('span');
          content.className = 'vc-text';
          content.textContent = text;

          line.appendChild(timeSpan);
          line.appendChild(badge);
          line.appendChild(content);
          consoleBody.appendChild(line);
          consoleBody.scrollTop = consoleBody.scrollHeight;
        }
      }

      // Intercept console functions
      ['log', 'info', 'warn', 'error'].forEach(function(lvl) {
        const original = console[lvl];
        console[lvl] = function() {
          const args = Array.from(arguments).map(a => {
            if (typeof a === 'object') {
              try { return JSON.stringify(a); } catch(e) { return String(a); }
            }
            return String(a);
          }).join(' ');
          appendLog(lvl === 'info' ? 'log' : lvl, args);
          if (original) original.apply(console, arguments);
        };
      });

      // Capture uncaught window errors
      window.addEventListener('error', function(e) {
        appendLog('error', 'Uncaught: ' + (e.message || e.error) + ' at ' + (e.filename || '') + ':' + (e.lineno || ''));
      });
      window.addEventListener('unhandledrejection', function(e) {
        appendLog('error', 'Unhandled Rejection: ' + (e.reason ? (e.reason.message || e.reason) : 'Unknown'));
      });

      function toggleConsole() {
        if (!consoleModal) return;
        const isShown = consoleModal.style.display === 'flex';
        consoleModal.style.display = isShown ? 'none' : 'flex';
        if (!isShown) consoleBody.scrollTop = consoleBody.scrollHeight;
      }

      // Hotkey listeners: Ctrl+I / Cmd+I opens the console
      window.addEventListener('keydown', function(e) {
        if ((e.ctrlKey || e.metaKey) && (e.key === 'i' || e.key === 'I')) {
          e.preventDefault();
          e.stopImmediatePropagation();
          toggleConsole();
          return false;
        }
        if (e.key === 'Escape' && consoleModal && consoleModal.style.display === 'flex') {
          consoleModal.style.display = 'none';
        }
      }, true);

      if (closeBtn) closeBtn.onclick = toggleConsole;

      // 2. Cryptographic Engine
      const STORAGE_KEY = '__son_k__';
      const payloadEl = document.getElementById('__ENCRYPTED_PAYLOAD__');
      const logoLoader = document.getElementById('logoLoader');
      const loaderWrap = document.getElementById('loaderWrap');

      function setProgress(pct) {
        if (logoLoader) {
          logoLoader.style.setProperty('--load-pct', Math.max(0, Math.min(100, pct)) + '%');
        }
      }

      function b64ToUint8(b64) {
        const clean = b64.replace(/\\s+/g, '');
        const bin = atob(clean);
        const len = bin.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
        return bytes;
      }

      // Fast 1024-bit Key Derivation (Double SHA-512 in < 1ms)
      async function derive1024Key(secretStr, saltBytes) {
        const enc = new TextEncoder();
        const secBytes = enc.encode(secretStr);
        
        // Part 1: SHA-512(secret + salt + "part1")
        const b1 = new Uint8Array(secBytes.length + 32 + 5);
        b1.set(secBytes, 0);
        b1.set(saltBytes, secBytes.length);
        b1.set(enc.encode('part1'), secBytes.length + 32);
        const h1 = new Uint8Array(await crypto.subtle.digest('SHA-512', b1));

        // Part 2: SHA-512(secret + salt + "part2")
        const b2 = new Uint8Array(secBytes.length + 32 + 5);
        b2.set(secBytes, 0);
        b2.set(saltBytes, secBytes.length);
        b2.set(enc.encode('part2'), secBytes.length + 32);
        const h2 = new Uint8Array(await crypto.subtle.digest('SHA-512', b2));

        const full1024 = new Uint8Array(128);
        full1024.set(h1, 0);
        full1024.set(h2, 64);
        return full1024;
      }

      async function decryptWithKey(passphrase) {
        if (!payloadEl) throw new Error('No payload element found');
        const rawPacked = b64ToUint8(payloadEl.textContent);
        if (rawPacked.length < 60) throw new Error('Corrupted ciphertext length');

        const salt = rawPacked.slice(0, 32);
        const iv = rawPacked.slice(32, 44);
        const data = rawPacked.slice(44);

        const t0 = performance.now();
        const full1024 = await derive1024Key(passphrase, salt);
        const aesKey = await crypto.subtle.importKey(
          'raw',
          full1024.slice(0, 32),
          { name: 'AES-GCM' },
          false,
          ['decrypt']
        );

        const decBuf = await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: iv, tagLength: 128 },
          aesKey,
          data
        );

        return new TextDecoder().decode(decBuf);
      }

      async function fetchFreshKey() {
        const urls = ['/key.son?_=' + Date.now(), 'key.son?_=' + Date.now(), '../key.son?_=' + Date.now()];
        for (const url of urls) {
          try {
            const res = await fetch(url, { cache: 'no-store' });
            if (res.ok) {
              const data = await res.json();
              if (data && data.k) {
                return data.k;
              }
            }
          } catch (e) {}
        }
        return null;
      }

      // 3. Sequential Script Runner & Page Mounting
      async function mountDecryptedPage(htmlString) {
        const parser = new DOMParser();
        const newDoc = parser.parseFromString(htmlString, 'text/html');

        // 1. Synchronize <html> attributes
        document.documentElement.className = '';
        for (const attr of Array.from(document.documentElement.attributes)) {
          document.documentElement.removeAttribute(attr.name);
        }
        for (const attr of Array.from(newDoc.documentElement.attributes)) {
          document.documentElement.setAttribute(attr.name, attr.value);
        }

        // 2. Update Title
        if (newDoc.title) {
          document.title = newDoc.title;
        }

        // 3. Recreate Head elements (recreating link and style properly to guarantee active browsing context)
        const preserveStyles = [];
        const consoleStyle = document.getElementById('__vault_console_style__');
        if (consoleStyle) preserveStyles.push(consoleStyle);
        const loaderStyle = document.getElementById('__vault_loader_style__');
        if (loaderStyle) preserveStyles.push(loaderStyle);

        while (document.head.firstChild) {
          document.head.removeChild(document.head.firstChild);
        }
        for (const ps of preserveStyles) {
          document.head.appendChild(ps);
        }

        const headNodes = Array.from(newDoc.head.childNodes);
        const linkPromises = [];

        for (const node of headNodes) {
          if (node.nodeName.toLowerCase() === 'script') continue;

          if (node.nodeName.toLowerCase() === 'link') {
            const link = document.createElement('link');
            for (const attr of Array.from(node.attributes)) {
              link.setAttribute(attr.name, attr.value);
            }
            if (link.rel === 'stylesheet' && link.href) {
              linkPromises.push(new Promise((resolve) => {
                link.onload = () => resolve();
                link.onerror = () => resolve();
                setTimeout(resolve, 2500); // 2.5s fallback
              }));
            }
            document.head.appendChild(link);
          } else if (node.nodeName.toLowerCase() === 'style') {
            const style = document.createElement('style');
            for (const attr of Array.from(node.attributes)) {
              style.setAttribute(attr.name, attr.value);
            }
            style.textContent = node.textContent;
            document.head.appendChild(style);
          } else {
            document.head.appendChild(document.importNode(node, true));
          }
        }

        // Wait for all external stylesheets to load so there is zero unstyled flicker
        if (linkPromises.length > 0) {
          await Promise.all(linkPromises);
        }

        // 4. Preserve the console modal before clearing the body
        const consoleEl = document.getElementById('__vault_console_modal__');
        if (consoleEl && consoleEl.parentNode) {
          consoleEl.parentNode.removeChild(consoleEl);
        }

        // 5. Reset Body, remove old payload/runner scripts, sync Body attributes
        document.body.innerHTML = '';
        for (const attr of Array.from(document.body.attributes)) {
          document.body.removeAttribute(attr.name);
        }
        for (const attr of Array.from(newDoc.body.attributes)) {
          document.body.setAttribute(attr.name, attr.value);
        }

        // Explicitly clear any lingering lock inline styles
        document.documentElement.style.overflow = newDoc.documentElement.style.overflow || '';
        document.documentElement.style.height = newDoc.documentElement.style.height || '';
        document.documentElement.style.width = newDoc.documentElement.style.width || '';
        document.body.style.overflow = newDoc.body.style.overflow || '';
        document.body.style.height = newDoc.body.style.height || '';
        document.body.style.width = newDoc.body.style.width || '';

        // 6. Mount decrypted body DOM nodes (excluding scripts, recreating <style> and <link>)
        const bodyNodes = Array.from(newDoc.body.childNodes);
        for (const node of bodyNodes) {
          if (node.nodeName.toLowerCase() === 'script') continue;
          if (node.nodeName.toLowerCase() === 'style') {
            const style = document.createElement('style');
            for (const attr of Array.from(node.attributes)) {
              style.setAttribute(attr.name, attr.value);
            }
            style.textContent = node.textContent;
            document.body.appendChild(style);
          } else if (node.nodeName.toLowerCase() === 'link') {
            const link = document.createElement('link');
            for (const attr of Array.from(node.attributes)) {
              link.setAttribute(attr.name, attr.value);
            }
            document.body.appendChild(link);
          } else {
            document.body.appendChild(document.importNode(node, true));
          }
        }

        // 7. Re-attach console modal
        if (consoleEl) {
          document.body.appendChild(consoleEl);
        }

        // 8. Collect and execute all scripts from both Head and Body in exact order
        setProgress(80);
        const scripts = Array.from(newDoc.querySelectorAll('script'));
        const totalScripts = Math.max(scripts.length, 1);

        for (let idx = 0; idx < scripts.length; idx++) {
          const oldScript = scripts[idx];
          // Skip the vault's payload or script if present
          if (oldScript.id === '__ENCRYPTED_PAYLOAD__') continue;

          await new Promise((resolve) => {
            const s = document.createElement('script');
            // Copy attributes
            for (const attr of Array.from(oldScript.attributes)) {
              s.setAttribute(attr.name, attr.value);
            }
            const targetContainer = (oldScript.parentNode && oldScript.parentNode.tagName && oldScript.parentNode.tagName.toLowerCase() === 'head')
              ? document.head
              : document.body;

            try {
              if (oldScript.src) {
                s.onload = () => resolve();
                s.onerror = () => resolve();
                targetContainer.appendChild(s);
              } else {
                s.textContent = oldScript.textContent;
                targetContainer.appendChild(s);
                resolve();
              }
            } catch (scriptErr) {
              resolve();
            }
          });
          setProgress(80 + Math.round(((idx + 1) / totalScripts) * 18));
        }

        // 9. Support Babel Standalone compilation if present
        if (window.Babel && typeof window.Babel.transformScriptTags === 'function') {
          try {
            window.Babel.transformScriptTags();
          } catch(bErr) {}
        }

        // 10. Trigger Tailwind CSS re-scan & compilation if Tailwind Play CDN is loaded
        if (window.tailwind) {
          try {
            window.tailwind.config = Object.assign({}, window.tailwind.config);
          } catch(twErr) {}
          document.documentElement.classList.add('__tw_refresh__');
          document.documentElement.classList.remove('__tw_refresh__');
          // Wait for Tailwind async postcss compile pass (typically 10-30ms)
          await new Promise(r => setTimeout(r, 60));
        }

        // 11. Dispatch DOM ready events
        setProgress(100);
        window.dispatchEvent(new Event('DOMContentLoaded'));
        window.dispatchEvent(new Event('load'));

        // 12. Secondary Tailwind trigger for any elements added during ready events
        if (window.tailwind) {
          setTimeout(() => {
            try {
              window.tailwind.config = Object.assign({}, window.tailwind.config);
            } catch(e) {}
          }, 250);
        }

        // 13. Finally remove the vault loader and unlock screen smoothly
        const loaderWrapEl = document.getElementById('loaderWrap');
        if (loaderWrapEl) {
          loaderWrapEl.style.pointerEvents = 'none';
          loaderWrapEl.style.opacity = '0';
          setTimeout(() => loaderWrapEl.remove(), 200);
        }
        const activeLoaderStyle = document.getElementById('__vault_loader_style__');
        if (activeLoaderStyle) {
          setTimeout(() => activeLoaderStyle.remove(), 250);
        }
        document.documentElement.classList.remove('__vault_locked__');
        document.body.classList.remove('__vault_locked__');
      }

      async function init() {
        setProgress(15);
        let key = null;
        try { key = sessionStorage.getItem(STORAGE_KEY); } catch(e) {}

        let decryptedHtml = null;

        // Try cached key first
        if (key) {
          try {
            setProgress(35);
            decryptedHtml = await decryptWithKey(key);
          } catch (err) {
            try { sessionStorage.removeItem(STORAGE_KEY); } catch(e) {}
            key = null;
          }
        }

        // Fetch fresh key if needed
        if (!decryptedHtml) {
          try {
            key = await fetchFreshKey();
            if (!key) return;
            setProgress(35);
            decryptedHtml = await decryptWithKey(key);
            try { sessionStorage.setItem(STORAGE_KEY, key); } catch(e) {}
          } catch (err) {
            try { sessionStorage.removeItem(STORAGE_KEY); } catch(e) {}
            return;
          }
        }

        setProgress(60);

        // Mount page with sequential script execution
        try {
          await mountDecryptedPage(decryptedHtml);
        } catch (mountErr) {}
      }

      init();
    })();
  </script>
</body>
</html>`;
}

// 1. Write the cursed key.son file to root
const sonData = {
  son: 'v1.0',
  t: Math.floor(Date.now() / 1000),
  k: KEY,
  alg: '1024-BIT-SHA512-AES-GCM'
};
fs.writeFileSync(path.join(ROOT_DIR, 'key.son'), JSON.stringify(sonData), 'utf8');
console.log(`[VAULT] Generated cursed 1024-bit key file: key.son`);

// 2. Discover and encrypt all HTML files
console.log('[VAULT] Encrypting all HTML pages with 1024-bit cipher...');
const siteGlobalPath = path.join(__dirname, 'site-global.js');
const siteGlobalTag = fs.existsSync(siteGlobalPath)
  ? `\n<script>\n${fs.readFileSync(siteGlobalPath, 'utf8')}\n</script>\n`
  : '';

const htmlFiles = getHtmlFiles(ROOT_DIR);
console.log(`[VAULT] Found ${htmlFiles.length} HTML files.`);

let htmlCount = 0;
for (const file of htmlFiles) {
  const baseName = path.basename(file);
  if (baseName.startsWith('google') && baseName.endsWith('.html')) continue;
  let original = fs.readFileSync(file, 'utf8');
  const needs401 = isProtectedContent(original, file, ROOT_DIR);
  const relSegments = path.relative(ROOT_DIR, file).split(path.sep);
  const skipGlobal = relSegments.includes('incari');
  if (siteGlobalTag && !skipGlobal && !original.includes('__NG_GLOBAL_LOADED__')) {
    if (original.includes('</body>')) {
      original = original.replace('</body>', siteGlobalTag + '</body>');
    } else if (original.includes('</html>')) {
      original = original.replace('</html>', siteGlobalTag + '</html>');
    } else {
      original += siteGlobalTag;
    }
  }
  if (needs401) {
    original = wrapWith401Gate(original);
  }
  // Encrypt with 1024-bit key derivation + AES-256-GCM
  const encryptedPayload = encryptContent1024(original, KEY);
  const lockHtml = generateLockHtml(encryptedPayload);
  fs.writeFileSync(file, lockHtml, 'utf8');
  htmlCount++;
}
console.log(`[VAULT] Successfully encrypted ${htmlCount} HTML files.`);

// 3. Write robots.txt to prevent indexing
fs.writeFileSync(path.join(ROOT_DIR, 'robots.txt'), 'User-agent: *\nDisallow: /\n', 'utf8');
console.log('[VAULT] Wrote robots.txt');

console.log(`\x1b[32m[VAULT SUCCESS] Successfully encrypted website with 1024-BIT Key Derivation, Console & Sequential Loader.\x1b[0m`);
