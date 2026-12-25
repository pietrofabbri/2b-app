// Funzioni pure dell'app: niente DOM, niente rete. Tutte testate in test/lib.test.js.

export const REPO_PREDEFINITA = "2b";

/** Escape HTML: tutto il testo delle note passa da qui prima di diventare HTML. */
export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Su <utente>.github.io propone <utente>/2b; altrove null. */
export function indovinaRepo(hostname) {
  const m = /^([a-z0-9-]+)\.github\.io$/i.exec(hostname || "");
  return m ? `${m[1].toLowerCase()}/${REPO_PREDEFINITA}` : null;
}

/** Valida "proprietario/nome". */
export function repoValida(r) {
  return /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(r || "");
}

/** Link che apre la creazione di un token fine-grained con i campi già compilati (la repo va scelta a mano). */
export function urlNuovoToken(proprietario) {
  const p = new URLSearchParams({
    name: "2b-app",
    description: "App web del second brain: repo del second brain e supervisione, Contents read and write",
    target_name: proprietario || "",
    expires_in: "90",
    contents: "write",
  });
  return `https://github.com/settings/personal-access-tokens/new?${p}`;
}

// ---------- Supervisione ----------
/** La repo della supervisione sta accanto a quella del second brain: utente/2b → utente/supervisione. */
export const repoSupervisione = (repo) => `${repo.split("/")[0]}/supervisione`;

/** Rotta del pannello accettata: "#/" oppure "#/p/<progetto>[/<sezione>]". Tutto il resto diventa "". */
export const rottaPannello = (r) => (/^#\/(p\/[a-z0-9-]+(\/[a-z0-9-]+)?|a\/[a-z0-9-]+|piano|te|claude|elenco)$/i.test(r || "") ? r : "");

/** Indirizzo del pannello, sempre sulla stessa origine dell'app. Nell'URL non c'è mai il token. */
export function indirizzoPannello(pagina, accesso, rotta = "") {
  const u = new URL("../pannello/", pagina);
  u.search = new URLSearchParams({ app: "2b", accesso }).toString();
  u.hash = rottaPannello(rotta);
  return u.href;
}

export function dataISO(d = new Date()) {
  const z = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

export function percorsoOggi(d = new Date()) {
  return `01-giornaliere/${dataISO(d)}.md`;
}

/** "Idea per il kit!" -> "idea-per-il-kit". Toglie accenti, minuscole, trattini. */
export function slug(titolo) {
  return String(titolo)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "nota";
}

export function contenutoNuovaNota(titolo, d = new Date(), tipo = "nota") {
  return `---\ncreato: ${dataISO(d)}\ntipo: ${tipo}\ntags: []\n---\n\n# ${titolo}\n\n`;
}

export function contenutoGiornaliera(d = new Date()) {
  return `---\ncreato: ${dataISO(d)}\ntipo: giornaliera\ntags: [giornaliera]\n---\n\n# ${dataISO(d)}\n\n## Note\n\n- \n`;
}

/** Separa il frontmatter YAML (solo chiave: valore su una riga) dal corpo. */
export function separaFrontmatter(testo) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(testo || "");
  if (!m) return { meta: {}, corpo: testo || "" };
  const meta = {};
  for (const riga of m[1].split(/\r?\n/)) {
    const k = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(riga);
    if (k) meta[k[1]] = k[2];
  }
  return { meta, corpo: testo.slice(m[0].length) };
}

/** Testo UTF-8 <-> base64 (l'API Contents di GitHub usa base64). */
export function utf8InBase64(s) {
  const byte = new TextEncoder().encode(s);
  let bin = "";
  for (let i = 0; i < byte.length; i += 0x8000) bin += String.fromCharCode(...byte.subarray(i, i + 0x8000));
  return btoa(bin);
}
export function base64InUtf8(b64) {
  const bin = atob(String(b64).replace(/\s/g, ""));
  const byte = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(byte);
}

/** Trova il file di una [[nota]]: per percorso esatto, poi per nome file senza .md (ignorando maiuscole). */
export function risolviWikilink(nome, percorsi) {
  const n = String(nome).trim().replace(/\.md$/i, "").toLowerCase();
  const esatto = percorsi.find((p) => p.toLowerCase() === `${n}.md`);
  if (esatto) return esatto;
  return percorsi.find((p) => p.toLowerCase().split("/").pop() === `${n}.md`) || null;
}

/** Un URL è ammesso nei link solo se http(s), mailto, ancora o relativo. Niente javascript:, data: ecc. */
export function urlSicuro(u) {
  const s = String(u).trim();
  if (/^(https?:|mailto:)/i.test(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return null;
  return s;
}

/** Risolve un link relativo (./x.md, ../a/b.md) rispetto al file corrente. */
export function risolviRelativo(base, rel) {
  const parti = base.split("/").slice(0, -1);
  for (const p of rel.split("/")) {
    if (p === "..") parti.pop();
    else if (p !== "." && p !== "") parti.push(p);
  }
  return parti.join("/");
}

function inline(testo, opz) {
  // testo è già escapato. Codice inline prima, poi wikilink, link, grassetto, corsivo.
  const segnaposti = [];
  const tieni = (html) => `\u0000${segnaposti.push(html) - 1}\u0000`;
  let s = testo.replace(/`([^`]+)`/g, (_, c) => tieni(`<code>${c}</code>`));
  s = s.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, nome, etichetta) =>
    tieni(`<a href="#" class="wikilink" data-wikilink="${nome.trim()}">${(etichetta || nome).trim()}</a>`));
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt) => tieni(`<span class="img-alt">[immagine: ${alt}]</span>`));
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (_, etichetta, url) => {
    const vero = urlSicuro(url.replace(/&amp;/g, "&"));
    if (!vero) return etichetta;
    if (/^(https?:|mailto:)/i.test(vero)) return tieni(`<a href="${escapeHtml(vero)}" target="_blank" rel="noopener noreferrer">${etichetta}</a>`);
    return tieni(`<a href="#" class="relativo" data-relativo="${escapeHtml(vero)}">${etichetta}</a>`);
  });
  s = s.replace(/&lt;(https?:\/\/[^\s&]+)&gt;/g, (_, url) => tieni(`<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`));
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/__([^_]+)__/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>").replace(/(^|[\s(])_([^_\s][^_]*)_/g, "$1<em>$2</em>");
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => segnaposti[Number(i)]);
}

/**
 * Markdown -> HTML sicuro. Tutto viene prima escapato: l'HTML scritto nelle note non viene mai eseguito.
 * Supporta: titoli, paragrafi, elenchi (anche [ ]/[x]), citazioni, codice, tabelle semplici, righe, link, [[wikilink]].
 */
export function markdownInHtml(md, opz = {}) {
  const righe = String(md || "").replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let i = 0;
  const para = [];
  const chiudiPara = () => {
    if (para.length) out.push(`<p>${inline(escapeHtml(para.join(" ")), opz)}</p>`);
    para.length = 0;
  };
  while (i < righe.length) {
    const r = righe[i];
    if (/^```/.test(r)) {
      chiudiPara();
      const blocco = [];
      i++;
      while (i < righe.length && !/^```/.test(righe[i])) blocco.push(righe[i++]);
      i++;
      out.push(`<pre><code>${escapeHtml(blocco.join("\n"))}</code></pre>`);
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(r);
    if (h) {
      chiudiPara();
      out.push(`<h${h[1].length}>${inline(escapeHtml(h[2]), opz)}</h${h[1].length}>`);
      i++;
      continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(r)) { chiudiPara(); out.push("<hr>"); i++; continue; }
    if (/^>\s?/.test(r)) {
      chiudiPara();
      const blocco = [];
      while (i < righe.length && /^>\s?/.test(righe[i])) blocco.push(righe[i++].replace(/^>\s?/, ""));
      out.push(`<blockquote>${markdownInHtml(blocco.join("\n"), opz)}</blockquote>`);
      continue;
    }
    if (/^\|.*\|\s*$/.test(r) && i + 1 < righe.length && /^\|[\s:|-]+\|\s*$/.test(righe[i + 1])) {
      chiudiPara();
      const celle = (x) => x.trim().replace(/^\||\|$/g, "").split("|").map((c) => inline(escapeHtml(c.trim()), opz));
      const testa = celle(r);
      i += 2;
      const corpo = [];
      while (i < righe.length && /^\|.*\|\s*$/.test(righe[i])) corpo.push(celle(righe[i++]));
      out.push(`<table><thead><tr>${testa.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${corpo
        .map((rr) => `<tr>${rr.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
      continue;
    }
    const li = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(r);
    if (li) {
      chiudiPara();
      const ordinato = /\d/.test(li[2]);
      const voci = [];
      while (i < righe.length) {
        const m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(righe[i]);
        if (!m) break;
        let t = m[3];
        let spunta = "";
        const c = /^\[( |x|X)\]\s+(.*)$/.exec(t);
        if (c) { spunta = c[1] === " " ? "☐ " : "☑ "; t = c[2]; }
        voci.push(`<li${m[1].length >= 2 ? ' class="annidato"' : ""}>${spunta}${inline(escapeHtml(t), opz)}</li>`);
        i++;
      }
      out.push(ordinato ? `<ol>${voci.join("")}</ol>` : `<ul>${voci.join("")}</ul>`);
      continue;
    }
    if (/^\s*$/.test(r)) { chiudiPara(); i++; continue; }
    para.push(r.trim());
    i++;
  }
  chiudiPara();
  return out.join("\n");
}

/** Cerca nelle righe di _grafo/indice.jsonl (titolo, percorso, sintesi, concetti). Restituisce al massimo `max` risultati. */
export function cerca(voci, domanda, max = 50) {
  const termini = slug(domanda).split("-").filter(Boolean);
  if (!termini.length) return [];
  const punteggio = (v) => {
    const t = slug(v.t || "");
    const resto = slug(`${v.p || ""} ${v.s || ""} ${(v.c || []).join(" ")}`);
    let p = 0;
    for (const x of termini) {
      if (t.includes(x)) p += 3;
      else if (resto.includes(x)) p += 1;
      else return 0;
    }
    return p;
  };
  return voci.map((v) => [punteggio(v), v]).filter(([p]) => p > 0).sort((a, b) => b[0] - a[0]).slice(0, max).map(([, v]) => v);
}

/** Legge _grafo/indice.jsonl tollerando righe vuote o rotte. */
export function leggiJsonl(testo) {
  const out = [];
  for (const r of String(testo || "").split("\n")) {
    if (!r.trim()) continue;
    try { out.push(JSON.parse(r)); } catch { /* riga ignorata */ }
  }
  return out;
}

/** Il token sembra un token GitHub? (non lo valida: lo fa l'API) */
export function sembraToken(t) {
  return /^(github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{20,})$/.test(String(t || "").trim());
}

/** Che cosa è andato storto e che cosa fare. `stato` 0 = GitHub non raggiunto. */
export function spiegaErrore({ status, limite, riprova, message }) {
  if (status === 0) return "GitHub non è raggiungibile: controlla la connessione e riprova";
  if (limite) return `GitHub chiede una pausa per troppe richieste: riprova ${riprova ? `dopo le ${new Date(riprova).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}` : "tra qualche minuto"}`;
  if (status >= 500) return `GitHub ha un problema (errore ${status}): riprova tra poco`;
  return message || `errore ${status}`;
}

const righeInComune = (a, b) => { // coppie [i, j] della sottosequenza comune più lunga
  let inizio = 0, fa = a.length, fb = b.length;
  while (inizio < fa && inizio < fb && a[inizio] === b[inizio]) inizio++;
  while (fa > inizio && fb > inizio && a[fa - 1] === b[fb - 1]) { fa--; fb--; }
  const out = Array.from({ length: inizio }, (_, i) => [i, i]), n = fa - inizio, m = fb - inizio;
  if (n * m <= 4e6) { // oltre, il pezzo in mezzo conta come tutto diverso
    const t = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = a[inizio + i] === b[inizio + j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
    for (let i = 0, j = 0; i < n && j < m;) if (a[inizio + i] === b[inizio + j]) out.push([inizio + i++, inizio + j++]); else if (t[i + 1][j] >= t[i][j + 1]) i++; else j++;
  }
  for (let k = 0; fa + k < a.length; k++) out.push([fa + k, fb + k]);
  return out;
};
/**
 * Unisce due modifiche alla stessa nota partite dallo stesso testo. Dove le due versioni toccano le stesse righe
 * le tiene entrambe, una sotto l'altra e segnate: non si perde mai niente.
 */
export function unisciTesti(base, mio, altro) {
  if (mio === altro || altro === base) return { testo: mio, conflitti: 0 };
  if (mio === base) return { testo: altro, conflitti: 0 };
  const [b, m, l] = [base, mio, altro].map((t) => t.split("\n"));
  const inM = new Map(righeInComune(b, m)), inL = new Map(righeInComune(b, l));
  const fermi = [...b.keys()].filter((i) => inM.has(i) && inL.has(i)).map((i) => [i, inM.get(i), inL.get(i)]);
  fermi.push([b.length, m.length, l.length]);
  const out = []; let [i0, m0, l0] = [0, 0, 0], conflitti = 0;
  for (const [i, x, y] of fermi) {
    const [pb, pm, pl] = [b.slice(i0, i), m.slice(m0, x), l.slice(l0, y)], [B, M, L] = [pb, pm, pl].map((v) => JSON.stringify(v));
    if (M === L || L === B) out.push(...pm);
    else if (M === B) out.push(...pl);
    else { conflitti++; out.push("<<<<<<< scritto qui", ...pm, "=======", ...pl, ">>>>>>> scritto altrove"); }
    if (i < b.length) out.push(b[i]);
    [i0, m0, l0] = [i + 1, x + 1, y + 1];
  }
  return { testo: out.join("\n"), conflitti };
}
