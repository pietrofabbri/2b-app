// Mappa a livelli della vista 3D. Dati inventati.
import { test } from "node:test";
import assert from "node:assert/strict";
import { prepara } from "../src/spazio-dati.js";
import { ambitiAutomatici, briciole, costruisciAlbero, disponiAlbero, leggiAmbiti, legamiDentro, nomeCartella, porte, statiDi, temiDi, titoliBrevi } from "../src/spazio-albero.js";

const nodo = (id, t, r, st = null) => ({ id, l: id, t, r, c: t === "concetto" ? "tema" : null, s: "", u: "", p: "", g: 0, st });
function finto() {
  const nodi = [nodo("c:mele", "concetto", null), nodo("repo:alfa", "repo", "alfa"), nodo("repo:beta", "repo", "beta")], archi = [];
  const doc = (p, st) => nodi.push(nodo(`doc:${p}`, "documento", p.split("/")[0], st)) - 1;
  for (let k = 0; k < 6; k++) archi.push([doc(`alfa/01-basi/f${k}.md`, "attiva"), 0, "menziona", 1]);
  for (let k = 0; k < 90; k++) doc(`alfa/tanti/n${String(k).padStart(2, "0")}.md`);
  doc("alfa/sola/unica.md");
  const b = doc("beta/uno.md"); archi.push([b, 0, "menziona", 1], [b, 3, "link", 2]);
  doc("beta/due.md");
  doc("gamma/x.md"); doc("gamma/y.md");
  return prepara({ nodi, archi });
}
const config = { ambiti: [
  { nome: "Primo", descrizione: "", progetti: [{ nome: "Alfa", contiene: ["alfa"] }, { nome: "Uno", contiene: ["beta/uno.md"] }] },
  { nome: "Secondo", descrizione: "", progetti: [{ nome: "Beta", contiene: ["beta"] }] },
] };
const g = finto(), alb = costruisciAlbero(g, config);
const trova = (nome) => alb.gruppi.find((x) => x.nome === nome);

test("albero: ogni documento sta in un posto solo e nessuno si perde", () => {
  const quanti = g.nodi.filter((n) => n.t === "documento").length;
  assert.equal(alb.radice.tutte.length, quanti);
  assert.equal(new Set(alb.radice.tutte).size, quanti);
});

test("albero: vince la voce più precisa, il resto è da collocare", () => {
  assert.equal(trova("Uno").tutte.length, 1);
  assert.equal(trova("Beta").tutte.length, 1);
  assert.equal(trova("Da collocare").tutte.length, 2);
  assert.equal(trova("Alfa").tinta, trova("Primo").tinta);
});

test("albero: cartelle leggibili, documenti soli e cartelle affollate", () => {
  assert.equal(nomeCartella("04-forma-24"), "Forma 24");
  assert.equal(nomeCartella("2026"), "2026");
  const alfa = trova("Alfa");
  assert.deepEqual(alfa.figli.map((f) => f.nome).sort(), ["Basi", "Tanti"]);
  assert.equal(alfa.foglie.length, 1); // la cartella con un solo documento non crea un livello
  assert.ok(alb.gruppi.every((x) => x.foglie.length <= 40));
  assert.ok(trova("Tanti").figli.length > 1);
  assert.deepEqual(briciole(trova("Basi")).map((x) => x.nome), ["Tutto il 2b", "Primo", "Alfa", "Basi"]);
});

test("configurazione: tollera il disordine, rifiuta ciò che non serve", () => {
  assert.equal(leggiAmbiti("non json"), null);
  assert.equal(leggiAmbiti('{"ambiti":[]}'), null);
  assert.equal(leggiAmbiti({ ambiti: [{ nome: "A", progetti: [{ nome: "P", contiene: ["x/"] }, null] }, {}] }).ambiti[0].progetti[0].contiene[0], "x");
});

test("configurazione: nomi delle cartelle e temi ignorati", () => {
  const c = leggiAmbiti({ nomi: { "alfa": "Archivio" }, temi_ignorati: ["mele"], ambiti: [{ nome: "A", progetti: [{ nome: "P", contiene: ["alfa/01-basi", "gamma"] }] }] });
  const a = costruisciAlbero(g, c);
  assert.ok(a.gruppi.some((x) => x.nome === "Archivio"));
  assert.deepEqual(temiDi(a, a.radice), []);
});

test("senza configurazione gli ambiti si ricavano dai legami", () => {
  const a = costruisciAlbero(g, ambitiAutomatici(g));
  assert.equal(a.radice.tutte.length, alb.radice.tutte.length);
  assert.ok(!a.gruppi.some((x) => x.nome === "Da collocare" && x.tutte.length));
});

test("titoli: l'inizio ripetuto si toglie, quello unico resta", () => {
  assert.deepEqual(titoliBrevi(["Orto · Semine", "Orto · Acqua", "Orto: Lune", "T001 · Prova", "Orto"]), ["Semine", "Acqua", "Lune", "T001 · Prova", "Orto"]);
});

test("legami, porte, temi e stati", () => {
  const l = legamiDentro(alb, trova("Primo"));
  assert.equal(l.length, 1);
  assert.equal(l[0].diretti, 1);
  assert.deepEqual(l[0].temi, [0]);
  assert.equal(porte(alb, trova("Alfa"))[0].gruppo.nome, "Uno");
  assert.deepEqual(porte(alb, alb.radice), []);
  assert.equal(temiDi(alb, trova("Basi"))[0].n, 6);
  assert.equal(statiDi(alb, trova("Basi")).get("In corso"), 6);
});

test("sfere dentro sfere: contenute nel genitore e mai sovrapposte", () => {
  const posti = disponiAlbero(alb);
  for (const x of alb.gruppi) {
    if (!x.tutte.length) continue;
    const cose = [...x.figli.map((f) => [f.x, f.y, f.z, f.r]), ...x.foglie.map((i) => posti[i])];
    cose.forEach((a, i) => {
      assert.ok(a.every(Number.isFinite) && a[3] > 0);
      assert.ok(Math.hypot(a[0] - x.x, a[1] - x.y) + a[3] <= x.r * 1.001, `${x.nome}: fuori dal genitore`);
      for (let j = 0; j < i; j++) assert.ok(Math.hypot(a[0] - cose[j][0], a[1] - cose[j][1]) > (a[3] + cose[j][3]) * 0.97, `${x.nome}: ${i} e ${j} sovrapposti`);
    });
  }
  assert.deepEqual(disponiAlbero(alb), posti);
});
