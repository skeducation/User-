// Serves the app list + banners ONLY to signed-in, registered, non-blocked users (Firebase ID token required).
// Firebase rules keep apks/banners closed to everyone else.
import { guard } from './_lib/bot.js';
import { verifyIdToken, allowedUid, dbGet } from './_lib/fb.js';

const OK = { apks: 1, banners: 1 };
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ ok: false });
  if (!guard(req, res, { name: 'data', limit: +process.env.RATE_DATA || 120 })) return;
  const p = String((req.query && req.query.p) || '');
  if (!OK[p]) return res.status(400).json({ ok: false, error: 'bad_path' });
  const u = await verifyIdToken(req);
  if (!u) return res.status(401).json({ ok: false, error: 'login_required' });
  try {
    if (!(await allowedUid(u.uid))) return res.status(403).json({ ok: false, error: 'not_allowed' });
    res.setHeader('Cache-Control', 'private, max-age=20');
    return res.status(200).json(await dbGet(p));
  } catch (e) { return res.status(502).json({ ok: false, error: 'db' }); }
}
