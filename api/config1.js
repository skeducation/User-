// Compatibility endpoint retained because this path existed in the previous User App build.
// It returns only the public Firebase web configuration and applies the same-origin bot guard.
import { guard } from './_lib/bot.js';
import { webConfig } from './_lib/core.js';

export default function handler(req, res) {
  if (!guard(req, res, { name: 'config1', limit: +process.env.RATE_DATA || 120, allowNav: false })) return;
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).send('window.__HIM_CONFIG=' + JSON.stringify(webConfig()) + ';');
}
