import { test } from "node:test";
import assert from "node:assert/strict";
import {
  escapeHtml, indovinaRepo, repoValida, urlNuovoToken, percorsoOggi, slug, contenutoNuovaNota,
  separaFrontmatter, utf8InBase64, base64InUtf8, risolviWikilink, urlSicuro, risolviRelativo,
  markdownInHtml, cerca, leggiJsonl, sembraToken, repoSupervisione, rottaPannello, indirizzoPannello, unisciTesti, spiegaErrore,
} from "../src/lib.js";

test("escape HTML", () => {
  assert.equal(escapeHtml(`<a href="x">'&`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;");
});

test("indovina la repo da <utente>.github.io", () => {
  assert.equal(indovinaRepo("pietrofabbri.github.io"), "pietrofabbri/2b");
  assert.equal(indovinaRepo("localhost"), null);
});

test("repo valida", () => {
  assert.ok(repoValida("utente/2b"));
  assert.ok(!repoValida("utente"));
  assert.ok(!repoValida("../x/y"));
});

test("link del token: fine-grained, 90 giorni, contents write", () => {
  const u = new URL(urlNuovoToken("utente"));
  assert.equal(u.origin + u.pathname, "https://github.com/settings/personal-access-tokens/new");
  assert.equal(u.searchParams.get("expires_in"), "90");
  assert.equal(u.searchParams.get("contents"), "write");
  assert.equal(u.searchParams.get("target_name"), "utente");
});

test("supervisione: repo, rotte accettate e indirizzo sulla stessa origine", () => {
  assert.equal(repoSupervisione("utente/2b"), "utente/supervisione");
  assert.equal(rottaPannello("#/p/orto-di-casa/roadmap"), "#/p/orto-di-casa/roadmap");
  assert.equal(rottaPannello("#/piano"), "#/piano");
  for (const r of ["", undefined, "#/", "#/pianoforte", "#/a/", "#/p/", "#/p/../x", "#/p/a/b/c", '#/p/"><img>', "javascript:alert(1)"]) assert.equal(rottaPannello(r), "");
  assert.equal(indirizzoPannello("https://utente.github.io/2b-app/#/supervisione", "app", "#/p/orto"), "https://utente.github.io/pannello/?app=2b&accesso=app#/p/orto");
  assert.equal(new URL(indirizzoPannello("https://utente.github.io/2b-app/", "app", "//altro.example")).origin, "https://utente.github.io");
});

test("nota di oggi e slug", () => {
  assert.equal(percorsoOggi(new Date(2026, 10, 7)), "01-giornaliere/2026-11-07.md");
  assert.equal(slug("Perché è così? Idea n°1!"), "perche-e-cosi-idea-n-1");
  assert.equal(slug("!!!"), "nota");
  assert.match(contenutoNuovaNota("Prova", new Date(2026, 0, 2)), /^---\ncreato: 2026-01-02\ntipo: nota\n/);
});

test("frontmatter", () => {
  const { meta, corpo } = separaFrontmatter("---\ncreato: 2026-01-01\ntags: [a]\n---\n# Ciao\n");
  assert.deepEqual(meta, { creato: "2026-01-01", tags: "[a]" });
  assert.equal(corpo, "# Ciao\n");
  assert.equal(separaFrontmatter("niente").corpo, "niente");
});

test("base64 UTF-8 andata e ritorno", () => {
  const s = "Perché ☕ — note «belle»";
  assert.equal(base64InUtf8(utf8InBase64(s)), s);
});

test("wikilink e link relativi", () => {
  const f = ["inizia-qui.md", "20-aree/mappa-aree.md", "00-inbox/Idea.md"];
  assert.equal(risolviWikilink("mappa-aree", f), "20-aree/mappa-aree.md");
  assert.equal(risolviWikilink("idea", f), "00-inbox/Idea.md");
  assert.equal(risolviWikilink("manca", f), null);
  assert.equal(risolviRelativo("30-risorse/a/b.md", "../c.md"), "30-risorse/c.md");
  assert.equal(risolviRelativo("x.md", "./y.md"), "y.md");
});

test("URL pericolosi bloccati", () => {
  assert.equal(urlSicuro("javascript:alert(1)"), null);
  assert.equal(urlSicuro("data:text/html,x"), null);
  assert.equal(urlSicuro("https://a.it"), "https://a.it");
  assert.equal(urlSicuro("../a.md"), "../a.md");
});

test("markdown: l'HTML nelle note non viene mai eseguito", () => {
  const h = markdownInHtml('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[x](javascript:alert(1))');
  assert.ok(!h.includes("<script"));
  assert.ok(!h.includes("<img"));
  assert.ok(!/href="javascript/i.test(h));
});

test("markdown: elementi principali", () => {
  const h = markdownInHtml("# Titolo\n\nTesto **forte** e *corsivo* con `codice` e [[mappa-aree|Aree]].\n\n- [ ] uno\n- [x] due\n\n> citazione\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n```\n<b>\n```\n\n[sito](https://example.org) e [rel](../a.md)");
  assert.match(h, /<h1>Titolo<\/h1>/);
  assert.match(h, /<strong>forte<\/strong>/);
  assert.match(h, /<em>corsivo<\/em>/);
  assert.match(h, /<code>codice<\/code>/);
  assert.match(h, /data-wikilink="mappa-aree">Aree<\/a>/);
  assert.match(h, /☐ uno/);
  assert.match(h, /☑ due/);
  assert.match(h, /<blockquote>/);
  assert.match(h, /<td>1<\/td>/);
  assert.match(h, /<pre><code>&lt;b&gt;<\/code><\/pre>/);
  assert.match(h, /href="https:\/\/example.org" target="_blank" rel="noopener noreferrer"/);
  assert.match(h, /data-relativo="..\/a.md"/);
});

test("ricerca nell'indice", () => {
  const voci = leggiJsonl('{"p":"a.md","t":"Meditazione e scuola","s":"","c":[]}\nrotta\n{"p":"b.md","t":"Altro","s":"parla di meditazione","c":[]}\n');
  assert.equal(voci.length, 2);
  const r = cerca(voci, "meditazione");
  assert.equal(r[0].p, "a.md");
  assert.equal(r.length, 2);
  assert.equal(cerca(voci, "meditazione scuola").length, 1);
  assert.equal(cerca(voci, "").length, 0);
});

test("forma del token", () => {
  assert.ok(sembraToken("github_pat_" + "A".repeat(40)));
  assert.ok(!sembraToken("password"));
});

test("unisciTesti: modifiche in punti diversi si uniscono, negli stessi punti restano tutte e due", () => {
  const base = "uno\ndue\ntre\nquattro";
  assert.deepEqual(unisciTesti(base, "UNO\ndue\ntre\nquattro", "uno\ndue\ntre\nquattro\ncinque"), { testo: "UNO\ndue\ntre\nquattro\ncinque", conflitti: 0 });
  assert.deepEqual(unisciTesti(base, base, "x"), { testo: "x", conflitti: 0 });
  assert.deepEqual(unisciTesti(base, "uno\ntre\nquattro", "uno\ndue\ntre\n4"), { testo: "uno\ntre\n4", conflitti: 0 });
  const r = unisciTesti(base, "uno\nmio\ntre\nquattro", "uno\naltro\ntre\nquattro");
  assert.equal(r.conflitti, 1);
  assert.equal(r.testo, "uno\n<<<<<<< scritto qui\nmio\n=======\naltro\n>>>>>>> scritto altrove\ntre\nquattro");
  assert.equal(unisciTesti("", "a", "b").conflitti, 1);
});

test("unisciTesti: su testi a caso nessuna riga aggiunta si perde", () => {
  let seme = 7; const caso = (n) => (seme = (seme * 16807) % 2147483647) % n;
  for (let giro = 0; giro < 400; giro++) {
    const base = Array.from({ length: caso(12) }, () => `r${caso(5)}`);
    const cambia = (chi) => { const v = base.slice(); for (let k = caso(4); k >= 0; k--) { if (caso(3)) v.splice(caso(v.length + 1), 0, `${chi}${giro}-${k}`); else if (v.length) v.splice(caso(v.length), 1); } return v; };
    const [mio, altro] = [cambia("m"), cambia("a")], fuso = unisciTesti(base.join("\n"), mio.join("\n"), altro.join("\n")).testo.split("\n");
    for (const riga of [...mio, ...altro].filter((x) => /-/.test(x))) assert.ok(fuso.includes(riga), `${riga} persa al giro ${giro}`);
  }
});

test("spiegaErrore: dice che cosa fare", () => {
  assert.match(spiegaErrore({ status: 0 }), /connessione/);
  assert.match(spiegaErrore({ status: 403, limite: true, riprova: Date.now() }), /pausa.*dopo le \d\d:\d\d/);
  assert.match(spiegaErrore({ status: 502 }), /502/);
});
