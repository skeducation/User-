// POST {loginId, password}  ->  {ok, sid, name, loginId}
import { dbGet, dbPatch, send, readJson, clientIp, userAgent, accountKey, checkPw, makePw, dummyPw, customToken, isIpBlocked, isVpnIp, throttleLeft, throttleFail, throttleClear, logAttempt, tg, pushAdminAlert } from '../lib/core.js';
import { createSession } from '../lib/user.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { ok: false });
  try {
    const ip = clientIp(req), b = await readJson(req);
    const id = String(b.loginId || '').trim().slice(0, 64), pw = String(b.password || '').slice(0, 128);
    if (!id || !pw) return send(res, 400, { ok: false, error: 'bad_request' });
    if (await isIpBlocked(ip)) return send(res, 403, { ok: false, error: 'ip_blocked' });
    if (await isVpnIp(ip)) { await logAttempt({ type: 'user', ip, loginId: id.slice(0, 40), reason: 'vpn_blocked', ua: userAgent(req) }); return send(res, 403, { ok: false, error: 'vpn_blocked' }); }
    const wait = await throttleLeft('user', ip);
    if (wait) return send(res, 429, { ok: false, error: 'locked', wait });

    const acc = await dbGet('accounts/' + accountKey(id));
    let ok = false, legacy = false;
    if (acc) { const c = await checkPw(pw, acc); ok = c.ok; legacy = c.legacy; } else await dummyPw(); // same delay for unknown IDs

    if (!ok) {
      await logAttempt({ type: 'user', ip, loginId: id.slice(0, 40), reason: acc ? 'bad_password' : 'unknown_id', ua: userAgent(req) });
      const lock = await throttleFail('user', ip, +process.env.MAX_LOGIN_FAILS || 5);
      if (lock) tg('🚨 HIM APP: too many wrong logins\nIP: ' + ip + '\nID tried: ' + id.slice(0, 40) + '\nLocked for ' + Math.ceil(lock / 60) + ' min');
      return send(res, 401, { ok: false, error: 'bad', wait: lock || 0 });
    }
    if (acc.blocked === true) return send(res, 403, { ok: false, error: 'blocked' });
    await throttleClear('user', ip);
    if (legacy) await dbPatch('accounts/' + accountKey(id), await makePw(pw)).catch(() => {}); // upgrade old SHA-256 hash
    const name = acc.name || id;
    // Keep the Admin Panel's live Users list in sync for every successful legacy/account login.
    const userPath = 'users/' + accountKey(id), previousUser = (await dbGet(userPath)) || {};
    const now = new Date().toISOString();
    await dbPatch(userPath, {name, loginId:id, userId:id, firstSeen:previousUser.firstSeen || now, lastSeen:now});
    const sid = await createSession(req, id, name);
    // Do not make the user's login response wait for FCM delivery.
    void pushAdminAlert('User Login', name + ' (' + id + ') successfully logged in.', 'login');
    return send(res, 200, { ok: true, sid, name, loginId: id, token: customToken(accountKey(id), { user: true }) });
  } catch (e) { return send(res, 500, { ok: false, error: 'server' }); }
}
