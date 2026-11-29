// POST {name} + "Authorization: Bearer <Firebase ID token>"
// Called right after the user linked a password to their Google account.
// Saves accounts/<uid> + users/<uid> (so every registered user shows in the admin panel), sends the welcome email.
import { guard } from './_lib/bot.js';
import { clientIp, isVpnIp, pushAdminAlert } from './_lib/core.js';
import { verifyIdToken, dbGet, dbSet, dbPatch } from './_lib/fb.js';
import { sendWelcome } from './_lib/mail.js';

async function tg(text) {
  const t = process.env.TELEGRAM_BOT_TOKEN, c = process.env.TELEGRAM_CHAT_ID;
  if (!t || !c) return;
  await fetch(`https://api.telegram.org/bot${t}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: c, text }) });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  if (!guard(req, res, { name: 'register', limit: 15 })) return;
  if (await isVpnIp(clientIp(req))) return res.status(403).json({ ok: false, error: 'vpn_blocked' });
  const u = await verifyIdToken(req);
  if (!u) return res.status(401).json({ ok: false, error: 'login_required' });
  // Accept both the original Google+password signup and the direct
  // Gmail+password signup used by the Android WebView. Google accounts are
  // already verified by Google; direct password accounts can verify email later.
  if (!u.email || !u.providers.includes('password')) return res.status(403).json({ ok: false, error: 'password_required' });
  if (u.providers.includes('google.com') && !u.emailVerified) return res.status(403).json({ ok: false, error: 'email_not_verified' });
  let b = req.body;
  try { if (typeof b === 'string') b = JSON.parse(b || '{}'); } catch (e) { b = {}; }
  const name = String((b && b.name) || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!name) return res.status(400).json({ ok: false, error: 'name_required' });
  try {
    if (await dbGet('accounts/' + u.uid)) return res.status(200).json({ ok: true, existing: true });
    const now = new Date().toISOString();
    await dbSet('accounts/' + u.uid, { name, email: u.email, createdAt: now, welcomeSent: false });
    await dbPatch('users/' + u.uid, { name, loginId: u.email, userId: u.uid, firstSeen: now, lastSeen: now });
    let mail = false;
    const origin = 'https://' + String(req.headers.host || '');
    try { mail = await sendWelcome({ to: u.email, name, origin }); if (mail) await dbPatch('accounts/' + u.uid, { welcomeSent: true }); } catch (e) { console.error('welcome mail failed', e && e.message); }
    try { await tg('📱 HIM APP\n\n🆕 New signup\n👤 ' + name + '\n📧 ' + u.email); } catch (e) {}
    await pushAdminAlert('New User Registration', name + ' (' + u.email + ') registered.', 'signup');
    return res.status(200).json({ ok: true, mail });
  } catch (e) { return res.status(502).json({ ok: false, error: 'server' }); }
}
