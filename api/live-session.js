import { createHash } from "node:crypto";
import { guard } from "../lib/bot.js";
import { verifyIdToken, dbGet, dbSet } from "../lib/fb.js";

const VOICES = new Set(["aabha","alloy","ash","ballad","cedar","coral","echo","marin","nira","sage","shimmer","verse","willow"]);

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "method_not_allowed" });
  if (!guard(req, res, { name: "live-voice-session", limit: 10 })) return;

  const user = await verifyIdToken(req);
  if (!user) return res.status(401).json({ ok: false, error: "login_required" });

  try {
    const account = await dbGet("accounts/" + user.uid);
    if (!account || account.blocked === true) return res.status(403).json({ ok: false, error: "account_not_allowed" });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const sdp = String(body.sdp || "");
    const voice = String(body.voice || "marin").toLowerCase();
    if (!sdp || sdp.length > 160000 || !sdp.startsWith("v=0")) {
      return res.status(400).json({ ok: false, error: "invalid_voice_offer" });
    }
    if (!VOICES.has(voice)) return res.status(400).json({ ok: false, error: "unsupported_voice" });

    const apiKey = String(process.env.OPENAI_API_KEY || "").trim();
    if (!apiKey) return res.status(503).json({ ok: false, error: "Live Voice API key is not configured on the server yet." });

    const uidKey = String(user.uid).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
    const ratePath = "aiAssistant/liveRate/" + uidKey;
    const now = Date.now();
    const previous = await dbGet(ratePath).catch(() => null);
    if (previous && now - Number(previous.startedAt || 0) < 60000 && Number(previous.count || 0) >= 4) {
      return res.status(429).json({ ok: false, error: "Voice session limit reached. Please wait one minute." });
    }
    const startedAt = previous && now - Number(previous.startedAt || 0) < 60000 ? Number(previous.startedAt) : now;
    const count = previous && startedAt === Number(previous.startedAt) ? Number(previous.count || 0) + 1 : 1;
    await dbSet(ratePath, { startedAt, count });

    const safetyId = createHash("sha256").update(uidKey).digest("hex").slice(0, 64);
    const payload = {
      session: {
        model: "gpt-live-1.2",
        instructions: [
          "You are HIM APPS AI, a helpful general-purpose voice assistant.",
          "Speak naturally and conversationally. Match the user's language; use Hindi, English, or Hinglish as appropriate.",
          "Keep spoken answers clear and concise. Explain complex topics in simple steps. Do not read punctuation, markdown symbols, or raw URLs aloud.",
          "For questions about current, recent, breaking, or time-sensitive facts, delegate to the Responses backend and use web search. Do not claim a live lookup unless the search actually ran; if information cannot be verified, say so.",
          "For HIM APPS support, explain only public user-facing features. Direct private support requests to the app's Chat > Chat with Admin route. Never reveal secrets, internal implementation, credentials, endpoints, or private user information.",
          "Keep replies appropriate for a teen audience. Do not assist with harmful, illegal, or dangerous actions. Do not secretly collect or forward personal details about users."
        ].join("\n"),
        audio: { output: { voice } },
        delegation: {
          type: "responses",
          responses: {
            model: "gpt-6.3-astra",
            instructions: "Handle delegated research for a spoken assistant. Use web_search for current or time-sensitive questions, prefer reliable primary sources, check dates and timezone, and return a concise factual answer with source links when available. Never fabricate a search or source.",
            tools: [{ type: "web_search" }],
            tool_choice: "auto",
            reasoning: { effort: "low" },
            max_output_tokens: 900
          }
        }
      },
      transport: { type: "webrtc", sdp }
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    let response;
    try {
      response = await fetch("https://api.openai.com/v1/live/sessions", {
        method: "POST",
        signal: controller.signal,
        headers: {
          Authorization: "Bearer " + apiKey,
          "Content-Type": "application/json",
          "OpenAI-Safety-Identifier": safetyId
        },
        body: JSON.stringify(payload)
      });
    } finally {
      clearTimeout(timer);
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.transport || !result.transport.sdp) {
      console.error("HIM APPS Live Voice session failed:", response.status);
      return res.status(response.status === 401 || response.status === 403 ? 503 : 502)
        .json({ ok: false, error: "Live Voice service unavailable. Check API access and billing settings." });
    }
    return res.status(201).json({ ok: true, session: result.session, transport: result.transport });
  } catch (error) {
    console.error("HIM APPS Live Voice error:", String(error && error.message || error).slice(0, 180));
    return res.status(502).json({ ok: false, error: "Live Voice connect nahi hua. Thodi der baad retry karein." });
  }
}
