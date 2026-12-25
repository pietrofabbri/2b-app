// Finto api.github.com con dati inventati, nel formato vero. Serve alle prove sul telefono simulato: non parla con nessuno.
import { readFileSync } from "node:fs";

export const TOKEN = { buono: `github_pat_${"buono".repeat(5)}`, soloNote: `github_pat_${"note1".repeat(5)}`, soloLettura: `github_pat_${"legge".repeat(5)}`, scaduto: `github_pat_${"scade".repeat(5)}` };
const PROPRIETARIO = "pietrofabbri"; // solo il nome pubblico già usato dall'indirizzo delle pagine
const b64 = (s) => Buffer.from(s).toString("base64").replace(/(.{60})/g, "$1\n");
const giorno = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

function grafoInventato() {
  const repo = ["2b", "orto", "biscotti", "aquiloni", "mongolfiere"], temi = ["pioggia", "farina", "vento", "carta", "colla", "legno", "semi", "forno", "nuvole", "spago"];
  const nodi = [], archi = [], riga = [];
  repo.forEach((r) => nodi.push({ id: `repo:${r}`, l: r, t: "repo", r, c: null, s: `Repo inventata ${r}`, u: `https://github.com/${PROPRIETARIO}/${r}`, p: null, g: 60, st: null }));
  temi.forEach((t) => nodi.push({ id: `c:${t}`, l: t, t: "concetto", r: null, c: "tema", s: "", u: null, p: `_grafo/concetti/${t}.md`, g: 30, st: null }));
  for (let i = 0; i < 260; i++) {
    const r = repo[i % 5], p = r === "2b" ? `10-progetti/area-${i % 3}/tappe/nota-${i}.md` : `docs/parte-${i % 4}/pagina-${i}.md`, nota = r === "2b";
    nodi.push({ id: `doc:${r}/${p}`, l: `${nota ? "Nota" : "Pagina"} inventata ${i} sulla ${temi[i % 10]}`, t: nota ? "nota" : "documento", r, c: null, s: `Sintesi finta numero ${i}.`, u: `https://github.com/${PROPRIETARIO}/${r}/blob/main/${p}`, p: null, g: 3, st: i % 3 ? null : ["In corso", "Concluso", "superata"][i % 9 / 3], ...(nota ? { d: giorno(-i) } : {}) });
    const k = nodi.length - 1;
    archi.push([i % 5, k, "contiene", 1], [k, 5 + (i % 10), "tag", 1], [k, 5 + ((i * 7) % 10), "menziona", 0.5]);
    if (i > 5) archi.push([k, k - 5, "link", 2]);
    riga.push(JSON.stringify({ k: "file", r, p, t: nodi[k].l, st: null, c: [temi[i % 10]], s: nodi[k].s, u: nodi[k].u }));
  }
  return { grafo: JSON.stringify({ versione: 3, nodi, archi, hub: [] }), indice: `${riga.join("\n")}\n` };
}

function note() {
  const { grafo, indice } = grafoInventato(), o = {
    "inizia-qui.md": "---\ncreato: 2026-01-01\ntipo: nota\n---\n\n# Inizia qui\n\nVai alla [[ricetta-finta]] o alla [[nota-che-non-esiste]].\n\n| a | b |\n|---|---|\n| una parola lunghissimissimissimissimissima | https://example.com/un/indirizzo/molto/lungo/che/non/va/a/capo |\n",
    "00-inbox/ricetta-finta.md": "---\ncreato: 2026-01-02\ntags: [farina]\n---\n\n# Ricetta finta\n\nPrima riga.\n\nSeconda riga.\n\nTerza riga.\n",
    "_config/ambiti.json": JSON.stringify({ nomi: {}, ambiti: [{ nome: "Casa", descrizione: "Tutto inventato.", progetti: [{ nome: "Orto", contiene: ["orto"] }, { nome: "Biscotti", contiene: ["biscotti"] }] }, { nome: "Cielo", progetti: [{ nome: "Aquiloni", contiene: ["aquiloni"] }, { nome: "Mongolfiere", contiene: ["mongolfiere"] }] }] }),
    "_grafo/grafo.json": grafo, "_grafo/indice.jsonl": indice,
  };
  for (let i = 0; i < 260; i += 5) o[`10-progetti/area-${i % 3}/tappe/nota-${i}.md`] = `# Nota inventata ${i}\n\nTesto finto.\n`;
  return o;
}

function supervisione() {
  const scheda = (t, prossima) => `---\ntitolo: ${t}\npriorita: media\ndelega: su-branch\nsessioni_settimana: 2\nscadenza: \nstato_aggiornato: ${giorno(-2)}\n---\n\n# ${t}\n\n## Descrizione\n\n<!-- La scrive Claude. -->\n\n**Cos'è:** un progetto inventato.\n\n## Stato dell'arte\n\n- **Funziona:** la prima parte.\n- **Manca:** la seconda parte.\n\n## Roadmap\n\n1. **Primo passo**: comprare la colla.\n   - Scegliere la marca\n   - Provarla sul legno\n2. **Secondo passo**: volare.\n\n## Indicazioni\n\n<!-- Le scrive Pietro dalla pagina: Claude le segue e non le modifica. -->\n\n### Prossime cose\n\n1. ${prossima}\n\n## Obiettivi\n\n### Parte uno\n\n*Output atteso:* un oggetto finito.\n\n- [ ] Prima voce\n- [ ] Pietro: scegliere il colore\n- [x] Voce chiusa\n\n## Vincoli\n\n- Niente dati veri.\n`;
  const px = (area) => ({ ultimo_commit: giorno(-3), giorni: 3, branch: [], sessioni7: 1, repo: [], area });
  return {
    "progetti/aquiloni.md": scheda("Aquiloni", "Tagliare la carta"), "progetti/biscotti.md": scheda("Biscotti", "Accendere il forno finto"), "progetti/orto.md": scheda("Orto", "Contare i semi"),
    "pannello.json": JSON.stringify({ oggi: giorno(0), aree: ["Cielo", "Casa"], decisioni: ["Di che colore è la mongolfiera"], revisioni: [["aquiloni", "aquiloni", "cantiere/finto"]], lavori: [["aquiloni", "Tagliare la carta", "aquiloni"], ["orto", "Contare i semi", "orto"], ["biscotti", "Accendere il forno finto", "biscotti"]], settimana: [], progetti: { aquiloni: px("Cielo"), biscotti: px("Casa"), orto: px("Casa") } }),
    "storia.json": JSON.stringify({ aquiloni: { commit: [[giorno(-3), "abc1234", "docs: finto", "aquiloni"]], repo: [], sessioni: [[giorno(-3), "studio", "fatto", "x"]] } }),
    "piano.json": JSON.stringify({ aggiornato: `${giorno(-1)}T00:00Z`, conti: [{ id: "browser", nome: "Browser", orari: ["10:37", "19:37"] }, { id: "mac", nome: "Mac", orari: ["12:17"] }], progetti: {}, turni: {}, voci: [{ id: "v1", g: giorno(1), c: "browser", p: "aquiloni", t: "Cucire la coda", s: "da fare" }, { id: "v2", g: giorno(1), c: "browser", p: "orto", t: "Annaffiare i sassi", s: "da fare" }] }, null, 1),
    "sveglia.json": '{"quando":"","prova":true,"pr":1}', "viste/relax.json": "{}",
  };
}

/** Un GitHub finto. `guasto`: "assente" | "limite" | "limite2" | "500"; `lento`: ms; `prima`: funzione chiamata prima di una scrittura. */
export function creaGithub() {
  const repo = { "2b": note(), supervisione: supervisione() }, sha = {}, g = { repo, guasto: "", lento: 0, prima: null, scritture: [], letture: 0, perdiRisposta: false };
  const nuovoSha = () => Math.random().toString(16).slice(2).padEnd(14, "0"), chiave = (r, p) => `${r}/${p}`;
  for (const r in repo) for (const p in repo[r]) sha[chiave(r, p)] = nuovoSha();
  /** Scrittura da un altro dispositivo (o da Claude). null = cancella. */
  g.altrove = (r, p, f) => { const t = f(repo[r][p]); if (t === null) { delete repo[r][p]; delete sha[chiave(r, p)]; } else { repo[r][p] = t; sha[chiave(r, p)] = nuovoSha(); } };
  g.rispondi = ({ metodo, percorso, token, corpo }) => {
    g.letture++;
    if (g.guasto === "assente") return null;
    const fine = Math.floor(Date.now() / 1000) + 600;
    if (g.guasto === "limite") return { stato: 403, testate: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(fine) }, json: { message: "API rate limit exceeded for user ID 1." } };
    if (g.guasto === "limite2") return { stato: 429, testate: { "retry-after": "60" }, json: { message: "You have exceeded a secondary rate limit." } };
    if (g.guasto === "500") return { stato: 502, json: { message: "Server Error" } };
    if (!Object.values(TOKEN).includes(token) || token === TOKEN.scaduto) return { stato: 401, json: { message: "Bad credentials" } };
    const m = /^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/.exec(percorso), nome = m?.[2], resto = m?.[3] || "", disco = m?.[1] === PROPRIETARIO && repo[nome];
    if (!disco || (token === TOKEN.soloNote && nome === "supervisione")) return { stato: 404, json: { message: "Not Found" } };
    if (!resto) return { stato: 200, json: { private: true, default_branch: "main" } };
    if (resto.startsWith("/git/trees/")) return { stato: 200, json: { truncated: false, tree: Object.keys(disco).map((path) => ({ path, type: "blob" })) } };
    if (resto.startsWith("/git/blobs/")) { const p = Object.keys(disco).find((x) => sha[chiave(nome, x)] === resto.slice(11)); return p ? { stato: 200, json: { content: b64(disco[p]), encoding: "base64" } } : { stato: 404, json: { message: "Not Found" } }; }
    const p = decodeURIComponent(resto.replace(/^\/contents\//, "")), k = chiave(nome, p);
    if (metodo === "PUT") {
      if (token === TOKEN.soloLettura) return { stato: 403, json: { message: "Resource not accessible by personal access token" } };
      const f = g.prima; if (f) { g.prima = null; f(); }
      if (disco[p] !== undefined && !corpo.sha) return { stato: 422, json: { message: 'Invalid request.\n\n"sha" wasn\'t supplied.' } };
      if (corpo.sha && corpo.sha !== sha[k]) return { stato: 409, json: { message: `${p} does not match ${corpo.sha}` } };
      disco[p] = Buffer.from(corpo.content, "base64").toString("utf8"); sha[k] = nuovoSha(); g.scritture.push([k, corpo.message]);
      if (g.perdiRisposta) { g.perdiRisposta = false; return null; }
      return { stato: 200, json: { content: { sha: sha[k] } } };
    }
    if (disco[p] !== undefined) return { stato: 200, json: disco[p].length > 1e6 ? { sha: sha[k], content: "", encoding: "none" } : { sha: sha[k], content: b64(disco[p]), encoding: "base64" } };
    const figli = Object.keys(disco).filter((x) => x.startsWith(`${p}/`));
    return figli.length ? { stato: 200, json: figli.map((x) => ({ name: x.split("/").pop() })) } : { stato: 404, json: { message: "Not Found" } };
  };
  return g;
}

const TIPI = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8" };
/** File statici come su Pages: /2b-app/ e /pannello/ sulla stessa origine. */
export function statico(percorso, { app, pannello }) {
  const m = /^\/(2b-app|pannello)\/([\w.-]*)$/.exec(percorso);
  if (!m) return null;
  const nome = m[2] || "index.html";
  try { return { tipo: TIPI[nome.split(".").pop()] || "application/octet-stream", testo: readFileSync(new URL(nome, m[1] === "pannello" ? pannello : app), "utf8") }; } catch { return null; }
}
export const TESTATE = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "X-RateLimit-Remaining, X-RateLimit-Reset, Retry-After" };
