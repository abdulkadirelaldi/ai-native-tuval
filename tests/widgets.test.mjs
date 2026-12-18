// Şema doğrulayıcı: LLM çıktısı güvenli bileşenlere ulaşmadan önce buradan geçer (Z9 + XSS kapısı).
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalize, WidgetError, LLM_SCHEMA, TYPES, toFlat, parseTarget } from "../shared/widgets.js";

const flat = (o) => ({ title: "t", w: 2, h: 1, text: null, items: null, target: null, show_progress: null, timezone: null,
  city: null, links: null, chart_kind: null, labels: null, values: null, reason: null, ...o });

test("geçerli geri sayım normalize edilir", () => {
  const w = normalize(flat({ type: "countdown", target: "2027-01-15T09:00", show_progress: true }));
  assert.equal(w.type, "countdown");
  assert.equal(w.props.target, "2027-01-15T09:00");
  assert.equal(w.props.show_progress, true);
});

test("katalog dışı tür reddedilir", () => {
  assert.throws(() => normalize(flat({ type: "iframe" })), (e) => e instanceof WidgetError && e.code === "bad_type");
});

test("unsupported türü açıklamasıyla reddedilir", () => {
  assert.throws(() => normalize(flat({ type: "unsupported", reason: "şiir kutu değil" })), /şiir kutu değil/);
});

test("JSON nesnesi olmayan çıktı reddedilir", () => {
  for (const bad of [null, "metin", 42, [1, 2]]) assert.throws(() => normalize(bad), WidgetError);
});

test("geri sayımda bozuk tarih reddedilir", () => {
  assert.throws(() => normalize(flat({ type: "countdown", target: "gelecek hafta" })), /tarih/);
  assert.throws(() => normalize(flat({ type: "countdown", target: "2027-13-40T09:00" })), /tarih/);
});

test("javascript: ve data: bağlantıları elenir; hiç güvenli bağlantı kalmazsa reddedilir", () => {
  assert.throws(() => normalize(flat({ type: "link", links: [{ label: "x", url: "javascript:alert(1)" }, { label: "y", url: "data:text/html,hi" }] })), /bağlantı/);
  const w = normalize(flat({ type: "link", links: [{ label: "kötü", url: "javascript:alert(1)" }, { label: "GitHub", url: "https://github.com" }] }));
  assert.deepEqual(w.props.links, [{ label: "GitHub", url: "https://github.com/" }]);
});

test("geçersiz saat dilimi İstanbul'a düşer", () => {
  assert.equal(normalize(flat({ type: "clock", timezone: "Mars/Olympus" })).props.timezone, "Europe/Istanbul");
});

test("boyut ve uzunluk sınırları uygulanır", () => {
  const w = normalize(flat({ type: "note", text: "a".repeat(5000), title: "b".repeat(500), w: 99, h: -3 }));
  assert.equal(w.props.text.length, 600);
  assert.equal(w.title.length, 60);
  assert.equal(w.w, 2);
  assert.equal(w.h, 1);
});

test("grafikte etiket/değer uzunlukları eşitlenir, sayı olmayan değer atılır", () => {
  const w = normalize(flat({ type: "chart", labels: ["a", "b", "c"], values: [1, "iki", 3] }));
  assert.deepEqual(w.props.labels, ["a", "b"]);
  assert.deepEqual(w.props.values, [1, 3]);
});

test("HTML içeren metin olduğu gibi (metin olarak) saklanır; çizim textContent ile yapılır", () => {
  const w = normalize(flat({ type: "note", text: "<img src=x onerror=alert(1)>" }));
  assert.equal(w.props.text, "<img src=x onerror=alert(1)>");
});

test("LLM şeması strict: her alan zorunlu ve tür enum'u katalogla aynı", () => {
  assert.deepEqual(new Set(LLM_SCHEMA.required), new Set(Object.keys(LLM_SCHEMA.properties)));
  assert.deepEqual(LLM_SCHEMA.properties.type.enum, [...TYPES, "unsupported"]);
});

test("toFlat → normalize gidiş-dönüşü kutuyu korur", () => {
  const w = normalize(flat({ type: "todo", items: ["a", "b"] }));
  assert.deepEqual(normalize(toFlat(w)), w);
});

test("parseTarget yalnızca ISO biçimini kabul eder", () => {
  assert.equal(parseTarget("2027-01-15"), "2027-01-15T00:00");
  assert.equal(parseTarget("15.01.2027"), null);
});
