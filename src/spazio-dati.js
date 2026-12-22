// Vista Spazio: calcoli puri (niente DOM, niente rete), testati in test/spazio.test.js.
// Partono da _grafo/grafo.json { nodi: [{id,l,t,r,c,s,u,p,g,st}], archi: [[da, a, tipo, peso]] }.
// Tutto è deterministico: a parità di grafo le posizioni sono sempre le stesse.

/** Generatore pseudocasuale ripetibile (mulberry32). */
export function caso(seme = 1) {
  let a = seme >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GRUPPI_STATO = [
  ["In corso", /^(attiv|attual|accettat|in corso)/],
  ["Concluso", /^(realizzat|compilat|conclus|complet|fatt)/],
  ["In attesa", /^(in sospeso|in pausa|da[ -]|bozza|propost)/],
  ["Superato", /^(superat|scartat|sostituit|archiviat)/],
];
/** Riduce i tanti stati scritti a mano a pochi gruppi leggibili. */
export function gruppoStato(st) {
  const s = String(st || "").trim().toLowerCase();
  if (!s) return "Senza stato";
  return GRUPPI_STATO.find(([, r]) => r.test(s))?.[0] || "Altro stato";
}

/** Nodi e archi pronti all'uso, con le misure che la vista trasforma in colore, dimensione e luminosità. */
export function prepara(dati) {
  const nodi = dati.nodi.map((n, i) => ({ ...n, i, casa: n.t === "repo" ? n.r || n.l : n.r || null }));
  const archi = dati.archi
    .filter((a) => nodi[a[0]] && nodi[a[1]] && a[0] !== a[1])
    .map((a) => ({ a: a[0], b: a[1], tipo: a[2] || "altro", peso: a[3] ?? 1 }));
  const gradi = new Array(nodi.length).fill(0);
  const case_ = nodi.map((n) => new Set(n.casa ? [n.casa] : []));
  for (const e of archi) {
    gradi[e.a]++; gradi[e.b]++;
    if (nodi[e.a].casa) case_[e.b].add(nodi[e.a].casa);
    if (nodi[e.b].casa) case_[e.a].add(nodi[e.b].casa);
  }
  nodi.forEach((n, i) => { n.grado = gradi[i]; n.ponte = case_[i].size; n.stato = gruppoStato(n.st); });
  const gruppo = comunita(nodi.length, archi.filter((e) => e.tipo !== "contiene"));
  nodi.forEach((n, i) => { n.gruppo = gruppo[i]; });
  return { nodi, archi, nomiGruppo: nomiComunita(nodi) };
}

/** Il nome di un gruppo è il suo concetto più collegato (o, se non ne ha, il nodo più collegato). */
function nomiComunita(nodi) {
  const migliori = new Map();
  for (const n of nodi) {
    const v = (n.t === "concetto" ? 1e6 : 0) + n.grado;
    if (!migliori.has(n.gruppo) || v > migliori.get(n.gruppo).v) migliori.set(n.gruppo, { v, l: n.l });
  }
  return new Map([...migliori].map(([g, m]) => [g, m.l]));
}

/** Comunità con il metodo di Louvain: gruppi di nodi più legati tra loro che col resto. */
export function comunita(quanti, archi) {
  let vicini = Array.from({ length: quanti }, () => new Map());
  const aggiungi = (m, a, b, w) => m[a].set(b, (m[a].get(b) || 0) + w);
  for (const e of archi) { aggiungi(vicini, e.a, e.b, e.peso); aggiungi(vicini, e.b, e.a, e.peso); }
  let mappa = Array.from({ length: quanti }, (_, i) => i);
  for (let livello = 0; livello < 10; livello++) {
    const n = vicini.length;
    const k = vicini.map((m) => [...m.values()].reduce((s, w) => s + w, 0));
    const totale = k.reduce((s, x) => s + x, 0);
    if (!totale) break;
    const com = Array.from({ length: n }, (_, i) => i);
    const somma = k.slice();
    let cambiato = false;
    for (let giro = 0; giro < 20; giro++) {
      let mosse = 0;
      for (let i = 0; i < n; i++) {
        const verso = new Map();
        for (const [j, w] of vicini[i]) if (j !== i) verso.set(com[j], (verso.get(com[j]) || 0) + w);
        const mia = com[i];
        somma[mia] -= k[i];
        let scelta = mia, meglio = (verso.get(mia) || 0) - (somma[mia] * k[i]) / totale;
        for (const [c, w] of verso) {
          const g = w - (somma[c] * k[i]) / totale;
          if (g > meglio + 1e-9) { meglio = g; scelta = c; }
        }
        somma[scelta] += k[i];
        if (scelta !== mia) { com[i] = scelta; mosse++; cambiato = true; }
      }
      if (!mosse) break;
    }
    if (!cambiato) break;
    const nuovi = new Map();
    for (const c of com) if (!nuovi.has(c)) nuovi.set(c, nuovi.size);
    mappa = mappa.map((x) => nuovi.get(com[x]));
    const ridotti = Array.from({ length: nuovi.size }, () => new Map());
    vicini.forEach((m, i) => { for (const [j, w] of m) aggiungi(ridotti, nuovi.get(com[i]), nuovi.get(com[j]), w); });
    vicini = ridotti;
  }
  // numerazione per grandezza: 0 è il gruppo più grande
  const conta = new Map();
  for (const c of mappa) conta.set(c, (conta.get(c) || 0) + 1);
  const ordine = new Map([...conta].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([c], i) => [c, i]));
  return mappa.map((c) => ordine.get(c));
}

// ---------- Percorsi ----------
export function adiacenze(quanti, archi) {
  const v = Array.from({ length: quanti }, () => []);
  for (const e of archi) { v[e.a].push(e.b); v[e.b].push(e.a); }
  return v;
}
/** Passi minimi da un nodo a tutti gli altri (-1 se irraggiungibile), con il nodo precedente. */
export function passiDa(partenza, vicini) {
  const passi = new Array(vicini.length).fill(-1), prima = new Array(vicini.length).fill(-1);
  passi[partenza] = 0;
  const coda = [partenza];
  for (let q = 0; q < coda.length; q++) for (const j of vicini[coda[q]]) {
    if (passi[j] < 0) { passi[j] = passi[coda[q]] + 1; prima[j] = coda[q]; coda.push(j); }
  }
  return { passi, prima };
}
/** Il percorso più breve tra due nodi, estremi compresi; null se non esiste. */
export function percorso(da, a, vicini) {
  const { passi, prima } = passiDa(da, vicini);
  if (passi[a] < 0) return null;
  const p = [a];
  while (p[0] !== da) p.unshift(prima[p[0]]);
  return p;
}

// ---------- Geometrie: ognuna restituisce Float32Array [x,y,z, x,y,z, …] ----------
const AUREO = Math.PI * (3 - Math.sqrt(5));
function direzione(i, n) {
  const y = n < 2 ? 0 : 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * AUREO;
  return [Math.cos(a) * r, y, Math.sin(a) * r];
}
/** Allontana i punti troppo vicini, in 2 (x,z) o 3 dimensioni. raggi[i] è lo spazio che serve al punto i. */
function separa(punti, raggi, giri, piatto) {
  for (let g = 0; g < giri; g++) for (let i = 0; i < punti.length; i++) for (let j = i + 1; j < punti.length; j++) {
    const a = punti[i], b = punti[j], min = raggi[i] + raggi[j];
    const dx = b[0] - a[0], dy = piatto ? 0 : b[1] - a[1], dz = b[2] - a[2], d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= min * min) continue;
    const d = Math.sqrt(d2) || 1e-3, f = ((min - d) / d) * 0.5, q = raggi[i] / min;
    // il più piccolo si sposta di più
    const fa = f * 2 * (1 - q), fb = f * 2 * q;
    a[0] -= dx * fa; a[1] -= dy * fa; a[2] -= dz * fa; b[0] += dx * fb; b[1] += dy * fb; b[2] += dz * fb;
  }
}
/** Centro e raggio di ogni repo: vicine se condividono concetti o link. */
function centriRepo(g, piatto) {
  const membri = new Map();
  for (const n of g.nodi) if (n.casa) (membri.get(n.casa) || membri.set(n.casa, []).get(n.casa)).push(n.i);
  const nomi = [...membri.keys()].sort((a, b) => membri.get(b).length - membri.get(a).length || (a < b ? -1 : 1));
  const indice = new Map(nomi.map((r, i) => [r, i]));
  const raggi = nomi.map((r) => (piatto ? 9 * Math.sqrt(membri.get(r).length) : 13 * Math.cbrt(membri.get(r).length)) + 8);
  const legami = new Map();
  const lega = (a, b, w) => { if (a !== b) { const k = a < b ? `${a},${b}` : `${b},${a}`; legami.set(k, (legami.get(k) || 0) + w); } };
  const perConcetto = new Map();
  for (const e of g.archi) {
    const a = g.nodi[e.a], b = g.nodi[e.b];
    if (a.casa && b.casa) lega(indice.get(a.casa), indice.get(b.casa), 1);
    else if (a.casa || b.casa) {
      const c = a.casa ? b.i : a.i;
      (perConcetto.get(c) || perConcetto.set(c, new Set()).get(c)).add(indice.get(a.casa || b.casa));
    }
  }
  for (const s of perConcetto.values()) { const v = [...s]; for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) lega(v[i], v[j], 1 / v.length); }
  const punti = nomi.map((_, i) => {
    const r = 40 + 30 * Math.sqrt(i);
    if (piatto) return [Math.cos(i * AUREO) * r, 0, Math.sin(i * AUREO) * r];
    return direzione(i, nomi.length).map((x) => x * r);
  });
  for (let giro = 0; giro < 200; giro++) {
    for (const [k, w] of legami) {
      const [i, j] = k.split(",").map(Number), a = punti[i], b = punti[j];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
      const f = Math.max(0, d - (raggi[i] + raggi[j]) * 1.3) / d * 0.012 * Math.min(3, Math.log1p(w));
      for (let c = 0; c < 3; c++) { const s = (b[c] - a[c]) * f; a[c] += s; b[c] -= s; }
    }
    separa(punti, raggi.map((r) => r * 1.18), 1, piatto);
  }
  separa(punti, raggi.map((r) => r * 1.12), 30, piatto);
  return { membri, nomi, punti, raggi };
}
function appiattisci(quanti, posto) {
  const p = new Float32Array(quanti * 3);
  for (let i = 0; i < quanti; i++) { const q = posto[i] || [0, 0, 0]; p[i * 3] = q[0]; p[i * 3 + 1] = q[1]; p[i * 3 + 2] = q[2]; }
  return p;
}
/** Media dei posti dei vicini già sistemati; chi resta senza va al centro. */
function baricentri(g, posto, quali, rnd, sparsi) {
  const somma = new Map(quali.map((i) => [i, [0, 0, 0, 0]]));
  for (const e of g.archi) for (const [c, d] of [[e.a, e.b], [e.b, e.a]]) {
    const s = somma.get(c), q = posto[d];
    if (s && q) { s[0] += q[0] * e.peso; s[1] += q[1] * e.peso; s[2] += q[2] * e.peso; s[3] += e.peso; }
  }
  return quali.map((i) => { const s = somma.get(i), w = s[3] || 1; return [0, 1, 2].map((c) => s[c] / w + (rnd() - 0.5) * sparsi); });
}

/** Galassie: una sfera per repo, i concetti tra le repo che li usano. */
export function galassie(g) {
  const rnd = caso(7), { membri, nomi, punti, raggi } = centriRepo(g, false), posto = [];
  nomi.forEach((r, k) => {
    // al centro la repo, poi i nodi più collegati
    const m = membri.get(r).slice().sort((a, b) => (g.nodi[b].t === "repo") - (g.nodi[a].t === "repo") || g.nodi[b].grado - g.nodi[a].grado);
    m.forEach((i, j) => {
      // direzioni mescolate: raggio e altezza non devono crescere insieme
      const d = direzione(Math.floor(((j * 0.618034) % 1) * m.length), m.length), q = j ? (raggi[k] - 8) * Math.cbrt(j / m.length) + 4 : 0;
      const a = j * 2.4, x = d[0] * Math.cos(a) - d[2] * Math.sin(a), z = d[0] * Math.sin(a) + d[2] * Math.cos(a);
      posto[i] = [punti[k][0] + x * q, punti[k][1] + d[1] * q, punti[k][2] + z * q];
    });
  });
  const liberi = g.nodi.filter((n) => !n.casa).map((n) => n.i);
  const b = baricentri(g, posto, liberi, rnd, 20);
  // i concetti escono dalle sfere, così si vedono tra una e l'altra
  for (const q of b) nomi.forEach((_, k) => {
    const d = Math.hypot(q[0] - punti[k][0], q[1] - punti[k][1], q[2] - punti[k][2]) || 1, min = raggi[k] + 6;
    if (d < min) for (let c = 0; c < 3; c++) q[c] = punti[k][c] + ((q[c] - punti[k][c]) / d) * min;
  });
  separa(b, liberi.map((i) => 5 + Math.sqrt(g.nodi[i].grado)), 12, false);
  liberi.forEach((i, j) => { posto[i] = b[j]; });
  return { pos: appiattisci(g.nodi.length, posto) };
}

/** Strati: repo in alto, documenti e note in mezzo, concetti in basso. */
export function strati(g, altezza = 260) {
  const rnd = caso(11), { membri, nomi, punti, raggi } = centriRepo(g, true), posto = [];
  nomi.forEach((r, k) => {
    const m = membri.get(r).filter((i) => g.nodi[i].t !== "repo").sort((a, b) => g.nodi[b].grado - g.nodi[a].grado);
    m.forEach((i, j) => { const q = (raggi[k] - 8) * Math.sqrt((j + 0.5) / m.length), a = j * AUREO; posto[i] = [punti[k][0] + Math.cos(a) * q, 0, punti[k][2] + Math.sin(a) * q]; });
    for (const i of membri.get(r)) if (g.nodi[i].t === "repo") posto[i] = [punti[k][0], altezza, punti[k][2]];
  });
  const liberi = g.nodi.filter((n) => !n.casa).map((n) => n.i);
  const b = baricentri(g, posto, liberi, rnd, 30);
  separa(b, liberi.map((i) => 7 + Math.sqrt(g.nodi[i].grado)), 40, true);
  liberi.forEach((i, j) => { posto[i] = [b[j][0], -altezza, b[j][2]]; });
  return { pos: appiattisci(g.nodi.length, posto) };
}

/** Costellazioni: forze in 3D, la distanza dipende solo dai legami. La repulsione è stimata su un campione. */
export function costellazioni(g, giri = 320) {
  const n = g.nodi.length, p = galassie(g).pos.map((x) => x * 0.6), v = new Float32Array(n * 3), rnd = caso(3);
  const campione = Math.min(48, n - 1), scala = n / Math.max(1, campione);
  const archi = g.archi.map((e) => ({ a: e.a * 3, b: e.b * 3, f: (e.tipo === "contiene" ? 0.15 : Math.min(1.5, 0.5 + e.peso / 3)) / Math.sqrt(Math.max(1, Math.min(g.nodi[e.a].grado, g.nodi[e.b].grado))) }));
  for (let t = 0; t < giri; t++) {
    const calore = 1 - t / giri;
    for (let i = 0; i < n * 3; i += 3) for (let s = 0; s < campione; s++) {
      const j = Math.floor(rnd() * n) * 3;
      if (j === i) continue;
      const dx = p[i] - p[j], dy = p[i + 1] - p[j + 1], dz = p[i + 2] - p[j + 2];
      const f = (scala * 7) / (dx * dx + dy * dy + dz * dz + 60);
      v[i] += dx * f * 0.1; v[i + 1] += dy * f * 0.1; v[i + 2] += dz * f * 0.1;
    }
    for (const e of archi) {
      const dx = p[e.b] - p[e.a], dy = p[e.b + 1] - p[e.a + 1], dz = p[e.b + 2] - p[e.a + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, f = ((d - 18) / d) * 0.12 * e.f;
      v[e.a] += dx * f; v[e.a + 1] += dy * f; v[e.a + 2] += dz * f; v[e.b] -= dx * f; v[e.b + 1] -= dy * f; v[e.b + 2] -= dz * f;
    }
    for (let i = 0; i < n * 3; i++) {
      v[i] -= p[i] * 0.004;
      const passo = Math.max(-25, Math.min(25, v[i])) * (0.15 + 0.85 * calore);
      p[i] += passo; v[i] *= 0.6;
    }
  }
  return { pos: p };
}

/** Orbite: un nodo al centro, gli altri su sfere a 1, 2, 3… passi di distanza. */
export function orbite(g, centro, vicini) {
  const { passi } = passiDa(centro, vicini), rnd = caso(5), n = g.nodi.length, dir = new Array(n);
  const max = Math.max(1, ...passi), livelli = Array.from({ length: max + 1 }, () => []);
  passi.forEach((d, i) => { if (d >= 0) livelli[d].push(i); });
  const raggi = [0];
  for (let l = 1; l <= max; l++) {
    const lista = livelli[l];
    lista.forEach((i, k) => {
      let d = direzione(k, lista.length);
      if (l > 1) {
        const s = [0, 0, 0];
        for (const j of vicini[i]) if (passi[j] === l - 1) for (let c = 0; c < 3; c++) s[c] += dir[j][c];
        d = s.map((x) => x + (rnd() - 0.5) * 0.8);
      }
      const m = Math.hypot(...d) || 1;
      dir[i] = d.map((x) => x / m);
    });
    // spazio minimo sulla sfera, poi si torna sulla superficie
    const min = Math.min(0.5, 1.5 / Math.sqrt(lista.length));
    if (l > 1) for (let k = 0; k < 6; k++) {
      separa(lista.map((i) => dir[i]), lista.map(() => min / 2), 1, false);
      for (const i of lista) { const m = Math.hypot(...dir[i]) || 1; for (let c = 0; c < 3; c++) dir[i][c] /= m; }
    }
    raggi.push(Math.max(raggi[l - 1] + 90, 7 * Math.sqrt(lista.length)));
  }
  const posto = [];
  // chi non è raggiungibile resta su una sfera esterna
  const fuori = raggi[max] + 140;
  let persi = 0;
  const quanti = passi.filter((d) => d < 0).length;
  for (let i = 0; i < n; i++) posto[i] = passi[i] < 0 ? direzione(persi++, quanti).map((x) => x * fuori) : passi[i] ? dir[i].map((x) => x * raggi[passi[i]]) : [0, 0, 0];
  return { pos: appiattisci(n, posto), raggi: raggi.slice(1), passi };
}

// ---------- Categorie e misure ----------
export const ALTRO = "Altro";
/** Categoria di ogni nodo per il colore scelto: le più numerose, in ordine fisso; il resto è "Altro". */
export function categorie(g, modo, max = 8) {
  const di = { tipo: (n) => n.t, repo: (n) => n.casa || "Concetti condivisi", gruppo: (n) => g.nomiGruppo.get(n.gruppo), stato: (n) => n.stato }[modo];
  const chiave = modo === "gruppo" ? (n) => n.gruppo : di;
  const conta = new Map();
  for (const n of g.nodi) { const k = chiave(n); const c = conta.get(k) || { k, nome: di(n), n: 0 }; c.n++; conta.set(k, c); }
  const neutra = (c) => ["Concetti condivisi", "Senza stato", "Altro stato"].includes(c.nome) && modo !== "gruppo";
  const ordinate = [...conta.values()].sort((a, b) => b.n - a.n || (String(a.nome) < String(b.nome) ? -1 : 1));
  const prime = ordinate.filter((c) => !neutra(c)).slice(0, max);
  const neutre = ordinate.filter(neutra), scelte = new Set([...prime, ...neutre].map((c) => c.k));
  const resto = ordinate.filter((c) => !scelte.has(c.k)).reduce((s, c) => s + c.n, 0);
  const voci = [...prime.map((c, slot) => ({ ...c, slot })), ...neutre.map((c) => ({ ...c, slot: -1 }))];
  if (resto) voci.push({ k: ALTRO, nome: ALTRO, n: resto, slot: -2 });
  const posto = new Map(voci.map((c, i) => [c.k, i]));
  return { voci, di: g.nodi.map((n) => posto.get(chiave(n)) ?? voci.length - 1) };
}
/** Misura da 0 a 1, su scala logaritmica: pochi nodi hanno moltissimi collegamenti. */
export function misura(g, chiave) {
  const max = Math.max(2, ...g.nodi.map((n) => n[chiave]));
  return g.nodi.map((n) => Math.log(Math.max(1, n[chiave])) / Math.log(max));
}
