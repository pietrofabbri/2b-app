// Server statico minimo per provare l'app in locale: node scripts/serve.mjs [cartella] [porta]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
const radice = process.argv[2] || "src";
const porta = Number(process.argv[3] || 8080);
const tipi = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".json": "application/json" };
createServer(async (req, res) => {
  const percorso = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
  const file = join(radice, percorso.endsWith("/") ? percorso + "index.html" : percorso);
  try {
    res.writeHead(200, { "Content-Type": tipi[extname(file)] || "application/octet-stream" });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404); res.end("non trovato");
  }
}).listen(porta, () => console.log(`http://localhost:${porta}/`));
