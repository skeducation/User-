/* HIM APP — configuration (him.js)  BY HIMANSHU
   No secrets in this file. Firebase config comes from Vercel Environment Variables via /api/config. */
const firebaseConfig = window.__HIM_CONFIG || {};
const HIM_READY = !!(firebaseConfig.databaseURL && firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);

// Performance mode: keep the existing UI/features, but remove expensive visual work
// on low-memory/mobile devices and inside the Android WebView wrapper.
(function(){
  try{
    const ua=navigator.userAgent||"";
    const webview=/HIMAPPWebView\/1\.0/i.test(ua);
    const mobile=/Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    const low=webview || (navigator.deviceMemory && navigator.deviceMemory<=2) ||
      (navigator.hardwareConcurrency && navigator.hardwareConcurrency<=4) ||
      !!(navigator.connection&&navigator.connection.saveData);
    if(mobile) document.documentElement.classList.add("him-mobile");
    if(webview) document.documentElement.classList.add("him-webview");
    if(low) document.documentElement.classList.add("him-low-perf");
  }catch(e){}
})();

// Watchdog: Firebase SDK (gstatic.com) load na ho / config set na ho to user ko saaf message dikhao.
(function () {
  function banner(msg, reload) {
    if (document.getElementById("himWarn") || !document.body) return;
    var b = document.createElement("div");
    b.id = "himWarn";
    b.setAttribute("style", "position:fixed;left:10px;right:10px;bottom:14px;max-width:480px;margin:0 auto;background:#1c2136;color:#fff;padding:14px 16px;border-radius:12px;font:600 13px/1.5 system-ui,sans-serif;z-index:9999;box-shadow:0 10px 30px rgba(0,0,0,.4)");
    b.innerHTML = msg + (reload ? '<br><button type="button" style="margin-top:8px;border:0;border-radius:8px;padding:8px 14px;font-weight:700;background:#7c5cff;color:#fff" onclick="location.reload()">🔄 Reload</button>' : "");
    document.body.appendChild(b);
  }
  window.addEventListener("load", function () {
    // Do not show a configuration warning merely because /api/config or the
    // Firebase SDK is a little slow on mobile. Firebase initialization below
    // retries for several seconds. Only warn if Firebase is genuinely still
    // unavailable after that retry window.
    setTimeout(function () {
      if (typeof testDb !== "undefined" && testDb) return;
      if (!HIM_READY) {
        banner("⚙️ Database connection is not available yet. Please refresh once.", true);
        return;
      }
      if (typeof firebase === "undefined") {
        banner("⚠️ Firebase could not load. Check your internet connection, or turn off any VPN / ad-blocker.", true);
        return;
      }
      banner("⚠️ Database connection could not be started. Please reload the app.", true);
    }, 9000);
  });
})();

// Firebase starts on DOMContentLoaded (before every page script, because this file is loaded first).
let db = null, testDb = null, himAuth = null;
let _authRes, _authStateKnown = false;
window.himAuthReady = new Promise(function (r) { _authRes = r; });
let _himApiToken="",_himApiTokenAt=0;
// Give Firebase Auth enough time to restore a saved login on slow mobile/PWA connections.
// The fallback prevents a permanently pending startup if the SDK itself never loads.
setTimeout(function () { _authRes(); }, 15000);

let _himAdminChatPushInstalled=false;
async function installAdminChatPushHook(user){
  try{
    if(_himAdminChatPushInstalled||!user||!firebase.database||!firebase.database.Reference)return;
    const tokenResult=await user.getIdTokenResult();
    if(!tokenResult||tokenResult.claims?.admin!==true)return;
    const Ref=firebase.database.Reference, original=Ref.prototype.push;
    if(typeof original!=="function")return;
    _himAdminChatPushInstalled=true;
    Ref.prototype.push=function(value, onComplete){
      const result=original.call(this,value,onComplete);
      try{
        const path=String(this.toString()||"");
        const m=path.match(/\/chats\/([^/]+)\/messages$/);
        const msg=value&&typeof value==="object"&&value.sender==="admin"?String(value.text||"").trim():"";
        if(m&&msg){
          const uid=decodeURIComponent(m[1]);
          user.getIdToken().then(idToken=>{
            fetch("/api/telegram",{
              method:"POST",keepalive:true,headers:{"Content-Type":"application/json",Authorization:"Bearer "+idToken},
              body:JSON.stringify({type:"push-user",uid,messageText:msg})
            }).catch(()=>{});
          }).catch(()=>{});
        }
      }catch(e){}
      return result;
    };
  }catch(e){}
}

function initFirebase() {
  try {
    if (!HIM_READY || typeof firebase === "undefined") return;
    if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
    himAuth = firebase.auth();
    himAuth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(function () {});
    db = firebase.database();
    testDb = db;
    himAuth.onAuthStateChanged(function (u) {
      if(u) installAdminChatPushHook(u);
      if (u) {
        _himApiToken="";_himApiTokenAt=0;
        try { localStorage.setItem("him_user_id", u.uid); } catch (e) {}
        if (!/(login|signup)\.html$/.test(location.pathname)) startAppPresence(u);
      } else {
        stopAppPresence();
        if (localStorage.getItem("him_logged_in") === "1" && !/(login|signup)\.html$/.test(location.pathname)) {
          logoutSession(); location.replace("signup.html");
        }
      }
      _authStateKnown = true;
      _authRes();
      // Auth is the gate for FCM token registration. Retry notification setup
      // immediately after Firebase restores the signed-in user.
      setTimeout(function(){try{if(window.himPushBoot)window.himPushBoot()}catch(e){}},0);
    });
  } catch (e) { console.warn("Firebase init failed:", e); }
}

window.himToken = async function () {
  await window.himAuthReady;
  // If the startup watchdog released first, briefly allow persisted Firebase Auth
  // state to appear before sending an unauthenticated request to /api/data.
  let user = himAuth && himAuth.currentUser;
  for (let i = 0; !user && !_authStateKnown && i < 20; i++) {
    await new Promise(function (resolve) { setTimeout(resolve, 250); });
    user = himAuth && himAuth.currentUser;
  }
  try { return user ? await user.getIdToken() : ""; } catch (e) { return ""; }
};
document.addEventListener("DOMContentLoaded", function () {
  // Firebase SDK files are deferred, so normally they are ready by DOMContentLoaded.
  // Retry briefly on slow mobile/PWA loads instead of leaving testDb permanently null.
  let tries = 0;
  const boot = function () {
    if (testDb || tries++ >= 20) return;
    if (HIM_READY && typeof firebase !== "undefined") initFirebase();
    else if (tries < 20) setTimeout(boot, 250);
  };
  boot();
});
/* App-wide online presence: authenticated users stay visible in Admin > Users. */
let appPresenceRef=null, appPresenceTimer=null, appPresenceConnRef=null, appPresenceUid="";
function stopAppPresence(){
  if(appPresenceTimer){clearInterval(appPresenceTimer);appPresenceTimer=null;}
  if(appPresenceConnRef){try{appPresenceConnRef.off();}catch(e){}appPresenceConnRef=null;}
  if(appPresenceRef){try{appPresenceRef.update({online:false,onlineAt:0,lastSeen:new Date().toISOString()}).catch(()=>{});}catch(e){}}
  appPresenceRef=null;appPresenceUid="";
}
function startAppPresence(user){
  if(!user||!testDb||!user.uid)return;
  if(appPresenceUid===user.uid&&appPresenceRef)return;
  if(appPresenceUid&&appPresenceUid!==user.uid)stopAppPresence();
  const uid=user.uid,ref=testDb.ref("users/"+uid),connected=testDb.ref(".info/connected");
  appPresenceUid=uid;appPresenceRef=ref;appPresenceConnRef=connected;
  const markOnline=()=>{
    const now=new Date().toISOString();
    ref.onDisconnect().update({online:false,onlineAt:0,lastSeen:now}).then(()=>{
      ref.update({online:true,onlineAt:firebase.database.ServerValue.TIMESTAMP,lastSeen:now}).catch(e=>console.warn("Presence update:",e&&e.message));
    }).catch(e=>console.warn("Presence disconnect setup:",e&&e.message));
  };
  connected.on("value",snap=>{if(snap.val()===true)markOnline();});
  if(appPresenceTimer)clearInterval(appPresenceTimer);
  appPresenceTimer=setInterval(()=>{
    if(document.visibilityState==="hidden")return;
    ref.update({online:true,onlineAt:firebase.database.ServerValue.TIMESTAMP,lastSeen:new Date().toISOString()}).catch(()=>{});
  },45000);
}


const APP_NAME = "HIM APP";
const APP_BY = "BY HIMANSHU";
const APP_LOGO = "icons/him-app-icon.webp";
const LOGO_SM = "icons/him-app-icon.webp";
const TELEGRAM_URL = "https://t.me/HIMAPPS";
const TELEGRAM_GROUP = TELEGRAM_URL;

window.openExternal = function (url) {
  try {
    const clean = safeUrl(url);
    if (!clean) return;
    const parsed = new URL(clean);
    const host = parsed.hostname.toLowerCase().replace(/^www\\./, "");
    const android = /Android/i.test(navigator.userAgent || "");
    const appPackage = host === "wa.me" || host === "whatsapp.com" || host.endsWith(".whatsapp.com")
      ? "com.whatsapp"
      : host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtu.be" || host.endsWith(".youtu.be") || host === "youtube-nocookie.com" || host.endsWith(".youtube-nocookie.com")
        ? "com.google.android.youtube"
        : host === "t.me" || host === "telegram.me" || host.endsWith(".telegram.org") || host === "telegram.org"
          ? "org.telegram.messenger" : "";
    if (android && appPackage) {
      // Native WebView bridge opens the installed app directly and falls back to browser.
      if (window.HIMNative && typeof window.HIMNative.openExternalUrl === "function") {
        window.HIMNative.openExternalUrl(clean);
        return;
      }
      // Chrome/Android browser: prefer the installed app; keep a browser fallback.
      const intentUrl = "intent://" + clean.replace(/^https?:\\/\\//i, "") +
        "#Intent;scheme=https;package=" + appPackage +
        ";S.browser_fallback_url=" + encodeURIComponent(clean) + ";end";
      location.href = intentUrl;
      return;
    }
    location.href = clean;
  } catch (e) {
    try { location.href = url; } catch (_) {}
  }
};
function vipPlatform(){
  const ua=navigator.userAgent||"";
  return /Android/i.test(ua)?"android":/iPhone|iPad|iPod/i.test(ua)?"ios":"web";
}
window.openVipPurchase = async function(apkId, apkName, serverId) {
  const id=String(apkId||"").trim().slice(0,120);
  if(!id) return;
  // When VIP is opened from FREE BATCHES, remember that section so browser/app
  // back never drops the user onto Home. The batches page also restores its
  // search text and scroll position.
  try{
    if(/(^|\/)apks\.html$/.test(location.pathname)){
      const q=document.getElementById("search");
      sessionStorage.setItem("him_return_section",JSON.stringify({
        page:"apks.html",
        search:q?String(q.value||""):"",
        scrollY:window.scrollY||0,
        at:Date.now()
      }));
    }
  }catch(e){}

  try{
    const tok=window.himToken?await Promise.race([
      window.himToken(),
      new Promise(r=>setTimeout(()=>r(""),2500))
    ]):"";
    if(tok){
      const platform=vipPlatform();
      try{
        const ctl=window.AbortController?new AbortController():null;
        const timer=setTimeout(()=>{try{ctl&&ctl.abort()}catch(e){}},5000);
        const r=await fetch("/api/vip",{
          method:"POST",cache:"no-store",
          headers:{Authorization:"Bearer "+tok,"Content-Type":"application/json"},
          body:JSON.stringify({action:"open",apkId:id,serverId:String(serverId||"legacy"),platform}),
          ...(ctl?{signal:ctl.signal}:{})
        });
        clearTimeout(timer);
        const j=await r.json().catch(()=>({}));
        if(r.ok&&j.ok&&j.url){location.replace(j.url);return;}
      }catch(e){console.warn("VIP direct open:",e&&e.message||e)}
    }
  }catch(e){console.warn("Access check:",e&&e.message||e)}
  location.href="vip-access.html?v=20261226-vip-direct&apkId="+encodeURIComponent(id)+"&serverId="+encodeURIComponent(String(serverId||"legacy"));
};
window.openAllVipAccess = async function() {
  location.href="vip-access.html?v=20261118-3&scope=all";
};
function openVipKeyModal(scope,apkId,title){
  const id=String(apkId||"").trim().slice(0,120);
  if(scope==="all"){
    location.href="vip-access.html?v=20261118-3&scope=all";
    return;
  }
  if(!id)return;
  location.href="vip-access.html?v=20261118-3&apkId="+encodeURIComponent(id);
}
window.haptic = function (k) { try { if (navigator.vibrate) navigator.vibrate(k === "error" ? [20, 40, 20] : 8); } catch (e) {} };

function withTimeout(promise, ms=8000){
  return Promise.race([
    promise,
    new Promise((_,reject)=>setTimeout(()=>reject(new Error("Database request timed out")),ms))
  ]);
}

function getUserId(){
  try{ if(himAuth&&himAuth.currentUser)return himAuth.currentUser.uid }catch(e){}
  let id=localStorage.getItem("him_user_id");
  if(!id){
    id=(crypto.randomUUID?crypto.randomUUID():"uid_"+Date.now()+"_"+Math.random().toString(36).slice(2));
    localStorage.setItem("him_user_id",id);
  }
  return id;
}
function getUserName(){ return localStorage.getItem("him_user_name")||""; }
function getUserLoginId(){ return localStorage.getItem("him_login_id")||""; }
const SESSION_DAYS=30;

function saveHimAccount(loginId,name){
  try{
    const email=String(loginId||"").trim().toLowerCase();
    if(!email)return;
    const uid=(()=>{try{return himAuth&&himAuth.currentUser?himAuth.currentUser.uid:""}catch(e){return""}})();
    const provider=(()=>{try{return himAuth&&himAuth.currentUser&&himAuth.currentUser.providerData&&himAuth.currentUser.providerData[0]?himAuth.currentUser.providerData[0].providerId:""}catch(e){return""}})();
    const key="him_saved_accounts_v1";
    const list=JSON.parse(localStorage.getItem(key)||"[]");
    const item={email,name:String(name||email),uid,provider,lastUsed:Date.now()};
    const next=[item,...list.filter(x=>String(x.email||"").toLowerCase()!==email)].slice(0,6);
    localStorage.setItem(key,JSON.stringify(next));
  }catch(e){}
}
function getSavedHimAccounts(){
  try{return JSON.parse(localStorage.getItem("him_saved_accounts_v1")||"[]").filter(x=>x&&x.email)}catch(e){return[]}
}
function setSession(loginId,name){
  localStorage.setItem("him_login_id",loginId);
  localStorage.setItem("him_user_name",name||loginId);
  localStorage.setItem("him_logged_in","1");
  localStorage.setItem("him_login_at",String(Date.now()));
  saveHimAccount(loginId,name);
}

function logoutSession(){
  ["him_logged_in","him_login_id","him_user_name","him_password_hash","him_login_at"].forEach(k=>localStorage.removeItem(k));
  sessionStorage.removeItem("him_admin"); sessionStorage.removeItem("him_admin_token"); sessionStorage.removeItem("him_admin_exp");
  try{localStorage.removeItem("him_user_id")}catch(e){}
  try{Object.keys(localStorage).filter(k=>/^himc/.test(k)).forEach(k=>localStorage.removeItem(k))}catch(e){}
  try{if(himAuth)himAuth.signOut()}catch(e){}
}

function isLoggedIn(){
  if(localStorage.getItem("him_logged_in")!=="1"||!getUserName())return false;
  const at=+localStorage.getItem("him_login_at")||0;
  if(!at){localStorage.setItem("him_login_at",String(Date.now()));return true}
  if(Date.now()-at>SESSION_DAYS*864e5){logoutSession();return false}
  return true;
}

/* ---------- password security ---------- */
const PW_ITER=120000;
const b64e=buf=>btoa(String.fromCharCode(...new Uint8Array(buf)));
async function pbkdf2(pw,saltB64,iter){
  const salt=Uint8Array.from(atob(saltB64),c=>c.charCodeAt(0));
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(pw),"PBKDF2",false,["deriveBits"]);
  return b64e(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt,iterations:iter},key,256));
}
async function makePasswordRecord(pw){
  const salt=b64e(crypto.getRandomValues(new Uint8Array(16)));
  return {passwordHash:await pbkdf2(pw,salt,PW_ITER),salt,iter:PW_ITER,algo:"pbkdf2-sha256"};
}
function safeEq(a,b){a=String(a||"");b=String(b||"");let d=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)d|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return d===0}
async function checkPassword(pw,acc){
  if(acc&&acc.algo==="pbkdf2-sha256"&&acc.salt)return{ok:safeEq(await pbkdf2(pw,acc.salt,acc.iter||PW_ITER),acc.passwordHash),legacy:false};
  return{ok:safeEq(await hashPassword(pw),acc&&acc.passwordHash),legacy:true};
}

const COMMON_PW=["123456","1234567","12345678","123456789","password","qwerty","111111","000000","abc123","iloveyou","123123","password1","skeducation"];

function idIssue(id){
  id=String(id==null?"":id);
  if(!id)return"Enter a User ID.";
  if(/\s/.test(id))return"User ID cannot contain spaces.";
  if(/[\u0000-\u001f\u007f]/.test(id))return"User ID contains an invalid character.";
  var n=[...id].length;
  if(n<4||n>24)return"User ID must be 4-24 characters.";
  return"";
}
function passwordIssue(pw){
  if(pw.length<6)return"Password must be at least 6 characters.";
  return"";
}
function passwordStrength(pw){let n=0;if(pw.length>=6)n++;if(pw.length>=10)n++;if(/[A-Z]/.test(pw)&&/[a-z]/.test(pw))n++;if(/\d/.test(pw))n++;if(/[^A-Za-z0-9]/.test(pw))n++;return Math.min(4,Math.max(pw?1:0,n-1))}

function lockGet(n){try{return JSON.parse(localStorage.getItem("him_lk_"+n)||"{}")}catch(e){return{}}}
function lockLeft(names){return 0}
function lockFail(n,limit){}
function lockClear(n){}
function fmtWait(sec){return sec>=60?Math.ceil(sec/60)+" minute":sec+" second"}

function safeUrl(u){
  try{
    u=String(u||"").trim();
    if(!u)return"";
    const x=new URL(u, location.href);
    return(x.protocol==="https:"||x.protocol==="http:")?x.href:"";
  }catch(e){return""}
}
function hostOf(u){try{return new URL(u).hostname.replace(/^www\./,"")}catch(e){return""}}

async function hashPassword(pw){
  const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(pw));
  return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
function accountKey(userId){
  return String(userId||"").trim().toLowerCase().replace(/[.#$/\[\]\s]/g,"_");
}
function accountsRef(userId){ return testDb ? testDb.ref("accounts/"+accountKey(userId)) : null; }

function esc(s){
  return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}

function toast(msg,type="ok",ms){
  let el=document.getElementById("toast");
  if(!el){el=document.createElement("div");el.id="toast";document.body.appendChild(el)}
  el.className="toast "+type;el.textContent=msg;el.classList.add("show");
  clearTimeout(el._t);el._t=setTimeout(()=>el.classList.remove("show"),ms||(type==="error"?8000:2800));
}

async function apiPost(url,body){
  const ctl=window.AbortController?new AbortController():null;
  const timer=setTimeout(()=>{try{ctl&&ctl.abort()}catch(e){}},9000);
  try{
    const hd={"Content-Type":"application/json"};
    try{
      let t="";
      if(_himApiToken&&Date.now()-_himApiTokenAt<45000)t=_himApiToken;
      else{t=window.himToken?await window.himToken():"";if(t){_himApiToken=t;_himApiTokenAt=Date.now();}}
      if(t)hd.Authorization="Bearer "+t;
    }catch(e){}
    const r=await fetch(url,{method:"POST",headers:hd,body:JSON.stringify(body),signal:ctl?ctl.signal:undefined});
    const j=await r.json().catch(()=>({}));
    if((r.status===401||j.error==="login_required")&&_himApiToken){_himApiToken="";_himApiTokenAt=0;}
    return Object.assign({status:r.status},j);
  }catch(e){return {ok:false,status:0,error:e&&e.name==="AbortError"?"timeout":"network_error"}}
  finally{clearTimeout(timer)}
}

function authFailMsg(err){
  const m=String(err&&err.message||err||"")+" "+String(err&&err.code||"");
  if(/timed out/i.test(m))return "⏳ The network or server is slow. Please try again in a little while.";
  if(/permission[_ ]denied/i.test(m))return "🔒 The server did not allow this. Ask the admin to create an ID and password for you.";
  if(!navigator.onLine)return "📵 No internet. Check your connection.";
  return "";
}

async function notifyTelegram(type,p){
  try{return await apiPost("/api/telegram",Object.assign({type},p||{}))}catch(e){return {ok:false}}
}

async function uploadImageFile(file){
  if(!file||!file.type||!file.type.startsWith("image/"))throw new Error("Please choose a valid image");
  if(file.size>4*1024*1024)throw new Error("Image must be smaller than 4 MB");
  let body=file,type=file.type;
  try{
    if(typeof createImageBitmap==="function"){
      const bmp=await createImageBitmap(file);
      const max=900,scale=Math.min(1,max/Math.max(bmp.width,bmp.height));
      const w=Math.max(1,Math.round(bmp.width*scale)),h=Math.max(1,Math.round(bmp.height*scale));
      const cv=document.createElement("canvas");cv.width=w;cv.height=h;
      const ctx=cv.getContext("2d",{alpha:false});
      if(ctx){ctx.drawImage(bmp,0,0,w,h);const blob=await new Promise(resolve=>cv.toBlob(resolve,"image/jpeg",.82));if(blob&&blob.size<1400000){body=blob;type="image/jpeg"}}
      bmp.close();
    }
  }catch(e){console.warn("Image compression skipped:",e)}
  const ctl=window.AbortController?new AbortController():null,t=setTimeout(()=>ctl&&ctl.abort(),15000);
  try{
    const r=await fetch("/api/upload-image",{method:"POST",cache:"no-store",headers:{"Content-Type":type},body:body,signal:ctl?ctl.signal:undefined});
    const j=await r.json().catch(()=>({}));
    if(r.ok&&j.ok&&j.url)return j.url;
    throw new Error(j.error||("Image upload failed ("+r.status+")"));
  }catch(e){
    if(e&&e.name==="AbortError")throw new Error("Image upload timed out. Please try again.");
    // Keep profile photos working even when the external ImgBB service is unavailable.
    // The compressed image is small and is stored in the user's profile record as a data URL.
    try{
      const blob=body instanceof Blob?body:file;
      const dataUrl=await new Promise((resolve,reject)=>{
        const fr=new FileReader();fr.onload=()=>resolve(String(fr.result||""));fr.onerror=()=>reject(new Error("read_failed"));fr.readAsDataURL(blob);
      });
      if(dataUrl&&dataUrl.length<=350000)return dataUrl;
    }catch(fallbackError){console.warn("Local profile photo fallback failed:",fallbackError)}
    throw e;
  }finally{clearTimeout(t)}
}

async function dbPing(base){
  try{
    const c=window.AbortController?new AbortController():null,t=setTimeout(()=>c&&c.abort(),5000);
    const r=await fetch(String(base).replace(/\/$/,"")+"/.json?shallow=true",c?{signal:c.signal}:{});clearTimeout(t);
    return r.status;
  }catch(e){return 0}
}

async function dbDiagnose(){
  const pid=firebaseConfig.projectId,cur=String(firebaseConfig.databaseURL).replace(/\/$/,"");
  const st=await dbPing(cur);
  if(st===401||st===403)return "🔒 Database rules are blocking this. Publish the rules from firebase-rules.json (Firebase console > Realtime Database > Rules).";
  if(st===200)return "⏳ Database is reachable but slow. Please try again.";
  const alt=["https://"+pid+"-default-rtdb.asia-southeast1.firebasedatabase.app","https://"+pid+"-default-rtdb.europe-west1.firebasedatabase.app","https://"+pid+"-default-rtdb.firebaseio.com","https://"+pid+".firebaseio.com"].filter(u=>u!==cur);
  const res=await Promise.all(alt.map(async u=>[u,await dbPing(u)]));
  const hit=res.find(x=>x[1]===200||x[1]===401||x[1]===403);
  if(hit)return "🛠 Wrong FIREBASE_DATABASE_URL. Your database is at: "+hit[0]+" — set this as FIREBASE_DATABASE_URL in Vercel and redeploy."+((hit[1]===401||hit[1]===403)?" (Also set Rules to read/write true.)":"");
  if(st===404)return "❌ Realtime Database not created. Firebase console > Build > Realtime Database > Create Database (not Firestore!), then put its URL in FIREBASE_DATABASE_URL (Vercel env).";
  if(st===0)return "❌ Cannot reach the database. Create a Realtime Database in Firebase (not Firestore), put its URL in FIREBASE_DATABASE_URL (Vercel env), and check your internet.";
  return "❌ Database error ("+st+"). Check FIREBASE_DATABASE_URL in Vercel.";
}

async function authFailMsgAsync(err){
  const m=String(err&&err.message||err||"");
  if(/timed out/i.test(m))return await dbDiagnose();
  return authFailMsg(err);
}

function isImageUrl(url){return /\.(png|jpe?g|gif|webp|bmp)(\?.*)?$|ibb\.co|imgbb\.com/i.test(url||"");}
function isVideoUrl(url){return /\.(mp4|webm|ogg|m4v)(\?.*)?$/i.test(String(url||""));}

function himYmd(d){const z=n=>String(n).padStart(2,"0");d=d||new Date();return d.getFullYear()+"-"+z(d.getMonth()+1)+"-"+z(d.getDate())}

async function registerUser(force){
  const today=himYmd(),last=+localStorage.getItem("him_reg_t")||0,dayDone=localStorage.getItem("him_day")===today;
  if(!force&&dayDone&&Date.now()-last<600000)return;
  if(!testDb)return;
  localStorage.setItem("him_reg_t",String(Date.now()));
  try{
    const uid=getUserId(),upd={lastSeen:new Date().toISOString()};
    upd["days/"+today]=1;
    await withTimeout(testDb.ref("users/"+uid).update(upd));
    localStorage.setItem("him_day",today);
  }catch(e){localStorage.removeItem("him_reg_t");throw e}
}

async function isBlocked(){
  if(!testDb)return false;
  const uid=getUserId();
  try {
    const [a,b]=await Promise.all([
      withTimeout(testDb.ref("users/"+uid+"/blocked").once("value")),
      withTimeout(testDb.ref("blocked_users/"+uid).once("value"))
    ]);
    return a.val()===true||b.val()===true;
  } catch(e) { return false; }
}

function watchBlocked(){
  const uid=getUserId();
  if(!testDb)return;
  ["users/"+uid+"/blocked","blocked_users/"+uid].forEach(path=>{
    testDb.ref(path).on("value",s=>{
      if(s.val()===true){
        logoutSession();
        alert("🚫 The admin has blocked your account.");
        location.href="signup.html";
      }
    });
  });
}

function shareUrl(){
  return testDb ? withTimeout(testDb.ref("settings/domain").once("value")).then(s=>s.val()||location.origin).catch(()=>location.origin) : Promise.resolve(location.origin);
}

const HIM_THEMES=["theme-silky-white","theme-velvet-ruby","theme-crystal-emerald","theme-diamond-ocean","theme-liquid-gold","theme-amethyst-shine","theme-sunset-copper","theme-turquoise-crystal","theme-rose-champagne","theme-golden-olive","theme-arctic-crystal","theme-fire-opal","theme-orchid-pearl","theme-aquamarine","theme-royal-champagne","theme-silver-aurora"];
function applyTheme(t,save){const chosen=HIM_THEMES.includes(t)?t:"theme-velvet-ruby";if(save)localStorage.setItem("him_theme",chosen);document.documentElement.dataset.theme=chosen;document.documentElement.dataset.themeName=chosen;updateThemeButtons();if(window.tgSyncColors)window.tgSyncColors();}
function themeInit(){const saved=localStorage.getItem("him_theme");applyTheme(saved&&HIM_THEMES.includes(saved)?saved:"theme-velvet-ruby",true);}
function setTheme(t){applyTheme(t,true);}
function toggleTheme(){const cur=localStorage.getItem("him_theme")||"theme-velvet-ruby";setTheme(cur==="theme-velvet-ruby"?"theme-liquid-platinum":"theme-velvet-ruby");}
function updateThemeButtons(){document.querySelectorAll(".sk-theme-toggle").forEach(b=>{b.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18h1.2a2 2 0 0 0 1.5-3.3 1.7 1.7 0 0 1 1.3-2.8H18a3 3 0 0 0 3-3c0-5-4-8.9-9-8.9Z"/><circle cx="7.5" cy="10" r="1"/><circle cx="10" cy="6.8" r="1"/><circle cx="15" cy="7" r="1"/><circle cx="17.5" cy="10.5" r="1"/></svg>';b.title="Choose theme";b.setAttribute("aria-label",b.title);});}
themeInit();
document.addEventListener("DOMContentLoaded",themeInit);

function idle(fn,timeout){ if(window.requestIdleCallback)requestIdleCallback(fn,{timeout:timeout||2500}); else setTimeout(fn,600); }
function stateHtml(title,text,btn){ return `<div class="state"><b>${esc(title)}</b>${esc(text||"")}${btn||""}</div>`; }
const SKELS={
  list:n=>'<div class="skel-list">'+'<div class="skel"></div>'.repeat(n||4)+'</div>',
  grid:n=>'<div class="skel-grid">'+'<div class="skel"></div>'.repeat(n||6)+'</div>',
  row:()=>'<div class="skel-row"><div class="skel"></div><div class="skel"></div></div>'
};

let _favCache=null;
function favKey(){ return "him_fav_"+getUserId(); }
function getFavs(){ if(Array.isArray(_favCache))return _favCache; try{ const v=JSON.parse(localStorage.getItem(favKey())||"[]"); _favCache=Array.isArray(v)?v:[]; }catch(e){ _favCache=[]; } return _favCache; }
function setFavs(a){ _favCache=Array.isArray(a)?a:[]; try{ localStorage.setItem(favKey(),JSON.stringify(_favCache)); }catch(e){} }
function isFav(id){ return getFavs().indexOf(String(id))>-1; }
function subsiteFavKey(parentId,serverId){
  const part=v=>encodeURIComponent(String(v)).replace(/\./g,"%2E");
  return "subsite:"+part(parentId)+":"+part(serverId);
}
function parseSubsiteFavKey(value){
  const s=String(value||"");
  if(!s.startsWith("subsite:"))return null;
  const p=s.slice(8).split(":");
  if(p.length!==2)return null;
  try{return {parentId:decodeURIComponent(p[0]),serverId:decodeURIComponent(p[1]),key:s};}
  catch(e){return null;}
}
function toggleFav(id){
  id=String(id);const f=getFavs(),i=f.indexOf(id);
  if(i>-1)f.splice(i,1);else f.push(id);
  setFavs(f);
  try{ if(testDb)testDb.ref("favorites/"+getUserId()+"/"+id).set(i>-1?null:true).catch(()=>{}); }catch(e){}
  return i===-1;
}
function syncFavs(cb){
  try{
    if(!testDb)return;
    withTimeout(testDb.ref("favorites/"+getUserId()).once("value"),9000).then(s=>{
      const remote=Object.keys(s.val()||{}),local=getFavs(),all=Array.from(new Set(local.concat(remote)));
      if(all.length!==local.length){setFavs(all);if(cb)cb()}
      local.filter(x=>remote.indexOf(x)<0).forEach(x=>testDb.ref("favorites/"+getUserId()+"/"+x).set(true).catch(()=>{}));
    }).catch(()=>{});
  }catch(e){}
}
function loadApks(onUpdate){ 
  return (typeof HIMData !== 'undefined' && HIMData.apks) ? HIMData.apks(onUpdate).catch(function(err){console.warn("APKs unavailable:",err);return []}) : Promise.resolve([]); 
}

function apkCard(x,priority){
  const ic=safeUrl(x.icon)||APP_LOGO,vip=x.vipEnabled===true;
  // Use the exact colour selected by Admin; no automatic rotation.
  const hasCardColor=/^#[0-9a-f]{6}$/i.test(String(x.pinColor||""));
  const pinHex=hasCardColor?String(x.pinColor):"";
  // Card colour is independent from pin status; pin only changes sorting/featured state.
  const pinStyle=hasCardColor?'--him-pin-color:'+pinHex+';background-color:'+pinHex+'!important;background-image:none!important;border-color:rgba(31,41,55,.20)!important;color:#172033!important;':'';
  const chips='<div class="a-meta"><span class="a-chip">MOD</span>'+(x.hot?'<span class="a-chip hot-chip">HOT 💙</span>':'')+(x.premium?'<span class="a-chip premium-chip">PREMIUM</span>':'')+(x.size?'<span class="a-chip size-chip">'+esc(x.size)+'</span>':'')+(vip?'<span class="a-chip vip-chip">👑 VIP</span>':'')+'</div>';
  const action='<button class="a-dl'+(vip?' vip-link':'')+'" type="button" data-choose-server="'+esc(x.id)+'" aria-label="Open '+esc(x.name)+'" style="box-sizing:border-box!important;margin:0!important;position:relative!important;"><span class="him-open-emoji" aria-hidden="true">☣️</span><span class="him-open-label">OPEN</span></button>';
  return '<article class="acard'+(x.pin?' pinned':'')+(hasCardColor?' coloured':'')+'" data-id="'+esc(x.id)+'" style="height:70px!important;min-height:70px!important;max-height:70px!important;flex:0 0 70px!important;box-sizing:border-box!important;padding:3px!important;overflow:hidden!important;'+pinStyle+'"><div class="a-top"><div class="a-ic"><img src="'+esc(ic)+'" loading="'+(priority===true?'eager':'lazy')+'" fetchpriority="'+(priority===true?'high':'low')+'" decoding="async" alt=""></div><div class="a-content"><div class="a-info"><h3>'+esc(x.name)+'</h3>'+chips+'</div></div><div class="a-actions">'+action+'</div></div></article>';
}
function openServerPicker(siteId){
  const sites=Array.isArray(window.__himApkRecords)?window.__himApkRecords:[];
  const site=sites.find(x=>String(x.id)===String(siteId));
  if(!site)return toast("Site details are still loading. Please try again.","error");
  const rows=[];
  // Keep every old Parent Site URL working as its first/default server.
  if(site.url||site.vipEnabled===true){
    const legacyUrl=site.shortId&&site.useOriginalUrl!==true?"/app/"+encodeURIComponent(String(site.shortId)):safeUrl(site.url);
    rows.push({id:"legacy",name:"Default Server",url:legacyUrl,legacy:true});
  }
  const serverEntries=Object.entries(site.servers||{}).map(([id,x],i)=>({id,x,i})).sort((a,b)=>{const ao=Number(a.x&&a.x.serverOrder),bo=Number(b.x&&b.x.serverOrder),av=Number.isFinite(ao)&&ao>0,bv=Number.isFinite(bo)&&bo>0;if(av&&bv&&ao!==bo)return ao-bo;return a.i-b.i;});
  serverEntries.forEach(({id,x})=>{
    if(x&&x.active!==false&&x.name)rows.push({id,name:x.name,url:safeUrl(x.url),favKey:subsiteFavKey(site.id,id)});
  });
  const old=document.getElementById("himServerPicker");if(old)old.remove();
  const overlay=document.createElement("div");overlay.id="himServerPicker";overlay.className="him-server-overlay";
  const rowsHtml=rows.length?rows.map((x,i)=>'<div class="him-server-option"><span class="him-server-copy"><b class="him-server-number">Server '+(i+1)+'</b><span>'+esc(x.name)+'</span></span>'+(x.favKey?'<button type="button" class="him-server-fav'+(isFav(x.favKey)?' on':'')+'" data-server-fav="'+esc(x.favKey)+'" aria-label="Add subsite to favourites" aria-pressed="'+isFav(x.favKey)+'">♥</button>':'')+'<button type="button" class="him-server-open" data-server-id="'+esc(x.id)+'">OPEN</button></div>').join(""):'<div class="him-server-empty">No servers added yet. Please contact Admin.</div>';
  overlay.innerHTML='<style id="him-server-fav-state-style">#himServerPicker .him-server-fav{display:inline-flex!important;align-items:center!important;justify-content:center!important;color:#98a2b3!important;background:#f3f4f6!important;border:1px solid #d0d5dd!important;font-size:22px!important;line-height:1!important}#himServerPicker .him-server-fav.on{color:#e11d48!important;background:#ffe4ec!important;border-color:#fb7185!important;text-shadow:0 0 1px #e11d48!important}#himServerPicker .him-server-fav:focus-visible{outline:2px solid #e11d48!important;outline-offset:2px!important}</style><div class="him-server-backdrop" data-close="1"></div><section class="him-server-sheet" role="dialog" aria-modal="true" aria-labelledby="himServerTitle"><div class="him-server-grab"></div><header class="him-server-head"><div><h2 id="himServerTitle">Choose a Server</h2><p>If one server is slow or not working, try another one.</p></div><button type="button" class="him-server-close" aria-label="Close" data-close="1">×</button></header><div class="him-server-list">'+rowsHtml+'</div></section>';
  document.body.appendChild(overlay);requestAnimationFrame(()=>overlay.classList.add("open"));
  const close=()=>{overlay.classList.remove("open");setTimeout(()=>overlay.remove(),220)};
  overlay.addEventListener("click",e=>{
    if(e.target.closest("[data-close]")){close();return;}
    const favButton=e.target.closest("[data-server-fav]");
    if(favButton){
      const key=favButton.dataset.serverFav,on=toggleFav(key);
      favButton.classList.toggle("on",on);favButton.style.setProperty("color",on?"#e11d48":"#98a2b3","important");favButton.style.setProperty("background",on?"#ffe4ec":"#f3f4f6","important");favButton.style.setProperty("border-color",on?"#fb7185":"#d0d5dd","important");favButton.setAttribute("aria-pressed",String(on));
      favButton.setAttribute("aria-label",on?"Remove subsite from favourites":"Add subsite to favourites");
      haptic("ok");toast(on?"Subsite added to Favourite ❤️":"Subsite removed from Favourite");return;
    }
    const button=e.target.closest("[data-server-id]");if(!button)return;
    const selected=rows.find(x=>String(x.id)===button.dataset.serverId);if(!selected)return;
    if(site.vipEnabled===true){if(typeof window.openVipPurchase==="function"){window.openVipPurchase(site.id,site.name,selected.id);return;}location.href="vip-access.html?apkId="+encodeURIComponent(site.id)+"&serverId="+encodeURIComponent(selected.id);return;}
    if(!selected.url){toast("This server link is not available yet.","error");return;}
    location.href=selected.url;
  });
  const onKey=e=>{if(e.key==="Escape"){close();document.removeEventListener("keydown",onKey)}};
  document.addEventListener("keydown",onKey);
}
function bindApkList(list){
  if(!list)return;
  list.addEventListener("click",e=>{
    const f=e.target.closest(".a-fav");
    if(f){
      const on=toggleFav(f.dataset.fav);f.classList.toggle("on",on);f.setAttribute("aria-pressed",on);haptic("ok");
      toast(on?"Added to Favourite APK ❤️":"Removed from favourites");
      list.dispatchEvent(new CustomEvent("favchange",{detail:{id:f.dataset.fav,on}}));return;
    }
    const choose=e.target.closest("[data-choose-server]");
    if(choose){e.preventDefault();openServerPicker(choose.dataset.chooseServer);return;}
    const vip=e.target.closest("a.a-dl[data-vip='1']");
    if(vip&&typeof window.openVipPurchase==="function"){
      e.preventDefault();window.openVipPurchase(vip.dataset.apkId,vip.dataset.apkName||"VIP Batch");return;
    }
    // Only approved social destinations should leave the WebView.
    // All other Admin-provided destinations stay in the app.
    const site=e.target.closest("a.a-dl:not([data-vip='1'])");
    let siteHost="";
    try{siteHost=new URL(site&&site.href||"",location.href).hostname.toLowerCase()}catch(err){}
    const isSocialLink=isHimChromeHost(siteHost);
    if(site&&isSocialLink&&window.HIMNative&&typeof window.HIMNative.openExternalUrl==="function"){
      e.preventDefault();
      try{window.HIMNative.openExternalUrl(new URL(site.href,location.href).toString())}
      catch(err){console.warn("Could not open external site link:",err)}
      return;
    }
    const m=e.target.closest(".a-more");
    if(m){const p=m.previousElementSibling;p.classList.toggle("open");m.textContent=p.classList.contains("open")?"Show less":"Read more"}
  });
}



/* Only social/community destinations leave the Android WebView.
   Google Drive and every other Admin-provided website stay inside HIM APP. */
function isHimChromeHost(host){
  host=String(host||"").toLowerCase().replace(/\.$/,"");
  return ["t.me","telegram.me","telegram.org","youtube.com","youtu.be","youtube-nocookie.com","whatsapp.com","wa.me"]
    .some(domain=>host===domain||host.endsWith("."+domain));
}
(function bindAdminExternalLinks(){
  if(!window.HIMNative||typeof window.HIMNative.openExternalUrl!=="function")return;
  document.addEventListener("click",function(e){
    const a=e.target&&e.target.closest?e.target.closest("a[href]"):null;
    if(!a||a.hasAttribute("data-vip"))return;
    let url;
    try{url=new URL(a.href,location.href)}catch(_){return}
    if(!isHimChromeHost(url.hostname)||!/^https?:$/.test(url.protocol))return;
    e.preventDefault();
    try{window.HIMNative.openExternalUrl(url.toString())}
    catch(err){console.warn("Could not open approved external link:",err)}
  },true);
})();


/* ---------- SECURITY VERIFICATION (MATH ADDITION) LOGIC ---------- */
let mathNum1, mathNum2, mathCorrectAns;

function generateMathQuestion() {
    mathNum1 = Math.floor(Math.random() * 89) + 10;
    mathNum2 = Math.floor(Math.random() * 89) + 10;
    mathCorrectAns = mathNum1 + mathNum2;
    const qEl = document.getElementById("verifyQuestion");
    if(qEl) qEl.textContent = `${mathNum1} + ${mathNum2} = ?`;
}

function checkSecurityAnswer() {
    const inputEl = document.getElementById("verifyInput");
    const errorEl = document.getElementById("verifyError");
    if (!inputEl) return;
    const userAns = parseInt(inputEl.value);

    if (userAns === mathCorrectAns) {
        const verifyScreen = document.getElementById("securityVerifyScreen");
        if(verifyScreen) {
            verifyScreen.style.opacity = '0';
            setTimeout(() => verifyScreen.remove(), 500);
        }
    } else {
        if(errorEl) errorEl.textContent = "❌ Wrong Answer! Try again.";
        inputEl.value = "";
        inputEl.style.borderColor = "#ff4d4d";
        generateMathQuestion();
        setTimeout(() => {
            if(errorEl) errorEl.textContent = "";
            inputEl.style.borderColor = "rgba(0, 242, 254, 0.3)";
        }, 2000);
    }
}

document.addEventListener("DOMContentLoaded", () => {
    const inputEl = document.getElementById("verifyInput");
    if(inputEl) {
        inputEl.addEventListener("keypress", (e) => {
            if(e.key === "Enter") checkSecurityAnswer();
        });
        generateMathQuestion();
    }
});



/* ---------- Safe user notifications: Admin alerts, batches, VIP, community, chat and group ---------- */
(function(){
  const VAPID_KEY="BOyazibgRwkUq1Psr641c5yWb4Z_uJ1s8Sz6sKFG0oOk99HpU6RT4QFmXUtrnz61gpxPfKUPH_wiejRJdcFr8AU";
  const MSG_SDK="https://www.gstatic.com/firebasejs/9.22.0/firebase-messaging-compat.js";
  let registering=false, bar=null;

  function supported(){
    return location.protocol==="https:" &&
      "Notification" in window &&
      "serviceWorker" in navigator &&
      "PushManager" in window;
  }
  function authPage(){return /(^|\/)(login|signup)\.html$/.test(location.pathname);}
  function logged(){
    try{return localStorage.getItem("him_logged_in")==="1" || !!(himAuth&&himAuth.currentUser)}catch(e){return false;}
  }
  function addBar(){
    if(bar||!document.body)return;
    const s=document.createElement("style");s.id="himPushBarCss";
    s.textContent="#himPushBar{position:fixed;left:12px;right:12px;bottom:calc(14px + var(--safe-b,0px));z-index:9998;max-width:520px;margin:auto;background:var(--surface,#fff);color:var(--text,#161827);border:1px solid var(--line,#ddd);border-radius:16px;padding:12px;box-shadow:0 12px 34px rgba(0,0,0,.22);font:600 13px/1.45 system-ui,sans-serif;display:flex;gap:10px;align-items:center}#himPushBar .pbody{flex:1;min-width:0}#himPushBar b{display:block;margin-bottom:2px}#himPushBar small{display:block;color:var(--muted,#687080);font-weight:500}#himPushBar button{border:0;border-radius:10px;padding:9px 12px;background:var(--brand1,#6758f5);color:#fff;font-weight:800;white-space:nowrap}#himPushBar .x{background:transparent;color:var(--muted,#687080);font-size:18px;padding:4px 7px}";
    document.head.appendChild(s);
    bar=document.createElement("div");bar.id="himPushBar";
    bar.innerHTML='<div class="pbody"><b>🔔 Notifications</b><small>New batches, notices, VIP updates, community reminders, Admin chat aur Group Discussion ke alerts paayein.</small></div><button type="button" id="himPushEnable">Allow</button><button type="button" class="x" id="himPushClose" aria-label="Close">×</button>';
    document.body.appendChild(bar);
    bar.querySelector("#himPushEnable").onclick=requestAndRegister;
    bar.querySelector("#himPushClose").onclick=()=>{try{sessionStorage.setItem("him_push_bar_closed","1")}catch(e){};bar.remove();bar=null};
  }
  function hideBar(){if(bar){bar.remove();bar=null;}}
  function showMsg(msg){
    if(!bar)return;
    const b=bar.querySelector("#himPushEnable"),s=bar.querySelector("small");
    if(s)s.textContent=msg;
    if(b)b.textContent="Retry";
  }
  function loadMessaging(){
    return new Promise((resolve,reject)=>{
      if(window.firebase&&firebase.messaging){resolve();return;}
      const old=document.querySelector('script[data-him-messaging="1"]');
      if(old){old.addEventListener("load",()=>resolve(),{once:true});old.addEventListener("error",()=>reject(new Error("messaging sdk")),{once:true});return;}
      const el=document.createElement("script");el.src=MSG_SDK;el.async=true;el.dataset.himMessaging="1";
      el.onload=()=>resolve();el.onerror=()=>reject(new Error("messaging sdk"));document.head.appendChild(el);
    });
  }
  async function waitFirebase(){
    for(let i=0;i<40;i++){
      if(window.firebase&&firebase.apps&&firebase.apps.length)return true;
      await new Promise(r=>setTimeout(r,250));
    }
    return false;
  }
  async function saveToken(token){
    const user=himAuth&&himAuth.currentUser;
    if(!user)throw new Error("login_required");
    const id=await user.getIdToken(true);
    const r=await fetch("/api/user-push",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json",Authorization:"Bearer "+id},body:JSON.stringify({token})});
    const j=await r.json().catch(()=>({}));
    if(!r.ok||!j.ok)throw new Error(j.error||"token_save_failed");
  }
  async function registerPush(){
    if(registering||!supported()||Notification.permission!=="granted"||!logged())return false;
    registering=true;
    try{
      // Wait for Firebase Auth to finish restoring the signed-in session.
      try{ if(window.himAuthReady) await Promise.race([window.himAuthReady,new Promise(r=>setTimeout(r,6000))]); }catch(e){}
      if(!(himAuth&&himAuth.currentUser))throw new Error("auth_not_ready");
      await loadMessaging();
      if(!(await waitFirebase()))throw new Error("firebase_not_ready");
      if(firebase.messaging.isSupported&&!(await firebase.messaging.isSupported()))throw new Error("messaging_unsupported");
      let reg;
      let messaging=null;
      let token="";
      let lastErr=null;
      // Mobile Chrome can keep an older service-worker registration alive after a
      // deploy. Refresh it once and retry FCM token creation before showing an error.
      for(let attempt=0;attempt<2&&!token;attempt++){
        try{
          reg=await navigator.serviceWorker.register("/sw.js?v=34",{scope:"/",updateViaCache:"none"});
          await reg.update().catch(()=>{});
          await navigator.serviceWorker.ready;
          messaging=firebase.messaging();
          token=await messaging.getToken({vapidKey:VAPID_KEY,serviceWorkerRegistration:reg});
          if(!token)throw new Error("no_token");
        }catch(err){
          lastErr=err;
          if(attempt===0){
            // A stale/broken worker is a common cause of FCM registration failure on mobile Chrome.
            // Refresh the active root registration before the second token attempt.
            try{
              const regs=await navigator.serviceWorker.getRegistrations();
              await Promise.all(regs.filter(r=>r.scope===location.origin+"/").map(r=>r.unregister().catch(()=>false)));
            }catch(e){}
            try{await navigator.serviceWorker.getRegistration("/")?.then(r=>r&&r.update().catch(()=>{}))}catch(e){}
            await new Promise(r=>setTimeout(r,900));
          }
        }
      }
      if(!token)throw (lastErr||new Error("no_token"));
      await saveToken(token);
      if(messaging.onMessage&&!window.__himPushMessageBound){
        window.__himPushMessageBound=true;
        messaging.onMessage(payload=>{
          const d=payload&&payload.data||{},n=payload&&payload.notification||{};
          const type=String(d.type||"alert");
          const body=String(n.body||d.body||"").slice(0,240);if(!body)return;
          const title=String(n.title||(type==="group"?"Group Discussion":type==="chat"?"Chat with Admin":"HIM APP"));
          try{
            const target=d.url||(type==="group"?"/group-discuss.html":type==="chat"?"/private-chat.html":"/");
            // Use the service worker notification surface in foreground too,
            // so Android handles foreground and background alerts consistently.
            navigator.serviceWorker.ready.then(reg=>reg.showNotification(title,{
              body,icon:"/icons/him-app-icon.webp",badge:"/icons/him-app-icon.webp",
              tag:"him-"+type+"-"+Date.now(),timestamp:Date.now(),
              vibrate:[200,100,200],renotify:false,requireInteraction:false,
              data:{url:target}
            })).catch(()=>{});
          }catch(e){}
        });
      }
      try{
        localStorage.setItem("him_push_registered","1");
        localStorage.setItem("him_push_enabled","1");
      }catch(e){}
      // Keep the FCM registration alive when Firebase rotates the browser token.
      try{
        if(messaging.onTokenRefresh&&!window.__himPushRefreshBound){
          window.__himPushRefreshBound=true;
          messaging.onTokenRefresh(()=>messaging.getToken({vapidKey:VAPID_KEY,serviceWorkerRegistration:reg}).then(saveToken).catch(()=>{}));
        }
      }catch(e){}
      hideBar();
      return true;
    }catch(e){
      const em=String(e&&e.message||e||"unknown_error");
      console.warn("HIM push registration:",em,e);
      showMsg("Notification setup nahi hua. Retry karein.");
      return false;
    }finally{registering=false;}
  }
  async function requestAndRegister(){
    if(!supported()){showMsg("Is browser mein web notifications supported nahi hain.");return;}
    const btn=bar&&bar.querySelector("#himPushEnable");if(btn)btn.disabled=true;
    try{
      if(Notification.permission==="denied"){
        showMsg("Chrome Site settings → Notifications → Allow karein, phir Retry dabayein.");
        return;
      }
      const p=await Notification.requestPermission();
      if(p!=="granted"){showMsg(p==="denied"?"Notifications blocked hain.":"Permission allow nahi hui.");return;}
      // Permission is granted once, but the FCM token must also be saved successfully.
      // Do not permanently hide the setup section until registration actually succeeds.
      const ok=await registerPush();
      if(!ok){showMsg("Notification setup nahi hua. Retry karein.");return;}
    }catch(e){showMsg("Notification permission mein error aaya. Retry karein.");}
    finally{if(btn)btn.disabled=false;}
  }
  async function boot(){
    if(authPage()||!supported())return;
    // Never block page startup. Wait for Auth restoration in the background,
    // then show the same lightweight Enable button used by the admin panel.
    setTimeout(async()=>{
      try{
        if(window.himAuthReady){
          await Promise.race([
            window.himAuthReady,
            new Promise(r=>setTimeout(r,5000))
          ]);
        }
        if(Notification.permission==="granted"){
          const ok=await registerPush();
          if(ok)return;
          if(logged()&&sessionStorage.getItem("him_push_bar_closed")!=="1")addBar();
          return;
        }
        if(!logged())return;
        // Show one reminder per browser session until push setup succeeds.
        // If Chrome permission was previously denied, the app cannot reopen
        // the native prompt; explain how to enable it in Chrome site settings.
        if(sessionStorage.getItem("him_push_bar_closed")==="1")return;
        addBar();
        if(Notification.permission==="denied"){
          showMsg("Notifications blocked hain. Chrome address-bar ke site settings → Permissions → Notifications → Allow karein, phir page reload karein.");
        }
        // Do not trust a stale local "registered" flag. If permission is still
        // available, always offer setup so a lost/rotated FCM token can recover.
      }catch(e){}
    },1400);
  }
  window.himPushBoot=boot;
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")setTimeout(()=>{try{boot()}catch(e){}},300)},{passive:true});
  window.addEventListener("focus",()=>setTimeout(()=>{try{boot()}catch(e){}},350),{passive:true});
  window.addEventListener("online",()=>setTimeout(()=>{try{boot()}catch(e){}},350),{passive:true});
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
})();

/* ---- High-performance scrolling ----
   Do not mutate a body class on every scroll/touch event: on mobile this can
   force style recalculation across a large batch grid and cause visible blinking. */
(function(){
  let ticking=false;
  const markScrolling=()=>{
    if(ticking)return;
    ticking=true;
    requestAnimationFrame(()=>{ticking=false;});
  };
  window.addEventListener("scroll",markScrolling,{passive:true});
})();
/* Route prefetch removed: it caused unnecessary network/CPU pressure on mobile devices. */


/* Fuller water-plop with layered ripples and splash waves. */
(function(){
 const key="him_sound_preferences_v1",defaults={enabled:true};
 let audio=null,last=0,master=null;
 function prefs(){try{return Object.assign({},defaults,JSON.parse(localStorage.getItem(key)||"{}"))}catch(e){return Object.assign({},defaults)}}
 function save(v){try{localStorage.setItem(key,JSON.stringify(Object.assign({},prefs(),{enabled:!!v.enabled})))}catch(e){}}
 function hashOf(s){let h=0;for(let i=0;i<s.length;i++)h=((h<<5)-h+s.charCodeAt(i))|0;return Math.abs(h)}
 function setup(AC){
  if(!audio){audio=new AC();master=audio.createDynamicsCompressor();master.threshold.value=-16;master.knee.value=18;master.ratio.value=4;master.attack.value=.004;master.release.value=.16;master.connect(audio.destination);}
 }
 function play(kind){
  if(Date.now()-last<65)return;last=Date.now();
  if(prefs().enabled===false||document.hidden)return;
  try{
   const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
   setup(AC);if(audio.state==="suspended")audio.resume().catch(()=>{});
   const now=audio.currentTime,label=String(kind||"tap"),v=hashOf(label)%6;
   const base=390+v*22,duration=.34;
   // Deep, rounded impact; compressor raises perceived presence without unsafe peak boosting.
   const body=audio.createOscillator(),bodyGain=audio.createGain(),bodyFilter=audio.createBiquadFilter();
   body.type="sine";body.frequency.setValueAtTime(base*1.65,now);
   body.frequency.exponentialRampToValueAtTime(base*.42,now+.12);
   body.frequency.exponentialRampToValueAtTime(base*.2,now+duration);
   bodyFilter.type="lowpass";bodyFilter.frequency.setValueAtTime(1900,now);bodyFilter.frequency.exponentialRampToValueAtTime(430,now+duration);
   bodyGain.gain.setValueAtTime(.0001,now);bodyGain.gain.exponentialRampToValueAtTime(.48,now+.008);bodyGain.gain.exponentialRampToValueAtTime(.0001,now+duration);
   body.connect(bodyFilter);bodyFilter.connect(bodyGain);bodyGain.connect(master);
   // Three small delayed ripples make the water movement audible.
   [.075,.145,.225].forEach((delay,i)=>{
    const osc=audio.createOscillator(),g=audio.createGain(),f=audio.createBiquadFilter(),t=now+delay;
    osc.type="sine";osc.frequency.setValueAtTime(720-i*135+v*12,t);
    osc.frequency.exponentialRampToValueAtTime(260-i*28,t+.13);
    f.type="lowpass";f.frequency.value=1150-i*170;
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.17-i*.025,t+.009);g.gain.exponentialRampToValueAtTime(.0001,t+.14);
    osc.connect(f);f.connect(g);g.connect(master);osc.start(t);osc.stop(t+.15);
   });
   // Broad splash wave with a short airy tail.
   const length=Math.floor(audio.sampleRate*.23),buffer=audio.createBuffer(1,length,audio.sampleRate),data=buffer.getChannelData(0);
   for(let i=0;i<length;i++){const x=i/length;data[i]=(Math.random()*2-1)*Math.pow(1-x,1.25)*(0.65+0.35*Math.sin(x*Math.PI*5));}
   const noise=audio.createBufferSource(),nf=audio.createBiquadFilter(),ng=audio.createGain();
   noise.buffer=buffer;nf.type="bandpass";nf.frequency.setValueAtTime(1450+v*95,now);nf.frequency.exponentialRampToValueAtTime(650,now+.22);nf.Q.value=.65;
   ng.gain.setValueAtTime(.0001,now);ng.gain.exponentialRampToValueAtTime(.2,now+.008);ng.gain.exponentialRampToValueAtTime(.0001,now+.23);
   noise.connect(nf);nf.connect(ng);ng.connect(master);
   body.start(now);body.stop(now+duration+.01);noise.start(now);noise.stop(now+.24);
  }catch(e){}
 }
 window.HIMSounds={play:play,preferences:prefs,save:save};
 document.addEventListener("click",function(e){
  const el=e.target&&e.target.closest?e.target.closest("button,a,[role=button],input[type=button],input[type=submit]"):null;
  if(!el||el.disabled||el.closest("[data-no-tap-sound]"))return;
  const kind=el.getAttribute("data-sound")||el.id||el.getAttribute("aria-label")||el.textContent.trim().slice(0,40)||"tap";
  play(kind);
 },{capture:true,passive:true});
})();;
