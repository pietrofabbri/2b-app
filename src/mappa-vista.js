// Vista 3D: la Mappa a livelli (si entra e si esce, un livello alla volta) e, accanto, "Tutto insieme" (spazio-vista.js).
// Tutto il testo che viene dal grafo passa da textContent o da escapeHtml.
import { escapeHtml, slug } from "./lib.js";
import { prepara } from "./spazio-dati.js";
import { ambitiAutomatici, briciole, costruisciAlbero, descrizioneDi, disponiAlbero, leggiAmbiti, legamiDentro, porte, statiDi, temiDi, titoliBrevi } from "./spazio-albero.js";
import { creaSpazio } from "./spazio.js";
import { mostraSpazio, TAVOLOZZA, NEUTRI, SCALA, FORME, rgb, mescola, daCss } from "./spazio-vista.js";

const STATI = ["In corso", "In attesa", "Concluso", "Superato", "Altro stato"]; // ordine fisso = colore fisso
const COLORE_STATO = { "In corso": 0, "In attesa": 1, Concluso: 5, Superato: 6 };
// tornando da una nota si ritrova il punto in cui si era
const ricordo = { modo: "mappa", via: [] };

/** Ruota la tinta di un colore [r,g,b] di `gradi`, tenendo la luminosità. */
function ruota([r, g, b], gradi) {
  const a = (gradi * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [
    r * (0.213 + c * 0.787 - s * 0.213) + g * (0.715 - c * 0.715 - s * 0.715) + b * (0.072 - c * 0.072 + s * 0.928),
    r * (0.213 - c * 0.213 + s * 0.143) + g * (0.715 + c * 0.285 + s * 0.14) + b * (0.072 - c * 0.072 - s * 0.283),
    r * (0.213 - c * 0.213 - s * 0.787) + g * (0.715 - c * 0.715 + s * 0.715) + b * (0.072 + c * 0.928 + s * 0.072),
  ].map((v) => Math.min(1, Math.max(0, v)));
}

/** Cornice con le due viste. `ambiti` è il testo di _config/ambiti.json, o null. */
export function mostra3D(contenitore, dati, { ambiti, ...azioni }) {
  contenitore.innerHTML = `<div class="spazio-cornice"><div class="spazio-modi" role="group" aria-label="Vista">
      <button data-modo="mappa">Mappa a livelli</button><button data-modo="tutto">Tutto insieme</button></div>
    <div class="spazio-ospite"></div></div>`;
  const ospite = contenitore.querySelector(".spazio-ospite"), bottoni = contenitore.querySelectorAll("[data-modo]");
  let vista = null;
  const mostra = (modo) => {
    ricordo.modo = modo;
    vista?.distruggi();
    for (const b of bottoni) b.setAttribute("aria-pressed", String(b.dataset.modo === modo));
    vista = modo === "mappa" ? mostraMappa(ospite, dati, { ambiti, ...azioni }) : mostraSpazio(ospite, dati, azioni);
  };
  for (const b of bottoni) b.onclick = () => { if (ricordo.modo !== b.dataset.modo) mostra(b.dataset.modo); };
  mostra(ricordo.modo);
  return { distruggi() { vista?.distruggi(); } };
}

function mostraMappa(contenitore, dati, { ambiti, linkNodo, onApri }) {
  const g = prepara(dati), { nodi, archi } = g;
  const alb = costruisciAlbero(g, leggiAmbiti(ambiti) || ambitiAutomatici(g));
  const posti = disponiAlbero(alb), vicini = nodi.map(() => []);
  archi.forEach((e, k) => { vicini[e.a].push([e.b, k]); vicini[e.b].push([e.a, k]); });
  const titoli = nodi.map((n) => n.l); // come si chiamano i documenti visti da dentro il loro gruppo
  for (const x of alb.gruppi) titoliBrevi(x.foglie.map((i) => nodi[i].l)).forEach((t, k) => { titoli[x.foglie[k]] = t; });
  const giorni = nodi.map((n) => (n.d ? Date.parse(n.d) / 864e5 : NaN)), conData = giorni.filter(Number.isFinite);
  const [primo, ultimo] = [Math.min(...conData), Math.max(...conData)];
  const s = { dove: alb.radice, scelto: -1, lente: { tipo: "nessuna" } };
  for (const nome of ricordo.via) { const f = s.dove.figli.find((x) => x.nome === nome); if (!f) break; s.dove = f; }

  contenitore.innerHTML = `<div class="spazio mappa">
    <div class="spazio-scena" id="spazio-scena">
      <nav class="mappa-briciole" id="mp-briciole" aria-label="Dove sei"></nav>
      <div class="mappa-lenti"><div id="mp-scelto" class="mappa-scelto" hidden></div><div id="mp-legenda" class="mappa-legenda" role="status"></div>
        <div class="mappa-scelte" role="group" aria-label="Accendi"><span>Accendi</span><button data-lente="nessuna">Tutto</button><button data-lente="stato">Stato</button>${conData.length ? '<button data-lente="tempo">Data</button>' : ""}</div></div>
    </div>
    <aside class="spazio-pannello" aria-label="Che cosa c'è qui">
      <form id="mp-cerca" class="spazio-cerca"><label for="mp-testo">Trova</label><input id="mp-testo" type="search" autocomplete="off" placeholder="Documento, progetto o tema"><ul id="mp-trovati" hidden></ul></form>
      <div id="mp-scheda" class="spazio-scheda" hidden></div>
      <div id="mp-luogo" class="mappa-luogo"></div>
    </aside></div>`;
  const $ = (q) => contenitore.querySelector(q);

  let motore;
  try {
    motore = creaSpazio($("#spazio-scena"), g, {
      livelli: true, titoli, onApri, onEsci: () => sali(), onGuscio: (k) => vai(alb.gruppi[Number(k.slice(1))]),
      onSeleziona: (i) => scegli(i === s.scelto ? -1 : i),
      onSopra: (k) => { for (const b of contenitore.querySelectorAll("[data-k]")) b.classList.toggle("sopra", b.dataset.k === k); },
    });
  } catch {
    contenitore.innerHTML = '<p class="errore">Questo browser non riesce a mostrare il 3D (WebGL non disponibile). Il <a href="#/grafo">grafo in due dimensioni</a> funziona lo stesso.</p>';
    return { distruggi() {} };
  }
  motore.disponi(Float32Array.from(posti.flatMap((p) => p.slice(0, 3))), { subito: true, yaw: 0, pitch: 0 });

  const scuro = matchMedia("(prefers-color-scheme: dark)"), tema = () => (scuro.matches ? "scuro" : "chiaro");
  const tinta = (t) => rgb(t >= 0 && t < 8 ? TAVOLOZZA[tema()][t] : NEUTRI[tema()][0]);
  /** Tutto ciò che sta in un ambito ne tiene il colore; progetti e cartelle ne sono sfumature vicine. */
  const sfumature = new Map();
  function coloreGruppo(x) {
    if (!x || x.livello < 2) return tinta(x?.tinta ?? -1);
    const chiave = `${tema()}${x.id}`;
    if (sfumature.has(chiave)) return sfumature.get(chiave);
    const f = x.padre.figli, k = f.indexOf(x), quanto = f.length > 1 ? (k / (f.length - 1) - 0.5) * (x.livello === 2 ? 56 : 24) : 0;
    const c = ruota(coloreGruppo(x.padre), quanto);
    sfumature.set(chiave, c);
    return c;
  }
  const coloreStato = (st) => (st in COLORE_STATO ? rgb(TAVOLOZZA[tema()][COLORE_STATO[st]]) : rgb(NEUTRI[tema()][0]));
  const numero = (n, uno, tanti) => `${n} ${n === 1 ? uno : tanti}`;
  const nomeLuogo = (x) => briciole(x).slice(1).map((y) => y.nome).join(" › ") || x.nome;
  const pct = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(",")})`;

  /** La lente decide che cosa resta acceso, a ogni livello. */
  function acceso(i) {
    const l = s.lente;
    if (l.tipo === "tema") return alb.concetti.di[i].includes(l.c);
    if (l.tipo === "cerca") return l.quali.has(i);
    if (l.tipo === "stato") return nodi[i].stato !== "Senza stato";
    if (l.tipo === "tempo") return Number.isFinite(giorni[i]);
    return true;
  }
  function coloreDocumento(i) {
    if (s.lente.tipo === "stato" && acceso(i)) return coloreStato(nodi[i].stato);
    if (s.lente.tipo === "tempo" && acceso(i)) { const [a, b] = SCALA[tema()].map(rgb); return mescola(a, b, (giorni[i] - primo) / Math.max(1, ultimo - primo)); }
    return coloreGruppo(alb.casa[i]);
  }

  // ---------- Scena ----------
  function disegna(subito = false) {
    const x = s.dove, qui = new Set(x.foglie), sotto = new Set(x.tutte), filtro = s.lente.tipo !== "nessuna";
    const raggi = nodi.map((_, i) => (sotto.has(i) ? posti[i][3] * (qui.has(i) ? 1 : 0.9) : 0));
    const colori = nodi.map((_, i) => coloreDocumento(i));
    const accesi = nodi.map((_, i) => (!sotto.has(i) ? 0 : i === s.scelto ? 1 : !acceso(i) ? 0.13 : qui.has(i) ? 1 : 0.8));
    const guscio = (f, alfa, altro) => ({ k: `g${f.id}`, x: f.x, y: f.y, z: f.z, r: f.r, colore: filtro && s.lente.tipo !== "tema" ? rgb(NEUTRI[tema()][0]) : coloreGruppo(f), alfa, ...altro });
    const gusci = [guscio(x, 0.3)];
    for (const f of x.figli) {
      const n = filtro ? f.tutte.filter(acceso).length : f.tutte.length;
      gusci.push(guscio(f, n ? 0.95 : 0.25, { testo: f.nome, sotto: filtro ? `${n} di ${f.tutte.length}` : String(n), spento: !n }));
      for (const ff of f.figli) gusci.push(guscio(ff, n ? 0.35 : 0.1));
    }
    const legami = legamiDentro(alb, x).filter((l) => !filtro || s.lente.tipo !== "tema" || l.temi.includes(s.lente.c)), max = legami[0]?.peso || 1;
    const capo = (k) => coloreGruppo(k[0] === "g" ? alb.gruppi[Number(k.slice(1))] : x);
    const ponti = legami.slice(0, 60).map((l, k) => ({
      a: l.a, b: l.b, colori: [capo(l.a), capo(l.b)], largo: 1.5 + 7 * Math.sqrt(l.peso / max) * (l.a[0] === "g" && l.b[0] === "g" ? 1 : 0.3),
      nascosto: k >= 8 || l.peso < max * 0.12,
      testo: l.a[0] === "d" || l.b[0] === "d" ? "" : l.temi.map((c) => nodi[c].l).join(", ") || numero(l.diretti, "link diretto", "link diretti"),
    }));
    const tratti = s.scelto < 0 ? [] : vicini[s.scelto].filter(([j]) => sotto.has(j)).map(([, arco]) => ({ arco, alfa: 0.8, colore: daCss("--testo") }));
    const css = getComputedStyle(document.documentElement);
    motore.livello({
      gusci, ponti, prendibili: qui, dentro: x, subito, colori, accesi, raggi, legami: tratti, scelto: s.scelto,
      etichette: x.foglie.slice().sort((a, b) => acceso(b) - acceso(a) || nodi[b].grado - nodi[a].grado),
      tema: { sfondo: daCss("--carta"), carta: css.getPropertyValue("--carta"), testo: css.getPropertyValue("--testo"), tenue: css.getPropertyValue("--tenue") },
    });
    disegnaLegenda();
  }

  function disegnaLegenda() {
    const l = $("#mp-legenda"), t = s.lente.tipo;
    for (const b of contenitore.querySelectorAll("[data-lente]")) b.setAttribute("aria-pressed", String(b.dataset.lente === t));
    l.hidden = t === "nessuna";
    if (t === "tema") {
      const tutti = alb.concetti.documenti[s.lente.c].length, qui = s.dove.tutte.filter(acceso).length;
      l.innerHTML = `<span>Tema <strong>${escapeHtml(nodi[s.lente.c].l)}</strong>: ${numero(qui, "documento", "documenti")} qui, ${tutti} in tutto</span> <button>Spegni</button>`;
      l.querySelector("button").onclick = () => accendi({ tipo: "nessuna" });
    } else if (t === "cerca") l.textContent = `${numero(s.dove.tutte.filter(acceso).length, "risultato", "risultati")} qui, ${s.lente.quali.size} in tutto`;
    else if (t === "stato") {
      const conta = statiDi(alb, s.dove);
      l.innerHTML = STATI.filter((x) => conta.get(x)).map((x) => `<span><i class="pallino"></i>${x} ${conta.get(x)}</span>`).join("") || "<span>Qui nessun documento ha uno stato</span>";
      l.querySelectorAll("i").forEach((p, k) => { p.style.background = pct(coloreStato(STATI.filter((x) => conta.get(x))[k])); });
    } else if (t === "tempo") {
      const data = (d) => new Date(d * 864e5).toLocaleDateString("it-IT", { month: "short", year: "numeric", timeZone: "UTC" });
      l.innerHTML = `<span>${data(primo)}</span><span class="spazio-scala"></span><span>${data(ultimo)}</span><span class="piccolo">${s.dove.tutte.filter(acceso).length} con data</span>`;
      l.querySelector(".spazio-scala").style.background = `linear-gradient(90deg, ${SCALA[tema()].join(", ")})`;
    }
  }

  // ---------- Pannello ----------
  const bottoniTema = (temi) => `<div class="mappa-temi">${temi.map(({ c, n }) => `<button data-tema="${c}" aria-pressed="${s.lente.tipo === "tema" && s.lente.c === c}">${escapeHtml(nodi[c].l)}${n ? ` <span class="piccolo">${n}</span>` : ""}</button>`).join("")}</div>`;
  function collegaBottoni(el) {
    for (const b of el.querySelectorAll("[data-tema]")) b.onclick = () => { const c = Number(b.dataset.tema); accendi(s.lente.tipo === "tema" && s.lente.c === c ? { tipo: "nessuna" } : { tipo: "tema", c }); };
    for (const b of el.querySelectorAll("[data-vai]")) b.onclick = () => vai(alb.gruppi[Number(b.dataset.vai)]);
    for (const b of el.querySelectorAll("[data-doc]")) b.onclick = () => vaiA(Number(b.dataset.doc));
    for (const b of el.querySelectorAll("[data-k]")) { b.onpointerenter = b.onfocus = () => motore.indica(b.dataset.k); b.onpointerleave = b.onblur = () => motore.indica(null); }
  }
  function disegnaLuogo() {
    const x = s.dove, via = briciole(x);
    const nav = $("#mp-briciole");
    nav.innerHTML = `${x.padre ? '<button id="mp-su" title="Torna al livello sopra (Esc)">↑ Su</button>' : ""}${via.map((y, k) => (k === via.length - 1 ? `<strong aria-current="location">${escapeHtml(y.nome)}</strong>` : `<button data-vai="${y.id}">${escapeHtml(y.nome)}</button><span>›</span>`)).join("")}`;
    collegaBottoni(nav);
    if (x.padre) $("#mp-su").onclick = sali;
    const desc = descrizioneDi(alb, x);
    const temi = temiDi(alb, x), uscite = porte(alb, x), max = Math.max(1, ...x.figli.map((f) => f.tutte.length));
    const figli = x.figli.slice().sort((a, b) => b.tutte.length - a.tutte.length), docs = x.foglie.slice().sort((a, b) => nodi[b].grado - nodi[a].grado);
    const el = $("#mp-luogo");
    el.innerHTML = `<h2>${escapeHtml(x.nome)}</h2>
      ${desc ? `<p>${escapeHtml(desc)}</p>` : ""}
      <p class="piccolo">${numero(x.tutte.length, "documento", "documenti")}${x.repo >= 0 ? ` · repo ${linkNodo(nodi[x.repo])}` : ""}</p>
      ${figli.length ? `<h3>Entra in</h3><ul class="mappa-figli">${figli.map((f) => `<li><button data-vai="${f.id}" data-k="g${f.id}"><span class="mappa-barra"></span><span class="spazio-nome">${escapeHtml(f.nome)}</span><span class="piccolo">${f.tutte.length}</span></button></li>`).join("")}</ul>` : ""}
      ${docs.length ? `<h3>${figli.length ? "Documenti a questo livello" : "Documenti"}</h3><ul>${docs.map((i) => `<li><button data-doc="${i}" data-k="d${i}">${FORME[nodi[i].t] || "●"} ${escapeHtml(titoli[i])}</button></li>`).join("")}</ul>` : ""}
      ${temi.length ? `<h3>Temi di qui</h3>${bottoniTema(temi)}` : ""}
      ${uscite.length ? `<h3>Collegato con</h3><ul>${uscite.map((p) => `<li><button data-vai="${p.gruppo.id}">${escapeHtml(nomeLuogo(p.gruppo))}<span class="piccolo mappa-perche">${escapeHtml([p.temi.map((c) => nodi[c].l).join(", "), p.diretti ? numero(p.diretti, "link", "link") : ""].filter(Boolean).join(" · "))}</span></button></li>`).join("")}</ul>` : ""}`;
    el.querySelectorAll(".mappa-barra").forEach((b, k) => { b.style.width = `${Math.max(3, (figli[k].tutte.length / max) * 100)}%`; b.style.background = pct(coloreGruppo(figli[k])); });
    collegaBottoni(el);
  }
  function disegnaScheda() {
    const c = $("#mp-scheda");
    c.hidden = s.scelto < 0;
    // sul telefono la scheda sta sotto la scena: qui si vede subito che cosa si è toccato
    const breve = $("#mp-scelto");
    breve.hidden = c.hidden;
    breve.innerHTML = c.hidden ? "" : `<strong>${escapeHtml(nodi[s.scelto].l)}</strong><button data-breve="apri">Apri</button><button data-breve="dettagli">Dettagli</button><button data-breve="chiudi" aria-label="Chiudi">×</button>`;
    if (!c.hidden) {
      const quale = nodi[s.scelto];
      breve.querySelector('[data-breve="apri"]').onclick = () => onApri(quale);
      breve.querySelector('[data-breve="dettagli"]').onclick = () => c.scrollIntoView({ block: "start" });
      breve.querySelector('[data-breve="chiudi"]').onclick = () => scegli(-1);
    }
    if (s.scelto < 0) return;
    const n = nodi[s.scelto], altri = [...new Set(vicini[n.i].map(([j]) => j))].filter((j) => alb.casa[j]).sort((a, b) => nodi[b].grado - nodi[a].grado);
    const temi = alb.concetti.di[n.i].map((k) => ({ c: k }));
    c.innerHTML = `<h2>${linkNodo(n)}</h2>
      <p class="piccolo">${escapeHtml([nomeLuogo(alb.casa[n.i]), n.st, n.d].filter(Boolean).join(" · "))}</p>
      ${n.s ? `<p>${escapeHtml(n.s)}</p>` : ""}
      <div class="spazio-azioni"><button data-fai="apri">Apri</button><button data-fai="chiudi">Chiudi</button></div>
      ${temi.length ? `<h3>Temi</h3>${bottoniTema(temi)}` : ""}
      ${altri.length ? `<h3>Collegato a</h3><ul>${altri.slice(0, 40).map((j) => `<li><button data-doc="${j}">${FORME[nodi[j].t] || "●"} ${escapeHtml(nodi[j].l)}${alb.casa[j] === s.dove ? "" : `<span class="piccolo mappa-perche">${escapeHtml(nomeLuogo(alb.casa[j]))}</span>`}</button></li>`).join("")}</ul>` : ""}`;
    collegaBottoni(c);
    c.querySelector('[data-fai="apri"]').onclick = () => onApri(n);
    c.querySelector('[data-fai="chiudi"]').onclick = () => scegli(-1);
  }

  // ---------- Muoversi ----------
  function vai(x, { scelto = -1, subito = false } = {}) {
    s.dove = x; s.scelto = scelto;
    ricordo.via = briciole(x).slice(1).map((y) => y.nome);
    disegna(subito); disegnaLuogo(); disegnaScheda();
    motore.entra(x, subito);
    $(".spazio-pannello").scrollTop = 0;
    // sul telefono il pannello sta sotto: si torna a guardare la scena
    if (!subito && matchMedia("(max-width: 900px)").matches) $(".spazio-scena").scrollIntoView({ block: "start" });
  }
  const sali = () => { if (s.dove.padre) vai(s.dove.padre); };
  const vaiA = (i) => (alb.casa[i] === s.dove ? scegli(i) : vai(alb.casa[i], { scelto: i }));
  function scegli(i) { s.scelto = i; disegna(); disegnaScheda(); if (i >= 0) $(".spazio-pannello").scrollTop = 0; }
  function accendi(lente) { s.lente = lente; disegna(); disegnaLuogo(); disegnaScheda(); }
  for (const b of contenitore.querySelectorAll("[data-lente]")) b.onclick = () => { svuota(); accendi({ tipo: b.dataset.lente }); };

  const nomi = nodi.map((n) => slug(n.l)), nomiGruppi = alb.gruppi.map((x) => slug(x.nome));
  const svuota = () => { $("#mp-testo").value = ""; $("#mp-trovati").hidden = true; };
  let risultati = [];
  $("#mp-testo").oninput = (ev) => {
    const t = ev.target.value.trim() ? slug(ev.target.value) : "", l = $("#mp-trovati");
    l.hidden = !t;
    if (!t) { risultati = []; accendi({ tipo: "nessuna" }); return; }
    const voto = (nome) => (nome === t ? 3 : nome.startsWith(t) ? 2 : 1);
    const gruppi = alb.gruppi.filter((x) => x.padre && x.tutte.length && nomiGruppi[x.id].includes(t)).sort((a, b) => voto(nomiGruppi[b.id]) - voto(nomiGruppi[a.id]) || a.livello - b.livello).slice(0, 4);
    const trovati = nodi.filter((n) => nomi[n.i].includes(t)).sort((a, b) => voto(nomi[b.i]) - voto(nomi[a.i]) || b.grado - a.grado).map((n) => n.i);
    const temi = trovati.filter((i) => alb.concetti.documenti[i].length).slice(0, 3), docs = trovati.filter((i) => alb.casa[i]);
    risultati = [
      ...gruppi.map((x) => ({ nome: x.nome, sotto: nomeLuogo(x.padre), segno: "○", fai: () => vai(x) })),
      ...temi.map((i) => ({ nome: nodi[i].l, sotto: `tema, ${numero(alb.concetti.documenti[i].length, "documento", "documenti")}`, segno: FORME.concetto, fai: () => { s.lente = { tipo: "tema", c: i }; vai(alb.radice); } })),
      ...docs.slice(0, 8).map((i) => ({ nome: nodi[i].l, sotto: nomeLuogo(alb.casa[i]), segno: FORME[nodi[i].t] || "●", fai: () => vaiA(i) })),
    ];
    l.innerHTML = risultati.map((r, k) => `<li><button type="button" data-ris="${k}">${r.segno} ${escapeHtml(r.nome)}<span class="piccolo mappa-perche">${escapeHtml(r.sotto)}</span></button></li>`).join("") || '<li class="piccolo">Niente con questo nome</li>';
    for (const b of l.querySelectorAll("[data-ris]")) b.onclick = () => segui(Number(b.dataset.ris));
    s.lente = { tipo: "cerca", quali: new Set(docs) };
    s.scelto = -1;
    disegna(); disegnaScheda();
  };
  const segui = (k) => { s.lente = { tipo: "nessuna" }; svuota(); risultati[k].fai(); };
  $("#mp-cerca").onsubmit = (ev) => { ev.preventDefault(); if (risultati.length) segui(0); };

  const tasti = (ev) => {
    if (ev.key !== "Escape") return;
    if (document.activeElement?.id === "mp-testo") { svuota(); document.activeElement.blur(); accendi({ tipo: "nessuna" }); } else if (s.scelto >= 0) scegli(-1); else sali();
  };
  const cambioTema = () => { disegna(true); disegnaLuogo(); };
  document.addEventListener("keydown", tasti);
  scuro.addEventListener("change", cambioTema);
  vai(s.dove, { subito: true });
  return { distruggi() { document.removeEventListener("keydown", tasti); scuro.removeEventListener("change", cambioTema); motore.distruggi(); } };
}
