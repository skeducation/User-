import crypto from 'node:crypto';
import { accessToken, verifyIdToken, allowedUid, dbGet, dbSet } from './_lib/fb.js';
const hash=s=>crypto.createHash('sha256').update(String(s)).digest('hex'),clean=s=>String(s||'').trim();
async function claim(h,uid,deviceId,apkId){
 const base=String(process.env.FIREBASE_DATABASE_URL||'').replace(/\/$/,'');const url=base+'/vip_codes/'+h+'.json',token=await accessToken();
 const get=await fetch(url,{headers:{Authorization:'Bearer '+token,'X-Firebase-ETag':'true'},cache:'no-store'});if(!get.ok)throw Error('db_read');
 const etag=get.headers.get('etag'),code=await get.json();if(!code||code.status!=='unused'||code.apkId!==apkId)return false;
 const now=Date.now(),days=Number(code.durationDays)||0,expiresAt=days?now+days*86400000:null,next={...code,status:'activated',activatedAt:new Date(now).toISOString(),uid,deviceId,expiresAt};
 const put=await fetch(url,{method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','if-match':etag},body:JSON.stringify(next)});if(put.status===412)return false;if(!put.ok)throw Error('db_write');
 await dbSet('vip_access/'+apkId+'/'+uid,{deviceId,activatedAt:next.activatedAt,expiresAt,codeHash:h});return {expiresAt};
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');if(!['GET','POST'].includes(req.method))return res.status(405).json({ok:false,error:'method_not_allowed'});
 try{
  const u=await verifyIdToken(req);if(!u||!(await allowedUid(u.uid)))return res.status(401).json({ok:false,error:'login_required'});
  const b=req.method==='POST'?(typeof req.body==='string'?JSON.parse(req.body||'{}'):(req.body||{})):{},q=req.query||{},apkId=clean(req.method==='GET'?q.apkId:b.apkId);
  if(!/^[A-Za-z0-9_-]{1,120}$/.test(apkId))return res.status(400).json({ok:false,error:'bad_apk'});
  const apk=await dbGet('apks/'+apkId);if(!apk||apk.active===false)return res.status(404).json({ok:false,error:'apk_not_found'});if(apk.paid!==true)return res.status(400).json({ok:false,error:'not_vip_apk'});
  const access=await dbGet('vip_access/'+apkId+'/'+u.uid),deviceId=clean(req.method==='GET'?q.deviceId:b.deviceId),active=!!(access&&access.deviceId===deviceId&&(access.expiresAt==null||access.expiresAt>Date.now())),paymentDetails=String(await dbGet('vip_settings/paymentDetails')||'');
  if(req.method==='GET')return res.status(200).json({ok:true,active,expiresAt:access&&access.expiresAt,apkName:apk.name,paymentDetails});
  if(b.action!=='redeem')return res.status(400).json({ok:false,error:'bad_action'});const code=clean(b.code).toUpperCase();
  if(!/^[A-Z0-9-]{8,40}$/.test(code)||!/^[a-f0-9]{32,64}$/i.test(deviceId))return res.status(400).json({ok:false,error:'bad_code_or_device'});
  if(access&&access.deviceId){if(access.deviceId!==deviceId)return res.status(409).json({ok:false,error:'already_activated_on_another_device'});if(access.expiresAt==null||access.expiresAt>Date.now())return res.status(200).json({ok:true,already:true,expiresAt:access.expiresAt})}
  const result=await claim(hash(code),u.uid,deviceId,apkId);if(!result)return res.status(409).json({ok:false,error:'invalid_used_or_wrong_apk_code'});return res.status(200).json({ok:true,expiresAt:result.expiresAt});
 }catch(e){console.error('vip:',e&&e.message);return res.status(502).json({ok:false,error:'server_error'})}
}