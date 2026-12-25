// Le stesse cose su WebKitGTK (motore parente di Safari, NON un iPhone): xvfb-run -a npm run telefono:webkit
// Un server locale fa da Pages e da GitHub: nei file serviti l'indirizzo di api.github.com diventa il suo.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { cartelle, REPO } from "./base.mjs";
import { creaGithub, statico, TESTATE, TOKEN } from "./finto-github.mjs";

const FOTO = process.env.FOTO; if (FOTO) mkdirSync(FOTO, { recursive: true });
const github = creaGithub(), attesa = (ms) => new Promise((f) => setTimeout(f, ms));
const server = createServer(async (q, r) => {
  const u = new URL(q.url, "http://x");
  if (u.pathname.startsWith("/finto/")) {
    if (q.method === "OPTIONS") { r.writeHead(204, TESTATE); return r.end(); }
    let corpo = ""; for await (const c of q) corpo += c;
    if (github.lento) await attesa(github.lento);
    const e = github.rispondi({ metodo: q.method, percorso: u.pathname.slice(6), token: (q.headers.authorization || "").replace("Bearer ", ""), corpo: corpo && JSON.parse(corpo) });
    if (!e) return q.socket.destroy();
    r.writeHead(e.stato, { ...TESTATE, ...e.testate, "content-type": "application/json" }); return r.end(JSON.stringify(e.json));
  }
  const f = statico(u.pathname, cartelle); if (!f) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": f.tipo }); r.end(f.testo.replaceAll("https://api.github.com", /html/.test(f.tipo) ? origine : `${origine}/finto`));
});
await new Promise((f) => server.listen(0, "127.0.0.1", f));
const origine = `http://127.0.0.1:${server.address().port}`, porta = 20000 + Math.floor(Math.random() * 20000);
const guida = spawn("WebKitWebDriver", [`--port=${porta}`], { stdio: "ignore" }); await attesa(800);
const wd = async (metodo, via, corpo) => { const r = await fetch(`http://127.0.0.1:${porta}${via}`, { method: metodo, ...(corpo ? { body: JSON.stringify(corpo) } : {}) }), j = await r.json(); if (j.value?.error) throw new Error(`${j.value.error}: ${j.value.message}`); return j.value; };
const esiti = [], ok = (nome, v) => { esiti.push(!!v); console.log(`${v ? "✓" : "✗"} ${nome}`); };
let S = "";
try {
  const s = await wd("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: process.env.MINIBROWSER || "/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser", args: ["--automation"] } } } });
  S = `/session/${s.sessionId}`; console.log(`${s.capabilities.browserName} ${s.capabilities.browserVersion}`);
  await wd("POST", `${S}/window/rect`, { width: 390, height: 800 });
  const js = (f, ...args) => wd("POST", `${S}/execute/sync`, { script: `return (${f}).apply(null, arguments)`, args }), vai = (u) => wd("POST", `${S}/url`, { url: u });
  const fino = async (che, f, ...a) => { for (let k = 0; k < 80; k++) { if (await js(f, ...a).catch(() => false)) return true; await attesa(100); } throw new Error(`attesa finita: ${che}`); };
  const tocca = async (q) => { const e = await wd("POST", `${S}/element`, { using: "css selector", value: q }); await wd("POST", `${S}/element/${Object.values(e)[0]}/click`, {}); };
  const scrivi = (q, t) => js((q, t) => { const e = document.querySelector(q); e.focus(); e.value = t; e.dispatchEvent(new Event("input", { bubbles: true })); }, q, t);
  const foto = async (n) => FOTO && writeFileSync(`${FOTO}/webkit-${n}.png`, Buffer.from(await wd("GET", `${S}/screenshot`), "base64"));
  const riquadro = async (si) => wd("POST", `${S}/frame`, { id: si ? await wd("POST", `${S}/element`, { using: "css selector", value: "iframe" }) : null });
  const piede = (r) => fino(r, (r) => new RegExp(r).test(document.querySelector("#stato").textContent), r), FILE = "00-inbox/ricetta-finta.md";

  await vai(`${origine}/2b-app/`); await fino("accesso", () => !document.querySelector("#accesso").hidden);
  await scrivi("#campo-repo", REPO); await scrivi("#campo-token", TOKEN.scaduto); await tocca("button[type=submit]"); await fino("errore", () => /non è più valido/.test(document.querySelector("#errore-accesso").textContent)); ok("token scaduto: lo dice", true);
  await scrivi("#campo-token", TOKEN.buono); await tocca("#campo-ricorda"); await tocca("button[type=submit]"); await fino("nota", () => !!document.querySelector(".nota h1")); ok("entra", true); await foto("nota");
  const base = github.repo["2b"][FILE]; await js((h) => { location.hash = h; }, "#/n/00-inbox%2Fricetta-finta.md"); await fino("ricetta", () => /Ricetta/.test(document.querySelector(".nota h1")?.textContent)); await tocca("#btn-modifica"); await scrivi("#editor", base.replace("Prima riga.", "Prima da WebKit è 🍪."));
  await js(() => { window.addEventListener("beforeunload", (e) => e.stopImmediatePropagation(), true); }); await vai("about:blank").catch(() => {}); await wd("POST", `${S}/alert/accept`, {}).catch(() => {}); await vai(`${origine}/2b-app/`); await fino("bozza", () => !!document.querySelector("#editor")?.value.includes("🍪")); ok("pagina chiusa a metà: il testo torna", true);
  github.altrove("2b", FILE, (t) => t.replace("Terza riga.", "Terza da altri.")); await tocca("#btn-salva"); await piede("^Salvato, insieme"); ok("due dispositivi: uniti", /🍪[^]*Terza da altri/.test(github.repo["2b"][FILE]));
  github.guasto = "assente"; await js(() => location.reload()); await fino("riprova", () => !document.querySelector("#accesso").hidden && !document.querySelector("#btn-riprova").hidden); ok("senza rete: l'accesso resta", true); github.guasto = ""; await tocca("#btn-riprova"); await fino("rientro", () => !!document.querySelector(".nota h1")); ok("riprova ed entra", true);
  await tocca("#btn-spazio"); await fino("3D", () => !!document.querySelector(".spazio-gl, .errore:not(#errore-accesso)")); await attesa(1500); const gl = await js(() => !!document.querySelector(".spazio-gl")); console.log(`  WebGL ${gl ? "presente" : "assente"}`);
  if (gl) { await foto("mappa"); ok("mappa nei bordi", await js(() => document.documentElement.scrollWidth <= innerWidth + 1)); ok("la mappa disegna senza errori", await js(() => { const g = document.querySelector(".spazio-gl").getContext("webgl"); return !g.isContextLost() && g.getError() === 0; }));
    const q = await js(() => { const r = document.querySelector(".spazio-gl").getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }); let si = false; for (const [x, y] of [[0.32, 0.42], [0.35, 0.36], [0.3, 0.48]]) if (!si) { await wd("POST", `${S}/actions`, { actions: [{ type: "pointer", id: "m", parameters: { pointerType: "mouse" }, actions: [{ type: "pointerMove", duration: 0, x: Math.round(q[0] + q[2] * x), y: Math.round(q[1] + q[3] * y) }, { type: "pointerDown", button: 0 }, { type: "pointerUp", button: 0 }] }] }); await attesa(1200); si = await js(() => /Cielo/.test(document.querySelector("#mp-briciole").textContent)); } ok("un tocco entra in una sfera", si); await foto("dentro"); }
  await tocca("#btn-grafo"); await fino("2D", () => !!document.querySelector("#grafo-contenitore canvas")); ok("grafo classico", true);
  await tocca("#btn-supervisione"); await fino("riquadro", () => !!document.querySelector("iframe")?.contentWindow.document.querySelector("#scena canvas")); ok("supervisione con il token dell'app", true); await attesa(900); await foto("supervisione");
  const dentro = (h) => js((h) => { document.querySelector("iframe").contentWindow.location.hash = h; }, h); await dentro("#/p/orto/comando"); await riquadro(true); await fino("scheda", () => !!document.querySelector("#ind-output")); await scrivi("#ind-output", "Da WebKit"); github.altrove("supervisione", "progetti/orto.md", (t) => t.replace("1. Contare i semi", "1. Contare i semi\n2. Cosa di altri")); await tocca("#salva"); await fino("salvata", () => /Salvato su GitHub/.test(document.querySelector("#avviso").textContent)); ok("scheda salvata e unita", /Da WebKit/.test(github.repo.supervisione["progetti/orto.md"]) && /Cosa di altri/.test(github.repo.supervisione["progetti/orto.md"])); await foto("scheda");
  await js(() => { location.hash = "#/piano"; }); await fino("piano", () => !!document.querySelector(".striscia")); const g = JSON.parse(github.repo.supervisione["piano.json"]).voci[0].g;
  await js((g) => { if (!document.querySelector(`.striscia [data-g="${g}"]`)) document.querySelector('[aria-label="Settimana dopo"]').click(); document.querySelector(`.striscia [data-g="${g}"]`).click(); document.querySelector("#lv-v1").click(); }, g); await tocca("#vs-domani"); await foto("piano"); await js(() => !!document.querySelector("[data-a=chiudivoce]").click()); await js(() => { document.querySelector("#avviso").innerHTML = ""; }); await tocca("#salvapiano"); await fino("piano salvato", () => /Piano salvato/.test(document.querySelector("#avviso").textContent)); ok("piano: spostato di un giorno", JSON.parse(github.repo.supervisione["piano.json"]).voci.find((v) => v.id === "v1").g > g);
  await js(() => { history.back(); }); await fino("indietro", () => !!document.querySelector("#ind-output")); ok("indietro dentro il riquadro", true);
} catch (e) { if (FOTO) writeFileSync(`${FOTO}/webkit-FERMO.png`, Buffer.from(await wd("GET", `${S}/screenshot`), "base64")); console.log("  la pagina dice:", await wd("POST", `${S}/execute/sync`, { script: "return document.body.innerText.slice(0, 600) + (document.querySelector('iframe') ? ' | riquadro: ' + document.querySelector('iframe').contentWindow.location.href + ' ' + document.querySelector('iframe').contentWindow.document.body?.innerText.slice(0, 300) : '')", args: [] }).catch(() => "")); ok(`si è fermato: ${e.message} ${e.stack.match(/webkit\.mjs:\d+:\d+/) || ""}`, false); } finally {
  if (S) await wd("DELETE", S).catch(() => {}); guida.kill(); server.close(); server.closeAllConnections();
}
console.log(`${esiti.filter(Boolean).length} controlli superati su ${esiti.length}`);
process.exit(esiti.every(Boolean) ? 0 : 1);
