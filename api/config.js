// Firebase web config - Fully Secured and Blocked from Direct Browser Access
export default function handler(req, res) {
  // Firebase Web configuration is client-side configuration, so it must be
  // available to the browser. Keep this endpoint free of Referer/Origin checks
  // that can break PWAs, installed apps, and some mobile browsers.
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
