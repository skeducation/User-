// Vercel env: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
import { guard } from '../lib/bot.js';
import { verifyIdToken, dbSet, dbGet, dbDel } from '../lib/fb.js';
import { pushUserAlert } from '../lib/core.js';
import crypto from 'node:crypto';
const pushHash=s=>crypto.createHash('sha256').update(String(s)).digest('hex');
export default async function handler(req, res) {
  // Allow the separate HIM APPS Admin site to request a user chat push securely.
  const origin=String(req.headers?.origin||"");
  const allowedOrigins=new Set([String(process.env.ADMIN_ORIGIN||"https://study-him.vercel.app").replace(/\/$/,"")]);
  if(allowedOrigins.has(origin)){
    res.setHeader("Access-Control-Allow-Origin",origin);
    res.setHeader("Vary","Origin");
    res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers","Authorization, Content-Type");
  }
  if(req.method==="OPTIONS")return res.status(204).end();
  // Telegram webhook: one-time /start token exchange + real channel membership check.
  if (req.method === 'POST' && req.headers?.['x-telegram-bot-api-secret-token']) {
    const expected = String(process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
    const supplied = String(req.headers['x-telegram-bot-api-secret-token'] || '');
    if (!expected || supplied !== expected) return res.status(401).json({ ok: false });
    let update = req.body;
    try { if (typeof update === 'string') update = JSON.parse(update || '{}'); } catch (e) { update = {}; }
    const msg = update?.message;
    const chatId = msg?.chat?.id;
    const text = String(msg?.text || '').trim();
    const match = text.match(/^\/start\s+([a-f0-9]{48})$/i);
    if (!chatId || !match) return res.status(200).json({ ok: true });
    const tokenValue = match[1].toLowerCase();
    const hash = crypto.createHash('sha256').update(tokenValue).digest('hex');
    const record = await dbGet('telegramPending/' + hash);
    const botToken = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const channel = String(process.env.TELEGRAM_VERIFY_CHAT_ID || '@HIMAPPS').trim();
    let reply = 'Verification link invalid or expired. Website par dobara Verify karein.';
    if (record && record.status === 'pending' && Number(record.expiresAt || 0) > Date.now() && botToken) {
      const check = await fetch('https://api.telegram.org/bot' + botToken + '/getChatMember?chat_id=' + encodeURIComponent(channel) + '&user_id=' + encodeURIComponent(String(msg.from?.id || '')));
      const result = await check.json().catch(() => ({}));
      const member = result.result || {};
      const joined = result.ok === true && (['creator','administrator','member'].includes(String(member.status || '')) || (member.status === 'restricted' && member.is_member === true));
      if (joined) {
        await dbSet('telegramPending/' + hash, { ...record, status: 'verified', telegramId: String(msg.from.id), username: String(msg.from.username || '').slice(0,64), firstName: String(msg.from.first_name || '').slice(0,64), verifiedAt: Date.now() });
        reply = 'Verification Successful! Aapka Telegram membership verify ho gaya. Ab browser mein HIM APPS par wapas jaayein; page automatically unlock ho jayega.';
      } else {
        reply = result.ok ? 'Aap abhi required Telegram channel ke member nahi hain. Channel join karke bot par /start link dobara open karein.' : 'Membership check abhi available nahi hai. Thodi der baad retry karein.';
      }
    }
    await fetch('https://api.telegram.org/bot' + botToken + '/sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: chatId, text: reply }) }).catch(() => {});
    return res.status(200).json({ ok: true });
  }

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
