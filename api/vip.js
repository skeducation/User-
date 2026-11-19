import crypto from 'node:crypto';
import { verifyIdToken, allowedUid, dbGet, dbSet, dbGetEtag, dbPutIfMatch } from './_lib/fb.js';
import { guard } from './_lib/bot.js';
import { clientIp, isVpnIp, pushAdminAlert } from './_lib/core.js';

const hash=s=>crypto.createHash('sha256').update(String(s)).digest('hex');
const clean=(v,n)=>String(v==null?'':v).trim().slice(0,n);
const validKey=/^VIP-[A-F0-9-]{8,80}$/;
const idRe=/^[-\w]{1,120}$/;

async function auth(req,res){
  const u=await verifyIdToken(req);
  if(!u)return null;
  if(!(await allowedUid(u.uid)))return null;
  return u;
}
function publicPlan(id,p){
  return {id,name:clean(p?.name,80),price:Number(p?.price)||0,scope:p?.scope==='all'?'all':'single',apkId:p?.scope==='single'?clean(p?.apkId,120):'',validityDays:p?.lifetime===true?0:Math.max(1,Math.min(3650,Number(p?.validityDays)||1)),lifetime:p?.lifetime===true,active:p?.active!==false};
}
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).json({ok:false,error:'method_not_allowed'});
  if(!guard(req,res,{name:'vip',limit:+process.env.RATE_VIP||30}))return;
  if(await isVpnIp(clientIp(req)))return res.status(403).json({ok:false,error:'vpn_blocked'});
  const u=await auth(req,res);
  if(!u)return res.status(401).json({ok:false,error:'login_required'});
  const b=req.body&&typeof req.body==='object'?req.body:{},action=clean(b.action,20);
  try{
    if(action==='config'){
      // Read the three VIP data nodes independently. Payment settings are
      // optional: a missing/temporarily unavailable payment node must never
      // hide the subscription plans themselves.
      const plansRaw=await dbGet('vipSubscriptions');
      let plans=Array.isArray(plansRaw)?Object.fromEntries(plansRaw.map((p,i)=>{const x=p&&typeof p==='object'?p:{},id=clean(x.id||x.key||('plan-'+i),120);return[id,x]}).filter(([id])=>/^[-\\w]{1,120}$/.test(id))):((plansRaw&&typeof plansRaw==='object')?plansRaw:{});
      // APK metadata must not be allowed to break the subscription list.
      // Plans are the primary source; APK lookup is only enrichment.
      let apksRaw={};
      try{apksRaw=await dbGet('apks')||{};}catch(e){console.error('VIP APK CONFIG ERROR:',e);}
      const apks=Object.entries(apksRaw&&typeof apksRaw==='object'?apksRaw:{}).map(([id,x])=>({id,name:clean(x?.name,120),active:x?.active!==false,vipEnabled:x?.vipEnabled===true}));
      const first=apks.find(x=>x.vipEnabled&&x.active);
      if(!Object.keys(plans).length){
        const now=new Date().toISOString();
        plans={
          ...(first?{site99:{name:'1 Site VIP',price:99,scope:'single',apkId:first.id,validityDays:30,lifetime:false,active:true,createdAt:now,updatedAt:now}}:{}),
          all399:{name:'All VIP',price:399,scope:'all',apkId:'',validityDays:30,lifetime:false,active:true,createdAt:now,updatedAt:now}
        };
      }else if(first&&plans.site99&&plans.site99.scope==='single'&&!plans.site99.apkId){
        // Repair only in the response; config remains read-only.
        plans={...plans,site99:{...plans.site99,apkId:first.id}};
      }
      let pay={};
      try{pay=await dbGet('vipPaymentSettings')||{};}catch(e){console.error('VIP PAYMENT CONFIG ERROR:',e);}
      const out=Object.entries(plans).filter(([,p])=>p&&p.active!==false).map(([id,p])=>publicPlan(id,p));
      return res.status(200).json({ok:true,subscriptions:out,apks,payment:{
        paymentMethod:['bank','qr','both'].includes(String(pay?.paymentMethod))?String(pay.paymentMethod):'bank',
        bankName:clean(pay?.bankName,100),accountHolder:clean(pay?.accountHolder,100),
        accountNumber:clean(pay?.accountNumber,40),ifsc:clean(pay?.ifsc,30),
        qrCodeUrl:/^https:\/\//i.test(String(pay?.qrCodeUrl||''))?clean(pay.qrCodeUrl,2000):'',
        instructions:clean(pay?.instructions,500)
      }});
    }

    if(action==='submitPayment'){
      const planId=clean(b.planId,120),apkId=clean(b.apkId,120),screenshotUrl=clean(b.screenshotUrl,2000);
      const screenshotHash=clean(b.screenshotHash,64).toLowerCase(),paymentText=clean(b.paymentText,12000);
      if(!/^[-\\w]{1,120}$/.test(planId)||!/^https:\\/\\//i.test(screenshotUrl)||!/^[a-f0-9]{64}$/.test(screenshotHash))
        return res.status(400).json({ok:false,error:'invalid_payment_request'});
      const plan=await dbGet('vipSubscriptions/'+planId);
      if(!plan||plan.active===false)return res.status(403).json({ok:false,error:'plan_unavailable'});
      const planScope=plan.scope==='all'?'all':'single';
      if(planScope==='single'&&String(plan.apkId||'')!==apkId)return res.status(403).json({ok:false,error:'wrong_batch'});
      const ocr=paymentText.replace(/,/g,'').toLowerCase();
      const paymentSignal=/(upi|utr|transaction|txn|paid|payment|successful|success|completed|credited|debited|bank|gpay|google pay|phonepe|paytm|bhim|razorpay|cashfree|transfer|sent to|received)/i.test(ocr);
      const price=Number(plan.price)||0;
      const amounts=[...ocr.matchAll(/(?:rs\\.?|inr|₹)?\\s*(\\d{1,7}(?:\\.\\d{1,2})?)/gi)].map(m=>Number(m[1])).filter(Number.isFinite);
      const amountSignal=price<=0||amounts.some(v=>Math.abs(v-price)<0.01);
      if(!paymentSignal)return res.status(400).json({ok:false,error:'payment_screenshot_required'});
      if(!amountSignal)return res.status(400).json({ok:false,error:'payment_amount_mismatch'});
      const allRequests=await dbGet('vipPaymentRequests')||{};
      const rows=Object.values(allRequests).filter(x=>x&&typeof x==='object');
      const now=Date.now(),dayAgo=now-24*60*60*1000;
      if(rows.some(x=>x.userId===u.uid&&x.status==='pending'))return res.status(409).json({ok:false,error:'pending_payment_request'});
      if(rows.some(x=>x.screenshotHash===screenshotHash))return res.status(409).json({ok:false,error:'duplicate_payment_screenshot'});
      if(rows.filter(x=>x.userId===u.uid&&Date.parse(x.createdAt||'')>=dayAgo).length>=3)return res.status(429).json({ok:false,error:'too_many_payment_requests'});
      const reqData={userId:u.uid,userEmail:u.email||'',planId,planName:clean(plan.name,80),price,
        scope:planScope,apkId:planScope==='all'?'':apkId,screenshotUrl,screenshotHash,
        paymentText:clean(paymentText,4000),createdAt:new Date().toISOString(),
        status:'pending',reviewedAt:'',reviewedBy:'',keyId:''};
      const requestId=crypto.randomBytes(12).toString('hex'); await dbSet('vipPaymentRequests/'+requestId,reqData);
      // Payment submission must stay fast; FCM notification is best-effort and non-blocking.
      void pushAdminAlert('New VIP Payment Screenshot', (u.email||'User') + ' submitted ' + clean(plan.name,80) + ' payment screenshot.', 'payment');
      return res.status(200).json({ok:true,requestId});
    }

    if(action==='myAccess'){
      const access=await dbGet('vipAccess/'+u.uid)||{};
      const apks=await dbGet('apks')||{};
      const alive=x=>x&&x.status==='active'&&(x.lifetime===true||Number(x.expiresAt||0)>Date.now());
      const out=Object.entries(access).map(([id,x])=>({accessId:id,siteName:id==='all'?'All VIP Sites':(apks[id]?.name||id),
        apkId:id==='all'?'all':id,planName:x.planName||'VIP',scope:x.scope||'single',activatedAt:x.activatedAt||'',
        expiresAt:Number(x.expiresAt)||0,lifetime:x.lifetime===true,status:x.status||'active',
        platform:x.platform||'all',active:alive(x)}));
      return res.status(200).json({ok:true,access:out});
    }

    const requestedScope=b.scope==='all'?'all':'single';
    const apkId=clean(b.apkId,120),deviceId=clean(b.deviceId,256);
    const platform=['all','android','ios','web'].includes(String(b.platform))?String(b.platform):'web';
    if(!deviceId)return res.status(400).json({ok:false,error:'invalid_input'});

    if(action==='checkAll'){
      const access=await dbGet('vipAccess/'+u.uid+'/all');
      const alive=x=>x&&x.status==='active'&&(x.lifetime===true||Number(x.expiresAt||0)>Date.now());
      if(!alive(access))return res.status(403).json({ok:false,error:'no_access'});
      const accessPlatform=String(access.platform||'all');
      if(accessPlatform!=='all'&&accessPlatform!==platform)return res.status(403).json({ok:false,error:'wrong_platform'});
      if(access.deviceHash!==hash(deviceId))return res.status(403).json({ok:false,error:'device_bound'});
      return res.status(200).json({ok:true,validUntil:Number(access.expiresAt)||0,lifetime:access.lifetime===true});
    }

    if(action==='open'){
      if(!idRe.test(apkId))return res.status(400).json({ok:false,error:'invalid_input'});
      const [specific,all]=await Promise.all([dbGet('vipAccess/'+u.uid+'/'+apkId),dbGet('vipAccess/'+u.uid+'/all')]);
      const alive=x=>x&&x.status==='active'&&(x.lifetime===true||Number(x.expiresAt||0)>Date.now());
      const access=alive(specific)?specific:(alive(all)?all:null);
      if(!access)return res.status(403).json({ok:false,error:'no_access'});
      const accessPlatform=String(access.platform||'all');
      if(accessPlatform!=='all'&&accessPlatform!==platform)return res.status(403).json({ok:false,error:'wrong_platform'});
      if(access.deviceHash!==hash(deviceId))return res.status(403).json({ok:false,error:'device_bound'});
      const apk=await dbGet('apks/'+apkId);
      if(!apk||apk.active===false)return res.status(404).json({ok:false,error:'batch_not_found'});
      if(apk.vipEnabled!==true)return res.status(403).json({ok:false,error:'vip_disabled'});
      return res.status(200).json({ok:true,url:clean(apk.url,2000),validUntil:Number(access.expiresAt)||0,lifetime:access.lifetime===true});
    }

    if(action==='check'){
      if(!idRe.test(apkId))return res.status(400).json({ok:false,error:'invalid_input'});
      const [specific,all]=await Promise.all([dbGet('vipAccess/'+u.uid+'/'+apkId),dbGet('vipAccess/'+u.uid+'/all')]);
      const alive=x=>x&&x.status==='active'&&(x.lifetime===true||Number(x.expiresAt||0)>Date.now());
      const access=alive(specific)?specific:(alive(all)?all:null);
      if(!access)return res.status(403).json({ok:false,error:'no_access'});
      const accessPlatform=String(access.platform||'all');
      if(accessPlatform!=='all'&&accessPlatform!==platform)return res.status(403).json({ok:false,error:'wrong_platform'});
      if(access.deviceHash!==hash(deviceId))return res.status(403).json({ok:false,error:'device_bound'});
      const apk=await dbGet('apks/'+apkId);
      if(!apk||apk.active===false)return res.status(404).json({ok:false,error:'batch_not_found'});
      if(apk.vipEnabled!==true)return res.status(403).json({ok:false,error:'vip_disabled'});
      return res.status(200).json({ok:true,validUntil:Number(access.expiresAt),scope:access.scope||'single'});
    }

    if(action!=='redeem')return res.status(400).json({ok:false,error:'bad_action'});
    if(requestedScope==='single'&&!idRe.test(apkId))return res.status(400).json({ok:false,error:'invalid_input'});

    const plain=clean(b.key,120).toUpperCase();
    if(!validKey.test(plain))return res.status(400).json({ok:false,error:'invalid_input'});
    const keyHash=hash(plain);

    for(let attempt=0;attempt<4;attempt++){
      const snap=await dbGetEtag('vipCodes/'+keyHash),code=snap.value;
      if(!code||typeof code!=='object'||code.revoked===true)return res.status(403).json({ok:false,error:'invalid_key'});

      // The redemption screen itself is part of the security boundary:
      // an ALL-VIP key must be entered only from the ALL VIP screen, while
      // a site-specific key must be entered only from that site's VIP screen.
      const codeScope=code.scope==='all'?'all':'single';
      if(codeScope!==requestedScope)return res.status(403).json({ok:false,error:'wrong_scope'});

      const maxUsers=Math.max(1,Number(code.maxUsers)||1),count=Math.max(0,Number(code.redemptionCount)||0);
      if(count>=maxUsers)return res.status(403).json({ok:false,error:'used_key'});
      if(code.lifetime!==true&&Number(code.validUntil||0)<=Date.now())return res.status(403).json({ok:false,error:'expired'});

      const allowedPlatform=String(code.platform||'all');
      if(allowedPlatform!=='all'&&allowedPlatform!==platform)return res.status(403).json({ok:false,error:'wrong_platform'});

      if(codeScope==='single'){
        const target=await dbGet('apks/'+apkId);
        if(!target||target.active===false)return res.status(404).json({ok:false,error:'batch_not_found'});
        if(target.vipEnabled!==true)return res.status(403).json({ok:false,error:'vip_disabled'});
        if(String(code.apkId||'')!==apkId)return res.status(403).json({ok:false,error:'wrong_batch'});
      }

      const already=await dbGet('vipRedemptions/'+keyHash+'/'+u.uid);
      if(already&&already.status==='active')return res.status(403).json({ok:false,error:'used_key'});

      const dh=hash(deviceId),now=Date.now(),next={...code,redemptionCount:count+1,status:(count+1)>=maxUsers?'used':'unused'};
      if(count===0){next.usedAt=now;next.usedBy=u.uid;next.usedDeviceHash=dh;next.usedDeviceAt=new Date(now).toISOString();}
      const wr=await dbPutIfMatch('vipCodes/'+keyHash,next,snap.etag);
      if(!wr.ok&&wr.status===412)continue;
      if(!wr.ok)throw new Error('db '+wr.status);

      const access={keyId:keyHash,subscriptionId:code.subscriptionId||'',planName:code.planName||'',
        price:Number(code.price)||0,scope:codeScope,apkId:codeScope==='all'?'all':String(code.apkId||apkId),
        activatedAt:new Date(now).toISOString(),expiresAt:Number(code.validUntil)||0,
        lifetime:code.lifetime===true,status:'active',deviceHash:dh,lastSeenAt:new Date(now).toISOString(),
        platform:allowedPlatform};

      const accessPath=codeScope==='all'?('vipAccess/'+u.uid+'/all'):('vipAccess/'+u.uid+'/'+apkId);
      await dbSet(accessPath,access);
      await dbSet('vipRedemptions/'+keyHash+'/'+u.uid,{
        keyId:keyHash,userId:u.uid,userEmail:u.email||'',
        apkId:codeScope==='all'?'all':String(code.apkId||apkId),
        subscriptionId:code.subscriptionId||'',planName:code.planName||'',
        price:Number(code.price)||0,scope:codeScope,redeemedAt:new Date(now).toISOString(),
        expiresAt:Number(code.validUntil)||0,lifetime:code.lifetime===true,deviceHash:dh,
        status:'active',platform:allowedPlatform
      });
      return res.status(200).json({ok:true,scope:codeScope,apkId:codeScope==='all'?'all':code.apkId,
        validUntil:Number(code.validUntil)||0,lifetime:code.lifetime===true});
    }
    return res.status(409).json({ok:false,error:'redeem_conflict'});
  }catch(e){
    const msg=String(e&&e.message||'');
    console.error('VIP API ERROR:', e && (e.stack || e.message) || e);
    let error='db';
    if(msg.includes('firebase service account missing')) error='firebase_config_missing';
    else if(msg.includes('firebase service account invalid json')) error='firebase_config_invalid';
    else if(msg.includes('firebase service account incomplete')) error='firebase_config_incomplete';
    else if(msg.includes('firebase database url missing or invalid')) error='firebase_database_url_invalid';
    else if(msg.startsWith('google auth failed ')) error='firebase_auth_failed';
    else if(msg.startsWith('db 401')) error='firebase_unauthorized';
    else if(msg.startsWith('db 403')) error='firebase_forbidden';
    else if(msg.startsWith('db 404')) error='firebase_database_not_found';
    else if(msg.startsWith('db 400')) error='firebase_bad_request';
    else if(msg.startsWith('db 500')||msg.startsWith('db 502')||msg.startsWith('db 503')) error='firebase_unavailable';
    return res.status(502).json({ok:false,error});
  }
}
