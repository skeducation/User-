// Serves user-visible app content only after Firebase ID-token + account checks.
// IMPORTANT: this endpoint uses the server-side Firebase service account, so RTDB
// Rules do NOT protect this route. The response itself must therefore be treated
// as an authorization boundary.
//
//   GET /api/data?p=apks|banners|testMeta|testSeries
//   GET /api/data?p=testQs&id=<testId>
import { createHash, createHmac, timingSafeEqual, randomBytes, scryptSync, pbkdf2Sync } from 'node:crypto';
import { guard } from '../lib/bot.js';
import { verifyIdToken, allowedUid, dbGet, dbSet, dbDel, dbGetEtag, dbPutIfMatch } from '../lib/fb.js';
import { clientIp, isVpnIp } from '../lib/core.js';


async function configEndpoint(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ ok: false });
  const h = req.headers || {};
  const host = String(h.host || '').toLowerCase().split(':')[0];
  const allowed = new Set(['himapps000122.vercel.app','user-study-him.vercel.app','user-git-main-study-him.vercel.app','himtb-qds62zwjk-study-him.vercel.app']);
  if (!allowed.has(host)) return res.status(403).json({ ok: false });
  const dest = String(h['sec-fetch-dest'] || '').toLowerCase();
  const site = String(h['sec-fetch-site'] || '').toLowerCase();
  const origin = String(h.origin || '').toLowerCase();
  const referer = String(h.referer || '').toLowerCase();
  const sameOrigin = origin === 'https://' + host || referer.startsWith('https://' + host + '/') || referer === 'https://' + host;
  if (dest === 'document' || (dest !== 'script' && !sameOrigin && site !== 'same-origin')) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(403).json({ ok: false, error: 'forbidden' });
  }
  if (!guard(req, res, { name: 'config', limit: 30 })) return;
  const e = process.env, pick = name => typeof e[name] === 'string' ? e[name].trim() : '';
  const c = Object.freeze({
    apiKey: pick('FIREBASE_API_KEY'),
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

const OK = { apks: 1, banners: 1, testMeta: 1, testSeries: 1, testQs: 1, socialLinks: 1, zoneContent: 1 };

// Never send these kinds of fields to the browser. They are not needed by the
// normal UI and are especially dangerous if an internal record is accidentally
// added under a public-facing node.
const PRIVATE_KEY = /^(?:password|passwd|secret|private.?key|service.?account|access.?token|refresh.?token|id.?token|api.?key)$/i;

// For a VIP item that the current user is not entitled to open, remove every
// common direct-download/link field. Do not remove ordinary banner/image URLs.
const DOWNLOAD_KEY = /^(?:url|download|download.?url|direct.?url|file.?url|source.?url|telegram.?url)$/i;

function scrub(value, { hideDownloads = false } = {}) {
  if (Array.isArray(value)) return value.map((v) => scrub(v, { hideDownloads }));
  if (!value || typeof value !== 'object') return value;

  const out = {};
  for (const [key, val] of Object.entries(value)) {
    if (PRIVATE_KEY.test(key)) continue;
    if (hideDownloads && DOWNLOAD_KEY.test(key)) {
      out[key] = '';
      continue;
    }
    out[key] = scrub(val, { hideDownloads });
  }
  return out;
}

function vipAlive(x) {
  return !!x && x.status === 'active' &&
    (x.lifetime === true || Number(x.expiresAt || 0) > Date.now());
}

function requestPlatform(req) {
  const ua = String(req.headers?.['user-agent'] || '');
  return /Android/i.test(ua) ? 'android'
    : /iPhone|iPad|iPod/i.test(ua) ? 'ios'
    : 'web';
}


const MAINT_COOKIE = 'him_maint';
const MAINT_SESSION_MS = 12 * 60 * 60 * 1000;
const MAINT_WINDOW_MS = 15 * 60 * 1000;
const MAINT_MAX_ATTEMPTS = 5;
const maintSha = value => createHash('sha256').update(String(value)).digest('hex');
function maintCookie(req) {
  const raw = String(req.headers?.cookie || '');
  for (const part of raw.split(/;\s*/)) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i) === MAINT_COOKIE) return part.slice(i + 1);
  }
  return '';
}
function maintEqual(a, b, encoding='utf8') {
  const x = Buffer.from(String(a || ''), encoding), y = Buffer.from(String(b || ''), encoding);
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
}
function maintPasswordOk(given, record) {
  if (!record || !given || given.length > 128) return false;
  if (record.algo === 'pbkdf2-sha256' && record.salt && record.passwordHash) {
    const iter = Math.max(10000, Math.min(500000, Number(record.iter) || 120000));
    const actual = pbkdf2Sync(given, Buffer.from(record.salt, 'base64'), iter, 32, 'sha256').toString('base64');
    return maintEqual(actual, record.passwordHash);
  }
  return maintEqual(maintSha(given), record.passwordHash || '');
}
function maintOriginOk(req) {
  if (req.headers?.['x-requested-with'] !== 'him-maintenance') return false;
  const origin = req.headers?.origin;
  if (!origin) return false;
  try { return new URL(origin).host === String(req.headers?.host || ''); } catch { return false; }
}
function maintSetCookie(res, token, age) {
  res.setHeader('Set-Cookie', MAINT_COOKIE + '=' + token + '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=' + age);
}
async function maintSession(req) {
  const token = maintCookie(req);
  const clientSession = String(req.headers?.['x-him-maint-session'] || '');
  if (!/^[a-f0-9]{64}$/.test(token) || !/^[a-f0-9]{64}$/.test(clientSession)) return null;
  const hash = maintSha(token);
  const session = await dbGet('private/maintenanceSessions/' + hash);
  if (!session || Number(session.expiresAt) <= Date.now() ||
      !maintEqual(session.clientSessionHash || '', maintSha(clientSession))) {
    if (session && Number(session.expiresAt) <= Date.now()) await dbDel('private/maintenanceSessions/' + hash).catch(() => {});
    return null;
  }
  return { hash, session };
}
async function maintLog(req, result, deviceHash) {
  const at = Date.now(), id = at + '-' + randomBytes(5).toString('hex');
  await dbSet('private/maintenanceAccessLogs/' + id, {
    at, result, deviceHash, ip: clientIp(req),
    userAgent: String(req.headers?.['user-agent'] || '').slice(0, 200)
  }).catch(e => console.error('Maintenance log write failed:', e?.message));
}
async function maintenanceEndpoint(req, res) {
  const send = (status, data) => {
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate, max-age=0');
    return res.status(status).json(data);
  };
  if (req.method === 'GET' && String(req.query?.mode || '') === 'guard') {
    const [maintenance, session] = await Promise.all([
      dbGet('settings/maintenance'), maintSession(req)
    ]);
    return send(200, {
      enabled: maintenance?.enabled === true || maintenance?.enabled === 'true',
      reason: String(maintenance?.reason || '').slice(0, 300),
      admin: !!session
    });
  }
  if (req.method !== 'POST') return send(405, { ok: false, error: 'method_not_allowed' });
  if (!maintOriginOk(req)) return send(403, { ok: false, error: 'bad_origin' });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  if (!body || typeof body !== 'object') body = {};
  if (body.action === 'logout') {
    const session = await maintSession(req);
    if (session) await dbDel('private/maintenanceSessions/' + session.hash).catch(() => {});
    maintSetCookie(res, '', 0);
    return send(200, { ok: true });
  }
  if (body.action !== 'login') return send(400, { ok: false, error: 'bad_action' });
  const password = String(body.password || '');
  if (!password || password.length > 128) return send(400, { ok: false, error: 'invalid_password' });
  const ip = clientIp(req), ipHash = maintSha(ip);
  const deviceHash = maintSha(ip + '|' + String(req.headers?.['user-agent'] || '').slice(0, 200));
  const attemptPath = 'private/maintenanceLoginAttempts/' + ipHash;
  const previous = await dbGet(attemptPath).catch(() => null) || {};
  const now = Date.now();
  if (Number(previous.lockUntil) > now) {
    await maintLog(req, 'locked', deviceHash);
    return send(429, { ok: false, error: 'locked', retryAfter: Math.ceil((previous.lockUntil - now) / 1000) });
  }
  const record = await dbGet('private/maintenanceAdmin');
  if (!maintPasswordOk(password, record)) {
    const sameWindow = Number(previous.windowStart) > now - MAINT_WINDOW_MS;
    const windowStart = sameWindow ? Number(previous.windowStart) : now;
    const failures = (sameWindow ? Number(previous.failures) : 0) + 1;
    const lockUntil = failures >= MAINT_MAX_ATTEMPTS ? now + MAINT_WINDOW_MS : 0;
    await dbSet(attemptPath, { windowStart, failures, lockUntil, updatedAt: now });
    const devicePath = 'private/maintenanceDeviceSecurity/' + deviceHash;
    const device = await dbGet(devicePath).catch(() => null) || {};
    await dbSet(devicePath, {
      deviceHash, wrongRounds: (Number(device.wrongRounds) || 0) + 1,
      lockUntil, permanentBan: false, ip,
      userAgent: String(req.headers?.['user-agent'] || '').slice(0, 200), lastAttempt: now
    }).catch(() => {});
    await maintLog(req, lockUntil ? 'locked' : 'wrong_password', deviceHash);
    return send(lockUntil ? 429 : 403, { ok: false, error: lockUntil ? 'locked' : 'wrong_password' });
  }
  await dbDel(attemptPath).catch(() => {});
  await dbSet('private/maintenanceDeviceSecurity/' + deviceHash, {
    deviceHash, wrongRounds: 0, lockUntil: 0, permanentBan: false, ip,
    userAgent: String(req.headers?.['user-agent'] || '').slice(0, 200), lastAttempt: now
  }).catch(() => {});
  const clientSession = String(req.headers?.['x-him-maint-session'] || '');
  if (!/^[a-f0-9]{64}$/.test(clientSession)) return send(400, { ok: false, error: 'invalid_session' });
  const token = randomBytes(32).toString('hex'), hash = maintSha(token), expiresAt = now + MAINT_SESSION_MS;
  await dbSet('private/maintenanceSessions/' + hash, {
    createdAt: now, expiresAt, ip, clientSessionHash: maintSha(clientSession),
    userAgent: String(req.headers?.['user-agent'] || '').slice(0, 200)
  });
  maintSetCookie(res, token, Math.floor(MAINT_SESSION_MS / 1000));
  await maintLog(req, 'success', deviceHash);
  return send(200, { ok: true, expiresAt });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (!['GET', 'HEAD', 'POST'].includes(req.method)) return res.status(405).json({ ok: false });

  const p = String((req.query && req.query.p) || '');
  if (p === 'config') return configEndpoint(req, res);
  const isMaintenance = p === 'maintenance';
  const isPublicBanners = req.method === 'GET' && p === 'banners';
  const isPublicZoneContent = req.method === 'GET' && p === 'zoneContent';
  // This endpoint is called only by the authenticated Telegram bot server.
  // Its shared-secret check below is the authorization boundary; browser bot
  // detection must not reject the server-to-server request before that check.
  const isTelegramCallback = req.method === 'POST' && p === 'telegramBotCallback';
  const isShortLink = req.method === 'GET' && p === 'shortLink';
  const isSiteProxy = ['GET','HEAD','POST'].includes(req.method) && p === 'siteProxy';
  if (!isTelegramCallback && !isMaintenance && !isPublicBanners && !isPublicZoneContent && !guard(req, res, { name: 'data', limit: +process.env.RATE_DATA || 120 })) return;
  const isClick = req.method === 'POST' && p === 'communityClick';
  const isCount = req.method === 'GET' && p === 'communityCount';
  const isJoinReminder = p === 'joinReminder';
  const isJoinReminderDismiss = req.method === 'POST' && p === 'joinReminderDismiss';
  const isJoinReminderReset = req.method === 'POST' && p === 'joinReminderReset';
  const isTelegramVerify = req.method === 'POST' && p === 'telegramVerify';
  const isTelegramStart = req.method === 'POST' && p === 'telegramStart';
  const isTelegramStatus = req.method === 'GET' && p === 'telegramStatus';
  const isCommunityBypassVerify = req.method === 'POST' && p === 'communityBypassVerify';
  const isCommunityBypassCheck = req.method === 'GET' && p === 'communityBypassCheck';
  const isJoinStart = req.method === 'POST' && isJoinReminder;

  // Network-level bot/VPN filtering is only an extra layer; authentication below
  // remains mandatory and is the real authorization check. The authenticated
  // server-to-server Telegram callback is exempt from the browser IP filter.
  if (!isTelegramCallback && !isMaintenance && !isPublicBanners && !isPublicZoneContent && await isVpnIp(clientIp(req))) {
    return res.status(403).json({ ok: false, error: 'vpn_blocked' });
  }
  if (!(OK[p] || isMaintenance || isPublicZoneContent || isClick || isCount || isJoinReminder || isJoinReminderDismiss || isJoinReminderReset || isTelegramVerify || isTelegramStart || isTelegramStatus || isCommunityBypassVerify || isCommunityBypassCheck || isTelegramCallback || isShortLink || isSiteProxy)) return res.status(400).json({ ok: false, error: 'bad_path' });

  if (isMaintenance) {
    try { return await maintenanceEndpoint(req, res); }
    catch (e) { console.error('Maintenance endpoint failed:', e?.message || e); return res.status(503).json({ ok: false, error: 'maintenance_check_unavailable' }); }
  }

  // Public Free Batches banners are display-only content. Allow anonymous GET
  // so logged-out visitors can see the Admin-managed banner; writes remain
  // behind the authenticated Admin API and all returned records are scrubbed.
  if (req.method === 'GET' && p === 'banners') {
    try {
      const banners = await dbGet('banners');
      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
      return res.status(200).json(scrub(banners || {}));
    } catch (e) {
      console.error('Public banners lookup failed:', e && e.message || e);
      return res.status(502).json({ ok: false, error: 'db' });
    }
  }

  if (isPublicZoneContent) {
    try {
      const content = await dbGet('zoneContent');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      return res.status(200).json(scrub(content || {}));
    } catch (e) {
      console.error('Public zone content lookup failed:', e?.message || e);
      return res.status(502).json({ ok: false, error: 'db' });
    }
  }

  let platform = '';
  if (isClick || isCount || isJoinStart) {
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
    platform = String((isClick || isJoinStart ? body?.platform : req.query?.platform) || '').toLowerCase();
    if ((isClick || isCount || isJoinStart) && !['telegram', 'youtube', 'whatsapp'].includes(platform)) return res.status(400).json({ ok: false, error: 'bad_platform' });
  }

  let path = p === 'socialLinks' ? 'settings/socialLinks/main' : p;
  if (p === 'testQs') {
    const id = String((req.query && req.query.id) || '');
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) {
      return res.status(400).json({ ok: false, error: 'bad_id' });
    }
    path = 'testQs/' + id;
  }


  if (isTelegramCallback) {
    const expected = String(process.env.TELEGRAM_BOT_CALLBACK_SECRET || "");
    const supplied = String(req.headers?.["x-himapp-bot-secret"] || "");
    const a = Buffer.from(expected), b = Buffer.from(supplied);
    if (!expected || a.length !== b.length || !timingSafeEqual(a, b)) return res.status(401).json({ ok: false, error: "callback_unauthorized" });
    let body = req.body;
    if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
    const token = String(body?.token || "");
    const telegramId = String(body?.telegramId || "");
    const phoneNumber = String(body?.phoneNumber || "").replace(/[^0-9+]/g, "");
    if (!/^[a-f0-9]{48}$/i.test(token) || !/^[0-9]{1,20}$/.test(telegramId) || !/^\+?[0-9]{7,20}$/.test(phoneNumber)) {
      return res.status(400).json({ ok: false, error: "callback_payload_invalid" });
    }
    const hash = createHash("sha256").update(token).digest("hex");
    const pending = await dbGet("telegramPending/" + hash);
    if (!pending || Number(pending.expiresAt || 0) < Date.now()) return res.status(410).json({ ok: false, error: "verification_expired" });
    if (pending.status === "verified" && String(pending.telegramId || "") !== telegramId) {
      return res.status(409).json({ ok: false, error: "token_already_used" });
    }
    if (pending.status === "verified" && String(pending.phoneNumber || "") !== phoneNumber) {
      return res.status(409).json({ ok: false, error: "token_already_used" });
    }
    const verifiedAt = Number(pending.verifiedAt || Date.now());
    await dbSet("telegramPending/" + hash, {
      ...pending, status: "verified", telegramId, phoneNumber,
      username: String(body?.username || "").slice(0, 64),
      firstName: String(body?.firstName || "").slice(0, 128), verifiedAt
    });
    const userRecord = await dbGet("users/" + pending.uid) || {};
    const accountRecord = await dbGet("accounts/" + pending.uid) || {};
    const appName = String(userRecord.name || accountRecord.name || userRecord.displayName || accountRecord.displayName || "").slice(0, 128);
    await dbSet("users/" + pending.uid, {
      ...userRecord,
      telegramId,
      telegramUsername: String(body?.username || "").replace(/^@/, "").slice(0, 64),
      telegramName: String(body?.firstName || "").slice(0, 128),
      telegramPhone: phoneNumber,
      telegramPhoneVerified: true,
      telegramPhoneVerifiedAt: verifiedAt
    });
    return res.status(200).json({ ok: true, appName });
  }

  if (isSiteProxy) {
    const id = String(req.query?.id || '').trim();
    if (!/^[a-f0-9]{18}$/.test(id)) return res.status(404).send('Custom link not found');
    try {
      const mapping = await dbGet('siteShortLinks/' + id);
      if (!mapping || mapping.active === false || !/^[A-Za-z0-9_-]{1,120}$/.test(String(mapping.siteId || ''))) return res.status(404).send('Custom link not found');
      const site = await dbGet('apks/' + mapping.siteId);
      if (!site || site.active === false) return res.status(404).send('Site unavailable');
      const base = new URL(String(site.url || ''));
      if (base.protocol !== 'https:' || base.username || base.password) return res.status(400).send('Only public HTTPS sites are supported');
      const rawPath = req.query?.path;
      const tail = Array.isArray(rawPath) ? rawPath.join('/') : String(rawPath || '');
      if (!base.pathname.endsWith('/')) base.pathname += '/';
      const target = new URL(tail.replace(/^\/+/, ''), base);
      const incomingQuery = new URL(req.url, 'https://himapps.invalid').searchParams;
      for (const [key, value] of incomingQuery) if (!['p','id','path'].includes(key)) target.searchParams.append(key, value);
      if (target.origin !== base.origin) return res.status(403).send('Blocked upstream host');
      const headers = new Headers();
      for (const key of ['accept','accept-language','content-type','user-agent','range']) {
        const value = req.headers?.[key];
        if (value) headers.set(key, Array.isArray(value) ? value.join(',') : String(value));
      }
      headers.set('referer', base.origin + '/');
      headers.set('origin', base.origin);
      const init = { method: req.method, headers, redirect: 'manual' };
      if (req.method === 'POST') {
        const body = req.body;
        if (typeof body === 'string' || Buffer.isBuffer(body)) init.body = body;
        else if (body && typeof body === 'object') {
          init.body = JSON.stringify(body);
          if (!headers.has('content-type')) headers.set('content-type','application/json');
        }
      }
      const upstream = await fetch(target.toString(), init);
      const location = upstream.headers.get('location');
      const upstreamType = String(upstream.headers.get('content-type') || '');
      res.status(upstream.status);
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Referrer-Policy','no-referrer');
      res.setHeader('X-Content-Type-Options','nosniff');
      if (location) {
        let next = location;
        try {
          const resolved = new URL(location, target);
          if (resolved.origin === base.origin) next = '/app/' + id + resolved.pathname + resolved.search + resolved.hash;
        } catch {}
        res.setHeader('Location', next);
      }
      const setCookie = upstream.headers.getSetCookie ? upstream.headers.getSetCookie() : (upstream.headers.get('set-cookie') ? [upstream.headers.get('set-cookie')] : []);
      if (setCookie.length) {
        res.setHeader('Set-Cookie', setCookie.map(cookie => cookie
          .replace(/;\s*Domain=[^;]*/ig,'')
          .replace(/;\s*Path=[^;]*/ig,'')
          + '; Path=/; Secure; SameSite=Lax'));
      }
      for (const key of ['content-type','content-language','last-modified','etag','accept-ranges']) {
        const value = upstream.headers.get(key);
        if (value) res.setHeader(key,value);
      }
      if (req.method === 'HEAD' || upstream.status === 204 || upstream.status === 304 || (upstream.status >= 300 && upstream.status < 400)) return res.end();
      const buffer = Buffer.from(await upstream.arrayBuffer());
      if (/text\/html|application\/(?:xhtml\+xml)/i.test(upstreamType)) {
        let html = buffer.toString('utf8');
        const prefix = '/app/' + id;
        html = html.split(base.origin).join(prefix);
        html = html.replace(/(\b(?:href|src|action|poster|data-src)\s*=\s*["'])\/(?!\/)/gi, '$1' + prefix + '/');
        html = html.replace(/url\(\s*(["']?)\/(?!\/)/gi, 'url($1' + prefix + '/');
        res.end(html);
        return;
      }
      if (/text\/css/i.test(upstreamType)) {
        let css = buffer.toString('utf8');
        css = css.split(base.origin).join('/app/' + id);
        css = css.replace(/url\(\s*(["']?)\/(?!\/)/gi, 'url($1/app/' + id + '/');
        res.end(css);
        return;
      }
      return res.end(buffer);
    } catch (e) {
      console.error('HIM site proxy failed:', e && e.message || e);
      return res.status(502).send('Website could not be loaded through the custom link.');
    }
  }

  if (isShortLink) {
    const id = String(req.query?.id || '').trim();
    if (!/^[a-f0-9]{18}$/.test(id)) return res.status(404).send('Link not found');
    try {
      const mapping = await dbGet('siteShortLinks/' + id);
      if (!mapping || mapping.active === false || !/^[A-Za-z0-9_-]{1,120}$/.test(String(mapping.siteId || ''))) return res.status(404).send('Link not found');
      const site = await dbGet('apks/' + mapping.siteId);
      if (!site || site.active === false) return res.status(404).send('Site unavailable');
      let target;
      try { target = new URL(String(site.url || '')); } catch (e) { return res.status(404).send('Site link unavailable'); }
      if (target.protocol !== 'https:') return res.status(404).send('Only secure site links are supported');
      res.setHeader('Referrer-Policy', 'no-referrer');
      return res.status(200).json({ok:true,url:target.toString(),name:String(site.name||'').slice(0,120)});
    } catch (e) {
      console.error('HIM unique link lookup failed:', e && e.message || e);
      return res.status(503).send('Link temporarily unavailable. Please try again.');
    }
  }

  const u = await verifyIdToken(req);
  if (!u) return res.status(401).json({ ok: false, error: 'login_required' });

  try {
    // Only registered, non-blocked accounts may use this service-account-backed API.
    if (!(await allowedUid(u.uid))) {
      return res.status(403).json({ ok: false, error: 'not_allowed' });
    }

    res.setHeader('Cache-Control', 'private, no-store');

    if (isCommunityBypassVerify) {
      let body=req.body;
      if(typeof body==='string'){try{body=JSON.parse(body)}catch{body={}}}
      const given=String(body?.password||'');
      if(!given||given.length>128)return res.status(400).json({ok:false,error:'invalid_password'});
      const cfg=await dbGet('settings/communityBypass');
      if(!cfg||cfg.enabled!==true||!cfg.salt||!cfg.hash)return res.status(403).json({ok:false,error:'not_configured'});
      const expected=Buffer.from(String(cfg.hash),'hex'),actual=scryptSync(given,String(cfg.salt),64);
      if(expected.length!==actual.length||!timingSafeEqual(expected,actual))return res.status(403).json({ok:false,error:'wrong_password'});
      const token=randomBytes(32).toString('hex'),hash=createHash('sha256').update(token).digest('hex'),expiresAt=Date.now()+12*60*60*1000;
      await dbSet('communityBypassSessions/'+hash,{uid:u.uid,expiresAt,createdAt:Date.now()});
      return res.status(200).json({ok:true,token,expiresAt});
    }
    if (isCommunityBypassCheck) {
      const token=String(req.headers?.['x-him-community-bypass']||'');
      if(!/^[a-f0-9]{64}$/.test(token))return res.status(200).json({ok:true,valid:false});
      const hash=createHash('sha256').update(token).digest('hex'),session=await dbGet('communityBypassSessions/'+hash);
      const valid=!!session&&session.uid===u.uid&&Number(session.expiresAt)>Date.now();
      if(!valid&&session)await dbDel('communityBypassSessions/'+hash);
      return res.status(200).json({ok:true,valid});
    }
    if (isTelegramStart) {
      const token = randomBytes(24).toString('hex');
      const hash = createHash('sha256').update(token).digest('hex');
      const expiresAt = Date.now() + 10 * 60 * 1000;
      const reminder = await dbGet('joinReminders/' + u.uid) || {};
      const reminderVersion = Math.max(0, Number(reminder.version) || 0);
      await dbSet('telegramPending/' + hash, { uid: u.uid, reminderVersion, createdAt: Date.now(), expiresAt, status: 'pending' });
      return res.status(200).json({ ok: true, expiresAt, botUrl: 'https://t.me/HIM_APP_BOT?start=' + token });
    }
    if (isTelegramStatus) {
      const token = String(req.query?.token || '');
      if (!/^[a-f0-9]{48}$/.test(token)) return res.status(400).json({ ok: false, error: 'bad_token' });
      const hash = createHash('sha256').update(token).digest('hex');
      const pending = await dbGet('telegramPending/' + hash);
      if (!pending || pending.uid !== u.uid || Number(pending.expiresAt || 0) < Date.now()) {
        return res.status(410).json({ ok: false, error: 'token_expired' });
      }
      if (pending.status === 'verified') {
        const basePath = 'joinReminders/' + u.uid;
        const current = await dbGetEtag(basePath);
        const value = current.value && typeof current.value === 'object' ? current.value : {};
        const version = Math.max(0, Number(value.version) || 0);
        if (Number(pending.reminderVersion ?? 0) !== version) {
          return res.status(200).json({ ok: true, verified: false, stale: true, version });
        }
        const currentProgress = Number(value.progressVersion ?? 0) === version && value.progress && typeof value.progress === 'object' ? value.progress : {};
        const oldTelegram = currentProgress.telegram && typeof currentProgress.telegram === 'object' ? currentProgress.telegram : {};
        const progress = { ...currentProgress, telegram: { ...oldTelegram, verified: true, telegramId: String(pending.telegramId || ''), verifiedAt: Number(pending.verifiedAt || Date.now()) } };
        const saved = await dbPutIfMatch(basePath, { ...value, progress, progressVersion: version, updatedAt: Date.now() }, current.etag);
        if (!saved.ok) return res.status(409).json({ ok: false, error: 'retry' });
        return res.status(200).json({ ok: true, verified: true, telegramId: String(pending.telegramId || '') });
      }
      return res.status(200).json({ ok: true, verified: false, expiresAt: pending.expiresAt });
    }

    if (isTelegramVerify) {
      const botToken = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
      if (!botToken) return res.status(503).json({ ok: false, error: 'telegram_not_configured' });
      let body = req.body;
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
      const auth = body && typeof body === 'object' ? body : {};
      const suppliedHash = String(auth.hash || '');
      const authDate = Number(auth.auth_date || 0);
      const telegramId = String(auth.id || '');
      if (!/^[0-9]{1,20}$/.test(telegramId) || !/^[a-f0-9]{64}$/i.test(suppliedHash) ||
          !Number.isSafeInteger(authDate) || authDate <= 0 || Math.abs(Date.now() / 1000 - authDate) > 86400) {
        return res.status(400).json({ ok: false, error: 'telegram_auth_invalid' });
      }
      const checkString = Object.keys(auth).filter((k) => k !== 'hash' && auth[k] !== undefined && auth[k] !== null)
        .sort().map((k) => k + '=' + String(auth[k])).join('\n');
      const secretKey = createHash('sha256').update(botToken).digest();
      const expectedHash = createHmac('sha256', secretKey).update(checkString).digest();
      const actualHash = Buffer.from(suppliedHash, 'hex');
      if (actualHash.length !== expectedHash.length || !timingSafeEqual(actualHash, expectedHash)) {
        return res.status(401).json({ ok: false, error: 'telegram_auth_invalid' });
      }
      const checkUrl = 'https://api.telegram.org/bot' + botToken + '/getChatMember?chat_id=%40HIMAPPS&user_id=' + encodeURIComponent(telegramId);
      const memberResponse = await fetch(checkUrl, { method: 'GET', headers: { Accept: 'application/json' } });
      const memberResult = await memberResponse.json().catch(() => ({}));
      if (!memberResponse.ok || memberResult.ok !== true) {
        return res.status(503).json({ ok: false, error: 'telegram_membership_check_unavailable' });
      }
      const member = memberResult.result || {};
      const isMember = ['creator', 'administrator', 'member'].includes(String(member.status || '')) ||
        (member.status === 'restricted' && member.is_member === true);
      if (!isMember) return res.status(403).json({ ok: false, error: 'telegram_not_member' });
      const basePath = 'joinReminders/' + u.uid;
      for (let i = 0; i < 5; i++) {
        const current = await dbGetEtag(basePath);
        const value = current.value && typeof current.value === 'object' ? current.value : {};
        const version = Math.max(0, Number(value.version) || 0);
        const currentProgress = Number(value.progressVersion ?? 0) === version && value.progress && typeof value.progress === 'object' ? value.progress : {};
        const oldTelegram = currentProgress.telegram && typeof currentProgress.telegram === 'object' ? currentProgress.telegram : {};
        const progress = { ...currentProgress, telegram: { ...oldTelegram, verified: true, telegramId, verifiedAt: Date.now() } };
        const saved = await dbPutIfMatch(basePath, { ...value, progress, progressVersion: version, updatedAt: Date.now() }, current.etag);
        if (saved.ok) return res.status(200).json({ ok: true, verified: true });
      }
      return res.status(409).json({ ok: false, error: 'retry' });
    }

    if (isJoinReminderReset) {
      const basePath = 'joinReminders/' + u.uid;
      for (let i = 0; i < 5; i++) {
        const current = await dbGetEtag(basePath);
        const value = current.value && typeof current.value === 'object' ? current.value : {};
        const version = Math.max(0, Number(value.version) || 0) + 1;
        const saved = await dbPutIfMatch(basePath, {
          version, progress: {}, progressVersion: version,
          dismissedVersion: null, updatedAt: Date.now(), updatedBy: 'user-clear'
        }, current.etag);
        if (saved.ok) return res.status(200).json({ ok: true, version, progress: {} });
      }
      return res.status(409).json({ ok: false, error: 'retry' });
    }

    if (isJoinReminderDismiss) {
      const basePath = 'joinReminders/' + u.uid;
      const links = await dbGet('settings/socialLinks/main') || {};
      // Read signup metadata before entering the ETag loop. The previous code
      // referenced "value" here before it was declared inside that loop,
      // throwing a ReferenceError and leaving the client on "Saving".
      const reminderMeta = await dbGet(basePath) || {};
      const required = ['youtube', 'whatsapp'];
      if (reminderMeta.requiredBySignup === true || links.telegramRequired === true) required.unshift('telegram');
      for (let i = 0; i < 5; i++) {
        const current = await dbGetEtag(basePath);
        const value = current.value && typeof current.value === 'object' ? current.value : {};
        const version = Math.max(0, Number(value.version) || 0);
        const progressIsCurrent = Number(value.progressVersion ?? 0) === version;
        const progress = progressIsCurrent && value.progress && typeof value.progress === 'object' ? value.progress : {};
        const now = Date.now();
        for (const name of required) {
          const item = progress[name];
          const startedAt = Number(item && item.startedAt || 0);
          if (!item || !Number.isFinite(startedAt) || startedAt <= 0 || now - startedAt < 2000) {
            return res.status(403).json({ ok: false, error: 'community_incomplete', platform: name });
          }
          if (name === 'telegram' && item.verified !== true) {
            return res.status(403).json({ ok: false, error: 'community_incomplete', platform: name });
          }
        }
        const saved = await dbPutIfMatch(basePath, {
          ...value,
          dismissedVersion: version,
          dismissedAt: now,
          dismissedBy: 'user',
          updatedAt: now
        }, current.etag);
        if (saved.ok) return res.status(200).json({ ok: true, version, dismissedVersion: version });
      }
      return res.status(409).json({ ok: false, error: 'retry' });
    }

    // Community counters are folded into this existing function so the project
    // stays within Vercel Hobby's 12-function deployment limit.
    if (isJoinReminder) {
      const basePath = 'joinReminders/' + u.uid;
      if (isJoinStart) {
        for (let i = 0; i < 5; i++) {
          const current = await dbGetEtag(basePath);
          const value = current.value && typeof current.value === 'object' ? current.value : {};
          const version = Math.max(0, Number(value.version) || 0);
          // Every Admin reminder increments version and writes progressVersion.
          // If the versions differ, discard all progress from the previous round.
          const progressIsCurrent = Number(value.progressVersion ?? 0) === version;
          const currentProgress = progressIsCurrent && value.progress && typeof value.progress === 'object'
            ? value.progress : {};
          const old = currentProgress[platform];
          if (old && (old.completed === true || Number(old.startedAt) > 0)) {
            return res.status(200).json({ ok: true, started: false, version, progress: currentProgress });
          }
          const progress = { ...currentProgress, [platform]: { startedAt: Date.now(), completed: false } };
          const saved = await dbPutIfMatch(basePath, {
            ...value, progress, progressVersion: version, updatedAt: Date.now()
          }, current.etag);
          if (saved.ok) return res.status(200).json({ ok: true, started: true, version, progress });
        }
        return res.status(409).json({ ok: false, error: 'retry' });
      }
      const value = await dbGet(basePath) || {};
      const version = Math.max(0, Number(value.version) || 0);
      const progressIsCurrent = Number(value.progressVersion ?? 0) === version;
      const progress = progressIsCurrent && value.progress && typeof value.progress === 'object'
        ? { ...value.progress } : {};
      let changed = false;
      for (const name of ['telegram', 'youtube', 'whatsapp']) {
        const item = progress[name];
        if (item && item.completed !== true && Number(item.startedAt) > 0 && Date.now() - Number(item.startedAt) >= 2000) {
          progress[name] = { ...item, completed: true, completedAt: Date.now() };
          changed = true;
        }
      }
      if (changed) {
        for (let i = 0; i < 5; i++) {
          const current = await dbGetEtag(basePath);
          const latest = current.value && typeof current.value === 'object' ? current.value : {};
          const latestVersion = Math.max(0, Number(latest.version) || 0);
          const merged = Number(latest.progressVersion ?? 0) === latestVersion && latest.progress && typeof latest.progress === 'object' ? { ...latest.progress } : {};
          for (const name of ['telegram', 'youtube', 'whatsapp']) {
            const item = merged[name];
            if (item && item.completed !== true && Number(item.startedAt) > 0 && Date.now() - Number(item.startedAt) >= 2000) merged[name] = { ...item, completed: true, completedAt: Date.now() };
          }
          const saved = await dbPutIfMatch(basePath, { ...latest, progress: merged, progressVersion: latestVersion, updatedAt: Date.now() }, current.etag);
          if (saved.ok) { Object.assign(progress, merged); break; }
        }
      }
      return res.status(200).json({ ok: true, version, progressVersion: progressIsCurrent ? version : null, dismissedVersion: value.dismissedVersion == null ? null : Math.max(0, Number(value.dismissedVersion) || 0), requiredBySignup: value.requiredBySignup === true, progress });
    }
    if (isCount) {
      const value = await dbGet('communityStats/' + platform);
      return res.status(200).json({ ok: true, count: Math.max(0, Number(value?.count) || 0) });
    }
    if (isClick) {
      // Firebase ETag compare-and-swap prevents concurrent clicks from losing increments.
      for (let i = 0; i < 5; i++) {
        const current = await dbGetEtag('communityStats/' + platform);
        const count = Math.max(0, Number(current.value?.count) || 0) + 1;
        const saved = await dbPutIfMatch('communityStats/' + platform, { count, updatedAt: Date.now() }, current.etag);
        if (saved.ok) return res.status(200).json({ ok: true, count });
      }
      return res.status(409).json({ ok: false, error: 'retry' });
    }

    let payload = await dbGet(path);

    // VIP authorization is checked server-side. The browser cannot bypass this by
    // editing JS because the real value is removed before the response is returned.
    if (p === 'apks' && payload && typeof payload === 'object') {
      const accesses = await dbGet('vipAccess/' + u.uid) || {};
      const platform = requestPlatform(req);
      const specific = Object.keys(accesses)
        .filter((k) => k !== 'all')
        .reduce((o, k) => { o[k] = accesses[k]; return o; }, {});

      const out = {};
      for (const [id, item] of Object.entries(payload)) {
        if (!item || typeof item !== 'object') continue;

        const access = vipAlive(specific[id])
          ? specific[id]
          : (vipAlive(accesses.all) ? accesses.all : null);

        const allowed = item.vipEnabled !== true ||
          (!!access && (
            String(access.platform || 'all') === 'all' ||
            String(access.platform || 'all') === platform
          ));

        // Non-VIP content keeps its existing fields. Unauthorized VIP content
        // keeps the metadata the UI needs, but every direct-download URL field is
        // blanked, preventing the old "read whole node then extract URL" leak.
        out[id] = scrub(item, { hideDownloads: !allowed && item.vipEnabled === true });
      }
      payload = out;
    } else {
      // Even for non-VIP datasets, never accidentally return obvious secret fields
      // that may have been inserted into a record by an admin or migration.
      payload = scrub(payload);
    }

    return res.status(200).json(payload);
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'db' });
  }
}
