// Vercel sunucusuz fonksiyonu: POST /api/widget {intent, now?, current?} → {ok, widget | code+message, source, ...}
// OPENROUTER_API_KEY yalnızca Vercel ortam değişkenindedir; tarayıcıya hiç gönderilmez.
import { decide } from "../shared/pipeline.js";
import { callLlm, DEFAULT_MODEL } from "../shared/llm.js";
import { normalize } from "../shared/widgets.js";

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 20;
const hits = new Map();
function limited(ip) {
  const t = Date.now();
  const arr = (hits.get(ip) || []).filter((x) => t - x < WINDOW_MS);
  arr.push(t);
  hits.set(ip, arr);
  return arr.length > MAX_PER_WINDOW;
}

function safeCurrent(c) {
  if (!c || typeof c !== "object") return null;
  try {
    return normalize({ ...c, ...(c.props ? flatFromProps(c) : {}) });
  } catch {
    return null;
  }
}
function flatFromProps(c) {
  const p = c.props || {};
  return { text: p.text, items: p.items, target: p.target, show_progress: p.show_progress, timezone: p.timezone,
    city: p.city, links: p.links, chart_kind: p.kind, labels: p.labels, values: p.values, start: p.start };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ ok: false, code: "method", message: "POST bekleniyor." });
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0] || "?";
  const key = process.env.OPENROUTER_API_KEY || "";
  const model = process.env.OPENROUTER_MODEL || DEFAULT_MODEL;
  const now = typeof body.now === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(body.now) ? body.now.slice(0, 16) : undefined;

  const llm = key && !limited(ip)
    ? (intent, ctx) => callLlm(intent, { key, model, timeoutMs: Number(process.env.LLM_TIMEOUT_MS || 15000), ...ctx })
    : null;

  try {
    const out = await decide(body.intent, { llm, now, current: safeCurrent(body.current) });
    return res.status(200).json(out);
  } catch {
    return res.status(200).json({ ok: false, code: "server", message: "Sunucuda beklenmeyen bir hata oldu; tekrar deneyin." });
  }
}
