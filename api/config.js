// Firebase web config - Fully Secured and Blocked from Direct Browser Access
import { guard } from './_lib/bot.js';

export default function handler(req, res) {
  // 1. allowNav ko false rakha hai taaki direct browser navigation block rahe
  if (!guard(req, res, { name: 'config', limit: +process.env.RATE_DATA || 120, allowNav: false })) return;

  // (Note: Strict Referer check yahan se hata diya gaya hai taaki Android WebView / mobile browsers mein app freeze na ho)

  const e = process.env;
  const c = { 
    apiKey: e.FIREBASE_API_KEY || '', 
    authDomain: e.FIREBASE_AUTH_DOMAIN || '', 
    databaseURL: e.FIREBASE_DATABASE_URL || '', 
    projectId: e.FIREBASE_PROJECT_ID || '', 
    storageBucket: e.FIREBASE_STORAGE_BUCKET || '', 
    messagingSenderId: e.FIREBASE_MESSAGING_SENDER_ID || '', 
    appId: e.FIREBASE_APP_ID || '' 
  };

  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send('window.__HIM_CONFIG=' + JSON.stringify(c) + ';');
}
