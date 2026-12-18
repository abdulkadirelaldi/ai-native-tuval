// Kural tabanlı yedek ayrıştırıcı — LLM erişilemezse (anahtar yok, 429, zaman aşımı, bozuk çıktı)
// sık niyetleri yine de kutuya çevirir. Tamamen deterministik; golden testlerin çevrimdışı tabanıdır.
// Çıktısı LLM ile aynı düz şemadadır ve aynı normalize() kapısından geçer.

const MONTHS = ["ocak", "şubat", "mart", "nisan", "mayıs", "haziran", "temmuz", "ağustos", "eylül", "ekim", "kasım", "aralık"];
const DAYS = ["pazar", "pazartesi", "salı", "çarşamba", "perşembe", "cuma", "cumartesi"];

// Şehir → IANA saat dilimi (saat kutusu için küçük sözlük)
export const CITY_TZ = {
  "istanbul": "Europe/Istanbul", "ankara": "Europe/Istanbul", "samsun": "Europe/Istanbul", "izmir": "Europe/Istanbul",
  "londra": "Europe/London", "london": "Europe/London", "paris": "Europe/Paris", "berlin": "Europe/Berlin",
  "amsterdam": "Europe/Amsterdam", "dublin": "Europe/Dublin", "madrid": "Europe/Madrid", "roma": "Europe/Rome",
  "moskova": "Europe/Moscow", "new york": "America/New_York", "newyork": "America/New_York",
  "san francisco": "America/Los_Angeles", "los angeles": "America/Los_Angeles", "chicago": "America/Chicago",
  "tokyo": "Asia/Tokyo", "dubai": "Asia/Dubai", "pekin": "Asia/Shanghai", "seul": "Asia/Seoul",
  "sidney": "Australia/Sydney", "sydney": "Australia/Sydney", "bakü": "Asia/Baku", "tahran": "Asia/Tehran",
};

const pad = (n) => String(n).padStart(2, "0");
const lower = (s) => s.toLocaleLowerCase("tr");
const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const cap = (s) => s.charAt(0).toLocaleUpperCase("tr") + s.slice(1);

// Türkçe tarih ifadesini "YYYY-AA-GGTSS:DD" yap. now: Date (yerel saat).
export function parseTurkishDate(text, now = new Date()) {
  const t = lower(text);
  const time = t.match(/(?:saat\s*)?(\d{1,2})[:.](\d{2})(?!\d)/);
  const hh = time ? +time[1] : 9;
  const mm = time ? +time[2] : 0;

  let m = t.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return fmt(new Date(+m[1], +m[2] - 1, +m[3], hh, mm));

  m = t.match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/);
  if (m) return fmt(new Date(+m[3], +m[2] - 1, +m[1], hh, mm));

  m = t.match(new RegExp(`(\\d{1,2})\\s+(${MONTHS.join("|")})(?:\\s+(\\d{4}))?`));
  if (m) {
    const mon = MONTHS.indexOf(m[2]);
    let y = m[3] ? +m[3] : now.getFullYear();
    let d = new Date(y, mon, +m[1], hh, mm);
    if (!m[3] && d < now) d = new Date(y + 1, mon, +m[1], hh, mm);
    return fmt(d);
  }

  if (/\byarın\b/.test(t)) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, hh, mm);
    return fmt(d);
  }
  m = t.match(/(\d+)\s*(gün|hafta|ay)\s*sonra/);
  if (m) {
    const n = +m[1];
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm);
    if (m[2] === "gün") d.setDate(d.getDate() + n);
    if (m[2] === "hafta") d.setDate(d.getDate() + 7 * n);
    if (m[2] === "ay") d.setMonth(d.getMonth() + n);
    return fmt(d);
  }
  // en uzun gün adını önce dene (pazartesi ⊃ pazar)
  const day = [...DAYS].sort((a, b) => b.length - a.length).find((dn) => new RegExp(`(^|\\s)${dn}`).test(t));
  if (day) {
    const target = DAYS.indexOf(day);
    let diff = (target - now.getDay() + 7) % 7;
    if (diff === 0) diff = 7;
    return fmt(new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff, hh, mm));
  }
  return null;
}

function findCity(t) {
  const keys = Object.keys(CITY_TZ).sort((a, b) => b.length - a.length);
  for (const k of keys) {
    // "istanbul", "istanbul'da", "londra'nın" gibi ekleri tolere et
    if (new RegExp(`(^|[^a-zçğıöşü])${k}(?=$|[^a-zçğıöşü]|'|’)`).test(t)) return k;
  }
  const m = t.match(/([a-zçğıöşü]+)(?:'|’)?(?:da|de|ta|te|nın|nin|un|ün|ın|in)?\s+(?:için\s+)?hava/);
  return m ? m[1] : null;
}

function splitItems(s) {
  return s.split(/,|;|\n|\bve\b/).map((x) => x.trim()).filter(Boolean);
}

const base = { text: null, items: null, target: null, show_progress: null, timezone: null, city: null,
  links: null, chart_kind: null, labels: null, values: null, reason: null };

// Niyet metni → düz şema nesnesi ya da null (anlaşılmadı).
export function parseIntent(text, now = new Date()) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  const t = lower(raw);

  // Geri sayım
  if (/geri\s*say|countdown|kaç gün kald|ne kadar kald/.test(t)) {
    const target = parseTurkishDate(t, now);
    if (!target) return null;
    const exam = t.match(/([a-zçğıöşü0-9]+)\s+sınav/);
    const title = exam ? `${cap(exam[1])} sınavı` : "Geri sayım";
    return { ...base, type: "countdown", title, w: 2, h: 1, target, show_progress: /ilerleme|progress|çubu/.test(t) };
  }

  // Hava durumu
  if (/hava\s*(durumu)?|sıcaklık|weather/.test(t)) {
    const city = findCity(t);
    if (!city) return null;
    return { ...base, type: "weather", title: `${cap(city)} hava durumu`, w: 1, h: 1, city: cap(city) };
  }

  // Saat
  if (/\bsaat(i|ini)?\b|dünya saati|clock|saat kaç/.test(t) && !/\d{1,2}[:.]\d{2}/.test(t)) {
    const city = findCity(t);
    const tz = city ? CITY_TZ[city] : "Europe/Istanbul";
    if (city && !tz) return null;
    return { ...base, type: "clock", title: city ? `${cap(city)} saati` : "Saat", w: 1, h: 1,
      timezone: tz, city: city ? cap(city) : "İstanbul" };
  }

  // Bağlantılar
  const urls = raw.match(/https?:\/\/[^\s,]+/g);
  if (urls || /bağlantı|link|kısayol/.test(t)) {
    if (!urls) return null;
    return { ...base, type: "link", title: "Bağlantılar", w: 2, h: 1,
      links: urls.map((u) => ({ label: new URL(u).hostname.replace(/^www\./, ""), url: u })) };
  }

  // Grafik: "grafik: pzt 3, salı 5, çar 2"
  if (/grafik|chart|çizelge/.test(t)) {
    const pairs = [...raw.matchAll(/([A-Za-zÇĞİÖŞÜçğıöşü0-9.]+)\s*[:=]?\s*(-?\d+(?:[.,]\d+)?)/g)]
      .filter((m) => !/grafik|chart/i.test(m[1]));
    if (!pairs.length) return null;
    return { ...base, type: "chart", title: "Grafik", w: 2, h: 2, chart_kind: /çizgi|line/.test(t) ? "line" : "bar",
      labels: pairs.map((m) => m[1]), values: pairs.map((m) => +m[2].replace(",", ".")) };
  }

  // Yapılacaklar
  if (/yapılacak|todo|görev|liste/.test(t)) {
    const after = raw.split(/[:：]/).slice(1).join(":");
    return { ...base, type: "todo", title: /bugün/.test(t) ? "Bugünkü yapılacaklar" : "Yapılacaklar", w: 2, h: 2,
      items: after ? splitItems(after) : [] };
  }

  // Not
  const note = raw.match(/^(?:not|not al|hatırlatma|şunu not et)\s*[:：-]?\s*(.+)$/i);
  if (note) return { ...base, type: "note", title: "Not", w: 2, h: 1, text: note[1].trim() };

  return null;
}

// İyileştirme için küçük kural seti (LLM düşerse): mevcut düz kutu + istek → güncel düz kutu ya da null.
export function editIntent(text, current) {
  if (!current) return null;
  const t = lower(String(text || ""));
  const out = { ...current };
  let changed = false;

  const title = String(text).match(/başlı(?:ğı|k)\s*(?:nı|ı)?\s*[:"“']?\s*(.+?)["”']?\s*(?:yap|olsun|değiştir)\b/i);
  if (title) { out.title = title[1].trim(); changed = true; }

  if (/büyüt|genişlet|daha büyük/.test(t)) { out.w = Math.min(4, (out.w || 1) + 1); out.h = Math.min(3, (out.h || 1) + 1); changed = true; }
  if (/küçült|daralt|daha küçük/.test(t)) { out.w = Math.max(1, (out.w || 1) - 1); out.h = Math.max(1, (out.h || 1) - 1); changed = true; }

  if (current.type === "countdown") {
    if (/ilerleme|progress|çubu/.test(t)) { out.show_progress = !/kaldır|gizle|sil/.test(t); changed = true; }
    const d = parseTurkishDate(t);
    if (d && /tarih|saat|ertele|değiştir|güncelle|olarak/.test(t)) { out.target = d; changed = true; }
  }
  if (current.type === "todo") {
    const add = String(text).match(/(?:ekle|ekleyin)\s*[:：]?\s*(.+)$/i) || String(text).match(/^(.+?)\s+(?:maddesini|maddelerini)?\s*ekle/i);
    if (add) {
      const items = splitItems(add[1].replace(/maddes(i|ini)|maddeleri(ni)?/gi, ""));
      out.items = [...(current.items || []), ...items];
      changed = true;
    }
  }
  if (current.type === "chart" && /çizgi|line/.test(t)) { out.chart_kind = "line"; changed = true; }
  if (current.type === "chart" && /sütun|çubuk|bar/.test(t)) { out.chart_kind = "bar"; changed = true; }
  return changed ? out : null;
}
