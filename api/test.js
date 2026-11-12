// Test Series: leaderboards + server-side scoring + question reports.
//   GET  /api/test?board=<testId>|_all
//   POST /api/test {action:"submit", id, ans:[optionIndex|-1 ...], time}   -> score is recomputed HERE (a forged score from the browser is ignored)
//   POST /api/test {action:"report", id, qi, type, note}
// Env: TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID  (a new report is sent to Telegram with a Resolve button; the control bot handles the click)
import crypto from 'node:crypto';
import { guard } from './_lib/bot.js';
import { clientIp, isVpnIp } from './_lib/core.js';
import { verifyIdToken, allowedUid, dbGet, dbSet } from './_lib/fb.js';

const ID_RE = /^[-\w]{1,80}$/, TYPES = { wrong_question: 1, wrong_option: 1, formatting: 1, other: 1 };
const h8 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 8);
const clip = (s, n) => { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const asList = (q) => (Array.isArray(q) ? q : Object.values(q || {})).filter((x) => x && x.q && x.o);
const durOf = (meta, n) => { const d = Math.round(+meta.duration); if (d > 0) return Math.min(600, d); return Math.max(5, n || 1); };
async function top(path, field, n) {
  try { return (await dbGet(path, 'orderBy=%22' + field + '%22&limitToLast=' + n)) || {}; } catch (e) { return (await dbGet(path)) || {}; }
}
async function notify(text, markup) {
  const t = process.env.TELEGRAM_BOT_TOKEN, c = process.env.TELEGRAM_CHAT_ID; if (!t || !c) return;
  try { await fetch('https://api.telegram.org/bot' + t + '/sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: c, text, disable_web_page_preview: true, reply_markup: markup }) }); } catch (e) {}
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ ok: false });
  if (!guard(req, res, { name: req.method === 'GET' ? 'tboard' : 'tpost', limit: req.method === 'GET' ? 60 : 20 })) return;
  if (await isVpnIp(clientIp(req))) return res.status(403).json({ ok: false, error: 'vpn_blocked' });
  const u = await verifyIdToken(req);
  if (!u) return res.status(401).json({ ok: false, error: 'login_required' });
  try {
    if (!(await allowedUid(u.uid))) return res.status(403).json({ ok: false, error: 'not_allowed' });
    const me = u.uid, shown = (uid) => (uid === me ? me : 'u' + h8(uid));

    if (req.method === 'GET') {
      const b = String((req.query && req.query.board) || '');
      if (b === '_all') {
        const rows = Object.entries(await top('tsUsers', 'points', 30)).map(([k, v]) => v && v.points > 0 ? { uid: shown(k), name: String(v.name || 'User'), points: v.points, tests: v.tests || 0 } : null).filter(Boolean)
          .sort((a, c) => c.points - a.points || a.tests - c.tests).slice(0, 30);
        return res.status(200).json({ ok: true, rows });
      }
      if (!ID_RE.test(b)) return res.status(400).json({ ok: false, error: 'bad_id' });
      const rows = Object.entries(await top('testBoard/' + b, 'score', 60)).map(([k, v]) => v ? { uid: shown(k), name: String(v.name || 'User'), score: v.score, total: v.total, time: v.time || 0 } : null).filter(Boolean)
        .sort((a, c) => c.score - a.score || a.time - c.time).slice(0, 30);
      return res.status(200).json({ ok: true, rows });
    }

    let b = req.body; try { if (typeof b === 'string') b = JSON.parse(b || '{}'); } catch (e) { b = {}; } b = b || {};
    const id = String(b.id || '');
    if (!ID_RE.test(id)) return res.status(400).json({ ok: false, error: 'bad_id' });
    const [meta, qraw] = await Promise.all([dbGet('testMeta/' + id), dbGet('testQs/' + id)]);
    if (!meta || meta.active === false || !qraw) return res.status(404).json({ ok: false, error: 'no_test' });
    const Q = asList(qraw), n = Q.length; if (!n) return res.status(404).json({ ok: false, error: 'no_test' });
    const name = String((await dbGet('accounts/' + me + '/name')) || 'User').replace(/[\u0000-\u001f<>]/g, '').slice(0, 40) || 'User';

    if (b.action === 'submit') {
      if (!Array.isArray(b.ans) || b.ans.length > 600) return res.status(400).json({ ok: false, error: 'bad_answers' });
      let c = 0; for (let i = 0; i < n; i++) { const k = b.ans[i]; if (Number.isInteger(k) && k === Q[i].a) c++; }
      let time = Math.round(+b.time); if (!(time >= 0)) time = 0;
      time = Math.min(durOf(meta, n) * 60 + 30, Math.max(time, Math.ceil(n * 0.7)));
      const ref = 'testBoard/' + id + '/' + me, prev = await dbGet(ref);
      if (!prev || c > prev.score || (c === prev.score && time < (prev.time || 1e9))) await dbSet(ref, { name, score: c, total: n, pct: Math.round(c / n * 100), time, at: Date.now() });
      if (!prev || c > prev.score) {
        const t = (await dbGet('tsUsers/' + me)) || {};
        await dbSet('tsUsers/' + me, { name, points: Math.max(0, (+t.points || 0) + c - (prev ? +prev.score || 0 : 0)), tests: (+t.tests || 0) + (prev ? 0 : 1), at: Date.now() });
      }
      const all = Object.values((await dbGet('testBoard/' + id)) || {}).filter((x) => x && x.score != null).sort((a, d) => d.score - a.score || (a.time || 0) - (d.time || 0));
      const mine = (await dbGet(ref)) || { score: c, time };
      const rank = all.findIndex((x) => x.score === mine.score && (x.time || 0) === (mine.time || 0)) + 1;
      return res.status(200).json({ ok: true, score: c, total: n, rank: rank || null, of: all.length });
    }

    if (b.action === 'report') {
      const qi = Number(b.qi), type = String(b.type || '');
      if (!Number.isInteger(qi) || qi < 0 || qi >= n || !TYPES[type]) return res.status(400).json({ ok: false, error: 'bad_report' });
      const note = type === 'other' ? String(b.note || '').trim().slice(0, 300) : '';
      if (type === 'other' && !note) return res.status(400).json({ ok: false, error: 'note_required' });
      const key = qi + '_' + type + '_' + h8(me), ref = 'testReports/' + id + '/' + key;
      if (await dbGet(ref)) return res.status(200).json({ ok: true, dup: true });
      const q = Q[qi], rec = { qi, q: String(q.q).slice(0, 300), opts: q.o.map((x) => String(x).slice(0, 200)), a: q.a, type, note, uid: me, name, at: Date.now(), test: String(meta.chapter || '').slice(0, 90), cls: meta.cls, subject: meta.subject, sub: meta.sub || '' };
      await dbSet(ref, rec);
      const L = 'ABCDEF', cb = 'rr:' + id + ':' + key;
      await notify('📱 HIM APP • Test report\n⚠️ ' + type + ' — ' + clip(rec.test, 50) + '\nQ' + (qi + 1) + ': ' + clip(rec.q, 220) + '\n' + rec.opts.map((o, i) => L[i] + ') ' + clip(o, 60) + (i === rec.a ? ' ✔' : '')).join('\n') + (note ? '\n📝 ' + clip(note, 200) : '') + '\n👤 ' + clip(name, 30),
        Buffer.byteLength(cb) <= 64 ? { inline_keyboard: [[{ text: '✅ Resolve', callback_data: cb }]] } : undefined);
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ ok: false, error: 'bad_action' });
  } catch (e) { return res.status(502).json({ ok: false, error: 'server' }); }
}
