// Karar zinciri: girdi kapısı → LLM (şema + doğrulama) → kural tabanlı yedek → anlaşılır hata.
// Sunucu (api/widget.js) ve değerlendirme betiği (tools/eval.mjs) aynı zinciri kullanır.
import { normalize, toFlat, WidgetError } from "./widgets.js";
import { parseIntent, editIntent } from "./rules.js";
import { callLlm, LlmError } from "./llm.js";

export const MAX_INTENT = 500;

function fallback(intent, current, now) {
  const flat = current ? editIntent(intent, toFlat(current)) : parseIntent(intent, now ? new Date(now) : new Date());
  if (!flat) return null;
  try {
    return normalize(flat);
  } catch {
    return null;
  }
}

// opts: { llm: (intent, {now, current}) => Promise<{raw, model, latency_ms, tokens, cost_usd}> | null, now, current }
export async function decide(intent, { llm, now, current } = {}) {
  const text = typeof intent === "string" ? intent.trim() : "";
  if (!text) return { ok: false, code: "empty", message: "Bir istek yazın; örneğin “Final sınavıma geri sayım koy”." };
  if (text.length > MAX_INTENT) return { ok: false, code: "too_long", message: `İstek çok uzun (en fazla ${MAX_INTENT} karakter).` };

  const t0 = Date.now();
  let llmProblem = null;
  if (llm) {
    try {
      const r = await llm(text, { now, current: current ? toFlat(current) : null });
      try {
        const widget = normalize(r.raw);
        return { ok: true, widget, source: "llm", model: r.model, latency_ms: r.latency_ms, tokens: r.tokens, cost_usd: r.cost_usd };
      } catch (e) {
        if (e instanceof WidgetError && e.code === "unsupported") {
          return { ok: false, code: "unsupported", message: e.message, source: "llm", model: r.model,
            latency_ms: r.latency_ms, tokens: r.tokens, cost_usd: r.cost_usd };
        }
        llmProblem = e instanceof WidgetError ? `Model çıktısı şemaya uymadı: ${e.message}` : "Model çıktısı doğrulanamadı.";
      }
    } catch (e) {
      llmProblem = e instanceof LlmError ? e.message : "Model çağrısı başarısız oldu.";
    }
  } else {
    llmProblem = "LLM kapalı.";
  }

  const widget = fallback(text, current, now);
  if (widget) {
    return { ok: true, widget, source: "kural", model: null, latency_ms: Date.now() - t0, tokens: 0, cost_usd: 0, note: llmProblem };
  }
  return {
    ok: false,
    code: "not_understood",
    message: `${llmProblem} Kural tabanlı yedek de bu isteği kutuya çeviremedi; isteği daha açık yazmayı deneyin.`,
  };
}
