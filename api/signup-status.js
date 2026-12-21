import crypto from 'node:crypto';
import { guard } from '../lib/bot.js';
import { dbGet } from '../lib/core.js';
const hash=value=>crypto.createHash('sha256').update(String(value)).digest('hex');
const send=(res,status,data)=>{res.setHeader('Cache-Control','no-store');return res.status(status).json(data)};
export default async function handler(req,res){
  if(req.method!=='POST') return send(res,405,{ok:false});
  if(!guard(req,res,{name:'signup-status',limit:30})) return;
  try{
    let b=req.body;if(typeof b==='string'){try{b=JSON.parse(b)}catch{b={}}}
    const rid=String(b?.requestId||''),poll=String(b?.pollToken||'');
    if(!/^[a-f0-9]{48}$/.test(rid)||!/^[a-f0-9]{64}$/.test(poll)) return send(res,400,{ok:false,error:'invalid_request'});
    const record=await dbGet('private/emailApprovals/'+hash(rid));
    if(!record||record.pollHash!==hash(poll)) return send(res,404,{ok:false,error:'request_not_found'});
    if(Number(record.expiresAt)<=Date.now()&&record.status==='pending') return send(res,200,{ok:true,status:'expired'});
    return send(res,200,{ok:true,status:String(record.status||'pending'),email:record.status==='approved'?record.email:undefined,expiresAt:record.expiresAt});
  }catch(e){return send(res,503,{ok:false,error:'status_unavailable'})}
}
