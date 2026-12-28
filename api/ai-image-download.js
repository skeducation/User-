import { createHash, randomBytes } from 'node:crypto';
import { guard } from '../lib/bot.js';
import { verifyIdToken, dbGet, dbSet, dbDel } from '../lib/fb.js';

// Image bytes are fetched from RTDB before being sent to Android Download Manager.
// Give cold-start/service-account/database reads enough time to finish.
export const config = { maxDuration: 60 };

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

async function prepareImage(uid, messageId) {
  const message = await dbGet('ai_fast_solution/' + uid + '/messages/ai_' + messageId);
  const imageUrl = String(message?.imageUrl || '');
  if (!imageUrl) return { status: 404, error: 'image_not_found' };

  let type = '';
  let bytes;
  const inline = imageUrl.match(/^data:image\\/(png|jpeg|webp|svg\\+xml);base64,([A-Za-z0-9+/=]+)$/i);
  if (inline) {
    type = 'image/' + inline[1].toLowerCase();
    bytes = Buffer.from(inline[2], 'base64');
  } else {
    let parsed;
    try { parsed = new URL(imageUrl); }
    catch { return { status: 404, error: 'image_not_found' }; }
    const allowedHost = host => host === 'ibb.co' || host.endsWith('.ibb.co') || host === 'imgbb.com' || host.endsWith('.imgbb.com');
    if (parsed.protocol !== 'https:' || !allowedHost(parsed.hostname)) return { status: 403, error: 'image_host_not_allowed' };
    const upstream = await fetch(imageUrl, { redirect: 'follow', signal: AbortSignal.timeout(20000) });
    if (!upstream.ok) return { status: 502, error: 'image_download_failed' };
    const finalUrl = new URL(upstream.url || imageUrl);
    if (finalUrl.protocol !== 'https:' || !allowedHost(finalUrl.hostname)) return { status: 403, error: 'image_host_not_allowed' };
    type = String(upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(type)) return { status: 415, error: 'invalid_image' };
    const declaredLength = Number(upstream.headers.get('content-length') || 0);
    if (declaredLength > 12 * 1024 * 1024) return { status: 413, error: 'image_too_large' };
    bytes = Buffer.from(await upstream.arrayBuffer());
  }

  if (!bytes?.length) return { status: 404, error: 'image_not_found' };
  if (bytes.length > 12 * 1024 * 1024) return { status: 413, error: 'image_too_large' };
  return { type, bytes };

}

const downloadHits = new Map();
function allowDownloadGet(req, res) {
  // Android DownloadManager may omit Origin/Referer and Fetch Metadata headers.
  // The short-lived 256-bit ticket authorizes this GET request.
  const ip = String(req.headers?.['x-vercel-forwarded-for'] || req.headers?.['x-real-ip'] || req.headers?.['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const recent = (downloadHits.get(ip) || []).filter(time => now - time < 60000);
  if (recent.length >= 30) return res.status(429).json({ ok: false, error: 'slow_down' });
  recent.push(now);
  downloadHits.set(ip, recent);
  if (downloadHits.size > 3000) downloadHits.clear();
  return true;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!['POST', 'GET'].includes(req.method)) return res.status(405).json({ ok: false, error: 'method_not_allowed' });

  try {
    if (req.method === 'POST') {
      if (!guard(req, res, { name: 'ai-image-download', limit: 20 })) return;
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
        uid: user.uid, messageId, expiresAt: Date.now() + 1800000
      });
      const host = String(req.headers?.host || 'himapps000122.vercel.app').replace(/[^a-zA-Z0-9.:-]/g, '');
      return res.status(200).json({ ok: true, downloadUrl: new URL('/api/ai-image-download?ticket=' + ticket, 'https://' + host).toString() });
    }

    if (!allowDownloadGet(req, res)) return;
    const requestUrl = new URL(String(req.url || '/'), 'https://' + String(req.headers?.host || 'himapps000122.vercel.app'));
    const ticket = String(req.query?.ticket || requestUrl.searchParams.get('ticket') || '').trim();
    console.info('AI image download GET received:', JSON.stringify({ host: requestUrl.host, hasTicket: !!ticket, requestId: String(req.headers?.['x-vercel-id'] || '') }));
    if (!/^[a-f0-9]{64}$/i.test(ticket)) return res.status(400).json({ ok: false, error: 'invalid_download_ticket' });
    const ticketKey = createHash('sha256').update(ticket).digest('hex');
    const ticketPath = 'ai_image_download_tickets/' + ticketKey;
    const record = await dbGet(ticketPath);
    if (!record || Number(record.expiresAt || 0) < Date.now()) {
      console.warn('AI image download ticket missing or expired:', JSON.stringify({ found: !!record }));
      if (record) await dbDel(ticketPath);
      return res.status(410).json({ ok: false, error: 'download_link_expired' });
    }
    // Prepare the image first. Do not invalidate a ticket before a failed upstream
    // fetch; Android DownloadManager can retry while the short TTL remains valid.
    const prepared = await prepareImage(String(record.uid || ''), safeMessageId(record.messageId));
    if (prepared.status) {
      console.error('AI image download image preparation failed:', JSON.stringify({ status: prepared.status, error: prepared.error }));
      return res.status(prepared.status).json({ ok: false, error: prepared.error });
    }
    // Keep the short-lived ticket valid for repeat GETs. Android DownloadManager
    // can issue a second request/retry after the first response; deleting the ticket
    // after one GET makes that retry fail with 410 even when image bytes were sent.
    // Expired tickets are cleaned up on a later request; otherwise RTDB TTL is bounded
    // by the ticket expiry and no secret value is stored (only its SHA-256 hash).
    const ext = prepared.type.includes('svg') ? 'svg' : prepared.type.includes('png') ? 'png' : prepared.type.includes('webp') ? 'webp' : 'jpg';
    console.info('AI image download sending bytes:', JSON.stringify({ mime: prepared.type, bytes: prepared.bytes.length }));
    res.setHeader('Content-Type', prepared.type);
    res.setHeader('Content-Length', String(prepared.bytes.length));
    res.setHeader('Content-Disposition', 'attachment; filename="him-apps-ai-image.' + ext + '"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Accept-Ranges', 'none');
    return res.status(200).send(prepared.bytes);
  } catch (error) {
    console.error('AI image download failed:', error?.stack || error?.message || error);
    return res.status(500).json({ ok: false, error: 'image_download_failed' });
  }
}
