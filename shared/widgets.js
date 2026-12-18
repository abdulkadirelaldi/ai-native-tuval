// Kutu (widget) kataloğu ve doğrulayıcı — tarayıcı, sunucu ve testler AYNI dosyayı kullanır.
// LLM serbest HTML/JS üretmez: yalnızca bu katalogdaki bir türü seçip alanlarını doldurur.
// Şemaya uymayan çıktı reddedilir (Z9); geçen çıktı normalize edilip güvenli bileşenlerle çizilir.

export const TYPES = ["note", "todo", "countdown", "link", "clock", "weather", "chart"];

export const TYPE_LABELS = {
  note: "Not",
  todo: "Yapılacaklar",
  countdown: "Geri sayım",
  link: "Bağlantılar",
  clock: "Saat",
  weather: "Hava durumu",
  chart: "Grafik",
};

// Varsayılan boyutlar (ızgara birimi: w 1–4 → 3–12 sütun, h 1–3 → 2–6 satır)
export const DEFAULT_SIZE = {
  note: [2, 1], todo: [2, 2], countdown: [2, 1], link: [2, 1],
  clock: [1, 1], weather: [1, 1], chart: [2, 2],
};

const nullable = (t) => ({ type: [t, "null"] });
const nullableArr = (items) => ({ type: ["array", "null"], items });

// OpenRouter response_format için JSON şeması (strict: tüm alanlar zorunlu, ilgisizler null).
export const LLM_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["type", "title", "w", "h", "text", "items", "target", "show_progress",
    "timezone", "city", "links", "chart_kind", "labels", "values", "reason"],
  properties: {
    type: { type: "string", enum: [...TYPES, "unsupported"] },
    title: { type: "string" },
    w: { type: "integer", enum: [1, 2, 3, 4] },
    h: { type: "integer", enum: [1, 2, 3] },
    text: nullable("string"),
    items: nullableArr({ type: "string" }),
    target: nullable("string"),
    show_progress: nullable("boolean"),
    timezone: nullable("string"),
    city: nullable("string"),
    links: nullableArr({
      type: "object", additionalProperties: false, required: ["label", "url"],
      properties: { label: { type: "string" }, url: { type: "string" } },
    }),
    chart_kind: { type: ["string", "null"], enum: ["bar", "line", null] },
    labels: nullableArr({ type: "string" }),
    values: nullableArr({ type: "number" }),
    reason: nullable("string"),
  },
};

const MAX = { title: 60, text: 600, item: 120, items: 20, links: 8, points: 24 };

const str = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const clampInt = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);

export function isValidTimezone(tz) {
  if (typeof tz !== "string" || !tz) return false;
  try {
    new Intl.DateTimeFormat("tr-TR", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function isSafeUrl(u) {
  try {
    const url = new URL(u);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

// "2027-01-15T09:00" ya da tam ISO → geçerli tarih mi?
export function parseTarget(s) {
  if (typeof s !== "string") return null;
  const m = s.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return null;
  const [, y, mo, d, hh = "00", mm = "00"] = m;
  const iso = `${y}-${mo}-${d}T${hh}:${mm}`;
  const t = new Date(iso);
  if (Number.isNaN(t.getTime()) || +mo < 1 || +mo > 12 || +d < 1 || +d > 31) return null;
  return iso;
}

export class WidgetError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// Ham LLM/kural çıktısını doğrula + normalize et. Geçersizse WidgetError fırlatır.
export function normalize(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new WidgetError("bad_shape", "Model çıktısı bir JSON nesnesi değil.");
  }
  const type = raw.type;
  if (type === "unsupported") {
    throw new WidgetError("unsupported", str(raw.reason, 200) || "Bu istek kutu kataloğundaki hiçbir türe uymuyor.");
  }
  if (!TYPES.includes(type)) throw new WidgetError("bad_type", `Bilinmeyen kutu türü: ${String(type).slice(0, 30)}`);

  const [dw, dh] = DEFAULT_SIZE[type];
  const w = {
    type,
    title: str(raw.title, MAX.title) || TYPE_LABELS[type],
    w: clampInt(raw.w, 1, 4, dw),
    h: clampInt(raw.h, 1, 3, dh),
    props: {},
  };
  const p = w.props;

  switch (type) {
    case "note": {
      p.text = str(raw.text, MAX.text);
      if (!p.text) throw new WidgetError("missing_field", "Not kutusu için metin gelmedi.");
      break;
    }
    case "todo": {
      const items = Array.isArray(raw.items) ? raw.items : [];
      p.items = items
        .map((it) => (typeof it === "string" ? { text: str(it, MAX.item), done: false }
          : it && typeof it === "object" ? { text: str(it.text, MAX.item), done: !!it.done } : null))
        .filter((it) => it && it.text)
        .slice(0, MAX.items);
      break;  // boş liste geçerli: kullanıcı sonra madde ekler
    }
    case "countdown": {
      p.target = parseTarget(raw.target);
      if (!p.target) throw new WidgetError("missing_field", "Geri sayım için geçerli bir tarih gelmedi (YYYY-AA-GGTSS:DD).");
      p.show_progress = raw.show_progress === true;
      p.start = parseTarget(raw.start) || null;
      break;
    }
    case "link": {
      const links = Array.isArray(raw.links) ? raw.links : [];
      p.links = links
        .filter((l) => l && isSafeUrl(l.url))
        .map((l) => ({ label: str(l.label, 60) || new URL(l.url).hostname, url: new URL(l.url).href }))
        .slice(0, MAX.links);
      if (!p.links.length) throw new WidgetError("missing_field", "Geçerli bir http(s) bağlantısı gelmedi.");
      break;
    }
    case "clock": {
      p.timezone = isValidTimezone(raw.timezone) ? raw.timezone : "Europe/Istanbul";
      p.city = str(raw.city, 40) || null;
      break;
    }
    case "weather": {
      p.city = str(raw.city, 60);
      if (!p.city) throw new WidgetError("missing_field", "Hava durumu için şehir gelmedi.");
      break;
    }
    case "chart": {
      const labels = Array.isArray(raw.labels) ? raw.labels.map((l) => str(String(l ?? ""), 20)) : [];
      const values = Array.isArray(raw.values) ? raw.values.filter((v) => typeof v === "number" && Number.isFinite(v)) : [];
      const n = Math.min(labels.length, values.length, MAX.points);
      if (n < 1) throw new WidgetError("missing_field", "Grafik için etiket ve sayı gelmedi.");
      p.kind = raw.chart_kind === "line" ? "line" : "bar";
      p.labels = labels.slice(0, n);
      p.values = values.slice(0, n);
      break;
    }
  }
  return w;
}

// Tuvaldeki kutuyu LLM'e "mevcut durum" olarak göstermek için düz şemaya geri çevir.
export function toFlat(widget) {
  const p = widget.props || {};
  return {
    type: widget.type, title: widget.title, w: widget.w, h: widget.h,
    text: p.text ?? null,
    items: p.items ? p.items.map((i) => i.text) : null,
    target: p.target ?? null,
    show_progress: p.show_progress ?? null,
    timezone: p.timezone ?? null,
    city: p.city ?? null,
    links: p.links ?? null,
    chart_kind: p.kind ?? null,
    labels: p.labels ?? null,
    values: p.values ?? null,
    reason: null,
  };
}

// İyileştirmede yapılacakların işaret durumunu koru (aynı metin → aynı done).
export function mergeEdit(oldW, newW) {
  if (oldW?.type === "todo" && newW.type === "todo") {
    const done = new Map(oldW.props.items.map((i) => [i.text.toLocaleLowerCase("tr"), i.done]));
    newW.props.items = newW.props.items.map((i) => ({ ...i, done: done.get(i.text.toLocaleLowerCase("tr")) ?? i.done }));
  }
  if (oldW?.type === "countdown" && newW.type === "countdown" && !newW.props.start) {
    newW.props.start = oldW.props.start || null;
  }
  return newW;
}
