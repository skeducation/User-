// Firebase web config from Vercel environment variables (bot shield applied).
import { guard } from './_lib/bot.js';
export default function handler(req, res) {
  if (!guard(req, res, { name: 'config', limit: +process.env.RATE_DATA || 120, allowNav: true })) return;
  const e = process.env;
  const c = { apiKey: e.FIREBASE_API_KEY || '', authDomain: e.FIREBASE_AUTH_DOMAIN || '', databaseURL: e.FIREBASE_DATABASE_URL || '', projectId: e.FIREBASE_PROJECT_ID || '', storageBucket: e.FIREBASE_STORAGE_BUCKET || '', messagingSenderId: e.FIREBASE_MESSAGING_SENDER_ID || '', appId: e.FIREBASE_APP_ID || '' };
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send('window.__HIM_CONFIG=' + JSON.stringify(c) + ';');
}
