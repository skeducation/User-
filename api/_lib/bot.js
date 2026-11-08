// Bot / scraper shield for the user site API (no database needed, best-effort per server instance).
function clientIp(req) {
  const h = req.headers || {};
  const ip = h['x-vercel-forwarded-for'] || h['x-real-ip'] || String(h['x-forwarded-for'] || '').split(',')[0] || '';
  return String(ip).trim().replace(/^::ffff:/, '') || 'unknown';
}

const BAD_UA = /(curl|wget|python|aiohttp|httpx|requests|scrapy|go-http|java\/|okhttp|libwww|axios|node-fetch|undici|postman|insomnia|httpclient|apache-http|headless|phantom|selenium|puppeteer|playwright|\bbot\b|spider|crawl|scraper|http-client|fetch\/)/i;
const hits = new Map(), strikes = new Map(), bans = new Map();

function deny(res, code, why) { res.setHeader('Cache-Control', 'no-store'); res.status(code).json({ ok: false, error: why }); return false; }

// Returns true if the request may continue. Otherwise the response is already sent.
//  - allowNav: also allow opening the URL directly in the address bar (used by /api/config so you can test it)
export function guard(req, res, { name, limit = 60, allowNav = false }) {
  const h = req.headers || {}, ip = clientIp(req), now = Date.now();
  const ban = bans.get(ip);
  if (ban && ban > now) return deny(res, 429, 'slow_down');

  const ua = String(h['user-agent'] || '');
  if (ua.length < 20 || BAD_UA.test(ua)) return deny(res, 403, 'bot');

  // Same-origin check. Some Android WebViews omit or misreport Sec-Fetch-Site;
  // prefer a matching Origin/Referer when present, then fall back to Fetch Metadata.
  const sfs = String(h['sec-fetch-site'] || '').toLowerCase();
  const reqHost = String(h.host || '').toLowerCase();
  let sourceHost = '';
  try { sourceHost = new URL(h.origin || h.referer || '').host.toLowerCase(); } catch (e) {}
  const sourceMatches = !!(reqHost && sourceHost && sourceHost === reqHost);
  let ok = sourceMatches || sfs === 'same-origin' || sfs === 'same-site' || (allowNav && sfs === 'none');
  if (!ok) return deny(res, 403, 'bot');

  // rate limit per IP + endpoint (1 minute window)
  const k = ip + '|' + name, arr = (hits.get(k) || []).filter((t) => now - t < 60000);
  if (arr.length >= limit) {
    const s = (strikes.get(ip) || 0) + 1; strikes.set(ip, s);
    if (s >= 3) { bans.set(ip, now + 10 * 60e3); strikes.delete(ip); } // 3 bursts -> 10 minute ban
    return deny(res, 429, 'slow_down');
  }
  arr.push(now); hits.set(k, arr);
  if (hits.size > 5000) { hits.clear(); }
  return true;
}
