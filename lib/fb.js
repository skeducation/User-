// Shared server helpers (user site): Firebase service-account access + ID-token check.
// Env: FIREBASE_SERVICE_ACCOUNT, FIREBASE_DATABASE_URL, FIREBASE_API_KEY
import crypto from 'node:crypto';

const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let tok = { v: '', exp: 0 };
export async function accessToken() {
  if (tok.v && Date.now() < tok.exp - 60000) return tok.v;
  let raw = String(process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  if (!raw) throw new Error('firebase service account missing');
  if (raw[0] !== '{') raw = Buffer.from(raw, 'base64').toString('utf8');
  let sa;
  try { sa = JSON.parse(raw); } catch (e) { throw new Error('firebase service account invalid json'); }
  if (!sa.client_email || !sa.private_key) throw new Error('firebase service account incomplete');
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64u(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/cloud-platform https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/devstorage.read_write', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = b64u(crypto.createSign('RSA-SHA256').update(head + '.' + body).sign(String(sa.private_key).replace(/\\n/g, '\n')));
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: head + '.' + body + '.' + sig }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('google auth failed ' + r.status + (j.error ? ' ' + String(j.error) : ''));
  tok = { v: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return tok.v;
}
const base = () => { const v=String(process.env.FIREBASE_DATABASE_URL || '').trim().replace(/\/$/, ''); if(!/^https:\/\//i.test(v)) throw new Error('firebase database url missing or invalid'); return v; };
async function call(method, path, body, qs) {
  let last='';
  for(let attempt=0;attempt<3;attempt++){
    try{
      const r = await fetch(base() + '/' + path + '.json' + (qs ? '?' + qs : ''), { method, headers: { Authorization: 'Bearer ' + await accessToken(), 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      const t=await r.text().catch(()=> '');
      if(r.ok){if(!t)return null;try{return JSON.parse(t)}catch(e){return t}}
      last='db ' + r.status + (t ? ' ' + t.slice(0,300) : '');
      if(r.status===401||r.status===408||r.status===429||r.status>=500){tok={v:'',exp:0};if(attempt<2)await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));continue;}
      break;
    }catch(e){
      last=String(e&&e.message||'db error');
      if(attempt<2){await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));continue;}
    }
  }
  throw new Error(last||'db error');
}
export const dbGet = (p, qs) => call('GET', p, undefined, qs);
export const dbDel = (p) => call('DELETE', p);
export const dbSet = (p, v) => call('PUT', p, v);
export const dbPatch = (p, v) => call('PATCH', p, v);

// Verifies "Authorization: Bearer <Firebase ID token>" with Google. Returns {uid,email,emailVerified,providers} or null.
const seen = new Map();
export async function verifyIdToken(req) {
  const h = String((req.headers && req.headers.authorization) || '');
  const t = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!t || t.length > 4000) return null;
  const k = crypto.createHash('sha256').update(t).digest('hex'), now = Date.now();
  const c = seen.get(k);
  if (c && c.exp > now) return c.u;
  try {
    const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(process.env.FIREBASE_API_KEY || ''), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: t }) });
    if (!r.ok) return null;
    const j = await r.json(), u = j.users && j.users[0];
    if (!u || u.disabled) return null;
    // accounts:lookup validates the ID token. Decode that same validated token
    // to expose custom claims (used only for server-side role checks).
    let claims = {};
    try {
      const p = t.split('.')[1];
      if (p) claims = JSON.parse(Buffer.from(p.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(p.length/4)*4,'='),'base64').toString('utf8')) || {};
    } catch (e) {}
    const out = { uid: u.localId, email: String(u.email || '').toLowerCase(), emailVerified: !!u.emailVerified, providers: (u.providerUserInfo || []).map((p) => p.providerId), claims };
    if (seen.size > 2000) seen.clear();
    seen.set(k, { u: out, exp: now + 120000 });
    return out;
  } catch (e) { return null; }
}

// Registered (accounts/<uid> exists) and not blocked? cached 60 s
const okc = new Map();
export async function allowedUid(uid) {
  const c = okc.get(uid), now = Date.now();
  if (c && c.exp > now) return c.v;
  const [acc, b1, b2] = await Promise.all([dbGet('accounts/' + uid), dbGet('blocked_users/' + uid), dbGet('users/' + uid + '/blocked')]);
  // Registered users may be Google-linked accounts (UID key) or legacy Admin-created accounts (normalized Gmail key).
  const v = !!acc && typeof acc === 'object' && b1 !== true && b2 !== true;
  if (okc.size > 2000) okc.clear();
  okc.set(uid, { v, exp: now + 60000 });
  return v;
}


// Conditional Firebase REST helpers. Used for one-time VIP redemption so two
// simultaneous requests cannot consume the same key. Firebase ETag/If-Match is
// the REST equivalent of a transaction.
export async function dbGetEtag(path){
  for(let attempt=0;attempt<3;attempt++){
    const r=await fetch(base()+'/'+path+'.json',{method:'GET',headers:{Authorization:'Bearer '+await accessToken(),'X-Firebase-ETag':'true'}});
    const t=await r.text(); let j=null; try{j=t?JSON.parse(t):null}catch(e){}
    if(r.ok)return {value:j,etag:r.headers.get('ETag')||''};
    if(r.status===401||r.status===408||r.status===429||r.status>=500){tok={v:'',exp:0};if(attempt<2)await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));continue;}
    throw new Error('db '+r.status+(t?' '+t.slice(0,300):''));
  }
  throw new Error('db unavailable');
}
export async function dbPutIfMatch(path,value,etag){
  for(let attempt=0;attempt<3;attempt++){
    const r=await fetch(base()+'/'+path+'.json',{method:'PUT',headers:{Authorization:'Bearer '+await accessToken(),'Content-Type':'application/json','if-match':etag},body:JSON.stringify(value)});
    const t=await r.text(); let j=null; try{j=t?JSON.parse(t):null}catch(e){}
    if(r.ok)return {ok:true,status:r.status,value:j,etag:r.headers.get('ETag')||''};
    if(r.status===401||r.status===408||r.status===429||r.status>=500){tok={v:'',exp:0};if(attempt<2)await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));continue;}
    return {ok:false,status:r.status,value:j,etag:r.headers.get('ETag')||''};
  }
  return {ok:false,status:503,value:null,etag:''};
}
