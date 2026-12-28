/* HIM APP service worker — v1 (fast)
   - HTML: network first but only waits 2.5s, then falls back to cache (no more long white screens)
   - CSS/JS/icons: instant from cache, refreshed in the background (stale-while-revalidate)
   - Firebase SDK (gstatic, versioned): cache-first
   - Firebase REST data + /api: never touched here (data.js has its own cache) */
const CACHE = "him-app-v78-community-gate-network-first-v1";
const CORE = [
  "./", "index.html", "theme.html", "login.html", "signup.html", "apks.html", "maintenance.html", "favourites.html", "profile.html", "chat.html", "private-chat.html", "group-discuss.html", "ai-fast-solution.html", "test-series.html", "test-play.html", "access-choice.html", "vip-access.html", "ts.js", "quiz-parser.js",
  "style.css", "silky-theme.css", "data.js", "him.js", "nav.js", "theme-picker.js", "manifest.json",
  "icons/him-app-icon.webp", "icons/him-app-icon-192.svg", "icons/him-app-icon-512.svg"
];

self.addEventListener("install", e => {
  // Do not hold a mobile update open while every optional asset downloads.
  // Missing entries still fall back to the network in the fetch handler.
  e.waitUntil(Promise.race([
    caches.open(CACHE).then(c => Promise.all(CORE.map(u => c.add(u).catch(() => {})))),
    new Promise(resolve => setTimeout(resolve, 2200))
  ]).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

function offlinePage() {
  return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:sans-serif;text-align:center;padding:40px 20px"><h3>No internet</h3><p>Check your connection and try again.</p><button onclick="location.reload()" style="padding:10px 22px">Retry</button>', { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
}
function timeoutFetch(req, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(req, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Firebase SDK files are versioned + immutable: cache-first
  if (url.hostname === "www.gstatic.com" && url.pathname.indexOf("/firebasejs/") === 0) {
    event.respondWith(caches.open(CACHE).then(c => c.match(req).then(hit => hit || fetch(req).then(r => { c.put(req, r.clone()); return r; }))));
    return;
  }
  // Firebase reserves /__/ for OAuth handlers and helper iframes. Never let the PWA service worker intercept these requests; Firebase Auth must receive them directly.
  if (url.pathname === "/__" || url.pathname.startsWith("/__/")) return;
  if (url.origin !== self.location.origin || url.pathname.indexOf("/api/") === 0) return;

  // HTML + JS + CSS are network-first, so a new deploy is never mixed with old cached scripts
  const isHTML = req.mode === "navigate" || url.pathname.endsWith(".html") || url.pathname.endsWith("/") || url.pathname.endsWith("/manifest.json");

  // Maintenance and access decisions must always be checked against the server.
  if (url.pathname === "/maintenance.html" || url.pathname === "/access-choice.html") {
    event.respondWith(timeoutFetch(req, 5000).catch(() => offlinePage()));
    return;
  }

  // The community gate is security-sensitive and must use the newest deployed
  // HTML on every online launch. Never show a stale cached gate before refresh.
  if (url.pathname === "/apks.html") {
    event.respondWith((async () => {
      try {
        const response = await timeoutFetch(req, 7000);
        if (response && response.status === 200) {
          const cache = await caches.open(CACHE);
          event.waitUntil(cache.put(req, response.clone()));
        }
        return response;
      } catch (e) {
        const cache = await caches.open(CACHE);
        return (await cache.match(req)) || offlinePage();
      }
    })());
    return;
  }

  // Other common sections may open from cache immediately, then refresh.
  // Live content is still loaded by Firebase / API.
  if (["/chat.html","/private-chat.html","/group-discuss.html","/profile.html","/favourites.html","/test-series.html","/test-play.html","/theme.html"].includes(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(req);
      if (cached) {
        event.waitUntil(fetch(req).then(response => {
          if (response && response.status === 200) return cache.put(req, response.clone());
        }).catch(() => {}));
        return cached;
      }
      try {
        const response = await timeoutFetch(req, 5000);
        if (response && response.status === 200) event.waitUntil(cache.put(req, response.clone()));
        return response;
      } catch (e) {
        return offlinePage();
      }
    })());
    return;
  }

  // AI page must prefer the latest deployed HTML; stale cached scripts can disable every control.
  if (url.pathname === "/ai-fast-solution.html") {
    event.respondWith(timeoutFetch(req, 7000).catch(async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(req)) || offlinePage();
    }));
    return;
  }

  if (isHTML) {
    // Fast navigation: return a cached page immediately and refresh it in the
    // background. Auth-sensitive/live routes are handled above.
    const refresh=caches.open(CACHE).then(cache=>fetch(req).then(r=>{
      if(r&&r.status===200) cache.put(req,r.clone());
      return r;
    }).catch(()=>null));
    event.waitUntil(refresh);
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE);
      const cached=await cache.match(req);
      if(cached)return cached;
      return (await refresh)||offlinePage();
    })());
    return;
  }
  // static assets: stale-while-revalidate
  event.respondWith(
    caches.open(CACHE).then(c => c.match(req).then(hit => {
      const net = fetch(req).then(r => { if (r && r.status === 200) c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }))
  );
});


/* Web push: user chat/group + admin alerts.
   Do not filter by event type here: FCM sends both user and admin notifications
   through this same service worker. Unknown/legacy payloads are still shown. */
self.addEventListener("push", event => {
  event.waitUntil((async()=>{
    try{
      const data=event.data?event.data.json():{};
      const n=data.notification||{},d=data.data||{};
      const type=String(d.type||"alert");
      const title=String(n.title||(
        type==="group" ? "Group Discussion" :
        type==="chat" ? "Chat with Admin" :
        "HIM APP"
      )).slice(0,100);
      const body=String(n.body||d.body||data.body||"").slice(0,240);
      if(!body)return;
      const url=d.url||data.url||(type==="group"?"/group-discuss.html":type==="chat"?"/private-chat.html":"/");
      await self.registration.showNotification(title,{
        body,
        icon:"/icons/him-app-icon.webp",
        badge:"/icons/him-app-icon.webp",
        tag:"him-"+type+"-"+Date.now(),
        timestamp:Date.now(),
        vibrate:[200,100,200],
        renotify:false,
        requireInteraction:false,
        data:{url}
      });
    }catch(e){console.warn("HIM push:",e);}
  })());
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const raw=event.notification&&event.notification.data&&event.notification.data.url;
  let target="/chat.html";
  try{
    const u=new URL(raw||"/chat.html",self.location.origin);
    if(u.origin===self.location.origin&&["/private-chat.html","/group-discuss.html","/ai-fast-solution.html","/chat.html","/profile.html","/apks.html","/access-choice.html","/vip-access.html"].includes(u.pathname))target=u.href;
  }catch(e){}
  event.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then(list=>{
    for(const c of list){if("focus" in c){c.navigate(target);return c.focus();}}
    return clients.openWindow(target);
  }));
});
