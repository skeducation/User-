// Serves APKs, banners and Test Series content only after checking a Firebase ID token and
// the registered/non-blocked account. Reads use the service account, so RTDB Rules do not
// authorize this endpoint; these server-side checks are the access control.
//   GET /api/data?p=apks|banners|testMeta|testSeries      GET /api/data?p=testQs&id=<testId>
import { guard } from './_lib/bot.js';
import { verifyIdToken, allowedUid, dbGet } from './_lib/fb.js';
import { clientIp, isVpnIp } from './_lib/core.js';

const OK = { apks: 1, banners: 1, testMeta: 1, testSeries: 1, testQs: 1 };
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ ok: false });
  if (!guard(req, res, { name: 'data', limit: +process.env.RATE_DATA || 120 })) return;
  if (await isVpnIp(clientIp(req))) return res.status(403).json({ ok: false, error: 'vpn_blocked' });
  const p = String((req.query && req.query.p) || '');
  if (!OK[p]) return res.status(400).json({ ok: false, error: 'bad_path' });
  let path = p;
  if (p === 'testQs') {
    const id = String((req.query && req.query.id) || '');
    if (!/^[-\w]{1,80}$/.test(id)) return res.status(400).json({ ok: false, error: 'bad_id' });
    path = 'testQs/' + id;
  }
  const u = await verifyIdToken(req);
  if (!u) return res.status(401).json({ ok: false, error: 'login_required' });
  try {
    if (!(await allowedUid(u.uid))) return res.status(403).json({ ok: false, error: 'not_allowed' });
    res.setHeader('Cache-Control', 'private, max-age=20');
    return res.status(200).json(await dbGet(path));
  } catch (e) { return res.status(502).json({ ok: false, error: 'db' }); }
}
