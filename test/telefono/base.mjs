// Attrezzi comuni: telefoni simulati, GitHub finto, dita.
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { creaGithub, statico, TESTATE, TOKEN } from "./finto-github.mjs";

const richiedi = createRequire(import.meta.url);
let pw; try { pw = richiedi("playwright"); } catch { pw = richiedi(`${execSync("npm root -g").toString().trim()}/playwright`); }
export const { chromium, devices } = pw;
export const ORIGINE = "https://pietrofabbri.github.io", APP = `${ORIGINE}/2b-app/`, REPO = "pietrofabbri/2b", CHIAVE = "2b-app:accesso";
export const cartelle = { app: new URL("../../src/", import.meta.url), pannello: pathToFileURL(`${resolve(process.env.PANNELLO || new URL("../../../pannello", import.meta.url).pathname)}/`) };
const android = devices["Pixel 7"];
export const TELEFONI = {
  iphone: { ...devices["iPhone 13"], defaultBrowserType: undefined },
  piccolo: { ...devices["iPhone SE"], defaultBrowserType: undefined }, // 320 px
  android: { ...android, defaultBrowserType: undefined },
  // l'APK: una WebView, senza finestre nuove né dialoghi
  apk: { ...android, defaultBrowserType: undefined, userAgent: android.userAgent.replace("Chrome/", "Version/4.0 Chrome/").replace(/\) Apple/, "; wv) Apple") },
};
export async function telefono(b, nome, { accesso = TOKEN.buono, ricorda = true, rotta = "", github = creaGithub(), opz = {}, senzaWebGL = false, caratteriFermi = false } = {}) {
  const cx = await b.newContext({ ...TELEFONI[nome], locale: "it-IT", timezoneId: "Europe/Rome", ...opz }), errori = [], fuori = [];
  await cx.route("**/*", async (r) => {
    const q = r.request(), u = new URL(q.url());
    if (u.host === "api.github.com") {
      if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: TESTATE });
      if (github.lento) await new Promise((f) => setTimeout(f, github.lento));
      const e = github.rispondi({ metodo: q.method(), percorso: u.pathname, token: (q.headers().authorization || "").replace("Bearer ", ""), corpo: q.method() === "PUT" ? q.postDataJSON() : null });
      return (e ? r.fulfill({ status: e.stato, headers: { ...TESTATE, ...e.testate }, json: e.json }) : r.abort("internetdisconnected")).catch(() => {});
    }
    const f = u.origin === ORIGINE && statico(u.pathname, cartelle);
    if (f) return r.fulfill({ contentType: f.tipo, body: f.testo });
    if (/fonts\.g/.test(u.host)) { if (caratteriFermi) await new Promise((f) => setTimeout(f, 20000)); return r.abort().catch(() => {}); }
    fuori.push(q.url());
    return u.origin === ORIGINE ? r.fulfill({ status: 404, body: "" }) : r.abort();
  });
  if (accesso) await cx.addInitScript(([k, repo, token, ricorda]) => { if (location.origin === "null" || sessionStorage.__pronto) return; sessionStorage.__pronto = 1; (ricorda ? localStorage : sessionStorage).setItem(k, JSON.stringify({ repo, token })); }, [CHIAVE, REPO, accesso, ricorda]);
  if (nome === "apk") await cx.addInitScript(() => { window.open = () => null; window.confirm = () => false; window.alert = () => {}; window.prompt = () => null; });
  if (senzaWebGL) await cx.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; });
  const p = await cx.newPage(); p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => errori.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errori.push(m.text()); });
  await p.goto(APP + rotta);
  const cdp = await cx.newCDPSession(p);
  const tocchi = (tipo, punti) => cdp.send("Input.dispatchTouchEvent", { type: tipo, touchPoints: punti.map(([x, y], id) => ({ x, y, id })) });
  return {
    p, cx, github, errori, fuori, cdp,
    testo: (s) => p.locator(s).first().innerText(),
    piede: () => p.locator("#stato").innerText(),
    attendiPiede: (r) => p.waitForFunction((x) => new RegExp(x, "i").test(document.querySelector("#stato").textContent), r.source),
    largo: () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    tocca: async (x, y) => { await tocchi("touchStart", [[x, y]]); await tocchi("touchEnd", []); },
    trascina: async (da, a, passi = 10) => { await tocchi("touchStart", [da]); for (let i = 1; i <= passi; i++) await tocchi("touchMove", [[da[0] + ((a[0] - da[0]) * i) / passi, da[1] + ((a[1] - da[1]) * i) / passi]]); await tocchi("touchEnd", []); },
    pizzica: async ([x, y], da, a, passi = 12) => { const d = (r) => [[x - r, y], [x + r, y]]; await tocchi("touchStart", d(da)); for (let i = 1; i <= passi; i++) { await tocchi("touchMove", d(da + ((a - da) * i) / passi)); await p.waitForTimeout(16); } await tocchi("touchEnd", []); },
  };
}
export { creaGithub, TOKEN };
