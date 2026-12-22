// Vista Spazio: pannello dei comandi e scelte di lettura sopra il motore 3D (spazio.js).
// Tutto il testo che viene dal grafo passa da textContent o da escapeHtml.
import { escapeHtml, slug } from "./lib.js";
import { coloreTipo } from "./grafo.js";
import { prepara, adiacenze, percorso, passiDa, galassie, strati, costellazioni, orbite, categorie, misura } from "./spazio-dati.js";
import { creaSpazio } from "./spazio.js";

export const TAVOLOZZA = {
  chiaro: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"],
  scuro: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"],
};
export const NEUTRI = { chiaro: ["#8b949e", "#b4bac1"], scuro: ["#7d8590", "#545b63"] }; // neutra, "Altro"
export const SCALA = { chiaro: ["#9dc8f7", "#0e3d7e"], scuro: ["#1757ac", "#cce3fd"] };
const ROSSO = { chiaro: "#d9480f", scuro: "#ff9f5a" }; // percorso

export const GEOMETRIE = {
  galassie: ["Galassie", "Ogni sfera è una repo. I concetti stanno tra le repo che li usano: più sono al centro, più uniscono."],
  costellazioni: ["Costellazioni", "La distanza dipende dai legami: vicino vuol dire collegato, qualunque sia la repo."],
  strati: ["Strati", "Tre piani: repo in alto, documenti e note in mezzo, concetti in basso."],
  orbite: ["Orbite", "Un nodo al centro e gli altri su sfere: la distanza è il numero di passi per arrivarci."],
};
const COLORI = { tipo: "Tipo", repo: "Repo", gruppo: "Gruppo tematico", stato: "Stato", ponte: "Repo unite", grado: "Collegamenti" };
const DIMENSIONI = { grado: "Collegamenti", ponte: "Repo unite", uguale: "Uguale per tutti" };
const LUCI = { uguale: "Uguale per tutti", grado: "Collegamenti", ponte: "Repo unite", vicinanza: "Vicinanza al nodo scelto", stato: "Solo chi ha uno stato" };
const DOMANDE = [
  ["Panoramica", { geometria: "galassie", colore: "repo", dimensione: "grado", luce: "uguale" }],
  ["Che cosa unisce le repo?", { geometria: "galassie", colore: "ponte", dimensione: "ponte", luce: "ponte" }],
  ["Quali temi stanno insieme?", { geometria: "costellazioni", colore: "gruppo", dimensione: "grado", luce: "uguale" }],
  ["Come è costruito?", { geometria: "strati", colore: "tipo", dimensione: "grado", luce: "uguale" }],
  ["Che cosa c'è intorno a un nodo?", { geometria: "orbite", colore: "tipo", dimensione: "grado", luce: "vicinanza" }],
  ["A che punto sono le cose?", { geometria: "galassie", colore: "stato", dimensione: "uguale", luce: "stato" }],
];
export const FORME = { documento: "●", concetto: "◆", repo: "■", nota: "▲" };
const NOMI_TIPO = { documento: "Documenti", concetto: "Concetti", repo: "Repo", nota: "Note" };

export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
export const mescola = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
export const daCss = (v) => rgb(getComputedStyle(document.documentElement).getPropertyValue(v).trim());
const opzioni = (o) => Object.entries(o).map(([k, v]) => `<option value="${k}">${escapeHtml(Array.isArray(v) ? v[0] : v)}</option>`).join("");

export function mostraSpazio(contenitore, dati, { linkNodo, onApri }) {
  const g = prepara(dati), { nodi, archi } = g;
  const tipiLegame = [...new Set(archi.map((e) => e.tipo))].sort();
  const tipiNodo = Object.keys(NOMI_TIPO).filter((t) => nodi.some((n) => n.t === t));
  const s = {
    ...DOMANDE[0][1], tipi: new Set(tipiNodo), legami: new Set(tipiLegame), pesoMin: 0, gradoMin: 1, passiMax: 2,
    isolata: null, scelto: -1, centro: -1, partenza: -1, strada: null, trovati: null,
  };
  const misure = { grado: misura(g, "grado"), ponte: misura(g, "ponte") };
  const memoria = {}; // geometrie già calcolate

  contenitore.innerHTML = `<div class="spazio">
    <div class="spazio-domande" role="group" aria-label="Domande pronte">${DOMANDE.map(([t], i) => `<button data-domanda="${i}">${escapeHtml(t)}</button>`).join("")}</div>
    <div class="spazio-scena" id="spazio-scena">
      <div class="spazio-strumenti"><button id="sp-inquadra" title="Rimetti tutto nell'inquadratura">Inquadra</button><button id="sp-gira" aria-pressed="false" title="Rotazione lenta: aiuta a percepire la profondità">Ruota</button></div>
      <p class="spazio-avviso" id="sp-avviso" role="status" hidden></p>
    </div>
    <aside class="spazio-pannello" aria-label="Comandi della vista">
      <form id="sp-cerca" class="spazio-cerca"><label for="sp-testo">Trova</label><input id="sp-testo" type="search" autocomplete="off" placeholder="Parola nel titolo"><ul id="sp-trovati" hidden></ul></form>
      <div id="sp-scheda" class="spazio-scheda" hidden></div>
      <div class="spazio-scelte">
        <label>Geometria <select data-scelta="geometria">${opzioni(GEOMETRIE)}</select></label>
        <p class="piccolo" id="sp-spiega"></p>
        <label id="sp-riga-passi" hidden>Fino a <span><input id="sp-passi" type="range" min="1" max="6" step="1" value="2" aria-label="Passi mostrati"> <output id="sp-passi-v">2 passi</output></span></label>
        <label>Colore <select data-scelta="colore">${opzioni(COLORI)}</select></label>
        <label>Dimensione <select data-scelta="dimensione">${opzioni(DIMENSIONI)}</select></label>
        <label>Luminosità <select data-scelta="luce">${opzioni(LUCI)}</select></label>
      </div>
      <div id="sp-legenda" class="spazio-legenda"></div>
      <details class="spazio-filtri"><summary>Filtri</summary>
        <fieldset><legend>Nodi</legend>${tipiNodo.map((t) => `<label><input type="checkbox" data-tipo="${t}" checked> ${FORME[t]} ${NOMI_TIPO[t]}</label>`).join("")}</fieldset>
        <fieldset><legend>Legami</legend>${tipiLegame.map((t, i) => `<label><input type="checkbox" data-legame="${i}" checked> ${escapeHtml(t)}</label>`).join("")}</fieldset>
        <label>Forza minima del legame: <output id="sp-peso-v">tutti</output><input id="sp-peso" type="range" min="0" max="3" step="0.25" value="0"></label>
        <label>Collegamenti minimi del nodo: <output id="sp-grado-v">1</output><input id="sp-grado" type="range" min="1" max="30" step="1" value="1"></label>
      </details>
      <p class="piccolo" id="sp-conta"></p>
      <p class="piccolo">Trascina per ruotare, Maiusc e trascina per spostare, rotella o due dita per lo zoom. Clic sceglie, doppio clic apre.</p>
    </aside></div>`;
  const $ = (q) => contenitore.querySelector(q);

  let motore;
  try {
    motore = creaSpazio($("#spazio-scena"), g, { onSeleziona: scegli, onApri });
  } catch (e) {
    contenitore.innerHTML = '<p class="errore">Questo browser non riesce a mostrare il 3D (WebGL non disponibile). Il <a href="#/grafo">grafo in due dimensioni</a> funziona lo stesso.</p>';
    return { distruggi() {} };
  }

  const scuro = matchMedia("(prefers-color-scheme: dark)");
  const nomeTema = () => (scuro.matches ? "scuro" : "chiaro");
  const legameAttivo = (e) => s.legami.has(e.tipo) && e.peso >= s.pesoMin;
  const visibile = (n) => s.tipi.has(n.t) && n.grado >= s.gradoMin;
  /** Passi e percorsi seguono solo ciò che è visibile: cambiando i filtri cambiano le distanze. */
  const viciniAttivi = () => adiacenze(nodi.length, archi.filter((e) => legameAttivo(e) && visibile(nodi[e.a]) && visibile(nodi[e.b])));
  const vicini = adiacenze(nodi.length, archi);
  /** Se nessun nodo è scelto si parte da un tema, non da un tag di servizio. */
  const centroPredefinito = () => {
    const voto = (n) => (["tema", "progetto"].includes(n.c) ? 1e6 : n.t === "concetto" ? 1e4 : 0) + n.grado;
    return nodi.filter(visibile).reduce((m, n) => (m < 0 || voto(n) > voto(nodi[m]) ? n.i : m), -1);
  };

  // ---------- Dalle scelte all'aspetto ----------
  let orbita = null; // passi dal centro, solo nella geometria a orbite
  let cat = null; // categorie del colore attuale (null se il colore è una scala)
  function coloriNodi() {
    const t = nomeTema();
    if (s.colore === "ponte" || s.colore === "grado") {
      cat = null;
      const [a, b] = SCALA[t].map(rgb);
      return misure[s.colore].map((v) => mescola(a, b, v));
    }
    cat = categorie(g, s.colore);
    const colori = cat.voci.map((v) => rgb(s.colore === "tipo" ? coloreTipo(v.k) : v.slot >= 0 ? TAVOLOZZA[t][v.slot] : NEUTRI[t][-v.slot - 1]));
    cat.colori = colori;
    return cat.di.map((c) => colori[c]);
  }
  function aggiorna() {
    const colori = coloriNodi();
    const rif = s.scelto >= 0 ? s.scelto : s.geometria === "orbite" ? s.centro : -1;
    const passi = s.luce === "vicinanza" && rif >= 0 ? passiDa(rif, viciniAttivi()).passi : null;
    const strada = s.strada ? new Set(s.strada) : null;
    const intorno = !strada && s.scelto >= 0 ? new Set([s.scelto, ...vicini[s.scelto]]) : null;
    const acceso = nodi.map((n, i) => {
      if (strada) return strada.has(i);
      if (s.isolata !== null && cat && cat.di[i] !== s.isolata && i !== s.scelto) return false;
      if (s.trovati) return s.trovati.has(i) || i === s.scelto;
      return intorno ? intorno.has(i) : true;
    });
    const raggi = nodi.map((n, i) => {
      if ((!visibile(n) || (s.geometria === "orbite" && orbita && (orbita[i] < 0 || orbita[i] > s.passiMax))) && i !== s.scelto && !strada?.has(i)) return 0;
      const r = s.dimensione === "uguale" ? 4 : 2.2 + 9 * misure[s.dimensione][i] ** 1.6;
      return strada?.has(i) || i === s.scelto ? Math.max(6, r) : r;
    });
    const accesi = nodi.map((n, i) => {
      if (!acceso[i]) return 0.13;
      if (strada || i === s.scelto) return 1;
      if (passi) return passi[i] < 0 ? 0.12 : Math.max(0.2, 1 - 0.24 * passi[i]);
      if (s.luce === "stato") return n.stato === "Senza stato" ? 0.16 : 1;
      if (s.luce === "grado" || s.luce === "ponte") return 0.18 + 0.82 * misure[s.luce][i];
      return 1;
    });
    const tratti = [];
    const sullaStrada = strada ? new Set(s.strada.slice(1).map((b, k) => `${Math.min(b, s.strada[k])},${Math.max(b, s.strada[k])}`)) : null;
    const arancio = rgb(ROSSO[nomeTema()]);
    const fuoco = strada || intorno || s.trovati || s.isolata !== null;
    archi.forEach((e, k) => {
      if (raggi[e.a] <= 0 || raggi[e.b] <= 0 || !legameAttivo(e)) return;
      if (sullaStrada) { if (sullaStrada.has(`${Math.min(e.a, e.b)},${Math.max(e.a, e.b)}`)) tratti.push({ arco: k, alfa: 1, colore: arancio }); return; }
      const suo = e.a === s.scelto || e.b === s.scelto;
      if (intorno && !suo) return;
      if (fuoco && !suo && !(acceso[e.a] && acceso[e.b])) return;
      const forza = e.tipo === "contiene" ? 0.35 : Math.min(1, 0.4 + e.peso / 4);
      tratti.push({ arco: k, alfa: (suo ? 0.75 : fuoco ? 0.4 : 0.16 * Math.min(accesi[e.a], accesi[e.b])) * forza });
    });
    const peso = (i) => (i === s.scelto ? 1e4 : 0) + (strada?.has(i) ? 5e3 : 0) + (i === s.centro && s.geometria === "orbite" ? 4e3 : 0) + (nodi[i].t === "repo" && !intorno && s.geometria !== "costellazioni" ? 5 : 0) + raggi[i] * accesi[i];
    const etichette = nodi.map((n) => n.i).filter((i) => raggi[i] > 0 && acceso[i] && accesi[i] > 0.3).sort((a, b) => peso(b) - peso(a)).slice(0, 160);
    const css = getComputedStyle(document.documentElement);
    motore.aspetto({
      colori, accesi, raggi, legami: tratti, etichette, scelto: s.scelto,
      tema: { sfondo: daCss("--carta"), carta: css.getPropertyValue("--carta"), testo: css.getPropertyValue("--testo"), tenue: css.getPropertyValue("--tenue") },
    });
    const quanti = raggi.filter((r) => r > 0).length;
    $("#sp-conta").textContent = `${quanti} nodi su ${nodi.length}, ${tratti.length} legami disegnati.`;
    disegnaLegenda(colori);
    for (const c of contenitore.querySelectorAll("select[data-scelta]")) c.value = s[c.dataset.scelta];
    contenitore.querySelectorAll("[data-domanda]").forEach((b, i) => b.setAttribute("aria-pressed", String(Object.entries(DOMANDE[i][1]).every(([k, v]) => s[k] === v))));
    $("#sp-riga-passi").hidden = s.geometria !== "orbite";
    $("#sp-spiega").textContent = GEOMETRIE[s.geometria][1];
  }

  function disegnaLegenda() {
    const l = $("#sp-legenda");
    if (!cat) {
      const [a, b] = SCALA[nomeTema()];
      const max = Math.max(...nodi.map((n) => n[s.colore]));
      l.innerHTML = `<div class="spazio-scala"></div><div class="spazio-scala-valori"><span>1</span><span>${escapeHtml(COLORI[s.colore])}</span><span>${max}</span></div>`;
      l.firstChild.style.background = `linear-gradient(90deg, ${a}, ${b})`;
      return;
    }
    l.innerHTML = cat.voci.map((v, i) => `<button data-voce="${i}" aria-pressed="${s.isolata === i}" title="Mostra solo questa voce"><span class="spazio-segno">${s.colore === "tipo" ? FORME[v.k] || "●" : "●"}</span><span class="spazio-nome">${escapeHtml(s.colore === "tipo" ? NOMI_TIPO[v.k] || v.nome : v.nome)}</span><span class="piccolo">${v.n}</span></button>`).join("");
    l.querySelectorAll("[data-voce]").forEach((b, i) => {
      b.firstChild.style.color = `rgb(${cat.colori[i].map((x) => Math.round(x * 255)).join(",")})`;
      b.onclick = () => { s.isolata = s.isolata === i ? null : i; s.strada = null; s.scelto = -1; s.partenza = -1; avviso(""); disegnaScheda(); aggiorna(); };
    });
  }

  function disponi({ subito = false } = {}) {
    let r;
    const viste = { galassie: [0.6, 0.35], costellazioni: [0.6, 0.3], strati: [0.6, 0.38], orbite: [0.5, 0.35] }[s.geometria];
    if (s.geometria === "orbite") {
      if (s.centro < 0) s.centro = s.scelto >= 0 ? s.scelto : centroPredefinito();
      if (s.centro < 0) s.centro = 0;
      r = orbite(g, s.centro, viciniAttivi());
      orbita = r.passi;
    } else r = memoria[s.geometria] ||= { galassie, strati, costellazioni }[s.geometria](g);
    aggiorna();
    motore.disponi(r.pos, { subito, anelli: r.raggi?.slice(0, s.passiMax), yaw: viste[0], pitch: viste[1] });
    inquadra(subito ? 0.01 : 1100);
  }
  function inquadra(ms) {
    motore.inquadra(null, ms);
  }

  // ---------- Scelta di un nodo ----------
  const avviso = (t) => { const a = $("#sp-avviso"); a.textContent = t; a.hidden = !t; };
  function scegli(i, { vola = false } = {}) {
    if (s.partenza >= 0 && i >= 0) {
      const p = percorso(s.partenza, i, viciniAttivi());
      const da = s.partenza;
      s.partenza = -1;
      if (p && p.length > 1) {
        s.strada = p; s.scelto = i;
        avviso(`${p.length - 1} ${p.length === 2 ? "passo" : "passi"} da «${nodi[da].l}» a «${nodi[i].l}»`);
        aggiorna(); disegnaScheda(); motore.inquadra(p, 900);
        return;
      }
      avviso(p ? "" : "Con i filtri attuali non c'è un percorso tra questi due nodi.");
    } else if (s.partenza < 0) avviso("");
    s.strada = null;
    s.scelto = i === s.scelto && !vola ? -1 : i;
    if (s.scelto < 0) { s.partenza = -1; avviso(""); }
    aggiorna(); disegnaScheda();
    if (vola && i >= 0) motore.vaiA(i, 260);
  }

  function disegnaScheda() {
    const c = $("#sp-scheda");
    c.hidden = s.scelto < 0;
    if (s.scelto < 0) return;
    const n = nodi[s.scelto];
    const voce = (i) => `<li><button data-vai="${i}">${FORME[nodi[i].t] || "●"} ${escapeHtml(nodi[i].l)}</button></li>`;
    const legami = [...new Set(vicini[n.i])].sort((a, b) => nodi[b].grado - nodi[a].grado);
    c.innerHTML = `<h2>${linkNodo(n)}</h2>
      <p class="piccolo">${escapeHtml([n.t, n.r, n.st].filter(Boolean).join(" · "))}</p>
      ${n.s ? `<p>${escapeHtml(n.s)}</p>` : ""}
      <p class="piccolo">${n.grado} collegamenti, ${n.ponte} repo unite, gruppo «${escapeHtml(g.nomiGruppo.get(n.gruppo))}»</p>
      <div class="spazio-azioni"><button data-fai="orbite">Metti al centro</button><button data-fai="percorso">Percorso verso…</button><button data-fai="chiudi">Chiudi</button></div>
      ${s.strada ? `<h3>Percorso</h3><ol>${s.strada.map(voce).join("")}</ol>` : `<h3>Collegati</h3><ul>${legami.slice(0, 60).map(voce).join("")}</ul>${legami.length > 60 ? `<p class="piccolo">e altri ${legami.length - 60}</p>` : ""}`}`;
    for (const b of c.querySelectorAll("[data-vai]")) b.onclick = () => scegli(Number(b.dataset.vai), { vola: true });
    c.querySelector('[data-fai="orbite"]').onclick = () => { s.centro = n.i; s.geometria = "orbite"; s.luce = "vicinanza"; s.scelto = -1; s.strada = null; avviso(""); disegnaScheda(); disponi(); };
    c.querySelector('[data-fai="percorso"]').onclick = () => { s.partenza = n.i; s.strada = null; avviso(`Scegli il nodo di arrivo, da «${n.l}»: clic nella scena oppure Trova.`); aggiorna(); };
    c.querySelector('[data-fai="chiudi"]').onclick = () => { s.partenza = -1; scegli(-1); };
  }

  // ---------- Comandi ----------
  for (const c of contenitore.querySelectorAll("select[data-scelta]")) c.onchange = () => {
    s[c.dataset.scelta] = c.value;
    if (c.dataset.scelta === "colore") s.isolata = null;
    if (c.dataset.scelta === "geometria") { if (s.scelto >= 0) s.centro = s.scelto; disponi(); } else aggiorna();
  };
  for (const b of contenitore.querySelectorAll("[data-domanda]")) b.onclick = () => {
    if (s.scelto >= 0) s.centro = s.scelto;
    Object.assign(s, DOMANDE[Number(b.dataset.domanda)][1], { isolata: null, strada: null, partenza: -1, scelto: -1, trovati: null });
    $("#sp-testo").value = ""; $("#sp-trovati").hidden = true;
    avviso(""); disegnaScheda(); disponi();
  };
  const filtra = () => { s.strada = null; if (s.geometria === "orbite") disponi(); else aggiorna(); };
  for (const c of contenitore.querySelectorAll("[data-tipo]")) c.onchange = () => { c.checked ? s.tipi.add(c.dataset.tipo) : s.tipi.delete(c.dataset.tipo); filtra(); };
  for (const c of contenitore.querySelectorAll("[data-legame]")) c.onchange = () => { const t = tipiLegame[Number(c.dataset.legame)]; c.checked ? s.legami.add(t) : s.legami.delete(t); filtra(); };
  $("#sp-passi").oninput = (ev) => { s.passiMax = Number(ev.target.value); $("#sp-passi-v").textContent = s.passiMax === 1 ? "1 passo" : `${s.passiMax} passi`; disponi(); };
  $("#sp-peso").oninput = (ev) => { s.pesoMin = Number(ev.target.value); $("#sp-peso-v").textContent = s.pesoMin ? String(s.pesoMin).replace(".", ",") : "tutti"; filtra(); };
  $("#sp-grado").oninput = (ev) => { s.gradoMin = Number(ev.target.value); $("#sp-grado-v").textContent = String(s.gradoMin); filtra(); };
  $("#sp-inquadra").onclick = () => inquadra(700);
  $("#sp-gira").onclick = (ev) => { const si = ev.target.getAttribute("aria-pressed") !== "true"; ev.target.setAttribute("aria-pressed", String(si)); motore.gira(si); };

  const nomi = nodi.map((n) => slug(n.l));
  const cercaNodi = (testo) => {
    const t = testo.trim() ? slug(testo) : "";
    if (!t) return [];
    return nodi.filter((n) => visibile(n) && nomi[n.i].includes(t)).sort((a, b) => (nomi[b.i] === t) - (nomi[a.i] === t) || b.grado - a.grado).map((n) => n.i);
  };
  $("#sp-testo").oninput = (ev) => {
    const r = cercaNodi(ev.target.value), l = $("#sp-trovati");
    s.trovati = ev.target.value.trim() ? new Set(r) : null;
    l.hidden = !s.trovati;
    l.innerHTML = r.slice(0, 8).map((i) => `<li><button type="button" data-trovato="${i}">${FORME[nodi[i].t] || "●"} ${escapeHtml(nodi[i].l)} <span class="piccolo">${escapeHtml(nodi[i].r || "concetto")}</span></button></li>`).join("") || '<li class="piccolo">Nessun nodo con questo nome</li>';
    for (const b of l.querySelectorAll("[data-trovato]")) b.onclick = () => vaiAlTrovato(Number(b.dataset.trovato));
    aggiorna();
  };
  const vaiAlTrovato = (i) => { $("#sp-testo").value = ""; $("#sp-trovati").hidden = true; s.trovati = null; scegli(i, { vola: true }); };
  $("#sp-cerca").onsubmit = (ev) => { ev.preventDefault(); const r = cercaNodi($("#sp-testo").value); if (r.length) vaiAlTrovato(r[0]); };

  const cambioTema = () => aggiorna();
  scuro.addEventListener("change", cambioTema);
  disponi({ subito: true });
  return { distruggi() { scuro.removeEventListener("change", cambioTema); motore.distruggi(); } };
}
