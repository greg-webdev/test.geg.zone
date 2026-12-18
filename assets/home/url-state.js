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

export function parseColorConfig(search) {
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

  let color = false;
  let colorcolor = 'violet';
  for (const token of tokens) {
    if (token === 'color=true' || token === 'color=1' || token === 'color') {
      color = true;
    } else if (token.startsWith('colorcolor=')) {
      const val = token.slice('colorcolor='.length).trim();
      if (val) colorcolor = val;
    }
  }
  return { color, colorcolor };
}

export function serializeQueryConfig(name, stay, color = false, colorcolor = 'violet') {
  let query = stay ? `?=${name}&stay=1` : `?=${name}`;
  if (color) {
    query += `&color=true&colorcolor=${encodeURIComponent(colorcolor || 'violet')}`;
  }
  return query;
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
