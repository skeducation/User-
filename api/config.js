// Firebase web config - Fully Secured and Blocked from Direct Browser Access
import { guard } from './_lib/bot.js';

export default function handler(req, res) {
  // 1. allowNav ko false kar diya taaki direct browser navigation block ho jaye
  if (!guard(req, res, { name: 'config', limit: +process.env.RATE_DATA || 120, allowNav: false })) return;

  // 2. Referer Check: Ye ensure karega ki request sirf aapki apni website se aayi hai
  const referer = req.headers.referer || '';
  const host = req.headers.host || '';
  
  // Agar request website ke domain se match nahi karti, toh access deny kar dein
  let refHost = '';
  try { refHost = new URL(referer).host; } catch (e) {}
  if (refHost !== host) {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    return res.status(403).send('// Access Denied');
  }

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
