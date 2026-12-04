(function () {
  const SESSION_KEY = '__ng_auth_session__';
  const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

  function clearSavedSession(sessionStore, localStore) {
    try { if (sessionStore) sessionStore.removeItem(SESSION_KEY); } catch (_) {}
    try { if (localStore) localStore.removeItem(SESSION_KEY); } catch (_) {}
  }

  function writeSavedSession(sessionStore, user, pass, now) {
    try {
      if (!sessionStore) return;
      sessionStore.setItem(SESSION_KEY, JSON.stringify({
        user,
        pass,
        ts: typeof now === 'number' ? now : Date.now()
      }));
    } catch (_) {}
  }

  function readSavedSession(sessionStore, localStore, now) {
    const currentNow = typeof now === 'number' ? now : Date.now();
    try {
      if (!sessionStore) return null;
      const raw = sessionStore.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (
        !parsed ||
        typeof parsed.user !== 'string' ||
        typeof parsed.pass !== 'string' ||
        !parsed.ts ||
        (currentNow - Number(parsed.ts)) >= SESSION_TTL_MS
      ) {
        clearSavedSession(sessionStore, localStore);
        return null;
      }
      return { user: parsed.user, pass: parsed.pass };
    } catch (_) {
      clearSavedSession(sessionStore, localStore);
      return null;
    }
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

  function wipeGateElements(payloadNode, gateNode, sessionStore, localStore) {
    try {
      if (payloadNode) {
        payloadNode.textContent = '';
        if (typeof payloadNode.remove === 'function') payloadNode.remove();
      }
      if (gateNode) {
        gateNode.textContent = '';
        if (typeof gateNode.remove === 'function') gateNode.remove();
      }
      for (const store of [sessionStore, localStore]) {
        if (!store) continue;
        for (let i = store.length - 1; i >= 0; i--) {
          const k = store.key(i);
          if (k && k.indexOf('__ng_401') === 0) store.removeItem(k);
        }
      }
    } catch (_) {}
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      SESSION_KEY,
      SESSION_TTL_MS,
      clearSavedSession,
      writeSavedSession,
      readSavedSession,
      decryptPayloadEnvelope,
      wipeGateElements
    };
    return;
  }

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
      clearSavedSession(window.sessionStorage, window.localStorage);
    }
  }, true);

  function wipeSensitiveData() {
    wipeGateElements(payloadEl, gateScript, window.sessionStorage, window.localStorage);
  }

  function showDenied() {
    clearSavedSession(window.sessionStorage, window.localStorage);
    wipeSensitiveData();
    document.title = '401 Unauthorized';
    if (typeof window.renderErrorScreen === 'function') {
      window.renderErrorScreen(document.body, {
        code: '401',
        sub: 'Unauthorized',
        desc: 'You are not permitted to access this resource.'
      });
    } else {
      document.body.textContent = '401 Unauthorized';
    }
  }

  async function tryDecrypt(user, pass) {
    if (!payloadEl || !payloadEl.textContent) throw new Error('Missing payload');
    return decryptPayloadEnvelope(payloadEl.textContent, user, pass, crypto.subtle);
  }

  async function mountHtml(htmlString) {
    wipeSensitiveData();
    const style401 = document.getElementById('__ng_401_style__');
    if (style401) style401.remove();
    const errorStyle401 = document.getElementById('__ng_401_error_style__');
    if (errorStyle401) errorStyle401.remove();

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
    const saved = readSavedSession(window.sessionStorage, window.localStorage);
    if (saved) {
      try {
        const decryptedHtml = await tryDecrypt(saved.user, saved.pass);
        await mountHtml(decryptedHtml);
        return;
      } catch (_) {
        clearSavedSession(window.sessionStorage, window.localStorage);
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
          writeSavedSession(window.sessionStorage, user, pass);
          user = null;
          pass = null;
          if (userEl) userEl.value = '';
          if (passEl) passEl.value = '';
          if (bgEl) bgEl.src = '/login1.png';
          await new Promise((r) => setTimeout(r, 120));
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
