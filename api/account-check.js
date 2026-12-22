import { guard } from '../lib/bot.js';
import { verifyIdToken, dbGet } from '../lib/fb.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  if (!guard(req, res, { name: 'account-check', limit: 20 })) return;
  const u = await verifyIdToken(req);
  if (!u || !u.email) return res.status(401).json({ ok: false, error: 'login_required' });
  try {
    const own = await dbGet('accounts/' + u.uid);
    if (own) return res.status(200).json({ ok: true, registered: true });
    const query = 'orderBy="email"&equalTo=' + encodeURIComponent(JSON.stringify(u.email.toLowerCase())) + '&limitToFirst=1';
    const matches = await dbGet('accounts', query);
    return res.status(200).json({ ok: true, registered: !!matches && Object.keys(matches).length > 0 });
  } catch (error) {
    console.error('account check failed:', error && error.message);
    return res.status(502).json({ ok: false, error: 'account_check_unavailable' });
  }
}