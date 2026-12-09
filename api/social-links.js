// Public, tightly allowlisted community shortcuts only. The Firebase settings
// node is admin-readable; this endpoint exposes only the three public destination URLs.
import { guard } from './_lib/bot.js';
import { dbGet } from './_lib/fb.js';

function publicUrl(value) {
  try {
    const u = new URL(String(value || '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
  } catch (e) {
    return '';
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ ok: false });
  if (!guard(req, res, { name: 'social-links', limit: 60 })) return;
  try {
    const raw = await dbGet('settings/socialLinks/main') || {};
    return res.status(200).json({
      telegram: publicUrl(raw.telegram),
      youtube: publicUrl(raw.youtube),
      whatsapp: publicUrl(raw.whatsapp)
    });
  } catch (e) {
    return res.status(503).json({ ok: false, error: 'unavailable' });
  }
}
