// App web del second brain. Parla solo con api.github.com usando il token dell'utente.
// Il token non lascia mai il browser verso altri indirizzi, non finisce mai nell'URL e non è nel codice.
import {
  indovinaRepo, repoValida, urlNuovoToken, percorsoOggi, slug, contenutoNuovaNota, contenutoGiornaliera,
  separaFrontmatter, utf8InBase64, base64InUtf8, risolviWikilink, risolviRelativo, markdownInHtml,
  cerca, leggiJsonl, sembraToken, escapeHtml, rottaPannello, spiegaErrore, unisciTesti,
} from "./lib.js";
import { creaGrafo, TIPI, coloreTipo } from "./grafo.js";
import { mostra3D } from "./mappa-vista.js";
import { mostraSupervisione } from "./supervisione.js";

const API = "https://api.github.com";
const CHIAVE = "2b-app:accesso";
const CHIAVE_BOZZA = "2b-app:bozza";
const $ = (s) => document.querySelector(s);

const stato = {
  repo: null, token: null, ramo: "main",
  file: [],            // percorsi .md della repo
  indice: null,        // righe di _grafo/indice.jsonl
  grafo: null,         // _grafo/grafo.json
  corrente: null,      // { percorso, sha, testo }
  modifica: false,
  salvando: false,
  giro: 0,             // cresce a ogni cambio di pagina: una risposta lenta non copre la pagina aperta dopo
  posto: "#/",         // indirizzo di ciò che si vede, per rimetterlo se una modifica in corso blocca il passaggio
  grafoVista: null,
  supervisione: null,  // riquadro aperto
  postoSupervisione: "", // dove si era nel pannello, per tornarci
};

// ---------- Accesso e memoria del token ----------
function leggiAccesso() {
  for (const area of [sessionStorage, localStorage]) {
    try {
      const v = JSON.parse(area.getItem(CHIAVE) || "null");
      if (v && v.repo && v.token) return v;
    } catch { /* ignorato */ }
  }
  return null;
}
function salvaAccesso(repo, token, ricorda) {
  dimenticaAccesso();
  try { (ricorda ? localStorage : sessionStorage).setItem(CHIAVE, JSON.stringify({ repo, token })); } catch { /* ignorato */ }
}
function dimenticaAccesso() {
  try { sessionStorage.removeItem(CHIAVE); localStorage.removeItem(CHIAVE); } catch { /* ignorato */ }
}

// ---------- Bozza: il testo non salvato sopravvive a ricarica, app chiusa dal telefono e token scaduto ----------
// Sta dove sta l'accesso: sul dispositivo solo con "Ricordami", altrimenti finché è aperta la scheda.
const bozza = {
  leggi() {
    for (const area of [sessionStorage, localStorage]) {
      try { const v = JSON.parse(area.getItem(CHIAVE_BOZZA) || "null"); if (v?.percorso && typeof v.testo === "string") return v; } catch { /* ignorato */ }
    }
    return null;
  },
  salva(testo) {
    const { percorso, sha, testo: base } = stato.corrente, v = JSON.stringify({ repo: stato.repo, percorso, sha, base, testo });
    try { const area = localStorage.getItem(CHIAVE) ? localStorage : sessionStorage; bozza.togli(); area.setItem(CHIAVE_BOZZA, v); } catch { /* ignorato */ }
  },
  togli() { try { sessionStorage.removeItem(CHIAVE_BOZZA); localStorage.removeItem(CHIAVE_BOZZA); } catch { /* ignorato */ } },
};

// ---------- API di GitHub ----------
async function gh(percorso, opz = {}) {
  let r;
  try { r = await fetch(`${API}${percorso}`, {
    ...opz,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${stato.token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(opz.body ? { "Content-Type": "application/json" } : {}),
      ...(opz.headers || {}),
    },
    cache: "no-store",
    referrerPolicy: "no-referrer",
  }); } catch { throw Object.assign(new Error(spiegaErrore({ status: 0 })), { status: 0 }); }
  if (r.status === 401) { esci("Il token non è più valido (forse è scaduto). Creane uno nuovo."); throw new Error("401"); }
  if (!r.ok) {
    let msg = "";
    try { msg = (await r.json()).message || ""; } catch { /* ignorato */ }
    const limite = r.status === 429 || (r.status === 403 && (r.headers.get("x-ratelimit-remaining") === "0" || /rate limit/i.test(msg)));
    const attesa = Number(r.headers.get("retry-after")), riprova = attesa ? Date.now() + attesa * 1000 : Number(r.headers.get("x-ratelimit-reset")) * 1000 || 0;
    const e = new Error(spiegaErrore({ status: r.status, limite, riprova, message: `${r.status} ${msg}`.trim() }));
    throw Object.assign(e, { status: r.status, limite });
  }
  return r.status === 204 ? null : r.json();
}
const percorsoApi = (p) => p.split("/").map(encodeURIComponent).join("/");

async function leggiFile(percorso) {
  const d = await gh(`/repos/${stato.repo}/contents/${percorsoApi(percorso)}?ref=${encodeURIComponent(stato.ramo)}`);
  if (d.content !== undefined && d.encoding === "base64" && d.content) return { sha: d.sha, testo: base64InUtf8(d.content) };
  // file grandi (> 1 MB): l'API Contents non include il contenuto, si passa dal blob
  const b = await gh(`/repos/${stato.repo}/git/blobs/${d.sha}`);
  return { sha: d.sha, testo: base64InUtf8(b.content) };
}
async function scriviFile(percorso, testo, sha, messaggio) {
  const d = await gh(`/repos/${stato.repo}/contents/${percorsoApi(percorso)}`, {
    method: "PUT",
    body: JSON.stringify({ message: messaggio, content: utf8InBase64(testo), branch: stato.ramo, ...(sha ? { sha } : {}) }),
  });
  return d.content.sha;
}
async function caricaAlbero() {
  const t = await gh(`/repos/${stato.repo}/git/trees/${encodeURIComponent(stato.ramo)}?recursive=1`);
  stato.file = t.tree.filter((x) => x.type === "blob" && x.path.endsWith(".md") && !x.path.startsWith("_grafo/") && !x.path.startsWith(".")).map((x) => x.path).sort();
  return t.truncated;
}
async function caricaIndice() {
  if (stato.indice) return stato.indice;
  try { stato.indice = leggiJsonl((await leggiFile("_grafo/indice.jsonl")).testo); }
  catch (e) {
    if (e.status !== 404) throw e;
    stato.indice = stato.file.map((p) => ({ k: "file", r: stato.repo.split("/")[1], p, t: p.split("/").pop().replace(/\.md$/, ""), s: "" }));
  }
  return stato.indice;
}
async function caricaGrafo() {
  if (stato.grafo) return stato.grafo;
  stato.grafo = JSON.parse((await leggiFile("_grafo/grafo.json")).testo);
  return stato.grafo;
}

// ---------- Interfaccia ----------
const messaggio = (t, errore = false) => { const s = $("#stato"); s.textContent = t; s.style.color = errore ? "var(--errore)" : ""; };

function mostraAccesso(errore = "") {
  $("#app").hidden = true;
  $("#accesso").hidden = false;
  const salvato = leggiAccesso();
  const repo = salvato?.repo || $("#campo-repo").value || indovinaRepo(location.hostname) || "";
  $("#btn-riprova").hidden = !salvato;
  $("#campo-repo").value = repo;
  $("#link-token").href = urlNuovoToken(repo.split("/")[0]);
  $("#errore-accesso").textContent = errore;
  $("#campo-token").value = "";
}

/** motivo vuoto = l'ha chiesto chi usa l'app: si dimentica tutto. Con un motivo (token scaduto) la bozza resta. */
function esci(motivo = "") {
  if (!motivo) bozza.togli();
  dimenticaAccesso();
  chiudiSupervisione(); stato.postoSupervisione = "";
  Object.assign(stato, { repo: null, token: null, file: [], indice: null, grafo: null, ambiti: undefined, corrente: null, modifica: false });
  stato.grafoVista?.distruggi(); stato.grafoVista = null;
  mostraAccesso(motivo);
}

function disegnaAlbero(filtro = "") {
  const f = filtro.toLowerCase();
  const radice = {};
  for (const p of stato.file) {
    if (f && !p.toLowerCase().includes(f)) continue;
    const parti = p.split("/");
    let nodo = radice;
    for (const c of parti.slice(0, -1)) nodo = nodo[c] ||= {};
    (nodo[""] ||= []).push(p);
  }
  const html = (nodo) => {
    const cartelle = Object.keys(nodo).filter((k) => k).sort();
    return cartelle.map((c) => `<li class="cartella"><span>${escapeHtml(c)}</span><ul>${html(nodo[c])}</ul></li>`).join("") +
      (nodo[""] || []).map((p) => `<li><a href="#/n/${encodeURIComponent(p)}" data-percorso="${escapeHtml(p)}"${stato.corrente?.percorso === p ? ' class="attivo"' : ""}>${escapeHtml(p.split("/").pop().replace(/\.md$/, ""))}</a></li>`).join("");
  };
  $("#albero").innerHTML = html(radice) || '<li class="piccolo">Nessun file</li>';
}

function collegamentiDi(percorso) {
  const out = { uscita: [], entrata: [] };
  if (!stato.grafo) return out;
  const nomeRepo = stato.repo.split("/")[1];
  const id = `doc:${nomeRepo}/${percorso}`;
  const nodi = stato.grafo.nodi;
  const i = nodi.findIndex((n) => n.id === id);
  if (i < 0) return out;
  for (const [a, b, tipo] of stato.grafo.archi) {
    if (a === i && nodi[b]) out.uscita.push({ n: nodi[b], tipo });
    if (b === i && nodi[a]) out.entrata.push({ n: nodi[a], tipo });
  }
  return out;
}

function linkNodo(n) {
  const nomeRepo = stato.repo.split("/")[1];
  if (n.r === nomeRepo && (n.t === "nota" || n.t === "documento") && n.id.startsWith(`doc:${nomeRepo}/`)) {
    const p = n.id.slice(`doc:${nomeRepo}/`.length);
    return `<a href="#/n/${encodeURIComponent(p)}">${escapeHtml(n.l)}</a>`;
  }
  if (n.u) return `<a href="${escapeHtml(n.u)}" target="_blank" rel="noopener noreferrer">${escapeHtml(n.l)}</a>`;
  if (n.p) return `<a href="#/n/${encodeURIComponent(n.p)}">${escapeHtml(n.l)}</a>`;
  return escapeHtml(n.l);
}

function disegnaPannelloLink(percorso) {
  const { uscita, entrata } = collegamentiDi(percorso);
  const lista = (v) => v.length ? `<ul>${v.slice(0, 40).map(({ n, tipo }) => `<li>${linkNodo(n)} <span class="piccolo">${escapeHtml(tipo)}</span></li>`).join("")}</ul>` : '<p class="piccolo">Nessuno</p>';
  $("#pannello-link").innerHTML = stato.grafo
    ? `<h3>Collega a</h3>${lista(uscita)}<h3>Collegato da</h3>${lista(entrata)}<p class="piccolo">Dal grafo dell'ultimo aggiornamento.</p>`
    : '<p class="piccolo">Il grafo non è ancora disponibile.</p>';
}

async function apriNota(percorso, { modifica = false, nuovo = null } = {}) {
  const giro = stato.giro;
  try {
    if (stato.modifica && !confirmUscita()) return;
    messaggio(`Apro ${percorso}…`);
    let dati;
    if (nuovo !== null) dati = { sha: null, testo: nuovo };
    else dati = await leggiFile(percorso);
    if (giro !== stato.giro) return; // nel frattempo si è aperto altro
    if (stato.modifica && !confirmUscita()) return;
    stato.corrente = { percorso, ...dati };
    stato.modifica = modifica;
    disegnaNota();
    disegnaAlbero($("#filtro-file").value);
    disegnaPannelloLink(percorso);
    $("#pannello-file").classList.remove("aperto");
    messaggio(nuovo !== null ? "Nota nuova: non ancora salvata (Ctrl+S)" : "");
  } catch (e) {
    if (giro !== stato.giro || e.message === "401") return;
    const motivo = e.status === 404 ? `Non trovato: ${percorso}` : `${percorso} non si apre. ${e.message}.`;
    messaggio(motivo, true);
    stato.corrente = null;
    stato.grafoVista?.distruggi(); stato.grafoVista = null;
    $("#vista").innerHTML = `<p class="errore">${escapeHtml(motivo)}</p><button id="btn-ricarica">Riprova</button>`;
    $("#btn-ricarica").onclick = () => apriNota(percorso);
  }
}

function confirmUscita() {
  // Nessun dialogo modale: si chiede di salvare o annullare dai pulsanti.
  messaggio("Hai modifiche non salvate: premi Salva o Annulla prima di passare ad altro.", true);
  // l'indirizzo torna quello della nota, così "indietro" non la abbandona
  if (location.hash !== stato.posto) history.pushState(null, "", stato.posto);
  return false;
}

function disegnaNota() {
  const { percorso, testo } = stato.corrente;
  const v = $("#vista");
  stato.grafoVista?.distruggi(); stato.grafoVista = null;
  if (stato.modifica) {
    v.innerHTML = `<div class="nota"><div class="strumenti">
        <button class="primario" id="btn-salva" title="Ctrl+S">Salva</button>
        <button id="btn-annulla" title="Esc">Annulla</button>
        <span class="piccolo">${escapeHtml(percorso)}</span></div>
      <textarea class="editor" id="editor" spellcheck="true"></textarea></div>`;
    const ed = $("#editor");
    ed.value = stato.corrente.inCorso ?? testo;
    stato.posto = location.hash || "#/";
    ed.oninput = () => bozza.salva(ed.value);
    ed.focus();
    $("#btn-salva").onclick = salva;
    $("#btn-annulla").onclick = () => {
      if (stato.salvando) return;
      bozza.togli(); delete stato.corrente.inCorso; messaggio("");
      if (!stato.corrente.sha) { stato.modifica = false; stato.corrente = null; location.hash = "#/"; mostraHome(); return; }
      stato.modifica = false; disegnaNota();
    };
    return;
  }
  const { meta, corpo } = separaFrontmatter(testo);
  const metaHtml = Object.entries(meta).map(([k, val]) => `<span><strong>${escapeHtml(k)}</strong>: ${escapeHtml(val)}</span>`).join("");
  v.innerHTML = `<article class="nota"><div class="strumenti">
      <button id="btn-modifica" title="e">Modifica</button>
      <a class="piccolo" href="https://github.com/${escapeHtml(stato.repo)}/blob/${escapeHtml(stato.ramo)}/${escapeHtml(percorso)}" target="_blank" rel="noopener noreferrer">${escapeHtml(percorso)} su GitHub</a></div>
      ${metaHtml ? `<div class="meta">${metaHtml}</div>` : ""}
      <div id="contenuto">${markdownInHtml(corpo)}</div></article>`;
  $("#btn-modifica").onclick = () => { stato.modifica = true; disegnaNota(); };
  for (const a of v.querySelectorAll("a.wikilink")) {
    const dest = risolviWikilink(a.dataset.wikilink, stato.file);
    if (dest) a.href = `#/n/${encodeURIComponent(dest)}`;
    else { a.classList.add("mancante"); a.title = "Nota da creare: clic per crearla"; a.href = `#/nuova/${encodeURIComponent(a.dataset.wikilink)}`; }
  }
  for (const a of v.querySelectorAll("a.relativo")) {
    const [file, ancora] = a.dataset.relativo.split("#");
    const dest = file ? risolviRelativo(percorso, file) : percorso;
    a.href = dest.endsWith(".md") ? `#/n/${encodeURIComponent(dest)}` : `https://github.com/${stato.repo}/blob/${stato.ramo}/${dest}${ancora ? `#${ancora}` : ""}`;
    if (!dest.endsWith(".md")) { a.target = "_blank"; a.rel = "noopener noreferrer"; }
  }
}

async function salva() {
  if (!stato.corrente || !stato.modifica || stato.salvando) return;
  const ed = $("#editor"), btn = $("#btn-salva"), { percorso } = stato.corrente;
  let { sha, testo: base } = stato.corrente, testo = ed.value, uniti = false;
  const nome = percorso.split("/").pop().replace(/\.md$/, "");
  bozza.salva(testo);
  stato.salvando = true; btn.disabled = true; ed.readOnly = true; // con la rete lenta ciò che si scrive ora andrebbe perso
  messaggio("Salvo…");
  try {
    for (let tentativo = 0; ; tentativo++) {
      try { sha = await scriviFile(percorso, testo, sha, `${sha ? "note" : "note: nuova"}: ${nome} (app)`); break; } catch (e) {
        // GitHub risponde 409 o 422 se la nota è cambiata (o è nata, o è sparita) altrove: si rilegge e si unisce
        if ((e.status !== 409 && e.status !== 422 && !(e.status === 404 && sha)) || tentativo > 2) throw e;
        const altrove = await leggiFile(percorso).catch((x) => { if (x.status === 404) return null; throw x; });
        if (!altrove) { if (e.status === 404) throw e; sha = null; continue; } // cancellata altrove: la si ricrea con ciò che è scritto qui
        const r = unisciTesti(base, testo, altrove.testo);
        base = altrove.testo; sha = altrove.sha; testo = r.testo;
        Object.assign(stato.corrente, { sha, testo: base, inCorso: testo });
        ed.value = testo; bozza.salva(testo);
        if (r.conflitti) {
          messaggio("Non ancora salvato: la nota è cambiata anche altrove, negli stessi punti. Nel testo ci sono tutte e due le versioni, tra <<<<<<< e >>>>>>>: tieni ciò che serve, togli i segni e premi Salva.", true);
          const k = testo.indexOf("<<<<<<< scritto qui"); ed.readOnly = false; ed.focus(); ed.setSelectionRange(k, k);
          return;
        }
        uniti = true;
        if (testo === base) break; // era già arrivato tutto: la risposta di prima si era persa
      }
    }
    if (!stato.file.includes(percorso)) { stato.file.push(percorso); stato.file.sort(); }
    bozza.togli();
    stato.corrente = { percorso, sha, testo };
    stato.modifica = false;
    disegnaNota();
    disegnaAlbero($("#filtro-file").value);
    messaggio(uniti ? "Salvato, insieme alle modifiche fatte altrove nel frattempo." : "Salvato: è un commit su GitHub. Il grafo si aggiornerà da solo tra poco.");
  } catch (e) {
    if (e.message === "401") return;
    if (!e.limite && (e.status === 403 || e.status === 404)) messaggio("Non salvato: il token non può scrivere in questa repo. Su GitHub, Settings, token, Edit: Contents deve essere Read and write. Il testo resta qui.", true);
    else messaggio(`Non salvato. ${e.message}. Il testo resta qui.`, true);
  } finally {
    stato.salvando = false; btn.disabled = false; ed.readOnly = false;
  }
}

function nuovaNota(titoloProposto = "") {
  if (stato.modifica) return confirmUscita();
  chiudiSupervisione();
  stato.giro++; stato.corrente = null; messaggio("");
  $("#pannello-file").classList.remove("aperto");
  const v = $("#vista");
  stato.grafoVista?.distruggi(); stato.grafoVista = null;
  v.innerHTML = `<div class="nota"><h1>Nuova nota</h1>
    <p class="piccolo">Finisce in <code>00-inbox/</code>: la smisterai dopo.</p>
    <form id="form-nuova" class="strumenti"><input id="campo-titolo" placeholder="Titolo" autocomplete="off" required>
    <button class="primario" type="submit">Crea</button></form></div>`;
  const campo = $("#campo-titolo");
  campo.value = titoloProposto;
  campo.focus();
  $("#form-nuova").onsubmit = (ev) => {
    ev.preventDefault();
    const titolo = campo.value.trim();
    if (!titolo) return;
    let percorso = `00-inbox/${slug(titolo)}.md`;
    for (let n = 2; stato.file.includes(percorso); n++) percorso = `00-inbox/${slug(titolo)}-${n}.md`;
    history.replaceState(null, "", `#/n/${encodeURIComponent(percorso)}`);
    apriNota(percorso, { modifica: true, nuovo: contenutoNuovaNota(titolo) });
  };
}

async function notaDiOggi() {
  if (stato.modifica) return confirmUscita();
  const p = percorsoOggi();
  if (stato.file.includes(p)) { location.hash = `#/n/${encodeURIComponent(p)}`; return; }
  chiudiSupervisione();
  stato.giro++;
  if (location.hash !== `#/n/${encodeURIComponent(p)}`) history.pushState(null, "", `#/n/${encodeURIComponent(p)}`);
  apriNota(p, { modifica: true, nuovo: contenutoGiornaliera() });
}

async function mostraRicerca(q) {
  if (stato.modifica) return confirmUscita();
  stato.grafoVista?.distruggi(); stato.grafoVista = null;
  stato.corrente = null;
  $("#pannello-file").classList.remove("aperto");
  const giro = stato.giro;
  $("#vista").innerHTML = '<p class="piccolo">Cerco…</p>';
  let voci;
  try { voci = await caricaIndice(); } catch (e) {
    if (giro === stato.giro && e.message !== "401") { $("#vista").innerHTML = `<p class="errore">Ricerca non riuscita. ${escapeHtml(e.message)}.</p><button id="btn-ricarica">Riprova</button>`; $("#btn-ricarica").onclick = () => mostraRicerca(q); }
    return;
  }
  if (giro !== stato.giro) return;
  const ris = cerca(voci, q);
  const nomeRepo = stato.repo.split("/")[1];
  $("#vista").innerHTML = `<div class="nota"><h1>Cerca: ${escapeHtml(q)}</h1>
    <p class="piccolo">${ris.length} risultati in tutte le repo collegate al grafo.</p>
    <ul class="risultati">${ris.map((v) => {
      const dentro = v.r === nomeRepo && v.p;
      const titolo = escapeHtml(v.t || v.p || "");
      const link = dentro ? `<a href="#/n/${encodeURIComponent(v.p)}">${titolo}</a>` : v.u ? `<a href="${escapeHtml(v.u)}" target="_blank" rel="noopener noreferrer">${titolo}</a>` : titolo;
      return `<li>${link}<div class="percorso">${escapeHtml(v.r || "")}/${escapeHtml(v.p || "")}</div>${v.s ? `<div>${escapeHtml(v.s)}</div>` : ""}</li>`;
    }).join("")}</ul></div>`;
}

function apriNodo(n) {
  const nomeRepo = stato.repo.split("/")[1];
  if (n.id.startsWith(`doc:${nomeRepo}/`)) location.hash = `#/n/${encodeURIComponent(n.id.slice(nomeRepo.length + 5))}`;
  else if (n.u) window.open(n.u, "_blank", "noopener,noreferrer");
  else if (n.p) location.hash = `#/n/${encodeURIComponent(n.p)}`;
}

async function mostraVistaSpazio() {
  if (stato.modifica) return confirmUscita();
  const v = $("#vista");
  stato.corrente = null;
  $("#pannello-file").classList.remove("aperto");
  stato.grafoVista?.distruggi(); stato.grafoVista = null;
  v.innerHTML = '<p class="piccolo">Preparo lo spazio…</p>';
  try {
    const dati = await caricaGrafo();
    // ambiti e progetti della mappa: facoltativo, senza si ricavano dai legami
    if (stato.ambiti === undefined) stato.ambiti = await leggiFile("_config/ambiti.json").then((f) => f.testo, (e) => { if (e.status === 404) return null; throw e; });
    if (location.hash !== "#/spazio") return; // nel frattempo si è passati ad altro
    stato.grafoVista?.distruggi();
    stato.grafoVista = mostra3D(v, dati, { ambiti: stato.ambiti, linkNodo, onApri: apriNodo });
  } catch (e) {
    if (e.message === "401" || location.hash !== "#/spazio") return;
    v.innerHTML = `<p class="errore">Vista 3D non disponibile. ${escapeHtml(e.message)}.</p><button id="btn-ricarica">Riprova</button>`;
    $("#btn-ricarica").onclick = mostraVistaSpazio;
  }
}

async function apriSupervisione(posto) {
  if (stato.supervisione) return stato.supervisione.vai(posto);
  const v = $("#vista");
  stato.corrente = null;
  stato.grafoVista?.distruggi(); stato.grafoVista = null;
  $("#pannello-file").classList.remove("aperto");
  messaggio("");
  v.classList.add("con-supervisione");
  const turno = (stato.turnoSupervisione = {});
  const attuale = () => stato.turnoSupervisione === turno && location.hash.startsWith("#/supervisione");
  const aperta = await mostraSupervisione(v, { repo: stato.repo, gh, posto: posto || stato.postoSupervisione, attuale });
  if (aperta) stato.supervisione = aperta;
}
// Se una nota non salvata aveva bloccato il passaggio, l'indirizzo è già quello giusto e non c'è un hashchange.
function vaiSupervisione() {
  if (location.hash === "#/supervisione" && !stato.supervisione) instrada();
  else location.hash = "#/supervisione";
}
function chiudiSupervisione() {
  stato.turnoSupervisione = null;
  $("#vista").classList.remove("con-supervisione");
  if (!stato.supervisione) return;
  stato.postoSupervisione = stato.supervisione.posto();
  stato.supervisione.distruggi(); stato.supervisione = null;
}

async function mostraGrafo() {
  if (stato.modifica) return confirmUscita();
  const v = $("#vista"), giro = stato.giro;
  stato.corrente = null;
  stato.grafoVista?.distruggi(); stato.grafoVista = null;
  $("#pannello-file").classList.remove("aperto");
  $("#pannello-link").innerHTML = '<p class="piccolo">Seleziona un nodo per vederne i dettagli.</p>';
  v.innerHTML = '<p class="piccolo">Carico il grafo…</p>';
  try {
    const dati = await caricaGrafo();
    if (giro !== stato.giro) return;
    v.innerHTML = `<div class="grafo-legenda">${TIPI.map((t) => `<label><input type="checkbox" data-tipo="${t}" checked><span class="pallino" data-colore="${coloreTipo(t)}"></span>${t}</label>`).join("")}
      <input id="cerca-grafo" type="search" placeholder="Evidenzia…" autocomplete="off">
      <span class="piccolo">${dati.nodi.length} nodi · trascina, zoom con rotella o due dita, doppio clic apre</span></div>
      <div class="grafo-contenitore" id="grafo-contenitore"><div class="grafo-info" id="grafo-info" hidden></div></div>`;
    for (const p of v.querySelectorAll(".pallino")) p.style.background = p.dataset.colore;
    stato.grafoVista?.distruggi();
    stato.grafoVista = creaGrafo($("#grafo-contenitore"), dati, {
      onApri: apriNodo,
      onSeleziona: (n) => {
        const info = $("#grafo-info");
        if (!info) return;
        info.hidden = !n;
        if (n) info.innerHTML = `<strong>${linkNodo(n)}</strong> <span class="piccolo">${escapeHtml(n.t)}${n.r ? ` · ${escapeHtml(n.r)}` : ""}</span>${n.s ? `<div>${escapeHtml(n.s)}</div>` : ""}`;
      },
    });
    for (const c of v.querySelectorAll("input[data-tipo]")) c.onchange = () => stato.grafoVista.mostraTipo(c.dataset.tipo, c.checked);
    $("#cerca-grafo").oninput = (ev) => stato.grafoVista.evidenzia(ev.target.value);
  } catch (e) {
    if (giro === stato.giro && e.message !== "401") v.innerHTML = `<p class="errore">Grafo non disponibile. ${e.status === 404 ? 'Si crea con l\'Action "Aggiorna il grafo" della repo.' : `${escapeHtml(e.message)}.`}</p>`;
  }
}

function mostraHome() {
  const iniziale = stato.file.includes("inizia-qui.md") ? "inizia-qui.md" : stato.file.includes("README.md") ? "README.md" : null;
  if (iniziale) apriNota(iniziale);
  else $("#vista").innerHTML = '<p>Nessuna nota iniziale. Usa <strong>Nuova</strong>.</p>';
}

async function instrada() {
  const h = location.hash || "#/";
  if (stato.modifica) { if (h !== stato.posto) confirmUscita(); return; }
  stato.giro++; stato.posto = h;
  messaggio("");
  if (h === "#/supervisione" || h.startsWith("#/supervisione/")) return apriSupervisione(rottaPannello(`#${h.slice("#/supervisione".length)}`));
  chiudiSupervisione();
  if (h.startsWith("#/n/")) {
    const p = decodeURIComponent(h.slice(4));
    if (stato.corrente?.percorso === p) return;
    return apriNota(p);
  }
  if (h.startsWith("#/nuova/")) return nuovaNota(decodeURIComponent(h.slice(8)));
  if (h === "#/grafo") return mostraGrafo();
  if (h === "#/spazio") return mostraVistaSpazio();
  if (h.startsWith("#/cerca/")) return mostraRicerca(decodeURIComponent(h.slice(8)));
  return mostraHome();
}

async function entra(repo, token, riuscito) {
  stato.repo = repo; stato.token = token;
  const info = await gh(`/repos/${repo}`);
  stato.ramo = info.default_branch || "main";
  const troncato = await caricaAlbero();
  riuscito?.();
  $("#accesso").hidden = true;
  $("#app").hidden = false;
  $("#marchio").textContent = repo.split("/")[1];
  disegnaAlbero();
  caricaGrafo().then(() => stato.corrente && disegnaPannelloLink(stato.corrente.percorso)).catch(() => {});
  const b = bozza.leggi();
  if (b?.repo === repo && b.testo !== b.base) {
    chiudiSupervisione();
    history.replaceState(null, "", `#/n/${encodeURIComponent(b.percorso)}`);
    stato.giro++;
    stato.corrente = { percorso: b.percorso, sha: b.sha, testo: b.base, inCorso: b.testo };
    stato.modifica = true;
    disegnaNota();
    messaggio("Ho ritrovato questa modifica non salvata: premi Salva per tenerla o Annulla per lasciarla.", true);
    return;
  }
  if (b?.repo === repo) bozza.togli();
  instrada();
  if (!info.private) messaggio("Attenzione: questa repo è pubblica. Il second brain dovrebbe essere privato.", true);
  else if (troncato) messaggio("La repo è molto grande: l'elenco dei file è parziale.");
}

// ---------- Eventi ----------
$("#form-accesso").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const repo = $("#campo-repo").value.trim();
  const token = $("#campo-token").value.trim();
  if (!repoValida(repo)) { $("#errore-accesso").textContent = "Scrivi la repo come utente/nome."; return; }
  if (!sembraToken(token)) { $("#errore-accesso").textContent = "Non sembra un token GitHub (inizia con github_pat_)."; return; }
  $("#errore-accesso").textContent = "Controllo…";
  try {
    await entra(repo, token, () => salvaAccesso(repo, token, $("#campo-ricorda").checked)); // salvato prima di aprire la pagina: la supervisione lo legge subito
  } catch (e) {
    stato.token = null;
    if (e.message === "401") return;
    $("#errore-accesso").textContent = e.status === 404
      ? "Repo non trovata, oppure il token non la vede. Controlla il nome; se è giusto, su GitHub apri il token (Settings, Personal access tokens), premi Edit e aggiungi la repo."
      : `Accesso non riuscito. ${e.message}.`;
  }
});
$("#campo-repo").addEventListener("input", (ev) => { $("#link-token").href = urlNuovoToken(ev.target.value.split("/")[0]); });
$("#btn-esci").onclick = () => (stato.modifica ? confirmUscita() : esci());
$("#btn-riprova").onclick = () => rientra();
$("#btn-nuova").onclick = () => { location.hash = "#/nuova/"; };
$("#btn-oggi").onclick = () => notaDiOggi();
$("#btn-grafo").onclick = () => { location.hash = "#/grafo"; };
$("#btn-spazio").onclick = () => { location.hash = "#/spazio"; };
$("#btn-supervisione").onclick = vaiSupervisione;
$("#btn-menu").onclick = () => $("#pannello-file").classList.toggle("aperto");
$("#filtro-file").addEventListener("input", (ev) => disegnaAlbero(ev.target.value));
$("#campo-cerca").addEventListener("keydown", (ev) => {
  if (ev.key === "Enter" && ev.target.value.trim()) { location.hash = `#/cerca/${encodeURIComponent(ev.target.value.trim())}`; ev.target.blur(); }
  if (ev.key === "Escape") ev.target.blur();
});
window.addEventListener("hashchange", () => { if (stato.token) instrada(); });
window.addEventListener("beforeunload", (ev) => { if (stato.modifica) { ev.preventDefault(); ev.returnValue = ""; } });
document.addEventListener("keydown", (ev) => {
  if (!stato.token) return;
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s") { ev.preventDefault(); salva(); return; }
  if (ev.key === "Escape" && stato.modifica) { $("#btn-annulla")?.click(); return; }
  const scrivendo = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName);
  if (scrivendo || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (ev.key === "n") { ev.preventDefault(); location.hash = "#/nuova/"; }
  else if (ev.key === "o") { ev.preventDefault(); notaDiOggi(); }
  else if (ev.key === "e" && stato.corrente && !stato.modifica) { ev.preventDefault(); stato.modifica = true; disegnaNota(); }
  else if (ev.key === "g") { ev.preventDefault(); location.hash = "#/grafo"; }
  else if (ev.key === "3") { ev.preventDefault(); location.hash = "#/spazio"; }
  else if (ev.key === "s") { ev.preventDefault(); vaiSupervisione(); }
  else if (ev.key === "/") { ev.preventDefault(); $("#campo-cerca").focus(); }
});

// ---------- Avvio ----------
/** Entra con l'accesso salvato. Se non riesce (rete assente, GitHub fermo) l'accesso resta: si dimentica solo un token rifiutato. */
async function rientra() {
  const salvato = leggiAccesso();
  if (!salvato) return mostraAccesso();
  $("#errore-accesso").textContent = "Controllo…";
  try { await entra(salvato.repo, salvato.token); } catch (e) {
    stato.token = null;
    if (e.message === "401") return;
    mostraAccesso(e.status === 404 ? "Il token salvato non vede più questa repo: aggiungila al token su GitHub e premi Riprova, oppure entra con un token nuovo." : `${e.message}. Il tuo accesso è ancora salvato.`);
  }
}
if (leggiAccesso()) $("#attesa").hidden = false;
rientra().finally(() => { $("#attesa").hidden = true; });
