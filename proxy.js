import crypto from 'node:crypto';
import { next } from '@vercel/functions';
import { dbGet, dbDel } from './api/_lib/fb.js';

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

  try {
    const [maintenance, admin] = await Promise.all([
      dbGet('settings/maintenance'),
      hasMaintenanceSession(request)
    ]);
    const enabled = maintenance?.enabled === true || maintenance?.enabled === 'true';

    if (!enabled && !admin) {
      if (path.startsWith('/api/')) {
        return new Response(JSON.stringify({ ok: false, error: 'maintenance' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
        });
      }
      return Response.redirect(new URL('/maintenance.html', url), 307);
    }
    return next();
  } catch (error) {
    console.error('HIM maintenance gate could not verify state:', error?.message || error);
    if (path.startsWith('/api/')) {
      return new Response(JSON.stringify({ ok: false, error: 'maintenance_check_unavailable' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
      });
    }
    return Response.redirect(new URL('/maintenance.html?status=unavailable', url), 307);
  }
}
