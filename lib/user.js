import { dbGet, dbSet, dbPatch, sha, newSid, clientIp, userAgent, isIpBlocked, isVpnIp, accountKey } from './core.js';

// Creates a login session. Only the HASH of the session id is stored in the database.
export async function createSession(req, loginId, name) {
  const sid = newSid(), now = new Date().toISOString();
  await dbSet('sessions/' + sha(sid), { loginId, name: name || loginId, ip: clientIp(req), ua: userAgent(req), createdAt: now, lastSeen: now, status: 'active' });
  return sid;
}
// Checks the session sent by the browser (header x-sid). Returns {ok, reason, s, h}
export async function checkSession(req, touch) {
  const sid = String((req.headers || {})['x-sid'] || '').trim();
  if (!/^[a-f0-9]{64}$/.test(sid)) return { ok: false, reason: 'nosession' };
  const h = sha(sid), s = await dbGet('sessions/' + h);
  if (!s) return { ok: false, reason: 'revoked' };
  if (await isIpBlocked(clientIp(req))) return { ok: false, reason: 'ip_blocked' };
  if (await isVpnIp(clientIp(req))) return { ok: false, reason: 'vpn_blocked' };
  if (s.status !== 'active') return { ok: false, reason: 'blocked' };
  const acc = await dbGet('accounts/' + accountKey(s.loginId));
  if (!acc) return { ok: false, reason: 'revoked' };
  if (acc.blocked === true) return { ok: false, reason: 'blocked' };
  const days = +process.env.SESSION_DAYS || 30;
  if (Date.now() - Date.parse(s.createdAt) > days * 864e5) return { ok: false, reason: 'expired' };
  if (touch && Date.now() - Date.parse(s.lastSeen || 0) > 5 * 60e3) {
    dbPatch('sessions/' + h, { lastSeen: new Date().toISOString(), ip: clientIp(req) }).catch(() => {});
  }
  return { ok: true, s, h };
}
