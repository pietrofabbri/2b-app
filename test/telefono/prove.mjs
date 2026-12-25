// Prove sul telefono simulato (Chromium), con un GitHub finto e dati inventati: npm run telefono
// Serve Playwright e la repo `pannello` accanto a questa (o PANNELLO=percorso). FOTO=cartella salva le schermate. SOLO=parola sceglie gli scenari.
import { mkdirSync } from "node:fs";
import { chromium, telefono, creaGithub, TOKEN, APP, CHIAVE } from "./base.mjs";

const FOTO = process.env.FOTO, SOLO = process.env.SOLO, scenari = [], esiti = [];
if (FOTO) mkdirSync(FOTO, { recursive: true });
const scenario = (nome, su, f) => su.forEach((t) => scenari.push([`${nome} · ${t}`, t, f]));
const TUTTI = ["iphone", "piccolo", "android", "apk"];
const nota = "#/n/00-inbox%2Fricetta-finta.md", FILE = "00-inbox/ricetta-finta.md";
const indietro = (p) => p.evaluate(() => { history.back(); }); // anche quando la pagina che cambia è quella nel riquadro
const ultima = (g, r = "2b", p = FILE) => g.repo[r][p];

scenario("accesso con token giusto, poi ricarica", TUTTI, async ({ apri, ok, foto }) => {
  const t = await apri({ accesso: null }), { p } = t;
  await p.waitForSelector("#accesso:not([hidden])"); await foto(t, "accesso");
  ok("accesso nei bordi", await t.largo());
  await p.fill("#campo-token", "ciao"); await p.tap("button[type=submit]"); ok("testo che non è un token: lo dice", /Non sembra un token/.test(await t.testo("#errore-accesso")));
  await p.fill("#campo-token", TOKEN.buono); await p.tap("#campo-ricorda"); await p.tap("button[type=submit]");
  await p.waitForSelector(".nota h1"); ok("si apre la nota iniziale", /Inizia qui/.test(await t.testo(".nota h1")));
  await p.reload(); await p.waitForSelector(".nota h1"); ok("dopo la ricarica è ancora dentro", true);
  ok("il token non è nell'indirizzo", !p.url().includes("github_pat"));
  await p.tap("#btn-esci"); await p.waitForSelector("#accesso:not([hidden])"); ok("Esci dimentica tutto", await p.evaluate(() => !localStorage.length && !Object.keys(sessionStorage).some((k) => k.startsWith("2b"))));
});
scenario("accesso rifiutato", ["iphone", "apk"], async ({ apri, ok }) => {
  const t = await apri({ accesso: null }), { p } = t, prova = async (tok, repo) => { await p.fill("#campo-token", tok); if (repo) await p.fill("#campo-repo", repo); await p.tap("button[type=submit]"); await p.waitForFunction(() => !/^(Controllo…)?$/.test(document.querySelector("#errore-accesso").textContent)); return t.testo("#errore-accesso"); };
  ok("scaduto: dice di rifarlo", /non è più valido.*nuovo/i.test(await prova(TOKEN.scaduto)));
  ok("repo che il token non vede: dice che cosa fare", /Edit/.test(await prova(TOKEN.buono, "pietrofabbri/altra")) && await p.inputValue("#campo-repo") === "pietrofabbri/altra");
  t.github.guasto = "limite"; ok("troppe richieste: dice quando riprovare", /pausa.*dopo le \d/.test(await prova(TOKEN.buono, "pietrofabbri/2b")));
  t.github.guasto = "assente"; ok("rete assente", /connessione/.test(await prova(TOKEN.buono)));
  t.github.guasto = ""; await p.fill("#campo-token", TOKEN.buono); await p.tap("button[type=submit]"); await p.waitForSelector(".nota h1"); ok("poi entra", true);
});
scenario("apro senza rete: l'accesso salvato resta", ["iphone", "apk"], async ({ apri, ok, foto }) => {
  for (const guasto of ["assente", "limite", "limite2", "500"]) {
    const github = creaGithub(); github.guasto = guasto;
    const t = await apri({ github }), { p } = t; await p.waitForSelector("#btn-riprova:not([hidden])"); if (guasto === "assente") await foto(t, "senza-rete");
    ok(`${guasto}: l'accesso non si perde`, await p.evaluate((k) => !!localStorage.getItem(k), CHIAVE)); ok(`${guasto}: lo spiega`, /connessione|pausa|problema/.test(await t.testo("#errore-accesso")));
    github.guasto = ""; await p.tap("#btn-riprova"); await p.waitForSelector(".nota h1"); ok(`${guasto}: riprova ed entra`, true); await t.cx.close();
  }
});
scenario("token scaduto mentre scrivo", TUTTI, async ({ apri, ok }) => {
  const github = creaGithub(), t = await apri({ rotta: nota, github }), { p } = t; await p.tap("#btn-modifica"); await p.fill("#editor", "testo prezioso");
  const vero = github.rispondi; github.rispondi = () => ({ stato: 401, json: { message: "Bad credentials" } });
  await p.tap("#btn-salva"); await p.waitForSelector("#accesso:not([hidden])"); github.rispondi = vero;
  await p.fill("#campo-token", TOKEN.buono); await p.tap("button[type=submit]"); await p.waitForSelector("#editor"); ok("rientrato, il testo c'è ancora", await p.inputValue("#editor") === "testo prezioso");
  await p.tap("#btn-salva"); await t.attendiPiede(/^Salvato/); ok("salvato", ultima(github) === "testo prezioso");
});
scenario("scrivere una nota", TUTTI, async ({ apri, ok, foto }) => {
  const github = creaGithub(), t = await apri({ rotta: nota, github }), { p } = t;
  await p.tap("#btn-modifica"); ok("campo da 16 px: iPhone non ingrandisce", await p.$eval("#editor", (e) => parseFloat(getComputedStyle(e).fontSize)) >= 16); await foto(t, "scrivo");
  await p.fill("#editor", "# Ricetta\n\nperò è così 🍪\n"); await p.reload(); await p.waitForSelector("#editor"); ok("ricarica a metà: il testo torna", (await p.inputValue("#editor")).includes("🍪"));
  github.lento = 700; await p.tap("#btn-salva"); await p.tap("#btn-salva", { force: true }).catch(() => {}); ok("mentre salva non si scrive a vuoto", await p.$eval("#editor", (e) => e.readOnly));
  await t.attendiPiede(/^Salvato/); github.lento = 0; ok("un solo salvataggio", github.scritture.length === 1 && ultima(github).includes("🍪"));
  await p.reload(); await p.waitForSelector(".nota h1"); ok("dopo il salvataggio niente bozza", !(await p.$("#editor")));
  await p.tap("#btn-nuova"); await p.fill("#campo-titolo", "Ricetta finta"); await p.tap("#form-nuova button"); await p.waitForSelector("#editor"); await p.tap("#btn-salva"); await t.attendiPiede(/^Salvato/); ok("nome già usato: non copre l'altra", ultima(github, "2b", "00-inbox/ricetta-finta-2.md") && ultima(github).includes("🍪"));
  await p.tap("#btn-oggi"); await p.waitForSelector("#editor"); await p.tap("#btn-annulla"); await p.waitForSelector(".nota h1"); ok("annullo la nota di oggi", github.scritture.length === 2);
  await p.tap("#btn-spazio"); await p.waitForSelector(".spazio-gl"); await p.tap("#btn-nuova"); await p.waitForSelector("#campo-titolo"); await p.tap("#btn-spazio"); await p.waitForSelector(".spazio-gl"); ok("da Nuova si torna al 3D", true);
});
scenario("non riesco a salvare", ["iphone", "apk"], async ({ apri, ok }) => {
  const github = creaGithub(), t = await apri({ rotta: nota, github }), { p } = t; await p.tap("#btn-modifica"); await p.fill("#editor", "resta qui");
  for (const [g, r] of [["assente", /Non salvato.*connessione/], ["limite", /Non salvato.*pausa/], ["500", /Non salvato.*502/]]) { github.guasto = g; await p.tap("#btn-salva"); await t.attendiPiede(r); ok(`${g}: testo intatto`, await p.inputValue("#editor") === "resta qui"); }
  github.guasto = ""; github.perdiRisposta = true; await p.tap("#btn-salva"); await t.attendiPiede(/Non salvato/); await p.tap("#btn-salva"); await t.attendiPiede(/^Salvato/); ok("risposta persa: al secondo tentativo riconosce che c'era già", github.scritture.length === 1);
  const u = await apri({ accesso: TOKEN.soloLettura, rotta: nota }); await u.p.tap("#btn-modifica"); await u.p.fill("#editor", "x"); await u.p.tap("#btn-salva"); await u.attendiPiede(/Contents deve essere Read and write/); ok("token di sola lettura: dice che cosa cambiare", await u.p.inputValue("#editor") === "x");
});
scenario("due telefoni scrivono la stessa nota", ["iphone", "apk"], async ({ apri, ok, foto }) => {
  const github = creaGithub(), a = await apri({ rotta: nota, github }), b = await apri({ rotta: nota, github }), base = ultima(github);
  for (const t of [a, b]) await t.p.tap("#btn-modifica");
  await a.p.fill("#editor", base.replace("Prima riga.", "Prima riga di A.")); await b.p.fill("#editor", base.replace("Terza riga.", "Terza riga di B."));
  await a.p.tap("#btn-salva"); await a.attendiPiede(/^Salvato/); await b.p.tap("#btn-salva"); await b.attendiPiede(/^Salvato, insieme/); ok("punti diversi: uniti da soli", /riga di A[^]*riga di B/.test(ultima(github)));
  await a.p.reload(); await a.p.waitForSelector("#btn-modifica"); for (const t of [a, b]) await t.p.tap("#btn-modifica"); const b2 = ultima(github);
  await a.p.fill("#editor", b2.replace("Seconda riga.", "Seconda di A.")); await b.p.fill("#editor", b2.replace("Seconda riga.", "Seconda di B."));
  await a.p.tap("#btn-salva"); await a.attendiPiede(/^Salvato/); await b.p.tap("#btn-salva"); await b.attendiPiede(/Non ancora salvato/); await foto(b, "conflitto"); const v = await b.p.inputValue("#editor");
  ok("stesso punto: si vedono tutte e due", v.includes("Seconda di A.") && v.includes("Seconda di B.")); ok("intanto su GitHub resta quella di A", ultima(github).includes("Seconda di A."));
  await b.p.reload(); await b.p.waitForSelector("#editor"); ok("la scelta sopravvive a una ricarica", (await b.p.inputValue("#editor")).includes(">>>>>>> scritto altrove"));
  await b.p.fill("#editor", v.replace(/<<<<<<<.*\n|=======\n|>>>>>>>.*\n/g, "")); await b.p.tap("#btn-salva"); await b.attendiPiede(/^Salvato/); ok("sistemata e salvata", /di B\.\nSeconda di A\./.test(ultima(github)));
  await a.p.tap("#btn-oggi"); await b.p.tap("#btn-oggi"); for (const [t, x] of [[a, "da A"], [b, "da B"]]) { await t.p.waitForSelector("#editor"); await t.p.fill("#editor", `${await t.p.inputValue("#editor")}\n${x}\n`); }
  await a.p.tap("#btn-salva"); await a.attendiPiede(/^Salvato/); await b.p.tap("#btn-salva"); await b.attendiPiede(/Non ancora salvato/); ok("nota di oggi creata da due telefoni: niente coperto", /da B[^]*da A/.test(await b.p.inputValue("#editor")));
  await b.p.tap("#btn-annulla"); await b.p.evaluate((h) => { location.hash = h; }, nota); await b.p.tap("#btn-modifica"); await b.p.fill("#editor", "ancora mio"); github.altrove("2b", FILE, () => null); await b.p.tap("#btn-salva"); await b.attendiPiede(/^Salvato/); ok("nota cancellata altrove: la mia si ricrea", ultima(github) === "ancora mio");
});
scenario("tasto indietro", ["android", "apk", "iphone"], async ({ apri, ok }) => {
  const t = await apri(), { p } = t, sup = p.frameLocator("iframe");
  await p.tap("a.wikilink >> nth=0"); await p.waitForFunction(() => /Ricetta/.test(document.querySelector(".nota h1")?.textContent));
  await p.tap("#btn-spazio"); await p.waitForSelector(".spazio-gl"); await p.tap("#btn-supervisione"); await sup.locator("#scena canvas").waitFor();
  await sup.locator("nav [data-luogo=piano]").tap(); await sup.locator("#piano .striscia").waitFor(); await indietro(p); await sup.locator("#scena canvas").waitFor(); ok("indietro dentro la supervisione", true);
  await indietro(p); await p.waitForSelector(".spazio-gl"); await indietro(p); await p.waitForFunction(() => /Ricetta/.test(document.querySelector(".nota h1")?.textContent)); await indietro(p); await p.waitForFunction(() => /Inizia/.test(document.querySelector(".nota h1")?.textContent)); ok("indietro fino all'inizio", true);
  await p.goForward(); await p.waitForFunction(() => /Ricetta/.test(document.querySelector(".nota h1")?.textContent)); await p.tap("#btn-modifica"); await p.fill("#editor", "a metà"); await indietro(p); await t.attendiPiede(/modifiche non salvate/); await indietro(p); await p.waitForTimeout(200);
  ok("indietro mentre scrivo, due volte: il testo resta", await p.inputValue("#editor") === "a metà" && p.url().endsWith(nota)); await p.tap("#btn-annulla"); await indietro(p); await p.waitForFunction(() => /Inizia/.test(document.querySelector(".nota h1")?.textContent)); ok("poi indietro funziona", true);
});
scenario("rete lenta e risposte in ritardo", ["android"], async ({ apri, ok }) => {
  const t = await apri({ rotta: nota }), { p, github } = t; await p.waitForSelector(".nota h1"); github.lento = 600;
  await p.evaluate(() => { location.hash = "#/n/inizia-qui.md"; }); await p.waitForTimeout(50); github.lento = 0; await p.evaluate(() => { location.hash = "#/n/10-progetti%2Farea-0%2Ftappe%2Fnota-0.md"; }); await p.waitForTimeout(1000); ok("vince l'ultima nota aperta", /inventata 0/.test(await t.testo(".nota h1")));
  github.lento = 600; await p.evaluate(() => { location.hash = "#/n/inizia-qui.md"; }); await p.waitForTimeout(50); await p.tap("#btn-modifica"); await p.fill("#editor", "scrivo intanto"); await p.waitForTimeout(1000); ok("la nota in arrivo non cancella ciò che scrivo", await p.inputValue("#editor") === "scrivo intanto"); await p.tap("#btn-annulla");
  github.lento = 0; await p.fill("#campo-cerca", "pagina inventata 1"); await p.press("#campo-cerca", "Enter"); await p.waitForSelector(".risultati li"); ok("cerca", (await p.$$(".risultati li")).length > 3 && await t.largo());
  await p.fill("#campo-cerca", "nota inventata 0"); await p.press("#campo-cerca", "Enter"); await p.waitForFunction(() => /nota inventata 0/.test(document.querySelector(".nota h1")?.textContent)); await p.tap('.risultati a[href*="nota-0.md"]'); await p.waitForSelector("#btn-modifica"); await indietro(p); await p.waitForSelector(".risultati li"); await p.tap('.risultati a[href*="nota-0.md"]'); await p.waitForSelector("#btn-modifica"); ok("dal risultato alla nota, anche la seconda volta", true);
  github.guasto = "assente"; await p.evaluate(() => { location.hash = "#/n/inizia-qui.md"; }); await p.waitForSelector("#btn-ricarica"); ok("nota non raggiungibile: lo dice", /connessione/.test(await t.testo("#vista"))); github.guasto = ""; await p.tap("#btn-ricarica"); await p.waitForSelector(".nota h1"); ok("riprova", true);
});
scenario("mappa 3D con le dita", TUTTI, async ({ apri, ok, foto }) => {
  const t = await apri({ rotta: "#/spazio" }), { p } = t; await p.waitForSelector(".spazio-gl"); await p.waitForTimeout(1200); await foto(t, "mappa");
  const scatto = () => p.locator(".spazio-gl").evaluate(() => new Promise((f) => requestAnimationFrame(() => f(document.querySelector(".spazio-etichette").toDataURL())))), r = () => p.locator(".spazio-gl").boundingBox();
  let q = await r(); const cx = q.x + q.width / 2, cy = q.y + q.height / 2, prima = await scatto(); await t.trascina([cx, cy], [cx + 70, cy + 20]); await p.waitForTimeout(150); ok("un dito ruota", await scatto() !== prima); ok("ruotando non si entra da nessuna parte", await p.locator("#mp-su").count() === 0);
  await p.reload(); await p.waitForSelector(".spazio-gl"); await p.waitForTimeout(1200); q = await r();
  // il centro della sfera «Cielo» si trova toccando dove sta il suo nome: si prova a griglia
  const luogo = () => t.testo("#mp-briciole"); let entrato = false;
  for (const fy of [0.45, 0.35, 0.55]) for (const fx of [0.3, 0.4]) if (!entrato) { await t.tocca(q.x + q.width * fx, q.y + q.height * fy); await p.waitForTimeout(150); entrato = /Cielo/.test(await luogo()); }
  ok("un tocco entra in una sfera", entrato); await p.waitForTimeout(1200); await foto(t, "dentro"); ok("il pulsante Su c'è", await p.locator("#mp-su").isVisible());
  q = await r(); const c = [q.x + q.width * 0.5, q.y + q.height * 0.5]; await t.pizzica(c, 90, 20); await p.waitForTimeout(1200); if (/Cielo/.test(await luogo())) { await t.pizzica(c, 90, 20); await p.waitForTimeout(1200); } ok("due dita che si chiudono: si torna su", !/Cielo/.test(await luogo()));
  await p.waitForTimeout(500); const b = [q.x + q.width * 0.32, q.y + q.height * 0.42]; await t.pizzica(b, 15, 110); await p.waitForTimeout(1000); if (!/Cielo/.test(await luogo())) { await t.pizzica(b, 15, 110); await p.waitForTimeout(1000); } ok(`due dita che si aprono: si entra (${(await luogo()).replace(/\n/g, " ")})`, /Cielo/.test(await luogo())); await p.waitForTimeout(600);
  await p.tap(".mappa-figli button >> nth=0"); await p.waitForTimeout(1300); ok("dall'elenco si entra", await p.locator(".mappa-figli button").count() + await p.locator("#mp-luogo [data-doc]").count() > 0); const cartella = p.locator(".mappa-figli button"); if (await cartella.count()) { await cartella.first().tap(); await p.waitForTimeout(1300); } await foto(t, "documenti");
  q = await r(); let scelto = false; for (let k = 0; k < 60 && !scelto; k++) { const a = k * 2.4, s = 8 + k * 2.3; await t.tocca(q.x + q.width / 2 + Math.cos(a) * s, q.y + q.height * 0.5 + Math.sin(a) * s); await p.waitForTimeout(25); scelto = await p.locator("#mp-scheda").isVisible(); } ok("un tocco su un nodo ne apre la scheda", scelto); await foto(t, "nodo");
  if (scelto) ok("chi tocca un nodo vede di quale si tratta senza scorrere", await p.locator("#mp-scelto strong").evaluate((e) => { const a = e.getBoundingClientRect(), v = document.querySelector("#vista").getBoundingClientRect(); return a.top >= v.top - 1 && a.top < v.bottom - 20; }));
  await p.fill("#mp-testo", "nota inventata 5"); await p.tap('#mp-trovati button:has-text("Nota inventata 5 ")'); await p.waitForTimeout(1200); await p.tap('#mp-scheda [data-fai="apri"]'); await p.waitForSelector("#btn-modifica"); ok("Apri porta alla nota", /inventata 5/.test(await t.testo(".nota h1"))); await indietro(p); await p.waitForSelector(".spazio-gl"); ok("tornando la mappa è dov'era", await p.locator("#mp-su").count() === 1);
  await p.tap("[data-modo=tutto]"); await p.waitForTimeout(1500); ok("Tutto insieme", await p.locator("#sp-conta").count() === 1 && await t.largo()); await p.tap('[data-domanda="2"]'); await p.waitForTimeout(1300); await foto(t, "insieme");
});
scenario("senza WebGL", ["iphone", "apk"], async ({ apri, ok, foto }) => {
  const t = await apri({ rotta: "#/spazio", senzaWebGL: true }), { p } = t; await p.waitForSelector(".errore >> visible=true"); await foto(t, "senza-webgl"); ok("lo dice e offre il grafo classico", /WebGL/.test(await t.testo("#vista"))); await p.tap('#vista a[href="#/grafo"]'); await p.waitForSelector("#grafo-contenitore canvas"); ok("il grafo classico si apre", true);
  await p.tap("#btn-supervisione"); await p.frameLocator("iframe").locator("#scena canvas").waitFor(); ok("la supervisione disegna lo stesso", true);
});
scenario("WebGL che si perde e torna", ["android"], async ({ apri, ok }) => {
  const t = await apri({ rotta: "#/spazio" }), { p } = t; await p.waitForSelector(".spazio-gl"); await p.waitForTimeout(1000);
  await p.evaluate(() => { const e = document.querySelector(".spazio-gl").getContext("webgl").getExtension("WEBGL_lose_context"); e.loseContext(); setTimeout(() => e.restoreContext(), 200); }); await p.waitForTimeout(800); ok("si ridisegna da sola", await p.evaluate(() => { const c = document.querySelector(".spazio-gl"), gl = c.getContext("webgl"); return !gl.isContextLost() && gl.getError() === 0; }));
  for (let k = 0; k < 20; k++) { await p.evaluate(() => { location.hash = "#/n/inizia-qui.md"; }); await p.waitForSelector(".nota h1"); await p.evaluate(() => { location.hash = "#/spazio"; }); await p.waitForSelector(".spazio-gl"); } await p.waitForTimeout(600); ok("aperta venti volte: funziona ancora", await p.evaluate(() => !document.querySelector(".spazio-gl").getContext("webgl").isContextLost()));
});
scenario("grafo classico col dito", ["iphone"], async ({ apri, ok, foto }) => {
  const t = await apri({ rotta: "#/grafo" }), { p } = t; await p.waitForSelector("#grafo-contenitore canvas"); await p.waitForTimeout(1500); const q = await p.locator("#grafo-contenitore canvas").boundingBox(); let si = false;
  for (let k = 0; k < 80 && !si; k++) { const a = k * 2.4, s = k * 2; await t.tocca(q.x + q.width / 2 + Math.cos(a) * s, q.y + q.height / 2 + Math.sin(a) * s); await p.waitForTimeout(15); si = await p.locator("#grafo-info").isVisible(); } ok("un tocco sceglie un nodo", si); await t.pizzica([q.x + q.width / 2, q.y + q.height / 2], 20, 90); await foto(t, "classico"); ok("comandi di sempre", await p.locator(".grafo-legenda input[data-tipo]").count() === 4);
});
scenario("supervisione: chi la vede", TUTTI, async ({ apri, ok, foto }) => {
  const s = await apri({ accesso: TOKEN.soloNote, rotta: "#/supervisione" }); await s.p.waitForSelector("#sup-riprova"); await foto(s, "guida"); ok("token senza la repo: i passi da fare", /Edit[^]*supervisione[^]*Read and write/.test(await s.testo("#vista"))); ok("guida nei bordi", await s.largo());
  const g = creaGithub(), t = await apri({ github: g }); await t.p.waitForSelector(".nota h1"); g.guasto = "limite"; await t.p.tap("#btn-supervisione"); await t.p.waitForSelector("#sup-riprova"); ok("troppe richieste: non dà la colpa al token", /pausa/.test(await t.testo("#vista"))); g.guasto = "assente"; await t.p.tap("#sup-riprova"); await t.p.waitForFunction(() => /connessione/.test(document.querySelector("#vista").textContent)); g.guasto = ""; await t.p.tap("#sup-riprova"); await t.p.frameLocator("iframe").locator("#scena canvas").waitFor(); ok("riprova: si apre", true); await foto(t, "supervisione");
  const u = await apri({ ricorda: false, rotta: "#/supervisione" }); await u.p.frameLocator("iframe").locator("#scena canvas").waitFor(); ok("anche senza Ricordami", true);
});
scenario("supervisione: Google Fonts non risponde", ["android"], async ({ apri, ok }) => { const t = await apri({ rotta: "#/supervisione", caratteriFermi: true }); await t.p.frameLocator("iframe").locator("#scena canvas").waitFor(); ok("si apre lo stesso", true); });
const dentro = async (apri, opz = {}) => { const t = await apri({ rotta: "#/supervisione", ...opz }), f = t.p.frameLocator("iframe"); await f.locator("#scena canvas").waitFor(); return { ...t, f, va: (h) => t.p.evaluate((x) => { document.querySelector("iframe").contentWindow.location.hash = x; }, h), avviso: (r) => f.locator("#avviso").filter({ hasText: r }).waitFor(), premi: async (s) => { await f.locator("#avviso").evaluate((e) => { e.innerHTML = ""; }); await f.locator(s).tap(); } }; };
scenario("supervisione: scrivere una scheda", TUTTI, async ({ apri, ok, foto }) => {
  const github = creaGithub(), t = await dentro(apri, { github }), { f, p } = t, S = () => github.repo.supervisione["progetti/orto.md"]; await t.va("#/p/orto/comando"); await f.locator("#ind-output").fill("Un cesto di sassi"); await foto(t, "scheda");
  ok("campi da 16 px", await f.locator("#ind-output").evaluate((e) => parseFloat(getComputedStyle(e).fontSize)) >= 16); ok("nei bordi", await f.locator("html").evaluate((e) => e.scrollWidth <= innerWidth + 1));
  await p.tap("#btn-spazio"); await p.waitForSelector(".spazio-gl"); await p.tap("#btn-supervisione"); await f.locator("#ind-output").waitFor(); ok("esco e torno: la modifica c'è", await f.locator("#ind-output").inputValue() === "Un cesto di sassi");
  github.guasto = "assente"; await t.premi("#salva"); await t.avviso(/Non salvato/); github.guasto = "limite"; await t.premi("#salva"); await t.avviso(/pausa|troppe richieste/); github.guasto = "";
  github.prima = () => github.altrove("supervisione", "progetti/orto.md", (x) => x.replace("- **Manca:** la seconda parte.", "- **Manca:** scritto da Claude.")); await t.premi("#salva"); await t.avviso(/Salvato su GitHub/); ok("unito con ciò che ha scritto Claude", /Un cesto di sassi/.test(S()) && /scritto da Claude/.test(S()));
  // mentre salva con la rete lenta si continua a scrivere
  await f.locator("#ind-note").fill("prima"); github.lento = 700; await t.premi("#salva"); await f.locator("#ind-output").fill("scritto durante il salvataggio"); await t.avviso(/Salvato su GitHub/); github.lento = 0; await p.waitForTimeout(200); ok("ciò che scrivo durante il salvataggio resta", await f.locator("#ind-output").inputValue() === "scritto durante il salvataggio" && await f.locator("#salva").isEnabled()); await t.premi("#salva"); await p.waitForTimeout(400); ok("e si salva dopo", /scritto durante/.test(S()) && /prima/.test(S()));
});
scenario("supervisione: due telefoni sulla stessa scheda", ["iphone", "apk"], async ({ apri, ok, foto }) => {
  const github = creaGithub(), a = await dentro(apri, { github }), b = await dentro(apri, { github }), S = () => github.repo.supervisione["progetti/orto.md"]; for (const t of [a, b]) await t.va("#/p/orto/comando");
  await a.f.locator("#ind-output").fill("output di A"); await b.f.locator("#ind-note").fill("note di B"); await a.premi("#salva"); await a.avviso(/Salvato/); await b.premi("#salva"); await b.avviso(/Salvato|Quali tieni/); ok("campi diversi: uniti senza chiedere", /output di A/.test(S()) && /note di B/.test(S()));
  await a.va("#/piano"); await a.p.reload(); await a.f.locator("#scena canvas, #piano, #ind-output").first().waitFor(); await a.va("#/p/orto/comando");
  for (const [t, x] of [[a, "cosa di A"], [b, "cosa di B"]]) { await t.f.locator("#piu-prossime").tap(); await t.f.locator("[id^=prossime-]").last().fill(x); await t.premi("#salva"); await t.avviso(/Salvato|Quali tieni/); await t.p.waitForTimeout(200); } ok("una prossima cosa ciascuno: ci sono tutte e due", /cosa di A/.test(S()) && /cosa di B/.test(S()));
  await a.p.reload(); await a.f.locator("#ind-output, #scena canvas").first().waitFor(); await a.va("#/p/orto/comando"); await a.f.locator("#ind-output").fill("scelta di A"); await b.f.locator("#ind-output").fill("scelta di B"); await a.premi("#salva"); await a.avviso(/Salvato/); await b.premi("#salva"); await b.avviso(/Quali tieni/); await foto(b, "quali-tieni"); ok("stesso campo: chiede", /scelta di A/.test(S())); await b.f.locator("[data-a=tieni]").tap(); await b.avviso(/Salvato/); ok("tengo la mia", /scelta di B/.test(S()));
  await a.p.reload(); await a.f.locator("#ind-output, #scena canvas").first().waitFor(); await a.va("#/p/orto/comando"); await a.f.locator("#ind-output").fill("ultima di A"); await a.f.locator("#ind-note").fill("altre note di A"); await b.f.locator("#ind-output").fill("ultima di B"); await b.premi("#salva"); await b.avviso(/Salvato/); await a.premi("#salva"); await a.avviso(/Quali tieni/); await a.f.locator("[data-a=scarta]").tap(); await a.avviso(/Salvato/); ok("tengo quella su GitHub: le altre mie modifiche restano", /ultima di B/.test(S()) && /altre note di A/.test(S()));
});
scenario("supervisione: piano col tocco", TUTTI, async ({ apri, ok, foto }) => {
  const github = creaGithub(), t = await dentro(apri, { github }), { f, p } = t, piano = () => JSON.parse(github.repo.supervisione["piano.json"]), v0 = piano().voci; await t.va("#/piano"); await f.locator(".striscia").waitFor(); await foto(t, "piano");
  const apriGiorno = async (g) => { if (!(await f.locator(`.striscia [data-g="${g}"]`).count())) await f.locator('[aria-label="Settimana dopo"]').tap(); await f.locator(`.striscia [data-g="${g}"]`).tap(); };
  await apriGiorno(v0[0].g); await f.locator("#lv-v1").tap(); await f.locator("#modulo").waitFor(); await foto(t, "modulo"); ok("il modulo sta nello schermo", await f.locator("#modulo").evaluate((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0; }));
  await f.locator("#vs-domani").tap(); const dopo = new Date(Date.parse(v0[0].g) + 864e5).toISOString().slice(0, 10); ok("un tocco lo sposta al giorno dopo", await f.locator("#mv-g").inputValue() === dopo); await f.locator("#mv-c-mac").tap(); await f.locator("[data-a=chiudivoce]").tap();
  await p.tap("#btn-grafo"); await p.waitForSelector("#grafo-contenitore canvas"); await p.tap("#btn-supervisione"); await f.locator("#salvapiano").waitFor(); ok("esco senza salvare e torno: sono sul piano e lo spostamento c'è", true);
  github.prima = () => github.altrove("supervisione", "piano.json", (x) => { const j = JSON.parse(x); j.voci[1].s = "fatto"; j.voci.push({ id: "c9", g: dopo, c: "browser", p: "biscotti", t: "di Claude", s: "da fare" }); return JSON.stringify(j); }); github.lento = 300; await t.premi("#salvapiano"); await apriGiorno(dopo); await f.locator(`[id="ag-${dopo}-browser"]`).tap(); await f.locator("#mv-t").fill("aggiunto durante il salvataggio"); await t.avviso(/Piano salvato/); github.lento = 0; await p.waitForTimeout(300);
  const x = piano().voci; ok("spostato, unito con Claude", x.find((v) => v.id === "v1").g === dopo && x.find((v) => v.id === "v1").c === "mac" && x.find((v) => v.id === "v2").s === "fatto" && x.some((v) => v.id === "c9")); if (await f.locator("#salvapiano").count()) { await t.premi("#salvapiano"); await p.waitForTimeout(500); } ok("ciò che aggiungo durante il salvataggio non si perde", piano().voci.some((v) => /durante/.test(v.t)));
});
scenario("supervisione: mappa e salita col dito", ["iphone", "android"], async ({ apri, ok, foto }) => {
  const t = await dentro(apri), { f, p } = t; await p.waitForTimeout(900); const q = await f.locator("#scena canvas").boundingBox(), c = await f.locator("html").evaluate(() => __scena.punto("aquiloni")); await t.tocca(q.x + c[0], q.y + c[1]); await f.locator("#scelta").filter({ hasText: "Aquiloni" }).waitFor(); ok("tocco una torre", true); await t.trascina([q.x + 100, q.y + 200], [q.x + 220, q.y + 200]); await p.waitForTimeout(300); await foto(t, "torri"); await t.va("#/p/aquiloni"); await f.locator("#p-road summary >> nth=0").tap(); await f.locator("#dec-0").tap(); await f.locator("#d-0-prima").tap(); ok("decido su un passo", await f.locator("#d-0-prima").getAttribute("aria-pressed") === "true"); await foto(t, "salita");
});
scenario("rotazione", TUTTI, async ({ apri, ok, foto }) => {
  const t = await apri({ rotta: "#/spazio" }), { p } = t; await p.waitForSelector(".spazio-gl"); const v = p.viewportSize(), gira = (w, h) => p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(900); await gira(v.height, v.width); await p.waitForTimeout(500); await foto(t, "sdraiato");
  ok("sdraiato: la tela segue lo schermo", await p.evaluate(() => { const c = document.querySelector(".spazio-gl"), k = Math.min(2, devicePixelRatio); return Math.abs(c.width - c.clientWidth * k) < 2 && Math.abs(c.height - c.clientHeight * k) < 2; }) && await t.largo()); await p.evaluate((h) => { location.hash = h; }, nota); await p.tap("#btn-modifica"); await p.fill("#editor", "girando"); await gira(v.width, v.height); ok("girando mentre scrivo il testo resta", await p.inputValue("#editor") === "girando"); await foto(t, "girato");
});
scenario("supervisione: sdraiato, sola lettura, doppio tocco", ["piccolo", "iphone", "apk"], async ({ apri, ok, foto }) => {
  const github = creaGithub(), t = await dentro(apri, { github, accesso: TOKEN.soloLettura }), { p, f } = t, v = p.viewportSize(); await t.va("#/p/orto/comando"); await f.locator("#ind-note").fill("resta"); await t.premi("#salva"); await t.avviso(/Read and write/); ok("token di sola lettura: dice che cosa cambiare e tiene il testo", await f.locator("#ind-note").inputValue() === "resta");
  await p.setViewportSize({ width: v.height, height: v.width }); await t.va("#/piano"); const g = JSON.parse(github.repo.supervisione["piano.json"]).voci[0].g; if (!(await f.locator(`.striscia [data-g="${g}"]`).count())) await f.locator('[aria-label="Settimana dopo"]').tap(); if (await f.locator(".striscia").isVisible()) await f.locator(`.striscia [data-g="${g}"]`).tap(); await f.locator("#lv-v1").tap(); await foto(t, "sdraiato-piano");
  ok("sdraiato: il modulo si vede e si usa", await f.locator("#modulo").evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.height > 90; })); await f.locator("#avviso").tap().catch(() => {}); await foto(t, "sdraiato-modulo"); await f.locator("#vs-domani").tap(); await f.locator("#vs-domani").tap(); ok("due tocchi, due giorni", Date.parse(await f.locator("#mv-g").inputValue()) - Date.parse(g) === 2 * 864e5);
  const u = await dentro(apri), S = u.github.repo.supervisione; await u.va("#/p/orto/comando"); await u.f.locator("#ind-note").fill("una volta"); await u.f.locator("#salva").dblclick(); await u.avviso(/Salvato/); await u.p.waitForTimeout(300); ok("doppio tocco su Salva: un commit solo", u.github.scritture.length === 1 && /una volta/.test(S["progetti/orto.md"]));
});
scenario("tema scuro e testo grande", ["piccolo", "iphone", "android"], async ({ apri, ok, foto }) => {
  const t = await apri({ opz: { colorScheme: "dark" } }), { p, cdp } = t; await p.waitForSelector(".nota h1");
  // testo grande come WebView e Chrome Android: ingrandisce il testo, non la pagina
  await p.evaluate(() => { document.documentElement.style.webkitTextSizeAdjust = "130%"; }); await cdp.send("Emulation.setDeviceMetricsOverride", { width: Math.round(p.viewportSize().width / 1.3), height: Math.round(p.viewportSize().height / 1.3), deviceScaleFactor: 2, mobile: true });
  for (const [h, s] of [["#/", ".nota h1"], ["#/spazio", ".spazio-gl"], ["#/supervisione", "iframe"]]) { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForSelector(s); await p.waitForTimeout(700); await foto(t, `grande${h.replace(/\W/g, "")}`); ok(`${h}: niente fuori dai bordi`, await t.largo()); const tagliati = await p.evaluate(() => [...document.querySelectorAll("button,a.marchio")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1) && !e.closest(".spazio-domande,.nota table"); }).map((e) => e.textContent)); ok(`${h}: pulsanti tutti raggiungibili ${tagliati}`, !tagliati.length); }
  const f = p.frameLocator("iframe"); await f.locator("#scena canvas").waitFor(); for (const h of ["#/", "#/piano", "#/te", "#/claude", "#/nuovo", "#/elenco", "#/p/orto", "#/p/orto/comando", "#/p/orto/storia", "#/p/orto/scheda"]) { await p.evaluate((x) => { document.querySelector("iframe").contentWindow.location.hash = x; }, h); await p.waitForTimeout(150); ok(`pannello ${h}: nei bordi`, await f.locator("html").evaluate((e) => e.scrollWidth <= innerWidth + 1)); }
});
scenario("nessuna notizia esce", ["android"], async ({ apri, ok }) => { const t = await apri(); await t.p.waitForSelector(".nota h1"); ok("nessuna richiesta ad altri", !t.fuori.length); });

const b = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] }), inizio = Date.now();
const scelti = scenari.filter(([n]) => !SOLO || n.includes(SOLO)); let prossimo = 0;
async function lavora() {
  while (prossimo < scelti.length) {
    const [nome, tel, f] = scelti[prossimo++], aperti = [], righe = [], ok = (che, v) => { esiti.push(!!v); if (!v) righe.push(`  ✗ ${che}`); };
    const apri = async (o) => { const t = await telefono(b, tel, o); aperti.push(t); return t; }, foto = async (t, n) => FOTO && t.p.screenshot({ path: `${FOTO}/${n}-${tel}.png` });
    try { await f({ apri, ok, foto }); } catch (e) { ok(`si è fermato: ${e.message.split("\n").slice(0, 4).join(" | ")} ${e.stack.match(/prove\.mjs:\d+:\d+/) || ""}`, false); if (FOTO && aperti[0]) await aperti.at(-1).p.screenshot({ path: `${FOTO}/FERMO-${nome.replace(/\W+/g, "-")}.png` }).catch(() => {}); }
    for (const t of aperti) { if (t.errori.length) ok(`errori JavaScript: ${t.errori.slice(0, 2)}`, false); await t.cx.close(); }
    console.log(`${righe.length ? "✗" : "✓"} ${nome}`); righe.forEach((r) => console.log(r));
  }
}
await Promise.all([lavora(), lavora(), lavora()]);
await b.close();
console.log(`${esiti.filter(Boolean).length} controlli superati su ${esiti.length}, ${scelti.length} scenari, ${Math.round((Date.now() - inizio) / 1000)} s`);
process.exit(esiti.every(Boolean) ? 0 : 1);
