// Basit yerel oturum (Z1) + kalıcılık (Z7). Kullanıcı adı + PIN; PIN tuzlu SHA-256 ile saklanır.
// Her kullanıcının tuvali ayrı anahtarda: tuval:canvas:<kullanıcı>. Başka kullanıcının tuvali yüklenmez.
// Not: Sunucu tarafı kimlik doğrulama değildir; aynı tarayıcıdaki kullanıcıları birbirinden ayırır (ödevde izin verilen seçenek).

const USERS = "tuval:users";
const SESSION = "tuval:session";
const canvasKey = (u) => `tuval:canvas:${u}`;

function read(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
}
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const normalizeUser = (u) => String(u || "").trim().toLocaleLowerCase("tr").replace(/\s+/g, "-").slice(0, 32);

// → { ok, user, created } | { ok:false, message }
export async function login(username, pin) {
  const user = normalizeUser(username);
  if (!/^[a-z0-9çğıöşü._-]{2,32}$/.test(user)) return { ok: false, message: "Kullanıcı adı 2–32 karakter olmalı (harf, rakam, . _ -)." };
  if (!/^\S{4,64}$/.test(String(pin || ""))) return { ok: false, message: "PIN en az 4 karakter olmalı." };
  const users = read(USERS, {});
  if (users[user]) {
    const hash = await sha256(`${users[user].salt}:${pin}`);
    if (hash !== users[user].hash) return { ok: false, message: "PIN yanlış." };
    write(SESSION, { user, at: Date.now() });
    return { ok: true, user, created: false };
  }
  const salt = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, "0")).join("");
  users[user] = { salt, hash: await sha256(`${salt}:${pin}`), createdAt: Date.now() };
  if (!write(USERS, users)) return { ok: false, message: "Tarayıcı depolaması kapalı; giriş kaydedilemedi." };
  write(SESSION, { user, at: Date.now() });
  return { ok: true, user, created: true };
}

export function currentUser() {
  const s = read(SESSION, null);
  const users = read(USERS, {});
  return s && users[s.user] ? s.user : null;
}

export function logout() {
  try { localStorage.removeItem(SESSION); } catch { /* yok say */ }
}

const LAYOUT_VERSION = 2;  // ızgara birimi değişirse eski konumlar atılır, kutular yeniden yerleşir

export function loadCanvas(user) {
  const c = read(canvasKey(user), null);
  if (!c || !Array.isArray(c.widgets)) return { version: LAYOUT_VERSION, widgets: [] };
  if (c.version !== LAYOUT_VERSION) c.widgets.forEach((w) => delete w.layout);
  return c;
}

export function saveCanvas(user, canvas) {
  return write(canvasKey(user), { version: LAYOUT_VERSION, savedAt: Date.now(), widgets: canvas.widgets });
}
