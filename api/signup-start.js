import crypto from 'node:crypto';
import { guard } from '../lib/bot.js';
import { clientIp, isIpBlocked, isVpnIp, identityAdmin, dbGet, dbSet, accountKey } from '../lib/core.js';
import { sendSignupApproval } from '../lib/mail.js';

const hash = value => crypto.createHash('sha256').update(String(value)).digest('hex');
const random = bytes => crypto.randomBytes(bytes).toString('hex');
const send = (res, status, data) => { res.setHeader('Cache-Control','no-store'); return res.status(status).json(data); };

export default async function handler(req,res){
  if(req.method!=='POST') return send(res,405,{ok:false});
  if(!guard(req,res,{name:'signup-start',limit:5})) return;
  try{
    const ip=clientIp(req);
    if(await isIpBlocked(ip)) return send(res,403,{ok:false,error:'ip_blocked'});
    if(await isVpnIp(ip)) return send(res,403,{ok:false,error:'vpn_blocked'});
    let b=req.body; if(typeof b==='string'){try{b=JSON.parse(b)}catch{b={}}}
    const email=String(b?.email||'').trim().toLowerCase();
    if(!/^[^\s@]{1,64}@gmail\.com$/i.test(email)) return send(res,400,{ok:false,error:'invalid_gmail'});
    // Admin lookup checks every Firebase provider, including Google-only accounts.
    let found;
    try{ found=await identityAdmin('accounts:lookup',{email:[email]}); }
    catch(e){ console.error('Signup account lookup failed:',e?.message); return send(res,503,{ok:false,error:'account_check_unavailable'}); }
    if((found?.users||[]).length || await dbGet('accounts/'+accountKey(email))) return send(res,409,{ok:false,error:'already_registered'});
    const requestId=random(24), pollToken=random(32), allowToken=random(32), cancelToken=random(32);
    const expiresAt=Date.now()+15*60*1000, key=hash(requestId);
    await dbSet('private/emailApprovals/'+key,{
      email, status:'pending', createdAt:Date.now(), expiresAt,
      pollHash:hash(pollToken), allowHash:hash(allowToken), cancelHash:hash(cancelToken),
      actionUsed:false, ipHash:hash(ip)
    });
    const host='https://user-study-him.vercel.app';
    const allowUrl=host+'/api/email-consent?rid='+encodeURIComponent(requestId)+'&token='+encodeURIComponent(allowToken)+'&action=allow';
    const cancelUrl=host+'/api/email-consent?rid='+encodeURIComponent(requestId)+'&token='+encodeURIComponent(cancelToken)+'&action=cancel';
    try{
      const sent=await sendSignupApproval({to:email,allowUrl,cancelUrl,expiresMinutes:15});
      if(!sent) throw new Error('mail_not_configured');
    }catch(e){
      await dbSet('private/emailApprovals/'+key,null).catch(()=>{});
      console.error('Signup approval email failed:',e?.message);
      return send(res,503,{ok:false,error:'email_send_failed'});
    }
    return send(res,200,{ok:true,requestId,pollToken,expiresAt});
  }catch(e){ console.error('Signup start failed:',e?.message); return send(res,503,{ok:false,error:'server_unavailable'}); }
}
