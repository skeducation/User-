import { createHash, randomBytes } from 'node:crypto';
import { guard } from '../lib/bot.js';
import { verifyIdToken, dbGet, dbSet, dbDel } from '../lib/fb.js';

function readBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : typeof req.body === 'string' ? req.body : '';
  if (!raw) return {};
  const contentType = String(req.headers?.['content-type'] || '').toLowerCase();
  if (contentType.includes('application/json')) {
    try { const parsed = JSON.parse(raw); return parsed && typeof parsed === 'object' ? parsed : {}; }
    catch { return {}; }
  }
  const params = new URLSearchParams(raw);
  return Object.fromEntries(params.entries());
}

function safeMessageId(value) {
  return String(value || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 160);
}

async function sendImage(req, res, uid, messageId) {
  const message = await dbGet('ai_fast_solution/' + uid + '/messages/ai_' + messageId);
  const imageUrl = String(message?.imageUrl || '');
  if (!imageUrl) return res.status(404).json({ ok: false, error: 'image_not_found' });

  let type = '';
  let bytes;
  const inline = imageUrl.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/i);
  if (inline) {
    type = 'image/' + inline[1].toLowerCase();
    bytes = Buffer.from(inline[2], 'base64');
  } else {
    let parsed;
    try { parsed = new URL(imageUrl); }
    catch { return res.status(404).json({ ok: false, error: 'image_not_found' }); }
    const allowedHost = host => host === 'ibb.co' || host.endsWith('.ibb.co') || host === 'imgbb.com' || host.endsWith('.imgbb.com');
    if (parsed.protocol !== 'https:' || !allowedHost(parsed.hostname)) return res.status(403).json({ ok: false, error: 'image_host_not_allowed' });
    const upstream = await fetch(imageUrl, { redirect: 'follow', signal: AbortSignal.timeout(20000) });
    if (!upstream.ok) return res.status(502).json({ ok: false, error: 'image_download_failed' });
    const finalUrl = new URL(upstream.url || imageUrl);
    if (finalUrl.protocol !== 'https:' || !allowedHost(finalUrl.hostname)) return res.status(403).json({ ok: false, error: 'image_host_not_allowed' });
    type = String(upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(type)) return res.status(415).json({ ok: false, error: 'invalid_image' });
    const declaredLength = Number(upstream.headers.get('content-length') || 0);
    if (declaredLength > 12 * 1024 * 1024) return res.status(413).json({ ok: false, error: 'image_too_large' });
    bytes = Buffer.from(await upstream.arrayBuffer());
  }

  if (!bytes?.length) return res.status(404).json({ ok: false, error: 'image_not_found' });
  if (bytes.length > 12 * 1024 * 1024) return res.status(413).json({ ok: false, error: 'image_too_large' });
  const ext = type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : 'jpg';
  res.setHeader('Content-Type', type);
  res.setHeader('Content-Length', String(bytes.length));
  res.setHeader('Content-Disposition', 'attachment; filename="him-apps-ai-image.' + ext + '"');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(200).send(bytes);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!['POST', 'GET'].includes(req.method)) return res.status(405).json({ ok: false, error: 'method_not_allowed' });
  if (!guard(req, res, { name: 'ai-image-download', limit: 20 })) return;

  try {
    if (req.method === 'POST') {
      const body = readBody(req);
      const idToken = String(body.idToken || '').trim();
      const messageId = safeMessageId(body.messageId);
      if (!idToken || idToken.length > 4000) return res.status(401).json({ ok: false, error: 'login_required' });
      if (!messageId) return res.status(400).json({ ok: false, error: 'bad_message' });
      const user = await verifyIdToken({ headers: { authorization: 'Bearer ' + idToken } });
      if (!user) return res.status(401).json({ ok: false, error: 'login_required' });
      const account = await dbGet('accounts/' + user.uid);
      if (!account || account.blocked === true) return res.status(403).json({ ok: false, error: 'account_not_allowed' });
      const image = await dbGet('ai_fast_solution/' + user.uid + '/messages/ai_' + messageId);
      if (!image?.imageUrl) return res.status(404).json({ ok: false, error: 'image_not_found' });
      const ticket = randomBytes(32).toString('hex');
      const ticketKey = createHash('sha256').update(ticket).digest('hex');
      await dbSet('ai_image_download_tickets/' + ticketKey, {
        uid: user.uid, messageId, expiresAt: Date.now() + 120000
      });
      return res.status(200).json({ ok: true, downloadUrl: '/api/ai-image-download?ticket=' + ticket });
    }

    const ticket = String(req.query?.ticket || '').trim();
    if (!/^[a-f0-9]{64}$/i.test(ticket)) return res.status(400).json({ ok: false, error: 'invalid_download_ticket' });
    const ticketKey = createHash('sha256').update(ticket).digest('hex');
    const ticketPath = 'ai_image_download_tickets/' + ticketKey;
    const record = await dbGet(ticketPath);
    if (!record || Number(record.expiresAt || 0) < Date.now()) {
      if (record) await dbDel(ticketPath);
      return res.status(410).json({ ok: false, error: 'download_link_expired' });
    }
    // One-time ticket: consume it before streaming the image to prevent reuse.
    await dbDel(ticketPath);
    return await sendImage(req, res, String(record.uid || ''), safeMessageId(record.messageId));
  } catch (error) {
    console.error('AI image download failed:', error?.stack || error?.message || error);
    return res.status(500).json({ ok: false, error: 'image_download_failed' });
  }
}
