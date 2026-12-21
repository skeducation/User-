import crypto from 'node:crypto';
import { guard } from '../lib/bot.js';
import { verifyIdToken, dbGet, dbPatch } from '../lib/fb.js';
import { safeEq, identityAdmin } from '../lib/core.js';
const hash=value=>crypto.createHash('sha256').update(String(value)).digest('hex');
const send=(res,status,data)=>{res.setHeader('Cache-Control','no-store');return res.status(status).json(data)};
export default async function handler(req,res){
  if(req.method!=='POST') return send(res,405,{ok:false});
  if(!guard(req,res,{name:'signup-finalize',limit:10})) return;
  try{
    let b=req.body;if(typeof b==='string'){try{b=JSON.parse(b)}catch{b={}}}
    const rid=String(b?.requestId||''),poll=String(b?.pollToken||''),name=String(b?.name||'').replace(/[\u0000-\u001f\u007f<>]/g,'').replace(/\s+/g,' ').trim().slice(0,40);
    if(!/^[a-f0-9]{48}$/.test(rid)||!/^[a-f0-9]{64}$/.test(poll)||!name) return send(res,400,{ok:false,error:'invalid_request'});
    const user=await verifyIdToken(req);
    if(!user||!user.uid||!user.email||!user.providers.includes('password')) return send(res,401,{ok:false,error:'login_required'});
    const path='private/emailApprovals/'+hash(rid),record=await dbGet(path);
    if(!record||!safeEq(record.pollHash||'',hash(poll))||record.status!=='approved'||Number(record.expiresAt)<=Date.now()||String(record.email).toLowerCase()!==user.email) return send(res,403,{ok:false,error:'approval_required'});
    if(record.finalized===true) return send(res,200,{ok:true});
    // Mark the Firebase Auth account verified only after the email approval is recorded.
    await identityAdmin('accounts:update',{localId:user.uid,emailVerified:true,displayName:name});
    await dbPatch(path,{finalized:true,finalizedAt:Date.now(),name});
    return send(res,200,{ok:true});
  }catch(e){console.error('Signup finalize failed:',e?.message);return send(res,503,{ok:false,error:'verification_finalize_failed'})}
}
