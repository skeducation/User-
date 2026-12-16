import { next } from '@vercel/functions';

export const config = { runtime: 'nodejs' };

export default async function proxy(request) {
  const url = new URL(request.url);
  const path = url.pathname;

  // Maintenance page and its own session endpoint must remain reachable.
  if (path === '/maintenance.html' || path === '/api/maintenance') return next();

  try {
    const checkUrl = new URL('/api/maintenance?mode=guard', url);
    const response = await fetch(checkUrl, {
      method: 'GET',
      headers: { cookie: request.headers.get('cookie') || '' },
      cache: 'no-store'
    });
    if (!response.ok) throw new Error('maintenance status unavailable');
    const state = await response.json();

    if (state.enabled === true && state.admin !== true) {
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
