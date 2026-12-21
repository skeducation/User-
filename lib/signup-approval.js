import crypto from 'node:crypto';
import { guard } from './bot.js';
import { clientIp, isIpBlocked, isVpnIp, identityAdmin, serviceAccount, dbGet, dbSet, dbPatch, safeEq } from './core.js';
import { verifyIdToken, dbGetEtag, dbPutIfMatch } from './fb.js';
import { sendSignupApproval } from './mail.js';

const hash=value=>crypto.createHash('sha256').update(String(value)).digest('hex');
const random=bytes=>crypto.randomBytes(bytes).toString('hex');
const send=(res,status,data)=>{res.setHeader('Cache-Control','no-store');return res.status(status).json(data)};
const consentPage=(title,message,form='')=>'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+title+'</title><style>body{margin:0;background:#080d1d;color:#172033;font:16px Arial;display:grid;min-height:100vh;place-items:center}.card{box-sizing:border-box;width:min(92%,440px);background:#fff;border-radius:18px;padding:28px;box-shadow:0 20px 60px #0008;text-align:center}h2{color:#3b0764}.note{color:#526078;line-height:1.6}.actions{display:flex;gap:12px;margin-top:24px}.actions button{flex:1;padding:14px;border:0;border-radius:10px;color:#fff;font-weight:700;font-size:16px}.allow{background:#15803d}.cancel{background:#b91c1c}</style></head><body><main class="card"><h2>'+title+'</h2><p class="note">'+message+'</p>'+form+'</main></body></html>';

async function start(req,res){
  if(req.method!=='POST') return send(res,405,{ok:false});
  if(!guard(req,res,{name:'signup-start',limit:5})) return;
  const ip=clientIp(req);
  if(await isIpBlocked(ip)) return send(res,403,{ok:false,error:'ip_blocked'});
  if(await isVpnIp(ip)) return send(res,403,{ok:false,error:'vpn_blocked'});
  let b=req.body;if(typeof b==='string'){try{b=JSON.parse(b)}catch{b={}}}
  const email=String(b?.email||'').trim().toLowerCase();
  if(!/^[^\s@]{1,64}@gmail\.com$/i.test(email)) return send(res,400,{ok:false,error:'invalid_gmail'});
  // Safe server-side diagnostic: project IDs are identifiers, never credentials.
  // Fail closed if the explicit project and service-account project disagree.
  let envProjectId='',serviceProjectId='';
  try{
    envProjectId=String(process.env.FIREBASE_PROJECT_ID||'').trim();
    serviceProjectId=String(serviceAccount().project_id||'').trim();
    const lookupProjectId=envProjectId||serviceProjectId;
    const projectMatch=!!lookupProjectId&&!!serviceProjectId&&lookupProjectId===serviceProjectId;
    console.info('Signup Firebase project diagnostic:',JSON.stringify({
      envProjectId:envProjectId||null,
      serviceAccountProjectId:serviceProjectId||null,
      lookupProjectId:lookupProjectId||null,
      matches:projectMatch
    }));
    if(!projectMatch) return send(res,503,{ok:false,error:'firebase_project_mismatch'});
  }catch(e){
    console.error('Signup Firebase project diagnostic failed:',String(e?.message||'unknown').slice(0,100));
    return send(res,503,{ok:false,error:'firebase_project_diagnostic_failed'});
  }
  // Use Firebase Admin Identity Toolkit account query. The public createAuthUri
  // endpoint may omit its "registered" flag when email-enumeration protection
  // is enabled, so it must never be used as the source of truth here.
  let lookup;
  try{
    lookup=await identityAdmin('accounts:query',{email:[email],returnUserInfo:true});
    if(!lookup||!Array.isArray(lookup.users)) throw new Error('AUTH_LOOKUP_BAD_RESPONSE');
  }catch(e){
    const firebaseCode=String(e?.message||'UNKNOWN').replace(/[^A-Z0-9_]/gi,'').slice(0,80)||'UNKNOWN';
    const status=Number(e?.status)||0;
    console.error('Signup Admin Auth account query failed:',JSON.stringify({httpStatus:status,firebaseCode}));
    if(firebaseCode==='EMAIL_NOT_FOUND'||firebaseCode==='USER_NOT_FOUND') lookup={users:[]};
    else return send(res,503,{ok:false,error:'account_check_unavailable'});
  }
  const matchedUser=(lookup.users||[]).find(u=>String(u.email||'').trim().toLowerCase()===email);
  console.info('Signup Firebase Auth account query result:',JSON.stringify({
    returnedUserCount:Array.isArray(lookup.users)?lookup.users.length:0,
    exactEmailMatch:!!matchedUser,
    returnedEmailsPresent:(lookup.users||[]).filter(u=>typeof u.email==='string').length,
    providerIds:matchedUser?.providerUserInfo?.map(p=>String(p.providerId||'').slice(0,40))||[]
  }));
  if(matchedUser) return send(res,409,{ok:false,error:'already_registered'});
  const requestId=random(24),pollToken=random(32),allowToken=random(32),cancelToken=random(32);
  const expiresAt=Date.now()+15*60*1000,key=hash(requestId);
  await dbSet('private/emailApprovals/'+key,{email,status:'pending',createdAt:Date.now(),expiresAt,pollHash:hash(pollToken),allowHash:hash(allowToken),cancelHash:hash(cancelToken),actionUsed:false,ipHash:hash(ip)});
  const host='https://user-study-him.vercel.app';
  const base=host+'/api/data?p=signupApproval&mode=consent&rid='+encodeURIComponent(requestId);
  try{
    const sent=await sendSignupApproval({to:email,allowUrl:base+'&token='+encodeURIComponent(allowToken)+'&action=allow',cancelUrl:base+'&token='+encodeURIComponent(cancelToken)+'&action=cancel',expiresMinutes:15});
    if(!sent) throw new Error('mail_not_configured');
  }catch(e){await dbSet('private/emailApprovals/'+key,null).catch(()=>{});console.error('Signup approval email failed:',e?.message);return send(res,503,{ok:false,error:'email_send_failed'})}
  return send(res,200,{ok:true,requestId,pollToken,expiresAt});
}

async function status(req,res){
  if(req.method!=='POST') return send(res,405,{ok:false});
  if(!guard(req,res,{name:'signup-status',limit:30})) return;
  let b=req.body;if(typeof b==='string'){try{b=JSON.parse(b)}catch{b={}}}
  const rid=String(b?.requestId||''),poll=String(b?.pollToken||'');
  if(!/^[a-f0-9]{48}$/.test(rid)||!/^[a-f0-9]{64}$/.test(poll)) return send(res,400,{ok:false,error:'invalid_request'});
  const record=await dbGet('private/emailApprovals/'+hash(rid));
  if(!record||!safeEq(record.pollHash||'',hash(poll))) return send(res,404,{ok:false,error:'request_not_found'});
  if(Number(record.expiresAt)<=Date.now()&&record.status==='pending') return send(res,200,{ok:true,status:'expired'});
  return send(res,200,{ok:true,status:String(record.status||'pending'),email:record.status==='approved'?record.email:undefined,expiresAt:record.expiresAt});
}

async function consent(req,res){
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  if(!['GET','POST'].includes(req.method)) return res.status(405).send('Method not allowed');
  let q=req.method==='GET'?(req.query||{}):req.body||{};
  if(req.method==='POST'&&typeof q==='string'){const p=new URLSearchParams(q);q=Object.fromEntries(p.entries())}
  const rid=String(q.rid||''),token=String(q.token||''),action=String(q.action||'').toLowerCase();
  if(!/^[a-f0-9]{48}$/.test(rid)||!/^[a-f0-9]{64}$/.test(token)||!['allow','cancel'].includes(action)) return res.status(400).send(consentPage('Invalid request','This confirmation link is not valid. Return to HIM APP and request a new one.'));
  const path='private/emailApprovals/'+hash(rid);
  if(req.method==='GET'){
    const {value:r}=await dbGetEtag(path),expected=action==='allow'?r?.allowHash:r?.cancelHash;
    if(!r||!expected||!safeEq(expected,hash(token))||Number(r.expiresAt)<=Date.now()||r.actionUsed) return res.status(410).send(consentPage('Link expired','This request is expired or has already been used. Return to HIM APP and request a new confirmation email.'));
    const form='<form method="POST" action="/api/data?p=signupApproval&mode=consent"><input type="hidden" name="rid" value="'+rid+'"><input type="hidden" name="token" value="'+token+'"><input type="hidden" name="action" value="'+action+'"><div class="actions"><button class="'+(action==='allow'?'allow':'cancel')+'" type="submit">'+(action==='allow'?'ALLOW':'CANCEL')+'</button></div></form>';
    return res.status(200).send(consentPage(action==='allow'?'Allow HIM APP to use this Gmail?':'Cancel this signup request?','This page only records your choice. It will not open HIM APP automatically.',form));
  }
  const origin=String(req.headers.origin||''),host=String(req.headers.host||'');
  if(origin!=='https://'+host||host!=='user-study-him.vercel.app') return res.status(403).send(consentPage('Request blocked','Please open this page from the button in your Gmail.'));
  const current=await dbGetEtag(path),r=current.value,expected=action==='allow'?r?.allowHash:r?.cancelHash;
  if(!r||!expected||!safeEq(expected,hash(token))||Number(r.expiresAt)<=Date.now()||r.actionUsed||r.status!=='pending') return res.status(410).send(consentPage('Request expired','This request has expired or was already handled. Return to HIM APP.'));
  const saved=await dbPutIfMatch(path,{...r,status:action==='allow'?'approved':'cancelled',actionUsed:true,actionAt:Date.now()},current.etag);
  if(!saved.ok) return res.status(409).send(consentPage('Please retry','This request changed while processing. Return to HIM APP and check its status.'));
  return res.status(200).send(consentPage(action==='allow'?'Gmail approved':'Signup cancelled',action==='allow'?'Approved. Return to HIM APP manually and tap “Gmail Approved – Confirm & Continue”. You can close this page.':'Your signup request was cancelled. You can close this page.'));
}

async function finalize(req,res){
  if(req.method!=='POST') return send(res,405,{ok:false});
  if(!guard(req,res,{name:'signup-finalize',limit:10})) return;
  let b=req.body;if(typeof b==='string'){try{b=JSON.parse(b)}catch{b={}}}
  const rid=String(b?.requestId||''),poll=String(b?.pollToken||''),name=String(b?.name||'').replace(/[\u0000-\u001f\u007f<>]/g,'').replace(/\s+/g,' ').trim().slice(0,40);
  if(!/^[a-f0-9]{48}$/.test(rid)||!/^[a-f0-9]{64}$/.test(poll)||!name) return send(res,400,{ok:false,error:'invalid_request'});
  const user=await verifyIdToken(req);
  if(!user||!user.uid||!user.email||!user.providers.includes('password')) return send(res,401,{ok:false,error:'login_required'});
  const path='private/emailApprovals/'+hash(rid),record=await dbGet(path);
  if(!record||!safeEq(record.pollHash||'',hash(poll))||record.status!=='approved'||Number(record.expiresAt)<=Date.now()||String(record.email).toLowerCase()!==user.email) return send(res,403,{ok:false,error:'approval_required'});
  if(record.finalized===true) return send(res,200,{ok:true});
  try{await identityAdmin('accounts:update',{localId:user.uid,emailVerified:true,displayName:name})}
  catch(e){console.error('Firebase email verification update failed:',e?.message);return send(res,503,{ok:false,error:'verification_finalize_failed'})}
  await dbPatch(path,{finalized:true,finalizedAt:Date.now(),name});
  return send(res,200,{ok:true});
}

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  const mode=String(req.query?.mode||'');
  try{
    if(mode==='start') return await start(req,res);
    if(mode==='status') return await status(req,res);
    if(mode==='consent') return await consent(req,res);
    if(mode==='finalize') return await finalize(req,res);
    return send(res,400,{ok:false,error:'bad_mode'});
  }catch(e){
    console.error('Signup approval API failed:',e?.message||e);
    if(mode==='consent') return res.status(503).send(consentPage('Temporarily unavailable','Please return to HIM APP and try again later.'));
    return send(res,503,{ok:false,error:'server_unavailable'});
  }
}
