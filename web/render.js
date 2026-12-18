// Kutu bileşenleri: doğrulanmış kutu tanımını DOM'a çizer. innerHTML YOK — tüm metin textContent ile,
// bağlantılar yalnızca http(s). Her renderer bir temizleme fonksiyonu döndürür (zamanlayıcılar için).
import { isSafeUrl } from "../shared/widgets.js";

const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid) el.append(kid);
  return el;
};
const svg = (tag, attrs = {}) => {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

// ---------- not ----------
function note(w, root, { onChange, readonly }) {
  const p = h("p", { class: "note-text", text: w.props.text });
  if (!readonly) {
    p.contentEditable = "plaintext-only";
    p.spellcheck = false;
    p.title = "Düzenlemek için tıklayın";
    p.addEventListener("blur", () => {
      const t = p.textContent.trim().slice(0, 600);
      if (t && t !== w.props.text) { w.props.text = t; onChange?.(); }
      else p.textContent = w.props.text;
    });
  }
  root.append(p);
}

// ---------- yapılacaklar ----------
function todo(w, root, { onChange, readonly }) {
  const list = h("ul", { class: "todo" });
  const draw = () => {
    list.replaceChildren(...w.props.items.map((it, i) => {
      const cb = h("input", { type: "checkbox", "aria-label": it.text, disabled: readonly });
      cb.checked = it.done;
      cb.addEventListener("change", () => { it.done = cb.checked; li.classList.toggle("done", it.done); onChange?.(); });
      const del = readonly ? null : h("button", { class: "todo-del", type: "button", "aria-label": `${it.text} maddesini sil`, text: "×",
        onclick: () => { w.props.items.splice(i, 1); draw(); onChange?.(); } });
      const li = h("li", { class: it.done ? "done" : "" }, h("label", {}, cb, h("span", { text: it.text })), del);
      return li;
    }));
    if (!w.props.items.length) list.append(h("li", { class: "muted", text: "Henüz madde yok." }));
  };
  draw();
  root.append(list);
  if (!readonly) {
    const input = h("input", { class: "todo-add", placeholder: "+ madde ekle", maxlength: "120", "aria-label": "Yeni madde" });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && input.value.trim()) {
        w.props.items.push({ text: input.value.trim(), done: false });
        input.value = "";
        draw();
        onChange?.();
      }
    });
    root.append(input);
  }
  const left = () => w.props.items.filter((i) => !i.done).length;
  return { badge: () => `${left()}/${w.props.items.length}` };
}

// ---------- geri sayım ----------
function countdown(w, root) {
  const big = h("div", { class: "cd-big" });
  const sub = h("div", { class: "cd-sub" });
  const bar = h("div", { class: "cd-bar" }, h("i"));
  const pct = h("span", { class: "cd-pct" });
  root.append(big, sub);
  if (w.props.show_progress) root.append(h("div", { class: "cd-progress" }, bar, pct));
  const target = new Date(w.props.target);
  const start = new Date(w.props.start || w.createdAt || Date.now());
  const tick = () => {
    const ms = target - Date.now();
    if (ms <= 0) {
      big.textContent = "Süre doldu";
      sub.textContent = target.toLocaleString("tr-TR", { dateStyle: "long", timeStyle: "short" });
    } else {
      const d = Math.floor(ms / 864e5), hh = Math.floor(ms / 36e5) % 24, mm = Math.floor(ms / 6e4) % 60, ss = Math.floor(ms / 1e3) % 60;
      big.replaceChildren(
        ...[[d, "gün"], [hh, "sa"], [mm, "dk"], [ss, "sn"]].map(([n, u]) => h("span", { class: "cd-unit" }, h("b", { text: String(n).padStart(u === "gün" ? 1 : 2, "0") }), h("small", { text: u }))),
      );
      sub.textContent = target.toLocaleString("tr-TR", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
    }
    if (w.props.show_progress) {
      const total = target - start;
      const p = total > 0 ? Math.min(100, Math.max(0, ((Date.now() - start) / total) * 100)) : 100;
      bar.firstChild.style.width = `${p.toFixed(1)}%`;
      pct.textContent = `%${p.toFixed(0)} geçti`;
    }
  };
  tick();
  const id = setInterval(tick, 1000);
  return { cleanup: () => clearInterval(id) };
}

// ---------- bağlantılar ----------
function link(w, root) {
  root.append(h("ul", { class: "links" }, w.props.links.filter((l) => isSafeUrl(l.url)).map((l) =>
    h("li", {}, h("a", { href: l.url, target: "_blank", rel: "noopener noreferrer" },
      h("span", { class: "link-label", text: l.label }), h("span", { class: "link-host", text: new URL(l.url).hostname.replace(/^www\./, "") }))))));
}

// ---------- saat ----------
function clock(w, root) {
  const time = h("div", { class: "clock-time" });
  const date = h("div", { class: "clock-date" });
  root.append(time, date);
  const tz = w.props.timezone;
  const tick = () => {
    const now = new Date();
    time.textContent = now.toLocaleTimeString("tr-TR", { timeZone: tz, hour: "2-digit", minute: "2-digit", second: "2-digit" });
    date.textContent = `${w.props.city || tz} · ${now.toLocaleDateString("tr-TR", { timeZone: tz, weekday: "long", day: "numeric", month: "long" })}`;
  };
  tick();
  const id = setInterval(tick, 1000);
  return { cleanup: () => clearInterval(id) };
}

// ---------- hava durumu (Open-Meteo, anahtarsız) ----------
const WMO = [[0, "Açık"], [1, "Az bulutlu"], [2, "Parçalı bulutlu"], [3, "Kapalı"], [45, "Sisli"], [48, "Kırağılı sis"],
  [51, "Hafif çisenti"], [53, "Çisenti"], [55, "Yoğun çisenti"], [61, "Hafif yağmur"], [63, "Yağmur"], [65, "Kuvvetli yağmur"],
  [66, "Dondurucu yağmur"], [71, "Hafif kar"], [73, "Kar"], [75, "Yoğun kar"], [80, "Sağanak"], [81, "Sağanak"], [82, "Şiddetli sağanak"],
  [85, "Kar sağanağı"], [95, "Gök gürültülü fırtına"], [96, "Dolu ile fırtına"], [99, "Dolu ile fırtına"]];
const wmoText = (c) => (WMO.filter(([k]) => k <= c).pop() || [0, "—"])[1];
const weatherCache = new Map();

async function fetchWeather(city) {
  const hit = weatherCache.get(city);
  if (hit && Date.now() - hit.t < 10 * 60e3) return hit.v;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const g = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=tr&name=${encodeURIComponent(city)}`, { signal: ctrl.signal }).then((r) => r.json());
    const loc = g.results?.[0];
    if (!loc) throw new Error("notfound");
    const f = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`, { signal: ctrl.signal }).then((r) => r.json());
    const v = { name: loc.name, country: loc.country, temp: f.current.temperature_2m, code: f.current.weather_code,
      wind: f.current.wind_speed_10m, max: f.daily.temperature_2m_max[0], min: f.daily.temperature_2m_min[0] };
    weatherCache.set(city, { t: Date.now(), v });
    return v;
  } finally {
    clearTimeout(timer);
  }
}

function weather(w, root) {
  const box = h("div", { class: "wx" }, h("div", { class: "muted", text: "Hava durumu yükleniyor…" }));
  root.append(box);
  let alive = true;
  let retry = null;
  const load = () => fetchWeather(w.props.city).then((v) => {
    if (!alive) return;
    box.replaceChildren(
      h("div", { class: "wx-temp", text: `${Math.round(v.temp)}°` }),
      h("div", { class: "wx-desc", text: wmoText(v.code) }),
      h("div", { class: "wx-meta", text: `${v.name}${v.country ? ", " + v.country : ""} · en yüksek ${Math.round(v.max)}° / en düşük ${Math.round(v.min)}° · rüzgâr ${Math.round(v.wind)} km/sa` }),
    );
  }).catch((e) => {
    if (!alive) return;
    if (e.message !== "notfound") retry = setTimeout(load, 30e3);
    box.replaceChildren(h("div", { class: "wx-err", text: e.message === "notfound"
      ? `“${w.props.city}” bulunamadı. Kutuyu iyileştirip şehri düzeltin.`
      : "Hava durumu servisine ulaşılamadı; 30 sn sonra yeniden denenecek." }));
  });
  load();
  const id = setInterval(load, 10 * 60e3);
  return { cleanup: () => { alive = false; clearInterval(id); clearTimeout(retry); } };
}

// ---------- grafik (SVG) ----------
function chart(w, root) {
  const { labels, values, kind } = w.props;
  const W = 320, H = 160, pad = { l: 30, r: 8, t: 10, b: 26 };
  const max = Math.max(...values, 0), min = Math.min(...values, 0);
  const span = max - min || 1;
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - (v - min) / span);
  const step = (W - pad.l - pad.r) / values.length;
  const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img", "aria-label": `${w.title}: ${labels.map((l, i) => `${l} ${values[i]}`).join(", ")}` });
  s.append(svg("line", { x1: pad.l, x2: W - pad.r, y1: y(0), y2: y(0), class: "axis" }));
  [max, min].filter((v, i, a) => a.indexOf(v) === i).forEach((v) => {
    const t = svg("text", { x: pad.l - 4, y: y(v) + 4, "text-anchor": "end", class: "tick" });
    t.textContent = String(+v.toFixed(2));
    s.append(t);
  });
  if (kind === "line") {
    const pts = values.map((v, i) => `${pad.l + step * (i + 0.5)},${y(v)}`).join(" ");
    s.append(svg("polyline", { points: pts, class: "line" }));
    values.forEach((v, i) => s.append(svg("circle", { cx: pad.l + step * (i + 0.5), cy: y(v), r: 3.5, class: "dot" })));
  } else {
    values.forEach((v, i) => {
      const bw = Math.min(36, step * 0.62);
      s.append(svg("rect", { x: pad.l + step * (i + 0.5) - bw / 2, y: Math.min(y(v), y(0)), width: bw, height: Math.max(1, Math.abs(y(v) - y(0))), rx: 3, class: "bar" }));
    });
  }
  labels.forEach((l, i) => {
    const t = svg("text", { x: pad.l + step * (i + 0.5), y: H - 8, "text-anchor": "middle", class: "tick" });
    t.textContent = l;
    s.append(t);
  });
  root.append(s);
}

const RENDERERS = { note, todo, countdown, link, clock, weather, chart };

export function renderBody(widget, root, opts = {}) {
  root.replaceChildren();
  const fn = RENDERERS[widget.type];
  if (!fn) {
    root.append(h("div", { class: "wx-err", text: "Bu kutu türü çizilemiyor." }));
    return { cleanup() {} };
  }
  try {
    const r = fn(widget, root, opts) || {};
    return { cleanup: r.cleanup || (() => {}) };
  } catch {
    root.replaceChildren(h("div", { class: "wx-err", text: "Kutu çizilirken bir hata oldu." }));
    return { cleanup() {} };
  }
}

export { h };
