import crypto from 'node:crypto';
import { verifyIdToken, allowedUid, dbGet, dbSet } from './_lib/fb.js';
import { guard } from './_lib/bot.js';
import { clientIp, isVpnIp } from './_lib/core.js';
const hash=s=>crypto.createHash('sha256').update(String(s)).digest('hex');
const clean=(v,n)=>String(v==null?'':v).trim().slice(0,n);
const validKey=/^VIP-[A-F0-9-]{8,80}$/;
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).json({ok:false,error:'method_not_allowed'});
  if(!guard(req,res,{name:'vip',limit:+process.env.RATE_VIP||30}))return;
  if(await isVpnIp(clientIp(req)))return res.status(403).json({ok:false,error:'vpn_blocked'});
  const u=await verifyIdToken(req); if(!u)return res.status(401).json({ok:false,error:'login_required'});
  if(!(await allowedUid(u.uid)))return res.status(403).json({ok:false,error:'not_allowed'});
  const b=req.body&&typeof req.body==='object'?req.body:{};
  const action=clean(b.action,20),plain=clean(b.key,120).toUpperCase(),apkId=clean(b.apkId,120),deviceId=clean(b.deviceId,256);
  if(action!=='redeem'&&action!=='check')return res.status(400).json({ok:false,error:'bad_action'});
  if(!validKey.test(plain)||!/^[-\w]{1,120}$/.test(apkId)||!deviceId)return res.status(400).json({ok:false,error:'invalid_input'});
  try{
    const code=await dbGet('vipCodes/'+hash(plain));
    if(!code||code.revoked===true)return res.status(403).json({ok:false,error:'invalid_key'});
    if(Number(code.usedAt||0)>0){
      // A VIP key is one-time-use. Any later attempt is rejected and the key is expired/revoked.
      if(code.revoked!==true) await dbSet('vipCodes/'+hash(plain)+'/revoked',true);
      return res.status(403).json({ok:false,error:'used_key'});
    }
    if(Number(code.validUntil||0)<=Date.now())return res.status(403).json({ok:false,error:'expired'});
    const apk=await dbGet('apks/'+apkId);
    if(!apk||apk.active===false)return res.status(404).json({ok:false,error:'batch_not_found'});
    if(apk.vipEnabled!==true)return res.status(403).json({ok:false,error:'vip_disabled'});
    if(code.scope!=='all'&&String(code.apkId||'')!==apkId)return res.status(403).json({ok:false,error:'wrong_batch'});
    const ch=hash(deviceId),devices=code.devices&&typeof code.devices==='object'?code.devices:{};
    if(!devices[ch]){
      if(Object.keys(devices).length>=1)return res.status(403).json({ok:false,error:'device_limit'});
      await dbSet('vipCodes/'+hash(plain)+'/devices/'+ch,{uid:u.uid,claimedAt:new Date().toISOString(),lastSeen:new Date().toISOString()});
      await dbSet('vipCodes/'+hash(plain)+'/usedAt',Date.now());
      await dbSet('vipCodes/'+hash(plain)+'/usedBy',u.uid);
    }else if(devices[ch].uid!==u.uid)return res.status(403).json({ok:false,error:'device_bound'});
    else await dbSet('vipCodes/'+hash(plain)+'/devices/'+ch+'/lastSeen',new Date().toISOString());
    return res.status(200).json({ok:true,scope:code.scope,apkId:code.scope==='all'?'all':code.apkId,validUntil:Number(code.validUntil),maxDevices:Number(code.maxDevices)||1});
  }catch(e){console.error('VIP redeem:',e&&e.message);return res.status(502).json({ok:false,error:'db'});}
}
