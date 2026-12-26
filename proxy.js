import crypto from 'node:crypto';
import { next } from '@vercel/functions';
import { dbGet, dbDel } from './lib/fb.js';

export const config = { runtime: 'nodejs' };

function maintenanceCookie(request) {
  const raw = String(request.headers.get('cookie') || '');
  for (const part of raw.split(';')) {
    const entry = part.trim();
    const i = entry.indexOf('=');
    if (i > 0 && entry.slice(0, i).trim() === 'him_maint') return entry.slice(i + 1).trim();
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

function maintenanceResponse(request) {
  const acceptsHtml = String(request.headers.get('accept') || '').includes('text/html');
  if (request.mode === 'navigate' || acceptsHtml) {
    return Response.redirect(new URL('/maintenance.html', request.url), 307);
  }
  return new Response(JSON.stringify({ ok: false, error: 'maintenance_enabled' }), {
    status: 503,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0'
    }
  });
}

export default async function proxy(request) {
  const url = new URL(request.url);
  const path = url.pathname;

  // The maintenance page and its status/login API must remain reachable.
  if (path === '/maintenance.html' ||
      (path === '/api/data' && url.searchParams.get('p') === 'maintenance') ||
      path === '/api/maintenance') return next();

  let maintenance;
  try {
    maintenance = await dbGet('settings/maintenance');
  } catch (error) {
    // Fail closed for app routes if the maintenance state cannot be verified.
    return maintenanceResponse(request);
  }

  const enabled = maintenance?.enabled === true || maintenance?.enabled === 'true';
  if (!enabled) return next();

  try {
    if (await hasMaintenanceSession(request)) return next();
  } catch (error) {
    // Do not let a database/session lookup failure silently bypass maintenance.
  }
  return maintenanceResponse(request);
}
