// Firebase web config - Secured against direct browser URL typing, but supports App & Admin Panel
import { guard } from './_lib/bot.js';

export default function handler(req, res) {
  // 1. Direct browser navigation block karne ke liye guard
  if (!guard(req, res, { name: 'config', limit: +process.env.RATE_DATA || 120, allowNav: false })) return;

  const referer = req.headers.referer || '';
  const host = req.headers.host || '';
  
  // 2. Flexible Referer Check: 
  // Yeh ensure karega ki request ya toh aapke current host se ho, 
  // ya aapke Vercel project (skeduation) se ho taaki admin panel block na ho.
  const isValidSource = referer.includes(host) || referer.includes('skeduation') || referer.includes('vercel.app');

  if (referer && !isValidSource) {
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
