import { dbGet } from './_lib/core.js';

const ID_RE = /^[a-f0-9]{18}$/;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.method !== 'GET') return res.status(405).send('Method not allowed');

  const id = String(req.query?.id || '').trim();
  if (!ID_RE.test(id)) return res.status(404).send('Link not found');

  try {
    const mapping = await dbGet('siteShortLinks/' + id);
    if (!mapping || mapping.active === false || !/^[\w-]{1,120}$/.test(String(mapping.siteId || ''))) {
      return res.status(404).send('Link not found');
    }
    const site = await dbGet('apks/' + mapping.siteId);
    if (!site || site.active === false) return res.status(404).send('Site unavailable');

    let target;
    try { target = new URL(String(site.url || '')); } catch (e) { return res.status(404).send('Site link unavailable'); }
    if (target.protocol !== 'https:') return res.status(404).send('Only secure site links are supported');

    return res.redirect(302, target.toString());
  } catch (e) {
    console.error('HIM unique link lookup failed:', e && e.message || e);
    return res.status(503).send('Link temporarily unavailable. Please try again.');
  }
}
