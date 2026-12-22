// Mappa a livelli: calcoli puri (niente DOM, niente rete), testati in test/albero.test.js.
// Il 2b diventa un albero (ambito → progetto → cartella → documento) disegnato come sfere dentro sfere.
// Ambiti e progetti li decide _config/ambiti.json nella repo del second brain; se manca, si ricavano dai legami tra repo.
import { comunita } from "./spazio-dati.js";

const MAX_FIGLI = 40; // oltre, i documenti di una stessa cartella si dividono in tratti
const AUREO = Math.PI * (3 - Math.sqrt(5));
const eDocumento = (n) => n.t === "documento" || n.t === "nota";
/** "doc:repo/cartella/file.md" → "repo/cartella/file.md" */
export const percorsoDi = (n) => String(n.id).replace(/^doc:/, "");

/** "04-forma-24" → "Forma 24": il nome di una cartella come lo si direbbe a voce. */
export function nomeCartella(s) {
  const t = String(s).replace(/^[._]+/, "").replace(/^\d+[-_. ]+(?=\D)/, "").replace(/[-_]+/g, " ").trim() || String(s);
  return t[0].toUpperCase() + t.slice(1);
}

/** Senza configurazione: le repo che condividono più temi e link finiscono nello stesso ambito. */
export function ambitiAutomatici(g) {
  const repo = [...new Set(g.nodi.filter(eDocumento).map((n) => n.r))], indice = new Map(repo.map((r, i) => [r, i]));
  const pesi = new Map(), conta = new Map(), perConcetto = new Map();
  const lega = (a, b, w) => { if (a !== b) { const k = a < b ? `${a},${b}` : `${b},${a}`; pesi.set(k, (pesi.get(k) || 0) + w); } };
  for (const n of g.nodi) if (eDocumento(n)) conta.set(n.r, (conta.get(n.r) || 0) + 1);
  for (const e of g.archi) {
    const a = g.nodi[e.a], b = g.nodi[e.b];
    if (eDocumento(a) && eDocumento(b)) lega(indice.get(a.r), indice.get(b.r), 1);
    else if (eDocumento(a) !== eDocumento(b)) {
      const [d, c] = eDocumento(a) ? [a, b] : [b, a];
      if (c.t === "concetto") (perConcetto.get(c.i) || perConcetto.set(c.i, new Set()).get(c.i)).add(indice.get(d.r));
    }
  }
  for (const s of perConcetto.values()) { const v = [...s]; for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) lega(v[i], v[j], 2 / v.length); }
  const com = comunita(repo.length, [...pesi].map(([k, peso]) => { const [a, b] = k.split(",").map(Number); return { a, b, peso }; }));
  const gruppi = new Map();
  repo.forEach((r, i) => (gruppi.get(com[i]) || gruppi.set(com[i], []).get(com[i])).push(r));
  return { ambiti: [...gruppi.values()].map((v) => {
    v.sort((a, b) => conta.get(b) - conta.get(a) || (a < b ? -1 : 1));
    return { nome: v.length > 1 ? `${v[0]} e affini` : v[0], descrizione: "", progetti: v.map((r) => ({ nome: r, contiene: [r] })) };
  }) };
}

/** Legge la configurazione tollerando voci mancanti; null se non è utilizzabile. */
export function leggiAmbiti(testo) {
  try {
    const d = typeof testo === "string" ? JSON.parse(testo) : testo;
    const ambiti = (d?.ambiti || []).filter((a) => a && a.nome && Array.isArray(a.progetti)).map((a) => ({
      nome: String(a.nome), descrizione: String(a.descrizione || ""),
      progetti: a.progetti.filter((p) => p && p.nome && Array.isArray(p.contiene)).map((p) => ({ nome: String(p.nome), contiene: p.contiene.map((c) => String(c).replace(/\/+$/, "")) })),
    }));
    const nomi = Object.entries(d.nomi || {}).map(([k, v]) => [String(k).replace(/\/+$/, ""), String(v)]);
    return ambiti.length ? { ambiti, nomi, ignorati: (Array.isArray(d.temi_ignorati) ? d.temi_ignorati : []).map(String) } : null;
  } catch { return null; }
}

/**
 * Costruisce l'albero. Ogni gruppo: { id, nome, desc, livello, padre, figli, foglie, tutte, tinta, repo }.
 * foglie = documenti direttamente dentro; tutte = anche quelli dei livelli sotto (indici in g.nodi).
 */
export function costruisciAlbero(g, config) {
  const gruppi = [];
  const nuovo = (nome, padre, altro = {}) => {
    const x = { id: gruppi.length, nome, desc: "", livello: padre ? padre.livello + 1 : 0, padre, figli: [], foglie: [], tutte: [], tinta: padre ? padre.tinta : -1, repo: -1, ...altro };
    gruppi.push(x);
    padre?.figli.push(x);
    return x;
  };
  const radice = nuovo("Tutto il 2b", null);
  const regole = new Map(), secchi = new Map(), nodoRepo = new Map(g.nodi.filter((n) => n.t === "repo").map((n) => [n.r || n.l, n.i]));
  config.ambiti.forEach((a, k) => {
    const amb = nuovo(a.nome, radice, { desc: a.descrizione, tinta: k });
    for (const p of a.progetti) { const pr = nuovo(p.nome, amb); for (const c of p.contiene) regole.set(c, { gruppo: pr, base: c }); }
  });
  let orfani = null;
  for (const n of g.nodi) {
    if (!eDocumento(n)) continue;
    const parti = percorsoDi(n).split("/");
    let r = null;
    for (let k = parti.length; k > 0 && !r; k--) r = regole.get(parti.slice(0, k).join("/"));
    if (!r) {
      orfani ||= nuovo("Da collocare", radice, { desc: "Repo o cartelle non ancora assegnate a un ambito in _config/ambiti.json." });
      const pr = nuovo(parti[0], orfani);
      regole.set(parti[0], r = { gruppo: pr, base: parti[0] });
    }
    const m = secchi.get(r.gruppo) || secchi.set(r.gruppo, new Map()).get(r.gruppo);
    (m.get(r.base) || m.set(r.base, []).get(r.base)).push(n.i);
  }
  // cartelle dentro ogni progetto
  const metti = (voci, dove) => { // voci: [{ i, parti }] con le parti di percorso ancora da percorrere
    const cartelle = new Map();
    for (const v of voci) {
      if (v.parti.length < 2) dove.foglie.push(v.i);
      else (cartelle.get(v.parti[0]) || cartelle.set(v.parti[0], []).get(v.parti[0])).push({ i: v.i, parti: v.parti.slice(1) });
    }
    if (cartelle.size === 1 && !dove.foglie.length) return metti([...cartelle.values()][0], dove); // cartella che ne contiene solo un'altra
    for (const [nome, dentro] of cartelle) {
      if (dentro.length === 1) dove.foglie.push(dentro[0].i);
      else metti(dentro, nuovo(nomeCartella(nome), dove));
    }
  };
  for (const [pr, basi] of secchi) {
    const usati = new Set();
    // "2b/10-progetti/orto" può chiamarsi "Storico" (chiave "nomi" della configurazione), se nel progetto è l'unico
    const nomeBase = (base) => {
      const n = (config.nomi || []).find(([k]) => base.startsWith(`${k}/`))?.[1];
      if (!base.includes("/")) return base;
      const cartella = nomeCartella(base.split("/").pop());
      const nome = !n ? `${cartella} in ${base.split("/")[0]}` : usati.has(n) ? `${n}: ${cartella}` : n;
      usati.add(n);
      return nome;
    };
    const daDividere = [...basi.values()].filter((v) => v.length > 1).length > 1;
    for (const [base, indici] of basi) {
      const prof = base.split("/").length, voci = indici.map((i) => ({ i, parti: percorsoDi(g.nodi[i]).split("/").slice(prof) }));
      if (indici.length === 1) { pr.foglie.push(indici[0]); continue; }
      const intera = prof === 1 ? nodoRepo.get(base) ?? -1 : -1;
      if (daDividere) metti(voci, nuovo(nomeBase(base), pr, { repo: intera }));
      else { if (intera >= 0) pr.repo = intera; metti(voci, pr); }
    }
  }
  // cartelle con troppi documenti: tratti in ordine di nome
  for (const x of gruppi.slice()) if (x.foglie.length > MAX_FIGLI) {
    const v = x.foglie.sort((a, b) => (percorsoDi(g.nodi[a]) < percorsoDi(g.nodi[b]) ? -1 : 1)), quanti = Math.ceil(v.length / 25), passo = Math.ceil(v.length / quanti);
    x.foglie = [];
    for (let k = 0; k < v.length; k += passo) nuovo(`Da ${k + 1} a ${Math.min(v.length, k + passo)}`, x).foglie = v.slice(k, k + passo);
  }
  const conta = (x) => { x.figli.forEach(conta); x.figli = x.figli.filter((f) => f.tutte.length); x.tutte = [...x.foglie, ...x.figli.flatMap((f) => f.tutte)]; };
  conta(radice);
  const casa = new Array(g.nodi.length).fill(null); // il gruppo più interno di ogni documento
  const scendi = (x, liv) => { x.livello = liv; x.foglie.forEach((i) => { casa[i] = x; }); x.figli.forEach((f) => scendi(f, liv + 1)); };
  scendi(radice, 0);
  return { g, radice, gruppi, casa, concetti: concettiPerDocumento(g, new Set((config.ignorati || []).map((x) => `c:${x}`))) };
}
function concettiPerDocumento(g, ignorati) {
  const di = g.nodi.map(() => []), documenti = g.nodi.map(() => []);
  for (const e of g.archi) for (const [d, c] of [[e.a, e.b], [e.b, e.a]]) {
    if (eDocumento(g.nodi[d]) && g.nodi[c].t === "concetto" && !ignorati.has(g.nodi[c].id) && !di[d].includes(c)) { di[d].push(c); documenti[c].push(d); }
  }
  return { di, documenti };
}
/** Dalla radice al gruppo, estremi compresi. */
export function briciole(x) { const v = []; for (let y = x; y; y = y.padre) v.unshift(y); return v; }

/** Toglie ai titoli l'inizio ripetuto da molti vicini: dentro "Orto", "Orto · Semine" diventa "Semine". */
export function titoliBrevi(titoli) {
  const inizio = titoli.map((t) => /^(.{2,40}?)\s*(?:[—–·:|]|\s-)\s+(?=\S)/.exec(t)), conta = new Map();
  for (const m of inizio) if (m) conta.set(m[1], (conta.get(m[1]) || 0) + 1);
  return titoli.map((t, i) => (inizio[i] && conta.get(inizio[i][1]) >= 3 ? t.slice(inizio[i][0].length) : t));
}
/** Una frase che dice che cos'è un gruppo: la sua, quella della repo, il README, oppure quella della repo principale dentro. */
export function descrizioneDi(alb, x) {
  if (x.desc) return x.desc;
  const { nodi } = alb.g;
  if (x.repo >= 0 && nodi[x.repo].s) return nodi[x.repo].s;
  const radice = x.repo >= 0 ? `${nodi[x.repo].r || nodi[x.repo].l}/readme.md` : null;
  const readme = x.foglie.find((i) => { const p = percorsoDi(nodi[i]).toLowerCase(); return radice ? p === radice.toLowerCase() : x.livello > 2 && p.endsWith("/readme.md"); });
  if (readme !== undefined) return nodi[readme].s || "";
  const principale = x.livello === 2 && x.figli.filter((f) => f.repo >= 0).sort((a, b) => b.tutte.length - a.tutte.length)[0];
  return principale ? descrizioneDi(alb, principale) : "";
}

/** I temi che caratterizzano un gruppo: frequenti qui dentro e non ovunque. */
export function temiDi(alb, x, max = 10) {
  const conta = new Map();
  for (const d of x.tutte) for (const c of alb.concetti.di[d]) conta.set(c, (conta.get(c) || 0) + 1);
  const voto = ([c, n]) => (x.padre ? (n * n) / alb.concetti.documenti[c].length : n) * (["tema", "progetto", "strumento"].includes(alb.g.nodi[c].c) ? 3 : 1);
  return [...conta].filter(([, n]) => n > 1 || x.tutte.length < 6).sort((a, b) => voto(b) - voto(a) || a[0] - b[0])
    .filter(([c], k, tutti) => tutti.findIndex(([d]) => alb.g.nodi[d].l === alb.g.nodi[c].l) === k) // stesso nome da tag e da glossario
    .slice(0, max).map(([c, n]) => ({ c, n }));
}

/**
 * I legami riassunti tra insiemi di documenti. di(i) dice a quale insieme appartiene un documento (null = nessuno).
 * Contano i link diretti e, di meno, i temi in comune. Ogni legame: { a, b, peso, diretti, temi }.
 */
function riassumi(alb, di) {
  const m = new Map();
  const voce = (a, b) => { const k = a < b ? `${a}|${b}` : `${b}|${a}`; return m.get(k) || m.set(k, { a: a < b ? a : b, b: a < b ? b : a, peso: 0, diretti: 0, temi: [] }).get(k); };
  for (const e of alb.g.archi) {
    if (!eDocumento(alb.g.nodi[e.a]) || !eDocumento(alb.g.nodi[e.b])) continue;
    const a = di(e.a), b = di(e.b);
    if (a !== null && b !== null && a !== b) { const v = voce(a, b); v.diretti++; v.peso += 1; }
  }
  alb.concetti.documenti.forEach((docs, c) => {
    if (docs.length < 2) return;
    const conta = new Map();
    for (const d of docs) { const k = di(d); if (k !== null) conta.set(k, (conta.get(k) || 0) + 1); }
    const v = [...conta];
    if (v.length < 2) return;
    for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) {
      const w = Math.min(v[i][1], v[j][1]) / v.length, x = voce(v[i][0], v[j][0]);
      x.peso += w * 0.6; x.temi.push([c, w * (["tema", "progetto", "strumento"].includes(alb.g.nodi[c].c) ? 2 : 1)]);
    }
  });
  for (const v of m.values()) v.temi = v.temi.sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 3).map(([c]) => c);
  return [...m.values()].sort((a, b) => b.peso - a.peso || (a.a < b.a ? -1 : 1));
}
/** Legami tra le cose che si vedono dentro un gruppo. Chiavi: "g<id>" per i gruppi, "d<indice>" per i documenti. */
export function legamiDentro(alb, x) {
  if (x.legami) return x.legami;
  const chi = new Map();
  for (const i of x.foglie) chi.set(i, `d${i}`);
  for (const f of x.figli) for (const i of f.tutte) chi.set(i, `g${f.id}`);
  // tra due singoli documenti contano solo i link diretti: i temi in comune legherebbero tutto con tutto
  return (x.legami = riassumi(alb, (i) => chi.get(i) ?? null).filter((l) => l.diretti || l.a[0] === "g" || l.b[0] === "g"));
}
/** Le porte: con quali altri progetti (o ambiti, se si è in un ambito) questo gruppo ha più in comune. */
export function porte(alb, x, max = 6) {
  if (!x.padre) return [];
  const livello = Math.min(2, x.livello), dentro = new Set(x.tutte), via = briciole(x);
  const mio = `g${x.id}`, meta = (i) => { const v = briciole(alb.casa[i]); const y = v[Math.min(livello, v.length - 1)]; return via.includes(y) ? null : `g${y.id}`; };
  return riassumi(alb, (i) => (dentro.has(i) ? mio : alb.casa[i] ? meta(i) : null))
    .filter((l) => l.a === mio || l.b === mio)
    .slice(0, max).map((l) => ({ ...l, gruppo: alb.gruppi[Number((l.a === mio ? l.b : l.a).slice(1))] }));
}
/** Quanti documenti per gruppo di stato. */
export function statiDi(alb, x) {
  const m = new Map();
  for (const i of x.tutte) { const s = alb.g.nodi[i].stato; m.set(s, (m.get(s) || 0) + 1); }
  return m;
}

/** Sfere dentro sfere: scrive x,y,z,r in ogni gruppo e in posti[i] = [x,y,z,r] per ogni documento. */
export function disponiAlbero(alb, raggio = 1000) {
  const posti = alb.g.nodi.map(() => [0, 0, 0, 0]);
  Object.assign(alb.radice, { x: 0, y: 0, z: 0, r: raggio });
  const sistema = (x) => {
    const cose = [
      ...x.figli.map((f) => ({ f, k: `g${f.id}`, r: 1.6 + 1.25 * Math.cbrt(f.tutte.length) })),
      ...x.foglie.map((i) => ({ i, k: `d${i}`, r: 1 + 0.5 * Math.min(1, Math.log1p(alb.g.nodi[i].grado) / 4) })),
    ].sort((a, b) => b.r - a.r || (a.k < b.k ? -1 : 1));
    if (!cose.length) return;
    const aria = (c) => c.r * (c.f ? 1.12 : 1.75); // i documenti hanno bisogno di posto per il titolo
    let somma = 0;
    cose.forEach((c, j) => { const q = Math.sqrt(somma + aria(c) ** 2 / 2) * 1.1, a = j * AUREO; c.x = j ? Math.cos(a) * q : 0; c.y = j ? Math.sin(a) * q : 0; somma += aria(c) ** 2; });
    const chi = new Map(cose.map((c) => [c.k, c])), legami = cose.length > 2 ? legamiDentro(alb, x).slice(0, 80) : [];
    const max = legami[0]?.peso || 1;
    for (let giro = 0; giro < 160; giro++) {
      const calore = 1 - giro / 160;
      for (const l of legami) {
        const a = chi.get(l.a), b = chi.get(l.b), dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
        const f = (Math.max(0, d - aria(a) - aria(b)) / d) * 0.05 * calore * Math.sqrt(l.peso / max);
        a.x += dx * f; a.y += dy * f; b.x -= dx * f; b.y -= dy * f;
      }
      for (const c of cose) { c.x *= 1 - 0.03 * calore; c.y *= 1 - 0.03 * calore; }
      for (let i = 0; i < cose.length; i++) for (let j = i + 1; j < cose.length; j++) {
        const a = cose[i], b = cose[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-3, min = aria(a) + aria(b);
        if (d >= min) continue;
        const f = (min - d) / d, q = aria(a) / min;
        a.x -= dx * f * (1 - q); a.y -= dy * f * (1 - q); b.x += dx * f * q; b.y += dy * f * q;
      }
    }
    // centro e raggio del cerchio che contiene tutto
    let cx = 0, cy = 0, R = 0;
    for (let k = 0; k < 400; k++) {
      let lontano = null, d = -1;
      for (const c of cose) { const q = Math.hypot(c.x - cx, c.y - cy) + aria(c); if (q > d) { d = q; lontano = c; } }
      cx += (lontano.x - cx) / (k + 2); cy += (lontano.y - cy) / (k + 2);
    }
    for (const c of cose) R = Math.max(R, Math.hypot(c.x - cx, c.y - cy) + aria(c));
    const scala = Math.min((x.r * 0.9) / R, x.r * 0.2); // pochi documenti non diventano giganti
    cose.forEach((c, j) => {
      const q = [x.x + (c.x - cx) * scala, x.y + (c.y - cy) * scala, x.z + (((j * 0.618034) % 1) - 0.5) * x.r * 0.35, c.r * scala];
      if (c.f) { Object.assign(c.f, { x: q[0], y: q[1], z: q[2], r: q[3] }); sistema(c.f); } else posti[c.i] = q;
    });
  };
  sistema(alb.radice);
  return posti;
}
