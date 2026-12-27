import { guard } from '../lib/bot.js';
import { verifyIdToken, dbGet } from '../lib/fb.js';

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).json({ok:false,error:'Method not allowed'});
  if(!guard(req,res,{name:'ai-image-download',limit:20}))return;
  const form=req.body&&typeof req.body==='object'?req.body:{};\n  const authReq={headers:{...(req.headers||{}),authorization:'Bearer '+String(form.idToken||'')}};\n  const user=await verifyIdToken(authReq);
  if(!user)return res.status(401).json({ok:false,error:'login_required'});
  try{
    const account=await dbGet('accounts/'+user.uid);
    if(!account||account.blocked===true)return res.status(403).json({ok:false,error:'account_not_allowed'});
    const messageId=String(form.messageId||'').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,160);
    if(!messageId)return res.status(400).json({ok:false,error:'bad_message'});
    const message=await dbGet('ai_fast_solution/'+user.uid+'/messages/ai_'+messageId);
    const imageUrl=String(message?.imageUrl||'');
    let type='',bytes;
    const inline=imageUrl.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/i);
    if(inline){
      type='image/'+inline[1].toLowerCase();
      bytes=Buffer.from(inline[2],'base64');
    }else{
      let parsed;
      try{parsed=new URL(imageUrl);}catch(e){return res.status(404).json({ok:false,error:'image_not_found'});}
      const allowedHost=h=>h==='ibb.co'||h.endsWith('.ibb.co')||h==='imgbb.com'||h.endsWith('.imgbb.com');
      if(parsed.protocol!=='https:'||!allowedHost(parsed.hostname))return res.status(403).json({ok:false,error:'image_host_not_allowed'});
      const upstream=await fetch(imageUrl,{redirect:'follow'});
      if(!upstream.ok)return res.status(502).json({ok:false,error:'image_download_failed'});
      const finalUrl=new URL(upstream.url||imageUrl);
      if(finalUrl.protocol!=='https:'||!allowedHost(finalUrl.hostname))return res.status(403).json({ok:false,error:'image_host_not_allowed'});
      type=String(upstream.headers.get('content-type')||'').toLowerCase();
      if(!type.startsWith('image/'))return res.status(415).json({ok:false,error:'invalid_image'});
      bytes=Buffer.from(await upstream.arrayBuffer());
    }
    if(bytes.length>12*1024*1024)return res.status(413).json({ok:false,error:'image_too_large'});
    const ext=type.includes('png')?'png':type.includes('webp')?'webp':'jpg';
    res.setHeader('Content-Type',type);
    res.setHeader('Content-Length',String(bytes.length));
    res.setHeader('Content-Disposition','attachment; filename="him-apps-ai-image.'+ext+'"');
    return res.status(200).send(bytes);
  }catch(error){console.error('AI image download failed:',error&&error.message);return res.status(502).json({ok:false,error:'image_download_failed'});}
}
