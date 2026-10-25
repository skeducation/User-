// POST {action:"verify"|"logout"}  with header x-sid
import { dbDel, send, readJson } from './_lib/core.js';
import { checkSession } from './_lib/user.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { ok: false });
  try {
    const b = await readJson(req), c = await checkSession(req, b.action !== 'logout');
    if (b.action === 'logout') { if (c.h) await dbDel('sessions/' + c.h).catch(() => {}); return send(res, 200, { ok: true }); }
    return send(res, 200, c.ok ? { ok: true } : { ok: false, reason: c.reason });
  } catch (e) { return send(res, 500, { ok: false, error: 'server' }); } // server error: the browser keeps the user logged in
}
