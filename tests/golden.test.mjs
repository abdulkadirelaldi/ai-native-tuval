// Golden set (tests/golden.json): 12 normal + 3 kırmızı niyet.
// 1) Kural yedeği hiçbir zaman YANLIŞ türde kutu üretmez (null olabilir) ve kırmızı niyetlerde kutu üretmez.
// 2) Kayıtlı LLM çıktıları (tests/llm_recorded.json, `npm run eval` ile yenilenir) şemadan geçer ve beklenen kutuyla eşleşir.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { parseIntent } from "../shared/rules.js";
import { normalize, WidgetError } from "../shared/widgets.js";
import { matches } from "./match.mjs";

const golden = JSON.parse(readFileSync(new URL("./golden.json", import.meta.url), "utf8"));
const NOW = new Date(golden.now);

test("golden set en az 10 örnek içerir", () => {
  assert.ok(golden.cases.length >= 10);
});

for (const c of golden.cases) {
  test(`kural yedeği ${c.id}: yanlış kutu üretmez`, () => {
    const flat = parseIntent(c.intent, NOW);
    let w = null;
    if (flat) w = normalize(flat);
    if (c.kind === "red") assert.equal(w, null, "kırmızı niyetten kutu çıktı");
    else if (w) assert.ok(matches(w, c.expect), `${c.id}: beklenen ${JSON.stringify(c.expect)}, gelen ${JSON.stringify(w)}`);
  });
}

const recPath = new URL("./llm_recorded.json", import.meta.url);
if (existsSync(recPath)) {
  const rec = JSON.parse(readFileSync(recPath, "utf8"));
  for (const c of golden.cases) {
    const r = rec.results.find((x) => x.id === c.id);
    test(`kayıtlı LLM çıktısı ${c.id}: şema + tür doğru`, { skip: !r && "kayıt yok" }, () => {
      let w = null;
      try {
        w = normalize(r.raw);
      } catch (e) {
        if (!(e instanceof WidgetError) || c.kind !== "red") throw e;
      }
      assert.ok(matches(w, c.expect), `${c.id}: beklenen ${JSON.stringify(c.expect)}, LLM ${JSON.stringify(r.raw)}`);
    });
  }
}
