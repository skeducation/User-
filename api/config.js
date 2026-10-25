// Serves the Firebase web config from Vercel environment variables.
// A blocked IP does not even get the database address.
import { webConfig, clientIp, isIpBlocked } from './_lib/core.js';
export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (process.env.FIREBASE_SERVICE_ACCOUNT && await isIpBlocked(clientIp(req))) return res.status(403).send('window.__HIM_BLOCKED=true;');
  } catch (e) { /* DB check failed: still serve config, never lock out everybody */ }
  return res.status(200).send('window.__HIM_CONFIG=' + JSON.stringify(webConfig()) + ';');
}
