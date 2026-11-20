import { verifyIdToken, allowedUid, dbSet, dbDel } from './_lib/fb.js';
import crypto from 'node:crypto';

const hash=s=>crypto.createHash('sha256').update(String(s)).digest('hex');
const clean=(v,n)=>String(v==null?'':v).trim().slice(0,n);

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST'&&req.method!=='DELETE')return res.status(405).json({ok:false,error:'method_not_allowed'});
  const u=await verifyIdToken(req);
  if(!u||!(await allowedUid(u.uid)))return res.status(401).json({ok:false,error:'login_required'});
  try{
    let b=req.body;
    if(Buffer.isBuffer(b))b=b.toString('utf8');
    if(typeof b==='string'){try{b=JSON.parse(b||'{}')}catch(e){b={}}}
    b=b&&typeof b==='object'?b:{};
    const token=clean(b.token,4096);
    if(req.method==='DELETE'){
      if(token)await dbDel('user_push_tokens/'+u.uid+'/'+hash(token));
      return res.status(200).json({ok:true});
    }
    if(token.length<50)return res.status(400).json({ok:false,error:'invalid_token'});
    await dbSet('user_push_tokens/'+u.uid+'/'+hash(token),{token,updatedAt:new Date().toISOString(),uid:u.uid});
    return res.status(200).json({ok:true});
  }catch(e){
    console.error('user push token:',e&&e.message||e);
    return res.status(500).json({ok:false,error:'server_error'});
  }
}
