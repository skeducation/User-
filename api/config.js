// Firebase web config for the browser.
// Firebase Web config is client-side configuration; the sensitive credentials are
// protected by Firebase Auth/Realtime Database rules, not by hiding this object.
export default function handler(req, res) {
  const e = process.env;
  const pick = (name) => {
    const v = e[name] ?? e["NEXT_PUBLIC_" + name] ?? e["PUBLIC_" + name];
    return typeof v === "string" ? v.trim() : (v || "");
  };
  const c = {
    apiKey: pick("FIREBASE_API_KEY"),
    authDomain: pick("FIREBASE_AUTH_DOMAIN"),
    databaseURL: pick("FIREBASE_DATABASE_URL"),
    projectId: pick("FIREBASE_PROJECT_ID"),
    storageBucket: pick("FIREBASE_STORAGE_BUCKET"),
    messagingSenderId: pick("FIREBASE_MESSAGING_SENDER_ID"),
    appId: pick("FIREBASE_APP_ID")
  };

  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.status(200).send("window.__HIM_CONFIG=" + JSON.stringify(c) + ";");
}
