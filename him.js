/* HIM APP — configuration (him.js)  BY HIMANSHU
   No secrets in this file. Firebase config comes from Vercel Environment Variables via /api/config. */
const firebaseConfig = window.__HIM_CONFIG || {};
const HIM_READY = !!(firebaseConfig.databaseURL && firebaseConfig.apiKey);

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
    if (!HIM_READY) return banner("⚙️ Database not set yet. Add the FIREBASE_* environment variables in Vercel.", false);
    setTimeout(function () {
      if (typeof firebase === "undefined") banner("⚠️ The app could not connect. Check your internet connection, or turn off any VPN / ad-blocker and try again.", true);
    }, 6000);
  });
})();

// Firebase starts on DOMContentLoaded (before every page script, because this file is loaded first).
// testDb is kept as an alias of db so chat/admin code works with the single new database.
let db = null, testDb = null, himAuth = null;
// himAuthReady resolves once Firebase Auth has restored the saved login (or after 7s if Firebase cannot load)
let _authRes; window.himAuthReady = new Promise(function (r) { _authRes = r; });
setTimeout(function () { _authRes(); }, 7000);
function initFirebase() {
  try {
    if (!HIM_READY || typeof firebase === "undefined") return;
    if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
    himAuth = firebase.auth();
    himAuth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(function () {});
    db = firebase.database();
    testDb = db;
    himAuth.onAuthStateChanged(function (u) {
      if (u) { try { localStorage.setItem("him_user_id", u.uid); } catch (e) {} }
      else if (localStorage.getItem("him_logged_in") === "1" && !/(login|signup)\.html$/.test(location.pathname)) {
        // saved session no longer valid (signed out / old-style login) -> back to sign up
        logoutSession(); location.replace("signup.html");
      }
      _authRes();
    });
  } catch (e) { console.warn("Firebase init failed:", e); }
}
// Fresh Firebase ID token for /api/* calls ("" if nobody is signed in)
window.himToken = async function () {
  await window.himAuthReady;
  try { return himAuth && himAuth.currentUser ? await himAuth.currentUser.getIdToken() : ""; } catch (e) { return ""; }
};
document.addEventListener("DOMContentLoaded", initFirebase);

const APP_NAME = "HIM APP";
const APP_BY = "BY HIMANSHU";
const APP_LOGO = "icons/icon-192.png";
const LOGO_SM = "icons/logo-96.png";
const TELEGRAM_URL = "https://t.me/HIMAPPS";
const TELEGRAM_GROUP = TELEGRAM_URL;

/* Links: open in Chrome / the phone browser (never inside the app) */
window.openExternal = function (url) { window.open(url, "_blank", "noopener"); };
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
function setSession(loginId,name){
  localStorage.setItem("him_login_id",loginId);
  localStorage.setItem("him_user_name",name||loginId);
  localStorage.setItem("him_logged_in","1");
  localStorage.setItem("him_login_at",String(Date.now()));
}
function logoutSession(){
  ["him_logged_in","him_login_id","him_user_name","him_password_hash","him_login_at"].forEach(k=>localStorage.removeItem(k));
  sessionStorage.removeItem("him_admin");sessionStorage.removeItem("him_admin_token");sessionStorage.removeItem("him_admin_exp");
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
function idIssue(id){
  id=String(id==null?"":id);
  if(!id)return"Enter a User ID.";
  if(/\s/.test(id))return"User ID cannot contain spaces.";
  var n=[...id].length;
  if(n<4||n>24)return"User ID must be 4-24 characters.";
  return"";
}
function passwordIssue(pw){
  if(pw.length<6)return"Password must be at least 6 characters.";
  return"";
}
function passwordStrength(pw){let n=0;if(pw.length>=6)n++;if(pw.length>=10)n++;if(/[A-Z]/.test(pw)&&/[a-z]/.test(pw))n++;if(/\d/.test(pw))n++;if(/[^A-Za-z0-9]/.test(pw))n++;return Math.min(4,Math.max(pw?1:0,n-1))}

function safeUrl(u){
  try{u=String(u||"").trim();if(u&&!/^[a-z][a-z0-9+.-]*:/i.test(u))u="https://"+u;const x=new URL(u);return(x.protocol==="https:"||x.protocol==="http:")?x.href:""}catch(e){return""}
}
async function hashPassword(pw){
  const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(pw));
  return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
function accountKey(userId){
  return String(userId||"").trim().toLowerCase().replace(/[.#$/\[\]\s]/g,"_");
}
function accountsRef(userId){ return testDb.ref("accounts/"+accountKey(userId)); }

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
  try{
    const hd={"Content-Type":"application/json"};
    try{const t=window.himToken?await window.himToken():"";if(t)hd.Authorization="Bearer "+t}catch(e){}
    const r=await fetch(url,{method:"POST",keepalive:true,headers:hd,body:JSON.stringify(body)});
    const j=await r.json().catch(()=>({}));
    return Object.assign({status:r.status},j);
  }catch(e){return {ok:false,status:0}}
}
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
function watchBlocked(){
  const uid=getUserId();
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
function themeInit(){
  const t=localStorage.getItem("him_theme")||"dark";
  document.documentElement.dataset.theme=t;
}
function toggleTheme(){
  const t=document.documentElement.dataset.theme==="dark"?"light":"dark";
  document.documentElement.dataset.theme=t;
  localStorage.setItem("him_theme",t);
  if(window.tgSyncColors)window.tgSyncColors();
}
document.addEventListener("DOMContentLoaded",themeInit);

function favKey(){ return "him_fav_"+getUserId(); }
function getFavs(){ try{ return JSON.parse(localStorage.getItem(favKey())||"[]"); }catch(e){ return []; } }
function setFavs(a){ try{ localStorage.setItem(favKey(),JSON.stringify(a)); }catch(e){} }
function isFav(id){ return getFavs().indexOf(String(id))>-1; }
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
function loadApks(onUpdate){ return HIMData.apks(onUpdate).catch(function(err){return []}); }

document.addEventListener("click",e=>{
  const a=e.target.closest&&e.target.closest("a[target=_blank]");
  if(a&&a.href&&/^https?:/i.test(a.href)){e.preventDefault();openExternal(a.href)}
});
