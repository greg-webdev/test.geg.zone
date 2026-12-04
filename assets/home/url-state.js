export function parseQueryConfig(search, sceneNames) {
  const raw = String(search || '').replace(/^\?/, '');
  const tokens = raw
    .split('&')
    .map((t) => {
      try {
        return decodeURIComponent(t).trim().toLowerCase();
      } catch (_) {
        return t.trim().toLowerCase();
      }
    })
    .filter(Boolean);

  let requestedName = null;
  let stay = false;
  const known = new Set(sceneNames || []);

  for (const token of tokens) {
    if (
      token === '=stay' ||
      token === '?=stay' ||
      token === 'stay' ||
      token === 'stay=1' ||
      token === 'stay=true'
    ) {
      stay = true;
      continue;
    }
    const cleaned = token.replace(/^(scene|bg|anim)?=/, '').replace(/^=/, '');
    if (cleaned === 'backrooms') {
      requestedName = 'backrooms';
    } else if (known.has(cleaned)) {
      requestedName = cleaned;
    }
  }

  return { requestedName, stay };
}

export function serializeQueryConfig(name, stay) {
  return stay ? `?=${name}&stay=1` : `?=${name}`;
}

export function formatTime(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function pickNextIndex(count, excludeIdx, randFn = Math.random) {
  if (count <= 1) return 0;
  let idx = Math.floor(randFn() * count);
  if (idx === excludeIdx) {
    idx = (idx + 1) % count;
  }
  return idx;
}
