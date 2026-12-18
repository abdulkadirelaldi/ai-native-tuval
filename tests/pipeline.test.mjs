// Karar zinciri: LLM düşerse kural yedeği, o da olmazsa çökmeden anlaşılır hata (Z9).
import { test } from "node:test";
import assert from "node:assert/strict";
import { decide } from "../shared/pipeline.js";
import { LlmError } from "../shared/llm.js";
import { normalize } from "../shared/widgets.js";

const NOW = "2026-12-18T13:00";
const ok = (raw) => async () => ({ raw, model: "fake", latency_ms: 5, tokens: 10, cost_usd: 0 });
const fail = (code) => async () => { throw new LlmError(code, `sahte ${code}`); };

test("LLM geçerli kutu dönerse source=llm", async () => {
  const out = await decide("Tokyo saati", { llm: ok({ type: "clock", title: "Tokyo", w: 1, h: 1, timezone: "Asia/Tokyo", city: "Tokyo" }), now: NOW });
  assert.equal(out.ok, true);
  assert.equal(out.source, "llm");
  assert.equal(out.widget.props.timezone, "Asia/Tokyo");
});

for (const code of ["timeout", "rate_limit", "bad_json", "network", "http"]) {
  test(`LLM ${code} → kural yedeği kutuyu yine üretir`, async () => {
    const out = await decide("Tokyo saati", { llm: fail(code), now: NOW });
    assert.equal(out.ok, true);
    assert.equal(out.source, "kural");
    assert.match(out.note, new RegExp(`sahte ${code}`));
  });
}

test("şemaya uymayan LLM çıktısı → kural yedeği", async () => {
  const out = await decide("İstanbul hava durumu", { llm: ok({ type: "html", html: "<script>" }), now: NOW });
  assert.equal(out.source, "kural");
  assert.equal(out.widget.type, "weather");
});

test("LLM unsupported derse kutu oluşmaz, yedek devreye girmez", async () => {
  const out = await decide("bana şiir yaz", { llm: ok({ type: "unsupported", reason: "Şiir bir kutu değil." }), now: NOW });
  assert.equal(out.ok, false);
  assert.equal(out.code, "unsupported");
  assert.match(out.message, /Şiir/);
});

test("ne LLM ne kural anlarsa çökmeden açıklayıcı mesaj", async () => {
  const out = await decide("asdfgh qwerty", { llm: fail("timeout"), now: NOW });
  assert.equal(out.ok, false);
  assert.equal(out.code, "not_understood");
  assert.match(out.message, /yanıt vermedi|sahte/);
});

test("boş ve çok uzun istek LLM'e gitmeden reddedilir", async () => {
  let called = false;
  const spy = async () => { called = true; };
  assert.equal((await decide("   ", { llm: spy })).code, "empty");
  assert.equal((await decide("x".repeat(501), { llm: spy })).code, "too_long");
  assert.equal(called, false);
});

test("iyileştirme: LLM düşerse kural seti geri sayıma ilerleme çubuğu ekler", async () => {
  const current = normalize({ type: "countdown", title: "Final", w: 2, h: 1, target: "2027-01-15T09:00", show_progress: false });
  const out = await decide("ilerleme çubuğu ekle", { llm: fail("timeout"), now: NOW, current });
  assert.equal(out.ok, true);
  assert.equal(out.widget.props.show_progress, true);
  assert.equal(out.widget.props.target, "2027-01-15T09:00");
});

test("iyileştirme: LLM'e mevcut kutu düz şemada gider", async () => {
  let seen = null;
  const current = normalize({ type: "todo", title: "Liste", w: 2, h: 2, items: ["a"] });
  await decide("b ekle", { llm: async (_i, ctx) => { seen = ctx.current; return { raw: { ...ctx.current, items: ["a", "b"] } }; }, now: NOW, current });
  assert.deepEqual(seen.items, ["a"]);
  assert.equal(seen.type, "todo");
});
