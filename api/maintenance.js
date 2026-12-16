import crypto from 'node:crypto';
import { dbGet, dbSet, dbDel } from './_lib/fb.js';
import { clientIp } from './_lib/core.js';

const COOKIE = 'him_maint';
const SESSION_MS = 4 * 60 * 60 * 1000;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const sha = value => crypto.createHash('sha256').update(String(value)).digest('hex');
const cookieValue = req => {
  const raw = String(req.headers?.cookie || '');
  for (const part of raw.split(/;\\s*/)) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i) === COOKIE) return decodeURIComponent(part.slice(i + 1));
  }
  return '';
};
const setCookie = (res, value, age) =>
  res.setHeader('Set-Cookie', COOKIE + '=' + value + '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=' + age);
const clearCookie = res => setCookie(res, '', 0);

function safeEqual(a, b, encoding='utf8') {
  const x = Buffer.from(String(a || ''), encoding), y = Buffer.from(String(b || ''), encoding);
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}
function verifyPassword(given, record) {
  if (!record || !given || given.length > 128) return false;
  if (record.algo === 'pbkdf2-sha256' && record.salt && record.passwordHash) {
    const iterations = Math.max(10000, Math.min(500000, Number(record.iter) || 120000));
    const actual = crypto.pbkdf2Sync(given, Buffer.from(record.salt, 'base64'), iterations, 32, 'sha256').toString('base64');
    return safeEqual(actual, record.passwordHash);
  }
  // Compatibility with the older Admin password record format.
  return safeEqual(sha(given), record.passwordHash || '');
}
function requestOriginOk(req) {
  if (req.headers?.['x-requested-with'] !== 'him-maintenance') return false;
  const origin = req.headers?.origin;
  if (!origin) return false;
  try { return new URL(origin).host === String(req.headers?.host || ''); } catch { return false; }
}
async function getSession(req) {
  const sid = cookieValue(req);
  if (!/^[a-f0-9]{64}$/.test(sid)) return null;
  const hash = sha(sid);
  const session = await dbGet('private/maintenanceSessions/' + hash);
  if (!session || Number(session.expiresAt) <= Date.now()) {
    if (session) await dbDel('private/maintenanceSessions/' + hash).catch(() => {});
    return null;
  }
  return { hash, session };
}
async function logAttempt(req, result, deviceHash) {
  const at = Date.now();
  const entry = {
    at, result, deviceHash, ip: clientIp(req),
    userAgent: String(req.headers?.['user-agent'] || '').slice(0, 200)
  };
  const id = at + '-' + crypto.randomBytes(5).toString('hex');
  await dbSet('private/maintenanceAccessLogs/' + id, entry).catch(e => console.error('Maintenance log write failed:', e?.message));
}
function send(res, status, value) {
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate, max-age=0');
  return res.status(status).json(value);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET' && String(req.query?.mode || '') === 'guard') {
      const [maintenance, session] = await Promise.all([
        dbGet('settings/maintenance'),
        getSession(req)
      ]);
      return send(res, 200, {
        enabled: maintenance?.enabled === true || maintenance?.enabled === 'true',
        reason: String(maintenance?.reason || '').slice(0, 300),
        admin: !!session
      });
    }

    if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'method_not_allowed' });
    if (!requestOriginOk(req)) return send(res, 403, { ok: false, error: 'bad_origin' });

    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
    if (!body || typeof body !== 'object') body = {};

    if (body.action === 'logout') {
      const session = await getSession(req);
      if (session) await dbDel('private/maintenanceSessions/' + session.hash).catch(() => {});
      clearCookie(res);
      return send(res, 200, { ok: true });
    }

    if (body.action !== 'login') return send(res, 400, { ok: false, error: 'bad_action' });
    const maintenance = await dbGet('settings/maintenance');
    if (!(maintenance?.enabled === true || maintenance?.enabled === 'true')) {
      clearCookie(res);
      return send(res, 409, { ok: false, error: 'maintenance_off' });
    }

    const password = String(body.password || '');
    if (!password || password.length > 128) return send(res, 400, { ok: false, error: 'invalid_password' });

    const ip = clientIp(req);
    const ipHash = sha(ip);
    const deviceHash = sha(ip + '|' + String(req.headers?.['user-agent'] || '').slice(0, 200));
    const attemptPath = 'private/maintenanceLoginAttempts/' + ipHash;
    const previous = await dbGet(attemptPath).catch(() => null) || {};
    const now = Date.now();
    if (Number(previous.lockUntil) > now) {
      await logAttempt(req, 'locked', deviceHash);
      return send(res, 429, { ok: false, error: 'locked', retryAfter: Math.ceil((previous.lockUntil - now) / 1000) });
    }

    const record = await dbGet('private/maintenanceAdmin');
    if (!verifyPassword(password, record)) {
      const windowStart = Number(previous.windowStart) > now - WINDOW_MS ? Number(previous.windowStart) : now;
      const failures = (Number(previous.windowStart) > now - WINDOW_MS ? Number(previous.failures) : 0) + 1;
      const lockUntil = failures >= MAX_ATTEMPTS ? now + WINDOW_MS : 0;
      await dbSet(attemptPath, { windowStart, failures, lockUntil, updatedAt: now });
      const devicePath = 'private/maintenanceDeviceSecurity/' + deviceHash;
      const device = await dbGet(devicePath).catch(() => null) || {};
      await dbSet(devicePath, {
        deviceHash, wrongRounds: (Number(device.wrongRounds) || 0) + 1,
        lockUntil, permanentBan: false, ip,
        userAgent: String(req.headers?.['user-agent'] || '').slice(0, 200),
        lastAttempt: now
      }).catch(() => {});
      await logAttempt(req, lockUntil ? 'locked' : 'wrong_password', deviceHash);
      return send(res, lockUntil ? 429 : 403, { ok: false, error: lockUntil ? 'locked' : 'wrong_password' });
    }

    await dbDel(attemptPath).catch(() => {});
    await dbSet('private/maintenanceDeviceSecurity/' + deviceHash, {
      deviceHash, wrongRounds: 0, lockUntil: 0, permanentBan: false, ip,
      userAgent: String(req.headers?.['user-agent'] || '').slice(0, 200),
      lastAttempt: now
    }).catch(() => {});
    const token = crypto.randomBytes(32).toString('hex');
    const hash = sha(token);
    const expiresAt = now + SESSION_MS;
    await dbSet('private/maintenanceSessions/' + hash, {
      createdAt: now, expiresAt, ip,
      userAgent: String(req.headers?.['user-agent'] || '').slice(0, 200)
    });
    setCookie(res, token, Math.floor(SESSION_MS / 1000));
    await logAttempt(req, 'success', deviceHash);
    return send(res, 200, { ok: true, expiresAt });
  } catch (error) {
    console.error('Maintenance access API failed:', error?.message || error);
    return send(res, 503, { ok: false, error: 'maintenance_check_unavailable' });
  }
}
