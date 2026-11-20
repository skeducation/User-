// Vercel env: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
import { guard } from './_lib/bot.js';
import { verifyIdToken, dbSet, dbDel } from './_lib/fb.js';
import { pushUserAlert } from './_lib/core.js';
import crypto from 'node:crypto';
const pushHash=s=>crypto.createHash('sha256').update(String(s)).digest('hex');
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  if (!guard(req, res, { name: 'tg', limit: 20 })) return;
  let b = req.body;
  try { if (typeof b === 'string') b = JSON.parse(b || '{}'); } catch (e) { b = {}; }
  b = b || {};

  // Reuse this existing function for authenticated web-push token storage so
  // the Hobby 12-function deployment limit is not exceeded.
  if (b.type === 'push-user') {
    const vu = await verifyIdToken(req).catch(() => null);
    if (!vu || vu.claims?.admin !== true) return res.status(403).json({ ok: false, error: 'admin_required' });
    const uid = String(b.uid || '').trim();
    const body = String(b.messageText || b.body || '').trim().slice(0, 240);
    if (!uid || !body) return res.status(400).json({ ok: false, error: 'bad_request' });
    const sent = await pushUserAlert(uid, 'HIM APP — Admin', body, 'chat', '/private-chat.html');
    return res.status(200).json({ ok: true, sent });
  }

  if (b.type === 'push-token') {
    const vu = await verifyIdToken(req).catch(() => null);
    if (!vu) return res.status(401).json({ ok: false, error: 'login_required' });
    const token = String(b.token || '').trim().slice(0, 4096);
    if (token.length < 50) return res.status(400).json({ ok: false, error: 'invalid_token' });
    try {
      await dbSet('user_push_tokens/' + vu.uid + '/' + pushHash(token), { token, uid: vu.uid, updatedAt: new Date().toISOString() });
      return res.status(200).json({ ok: true });
    } catch (e) {
      console.error('push token save:', e && e.message);
      return res.status(500).json({ ok: false, error: 'server_error' });
    }
  }
  const token = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chat = String(process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!token || !chat) return res.status(503).json({ ok: false, error: 'Telegram env missing' });
  const who = String(b.userName || 'User').slice(0, 100), head = '📱 HIM APP\n\n';
  // signed-in users: add their id so an admin can answer from Telegram (reply to the alert). Anonymous alerts (signup) still work.
  const vu = await verifyIdToken(req).catch(() => null), idLine = vu ? '\n🆔 ' + vu.uid : '';
  try {
    if (b.type === 'photo' && b.photoUrl) {
      const f = new URLSearchParams({ chat_id: chat, photo: String(b.photoUrl), caption: head + '💬 New Photo\n👤 ' + who + idLine });
      const tr = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: 'POST', body: f });
      const tj = await tr.json().catch(() => ({}));
      if (!tr.ok || !tj.ok) return res.status(502).json({ ok: false, error: tj.description || 'Telegram sendPhoto failed' });
      return res.status(200).json({ ok: true });
    }
    let text;
    if (b.type === 'signup') text = head + '🆕 New signup\n👤 ' + who + (b.loginId ? '\n🆔 ' + String(b.loginId).slice(0, 80) : '');
    else if (b.type === 'rating') text = head + '⭐ New rating: ' + (b.stars || '') + '/5\n👤 ' + who + (b.review ? '\n\n' + String(b.review).slice(0, 500) : '');
    else text = head + '💬 New Message\n👤 ' + who + idLine + '\n\n' + String(b.messageText || '').slice(0, 3400);
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) {
      console.error('Telegram sendMessage failed:', r.status, j);
      return res.status(502).json({ ok: false, error: j.description || `Telegram HTTP ${r.status}` });
    }
    return res.status(200).json({ ok: true });
  } catch (e) { return res.status(502).json({ ok: false }); }
}
