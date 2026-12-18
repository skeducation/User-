// POST {name, loginId, contact, password}  ->  {ok, sid, name, loginId}
import { dbGet, dbSet, send, readJson, clientIp, accountKey, makePw, isIpBlocked, isVpnIp, throttleLeft, throttleFail, tg, pushAdminAlert } from '../lib/core.js';
import { createSession } from '../lib/user.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { ok: false });
  try {
    const ip = clientIp(req), b = await readJson(req);
    const name = String(b.name || '').trim().slice(0, 40), id = String(b.loginId || '').trim(), contact = String(b.contact || '').trim().slice(0, 80), pw = String(b.password || '');
    if (await isIpBlocked(ip)) return send(res, 403, { ok: false, error: 'ip_blocked' });
    if (await isVpnIp(ip)) return send(res, 403, { ok: false, error: 'vpn_blocked' });
    const wait = await throttleLeft('signup', ip);
    if (wait) return send(res, 429, { ok: false, error: 'locked', wait });
    if (!name || !id || !contact) return send(res, 400, { ok: false, error: 'bad_request' });
    const n = [...id].length;
    if (/\s/.test(id) || /[\u0000-\u001f\u007f]/.test(id) || n < 4 || n > 24) return send(res, 400, { ok: false, error: 'bad_id' });
    if (pw.length < 6 || pw.length > 128) return send(res, 400, { ok: false, error: 'bad_password' });
    const key = accountKey(id);
    if (await dbGet('accounts/' + key)) return send(res, 409, { ok: false, error: 'exists' });
    const now = new Date().toISOString();
    await dbSet('accounts/' + key, Object.assign({ name, userId: id, contact, createdAt: now, createdIp: ip }, await makePw(pw)));
    await dbSet('users/' + key, {name, loginId:id, userId:id, firstSeen:now, lastSeen:now});
    await throttleFail('signup', ip, +process.env.MAX_SIGNUPS_PER_HOUR || 5, 60 * 60e3); // max accounts per IP per hour
    const sid = await createSession(req, id, name);
    await pushAdminAlert('New User Registration', name + ' (' + id + ') registered. Contact: ' + contact, 'signup');
    tg('📱 HIM APP\n\n🆕 New signup\n👤 ' + name + '\n🆔 ' + id.slice(0, 80) + '\n🌐 ' + ip);
    return send(res, 200, { ok: true, sid, name, loginId: id });
  } catch (e) { return send(res, 500, { ok: false, error: 'server' }); }
}
