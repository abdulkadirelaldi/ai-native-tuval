// Yerel geliştirme sunucusu: statik dosyalar + /api/widget (Vercel handler'ının aynısı). Kullanım: node tools/dev.mjs
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { readFileSync, existsSync } from "node:fs";
import { extname, join, normalize as norm } from "node:path";
import handler from "../api/widget.js";

const root = new URL("..", import.meta.url).pathname;
if (existsSync(join(root, ".env"))) {
  for (const line of readFileSync(join(root, ".env"), "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const port = Number(process.env.PORT || 5173);

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/api/widget") {
    let body = "";
    for await (const c of req) body += c;
    try { req.body = JSON.parse(body || "{}"); } catch { req.body = {}; }
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (o) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(o)); };
    return handler(req, res);
  }
  const p = norm(join(root, url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname)));
  if (!p.startsWith(root) || p.includes("/.")) { res.statusCode = 404; return res.end(); }
  try {
    const data = await readFile(p);
    res.setHeader("Content-Type", TYPES[extname(p)] || "application/octet-stream");
    res.end(data);
  } catch { res.statusCode = 404; res.end("yok"); }
}).listen(port, () => console.log(`http://localhost:${port}`));
