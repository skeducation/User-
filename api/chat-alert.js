import { send, readJson, pushAdminAlert } from './_lib/core.js';
import { verifyIdToken } from './_lib/fb.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { ok: false });
  try {
    const u = await verifyIdToken(req);
    if (!u) return send(res, 401, { ok: false, error: 'login_required' });
    const b = await readJson(req);
    const message = String(b.message || '').trim().slice(0, 180);
    if (!message) return send(res, 400, { ok: false, error: 'bad_request' });
    const name = String(b.userName || u.name || u.email || 'User').trim().slice(0, 80);
    void pushAdminAlert('New User Chat', name + ' sent: ' + message, 'chat');
    return send(res, 200, { ok: true });
  } catch (e) {
    return send(res, 500, { ok: false, error: 'server' });
  }
}
