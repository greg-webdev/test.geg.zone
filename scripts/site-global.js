// Global Runtime injected into eligible geg.zone HTML pages
(function () {
  const AUTH_SESSION_KEY = '__ng_auth_session__';
  const MAX_VISIT_HISTORY = 150;

  function isHardReloadKeyEvent(e) {
    return Boolean(e && (e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'r' || e.key === 'R'));
  }

  function clearAuthSession(sessionStore, localStore) {
    try { if (sessionStore) sessionStore.removeItem(AUTH_SESSION_KEY); } catch (_) {}
    try { if (localStore) localStore.removeItem(AUTH_SESSION_KEY); } catch (_) {}
  }

  function getClientEnvironment(userAgent) {
    const ua = typeof userAgent === 'string'
      ? userAgent
      : (typeof navigator !== 'undefined' && navigator.userAgent) || '';
    let os = 'Unknown OS';
    let browser = 'Unknown Browser';

    if (ua.indexOf('Android') !== -1) os = 'Android';
    else if (/iPhone|iPad|iPod|like Mac/i.test(ua)) os = 'iOS';
    else if (ua.indexOf('Win') !== -1) os = 'Windows';
    else if (ua.indexOf('Mac') !== -1) os = 'macOS';
    else if (ua.indexOf('Linux') !== -1) os = 'Linux';

    if (ua.indexOf('Firefox') !== -1) browser = 'Mozilla Firefox';
    else if (ua.indexOf('SamsungBrowser') !== -1) browser = 'Samsung Internet';
    else if (ua.indexOf('Opera') !== -1 || ua.indexOf('OPR') !== -1) browser = 'Opera';
    else if (ua.indexOf('Trident') !== -1) browser = 'Internet Explorer';
    else if (ua.indexOf('Edge') !== -1 || ua.indexOf('Edg') !== -1) browser = 'Microsoft Edge';
    else if (ua.indexOf('Chrome') !== -1) browser = 'Google Chrome';
    else if (ua.indexOf('Safari') !== -1) browser = 'Apple Safari';

    return { os, browser };
  }

  function sanitizeIpKey(ip) {
    return String(ip || 'unknown').trim().replace(/[^a-zA-Z0-9_\-\.:]/g, '_');
  }

  function normalizeGeoDetails(raw) {
    const ip = raw.ip;
    return {
      ip,
      type: raw.type || (ip && ip.includes(':') ? 'IPv6' : 'IPv4'),
      continent: raw.continent || '-',
      country: raw.country || '-',
      country_code: raw.country_code || '',
      region: raw.region || '-',
      city: raw.city || '-',
      latitude: raw.latitude || 0,
      longitude: raw.longitude || 0,
      postal: raw.postal || 'N/A',
      calling_code: raw.calling_code || 'N/A',
      connection: {
        asn: raw.asn || 'N/A',
        isp: raw.isp || raw.org || 'N/A',
        org: raw.org || raw.isp || 'N/A',
        domain: raw.domain || 'N/A'
      },
      timezone: {
        id: raw.timezoneId || 'UTC',
        offset: raw.timezoneOffset || 'UTC'
      }
    };
  }

  async function fetchIpDetails(fetchImpl) {
    const doFetch = fetchImpl || fetch;
    const providers = [
      {
        url: 'https://ipwho.is/',
        parse: (j) => j && j.success !== false && normalizeGeoDetails({
          ip: j.ip, type: j.type, continent: j.continent, country: j.country,
          country_code: j.country_code, region: j.region, city: j.city,
          latitude: j.latitude, longitude: j.longitude, postal: j.postal,
          calling_code: j.calling_code ? `+${j.calling_code}` : 'N/A',
          asn: j.connection?.asn ? `AS${j.connection.asn}` : 'N/A',
          isp: j.connection?.isp, org: j.connection?.org, domain: j.connection?.domain,
          timezoneId: j.timezone?.id, timezoneOffset: j.timezone?.utc
        })
      },
      {
        url: 'https://ipapi.co/json/',
        parse: (j) => j && !j.error && normalizeGeoDetails({
          ip: j.ip, type: j.version, continent: j.continent_code, country: j.country_name,
          country_code: j.country_code, region: j.region, city: j.city,
          latitude: j.latitude, longitude: j.longitude, postal: j.postal,
          calling_code: j.country_calling_code, asn: j.asn, isp: j.org, org: j.org,
          timezoneId: j.timezone, timezoneOffset: j.utc_offset
        })
      }
    ];

    for (const provider of providers) {
      try {
        const res = await doFetch(provider.url);
        if (!res.ok) continue;
        const parsed = provider.parse(await res.json());
        if (parsed) return parsed;
      } catch (_) {}
    }

    return null;
  }

  function buildUpdatedVisitHistory(prevData, currentVisit, clientEnv, maxEntries = MAX_VISIT_HISTORY) {
    const prevHistory = Array.isArray(prevData && prevData.visitHistory)
      ? prevData.visitHistory
      : [{
          time: (prevData && prevData.isoTime) || currentVisit.time,
          pageUrl: (prevData && prevData.pageUrl) || '-',
          referrer: (prevData && prevData.referrer) || 'direct',
          browser: (prevData && prevData.browser) || (clientEnv && clientEnv.browser) || 'Unknown Browser',
          os: (prevData && prevData.os) || (clientEnv && clientEnv.os) || 'Unknown OS',
          screen: (prevData && prevData.screenResolution) || '-'
        }];
    return [...prevHistory, currentVisit].slice(-maxEntries);
  }

  function shouldTriggerReload(payload, pageBootTs, { active = false, handledReloadId = null } = {}) {
    if (active || !payload) return false;
    if (!(Number(payload.triggeredAt) > pageBootTs)) return false;
    if (payload.reloadId && payload.reloadId === handledReloadId) return false;
    return true;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      AUTH_SESSION_KEY,
      MAX_VISIT_HISTORY,
      isHardReloadKeyEvent,
      clearAuthSession,
      getClientEnvironment,
      sanitizeIpKey,
      normalizeGeoDetails,
      fetchIpDetails,
      buildUpdatedVisitHistory,
      shouldTriggerReload
    };
    return;
  }

  if (window.__NG_GLOBAL_LOADED__ || window.name === '__ng_admin_preview__') return;
  window.__NG_GLOBAL_LOADED__ = true;

  // Reset protected-content auth session on hard reload (Ctrl+Shift+R / Cmd+Shift+R)
  // and block DevTools / View Source / Save shortcuts
  window.addEventListener('keydown', function (e) {
    if (isHardReloadKeyEvent(e)) {
      clearAuthSession(window.sessionStorage, window.localStorage);
      return;
    }
    const key = String(e.key || '').toLowerCase();
    const isF12 = e.key === 'F12' || e.keyCode === 123;
    const isDevToolsShortcut =
      ((e.ctrlKey || e.metaKey) && e.shiftKey && (key === 'i' || key === 'j' || key === 'c' || key === 'k')) ||
      (e.metaKey && e.altKey && (key === 'i' || key === 'j' || key === 'c')) ||
      ((e.ctrlKey || e.metaKey) && !e.shiftKey && (key === 'u' || key === 's'));
    if (isF12 || isDevToolsShortcut) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      return false;
    }
  }, true);

  window.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    e.stopPropagation();
    return false;
  }, true);

  const PAGE_BOOT_TS = Date.now();
  let reloadCountdownActive = false;
  let handledReloadId = null;

  function forceReloadNow() {
    try {
      window.onbeforeunload = null;
      window.onunload = null;
      window.alert = function () {};
      window.confirm = function () { return true; };
      window.prompt = function () { return null; };
      const origAdd = EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener = function (type, listener, opts) {
        if (type === 'beforeunload' || type === 'unload') return;
        return origAdd.call(this, type, listener, opts);
      };
      // Strip any existing beforeunload listeners by replacing window.onbeforeunload
      Object.defineProperty(window, 'onbeforeunload', {
        configurable: true,
        get: () => null,
        set: () => {}
      });
    } catch (_) {}
    try {
      window.location.reload();
    } catch (_) {
      window.location.href = window.location.href;
    }
  }

  function startReloadCountdown(reloadId) {
    if (reloadCountdownActive || (reloadId && reloadId === handledReloadId)) return;
    reloadCountdownActive = true;
    handledReloadId = reloadId || String(Date.now());

    const overlay = document.createElement('div');
    overlay.id = '__ng_force_reload_overlay__';
    overlay.style.cssText = [
      'position:fixed',
      'top:20px',
      'left:50%',
      'transform:translateX(-50%)',
      'z-index:2147483646',
      'background:rgba(12,12,18,0.92)',
      'backdrop-filter:blur(14px)',
      '-webkit-backdrop-filter:blur(14px)',
      'border:1px solid rgba(255,255,255,0.2)',
      'border-radius:14px',
      'padding:16px 24px',
      'color:#ffffff',
      'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
      'box-shadow:0 20px 50px rgba(0,0,0,0.75)',
      'text-align:center',
      'min-width:300px',
      'max-width:90vw',
      'pointer-events:auto'
    ].join(';');

    const title = document.createElement('div');
    title.style.cssText = 'font-size:14px;font-weight:700;margin-bottom:4px;letter-spacing:0.02em;';
    title.textContent = 'Page Reload Required — Save Your Work!';

    const sub = document.createElement('div');
    sub.style.cssText = 'font-size:12px;color:#cbd5e1;';

    let remaining = 5;
    sub.textContent = `Reloading automatically in ${remaining}s...`;

    overlay.appendChild(title);
    overlay.appendChild(sub);
    (document.body || document.documentElement).appendChild(overlay);

    const timer = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(timer);
        sub.textContent = 'Reloading now...';
        forceReloadNow();
      } else {
        sub.textContent = `Reloading automatically in ${remaining}s...`;
      }
    }, 1000);
  }

  const CAPTCHA_KEY = '__ng_captcha_verified__';
  const CAPTCHA_TTL_MS = 24 * 60 * 60 * 1000;
  let pendingCaptchaState = null;
  let syncCaptchaToFirestore = null;

  function isCaptchaVerified() {
    try {
      const raw = localStorage.getItem(CAPTCHA_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.ts || (Date.now() - Number(parsed.ts)) >= CAPTCHA_TTL_MS) {
        localStorage.removeItem(CAPTCHA_KEY);
        return false;
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function saveCaptchaVerified() {
    try {
      localStorage.setItem(CAPTCHA_KEY, JSON.stringify({ ts: Date.now() }));
    } catch (_) {}
    pendingCaptchaState = 'passed';
    if (typeof syncCaptchaToFirestore === 'function') {
      syncCaptchaToFirestore('passed');
    }
  }

  async function saveCaptchaFailedAndReload() {
    try { localStorage.removeItem(CAPTCHA_KEY); } catch (_) {}
    pendingCaptchaState = 'failed';
    if (typeof syncCaptchaToFirestore === 'function') {
      await Promise.race([
        syncCaptchaToFirestore('failed'),
        new Promise((r) => setTimeout(r, 700))
      ]);
    } else {
      await new Promise((r) => setTimeout(r, 500));
    }
    forceReloadNow();
  }

  if (typeof document !== 'undefined' && !window.__NG_CORNER_LOADER_INIT__) {
    window.__NG_CORNER_LOADER_INIT__ = true;
    const frames = ["\u2596", "\u2598", "\u259D", "\u2597"];
    let idx = 0;
    function ensureCornerLoader() {
      let el = document.getElementById('__ng_corner_loader__');
      if (!el && (document.body || document.documentElement)) {
        el = document.createElement('div');
        el.id = '__ng_corner_loader__';
        el.setAttribute('aria-hidden', 'true');
        el.style.cssText = 'position:fixed;top:14px;right:16px;z-index:2147483647;pointer-events:none;user-select:none;-webkit-user-select:none;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:16px;line-height:1;color:#a1a1aa;';
        el.textContent = frames[idx % frames.length];
        (document.body || document.documentElement).appendChild(el);
      }
      return el;
    }
    ensureCornerLoader();
    setInterval(function () {
      const el = ensureCornerLoader();
      if (el) el.textContent = frames[idx++ % frames.length];
    }, 100);
  }

  if (typeof document !== 'undefined' && !isCaptchaVerified()) {
    document.documentElement.classList.add('__ng_cap_locked__');
    const lockStyle = document.createElement('style');
    lockStyle.id = '__ng_cap_lock_style__';
    lockStyle.textContent = `
      html.__ng_cap_locked__,
      html.__ng_cap_locked__ body {
        margin: 0 !important;
        padding: 0 !important;
        width: 100% !important;
        height: 100% !important;
        overflow: hidden !important;
        background: #09090b !important;
      }
      html.__ng_cap_locked__ body > *:not(#__ng_captcha_overlay__):not(#__ng_corner_loader__) {
        display: none !important;
      }
    `;
    (document.head || document.documentElement).appendChild(lockStyle);
  }

  function unlockCaptchaPage() {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.remove('__ng_cap_locked__');
    const lockStyle = document.getElementById('__ng_cap_lock_style__');
    if (lockStyle) lockStyle.remove();
  }

  function mountSliderCaptcha() {
    if (typeof document === 'undefined') return;
    if (isCaptchaVerified()) {
      unlockCaptchaPage();
      return;
    }
    if (document.getElementById('__ng_captcha_overlay__')) return;

    const TOTAL_STEPS = 5;
    const MAX_MISSES = 5;
    const STEP = 5;

    let step = 0;
    let misses = 0;
    let current = 0;
    let targetVal = 0;
    let active = false;
    let locked = false;

    let smoothPct = 0;
    let velPct = 0;
    let scaleY = 1;
    let velScaleY = 0;
    let rafId = null;
    let lastTs = 0;

    function pickTarget(prev) {
      let next = 0;
      for (let i = 0; i < 16; i++) {
        next = (Math.floor(Math.random() * 16) + 3) * STEP;
        if (Math.abs(next - prev) >= 15) break;
      }
      return next;
    }
    targetVal = pickTarget(-100);

    const style = document.createElement('style');
    style.id = '__ng_captcha_style__';
    style.textContent = `
      #__ng_captcha_overlay__ {
        position: fixed;
        inset: 0;
        z-index: 2147483640;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
        background: #09090b;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Helvetica, Arial, sans-serif;
        color: #fafafa;
        transition: opacity 0.2s ease;
        box-sizing: border-box;
      }
      #__ng_captcha_overlay__ * { box-sizing: border-box; }
      .__ng_rs_wrap__ {
        width: 100%;
        max-width: 360px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .__ng_rs_wrap__.shake {
        animation: __ng_rs_shake__ 0.28s ease both;
      }
      @keyframes __ng_rs_shake__ {
        20%, 60% { transform: translateX(-4px); }
        40%, 80% { transform: translateX(4px); }
      }
      .__ng_rs_head__ {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 14px;
        color: #a1a1aa;
      }
      .__ng_rs_val__ {
        font-variant-numeric: tabular-nums;
        color: #fafafa;
        font-weight: 500;
      }
      .__ng_rs_track__ {
        position: relative;
        display: flex;
        align-items: center;
        height: 40px;
        width: 100%;
        border-radius: 8px;
        background: #18181b;
        overflow: hidden;
        touch-action: none;
        user-select: none;
        -webkit-user-select: none;
        cursor: grab;
      }
      .__ng_rs_track__.dragging { cursor: grabbing; }
      .__ng_rs_fill__ {
        position: absolute;
        top: 0;
        bottom: 0;
        left: 0;
        width: 0%;
        background: rgba(250, 250, 250, 0.15);
        pointer-events: none;
      }
      .__ng_rs_ticks__ {
        position: absolute;
        inset: 0 8px;
        pointer-events: none;
      }
      .__ng_rs_tick__ {
        position: absolute;
        top: 50%;
        width: 4px;
        height: 4px;
        border-radius: 9999px;
        background: rgba(250, 250, 250, 0.25);
        transform: translate(-50%, -50%);
      }
      .__ng_rs_tick__.target {
        width: 6px;
        height: 6px;
        background: #22c55e;
        box-shadow: 0 0 8px rgba(34, 197, 94, 0.8);
      }
      .__ng_rs_thumb__ {
        position: absolute;
        top: 50%;
        left: 0%;
        width: 6px;
        height: 20px;
        border-radius: 2px;
        background: #fafafa;
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.45);
        pointer-events: none;
      }
      .__ng_rs_foot__ {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 12px;
        color: #71717a;
        min-height: 16px;
      }
      .__ng_rs_status__.ok { color: #4ade80; }
      .__ng_rs_status__.err { color: #f87171; }
    `;
    (document.head || document.documentElement).appendChild(style);

    const overlay = document.createElement('div');
    overlay.id = '__ng_captcha_overlay__';
    overlay.innerHTML = `
      <div class="__ng_rs_wrap__" id="__ng_rs_wrap__">
        <div class="__ng_rs_head__">
          <span id="__ng_rs_prompt__">Slide to ${targetVal}</span>
          <span class="__ng_rs_val__" id="__ng_rs_val__">0</span>
        </div>
        <div class="__ng_rs_track__" id="__ng_rs_track__" role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
          <div class="__ng_rs_fill__" id="__ng_rs_fill__"></div>
          <div class="__ng_rs_ticks__" id="__ng_rs_ticks__"></div>
          <div class="__ng_rs_thumb__" id="__ng_rs_thumb__"></div>
        </div>
        <div class="__ng_rs_foot__">
          <span id="__ng_rs_step__">1 / ${TOTAL_STEPS}</span>
          <span class="__ng_rs_status__" id="__ng_rs_status__"></span>
        </div>
      </div>
    `;
    (document.body || document.documentElement).appendChild(overlay);

    const wrapEl = document.getElementById('__ng_rs_wrap__');
    const promptEl = document.getElementById('__ng_rs_prompt__');
    const valEl = document.getElementById('__ng_rs_val__');
    const trackEl = document.getElementById('__ng_rs_track__');
    const fillEl = document.getElementById('__ng_rs_fill__');
    const ticksEl = document.getElementById('__ng_rs_ticks__');
    const thumbEl = document.getElementById('__ng_rs_thumb__');
    const stepEl = document.getElementById('__ng_rs_step__');
    const statusEl = document.getElementById('__ng_rs_status__');

    const tickMap = [];
    for (let v = 0; v <= 100; v += STEP) {
      const dot = document.createElement('span');
      dot.className = '__ng_rs_tick__';
      dot.style.left = `${v}%`;
      ticksEl.appendChild(dot);
      tickMap.push({ v, dot });
    }

    function updateMeta() {
      promptEl.textContent = `Slide to ${targetVal}`;
      valEl.textContent = String(current);
      stepEl.textContent = `${Math.min(step + 1, TOTAL_STEPS)} / ${TOTAL_STEPS}`;
      trackEl.setAttribute('aria-valuenow', String(current));
      for (const item of tickMap) {
        item.dot.classList.toggle('target', item.v === targetVal);
      }
    }

    function tick(ts) {
      if (!lastTs) lastTs = ts;
      const dt = Math.min((ts - lastTs) / 1000, 0.05);
      lastTs = ts;

      const fPos = -700 * (smoothPct - current) - 50 * velPct;
      velPct += (fPos / 0.5) * dt;
      smoothPct += velPct * dt;

      const targetScale = active ? 1.35 : 1;
      const fScale = -500 * (scaleY - targetScale) - 14 * velScaleY;
      velScaleY += (fScale / 0.7) * dt;
      scaleY += velScaleY * dt;

      const clampedPos = Math.max(0, Math.min(100, smoothPct));
      fillEl.style.width = `${clampedPos}%`;
      thumbEl.style.left = `${clampedPos}%`;
      thumbEl.style.transform = `translateX(${-clampedPos}%) translateY(-50%) scaleY(${scaleY})`;

      if (document.body.contains(overlay)) {
        rafId = requestAnimationFrame(tick);
      }
    }

    function valueFromX(clientX) {
      const rect = trackEl.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return Math.max(0, Math.min(100, Math.round((ratio * 100) / STEP) * STEP));
    }

    trackEl.addEventListener('pointerdown', (e) => {
      if (locked) return;
      active = true;
      trackEl.classList.add('dragging');
      try { trackEl.setPointerCapture(e.pointerId); } catch (_) {}
      current = valueFromX(e.clientX);
      updateMeta();
    });

    trackEl.addEventListener('pointermove', (e) => {
      if (!active || locked) return;
      current = valueFromX(e.clientX);
      updateMeta();
    });

    function finishDrag() {
      if (!active || locked) return;
      active = false;
      trackEl.classList.remove('dragging');

      if (current === targetVal) {
        step++;
        if (step >= TOTAL_STEPS) {
          locked = true;
          updateMeta();
          statusEl.className = '__ng_rs_status__ ok';
          statusEl.textContent = 'Verified';
          saveCaptchaVerified();
          unlockCaptchaPage();
          setTimeout(() => {
            overlay.style.opacity = '0';
            overlay.style.pointerEvents = 'none';
            setTimeout(() => {
              if (rafId) cancelAnimationFrame(rafId);
              overlay.remove();
              style.remove();
            }, 220);
          }, 250);
          return;
        }
        statusEl.className = '__ng_rs_status__ ok';
        statusEl.textContent = `${step}/${TOTAL_STEPS}`;
        current = 0;
        targetVal = pickTarget(targetVal);
        updateMeta();
      } else {
        misses++;
        wrapEl.classList.remove('shake');
        void wrapEl.offsetWidth;
        wrapEl.classList.add('shake');
        if (misses >= MAX_MISSES) {
          locked = true;
          statusEl.className = '__ng_rs_status__ err';
          statusEl.textContent = 'Failed — reloading...';
          current = 0;
          updateMeta();
          saveCaptchaFailedAndReload();
          return;
        }
        statusEl.className = '__ng_rs_status__ err';
        statusEl.textContent = `Missed (${MAX_MISSES - misses} left)`;
        current = 0;
        targetVal = pickTarget(targetVal);
        updateMeta();
      }
    }

    trackEl.addEventListener('pointerup', finishDrag);
    trackEl.addEventListener('pointercancel', finishDrag);

    updateMeta();
    rafId = requestAnimationFrame(tick);
  }

  async function boot() {
    try {
      const [
        { initializeApp },
        { getAuth, signInAnonymously },
        { getFirestore, collection, addDoc, doc, getDoc, setDoc, updateDoc, increment, serverTimestamp, onSnapshot, deleteDoc }
      ] = await Promise.all([
        import('https://www.gstatic.com/firebasejs/10.13.0/firebase-app.js'),
        import('https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js'),
        import('https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js')
      ]);

      // 1. IP Logger (iplogger1-b3f9f)
      const ipApp = initializeApp({
        apiKey: 'AIzaSyA0RaDyVNc-ssJUlNfRbW7Stu7N6W1oBJs',
        authDomain: 'iplogger1-b3f9f.firebaseapp.com',
        projectId: 'iplogger1-b3f9f',
        storageBucket: 'iplogger1-b3f9f.firebasestorage.app',
        messagingSenderId: '189281789381',
        appId: '1:189281789381:web:ece4cc3f0d3232da5117ac'
      }, 'notgreg-iplogger');

      const ipAuth = getAuth(ipApp);
      const ipDb = getFirestore(ipApp);

      // 2. Site Control & Remote Draw (marblemultiplayer)
      const ctrlApp = initializeApp({
        apiKey: 'AIzaSyAdCQ-mAfIBcOykXRYIdnz-SG74ATgIwcQ',
        authDomain: 'marblemultiplayer.firebaseapp.com',
        projectId: 'marblemultiplayer',
        storageBucket: 'marblemultiplayer.firebasestorage.app',
        messagingSenderId: '769816358859',
        appId: '1:769816358859:web:82a345e8a8ff12080b904e'
      }, 'notgreg-control');

      const ctrlAuth = getAuth(ctrlApp);
      const ctrlDb = getFirestore(ctrlApp);

      const clientEnv = getClientEnvironment();
      window.__NG_CLIENT_INFO__ = {
        ip: '...',
        country: '',
        city: '',
        browser: clientEnv.browser,
        os: clientEnv.os
      };

      // Run IP logger
      (async () => {
        try {
          const data = await fetchIpDetails();
          if (!data || !data.ip) return;
          window.__NG_CLIENT_INFO__.ip = data.ip;
          window.__NG_CLIENT_INFO__.country = data.country || '';
          window.__NG_CLIENT_INFO__.city = data.city || '';

          if (window.__NG_IP_LOGGED__) return;
          window.__NG_IP_LOGGED__ = true;

          let user = null;
          try {
            const cred = await signInAnonymously(ipAuth);
            user = cred.user;
          } catch (_) {}

          const ipKey = sanitizeIpKey(data.ip);
          const ipDocRef = doc(ipDb, 'iplogs', ipKey);
          const captchaNow = isCaptchaVerified();
          const currentVisit = {
            time: new Date().toISOString(),
            pageUrl: window.location.href,
            referrer: document.referrer || 'direct',
            browser: clientEnv.browser,
            os: clientEnv.os,
            screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
            captchaPassed: captchaNow
          };

          syncCaptchaToFirestore = async function (state) {
            try {
              const passed = state === 'passed' || state === true;
              const failed = state === 'failed';
              await updateDoc(ipDocRef, {
                captchaPassed: passed,
                captchaTag: passed ? 'Passed' : (failed ? 'Failed' : 'Not Passed'),
                ...(passed ? { captchaVerifiedAt: new Date().toISOString() } : {}),
                ...(failed ? { captchaFailedAt: new Date().toISOString() } : {})
              });
            } catch (_) {}
          };

          const existingSnap = await getDoc(ipDocRef);
          const resolvedPassed = pendingCaptchaState === 'passed' || (pendingCaptchaState !== 'failed' && captchaNow);
          const resolvedFailed = pendingCaptchaState === 'failed';
          const resolvedTag = resolvedPassed ? 'Passed' : (resolvedFailed ? 'Failed' : 'Not Passed');
          if (existingSnap.exists()) {
            const prevData = existingSnap.data();
            const updatedHistory = buildUpdatedVisitHistory(prevData, currentVisit, clientEnv);
            try {
              await updateDoc(ipDocRef, {
                visitCount: increment(1),
                lastVisit: serverTimestamp(),
                lastIsoTime: currentVisit.time,
                lastPageUrl: currentVisit.pageUrl,
                lastReferrer: currentVisit.referrer,
                lastBrowser: clientEnv.browser,
                lastOs: clientEnv.os,
                captchaPassed: resolvedPassed,
                captchaTag: resolvedTag,
                ...(resolvedPassed ? { captchaVerifiedAt: new Date().toISOString() } : {}),
                ...(resolvedFailed ? { captchaFailedAt: new Date().toISOString() } : {}),
                visitHistory: updatedHistory
              });
            } catch (_) {
              await addDoc(collection(ipDb, 'iplogs'), {
                ...data,
                ...currentVisit,
                captchaPassed: resolvedPassed,
                captchaTag: resolvedTag,
                createdAt: serverTimestamp(),
                isoTime: currentVisit.time
              });
            }
          } else {
            await setDoc(ipDocRef, {
              uid: user ? user.uid : 'anonymous',
              ip: data.ip || 'Unknown',
              type: data.type || 'IPv4',
              country: data.country || 'Unknown',
              countryCode: data.country_code || 'Unknown',
              region: data.region || 'Unknown',
              city: data.city || 'Unknown',
              postal: data.postal || 'N/A',
              latitude: Number(data.latitude) || 0,
              longitude: Number(data.longitude) || 0,
              continent: data.continent || 'Unknown',
              callingCode: data.calling_code || 'N/A',
              isp: data.connection?.isp || 'Unknown',
              org: data.connection?.org || 'Unknown',
              asn: data.connection?.asn || 'Unknown',
              domain: data.connection?.domain || 'N/A',
              timezone: data.timezone?.id || 'UTC',
              utcOffset: data.timezone?.offset || 'UTC',
              browser: clientEnv.browser,
              os: clientEnv.os,
              userAgent: navigator.userAgent,
              language: navigator.language || 'Unknown',
              screenResolution: currentVisit.screen,
              pageUrl: currentVisit.pageUrl,
              referrer: currentVisit.referrer,
              isoTime: currentVisit.time,
              lastIsoTime: currentVisit.time,
              createdAt: serverTimestamp(),
              lastVisit: serverTimestamp(),
              visitCount: 1,
              captchaPassed: resolvedPassed,
              captchaTag: resolvedTag,
              ...(resolvedPassed ? { captchaVerifiedAt: new Date().toISOString() } : {}),
              ...(resolvedFailed ? { captchaFailedAt: new Date().toISOString() } : {}),
              visitHistory: [currentVisit]
            });
          }
        } catch (_) {}
      })();

      // Sign in anonymously to marblemultiplayer
      try {
        await signInAnonymously(ctrlAuth);
      } catch (_) {}

      // Force Reload checker (every 10 seconds via Firestore - no Storage CORS issues)
      async function checkReloadSignal() {
        if (reloadCountdownActive) return;
        try {
          const snap = await getDoc(doc(ctrlDb, 'site_control', 'force_reload'));
          if (snap.exists()) {
            const payload = snap.data();
            if (shouldTriggerReload(payload, PAGE_BOOT_TS, { active: reloadCountdownActive, handledReloadId })) {
              startReloadCountdown(payload.reloadId);
            }
          }
        } catch (_) {}
      }

      checkReloadSignal();
      setInterval(checkReloadSignal, 10000);

      // Active Screen Presence + Visual-Only Remote Draw Overlay
      let sid = null;
      try { sid = sessionStorage.getItem('__ng_screen_sid__'); } catch (_) {}
      if (!sid) {
        sid = 's_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36);
        try { sessionStorage.setItem('__ng_screen_sid__', sid); } catch (_) {}
      }
      window.__NG_SESSION_ID__ = sid;

      const canvas = document.createElement('canvas');
      canvas.id = '__ng_remote_draw_canvas__';
      canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none !important;z-index:2147483645;background:transparent;display:none;';
      (document.body || document.documentElement).appendChild(canvas);

      let currentDrawItems = [];

      function renderOverlayCanvas() {
        if (!currentDrawItems || currentDrawItems.length === 0) {
          canvas.style.display = 'none';
          return;
        }
        canvas.style.display = 'block';
        const w = window.innerWidth;
        const h = window.innerHeight;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        for (const item of currentDrawItems) {
          if (!item) continue;
          if (item.type === 'stroke' && Array.isArray(item.points) && item.points.length > 0) {
            ctx.beginPath();
            ctx.strokeStyle = item.color || '#ffffff';
            ctx.lineWidth = Number(item.size) || 4;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.moveTo(item.points[0].x * w, item.points[0].y * h);
            for (let i = 1; i < item.points.length; i++) {
              ctx.lineTo(item.points[i].x * w, item.points[i].y * h);
            }
            if (item.points.length === 1) {
              ctx.lineTo(item.points[0].x * w + 0.1, item.points[0].y * h + 0.1);
            }
            ctx.stroke();
          } else if (item.type === 'text' && item.text) {
            const fontSize = Math.max(12, Math.round((Number(item.size) || 24) * (w / 1280)));
            ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
            ctx.fillStyle = item.color || '#ffffff';
            ctx.shadowColor = 'rgba(0,0,0,0.85)';
            ctx.shadowBlur = 6;
            ctx.fillText(String(item.text), (item.x || 0) * w, (item.y || 0) * h);
            ctx.shadowBlur = 0;
          }
        }
      }

      window.addEventListener('resize', renderOverlayCanvas);

      async function sendHeartbeat() {
        try {
          const info = window.__NG_CLIENT_INFO__ || {};
          await setDoc(doc(ctrlDb, 'active_screens', sid), {
            sessionId: sid,
            path: window.location.pathname + window.location.search,
            title: document.title || window.location.pathname,
            width: window.innerWidth,
            height: window.innerHeight,
            ip: info.ip || '...',
            country: info.country || '',
            city: info.city || '',
            browser: info.browser || clientEnv.browser,
            os: info.os || clientEnv.os,
            lastSeen: Date.now(),
            updatedAt: serverTimestamp()
          }, { merge: true });
        } catch (_) {}
      }

      sendHeartbeat();
      setInterval(sendHeartbeat, 10000);

      window.addEventListener('pagehide', () => {
        try { deleteDoc(doc(ctrlDb, 'active_screens', sid)); } catch (_) {}
      });

      try {
        onSnapshot(doc(ctrlDb, 'screen_drawings', sid), (snap) => {
          if (snap.exists()) {
            const d = snap.data();
            currentDrawItems = Array.isArray(d.items) ? d.items : [];
          } else {
            currentDrawItems = [];
          }
          renderOverlayCanvas();
        });
      } catch (_) {}
    } catch (_) {}
  }

  function startAll() {
    mountSliderCaptcha();
    boot();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startAll);
  } else {
    startAll();
  }
})();
