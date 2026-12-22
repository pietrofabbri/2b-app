// Regole della repo pubblica: solo codice. Mai token, segreti, note o dati personali.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const tutti = (d) => readdirSync(d).flatMap((f) => {
  if ([".git", "node_modules", "dist"].includes(f)) return [];
  const p = join(d, f);
  return statSync(p).isDirectory() ? tutti(p) : [p];
});
const file = tutti(".").filter((p) => !p.startsWith("test/"));

test("nessun token o segreto nei file", () => {
  const sospetti = [/github_pat_[A-Za-z0-9_]{20,}/, /gh[pousr]_[A-Za-z0-9]{30,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /AKIA[0-9A-Z]{16}/, /\bIT\d{2}[A-Z]\d{10}[0-9A-Z]{12}\b/];
  for (const p of file) {
    const t = readFileSync(p, "utf8");
    for (const r of sospetti) assert.ok(!r.test(t), `${p}: contenuto sospetto ${r}`);
  }
});

test("nessuna nota Markdown oltre a README e CLAUDE", () => {
  const md = file.filter((p) => p.endsWith(".md")).sort();
  assert.deepEqual(md, ["CLAUDE.md", "README.md"]);
});

test("CSP rigida e nessuno script inline", () => {
  const html = readFileSync("src/index.html", "utf8");
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /default-src 'none'/);
  assert.match(html, /connect-src https:\/\/api\.github\.com/);
  assert.match(html, /frame-src 'self';/);
  assert.ok(!/script-src[^;]*unsafe/.test(html));
  assert.ok(!/<script(?![^>]*\ssrc=)[^>]*>/.test(html), "script inline trovato");
  assert.ok(!/\son[a-z]+=/i.test(html), "gestore di eventi inline trovato");
  for (const p of file.filter((x) => x.startsWith("src/") && x.endsWith(".js"))) {
    const js = readFileSync(p, "utf8");
    assert.ok(!/style="/.test(js), `${p}: attributo style inline (bloccato dalla CSP)`);
    assert.ok(!/\beval\(|new Function\(/.test(js), `${p}: eval`);
  }
});

test("l'app parla solo con api.github.com", () => {
  for (const p of file.filter((x) => x.startsWith("src/") && x.endsWith(".js"))) {
    const js = readFileSync(p, "utf8");
    for (const m of js.matchAll(/fetch\(\s*([^,)]+)/g)) assert.match(m[1], /API/, `${p}: fetch verso ${m[1]}`);
  }
});
