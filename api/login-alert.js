import { guard } from './_lib/bot.js';
import { clientIp, isVpnIp, pushAdminAlert } from './_lib/core.js';
import { verifyIdToken, dbGet } from './_lib/fb.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  if (!guard(req, res, { name: 'login-alert', limit: 30 })) return;
  if (await isVpnIp(clientIp(req))) return res.status(403).json({ ok: false, error: 'vpn_blocked' });
  const user = await verifyIdToken(req);
  if (!user) return res.status(401).json({ ok: false, error: 'login_required' });
  try {
    const account = await dbGet('accounts/' + user.uid);
    if (!account || account.blocked === true) return res.status(403).json({ ok: false, error: 'account_not_allowed' });
    const name = String(account.name || user.email || 'User').slice(0, 60);
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    const type = String(b.type || 'login');
    let title = 'User Login', body = name + ' (' + (user.email || user.uid) + ') successfully logged in.';
    if (type === 'chat') {
      const message = String(b.message || '').trim().slice(0, 180);
      if (!message) return res.status(400).json({ ok: false, error: 'bad_request' });
      title = 'New User Chat';
      body = name + ' sent: ' + message;
    }
    const sent = await pushAdminAlert(title, body, type === 'chat' ? 'chat' : 'login');
    return res.status(200).json({ ok: true, notificationQueued: !!sent });
  } catch (e) {
    console.error('login alert failed:', e && e.message);
    return res.status(200).json({ ok: true, notificationQueued: false });
  }
}
