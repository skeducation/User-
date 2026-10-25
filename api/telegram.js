// Chat / rating alerts. Env: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID. Needs a valid login session.
import { send, readJson, tg } from './_lib/core.js';
import { checkSession } from './_lib/user.js';
const hits = new Map();
export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { ok: false });
  if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT_ID) return send(res, 503, { ok: false, error: 'Telegram env missing' });
  try {
    const c = await checkSession(req, false);
    if (!c.ok) return send(res, 401, { ok: false });
    const now = Date.now(), arr = (hits.get(c.h) || []).filter((t) => now - t < 60000);
    if (arr.length >= 15) return send(res, 429, { ok: false });
    arr.push(now); hits.set(c.h, arr);
    const b = await readJson(req), who = String(c.s.name || 'User').slice(0, 100), head = '📱 HIM APP\n\n';
    let text;
    if (b.type === 'photo' && b.photoUrl) text = head + '💬 New Photo\n👤 ' + who + '\n' + String(b.photoUrl).slice(0, 300);
    else if (b.type === 'rating') text = head + '⭐ New rating: ' + String(b.stars || '').slice(0, 2) + '/5\n👤 ' + who + (b.review ? '\n\n' + String(b.review).slice(0, 500) : '');
    else text = head + '💬 New Message\n👤 ' + who + '\n\n' + String(b.messageText || '').slice(0, 3500);
    return send(res, (await tg(text)) ? 200 : 502, { ok: true });
  } catch (e) { return send(res, 502, { ok: false }); }
}
