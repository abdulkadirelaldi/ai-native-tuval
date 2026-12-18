// Tuval uygulaması: giriş → boş tuval → niyet → önizleme ("Saklayayım mı?") → pin / taşı / boyutlandır / iyileştir / sil.
import { login, logout, currentUser, loadCanvas, saveCanvas } from "./store.js";
import { renderBody, h } from "./render.js";
import { TYPE_LABELS } from "../shared/widgets.js";

const $ = (id) => document.getElementById(id);
const COLS = 12, UNIT_W = 3, UNIT_H = 4;          // kutu w 1–4 → 3–12 sütun, h 1–3 → 4–12 satır (44 px)
const REQUEST_TIMEOUT_MS = 25000;
const EXAMPLES = [
  "Final sınavıma 15 Ocak 09:00'a geri sayım koy",
  "Bugünkü yapılacaklarım: rapor yaz, spor, market",
  "İstanbul hava durumu",
  "Tokyo saati",
  "Bu haftaki çalışma saatlerim grafik: Pzt 2, Salı 3, Çar 1.5, Per 4, Cum 2",
];

let user = null;
let canvas = { widgets: [] };
let grid = null;
const mounted = new Map();   // id → { el, body, cleanup }
let pending = null;          // { widget, editId }
let editing = null;          // düzenlenen kutunun id'si
let busy = false;

// ---------------- yardımcılar ----------------
const uid = () => `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const nowLocal = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const persist = () => {
  if (!saveCanvas(user, canvas)) toast("Kaydedilemedi: tarayıcı depolaması dolu ya da kapalı.");
};
function status(text, kind = "") {
  const s = $("status");
  s.textContent = text || "";
  s.className = `status ${kind}`;
}
let toastTimer;
function toast(text, action) {
  const t = $("toast");
  t.replaceChildren(h("span", { text }));
  if (action) t.append(h("button", { class: "btn ghost small", type: "button", text: action.label, onclick: () => { action.run(); t.hidden = true; } }));
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 6000);
}
function updateEmpty() {
  $("empty").hidden = canvas.widgets.length > 0 || !!pending;
}

// ---------------- giriş ----------------
function showLogin() {
  $("appView").hidden = true;
  $("loginView").hidden = false;
  $("loginUser").focus();
}

$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("loginError");
  err.hidden = true;
  const r = await login($("loginUser").value, $("loginPin").value);
  if (!r.ok) {
    err.textContent = r.message;
    err.hidden = false;
    return;
  }
  $("loginPin").value = "";
  start(r.user, r.created);
});

$("logoutBtn").addEventListener("click", () => {
  logout();
  teardown();
  showLogin();
});

// ---------------- tuval ----------------
function start(u, created) {
  user = u;
  canvas = loadCanvas(u);
  $("loginView").hidden = true;
  $("appView").hidden = false;
  $("userName").textContent = u;
  if (!window.GridStack) {
    status("Tuval kütüphanesi yüklenemedi (ağ). Sayfayı yenileyin.", "error");
    return;
  }
  grid = GridStack.init({
    column: COLS, cellHeight: 44, margin: 8, float: true, animate: true,
    handle: ".wg-head", resizable: { handles: "se, e, s" },
    columnOpts: { breakpointForWindow: true, breakpoints: [{ w: 720, c: 1 }] },
  }, $("grid"));
  grid.on("change", (_e, items) => {
    for (const it of items || []) {
      const w = canvas.widgets.find((x) => x.id === it.id);
      if (w && grid.getColumn() === COLS) w.layout = { x: it.x, y: it.y, w: it.w, h: it.h };
    }
    persist();
  });
  grid.on("dragstart resizestart", () => {
    window.getSelection()?.removeAllRanges();
    document.body.classList.add("dragging");
  });
  grid.on("dragstop", () => document.body.classList.remove("dragging"));
  grid.on("resizestop", (_e, el) => {
    document.body.classList.remove("dragging");
    const m = [...mounted.values()].find((x) => x.el === el);
    if (m) m.el.classList.toggle("compact", el.gridstackNode.w <= 3);
  });
  grid.batchUpdate();
  for (const w of canvas.widgets) mount(w);
  grid.batchUpdate(false);
  updateEmpty();
  status(created ? "Hesabın oluşturuldu. Tuvalin boş; ilk kutunu iste." : "");
  $("intent").focus();
}

function teardown() {
  for (const m of mounted.values()) m.cleanup?.();
  mounted.clear();
  grid?.destroy(false);
  grid = null;
  $("grid").replaceChildren();
  closePreview();
  cancelEdit();
  user = null;
}

function mount(w) {
  const L = w.layout || { w: w.w * UNIT_W, h: w.h * UNIT_H };
  const item = h("div", { class: "grid-stack-item", "gs-id": w.id, "gs-w": L.w, "gs-h": L.h,
    ...(L.x !== undefined ? { "gs-x": L.x, "gs-y": L.y } : { "gs-auto-position": "true" }), "gs-min-w": 2, "gs-min-h": 3 });
  const body = h("div", { class: "wg-body" });
  const title = h("span", { class: "wg-title", text: w.title });
  const kind = h("span", { class: `wg-kind k-${w.type}`, text: TYPE_LABELS[w.type] });
  const head = h("div", { class: "wg-head", title: "Taşımak için sürükleyin" },
    kind,
    title,
    h("div", { class: "wg-actions" },
      h("button", { type: "button", class: "wg-btn", "aria-label": `${w.title} kutusunu iyileştir`, title: "İyileştir", text: "✎", onclick: () => beginEdit(w.id) }),
      h("button", { type: "button", class: "wg-btn danger", "aria-label": `${w.title} kutusunu sil`, title: "Sil", text: "🗑", onclick: () => remove(w.id) }),
    ));
  const content = h("div", { class: "grid-stack-item-content wg" }, head, body);
  item.append(content);
  $("grid").append(item);
  grid.makeWidget(item);
  if (!w.layout) {
    const n = item.gridstackNode;
    w.layout = { x: n.x, y: n.y, w: n.w, h: n.h };
  }
  item.classList.toggle("compact", item.gridstackNode.w <= 3);
  const r = renderBody(w, body, { onChange: persist });
  mounted.set(w.id, { el: item, body, title, kind, cleanup: r.cleanup });
  return item;
}

function rerender(w) {
  const m = mounted.get(w.id);
  if (!m) return;
  m.cleanup?.();
  m.title.textContent = w.title;
  m.kind.textContent = TYPE_LABELS[w.type];
  const r = renderBody(w, m.body, { onChange: persist });
  m.cleanup = r.cleanup;
}

function remove(id) {
  const idx = canvas.widgets.findIndex((x) => x.id === id);
  if (idx < 0) return;
  const [w] = canvas.widgets.splice(idx, 1);
  const m = mounted.get(id);
  m?.cleanup?.();
  if (m) grid.removeWidget(m.el);
  mounted.delete(id);
  if (editing === id) cancelEdit();
  persist();
  updateEmpty();
  toast(`“${w.title}” silindi.`, { label: "Geri al", run: () => {
    canvas.widgets.splice(Math.min(idx, canvas.widgets.length), 0, w);
    mount(w);
    persist();
    updateEmpty();
  } });
}

// ---------------- iyileştirme modu ----------------
function beginEdit(id) {
  const w = canvas.widgets.find((x) => x.id === id);
  if (!w) return;
  editing = id;
  for (const [k, m] of mounted) m.el.classList.toggle("is-editing", k === id);
  $("editLabel").textContent = `İyileştiriliyor: ${w.title}`;
  $("editChip").hidden = false;
  $("intent").placeholder = "Ne değişsin? Örn. “ilerleme çubuğu ekle”, “büyüt”, “süt de ekle”";
  $("intent").focus();
}
function cancelEdit() {
  editing = null;
  for (const m of mounted.values()) m.el.classList.remove("is-editing");
  $("editChip").hidden = true;
  $("intent").placeholder = "Ne görmek istersin? Örn. “Final sınavıma geri sayım koy”";
}
$("editCancel").addEventListener("click", cancelEdit);

// ---------------- niyet → sunucu ----------------
async function requestWidget(intent, current) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  try {
    const r = await fetch("/api/widget", {
      method: "POST", signal: ctrl.signal, headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ intent, now: nowLocal(), current: current ? { type: current.type, title: current.title, w: current.w, h: current.h, props: current.props } : null }),
    });
    if (!r.ok) return { ok: false, message: `Sunucu hata döndü (HTTP ${r.status}). Biraz sonra tekrar deneyin.` };
    const data = await r.json().catch(() => null);
    if (!data || typeof data.ok !== "boolean") return { ok: false, message: "Sunucudan anlaşılmayan bir yanıt geldi." };
    return data;
  } catch (e) {
    return { ok: false, message: e.name === "AbortError" ? "İstek zaman aşımına uğradı. Tekrar deneyin." : "Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin." };
  } finally {
    clearTimeout(timer);
  }
}

function describe(out) {
  if (out.source === "llm") {
    const model = String(out.model || "").split("/").pop().replace(/:free$/, "");
    return `LLM · ${model} · ${(out.latency_ms / 1000).toFixed(1)} sn · ${out.tokens} token · $${(out.cost_usd || 0).toFixed(4)}`;
  }
  return `Kural tabanlı yedek kullanıldı${out.note ? ` (${out.note})` : ""}`;
}

$("cmd").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (busy) return;
  const intent = $("intent").value.trim();
  if (!intent) { status("Bir şey yazın; örneğin “Tokyo saati”.", "error"); return; }
  if (pending) closePreview();
  const current = editing ? canvas.widgets.find((x) => x.id === editing) : null;
  busy = true;
  $("sendBtn").disabled = true;
  $("cmd").classList.add("busy");
  status(current ? "Kutu iyileştiriliyor…" : "Kutu hazırlanıyor…", "busy");
  const out = await requestWidget(intent, current);
  busy = false;
  $("sendBtn").disabled = false;
  $("cmd").classList.remove("busy");
  if (!out.ok) {
    const prefix = out.code === "unsupported" ? "Bunu kutuya çevirmedim: " : "";
    status(prefix + (out.message || "Bir hata oldu."), "error");
    return;
  }
  $("intent").value = "";
  status(describe(out), out.source === "llm" ? "ok" : "warn");
  openPreview(out.widget, current ? current.id : null);
});

// ---------------- önizleme ----------------
let previewCleanup = null;
function openPreview(widget, editId) {
  pending = { widget, editId };
  $("previewKind").textContent = TYPE_LABELS[widget.type];
  $("previewQuestion").textContent = editId ? "Bu hâliyle güncelleyeyim mi?" : "Saklayayım mı?";
  $("yesBtn").textContent = editId ? "Evet, güncelle" : "Evet, sakla";
  const frame = $("previewFrame");
  frame.style.setProperty("--pw", widget.w);
  frame.style.setProperty("--ph", widget.h);
  const card = h("div", { class: "wg preview-card" },
    h("div", { class: "wg-head" }, h("span", { class: `wg-kind k-${widget.type}`, text: TYPE_LABELS[widget.type] }), h("span", { class: "wg-title", text: widget.title })),
    h("div", { class: "wg-body" }));
  frame.replaceChildren(card);
  previewCleanup = renderBody(structuredClone({ ...widget, createdAt: Date.now() }), card.lastChild, { readonly: true }).cleanup;
  $("preview").hidden = false;
  updateEmpty();
  $("yesBtn").focus();
}
function closePreview() {
  previewCleanup?.();
  previewCleanup = null;
  pending = null;
  $("preview").hidden = true;
  updateEmpty();
}

$("noBtn").addEventListener("click", () => {
  const wasEdit = pending?.editId;
  closePreview();
  status(wasEdit ? "Değişiklik uygulanmadı; kutu eski hâliyle duruyor." : "Kutu atıldı. Başka bir şey iste.", "");
  $("intent").focus();
});

$("yesBtn").addEventListener("click", () => {
  if (!pending) return;
  const { widget, editId } = pending;
  closePreview();
  if (editId) {
    const w = canvas.widgets.find((x) => x.id === editId);
    if (!w) return;
    const sizeChanged = w.w !== widget.w || w.h !== widget.h;
    w.type = widget.type;
    w.title = widget.title;
    w.props = mergeDone(w, widget).props;
    if (sizeChanged) {
      w.w = widget.w;
      w.h = widget.h;
      const m = mounted.get(w.id);
      grid.update(m.el, { w: w.w * UNIT_W, h: w.h * UNIT_H });
    }
    rerender(w);
    cancelEdit();
    persist();
    status(`“${w.title}” güncellendi.`, "ok");
  } else {
    const w = { ...widget, id: uid(), createdAt: Date.now() };
    if (w.type === "countdown" && !w.props.start) w.props.start = nowLocal();
    canvas.widgets.push(w);
    const el = mount(w);
    persist();
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    el.classList.add("pop");
    status(`“${w.title}” tuvale sabitlendi. Başlığından sürükleyip köşesinden boyutlandırabilirsin.`, "ok");
  }
  updateEmpty();
  $("intent").focus();
});

function mergeDone(oldW, newW) {
  if (oldW.type === "todo" && newW.type === "todo") {
    const done = new Map(oldW.props.items.map((i) => [i.text.toLocaleLowerCase("tr"), i.done]));
    return { props: { ...newW.props, items: newW.props.items.map((i) => ({ ...i, done: done.get(i.text.toLocaleLowerCase("tr")) ?? i.done })) } };
  }
  if (oldW.type === "countdown" && newW.type === "countdown") {
    return { props: { ...newW.props, start: newW.props.start || oldW.props.start } };
  }
  return { props: newW.props };
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (pending) $("noBtn").click();
    else if (editing) cancelEdit();
  }
});

// ---------------- örnek çipler ----------------
$("chips").replaceChildren(...EXAMPLES.map((ex) => h("button", { type: "button", class: "chip", text: ex, onclick: () => { $("intent").value = ex; $("intent").focus(); } })));

// ---------------- sesli giriş (Web Speech API, isteğe bağlı) ----------------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SR) {
  const mic = $("micBtn");
  mic.hidden = false;
  let rec = null;
  mic.addEventListener("click", () => {
    if (rec) { rec.stop(); return; }
    rec = new SR();
    rec.lang = "tr-TR";
    rec.interimResults = true;
    mic.classList.add("live");
    status("Dinliyorum…", "busy");
    rec.onresult = (ev) => { $("intent").value = [...ev.results].map((r) => r[0].transcript).join(" "); };
    rec.onerror = (ev) => status(ev.error === "not-allowed" ? "Mikrofon izni verilmedi." : "Ses anlaşılamadı; yazarak deneyin.", "error");
    rec.onend = () => {
      mic.classList.remove("live");
      rec = null;
      if ($("intent").value.trim()) { status(""); $("cmd").requestSubmit(); }
    };
    rec.start();
  });
}

// ---------------- açılış ----------------
const u = currentUser();
if (u) start(u, false);
else showLogin();
