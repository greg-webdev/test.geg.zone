import { parseQueryConfig, parseColorConfig, serializeQueryConfig, formatTime, pickNextIndex } from './url-state.js';
import { createSceneRunner } from './scene-runner.js';
import { create2DScenes } from './scenes-2d.js';
import { createWebGLScenes } from './scenes-webgl.js';

let canvas = document.getElementById('c');
const countdownBtn = document.getElementById('countdown-btn');
const settingsPanel = document.getElementById('settings-panel');
const stayToggle = document.getElementById('stay-toggle');
const durationToggle = document.getElementById('duration-toggle');
const nextBtn = document.getElementById('next-btn');
const sceneGrid = document.getElementById('scene-grid');
const lightModeBtn = document.getElementById('light-mode-btn');
const lightFlash = document.getElementById('light-flash');

const sitemapLink = document.getElementById('sitemap-link');
const deleteZone = document.getElementById('delete-zone');
const deleteZoneLabel = document.getElementById('delete-zone-label');
const resetAllBtn = document.getElementById('reset-all-btn');
const colorToggle = document.getElementById('color-toggle');
const colorTypeBtn = document.getElementById('color-type-btn');

// Theme & Palette Management
let isLightMode = false;
let lightConfirmState = 0; // 0: default, 1: "are you sure?", 2: animating/active
let isBackroomsActive = false;
let colorEnabled = false;
let colorType = 'violet';

const COLOR_PRESETS = {
  violet:  [167, 139, 250],
  cyan:    [56,  189, 248],
  emerald: [52,  211, 153],
  rose:    [251, 113, 133],
  amber:   [251, 191, 36],
  crimson: [248, 113, 113],
  rainbow: null
};
const COLOR_KEYS = Object.keys(COLOR_PRESETS);

function hslToRgb(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h * 12) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
}

function resolveColorRgb(type) {
  if (type === 'rainbow') {
    return hslToRgb((performance.now() * 0.00008) % 1, 0.78, isLightMode ? 0.44 : 0.68);
  }
  if (COLOR_PRESETS[type]) return COLOR_PRESETS[type];
  const hexMatch = String(type).match(/^#?([0-9a-f]{6})$/i);
  if (hexMatch) {
    const n = parseInt(hexMatch[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  return COLOR_PRESETS.violet;
}

const LIGHT_PALETTE = Object.freeze({
  bgHex: '#f4f4f5',
  bgFade: 'rgba(244, 244, 245, 0.055)',
  bgVec: Object.freeze([0.957, 0.957, 0.961]),
  midVec: Object.freeze([0.855, 0.855, 0.870]),
  fgVec: Object.freeze([0.640, 0.645, 0.675]),
  rgb: '24, 24, 27',
  rgbSoft: '63, 63, 70',
  alphaScale: 1.15
});
const DARK_PALETTE = Object.freeze({
  bgHex: '#202024',
  bgFade: 'rgba(32, 32, 36, 0.048)',
  bgVec: Object.freeze([0.125, 0.125, 0.141]),
  midVec: Object.freeze([0.235, 0.240, 0.258]),
  fgVec: Object.freeze([0.440, 0.448, 0.480]),
  rgb: '244, 244, 248',
  rgbSoft: '228, 228, 236',
  alphaScale: 1.48
});

function getPalette() {
  const base = (isLightMode && !isBackroomsActive) ? LIGHT_PALETTE : DARK_PALETTE;
  if (!colorEnabled || isBackroomsActive) return base;

  const [r0, g0, b0] = resolveColorRgb(colorType);
  const r = isLightMode ? Math.round(r0 * 0.72) : r0;
  const g = isLightMode ? Math.round(g0 * 0.72) : g0;
  const b = isLightMode ? Math.round(b0 * 0.72) : b0;

  const fgVec = [r / 255, g / 255, b / 255];
  const midVec = [
    base.bgVec[0] + (fgVec[0] - base.bgVec[0]) * 0.42,
    base.bgVec[1] + (fgVec[1] - base.bgVec[1]) * 0.42,
    base.bgVec[2] + (fgVec[2] - base.bgVec[2]) * 0.42
  ];
  const sr = Math.round(r * 0.8 + (isLightMode ? 30 : 220) * 0.2);
  const sg = Math.round(g * 0.8 + (isLightMode ? 30 : 220) * 0.2);
  const sb = Math.round(b * 0.8 + (isLightMode ? 30 : 220) * 0.2);

  return {
    bgHex: base.bgHex,
    bgFade: base.bgFade,
    bgVec: base.bgVec,
    midVec,
    fgVec,
    rgb: `${r}, ${g}, ${b}`,
    rgbSoft: `${sr}, ${sg}, ${sb}`,
    alphaScale: base.alphaScale
  };
}

lightModeBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (isBackroomsActive) return;
  if (isLightMode) {
    isLightMode = false;
    lightConfirmState = 0;
    document.documentElement.classList.remove('light');
    document.documentElement.classList.add('dark');
    lightModeBtn.textContent = 'light mode';
    return;
  }

  if (lightConfirmState === 0) {
    lightConfirmState = 1;
    lightModeBtn.textContent = 'are you sure?';
    return;
  }

  if (lightConfirmState === 1) {
    lightConfirmState = 2;
    lightModeBtn.textContent = 'light mode';
    setTimeout(() => {
      lightFlash.style.transition = 'none';
      lightFlash.style.opacity = '1';
      isLightMode = true;
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
      lightModeBtn.textContent = 'dark mode';

      setTimeout(() => {
        lightFlash.style.transition = 'opacity 4s ease';
        lightFlash.style.opacity = '0';
        lightConfirmState = 0;
      }, 1000);
    }, 500);
  }
});

// Pointer & Click Interaction State for Canvases
const pointer = {
  x: window.innerWidth * 0.5,
  y: window.innerHeight * 0.5,
  vx: 0,
  vy: 0,
  active: false,
  down: false
};
const pulses = [];

function spawnPulse(x, y) {
  pulses.push({ x, y, age: 0, maxAge: 110 });
  if (pulses.length > 8) pulses.shift();
  wakePhysics();
}

window.addEventListener('pointermove', (e) => {
  const nx = e.clientX;
  const ny = e.clientY;
  pointer.vx = nx - pointer.x;
  pointer.vy = ny - pointer.y;
  pointer.x = nx;
  pointer.y = ny;
  pointer.active = true;
  wakePhysics();
}, { passive: true });

window.addEventListener('pointerdown', (e) => {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  pointer.active = true;
  const isUiTarget = Boolean(e.target.closest('button, a, input, select, textarea, .hud-wrapper, .hud-left, .incari-overlay, .draggable-item, nav'));
  if (!isUiTarget) {
    pointer.down = true;
    spawnPulse(e.clientX, e.clientY);
  }
}, { passive: true });

window.addEventListener('pointerup', () => {
  pointer.down = false;
}, { passive: true });

window.addEventListener('pointerleave', () => {
  pointer.active = false;
  pointer.down = false;
});

function createSpringBody(extra = {}) {
  return {
    ...extra,
    currentX: 0,
    currentY: 0,
    targetX: 0,
    targetY: 0,
    tiltX: 0,
    tiltY: 0,
    tiltZ: 0,
    settled: true
  };
}

function resetBody(body, el) {
  body.currentX = 0;
  body.currentY = 0;
  body.targetX = 0;
  body.targetY = 0;
  body.tiltX = 0;
  body.tiltY = 0;
  body.tiltZ = 0;
  body.settled = true;
  el.style.transform = 'translate3d(0px, 0px, 0px)';
}

function stepSpring(body, el, followFactor) {
  const dx = body.targetX - body.currentX;
  const dy = body.targetY - body.currentY;
  const moving =
    Math.abs(dx) > 0.02 ||
    Math.abs(dy) > 0.02 ||
    Math.abs(body.tiltZ) > 0.02 ||
    Math.abs(body.tiltX) > 0.02 ||
    Math.abs(body.tiltY) > 0.02;

  if (!moving) {
    if (!body.settled) {
      body.currentX = body.targetX;
      body.currentY = body.targetY;
      body.tiltZ = 0;
      body.tiltX = 0;
      body.tiltY = 0;
      body.settled = true;
      el.style.transform = `translate3d(${body.currentX}px, ${body.currentY}px, 0px)`;
    }
    return;
  }

  body.settled = false;
  body.currentX += dx * followFactor;
  body.currentY += dy * followFactor;

  const desiredTiltZ = clamp(dx * 0.085, -14, 14);
  const desiredTiltX = clamp(-dy * 0.09, -16, 16);
  const desiredTiltY = clamp(dx * 0.09, -16, 16);

  body.tiltZ += (desiredTiltZ - body.tiltZ) * 0.16;
  body.tiltX += (desiredTiltX - body.tiltX) * 0.16;
  body.tiltY += (desiredTiltY - body.tiltY) * 0.16;

  el.style.transform =
    `translate3d(${body.currentX.toFixed(2)}px, ${body.currentY.toFixed(2)}px, 0px) ` +
    `perspective(650px) rotateX(${body.tiltX.toFixed(2)}deg) rotateY(${body.tiltY.toFixed(2)}deg) rotateZ(${body.tiltZ.toFixed(2)}deg)`;
}

// Sitemap spring-damped center state when everything else is hidden
const sitemapState = createSpringBody();

// Draggable items registry
const draggables = [
  createSpringBody({ id: 'welcome', el: document.getElementById('welcome-heading'), toggleBtn: document.getElementById('welcome-toggle'), label: 'welcome', visible: true }),
  createSpringBody({ id: 'domain', el: document.getElementById('domain-heading'), toggleBtn: document.getElementById('domain-toggle'), label: 'domain', visible: true }),
  createSpringBody({ id: 'desc', el: document.getElementById('desc-heading'), toggleBtn: document.getElementById('desc-toggle'), label: 'desc', visible: true })
];

let activeDragItem = null;
let isArmedForDelete = false;
let dragStartPointerX = 0;
let dragStartPointerY = 0;
let dragStartTargetX = 0;
let dragStartTargetY = 0;
let lastPointerX = 0;

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function computeSitemapTarget() {
  const allGone = draggables.every((d) => !d.visible);
  if (!allGone) {
    sitemapState.targetX = 0;
    sitemapState.targetY = 0;
    sitemapState.settled = false;
    return;
  }

  const rect = sitemapLink.getBoundingClientRect();
  const baseCenterX = rect.left - sitemapState.currentX + rect.width * 0.5;
  const baseCenterY = rect.top - sitemapState.currentY + rect.height * 0.5;

  sitemapState.targetX = window.innerWidth * 0.5 - baseCenterX;
  sitemapState.targetY = window.innerHeight * 0.5 - baseCenterY;
  sitemapState.settled = false;
  wakePhysics();
}

function syncItemsUI() {
  const welcomeItem = draggables[0];
  const allGone = draggables.every((d) => !d.visible);

  sitemapLink.classList.toggle('solo-centered', allGone);
  sitemapLink.classList.toggle('dimmed', !welcomeItem.visible && !allGone);

  for (const item of draggables) {
    item.el.classList.toggle('hidden-item', !item.visible);
    item.toggleBtn.textContent = `${item.label}: ${item.visible ? 'on' : 'off'}`;
    item.toggleBtn.classList.toggle('active', item.visible);
  }

  computeSitemapTarget();
}

let physicsRafId = null;

function wakePhysics() {
  if (physicsRafId === null) {
    physicsRafId = requestAnimationFrame(animateDraggablesPhysics);
  }
}

function animateDraggablesPhysics() {
  physicsRafId = null;

  pointer.vx *= 0.85;
  pointer.vy *= 0.85;
  if (Math.abs(pointer.vx) < 0.05) pointer.vx = 0;
  if (Math.abs(pointer.vy) < 0.05) pointer.vy = 0;

  for (let i = pulses.length - 1; i >= 0; i--) {
    pulses[i].age++;
    if (pulses[i].age >= pulses[i].maxAge) pulses.splice(i, 1);
  }

  for (const item of draggables) {
    if (!item.visible) continue;
    stepSpring(item, item.el, activeDragItem === item ? 0.14 : 0.11);
  }
  stepSpring(sitemapState, sitemapLink, 0.11);

  if (activeDragItem) {
    const rect = activeDragItem.el.getBoundingClientRect();
    const rightEdge = rect.right;
    const vw = window.innerWidth;

    const showZone = lastPointerX > vw * 0.68 || rightEdge > vw * 0.78;
    deleteZone.classList.toggle('visible', showZone);

    const armed = lastPointerX >= vw - 136 || rightEdge >= vw - 72;
    isArmedForDelete = armed;
    deleteZone.classList.toggle('armed', armed);
    activeDragItem.el.classList.toggle('armed-delete', armed);
    deleteZoneLabel.textContent = armed ? 'release to hide' : 'drag here to hide';
  }

  const needsNextFrame =
    Boolean(activeDragItem) ||
    pulses.length > 0 ||
    pointer.vx !== 0 ||
    pointer.vy !== 0 ||
    !sitemapState.settled ||
    draggables.some((d) => d.visible && !d.settled);

  if (needsNextFrame) {
    physicsRafId = requestAnimationFrame(animateDraggablesPhysics);
  }
}

window.addEventListener('resize', computeSitemapTarget);

draggables.forEach((item) => {
  item.el.addEventListener('pointerdown', (e) => {
    if (!item.visible) return;
    if (e.button !== undefined && e.button !== 0) return;

    activeDragItem = item;
    isArmedForDelete = false;
    item.el.classList.add('dragging');

    dragStartPointerX = e.clientX;
    dragStartPointerY = e.clientY;
    lastPointerX = e.clientX;
    dragStartTargetX = item.targetX;
    dragStartTargetY = item.targetY;

    if (e.pointerId !== undefined && item.el.setPointerCapture) {
      try { item.el.setPointerCapture(e.pointerId); } catch (err) {}
    }
    wakePhysics();
  });

  item.toggleBtn.addEventListener('click', () => {
    clearTimeout(item.hideTimer);
    item.el.classList.remove('hiding-item');
    item.visible = !item.visible;
    if (item.visible) resetBody(item, item.el);
    syncItemsUI();
  });
});

window.addEventListener('pointermove', (e) => {
  if (!activeDragItem) return;

  lastPointerX = e.clientX;
  activeDragItem.targetX = dragStartTargetX + (e.clientX - dragStartPointerX);
  activeDragItem.targetY = dragStartTargetY + (e.clientY - dragStartPointerY);
  activeDragItem.settled = false;
}, { passive: true });

function finishDrag() {
  if (!activeDragItem) return;
  const item = activeDragItem;
  activeDragItem = null;
  item.el.classList.remove('dragging', 'armed-delete');
  deleteZone.classList.remove('visible', 'armed');

  if (isArmedForDelete) {
    isArmedForDelete = false;
    item.targetX += 110;
    item.settled = false;
    wakePhysics();
    item.el.classList.add('hiding-item');
    clearTimeout(item.hideTimer);
    item.hideTimer = setTimeout(() => {
      item.el.classList.remove('hiding-item');
      item.visible = false;
      syncItemsUI();
    }, 260);
  }
}

window.addEventListener('pointerup', finishDrag);
window.addEventListener('pointercancel', finishDrag);

resetAllBtn.addEventListener('click', () => {
  for (const item of draggables) {
    clearTimeout(item.hideTimer);
    item.el.classList.remove('hiding-item');
    if (!item.visible) {
      item.visible = true;
      resetBody(item, item.el);
    } else {
      item.targetX = 0;
      item.targetY = 0;
      item.settled = false;
    }
  }
  syncItemsUI();
  wakePhysics();
});

// Welcome StrokeText Animation (native Web Animations API, zero CDN deps)
(function initWelcomeStrokeText() {
  const heading = document.getElementById('welcome-heading');
  const root = document.getElementById('welcome-stroke-root');
  const svg = document.getElementById('welcome-stroke-svg');
  const strokeTextEl = document.getElementById('welcome-stroke-text');
  const fillTextEl = document.getElementById('welcome-fill-text');
  const wipeRectEl = document.getElementById('welcome-wipe-rect');
  if (!heading || !root || !svg || !strokeTextEl || !fillTextEl || !wipeRectEl) return;

  const TEXT = 'Welcome';
  const STROKE_WIDTH = 1.4;
  const DRAW_MS = 1600;
  const FILL_DELAY_MS = 200;
  const STAGGER_MS = 50;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const strokeChars = Array.from(TEXT, (ch) => {
    const ts = document.createElementNS(SVG_NS, 'tspan');
    ts.setAttribute('data-stroke-char', 'true');
    ts.textContent = ch;
    strokeTextEl.appendChild(ts);
    return ts;
  });
  Array.from(TEXT, (ch) => {
    const ts = document.createElementNS(SVG_NS, 'tspan');
    ts.textContent = ch;
    fillTextEl.appendChild(ts);
    return ts;
  });

  let box = null;
  let currentFontSize = 128;
  let introDone = false;
  let redrawing = false;
  let wipeRaf = null;

  function applyFontStyles() {
    const cs = window.getComputedStyle(heading);
    currentFontSize = parseFloat(cs.fontSize) || 128;
    const styleObj = {
      fontFamily: cs.fontFamily,
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      letterSpacing: cs.letterSpacing
    };
    Object.assign(strokeTextEl.style, styleObj);
    Object.assign(fillTextEl.style, styleObj);
  }

  let introRaf = 0;
  let hoverRaf = 0;
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOutQuad = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  function cancelStrokeAnims() {
    cancelAnimationFrame(introRaf);
    cancelAnimationFrame(hoverRaf);
    redrawing = false;
  }

  function playAnimation() {
    cancelStrokeAnims();
    const dash = Math.max(currentFontSize * 7, 200);
    wipeRectEl.setAttribute('x', box.x);
    wipeRectEl.setAttribute('y', box.y);
    wipeRectEl.setAttribute('height', box.height);
    svg.style.visibility = 'visible';

    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      strokeChars.forEach((el) => {
        el.style.strokeDasharray = `${dash}`;
        el.style.strokeDashoffset = '0';
        el.style.strokeOpacity = '1';
      });
      wipeRectEl.setAttribute('width', String(box.width));
      introDone = true;
      return;
    }

    introDone = false;
    wipeRectEl.setAttribute('width', '0');
    strokeChars.forEach((el) => {
      el.style.strokeDasharray = `${dash}`;
      el.style.strokeDashoffset = `${dash}`;
      el.style.strokeOpacity = '1';
    });

    const t0 = performance.now();
    const wipeStartMs = t0 + DRAW_MS + FILL_DELAY_MS;
    const wipeDurationMs = Math.max(400, DRAW_MS * 0.5);
    const totalStrokeEnd = t0 + (strokeChars.length - 1) * STAGGER_MS + DRAW_MS;

    const stepIntro = (now) => {
      for (let idx = 0; idx < strokeChars.length; idx++) {
        const ct = Math.min(1, Math.max(0, (now - (t0 + idx * STAGGER_MS)) / DRAW_MS));
        strokeChars[idx].style.strokeDashoffset = String(dash * (1 - easeOutCubic(ct)));
      }
      const wt = Math.min(1, Math.max(0, (now - wipeStartMs) / wipeDurationMs));
      wipeRectEl.setAttribute('width', String(box.width * easeInOutQuad(wt)));

      if (now < totalStrokeEnd || wt < 1) {
        introRaf = requestAnimationFrame(stepIntro);
      } else {
        introDone = true;
      }
    };
    introRaf = requestAnimationFrame(stepIntro);
  }

  function measure() {
    if (heading.classList.contains('hidden-item')) return;
    applyFontStyles();
    let bbox;
    try {
      bbox = strokeTextEl.getBBox();
    } catch (e) {
      return;
    }
    if (!bbox || !bbox.width) return;

    const pad = Math.max(STROKE_WIDTH, currentFontSize * 0.1);
    const next = {
      x: bbox.x - pad,
      y: bbox.y - pad,
      width: bbox.width + pad * 2,
      height: bbox.height + pad * 2
    };

    if (
      box &&
      Math.abs(box.x - next.x) < 0.5 &&
      Math.abs(box.width - next.width) < 0.5 &&
      Math.abs(box.y - next.y) < 0.5 &&
      Math.abs(box.height - next.height) < 0.5
    ) {
      return;
    }
    box = next;
    svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
    root.style.setProperty('--stroke-text-width', `${box.width}px`);
    playAnimation();
  }

  measure();
  document.fonts?.ready?.then(measure).catch(() => {});
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(measure).observe(heading);

  heading.addEventListener('pointerenter', () => {
    if (!introDone || redrawing || heading.classList.contains('dragging')) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    redrawing = true;
    const dash = Math.max(currentFontSize * 7, 200);
    const hoverDur = DRAW_MS * 0.9;
    const t0 = performance.now();
    const totalHoverEnd = t0 + (strokeChars.length - 1) * STAGGER_MS + hoverDur;

    const stepHover = (now) => {
      for (let idx = 0; idx < strokeChars.length; idx++) {
        const el = strokeChars[idx];
        const ht = Math.min(1, Math.max(0, (now - (t0 + idx * STAGGER_MS)) / hoverDur));
        if (ht < 0.12) {
          el.style.strokeOpacity = String(1 - ht / 0.12);
          el.style.strokeDashoffset = '0';
        } else {
          el.style.strokeOpacity = '1';
          const dt = (ht - 0.12) / 0.88;
          el.style.strokeDashoffset = String(dash * (1 - easeOutCubic(dt)));
        }
      }
      if (now < totalHoverEnd) {
        hoverRaf = requestAnimationFrame(stepHover);
      } else {
        redrawing = false;
      }
    };
    hoverRaf = requestAnimationFrame(stepHover);
  });
})();

// ReactBits-style Text Morph helper + Hero & Menu morph
const morphGlyphs = 'abcdefghijklmnopqrstuvwxyz0123456789';
function scrambleLike(str) {
  return str.replace(/[^\s]/g, () => morphGlyphs[Math.floor(Math.random() * morphGlyphs.length)]);
}

function morphElementText(el, { delay = 0, duration = 0.75, restorePlainText = false } = {}) {
  if (!el) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  if (typeof el.animate !== 'function') return;

  if (el._morphTl) {
    el._morphTl.kill();
    el._morphTl = null;
  }

  const text = el.dataset.morphOrig || el.textContent.replace(/\s+/g, ' ').trim();
  el.dataset.morphOrig = text;
  el.textContent = '';

  const wrap = document.createElement('span');
  wrap.className = 'morph-wrap morphing';

  const ghost = document.createElement('span');
  ghost.className = 'morph-layer morph-layer--ghost';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.textContent = scrambleLike(text);

  const target = document.createElement('span');
  target.className = 'morph-layer';
  target.textContent = text;

  wrap.appendChild(ghost);
  wrap.appendChild(target);
  el.appendChild(wrap);

  const delayMs = delay * 1000;
  const durMs = Math.max(120, duration * 1000);
  let killed = false;

  const ghostAnim = ghost.animate(
    [
      { opacity: 0, filter: 'blur(5px)', transform: 'translateY(4px) scale(0.94)', offset: 0 },
      { opacity: 0.72, filter: 'blur(4px)', transform: 'translateY(0px) scale(1)', offset: 0.28 },
      { opacity: 0, filter: 'blur(12px)', transform: 'translateY(0px) scale(1)', offset: 1 }
    ],
    { duration: durMs, delay: delayMs, easing: 'ease-in-out', fill: 'both' }
  );

  const targetAnim = target.animate(
    [
      { opacity: 0, filter: 'blur(10px)', transform: 'translateY(4px) scale(0.94)' },
      { opacity: 1, filter: 'blur(0px)', transform: 'translateY(0px) scale(1)' }
    ],
    { duration: durMs, delay: delayMs + durMs * 0.15, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' }
  );

  el._morphTl = {
    kill() {
      killed = true;
      ghostAnim.cancel();
      targetAnim.cancel();
    }
  };

  targetAnim.finished.then(() => {
    if (killed) return;
    el._morphTl = null;
    delete el.dataset.morphOrig;
    if (restorePlainText) {
      el.textContent = text;
    } else {
      wrap.classList.remove('morphing');
      ghost.remove();
      targetAnim.cancel();
    }
  }).catch(() => {});
}

(function initHeroTextMorph() {
  const ids = ['domain-heading', 'desc-heading', 'sitemap-link'];
  ids.forEach((id, idx) => {
    morphElementText(document.getElementById(id), {
      delay: 0.22 + idx * 0.16,
      duration: 0.78,
      restorePlainText: false
    });
  });
})();

function morphSettingsMenu() {
  const targets = settingsPanel.querySelectorAll('.panel-row .text-btn, .panel-row > span, .scene-item:not(.hidden-filter)');
  targets.forEach((el, idx) => {
    morphElementText(el, {
      delay: Math.min(idx * 0.012, 0.28),
      duration: 0.42,
      restorePlainText: true
    });
  });
}


// Background Engine & HUD
const runner = createSceneRunner({
  getCanvas: () => canvas,
  setCanvas: (next) => { canvas = next; },
  pointer,
  pulses,
  getPalette
});
const d2Scenes = create2DScenes(runner);
const webglScenes = createWebGLScenes(runner, d2Scenes);

let cycleTimer = null;
let fadeTimer = null;

const durations = [
  { label: '30s',  ms: 30 * 1000 },
  { label: '1m',   ms: 60 * 1000 },
  { label: '1.5m', ms: 90 * 1000 },
  { label: '3m',   ms: 180 * 1000 },
  { label: '5m',   ms: 300 * 1000 }
];
let durationIdx = 2;
let sceneEndTime = 0;

const sceneRegistry = [
  { name: 'arcs',      fn: d2Scenes.sceneTeslaArcs },
  { name: 'aurora',    fn: webglScenes.sceneLiquidAuroraShader },
  { name: 'blackhole', fn: webglScenes.sceneBlackHoleShader },
  { name: 'boids',     fn: d2Scenes.sceneBoidsFlock },
  { name: 'canyon',    fn: d2Scenes.sceneCanyonTerrain },
  { name: 'caustics',  fn: webglScenes.sceneOpticalCausticsShader },
  { name: 'cells',     fn: d2Scenes.sceneCellularMembrane },
  { name: 'chladni',   fn: webglScenes.sceneChladniPlatesShader },
  { name: 'cloth',     fn: d2Scenes.sceneVerletCloth },
  { name: 'cubes',     fn: d2Scenes.sceneIsometricCubeWave },
  { name: 'dither',    fn: webglScenes.sceneBayerDitherShader },
  { name: 'dots',      fn: d2Scenes.sceneDotGridPulse },
  { name: 'flow',      fn: d2Scenes.sceneCurlFlowField },
  { name: 'geodesic',  fn: d2Scenes.sceneGeodesicSphere },
  { name: 'glitch',    fn: d2Scenes.sceneLetterGlitch },
  { name: 'beams',     fn: d2Scenes.sceneBackgroundBeams },
  { name: 'julia',     fn: webglScenes.sceneJuliaFractalShader },
  { name: 'kaleido',   fn: webglScenes.sceneKaleidoscopeShader },
  { name: 'lorenz',    fn: d2Scenes.sceneLorenzAttractor },
  { name: 'moire',     fn: d2Scenes.sceneMoireInterference },
  { name: 'orbit',     fn: d2Scenes.sceneNBodyOrbit },
  { name: 'origami',   fn: d2Scenes.sceneOrigamiMesh },
  { name: 'pendulum',  fn: d2Scenes.scenePendulumWave },
  { name: 'rain',      fn: d2Scenes.sceneMatrixRain },
  { name: 'raymarch',  fn: webglScenes.sceneRaymarchSDFShader },
  { name: 'ribbons',   fn: d2Scenes.sceneInterferenceRibbons },
  { name: 'spiro',     fn: d2Scenes.sceneSpirographHarmonic },
  { name: 'starfield', fn: d2Scenes.sceneDeepStarfield },
  { name: 'threads',   fn: d2Scenes.sceneThreads },
  { name: 'topo',      fn: d2Scenes.sceneTopographicContours },
  { name: 'tunnel',    fn: webglScenes.sceneHyperTunnelShader },
  { name: 'turing',    fn: webglScenes.sceneTuringReactionShader },
  { name: 'voronoi',   fn: webglScenes.sceneVoronoiCrystalShader },
  { name: 'vortex',    fn: webglScenes.sceneVortexSwirlShader }
].sort((a, b) => a.name.localeCompare(b.name));

const config = parseQueryConfig(window.location.search, sceneRegistry.map((s) => s.name));
const colorConfig = parseColorConfig(window.location.search);
colorEnabled = colorConfig.color;
colorType = colorConfig.colorcolor;
let currentIdx = -1;

function syncUrlState() {
  if (isBackroomsActive || currentIdx < 0) return;
  const name = sceneRegistry[currentIdx].name;
  const newQuery = serializeQueryConfig(name, config.stay, colorEnabled, colorType);
  try {
    window.history.replaceState(null, '', window.location.pathname + newQuery);
  } catch (_) {}
}

function updateHud() {
  if (!isBackroomsActive && currentIdx < 0) return;
  const name = isBackroomsActive ? 'backrooms' : sceneRegistry[currentIdx].name;

  if (!stayToggle._morphTl) {
    stayToggle.textContent = `stay: ${config.stay ? 'on' : 'off'}`;
  }
  stayToggle.classList.toggle('active', config.stay);
  if (!durationToggle._morphTl) {
    durationToggle.textContent = `timer: ${durations[durationIdx].label}`;
  }
  if (colorToggle && !colorToggle._morphTl) {
    colorToggle.textContent = `color: ${colorEnabled ? 'on' : 'off'}`;
  }
  if (colorToggle) colorToggle.classList.toggle('active', colorEnabled);
  if (colorTypeBtn && !colorTypeBtn._morphTl) {
    colorTypeBtn.textContent = colorType;
  }
  if (colorTypeBtn) {
    colorTypeBtn.classList.toggle('active', colorEnabled);
    colorTypeBtn.style.opacity = colorEnabled ? '' : '0.45';
  }

  if (config.stay) {
    countdownBtn.textContent = `${name} · stay`;
  } else {
    const remaining = sceneEndTime - Date.now();
    countdownBtn.textContent = `${name} · ${formatTime(remaining)}`;
  }

  const items = sceneGrid.querySelectorAll('.scene-item');
  items.forEach((btn, idx) => {
    btn.classList.toggle('active', idx === currentIdx);
  });
}

function fadeToScene(getIdx, delayMs) {
  clearTimeout(fadeTimer);
  canvas.classList.add('fading');
  fadeTimer = setTimeout(() => {
    fadeTimer = null;
    startScene(getIdx(), true);
  }, delayMs);
}

function scheduleNextTransition() {
  clearTimeout(cycleTimer);
  clearTimeout(fadeTimer);
  fadeTimer = null;
  if (config.stay) {
    updateHud();
    return;
  }

  const durMs = durations[durationIdx].ms;
  sceneEndTime = Date.now() + durMs;
  updateHud();

  cycleTimer = setTimeout(() => {
    fadeToScene(() => pickNextIndex(sceneRegistry.length, currentIdx), 800);
  }, durMs);
}

function startScene(idx, updateUrl = false) {
  clearTimeout(fadeTimer);
  fadeTimer = null;
  isBackroomsActive = false;
  lightModeBtn.disabled = false;
  lightModeBtn.style.opacity = '';
  lightModeBtn.style.pointerEvents = '';
  currentIdx = idx;
  try {
    sessionStorage.setItem('geg_all_bg_idx', String(idx));
  } catch (_) {}

  runner.resetCanvas();
  sceneRegistry[idx].fn();

  if (updateUrl) {
    syncUrlState();
  }
  scheduleNextTransition();
}

function startBackroomsEasterEgg() {
  clearTimeout(fadeTimer);
  fadeTimer = null;
  isBackroomsActive = true;
  isLightMode = false;
  lightConfirmState = 0;
  document.documentElement.classList.remove('light');
  document.documentElement.classList.add('dark');
  lightModeBtn.textContent = 'light mode';
  lightModeBtn.disabled = true;
  lightModeBtn.style.opacity = '0.35';
  lightModeBtn.style.pointerEvents = 'none';

  currentIdx = -1;
  runner.resetCanvas();
  webglScenes.sceneBackroomsWalkShader();
  scheduleNextTransition();
}

// 21st.dev-style Sliding-Pill Command Menu for #scene-grid
const sceneSearch = document.createElement('input');
sceneSearch.type = 'text';
sceneSearch.className = 'scene-search';
sceneSearch.placeholder = 'filter scenes...';
sceneSearch.setAttribute('aria-label', 'Filter background scenes');
sceneGrid.parentNode.insertBefore(sceneSearch, sceneGrid);

const scenePill = document.createElement('div');
scenePill.className = 'scene-pill';
sceneGrid.appendChild(scenePill);

const sceneButtons = [];

function movePillTo(btn) {
  if (!btn || btn.classList.contains('hidden-filter')) {
    scenePill.style.opacity = '0';
    return;
  }
  scenePill.style.opacity = '1';
  scenePill.style.width = `${btn.offsetWidth}px`;
  scenePill.style.height = `${btn.offsetHeight}px`;
  scenePill.style.transform = `translate3d(${btn.offsetLeft}px, ${btn.offsetTop}px, 0)`;
}

sceneRegistry.forEach((scene, idx) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'scene-item';
  btn.textContent = scene.name;
  btn.addEventListener('pointerenter', () => movePillTo(btn));
  btn.addEventListener('focus', () => movePillTo(btn));
  btn.addEventListener('click', () => {
    movePillTo(btn);
    if (idx === currentIdx) return;
    fadeToScene(() => idx, 350);
  });
  sceneGrid.appendChild(btn);
  sceneButtons.push(btn);
});

sceneGrid.addEventListener('pointerleave', () => {
  const activeBtn = currentIdx >= 0 ? sceneButtons[currentIdx] : null;
  movePillTo(activeBtn);
});

sceneSearch.addEventListener('input', () => {
  const q = sceneSearch.value.trim().toLowerCase();
  for (let i = 0; i < sceneButtons.length; i++) {
    const match = !q || sceneRegistry[i].name.includes(q);
    sceneButtons[i].classList.toggle('hidden-filter', !match);
  }
  const activeBtn = currentIdx >= 0 ? sceneButtons[currentIdx] : null;
  movePillTo(activeBtn);
});

countdownBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const isOpen = settingsPanel.classList.toggle('open');
  countdownBtn.classList.toggle('open', isOpen);
  if (isOpen) {
    const activeBtn = currentIdx >= 0 ? sceneButtons[currentIdx] : null;
    requestAnimationFrame(() => {
      movePillTo(activeBtn);
      updateLiquidGlassFilter();
    });
    morphSettingsMenu();
  }
});

settingsPanel.addEventListener('click', (e) => {
  e.stopPropagation();
});

document.addEventListener('click', () => {
  settingsPanel.classList.remove('open');
  countdownBtn.classList.remove('open');
});

stayToggle.addEventListener('click', () => {
  config.stay = !config.stay;
  syncUrlState();
  scheduleNextTransition();
});

durationToggle.addEventListener('click', () => {
  durationIdx = (durationIdx + 1) % durations.length;
  if (config.stay) {
    config.stay = false;
    syncUrlState();
  }
  scheduleNextTransition();
});

nextBtn.addEventListener('click', () => {
  fadeToScene(() => pickNextIndex(sceneRegistry.length, currentIdx), 350);
});

if (colorToggle) {
  colorToggle.addEventListener('click', () => {
    colorEnabled = !colorEnabled;
    syncUrlState();
    updateHud();
  });
}

if (colorTypeBtn) {
  colorTypeBtn.addEventListener('click', () => {
    if (!colorEnabled) {
      colorEnabled = true;
    } else {
      const cur = COLOR_KEYS.indexOf(colorType);
      colorType = COLOR_KEYS[(cur + 1) % COLOR_KEYS.length];
    }
    syncUrlState();
    updateHud();
  });
}

// Bottom-left 20-line sliding section & launch sequence
(function initIncariSection() {
  const openBtn = document.getElementById('incari-open-btn');
  const overlay = document.getElementById('incari-overlay');
  const slicesEl = document.getElementById('incari-slices');
  const statusEl = document.getElementById('incari-status');
  const closeBtn = document.getElementById('incari-close-btn');

  const step1Box = document.getElementById('incari-step1');
  const step2Box = document.getElementById('incari-step2');
  const s1Tag = document.getElementById('incari-s1-tag');
  const s2Tag = document.getElementById('incari-s2-tag');
  const open1Btn = document.getElementById('incari-open-1');
  const ack1Btn = document.getElementById('incari-ack-1');
  const open2Btn = document.getElementById('incari-open-2');
  const ack2Btn = document.getElementById('incari-ack-2');

  if (!openBtn || !overlay || !slicesEl || !closeBtn) return;

  const SLICE_COUNT = 20;
  const URL_1 = 'https://pc.notgreg.space:24454/';
  const URL_2 = 'https://pc.notgreg.space:8081/';
  const RUST_URL = 'https://notgreg.space/encrypted/minecraft/incari/incari/rust?p=g&n=g';
  const slices = [];

  for (let i = 0; i < SLICE_COUNT; i++) {
    const s = document.createElement('div');
    s.className = 'incari-slice';
    slicesEl.appendChild(s);
    slices.push(s);
  }

  let isOpen = false;
  let tab1 = null;
  let tab2 = null;
  let openTimer = null;
  let closeTimer = null;

  function resetStepsState() {
    statusEl.textContent = 'incari · accept both warnings';
    step1Box.classList.remove('done', 'locked');
    step2Box.classList.add('locked');
    step2Box.classList.remove('done');
    s1Tag.textContent = 'pending';
    s2Tag.textContent = 'locked';
    open1Btn.disabled = false;
    ack1Btn.disabled = true;
    open2Btn.disabled = true;
    ack2Btn.disabled = true;
    tab1 = null;
    tab2 = null;
  }

  function openSection() {
    if (isOpen) return;
    isOpen = true;
    clearTimeout(closeTimer);
    resetStepsState();

    for (let i = 0; i < SLICE_COUNT; i++) {
      slices[i].style.transitionDelay = `${(SLICE_COUNT - 1 - i) * 32}ms`;
    }

    overlay.classList.add('active');
    overlay.setAttribute('aria-hidden', 'false');
    void overlay.offsetWidth;
    overlay.classList.add('open');

    openTimer = setTimeout(() => {
      if (!isOpen) return;
      overlay.classList.add('ready');
    }, SLICE_COUNT * 32 + 260);
  }

  function closeSection() {
    if (!isOpen) return;
    isOpen = false;
    clearTimeout(openTimer);
    overlay.classList.remove('ready');

    for (let i = 0; i < SLICE_COUNT; i++) {
      slices[i].style.transitionDelay = `${i * 22}ms`;
    }
    overlay.classList.remove('open');

    closeTimer = setTimeout(() => {
      if (isOpen) return;
      overlay.classList.remove('active');
      overlay.setAttribute('aria-hidden', 'true');
    }, SLICE_COUNT * 22 + 540);
  }

  openBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openSection();
  });

  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    closeSection();
  });

  open1Btn.addEventListener('click', () => {
    tab1 = window.open(URL_1, '_blank');
    s1Tag.textContent = 'opened — accept warning';
    ack1Btn.disabled = false;
  });

  ack1Btn.addEventListener('click', () => {
    try { if (tab1 && !tab1.closed) tab1.close(); } catch (_) {}
    step1Box.classList.add('done');
    s1Tag.textContent = 'accepted';
    open1Btn.disabled = true;
    ack1Btn.disabled = true;

    step2Box.classList.remove('locked');
    s2Tag.textContent = 'pending';
    open2Btn.disabled = false;
  });

  open2Btn.addEventListener('click', () => {
    tab2 = window.open(URL_2, '_blank');
    s2Tag.textContent = 'opened — accept warning';
    ack2Btn.disabled = false;
  });

  ack2Btn.addEventListener('click', () => {
    try { if (tab2 && !tab2.closed) tab2.close(); } catch (_) {}
    step2Box.classList.add('done');
    s2Tag.textContent = 'accepted';
    open2Btn.disabled = true;
    ack2Btn.disabled = true;

    statusEl.textContent = 'incari · launching minecraft...';
    window.open(RUST_URL, '_blank');
  });
})();

// Liquid Glass (real-time WebGL optical refraction, chromatic aberration, fluid lens & specular rim)
let glassEnabled = true;
const glassToggleBtn = document.getElementById('glass-toggle');
const lgCanvas = document.getElementById('lg-glass-canvas');
const bgMainCanvas = document.getElementById('c');

let lgGl = null;
let lgProgram = null;
let lgTex = null;
let lgCropCanvas = null;
let lgCropCtx = null;
let lgUniforms = null;
let lgRaf = 0;
let lgMouse = { x: 0.3, y: 0.2, tx: 0.3, ty: 0.2, energy: 0 };

function initLiquidGlassWebGL() {
  if (!lgCanvas || !bgMainCanvas || lgGl) return Boolean(lgGl);
  const gl = lgCanvas.getContext('webgl', { alpha: true, premultipliedAlpha: false }) ||
             lgCanvas.getContext('experimental-webgl', { alpha: true, premultipliedAlpha: false });
  if (!gl) return false;

  const vsSrc = `
    attribute vec2 a_pos;
    varying vec2 v_uv;
    void main() {
      v_uv = a_pos * 0.5 + 0.5;
      v_uv.y = 1.0 - v_uv.y;
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;
  const fsSrc = `
    precision mediump float;
    uniform sampler2D u_bg;
    uniform vec2 u_res;
    uniform vec2 u_mouse;
    uniform float u_time;
    uniform float u_energy;
    uniform float u_light;
    varying vec2 v_uv;

    float sdRoundRect(vec2 p, vec2 b, float r) {
      vec2 q = abs(p) - b + r;
      return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
    }

    vec3 sampleFrosted(vec2 uv, float spread) {
      vec2 px = spread / u_res;
      vec3 c = texture2D(u_bg, clamp(uv, 0.002, 0.998)).rgb * 0.24;
      c += texture2D(u_bg, clamp(uv + vec2( px.x,  0.0), 0.002, 0.998)).rgb * 0.12;
      c += texture2D(u_bg, clamp(uv + vec2(-px.x,  0.0), 0.002, 0.998)).rgb * 0.12;
      c += texture2D(u_bg, clamp(uv + vec2( 0.0,  px.y), 0.002, 0.998)).rgb * 0.12;
      c += texture2D(u_bg, clamp(uv + vec2( 0.0, -px.y), 0.002, 0.998)).rgb * 0.12;
      c += texture2D(u_bg, clamp(uv + vec2( px.x,  px.y) * 0.7, 0.002, 0.998)).rgb * 0.07;
      c += texture2D(u_bg, clamp(uv + vec2(-px.x,  px.y) * 0.7, 0.002, 0.998)).rgb * 0.07;
      c += texture2D(u_bg, clamp(uv + vec2( px.x, -px.y) * 0.7, 0.002, 0.998)).rgb * 0.07;
      c += texture2D(u_bg, clamp(uv + vec2(-px.x, -px.y) * 0.7, 0.002, 0.998)).rgb * 0.07;
      return c;
    }

    void main() {
      vec2 p = (v_uv - 0.5) * u_res;
      vec2 halfSize = u_res * 0.5;
      float radius = 18.0;
      float dist = sdRoundRect(p, halfSize, radius);
      if (dist > 0.0) discard;

      float depth = -dist;
      float bezel = 38.0;
      float e = 2.0;
      float dx = sdRoundRect(p + vec2(e, 0.0), halfSize, radius) - sdRoundRect(p - vec2(e, 0.0), halfSize, radius);
      float dy = sdRoundRect(p + vec2(0.0, e), halfSize, radius) - sdRoundRect(p - vec2(0.0, e), halfSize, radius);
      vec2 normal = normalize(vec2(dx, dy) + vec2(1e-5));

      float b = clamp(1.0 - depth / bezel, 0.0, 1.0);
      float squircleSlope = pow(b, 1.75);

      // Viscous liquid pointer ripple
      vec2 mDelta = (v_uv - u_mouse) * (u_res / min(u_res.x, u_res.y));
      float mDist = length(mDelta);
      float ripple = sin(mDist * 22.0 - u_time * 5.0) * exp(-mDist * 4.5) * (0.014 + 0.028 * u_energy);
      vec2 mDir = mDist > 1e-4 ? mDelta / mDist : vec2(0.0);

      // Subtle living liquid undulation + strong bezel Snell refraction
      vec2 wave = vec2(sin(v_uv.y * 6.283 + u_time * 1.1), cos(v_uv.x * 6.283 - u_time * 0.9)) * 0.005;
      vec2 refractOffset = -normal * (squircleSlope * 0.145) + mDir * ripple + wave;

      float frost = mix(2.8, 0.9, squircleSlope);
      float r = sampleFrosted(v_uv + refractOffset * 0.82, frost).r;
      float g = sampleFrosted(v_uv + refractOffset * 1.00, frost).g;
      float bl = sampleFrosted(v_uv + refractOffset * 1.18, frost).b;
      vec3 col = vec3(r, g, bl);

      // Saturate slightly like optical glass
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(luma), col, 1.45);

      // Glass tint
      vec3 tint = u_light > 0.5 ? vec3(0.95, 0.97, 1.0) : vec3(0.07, 0.08, 0.11);
      float tintAmt = u_light > 0.5 ? 0.24 : 0.34;
      col = mix(col, tint, tintAmt);

      // Specular rim + cursor sheen
      float rim = pow(clamp(1.0 - depth / 4.5, 0.0, 1.0), 1.6);
      float lightDir = max(0.0, dot(-normal, normalize(vec2(-0.65, -0.75))));
      float fresnel = pow(b, 2.6) * 0.28;
      float sheen = exp(-mDist * 3.2) * (0.14 + 0.12 * u_energy);
      col += vec3(1.0) * (rim * (0.18 + 0.55 * lightDir) + fresnel + sheen);

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  const vs = compile(gl.VERTEX_SHADER, vsSrc);
  const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return false;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'a_pos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  lgCropCanvas = document.createElement('canvas');
  lgCropCtx = lgCropCanvas.getContext('2d');
  lgGl = gl;
  lgProgram = prog;
  lgTex = tex;
  lgUniforms = {
    bg: gl.getUniformLocation(prog, 'u_bg'),
    res: gl.getUniformLocation(prog, 'u_res'),
    mouse: gl.getUniformLocation(prog, 'u_mouse'),
    time: gl.getUniformLocation(prog, 'u_time'),
    energy: gl.getUniformLocation(prog, 'u_energy'),
    light: gl.getUniformLocation(prog, 'u_light')
  };
  settingsPanel.classList.add('lg-webgl-active');
  return true;
}

function renderLiquidGlassFrame(now) {
  if (!glassEnabled || !settingsPanel.classList.contains('open')) {
    lgRaf = 0;
    return;
  }
  lgRaf = requestAnimationFrame(renderLiquidGlassFrame);
  if (!initLiquidGlassWebGL()) return;

  const rect = settingsPanel.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(rect.width * dpr);
  const h = Math.round(rect.height * dpr);
  if (lgCanvas.width !== w || lgCanvas.height !== h) {
    lgCanvas.width = w;
    lgCanvas.height = h;
  }

  const cropW = Math.max(64, Math.round(rect.width));
  const cropH = Math.max(64, Math.round(rect.height));
  if (lgCropCanvas.width !== cropW || lgCropCanvas.height !== cropH) {
    lgCropCanvas.width = cropW;
    lgCropCanvas.height = cropH;
  }

  const vw = window.innerWidth || rect.width;
  const vh = window.innerHeight || rect.height;
  const scaleX = bgMainCanvas.width / vw;
  const scaleY = bgMainCanvas.height / vh;
  const sx = Math.max(0, rect.left * scaleX);
  const sy = Math.max(0, rect.top * scaleY);
  const sw = Math.max(1, Math.min(bgMainCanvas.width - sx, rect.width * scaleX));
  const sh = Math.max(1, Math.min(bgMainCanvas.height - sy, rect.height * scaleY));

  lgCropCtx.clearRect(0, 0, cropW, cropH);
  try {
    lgCropCtx.drawImage(bgMainCanvas, sx, sy, sw, sh, 0, 0, cropW, cropH);
  } catch (_) {}

  lgMouse.x += (lgMouse.tx - lgMouse.x) * 0.14;
  lgMouse.y += (lgMouse.ty - lgMouse.y) * 0.14;
  lgMouse.energy *= 0.92;

  const gl = lgGl;
  gl.viewport(0, 0, w, h);
  gl.useProgram(lgProgram);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, lgTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, lgCropCanvas);
  gl.uniform1i(lgUniforms.bg, 0);
  gl.uniform2f(lgUniforms.res, rect.width, rect.height);
  gl.uniform2f(lgUniforms.mouse, lgMouse.x, lgMouse.y);
  gl.uniform1f(lgUniforms.time, now * 0.001);
  gl.uniform1f(lgUniforms.energy, lgMouse.energy);
  gl.uniform1f(lgUniforms.light, document.documentElement.classList.contains('light') ? 1.0 : 0.0);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

function updateLiquidGlassFilter() {
  if (!glassEnabled || !settingsPanel.classList.contains('open')) return;
  if (!lgRaf) lgRaf = requestAnimationFrame(renderLiquidGlassFrame);
}

settingsPanel.addEventListener('pointermove', (e) => {
  if (!glassEnabled) return;
  const rect = settingsPanel.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
  const distMove = Math.hypot(nx - lgMouse.tx, ny - lgMouse.ty);
  lgMouse.tx = nx;
  lgMouse.ty = ny;
  lgMouse.energy = Math.min(1.5, lgMouse.energy + distMove * 4.5);
  settingsPanel.style.setProperty('--lg-mx', `${(nx * 100).toFixed(1)}%`);
  settingsPanel.style.setProperty('--lg-my', `${(ny * 100).toFixed(1)}%`);
});

if (glassToggleBtn) {
  glassToggleBtn.addEventListener('click', () => {
    glassEnabled = !glassEnabled;
    settingsPanel.classList.toggle('liquid-glass', glassEnabled);
    glassToggleBtn.classList.toggle('active', glassEnabled);
    glassToggleBtn.textContent = glassEnabled ? 'glass: on' : 'glass: off';
    if (glassEnabled) {
      updateLiquidGlassFilter();
    } else if (lgRaf) {
      cancelAnimationFrame(lgRaf);
      lgRaf = 0;
    }
  });
}

window.addEventListener('resize', () => {
  if (settingsPanel.classList.contains('open')) updateLiquidGlassFilter();
});

setInterval(updateHud, 500);

let initialIdx = -1;
if (config.requestedName) {
  initialIdx = sceneRegistry.findIndex((s) => s.name === config.requestedName);
}
if (initialIdx === -1) {
  let lastIdx = -1;
  try {
    lastIdx = parseInt(sessionStorage.getItem('geg_all_bg_idx') || '-1', 10);
  } catch (_) {}
  initialIdx = pickNextIndex(sceneRegistry.length, lastIdx);
}

if (config.requestedName === 'backrooms' || (!config.requestedName && Math.random() < 0.01)) {
  startBackroomsEasterEgg();
} else {
  startScene(initialIdx, Boolean(config.requestedName || config.stay || colorConfig.color));
}
