const test = require('node:test');
const assert = require('node:assert/strict');
const {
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
} = require('../assets/shared/site-global');

test('getClientEnvironment detects common OS and browser combinations', () => {
  assert.deepEqual(
    getClientEnvironment('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36'),
    { os: 'macOS', browser: 'Google Chrome' }
  );
  assert.deepEqual(
    getClientEnvironment('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/120.0.0.0 Chrome/120.0.0.0 Safari/537.36'),
    { os: 'Windows', browser: 'Microsoft Edge' }
  );
  assert.deepEqual(
    getClientEnvironment('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile Safari/604.1'),
    { os: 'iOS', browser: 'Apple Safari' }
  );
  assert.deepEqual(getClientEnvironment(''), { os: 'Unknown OS', browser: 'Unknown Browser' });
});

test('sanitizeIpKey normalizes empty and unsafe characters', () => {
  assert.equal(sanitizeIpKey(' 192.168.1.1/24 '), '192.168.1.1_24');
  assert.equal(sanitizeIpKey('2001:db8::1'), '2001:db8::1');
  assert.equal(sanitizeIpKey(''), 'unknown');
});

test('fetchIpDetails fails over from ipwho.is to ipapi.co and returns null when all fail', async () => {
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(url);
    if (url.includes('ipwho.is')) {
      return { ok: true, json: async () => ({ success: false }) };
    }
    return {
      ok: true,
      json: async () => ({
        ip: '2001:db8::1',
        country_name: 'Japan',
        country_code: 'JP',
        city: 'Tokyo',
        org: 'Example ISP',
        asn: 'AS64500',
        timezone: 'Asia/Tokyo',
        utc_offset: '+0900'
      })
    };
  };

  const geo = await fetchIpDetails(fakeFetch);
  assert.equal(calls.length, 2);
  assert.equal(geo.ip, '2001:db8::1');
  assert.equal(geo.type, 'IPv6');
  assert.equal(geo.country, 'Japan');
  assert.equal(geo.connection.asn, 'AS64500');

  const failed = await fetchIpDetails(async () => ({ ok: false }));
  assert.equal(failed, null);
});

test('normalizeGeoDetails fills defaults cleanly', () => {
  const normalized = normalizeGeoDetails({ ip: '1.2.3.4' });
  assert.equal(normalized.type, 'IPv4');
  assert.equal(normalized.country, '-');
  assert.equal(normalized.connection.isp, 'N/A');
  assert.equal(normalized.timezone.id, 'UTC');
});

test('buildUpdatedVisitHistory migrates legacy single-visit docs and enforces 150-entry cap', () => {
  const env = { browser: 'Google Chrome', os: 'macOS' };
  const visit = { time: '2026-01-02T00:00:00Z', pageUrl: '/b', referrer: 'direct', browser: 'Google Chrome', os: 'macOS', screen: '1920x1080' };

  const migrated = buildUpdatedVisitHistory({ isoTime: '2026-01-01T00:00:00Z', pageUrl: '/a' }, visit, env);
  assert.equal(migrated.length, 2);
  assert.equal(migrated[0].pageUrl, '/a');
  assert.equal(migrated[1].pageUrl, '/b');

  const fullHistory = Array.from({ length: MAX_VISIT_HISTORY }, (_, i) => ({ pageUrl: `/${i}` }));
  const capped = buildUpdatedVisitHistory({ visitHistory: fullHistory }, visit, env);
  assert.equal(capped.length, MAX_VISIT_HISTORY);
  assert.equal(capped[0].pageUrl, '/1');
  assert.equal(capped[capped.length - 1].pageUrl, '/b');
});

test('shouldTriggerReload gates on boot timestamp, active state, and handledReloadId', () => {
  const bootTs = 1000;
  assert.equal(shouldTriggerReload({ triggeredAt: 900, reloadId: 'r1' }, bootTs), false);
  assert.equal(shouldTriggerReload({ triggeredAt: 1000, reloadId: 'r1' }, bootTs), false);
  assert.equal(shouldTriggerReload({ triggeredAt: 1500, reloadId: 'r1' }, bootTs), true);
  assert.equal(shouldTriggerReload({ triggeredAt: 1500, reloadId: 'r1' }, bootTs, { handledReloadId: 'r1' }), false);
  assert.equal(shouldTriggerReload({ triggeredAt: 1500, reloadId: 'r2' }, bootTs, { active: true }), false);
});

test('isHardReloadKeyEvent and clearAuthSession clear both storage adapters', () => {
  assert.equal(isHardReloadKeyEvent({ ctrlKey: true, shiftKey: true, key: 'R' }), true);
  assert.equal(isHardReloadKeyEvent({ metaKey: true, shiftKey: true, key: 'r' }), true);
  assert.equal(isHardReloadKeyEvent({ ctrlKey: true, shiftKey: false, key: 'r' }), false);

  const removed = [];
  const stubStore = (name) => ({ removeItem: (k) => removed.push(`${name}:${k}`) });
  clearAuthSession(stubStore('session'), stubStore('local'));
  assert.deepEqual(removed, [`session:${AUTH_SESSION_KEY}`, `local:${AUTH_SESSION_KEY}`]);
});
