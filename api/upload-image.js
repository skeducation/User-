// Vercel env: IMGBB_API_KEY  (max ~4 MB through Vercel)
import { guard } from '../lib/bot.js';
export const config = { api: { bodyParser: false } };
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });
  if (!guard(req, res, { name: 'upload', limit: 15 })) return;
  const key = process.env.IMGBB_API_KEY;
  if (!key) return res.status(503).json({ ok: false, error: 'IMGBB_API_KEY not set' });
  const contentType = String(req.headers['content-type'] || '');
  if (!/^image\/(png|jpe?g|gif|webp|bmp)$/i.test(contentType)) return res.status(415).json({ ok: false, error: 'Existing ImgBB storage supports images only; send a video link instead.' });
  try {
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > 4 * 1024 * 1024) return res.status(413).json({ ok: false, error: 'Image too large (max 4 MB)' }); chunks.push(c); }
    const form = new URLSearchParams({ image: Buffer.concat(chunks).toString('base64') });
    const r = await fetch('https://api.imgbb.com/1/upload?key=' + encodeURIComponent(key), { method: 'POST', body: form });
    const j = await r.json();
    const url = j && j.data && (j.data.display_url || j.data.url);
    if (!r.ok || !url) return res.status(502).json({ ok: false, error: (j && j.error && j.error.message) || 'Upload failed' });
    return res.status(200).json({ ok: true, url });
  } catch (e) { return res.status(500).json({ ok: false, error: 'Upload failed' }); }
}
