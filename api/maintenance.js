import { dbGet } from '../lib/fb.js';

export const config = { runtime: 'nodejs' };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Vary', 'Cookie');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'method_not_allowed' });
  }

  try {
    const value = await dbGet('settings/maintenance');
    const enabled = value?.enabled === true || value?.enabled === 'true';
    return res.status(200).json({
      ok: true,
      enabled,
      reason: enabled ? String(value?.reason || 'HIM APP is temporarily under maintenance.') : ''
    });
  } catch (error) {
    console.error('Maintenance status lookup failed:', error?.message || error);
    return res.status(503).json({ ok: false, error: 'maintenance_status_unavailable' });
  }
}
