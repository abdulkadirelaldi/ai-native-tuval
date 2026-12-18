// Gerçek LLM ile golden değerlendirmesi: doğruluk, şema geçerliliği, gecikme, token, maliyet.
// Çıktılar: tests/llm_recorded.json (testlerin kullandığı kayıt) + docs/eval.md. Kullanım: npm run eval
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { callLlm, DEFAULT_MODEL } from "../shared/llm.js";
import { normalize, WidgetError } from "../shared/widgets.js";
import { parseIntent } from "../shared/rules.js";
import { matches } from "../tests/match.mjs";

const envPath = new URL("../.env", import.meta.url);
const env = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
const key = process.env.OPENROUTER_API_KEY || (env.match(/OPENROUTER_API_KEY=(.+)/) || [])[1]?.trim();
const model = process.env.OPENROUTER_MODEL || DEFAULT_MODEL;
if (!key) { console.error("OPENROUTER_API_KEY yok (.env)"); process.exit(1); }

const golden = JSON.parse(readFileSync(new URL("../tests/golden.json", import.meta.url), "utf8"));
const results = [];
for (const c of golden.cases) {
  let r = null, err = null;
  for (let attempt = 0; attempt < 2 && !r; attempt++) {
    try {
      r = await callLlm(c.intent, { key, model, now: golden.now, timeoutMs: 30000 });
    } catch (e) {
      err = e.code || e.message;
      await new Promise((s) => setTimeout(s, 3000));
    }
  }
  let w = null, valid = false, reason = null;
  if (r) {
    try { w = normalize(r.raw); valid = true; } catch (e) { valid = e instanceof WidgetError && e.code === "unsupported"; reason = e.message; }
  }
  const ruleFlat = parseIntent(c.intent, new Date(golden.now));
  let ruleW = null;
  try { ruleW = ruleFlat ? normalize(ruleFlat) : null; } catch { ruleW = null; }
  const row = {
    id: c.id, kind: c.kind, intent: c.intent, expect: c.expect,
    raw: r?.raw ?? null, error: r ? null : err, valid, reason,
    correct: r ? matches(w, c.expect) : false,
    rule_correct: matches(ruleW, c.expect),
    model: r?.model ?? null, latency_ms: r?.latency_ms ?? null, tokens: r?.tokens ?? 0, cost_usd: r?.cost_usd ?? 0,
  };
  results.push(row);
  console.log(`${c.id} ${row.correct ? "✓" : "✗"} ${row.latency_ms ?? "-"} ms ${w?.type ?? (r ? "red" : err)}`);
}

const n = results.length;
const answered = results.filter((r) => r.raw);
const lat = answered.map((r) => r.latency_ms).sort((a, b) => a - b);
const pct = (x) => `%${((100 * x) / n).toFixed(1)}`;
const p = (q) => lat[Math.min(lat.length - 1, Math.floor(q * lat.length))];
const mean = lat.reduce((a, b) => a + b, 0) / (lat.length || 1);
const tokens = answered.reduce((a, r) => a + r.tokens, 0) / (answered.length || 1);
// Ücretli eşdeğer: aynı token sayısı ücretli bir küçük modelde (0,15 / 0,60 USD / 1M girdi/çıktı) yaklaşık
const paidEq = (tokens * 0.15 + 60 * 0.6) / 1e6;
const date = new Date().toISOString().slice(0, 10);

writeFileSync(new URL("../tests/llm_recorded.json", import.meta.url), JSON.stringify({ date, model, now: golden.now,
  results: results.map(({ id, raw, model: m, latency_ms, tokens: t }) => ({ id, raw, model: m, latency_ms, tokens: t })) }, null, 2) + "\n");

const rows = results.map((r) => `| ${r.id} | ${r.kind === "red" ? "kırmızı" : "normal"} | ${r.intent.replace(/\|/g, "/")} | ${r.raw?.type ?? r.error} | ${r.correct ? "✅" : "❌"} | ${r.rule_correct ? "✅" : "—"} | ${r.latency_ms ?? "-"} |`).join("\n");
const misses = results.filter((r) => !r.correct).map((r) => `- **${r.id}** “${r.intent}” → beklenen \`${JSON.stringify(r.expect)}\`, LLM \`${JSON.stringify(r.raw)?.slice(0, 220) ?? r.error}\``).join("\n") || "- Yok.";

writeFileSync(new URL("../docs/eval.md", import.meta.url), `# Golden değerlendirmesi (${date})

Model: \`${model}\` · temperature 0 · JSON şeması (strict) · ŞİMDİ = ${golden.now}
Komut: \`npm run eval\` (gerçek LLM çağrısı; sonuçlar \`tests/llm_recorded.json\` dosyasına kaydedilir ve \`npm test\` bu kayıtla regresyon testi yapar)

| Ölçüt | Değer |
|---|---|
| Doğru kutu (tür + kritik alanlar) | ${pct(results.filter((r) => r.correct).length)} (${results.filter((r) => r.correct).length}/${n}) |
| Şemaya uygun çıktı | ${pct(results.filter((r) => r.valid).length)} |
| Kırmızı niyet reddi | ${results.filter((r) => r.kind === "red" && r.correct).length}/${results.filter((r) => r.kind === "red").length} |
| Kural yedeği tek başına doğru | ${pct(results.filter((r) => r.rule_correct).length)} |
| Gecikme ort. / p50 / p95 | ${Math.round(mean)} / ${p(0.5)} / ${p(0.95)} ms |
| Sorgu başına token | ~${Math.round(tokens)} |
| Sorgu başına maliyet | 0 USD (ücretsiz model); ücretli küçük model eşdeğeri ≈ ${paidEq.toFixed(5)} USD |

| # | Tür | Niyet | LLM türü | LLM doğru | Kural doğru | ms |
|---|---|---|---|---|---|---|
${rows}

## Kaçanlar
${misses}
`);
console.log("yazıldı: docs/eval.md, tests/llm_recorded.json");
