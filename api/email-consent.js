import crypto from 'node:crypto';
import { dbGetEtag, dbPutIfMatch } from '../lib/fb.js';
import { safeEq } from '../lib/core.js';
const hash=value=>crypto.createHash('sha256').update(String(value)).digest('hex');
const page=(title,message,form='')=>'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+title+'</title><style>body{margin:0;background:#080d1d;color:#172033;font:16px Arial;display:grid;min-height:100vh;place-items:center}.card{box-sizing:border-box;width:min(92%,440px);background:#fff;border-radius:18px;padding:28px;box-shadow:0 20px 60px #0008;text-align:center}h2{color:#3b0764}.note{color:#526078;line-height:1.6}.actions{display:flex;gap:12px;margin-top:24px}.actions button{flex:1;padding:14px;border:0;border-radius:10px;color:#fff;font-weight:700;font-size:16px}.allow{background:#15803d}.cancel{background:#b91c1c}</style></head><body><main class="card"><h2>'+title+'</h2><p class="note">'+message+'</p>'+form+'</main></body></html>';
function readForm(req){
  if(req.body&&typeof req.body==='object') return req.body;
  const raw=typeof req.body==='string'?req.body:'';
  const p=new URLSearchParams(raw); return Object.fromEntries(p.entries());
}
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  if(!['GET','POST'].includes(req.method)) return res.status(405).send('Method not allowed');
  try{
    let q=req.method==='GET'?(req.query||{}):readForm(req);
    const rid=String(q.rid||''),token=String(q.token||''),action=String(q.action||'').toLowerCase();
    if(!/^[a-f0-9]{48}$/.test(rid)||!/^[a-f0-9]{64}$/.test(token)||!['allow','cancel'].includes(action)) return res.status(400).send(page('Invalid request','This confirmation link is not valid. Return to HIM APP and request a new one.'));
    const path='private/emailApprovals/'+hash(rid);
    if(req.method==='GET'){
      const {value:r}=await dbGetEtag(path);
      const expected=action==='allow'?r?.allowHash:r?.cancelHash;
      if(!r||!expected||!safeEq(expected,hash(token))||Number(r.expiresAt)<=Date.now()||r.actionUsed) return res.status(410).send(page('Link expired','This request is expired or has already been used. Return to HIM APP and request a new confirmation email.'));
      const form='<form method="POST" action="/api/email-consent"><input type="hidden" name="rid" value="'+rid+'"><input type="hidden" name="token" value="'+token+'"><input type="hidden" name="action" value="'+action+'"><div class="actions"><button class="'+(action==='allow'?'allow':'cancel')+'" type="submit">'+(action==='allow'?'ALLOW':'CANCEL')+'</button></div></form>';
      return res.status(200).send(page(action==='allow'?'Allow HIM APP to use this Gmail?':'Cancel this signup request?','This page will only record your choice. It will not open HIM APP automatically.',form));
    }
    const origin=String(req.headers.origin||''),host=String(req.headers.host||'');
    if(origin!=='https://'+host||host!=='user-study-him.vercel.app') return res.status(403).send(page('Request blocked','Please open this page from the button in your Gmail.'));
    const current=await dbGetEtag(path),r=current.value;
    const expected=action==='allow'?r?.allowHash:r?.cancelHash;
    if(!r||!expected||!safeEq(expected,hash(token))||Number(r.expiresAt)<=Date.now()||r.actionUsed||r.status!=='pending') return res.status(410).send(page('Request expired','This request has expired or was already handled. Return to HIM APP.'));
    const next={...r,status:action==='allow'?'approved':'cancelled',actionUsed:true,actionAt:Date.now()};
    const saved=await dbPutIfMatch(path,next,current.etag);
    if(!saved.ok) return res.status(409).send(page('Please retry','This request changed while processing. Return to HIM APP and check its status.'));
    return res.status(200).send(page(action==='allow'?'Gmail approved':'Signup cancelled',action==='allow'?'Approved. Return to HIM APP manually and tap “Gmail Approved – Confirm & Continue”. You can close this page.':'Your signup request was cancelled. You can close this page.'));
  }catch(e){console.error('Email consent failed:',e?.message);return res.status(503).send(page('Temporarily unavailable','Please return to HIM APP and try again later.'))}
}
