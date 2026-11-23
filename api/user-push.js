import crypto from 'node:crypto';
import { dbSet, dbDel, verifyIdToken, allowedUid } from './_lib/fb.js';
import { send, readJson } from './_lib/core.js';

const keyForToken=token=>crypto.createHash('sha256').update(String(token)).digest('hex').slice(0,40);

export default async function handler(req,res){
  if(req.method!=='POST'&&req.method!=='DELETE')return send(res,405,{ok:false,error:'method_not_allowed'});
  const u=await verifyIdToken(req);
  if(!u||!(await allowedUid(u.uid)))return send(res,401,{ok:false,error:'login_required'});
  const b=await readJson(req),token=String(b.token||'').trim();
  if(token.length<50||token.length>5000)return send(res,400,{ok:false,error:'bad_token'});
  const key=keyForToken(token),path='user_push_tokens/'+u.uid+'/'+key;
  if(req.method==='DELETE'){await dbDel(path);return send(res,200,{ok:true});}
  await dbSet(path,{token,createdAt:new Date().toISOString(),ua:String((req.headers||{})['user-agent']||'').slice(0,160)});
  return send(res,200,{ok:true});
}
