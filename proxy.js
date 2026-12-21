import crypto from 'node:crypto';
import { next } from '@vercel/functions';
import { dbGet, dbDel } from './lib/fb.js';

export const config = { runtime: 'nodejs' };

function maintenanceCookie(request) {
  const raw = String(request.headers.get('cookie') || '');
  for (const part of raw.split(/;\s*/)) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i) === 'him_maint') return part.slice(i + 1);
  }
  return '';
}

async function hasMaintenanceSession(request) {
  const token = maintenanceCookie(request);
  if (!/^[a-f0-9]{64}$/.test(token)) return false;
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const session = await dbGet('private/maintenanceSessions/' + hash);
  if (!session || Number(session.expiresAt) <= Date.now()) {
    if (session) await dbDel('private/maintenanceSessions/' + hash).catch(() => {});
    return false;
  }
  return true;
}

export default async function proxy(request) {
  const url = new URL(request.url);
  const path = url.pathname;

  // Maintenance page and its own password/status endpoint must remain reachable.
  if (path === '/maintenance.html' || path === '/api/maintenance') return next();

  // TEMPORARY RECOVERY: do not redirect the whole app based on the
  // stale/incorrect maintenance flag. The Admin setting is not confirmed ON.
  // Keep maintenance status/login endpoints reachable while the Firebase
  // project setting is audited. This does not bypass user/community auth.
  return next();}
