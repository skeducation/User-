import { guard } from './_lib/bot.js';
import { verifyIdToken, allowedUid, dbGet, dbGetEtag, dbPutIfMatch } from './_lib/fb.js';

const PLATFORMS = new Set(['telegram','youtube','whatsapp']);
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(!['GET','POST'].includes(req.method))return res.status(405).json({ok:false});
  if(!guard(req,res,{name:'community-click',limit:60}))return;
  const user=await verifyIdToken(req);
  if(!user)return res.status(401).json({ok:false,error:'login_required'});
  if(!(await allowedUid(user.uid)))return res.status(403).json({ok:false,error:'not_allowed'});
  let platform=String(req.method==='GET'?(req.query?.platform||''):(req.body?.platform||'')).toLowerCase();
  if(!PLATFORMS.has(platform))return res.status(400).json({ok:false,error:'bad_platform'});
  const path='communityStats/'+platform;
  try{
    if(req.method==='GET'){
      const value=await dbGet(path);
      return res.status(200).json({ok:true,count:Math.max(0,Number(value?.count)||0)});
    }
    // ETag compare-and-swap prevents simultaneous clicks from losing increments.
    for(let i=0;i<5;i++){
      const current=await dbGetEtag(path);
      const count=Math.max(0,Number(current.value?.count)||0)+1;
      const saved=await dbPutIfMatch(path,{count,updatedAt:Date.now()},current.etag);
      if(saved.ok)return res.status(200).json({ok:true,count});
    }
    return res.status(409).json({ok:false,error:'retry'});
  }catch(e){
    console.error('community click counter failed:',e?.message||e);
    return res.status(502).json({ok:false,error:'counter_unavailable'});
  }
}