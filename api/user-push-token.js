import { verifyIdToken } from './_lib/fb.js';
import { dbSet, dbDel, sha } from './_lib/core.js';

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST'&&req.method!=='DELETE')return res.status(405).json({ok:false});
  const user=await verifyIdToken(req);
  if(!user)return res.status(401).json({ok:false,error:'login_required'});
  let b=req.body;
  if(typeof b==='string'){try{b=JSON.parse(b||'{}')}catch(e){b={}}}
  b=b||{};
  const token=String(b.token||'').trim();
  if(req.method==='DELETE'){
    if(token)await dbDel('user_push_tokens/'+user.uid+'/'+sha(token).slice(0,40));
    return res.status(200).json({ok:true});
  }
  if(token.length<50||token.length>5000)return res.status(400).json({ok:false,error:'bad_token'});
  const key=sha(token).slice(0,40);
  await dbSet('user_push_tokens/'+user.uid+'/'+key,{token,createdAt:new Date().toISOString(),ua:String((req.headers||{})['user-agent']||'').slice(0,160)});
  return res.status(200).json({ok:true});
}
