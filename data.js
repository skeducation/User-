/* HIM APP — fast data layer (needs him.js loaded first).
   APKs, banners and test content use the authenticated /api/data endpoint; public settings
   (maintenance, join popup and domain) use Firebase REST reads. Results are cached locally
   with stale-while-revalidate so repeat visits can paint quickly while fresh data is checked. */
(function () {
  function dbUrl() { try { return String(firebaseConfig.databaseURL || "").replace(/\/$/, ""); } catch (e) { return ""; } }
  var VER = "7"; // invalidate cached parent-site order data
  var TTL = { banners: 60 * 1e3, zoneContent: 20 * 1e3, apks: 5 * 1e3, joinPopup: 10 * 60e3, testMeta: 5 * 60e3, testSeries: 5 * 60e3 };
  var inflight = {};
  var sigCache = {};
  var socialLinksFlight = null;

  function cget(k) { try { return JSON.parse(localStorage.getItem("himc" + VER + ":" + k)); } catch (e) { return null; } }
  function cset(k, d) {
    try { localStorage.setItem("himc" + VER + ":" + k, JSON.stringify({ t: Date.now(), d: d })); }
    catch (e) { try { Object.keys(localStorage).filter(function (x) { return /^himc/.test(x) && x.indexOf("himc" + VER) !== 0; }).forEach(function (x) { localStorage.removeItem(x); }); } catch (e2) {} }
  }
  function norm(raw) {
    var o = {};
    if (!raw || typeof raw !== "object") return o;
    Object.keys(raw).forEach(function (k) { var v = raw[k]; if (v && typeof v === "object") o[k] = v; });
    return o;
  }
  var PROTECTED = { apks: 1, banners: 1, zoneContent: 1, testMeta: 1, testSeries: 1 };
  function isProt(path) { return !!PROTECTED[path] || path.indexOf("testQs/") === 0; } // served by /api/data (bot shield), not readable directly from Firebase
  function sdk(path) { // fallback: Firebase SDK (websocket) if plain HTTPS fetch fails
    return new Promise(function (resolve, reject) {
      if (isProt(path)) return reject(new Error("protected path"));
      var h = null;
      try { h = testDb; } catch (e) {}
      if (!h) return reject(new Error("SDK not ready"));
      var to = setTimeout(function () { reject(new Error("SDK timeout")); }, 9000);
      h.ref(path).once("value").then(function (s) { clearTimeout(to); resolve(s.val()); }, function (e) { clearTimeout(to); reject(e); });
    });
  }
  function rest(path, ms) {
    var base = dbUrl();
    if (!base || /PASTE_/.test(base)) return Promise.reject(new Error("Database not set (FIREBASE_* env in Vercel)"));
    var key = base + path;
    if (inflight[key]) return inflight[key];
    var ctl = window.AbortController ? new AbortController() : null;
    var to = setTimeout(function () { if (ctl) ctl.abort(); }, ms || 9000);
    var url = path.indexOf("testQs/") === 0 ? "/api/data?p=testQs&id=" + encodeURIComponent(path.slice(7)) : PROTECTED[path] ? "/api/data?p=" + path : base + "/" + path + ".json";
    // /api/data needs the signed-in user's Firebase token; everything else is plain public REST
    var tokenP = isProt(path) && window.himToken ? window.himToken() : Promise.resolve("");
    var p = tokenP.then(function (tok) {
      var opt = ctl ? { signal: ctl.signal, cache: "no-store" } : { cache: "no-store" };
      if (tok) opt.headers = { Authorization: "Bearer " + tok };
      return fetch(url, opt);
    })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (j) { clearTimeout(to); delete inflight[key]; return j; }, function (e) { clearTimeout(to); delete inflight[key]; throw e; });
    return (inflight[key] = p);
  }

  /* swr(): onData(data, fromCache) is called with cache first (if any), then with fresh data
     (only when it differs). Returned promise resolves with the first usable data. */
  function swr(name, path, map, onData) {
    var c = cget(name), first = true;
    return new Promise(function (resolve, reject) {
      function give(d, fromCache) {
        if (first) { first = false; resolve(d); }
        if (onData) { try { onData(d, fromCache); } catch (e) { console.error(e); } }
      }
      if (c && c.d != null) {
        // Seed the comparison signature from stale cache so the first network
        // response does not trigger a duplicate callback/render when unchanged.
        sigCache[name] = signature(name, c.d);
        give(c.d, true);
      }
      if (c && Date.now() - c.t < TTL[name] && !(name === "banners" && Array.isArray(c.d) && c.d.length === 0)) return; // Empty banner caches must recheck so a newly uploaded Admin banner appears immediately.
      rest(path, 7000).catch(function (e1) {
        HIMData.lastError = "REST " + path + ": " + (e1 && e1.message || e1);
        // Protected content is intentionally served only by /api/data. A direct SDK fallback
        // cannot authorize it under the rules and would hide the real API error.
        if (isProt(path)) throw e1;
        return sdk(path);
      }).then(function (raw) {
        var d = map(norm(raw));
        cset(name, d);
        var sig = signature(name, d);
        if (!c || sigCache[name] !== sig) { sigCache[name] = sig; give(d, false); }
        else if (first) give(d, false);
      }).catch(function (e) {
        HIMData.lastError = (HIMData.lastError ? HIMData.lastError + " | " : "") + "SDK: " + (e && e.message || e);
        if (first) { first = false; reject(e); } else console.warn("Background refresh failed", e);
      });
    });
  }

  /* object -> array of {id,...} (only active), pinned first, then newest */
  function signature(name, d) {
    if (name !== "apks") return JSON.stringify(d == null ? null : d);
    // Compare the complete normalized records, not a small subset of fields.
    // This prevents both unnecessary full-list renders and missed Admin edits.
    return JSON.stringify(Array.isArray(d) ? d : Object.keys(d || {}).map(function (k) {
      var x = d[k] || {};
      return Object.assign({ id: k }, x);
    }));
  }

  function apkMap(r) {
    return Object.keys(r).map(function (k) { var o = r[k]; o.id = k; return o; })
      .filter(function (x) { return x.active !== false && x.name; })
      .sort(function (a, b) { var ao=Number(a.displayOrder),bo=Number(b.displayOrder),av=Number.isFinite(ao)&&ao>0,bv=Number.isFinite(bo)&&bo>0;if(av&&bv&&ao!==bo)return ao-bo;if(av!==bv)return av?-1:1;return (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || String(b.createdAt || "").localeCompare(String(a.createdAt || "")); });
  }

  /* ---- Test Series: testMeta/<id> list (active only, newest first), testSeries overrides, questions, server API ---- */
  function metaMap(r) {
    return Object.keys(r).map(function (k) { var o = r[k]; o.id = k; return o; })
      .filter(function (t) { return t.active !== false && t.cls && t.subject; })
      .map(function (t) { if (String(t.cls) === "10" && /^(physics|chemistry|biology)$/.test(t.subject)) t.subject = "science"; return t; })
      .sort(function (a, b) { return String(b.createdAt || "").localeCompare(String(a.createdAt || "")); });
  }
  function tsApi(method, qs, body) {
    return (window.himToken ? window.himToken() : Promise.resolve("")).then(function (tok) {
      var h = {}; if (tok) h.Authorization = "Bearer " + tok; if (body) h["Content-Type"] = "application/json";
      return fetch("/api/test" + (qs ? "?" + qs : ""), { method: method, headers: h, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
    }).then(function (r) { if (!r.ok) { var e = new Error("HTTP " + r.status); e.status = r.status; throw e; } return r.json(); });
  }

  window.HIMData = {
    testMeta: function (cb) { return swr("testMeta", "testMeta", metaMap, cb); },
    testSeries: function (cb) { return swr("testSeries", "testSeries", function (r) { return r; }, cb); },
    testQs: function (id) { return rest("testQs/" + id, 15000); },
    api: tsApi,
    banners: function (cb) { return swr("banners", "banners", function (r) { return Object.values(r).filter(function (x) { return x && x.image; }); }, cb); },
    /* APKs / mod sites added from the admin panel (him.html): apks/<id> */
    apks: function (cb) { return swr("apks", "apks", apkMap, cb); },
    refreshApks: function (cb) {
      return rest("apks", 7000).then(function (raw) {
        var fresh = apkMap(norm(raw));
        var nextSignature = signature("apks", fresh);
        var changed = sigCache.apks !== nextSignature;
        sigCache.apks = nextSignature;
        // Do not write localStorage or rebuild the entire site grid when the
        // server returned exactly the same catalogue as the previous refresh.
        if (changed) {
          cset("apks", fresh);
          if (cb) { try { cb(fresh, false); } catch (e) { console.error(e); } }
        }
        return fresh;
      });
    },
    zoneContent: function (cb) { return swr("zoneContent", "zoneContent", function (r) { return r || {}; }, cb); },
    socialLinks: function () {
      // Several page modules request the same links during startup. Share one in-flight
      // authenticated request so startup does not wait for duplicate token/API round trips.
      if (socialLinksFlight) return socialLinksFlight;
      var request = (window.himToken ? window.himToken() : Promise.resolve("")).then(function (tok) {
        if (!tok) throw new Error("login_required");
        return fetch("/api/data?p=socialLinks", { headers: { Authorization: "Bearer " + tok }, cache: "no-store" });
      }).then(function (r) { if (!r.ok) throw new Error("social_links_http_" + r.status); return r.json(); });
      socialLinksFlight = request;
      request.then(function () { if (socialLinksFlight === request) socialLinksFlight = null; },
        function () { if (socialLinksFlight === request) socialLinksFlight = null; });
      return request;
    },
    joinPopup: function (cb) { return swr("joinPopup", "settings/joinPopup", function (r) { return r.main || {}; }, cb); },
    VER: VER,
    lastError: "",
    cacheAge: function (n) { var c = cget(n); return c ? Date.now() - c.t : Infinity; },
    clear: function () { Object.keys(localStorage).filter(function (x) { return /^himc/.test(x); }).forEach(function (x) { localStorage.removeItem(x); }); }
  };
})();
