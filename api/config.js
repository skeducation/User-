// Browser Firebase bootstrap configuration.
// This endpoint intentionally exposes ONLY the public Firebase Web SDK fields.
// It does NOT expose service-account keys, admin tokens, private keys, or other secrets.
// Direct URL navigation is blocked; the config is served only when requested from the app.
import { guard } from '../lib/bot.js';

const APP_HOSTS = new Set([
  'himapps000122.vercel.app',
  'user-study-him.vercel.app',
  'user-git-main-study-him.vercel.app',
  'himtb-qds62zwjk-study-him.vercel.app'
]);

export default function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ ok: false });

  const h = req.headers || {};
  const host = String(h.host || '').toLowerCase().split(':')[0];
  if (!APP_HOSTS.has(host)) return res.status(403).json({ ok: false });

  // Never allow someone to open /api/config.js directly in the address bar.
  // Legitimate <script> / same-origin requests carry browser fetch metadata or a same-origin referrer.
  const dest = String(h['sec-fetch-dest'] || '').toLowerCase();
  const site = String(h['sec-fetch-site'] || '').toLowerCase();
  const origin = String(h.origin || '').toLowerCase();
  const referer = String(h.referer || '').toLowerCase();
  const sameOrigin = origin === 'https://' + host ||
    referer.startsWith('https://' + host + '/') ||
    referer === 'https://' + host;

  if (dest === 'document' || (dest !== 'script' && !sameOrigin && site !== 'same-origin')) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(403).json({ ok: false, error: 'forbidden' });
  }

  if (!guard(req, res, { name: 'config', limit: 30 })) return;

  const e = process.env;
  const pick = (name) => {
    const v = e[name];
    return typeof v === 'string' ? v.trim() : '';
  };

  // STRICT ALLOWLIST: only values that Firebase Web SDK legitimately needs.
  const c = Object.freeze({
    apiKey: pick('FIREBASE_API_KEY'),
    // Use the Firebase project's canonical Auth domain. This avoids the custom-domain
    // /__/auth reverse-proxy state mismatch seen during Google sign-in.
    authDomain: 'himapp-75346.firebaseapp.com',
    databaseURL: pick('FIREBASE_DATABASE_URL'),
    projectId: pick('FIREBASE_PROJECT_ID'),
    storageBucket: pick('FIREBASE_STORAGE_BUCKET'),
    messagingSenderId: pick('FIREBASE_MESSAGING_SENDER_ID'),
    appId: pick('FIREBASE_APP_ID'),
    googleClientId: pick('GOOGLE_CLIENT_ID')
  });

  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");

  return res.status(200).send('window.__HIM_CONFIG=' + JSON.stringify(c) + ';');
}
