// Calcoli della vista 3D. Dati inventati.
import { test } from "node:test";
import assert from "node:assert/strict";
import { prepara, comunita, gruppoStato, adiacenze, percorso, passiDa, galassie, strati, costellazioni, orbite, categorie, misura } from "../src/spazio-dati.js";

const nodo = (id, t, r, st = null) => ({ id, l: id, t, r, c: null, s: "", u: "", p: "", g: 0, st });
function finto() {
  const nodi = [nodo("c:mele", "concetto", null), nodo("c:pere", "concetto", null), nodo("repo:alfa", "repo", "alfa"), nodo("repo:beta", "repo", "beta")];
  const archi = [];
  for (const [r, repo, c] of [["alfa", 2, 0], ["beta", 3, 1]]) for (let k = 0; k < 12; k++) {
    const i = nodi.push(nodo(`doc:${r}/${k}`, k % 2 ? "nota" : "documento", r, k === 0 ? "attiva" : null)) - 1;
    archi.push([repo, i, "contiene", 0.5], [i, c, "menziona", 2]);
    if (k) archi.push([i, i - 1, "link", 2]);
  }
  archi.push([4, 1, "menziona", 1]); // alfa/0 parla anche di pere: unisce le due repo
  return { nodi, archi };
}
const g = prepara(finto());
const punto = (p, i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
const dist = (p, a, b) => Math.hypot(...punto(p, a).map((x, c) => x - p[b * 3 + c]));

test("prepara: gradi, repo unite e archi rotti", () => {
  assert.equal(g.nodi[0].ponte, 1);
  assert.equal(g.nodi[1].ponte, 2);
  assert.equal(g.nodi[0].grado, 12);
  const rotto = finto();
  rotto.archi.push([0, 9999, "link", 1], [0, 0, "link", 1]);
  assert.equal(prepara(rotto).archi.length, g.archi.length);
});

test("gruppoStato riduce gli stati scritti a mano", () => {
  assert.equal(gruppoStato("attiva"), "In corso");
  assert.equal(gruppoStato("Realizzata"), "Concluso");
  assert.equal(gruppoStato("bozza-da-adattare"), "In attesa");
  assert.equal(gruppoStato("superato"), "Superato");
  assert.equal(gruppoStato(null), "Senza stato");
  assert.equal(gruppoStato("boh"), "Altro stato");
});

test("comunità: separa due gruppi legati da un solo arco", () => {
  const a = [];
  for (const b of [0, 5]) for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) a.push({ a: b + i, b: b + j, peso: 1 });
  a.push({ a: 0, b: 5, peso: 1 });
  const c = comunita(10, a);
  assert.equal(new Set(c.slice(0, 5)).size, 1);
  assert.equal(new Set(c.slice(5)).size, 1);
  assert.notEqual(c[0], c[5]);
  assert.deepEqual(comunita(3, []).length, 3);
});

test("percorso più breve, e null se non esiste", () => {
  const v = adiacenze(5, [{ a: 0, b: 1 }, { a: 1, b: 2 }, { a: 2, b: 3 }, { a: 0, b: 3 }]);
  assert.equal(percorso(0, 2, v).length, 3);
  assert.deepEqual(percorso(0, 3, v), [0, 3]);
  assert.equal(percorso(0, 4, v), null);
  assert.deepEqual(passiDa(0, v).passi, [0, 1, 2, 1, -1]);
});

test("geometrie: posizioni finite, diverse e ripetibili", () => {
  for (const f of [galassie, strati, costellazioni]) {
    const p = f(g).pos;
    assert.equal(p.length, g.nodi.length * 3);
    assert.ok(p.every(Number.isFinite), f.name);
    assert.deepEqual(f(g).pos, p, `${f.name}: non ripetibile`);
    for (let i = 0; i < g.nodi.length; i++) for (let j = 0; j < i; j++) assert.ok(dist(p, i, j) > 0.5, `${f.name}: ${i} e ${j} sovrapposti`);
  }
});

test("strati: un piano per tipo", () => {
  const p = strati(g).pos;
  assert.ok(p[2 * 3 + 1] > p[4 * 3 + 1] && p[4 * 3 + 1] > p[1]);
});

test("costellazioni: i collegati stanno più vicini degli altri", () => {
  const p = costellazioni(g).pos, legati = new Set(g.archi.map((e) => `${Math.min(e.a, e.b)},${Math.max(e.a, e.b)}`));
  const m = [[0, 0], [0, 0]];
  for (let i = 0; i < g.nodi.length; i++) for (let j = i + 1; j < g.nodi.length; j++) { const q = m[legati.has(`${i},${j}`) ? 0 : 1]; q[0] += dist(p, i, j); q[1]++; }
  assert.ok(m[0][0] / m[0][1] < m[1][0] / m[1][1]);
});

test("orbite: la distanza dal centro è il numero di passi, chi è isolato resta fuori", () => {
  const d = finto();
  d.nodi.push(nodo("c:sola", "concetto", null));
  const h = prepara(d), { pos, raggi, passi } = orbite(h, 0, adiacenze(h.nodi.length, h.archi));
  assert.deepEqual(punto(pos, 0), [0, 0, 0]);
  passi.forEach((k, i) => { if (k > 0) assert.ok(Math.abs(Math.hypot(...punto(pos, i)) - raggi[k - 1]) < 0.1); });
  assert.ok(Math.hypot(...punto(pos, h.nodi.length - 1)) > raggi.at(-1));
});

test("grafi minimi: un nodo solo o nessun arco", () => {
  const uno = prepara({ nodi: [nodo("c:a", "concetto", null)], archi: [] });
  for (const f of [galassie, strati, costellazioni]) assert.ok(f(uno).pos.every(Number.isFinite));
  assert.ok(orbite(uno, 0, [[]]).pos.every(Number.isFinite));
});

test("categorie: al massimo 8 colori, il resto in Altro", () => {
  const d = { nodi: Array.from({ length: 12 }, (_, i) => nodo(`repo:r${i}`, "repo", `r${i}`)), archi: [] };
  const c = categorie(prepara(d), "repo");
  assert.equal(c.voci.filter((v) => v.slot >= 0).length, 8);
  assert.equal(c.voci.at(-1).n, 4);
  assert.equal(c.di.length, 12);
  assert.ok(misura(g, "grado").every((x) => x >= 0 && x <= 1));
});
