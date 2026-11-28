export default async function handler(req, res) {
  try {
    const upstream = await fetch("https://github.com/skeducation/User-/releases/download/him-app-latest/app-debug.apk", {
      redirect: "follow",
      headers: { "User-Agent": "HIM-APP-Download/1.0" }
    });

    if (!upstream.ok) {
      res.status(502).send("HIM APP download is temporarily unavailable.");
      return;
    }

    const data = Buffer.from(await upstream.arrayBuffer());

    res.setHeader("Content-Type", "application/vnd.android.package-archive");
    res.setHeader("Content-Disposition", 'attachment; filename="HIM_APP.apk"');
    res.setHeader("Content-Length", String(data.length));
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.status(200).send(data);
  } catch {
    res.status(502).send("HIM APP download is temporarily unavailable.");
  }
}
