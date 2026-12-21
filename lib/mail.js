// Welcome email through Gmail SMTP (App Password). Env: MAIL_USER (your gmail), MAIL_APP_PASSWORD (16-char app password)
import nodemailer from 'nodemailer';
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function sendWelcome({ to, name, origin }) {
  const user = process.env.MAIL_USER, pass = process.env.MAIL_APP_PASSWORD;
  if (!user || !pass) return false;
  const tg = 'https://t.me/skgnots', n = esc(name);
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#0A0A18">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0A0A18;padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#14142B;border-radius:18px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#EDEDF7">
<tr><td style="background:linear-gradient(135deg,#7C5CFF,#EC4899);padding:34px 24px;text-align:center">
<div style="font-size:15px;letter-spacing:3px;color:#ffffffcc;font-weight:700">HIM APP</div>
<div style="font-size:27px;font-weight:800;color:#fff;margin-top:10px">Welcome to HIM APP 🎉</div>
<div style="font-size:13px;letter-spacing:2px;color:#ffffffd9;margin-top:8px;font-weight:700">BY HIMANSHU</div></td></tr>
<tr><td style="padding:28px 26px 8px;font-size:15px;line-height:1.7">
<p style="margin:0 0 12px">Hi <b>${n}</b>,</p>
<p style="margin:0 0 12px">Your account is ready. Thank you for registering!</p>
<p style="margin:0 0 12px">To login, use this Gmail <b>${esc(to)}</b> and the password you created.</p></td></tr>
<tr><td align="center" style="padding:10px 26px 26px">
<a href="${esc(origin)}" style="display:inline-block;background:#7C5CFF;color:#fff;text-decoration:none;font-weight:700;padding:13px 28px;border-radius:12px">Open HIM APP</a>
<div style="margin-top:14px"><a href="${tg}" style="color:#8FB8FF;font-size:13px;text-decoration:none">Join us on Telegram</a></div></td></tr>
<tr><td style="padding:16px 24px;text-align:center;font-size:12px;color:#9a9ab5;border-top:1px solid #26264a">Made with ❤️ by Himanshu</td></tr>
</table></td></tr></table></body></html>`;
  const text = `Welcome to HIM APP\nBy Himanshu\n\nHi ${name},\n\nYour account is ready. Login with this Gmail (${to}) and the password you created.\n\nOpen HIM APP: ${origin}\nTelegram: ${tg}\n\nMade with love by Himanshu`;
  const tr = nodemailer.createTransport({ service: 'gmail', auth: { user, pass } });
  await tr.sendMail({ from: `"HIM APP" <${user}>`, to, subject: 'Welcome to HIM APP 🎉', text, html });
  return true;
}


// Signup consent email. The links open a confirmation page on the non-App-Link
// alias; a second explicit tap records the choice, preventing mail scanners from
// silently approving a signup. No app/deep link is included.
export async function sendSignupApproval({ to, allowUrl, cancelUrl, expiresMinutes = 15 }) {
  const user = process.env.MAIL_USER, pass = process.env.MAIL_APP_PASSWORD;
  if (!user || !pass) return false;
  const allow = esc(allowUrl), cancel = esc(cancelUrl), recipient = esc(to);
  const html = `<!doctype html><html><body style="margin:0;padding:28px 12px;background:#080d1d;font-family:Arial,sans-serif;color:#172033">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
  <table role="presentation" width="100%" style="max-width:460px;background:#fff;border-radius:18px;overflow:hidden" cellpadding="0" cellspacing="0">
  <tr><td style="padding:28px 24px;background:linear-gradient(120deg,#3b0764,#6d28d9);color:#fff;text-align:center">
  <div style="font-size:14px;letter-spacing:2px;font-weight:bold">HIM APP</div><h2 style="margin:12px 0 0">Confirm your Gmail</h2></td></tr>
  <tr><td style="padding:26px 24px;line-height:1.6">
  <p>Someone requested a HIM APP account using:</p><p style="font-weight:bold;overflow-wrap:anywhere">${recipient}</p>
  <p>If this was you, continue to the confirmation page and tap ALLOW. If not, choose CANCEL. This request expires in ${Number(expiresMinutes) || 15} minutes.</p>
  <p style="text-align:center;margin:24px 0 12px"><a href="${allow}" style="display:inline-block;background:#15803d;color:#fff;text-decoration:none;font-weight:bold;padding:14px 32px;border-radius:10px">ALLOW</a></p>
  <p style="text-align:center;margin:10px 0 20px"><a href="${cancel}" style="display:inline-block;background:#b91c1c;color:#fff;text-decoration:none;font-weight:bold;padding:12px 30px;border-radius:10px">CANCEL</a></p>
  <p style="font-size:12px;color:#64748b">Tapping a button opens a confirmation page only. It will not automatically open HIM APP. Return to the app yourself after approving.</p>
  </td></tr></table></td></tr></table></body></html>`;
  const text = `HIM APP Gmail confirmation\n\nRequest for: ${to}\n\nUse the ALLOW or CANCEL button in the HTML email. The request expires in ${Number(expiresMinutes) || 15} minutes. After approving, return to HIM APP manually.\n\nIf you did not request this, cancel it or ignore this email.`;
  const tr = nodemailer.createTransport({ service: 'gmail', auth: { user, pass } });
  await tr.sendMail({ from: `"HIM APP" <${user}>`, to, subject: 'Confirm your Gmail for HIM APP', text, html });
  return true;
}
