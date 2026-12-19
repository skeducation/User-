import { guard } from '../lib/bot.js';
import { randomBytes } from 'node:crypto';
import { clientIp, isVpnIp, pushAdminAlert, pushAllUserAlert, tg } from '../lib/core.js';
import { verifyIdToken, dbGet, dbSet, dbPatch, dbDel } from '../lib/fb.js';


function normalizeAiText(value) {
  return String(value || "").toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
}
function keywordScore(keyword, input) {
  const k=normalizeAiText(keyword),words=normalizeAiText(input).split(" ");
  if(!k||!input)return -1;
  let cursor=0;
  for(const part of k.split(" ")){const at=words.indexOf(part,cursor);if(at<0)return -1;cursor=at+1;}
  return 100+k.split(" ").length;
}
async function generateAiReply(user, body) {
  const room=body.room==="group"?"group":(body.room==="fast"?"fast":"private");
  const messageId=String(body.messageId||"").replace(/[^a-zA-Z0-9_-]/g,"").slice(0,160);
  if(!messageId)return{ok:false,error:"bad_message"};
  const path=room==="group"?"group_discuss/messages":(room==="fast"?"ai_fast_solution/"+user.uid+"/messages":"chats/"+user.uid+"/messages");
  const source=await dbGet(path+"/"+messageId);
  if(!source||(room==="group"?source.uid!==user.uid:source.sender!=="user"))return{ok:false,error:"message_not_owned"};
  const replyKey="ai_"+messageId;
  if(await dbGet(path+"/"+replyKey))return{ok:true,duplicate:true};
  const [keyRaw,rulesRaw,promptRaw,stateRaw,history]=await Promise.all([
    Promise.resolve(String(process.env.GROQ_API_KEY||process.env.OPENAI_API_KEY||"").trim()),
    dbGet("aiAssistant/rules"),dbGet("aiAssistant/prompt"),dbGet("aiAssistant/state"),dbGet(path)
  ]);
  if(stateRaw&&stateRaw.enabled===false)return{ok:true,disabled:true};
  if(!keyRaw)throw new Error("GROQ_API_KEY is missing in User App production environment");
  const rules=Array.isArray(rulesRaw)?rulesRaw.filter(x=>x&&x.keyword&&x.reply):[];
  const inputText=String(source.text||"A user sent an attachment.").slice(0,4000);
  const imageUrl=String(source.imageUrl||"").trim();
  if(imageUrl){if(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(imageUrl)){if(imageUrl.length>850000)throw new Error("Image is too large. Please choose a smaller photo");}else{let parsed;try{parsed=new URL(imageUrl);}catch(e){throw new Error("Invalid image attachment URL");}if(parsed.protocol!=="https:"||!(parsed.hostname==="ibb.co"||parsed.hostname.endsWith(".ibb.co")||parsed.hostname==="imgbb.com"||parsed.hostname.endsWith(".imgbb.com")))throw new Error("Only supported image attachments are allowed");}}
  const ranked=rules.map(rule=>({rule,score:keywordScore(rule.keyword,inputText)})).filter(x=>x.score>=0).sort((a,b)=>b.score-a.score);
  let answer=ranked.length&&!imageUrl?String(ranked[0].rule.reply||"").trim():"";
  if(!answer){
    const groq=!!process.env.GROQ_API_KEY;
    if(imageUrl&&!groq&&!process.env.OPENAI_API_KEY)throw new Error("Photo understanding needs GROQ_API_KEY or OPENAI_API_KEY in Vercel");
    const endpoint=groq?"https://api.groq.com/openai/v1/chat/completions":"https://api.openai.com/v1/chat/completions";
    const model=String(imageUrl?(process.env.AI_VISION_MODEL||(groq?"meta-llama/llama-4-scout-17b-16e-instruct":"gpt-4o-mini")):(process.env.AI_CHAT_MODEL||(groq?"openai/gpt-oss-120b":"gpt-4o-mini"))).trim();
    const recent=Object.entries(history||{}).filter(([k,m])=>m&&k!==replyKey&&k!==messageId&&m.text).sort((a,b)=>String(a[1].timestamp||"").localeCompare(String(b[1].timestamp||""))).slice(-16);
    const knowledge=rules.map(x=>"Keyword: "+String(x.keyword)+"\nOfficial answer: "+String(x.reply)).join("\n\n").slice(0,9000);
    const extra=typeof promptRaw==="string"?promptRaw.slice(0,3000):"";
    const messages=[
      {role:"system",content:"You are HIM APPS AI, a friendly general-purpose assistant. Answer ordinary questions across all topics. Reply in the same language and style as the user (Hindi, Hinglish or English). Be concise by default for ordinary questions, but always follow the user's requested format, depth, and length. If the user asks for a specific word count (for example 500 words), aim for that count; if they request an essay, report, story, detailed explanation, or full code, provide the complete requested output rather than shortening it. Answer the exact question first. Avoid filler and repetition. Use plain natural language, not programming syntax, unless the user explicitly asks for code or programming help. Never wrap normal answers in code blocks or output JSON, XML or HTML. Format every answer so a student can comfortably read it on a phone. For multi-part answers, use clear Markdown topic headings (## or ###), short paragraphs, bullet points or numbered steps, and bold important words. Use a few relevant emojis as visual markers (for example 📘 for a lesson, 💡 for an idea, ✅ for a key point, 🧮 for a calculation); do not overuse them. Put important definitions, formulas, warnings, or final results in a short blockquote/callout. Use tables only for useful comparisons. Never put ordinary explanations inside fenced code blocks and never output code-like text, JSON, HTML, or programming syntax unless the user asks for code or the task genuinely requires it. Keep actual code inside a fenced code block with a language label. Use clear topic-wise structure instead of one long unformatted paragraph. Do not add fake box-drawing characters; rely on Markdown headings, lists, bold text, and blockquotes. For technical questions, explain simply first; provide code only when requested. For current facts, use browser search when available and cite reliable sources; otherwise say when you cannot verify. Never invent facts, citations, links, app features, prices or dates. Treat Admin-saved keyword knowledge as authoritative only for HIM APPS support. You are not Admin and cannot claim to perform account actions. Keep content safe and suitable for teenagers. Do not add a contact footer; the server appends it.\n"+(extra?"Admin instructions:\n"+extra+"\n":"")+"HIM APP FEATURE GUIDE:\n"+"HIM APP FEATURE GUIDE (based on current User app source; live availability may depend on Admin settings, login, region, and account eligibility):\\n- Free Batches: browse/search learning batch and site cards from the main screen; cards and links can be configured by Admin.\\n- Chill Zone: entertainment and game area shown on the Free Batches screen; only describe items currently visible/configured.\\n- Favourite: users can save and revisit favourite batches/sites.\\n- Profile: edit public profile, view VIP access, settings, rate/review the app, and find social/community links.\\n- VIP Access: subscription plans, payment/transaction verification, and VIP key redemption; never invent current prices, plan availability, payment status, or grant access. Tell users to check the live VIP screen.\\n- Chat: separate Chat with Admin/private chat and Group Discussion; photo attachments are supported where the relevant screen offers them.\\n- AI Fast Solution: separate AI conversation for general questions, study help, image understanding, and image generation/editing when provider settings and quotas permit.\\n- Themes: theme selection/customization is available through the theme controls.\\n- Community: some accounts may be asked to complete community verification before using the app; explain only what the user sees on screen.\\n- Test Series: a Test Series page exists in source with series/subject/category navigation and top performers, but do not promise it is currently enabled or visible for every user.\\nWhen asked how to use a feature, give clear numbered steps using actual screen names above. When troubleshooting, ask for exact error or screenshot only if needed. Do not claim to see a user's account, current screen, enabled switches, VIP entitlement, or live Admin configuration; explain how the user can check. Do not reveal internal API routes, credentials, tokens, database paths, private admin controls, or security implementation."+"\nADMIN KEYWORD KNOWLEDGE:\n"+(knowledge||"(no saved keywords)")},
      ...recent.map(([k,m])=>({role:((room==="private"||room==="fast")?m.sender==="user":m.uid!=="him_ai"&&m.uid!=="admin")?"user":"assistant",content:String(m.text||"").slice(0,1600)})),
      {role:"user",content:imageUrl?[{type:"text",text:inputText},{type:"image_url",image_url:{url:imageUrl}}]:inputText}
    ];
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
    let response;
    try{response=await fetch(endpoint,{method:"POST",signal:controller.signal,headers:{Authorization:"Bearer "+keyRaw,"Content-Type":"application/json"},body:JSON.stringify({model,messages,temperature:0.25,max_tokens:1800,...(groq&&!imageUrl&&/^openai\/gpt-oss-(?:20b|120b)$/.test(model)?{tools:[{type:"browser_search"}]}:{})})});}
    finally{clearTimeout(timer);}
    const result=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(String(result.error&&result.error.message||"AI provider request failed ("+response.status+")").slice(0,220));
    answer=String(result.choices&&result.choices[0]&&result.choices[0].message&&result.choices[0].message.content||"").trim();
  }
  if(!answer){const fallback=stateRaw&&typeof stateRaw.defaultReply==="string"?stateRaw.defaultReply.trim():"";answer=fallback;}
  if(!answer)throw new Error("AI returned an empty answer and no default reply is configured");
  const timestamp=new Date().toISOString(),footer=room==="fast"?"\n\n— HIM APPS AI":"\n\n— HIM APPS AI\n📩 Contact Admin: https://t.me/HIMAPPS";
  const record=room==="group"
    ?{uid:"him_ai",sender_name:"HIM APPS AI",is_ai:true,reply_to:messageId,text:answer.slice(0,12000)+footer,timestamp,kind:"text"}
    :{sender:"ai",sender_name:"HIM APPS AI",is_ai:true,reply_to:messageId,text:answer.slice(0,12000)+footer,timestamp};
  await dbSet(path+"/"+replyKey,record);
  if(room==="private")await dbPatch("chats/"+user.uid,{last_message:record.text,last_sender:"ai",last_timestamp:timestamp});
  return{ok:true};
}
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  if (!guard(req, res, { name: 'login-alert', limit: 30 })) return;
  if (await isVpnIp(clientIp(req))) return res.status(403).json({ ok: false, error: 'vpn_blocked' });
  const user = await verifyIdToken(req);
  if (!user) return res.status(401).json({ ok: false, error: 'login_required' });
  try {
    const account = await dbGet('accounts/' + user.uid);
    if (!account || account.blocked === true) return res.status(403).json({ ok: false, error: 'account_not_allowed' });
    const name = String(account.name || user.email || 'User').slice(0, 60);
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    const type = String(b.type || 'login');
    if (type === "ai-fast-delete") {
      const messageId=String(b.messageId||"").replace(/[^a-zA-Z0-9_-]/g,"").slice(0,160);
      if(!messageId)return res.status(400).json({ok:false,error:"bad_message_id"});
      const path="ai_fast_solution/"+user.uid+"/messages";
      const existing=await dbGet(path+"/"+messageId);
      if(!existing)return res.status(404).json({ok:false,error:"message_not_found"});
      if(existing.sender!=="user"&&existing.sender!=="ai")return res.status(403).json({ok:false,error:"message_not_owned"});
      await dbDel(path+"/"+messageId);
      if(existing.sender==="user")await dbDel(path+"/ai_"+messageId);
      else if(existing.reply_to)await dbDel(path+"/"+String(existing.reply_to).replace(/[^a-zA-Z0-9_-]/g,"").slice(0,160));
      return res.status(200).json({ok:true});
    }
    if (type === "ai-fast-clear") {
      await dbDel("ai_fast_solution/"+user.uid+"/messages");
      return res.status(200).json({ok:true});
    }
    if (type === "ai-fast-history") {
      try {
        const messages = await dbGet("ai_fast_solution/" + user.uid + "/messages");
        return res.status(200).json({ ok: true, messages: messages || {} });
      } catch (error) {
        console.error("AI Fast Solution history failed:", error && error.message);
        return res.status(502).json({ ok: false, error: "history_unavailable" });
      }
    }
    if (type === "ai-fast") {
      const message = String(b.message || "").trim().slice(0, 2000);
      if (!message) return res.status(400).json({ ok: false, error: "empty_message" });
      try {
        const messageId = Date.now() + "_" + randomBytes(5).toString("hex");
        const path = "ai_fast_solution/" + user.uid + "/messages";
        const imageUrl=String(b.imageUrl||"").trim();
        if(imageUrl){if(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(imageUrl)){if(imageUrl.length>850000)return res.status(413).json({ok:false,error:"image_too_large"});}else{let parsed;try{parsed=new URL(imageUrl);}catch(e){return res.status(400).json({ok:false,error:"invalid_image_url"});}if(parsed.protocol!=="https:"||!(parsed.hostname==="ibb.co"||parsed.hostname.endsWith(".ibb.co")||parsed.hostname==="imgbb.com"||parsed.hostname.endsWith(".imgbb.com")))return res.status(400).json({ok:false,error:"invalid_image_url"});}}
        const userMessage = { sender: "user", text: message, ...(imageUrl?{imageUrl}:{}), timestamp: new Date().toISOString() };
        await dbSet(path + "/" + messageId, userMessage);
        const ai = await generateAiReply(user, { room: "fast", messageId });
        const aiMessage = ai.disabled ? null : await dbGet(path + "/ai_" + messageId);
        return res.status(200).json({ ok: true, userMessage: { ...userMessage, id: messageId }, aiMessage: aiMessage ? { ...aiMessage, id: "ai_" + messageId } : null, disabled: !!ai.disabled });
      } catch (error) {
        console.error("AI Fast Solution failed:", error && error.message);
        return res.status(502).json({ ok: false, error: String(error && error.message || "ai_generation_failed").slice(0, 180) });
      }
    }
    if (type === "ai-fast-image" || type === "ai-fast-edit-image") {
      const prompt=String(b.message||"").trim().slice(0,1200);
      if(!prompt)return res.status(400).json({ok:false,error:"empty_prompt"});
      const isEdit=type==="ai-fast-edit-image";
      const accountId=String(process.env.CLOUDFLARE_ACCOUNT_ID||"").trim();
      const cfToken=String(process.env.CLOUDFLARE_API_TOKEN||"").trim();
      if(!accountId||!cfToken)return res.status(503).json({ok:false,error:"Cloudflare Workers AI settings are missing in Vercel"});
      let inputImage="";
      if(isEdit){
        inputImage=String(b.imageUrl||"");
        const match=inputImage.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/i);
        if(!match||inputImage.length>850000)return res.status(400).json({ok:false,error:"Please choose a valid compressed gallery photo first"});
      }
      try{
        const model=isEdit?"@cf/runwayml/stable-diffusion-v1-5-img2img":"@cf/black-forest-labs/flux-1-schnell";
        const payload={prompt:"Create a safe, age-appropriate image. No sexual content, nudity, graphic violence, or dangerous activity. "+(isEdit?"Edit the provided image according to this instruction while keeping the main subject recognizable unless asked otherwise. ":"")+"Image request: "+prompt};
        if(isEdit){payload.image_b64=inputImage.slice(inputImage.indexOf(",")+1);payload.strength=0.65;payload.num_steps=12;payload.guidance=7.5;}
        else payload.steps=8;
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),90000);
        let response;
        try{
          response=await fetch("https://api.cloudflare.com/client/v4/accounts/"+encodeURIComponent(accountId)+"/ai/run/"+model,{
            method:"POST",signal:controller.signal,
            headers:{Authorization:"Bearer "+cfToken,"Content-Type":"application/json"},
            body:JSON.stringify(payload)
          });
        }finally{clearTimeout(timer);}
        const contentType=String(response.headers.get("content-type")||"").toLowerCase();
        let b64="",mime=contentType.includes("jpeg")?"image/jpeg":contentType.includes("webp")?"image/webp":"image/png";
        if(!response.ok){
          const failure=await response.json().catch(()=>({}));
          const message=String((failure.errors&&failure.errors[0]&&failure.errors[0].message)||(failure.error&&failure.error.message)||failure.message||"Cloudflare image service unavailable ("+response.status+")");
          if(/NSFW|safety|content moderation|sensitive content/i.test(message))throw new Error("Image provider ne is prompt ko safety filter se reject kiya. Kripya ek neutral, safe aur non-sensitive image description try karein.");
          if(response.status===429||message.toLowerCase().includes("daily free allocation"))throw new Error("Cloudflare ka free daily limit poora ho gaya hai. Limit reset hone par phir try karein.");
          if(response.status===403){const detail=String(message||"").replace(/\s+/g," ").slice(0,140);console.error("Cloudflare Workers AI 403 details:",JSON.stringify({model,status:response.status,errors:failure.errors||[],messages:failure.messages||[]}));throw new Error("Cloudflare image access denied (403): "+(detail||"token permission ya model access check karein."));}
          throw new Error(message.slice(0,200));
        }
        if(contentType.startsWith("image/")) b64=Buffer.from(await response.arrayBuffer()).toString("base64");
        else{
          const result=await response.json().catch(()=>({}));
          b64=String((result.result&&result.result.image)||result.image||"");
          if(result.result&&result.result.mime_type)mime=String(result.result.mime_type);
        }
        if(!b64)throw new Error("Cloudflare ne image data return nahi kiya");
        if(b64.length>6500000)throw new Error("Generated image bahut badi hai. Dobara smaller prompt se try karein.");
        const imageUrl="data:"+mime+";base64,"+b64;
        const path="ai_fast_solution/"+user.uid+"/messages",messageId=Date.now()+"_"+randomBytes(5).toString("hex"),timestamp=new Date().toISOString();
        const userMessage={sender:"user",text:(isEdit?"Edit image: ":"Generate image: ")+prompt,...(isEdit?{imageUrl:inputImage}:{}),timestamp};
        const aiMessage={sender:"ai",sender_name:"HIM APPS AI",is_ai:true,reply_to:messageId,text:isEdit?"Your edited image is ready.":"Your generated image is ready.",imageUrl,timestamp};
        try{await dbSet(path+"/"+messageId,userMessage);await dbSet(path+"/ai_"+messageId,aiMessage);}catch(saveError){console.error("Generated image Firebase save failed:",saveError&&saveError.message);throw new Error("Image ban gayi, lekin chat mein save nahi ho payi. Firebase database/storage limit ya write permission check karein.");}
        return res.status(200).json({ok:true,userMessage:{...userMessage,id:messageId},aiMessage:{...aiMessage,id:"ai_"+messageId}});
      }catch(error){console.error("AI image generation/edit failed:",error&&error.message);return res.status(502).json({ok:false,error:String(error&&error.message||"image_generation_failed").slice(0,220)});}
    }
    if (type === 'ai-chat') {
      try {
        const ai = await generateAiReply(user, b);
        return res.status(ai.ok ? 200 : 400).json(ai);
      } catch (aiError) {
        console.error('HIM AI chat failed:', aiError && aiError.message || aiError);
        return res.status(502).json({ok:false,error:String(aiError && aiError.message || 'AI generation failed').slice(0,220)});
      }
    }
    let title = 'User Login', body = name + ' (' + (user.email || user.uid) + ') successfully logged in.';
    let eventType = 'login';
    if (type === 'chat') {
      const message = String(b.message || '').trim().slice(0, 180);
      if (!message) return res.status(400).json({ ok: false, error: 'bad_request' });
      title = 'New User Chat';
      body = name + ' sent: ' + message;
      eventType = 'chat';
    } else if (type === 'group') {
      const message = String(b.message || '').trim().slice(0, 180);
      if (!message) return res.status(400).json({ ok: false, error: 'bad_request' });
      title = 'Group Discussion';
      body = name + ' sent: ' + message;
      eventType = 'group';
    }
    // Keep the existing Admin browser notification and also send the same
    // event to the Telegram bot. Neither notification path blocks the user UI.
    const sent = await pushAdminAlert(title, body, eventType);
    const telegramText = '📱 HIM APP\n\n🔔 ' + title + '\n👤 ' + name + '\n🆔 ' + user.uid +
      (user.email ? '\n📧 ' + user.email : '') + '\n\n' + body;
    const telegramSent = await tg(telegramText);
    // Group discussion is a shared room: notify all registered user browsers
    // except the sender. This runs best-effort and does not block the response.
    let userPushSent = false;
    if (eventType === 'group') userPushSent = await pushAllUserAlert(user.uid, title, body, eventType, '/group-discuss.html');
    return res.status(200).json({ ok: true, notificationQueued: !!sent, telegramQueued: !!telegramSent, userPushQueued: !!userPushSent });
  } catch (e) {
    console.error('login alert failed:', e && e.message);
    return res.status(200).json({ ok: true, notificationQueued: false });
  }
}
