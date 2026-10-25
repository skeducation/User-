// The app list and banners are NOT readable straight from Firebase any more (rules: read = admin only).
// The website gets them from here, after the bot shield. Needs env FIREBASE_SERVICE_ACCOUNT.
import { dbGet } from './_lib/core.js';
import { guard } from './_lib/bot.js';

const OK = { apks: 1, banners: 1 };
export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ ok: false });
  if (!guard(req, res, { name: 'data', limit: +process.env.RATE_DATA || 120 })) return;
  const p = String((req.query && req.query.p) || '');
  if (!OK[p]) return res.status(400).json({ ok: false, error: 'bad_path' });
  try {
    const v = await dbGet(p);
    res.setHeader('Cache-Control', 'private, max-age=20');
    return res.status(200).json(v);
  } catch (e) { return res.status(502).json({ ok: false, error: 'db' }); }
}
