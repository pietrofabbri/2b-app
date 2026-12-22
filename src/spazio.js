// Motore 3D della vista Spazio: WebGL senza librerie, camera orbitale, etichette su canvas 2D.
// Forma = tipo di nodo. Colore, dimensione, luminosità e posizione li decide chi lo usa (spazio-vista.js).

const FORMA = { documento: 0, concetto: 1, repo: 2, nota: 3 };
const FOCALE = 1.7;

const PROIEZIONE = `
uniform mat3 uRot; uniform vec3 uMira; uniform vec4 uCam; // distanza, larghezza/altezza, vicino, lontano
vec4 proietta(vec3 p, out float z) {
  vec3 e = uRot * (p - uMira);
  z = uCam.x - e.z;
  float n = uCam.z, f = uCam.w;
  return vec4(${FOCALE} * e.x / uCam.y, ${FOCALE} * e.y, ((f + n) * z - 2.0 * f * n) / (f - n), z);
}
float nebbia(float z) { return clamp((z - uCam.x * 0.75) / (uCam.x * 1.5), 0.0, 0.72); }`;

const VS_NODI = `attribute vec3 aPos; attribute vec4 aCol; attribute vec2 aDim;
uniform float uPx; varying vec4 vCol; varying float vForma; varying float vNeb; varying float vPx;
${PROIEZIONE}
void main() {
  float z; gl_Position = proietta(aPos, z);
  if (aDim.x <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  else if (aCol.a < 0.25) gl_Position.z = mix(gl_Position.z, gl_Position.w, 0.9); // chi è spento non copre chi è acceso
  vPx = clamp(2.0 * aDim.x * ${FOCALE} * uPx * 0.5 / max(z, 1.0), 3.0, 180.0);
  gl_PointSize = vPx; vCol = aCol; vForma = aDim.y; vNeb = nebbia(z);
}`;
const FS_NODI = `precision mediump float; varying vec4 vCol; varying float vForma; varying float vNeb; varying float vPx; uniform vec3 uSfondo;
void main() {
  vec2 p = (gl_PointCoord - 0.5) * 2.0; float d;
  if (vForma < 0.5) d = length(p);
  else if (vForma < 1.5) d = abs(p.x) + abs(p.y);
  else if (vForma < 2.5) d = max(abs(p.x), abs(p.y)) * 1.12;
  else d = max(abs(p.x) - p.y * 0.5 + 0.5, p.y * 1.15);
  if (d > 1.0) discard;
  float luce = 1.0 + 0.22 * dot(p, vec2(-0.5, -0.7));
  float bordo = vPx > 7.0 ? smoothstep(1.0, 1.0 - 3.0 / vPx, d) : 1.0;
  vec3 c = mix(uSfondo, vCol.rgb * luce, vCol.a * (1.0 - vNeb));
  gl_FragColor = vec4(mix(uSfondo, c, 0.35 + 0.65 * bordo), 1.0);
}`;
const VS_LINEE = `attribute vec3 aPos; attribute vec4 aCol; varying vec4 vCol; varying float vNeb;
${PROIEZIONE}
void main() { float z; gl_Position = proietta(aPos, z); vCol = aCol; vNeb = nebbia(z); }`;
const FS_LINEE = `precision mediump float; varying vec4 vCol; varying float vNeb;
void main() { gl_FragColor = vec4(vCol.rgb, vCol.a * (1.0 - vNeb)); }`;

export function creaSpazio(contenitore, grafo, { onSeleziona, onApri } = {}) {
  const { nodi, archi } = grafo;
  const canvas = document.createElement("canvas"), sopra = document.createElement("canvas");
  canvas.className = "spazio-gl"; sopra.className = "spazio-etichette";
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Grafo in tre dimensioni. Frecce per ruotare, più e meno per lo zoom. Per scegliere un nodo da tastiera usa il campo Trova.");
  const gl = canvas.getContext("webgl", { antialias: true, alpha: false });
  if (!gl) throw new Error("webgl");
  contenitore.append(canvas, sopra);
  const ctx = sopra.getContext("2d");

  const N = nodi.length;
  const pos = new Float32Array(N * 3), da = new Float32Array(N * 3), verso = new Float32Array(N * 3);
  const col = new Float32Array(N * 4), dim = new Float32Array(N * 2);
  let linee = { indici: new Uint32Array(0), pos: new Float32Array(0), col: new Float32Array(0) };
  let etichette = [], anelli = [], tema = { sfondo: [1, 1, 1], testo: "#000", carta: "#fff", tenue: "#666" };
  let selezionato = -1, sopraNodo = -1, gira = false, fermo = false, raf = 0;
  const cam = { yaw: 0.6, pitch: 0.35, dist: 900, mira: [0, 0, 0] };
  let volo = null, transizione = null;
  const calma = matchMedia("(prefers-reduced-motion: reduce)");

  // ---------- WebGL ----------
  let prog = null;
  function programma(vs, fs) {
    const p = gl.createProgram();
    for (const [tipo, testo] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(tipo);
      gl.shaderSource(s, testo); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) || "shader");
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    return { p, u: (n) => gl.getUniformLocation(p, n), a: (n) => gl.getAttribLocation(p, n) };
  }
  function prepara() {
    prog = { nodi: programma(VS_NODI, FS_NODI), linee: programma(VS_LINEE, FS_LINEE), b: {} };
    for (const n of ["pos", "col", "dim", "lpos", "lcol"]) prog.b[n] = gl.createBuffer();
  }
  prepara();
  canvas.addEventListener("webglcontextlost", (ev) => { ev.preventDefault(); prog = null; });
  canvas.addEventListener("webglcontextrestored", () => { prepara(); chiedi(); });

  const collega = (pr, nome, buf, dati, quanti) => {
    const l = pr.a(nome);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, dati, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, quanti, gl.FLOAT, false, 0, 0);
  };
  const base = () => {
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    return [cy, 0, -sy, -sy * sp, cp, -cy * sp, sy * cp, sp, cy * cp]; // righe: destra, alto, verso chi guarda
  };
  let R = base();
  function proietta(i, w, h) {
    const x = pos[i * 3] - cam.mira[0], y = pos[i * 3 + 1] - cam.mira[1], z = pos[i * 3 + 2] - cam.mira[2];
    const prof = cam.dist - (R[6] * x + R[7] * y + R[8] * z);
    if (prof < 2) return null;
    const k = (FOCALE * h * 0.5) / prof;
    return { x: w / 2 + (R[0] * x + R[1] * y + R[2] * z) * k, y: h / 2 - (R[3] * x + R[4] * y + R[5] * z) * k, z: prof, r: Math.max(1.5, dim[i * 2] * k) };
  }

  function disegna() {
    if (!prog) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    for (const c of [canvas, sopra]) if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    R = base();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(...tema.sfondo, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const comune = (pr) => {
      gl.useProgram(pr.p);
      gl.uniformMatrix3fv(pr.u("uRot"), false, [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]]);
      gl.uniform3fv(pr.u("uMira"), cam.mira);
      gl.uniform4f(pr.u("uCam"), cam.dist, w / h, 2, cam.dist + 6000);
    };
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    comune(prog.nodi);
    gl.uniform1f(prog.nodi.u("uPx"), canvas.height);
    gl.uniform3fv(prog.nodi.u("uSfondo"), tema.sfondo);
    collega(prog.nodi, "aPos", prog.b.pos, pos, 3); collega(prog.nodi, "aCol", prog.b.col, col, 4); collega(prog.nodi, "aDim", prog.b.dim, dim, 2);
    gl.drawArrays(gl.POINTS, 0, N);
    for (const a of ["aPos", "aCol", "aDim"]) gl.disableVertexAttribArray(prog.nodi.a(a));

    for (let k = 0; k < linee.indici.length; k++) { const s = linee.indici[k] * 3; linee.pos[k * 3] = pos[s]; linee.pos[k * 3 + 1] = pos[s + 1]; linee.pos[k * 3 + 2] = pos[s + 2]; }
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    comune(prog.linee);
    if (linee.indici.length) {
      collega(prog.linee, "aPos", prog.b.lpos, linee.pos, 3); collega(prog.linee, "aCol", prog.b.lcol, linee.col, 4);
      gl.drawArrays(gl.LINES, 0, linee.indici.length);
      for (const a of ["aPos", "aCol"]) gl.disableVertexAttribArray(prog.linee.a(a));
    }
    gl.depthMask(true);
    scriviEtichette(w, h, dpr);
  }

  function scriviEtichette(w, h, dpr) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    // sfere di riferimento delle orbite: il contorno di una sfera è un cerchio intorno al centro
    const centro = [0, 1, 2].map((c) => -cam.mira[c]);
    const prof = cam.dist - (R[6] * centro[0] + R[7] * centro[1] + R[8] * centro[2]);
    ctx.font = "12px system-ui, sans-serif"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
    if (prof > 2) anelli.forEach((r, i) => {
      if (r >= prof * 0.98) return;
      const k = (FOCALE * h * 0.5) / prof, q = (r * k) / Math.sqrt(1 - (r / prof) ** 2);
      const x = w / 2 + (R[0] * centro[0] + R[1] * centro[1] + R[2] * centro[2]) * k, y = h / 2 - (R[3] * centro[0] + R[4] * centro[1] + R[5] * centro[2]) * k;
      ctx.strokeStyle = tema.tenue; ctx.globalAlpha = 0.45; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x, y, q, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1; ctx.fillStyle = tema.tenue; ctx.textAlign = "center";
      ctx.fillText(i ? `${i + 1} passi` : "1 passo", x, y - q - 8);
    });
    ctx.textAlign = "left";
    const occupati = [];
    const lista = sopraNodo >= 0 ? [sopraNodo, ...etichette] : etichette;
    const visti = new Set();
    for (const i of lista) {
      if (occupati.length >= 45) break;
      if (visti.has(i) || dim[i * 2] <= 0) continue;
      visti.add(i);
      const p = proietta(i, w, h);
      if (!p || p.x < -20 || p.x > w || p.y < 0 || p.y > h) continue;
      const forte = i === selezionato || i === sopraNodo;
      ctx.font = `${forte ? "600 13px" : "12px"} system-ui, sans-serif`;
      const testo = nodi[i].l.length > 46 ? `${nodi[i].l.slice(0, 45)}…` : nodi[i].l;
      const lw = ctx.measureText(testo).width;
      const x = Math.min(p.x + Math.min(p.r, 60) + 5, w - lw - 4), y = p.y;
      const q = [x - 3, y - 9, x + lw + 3, y + 9];
      if (!forte && occupati.some((o) => q[0] < o[2] && q[2] > o[0] && q[1] < o[3] && q[3] > o[1])) continue;
      occupati.push(q);
      ctx.lineWidth = 4; ctx.strokeStyle = tema.carta; ctx.strokeText(testo, x, y);
      ctx.fillStyle = tema.testo; ctx.fillText(testo, x, y);
      if (forte) { ctx.lineWidth = 2; ctx.strokeStyle = tema.testo; ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 4, 0, Math.PI * 2); ctx.stroke(); }
    }
  }

  // ---------- Animazione: si ridisegna solo quando serve ----------
  const dolce = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  function chiedi() { if (!raf && !fermo) raf = requestAnimationFrame(ciclo); }
  let ultimo = 0;
  function ciclo(ora) {
    raf = 0;
    if (fermo) return;
    let ancora = false;
    if (transizione) {
      transizione.t0 ??= ora;
      const t = Math.min(1, (ora - transizione.t0) / transizione.ms), k = dolce(t);
      for (let i = 0; i < N * 3; i++) pos[i] = da[i] + (verso[i] - da[i]) * k;
      if (t < 1) ancora = true; else transizione = null;
    }
    if (volo) {
      volo.t0 ??= ora;
      const t = Math.min(1, (ora - volo.t0) / volo.ms), k = dolce(t);
      for (let c = 0; c < 3; c++) cam.mira[c] = volo.da[c] + (volo.a[c] - volo.da[c]) * k;
      cam.dist = volo.d0 * (volo.d1 / volo.d0) ** k;
      if (t < 1) ancora = true; else volo = null;
    }
    if (gira) { cam.yaw += Math.min(50, ora - ultimo) * 0.00012; ancora = true; }
    ultimo = ora;
    disegna();
    if (ancora) chiedi();
  }

  function vola(mira, dist, ms = 800) { volo = { da: cam.mira.slice(), a: Array.from(mira), d0: cam.dist, d1: Math.max(30, dist), ms: calma.matches ? 0.01 : ms }; chiedi(); }
  /** Inquadra i nodi visibili (o quelli indicati), lasciando fuori le code più lontane. */
  function inquadra(quali, ms) {
    const lista = (quali || nodi.map((n) => n.i)).filter((i) => dim[i * 2] > 0);
    if (!lista.length) return;
    const coda = quali ? 0 : 0.02;
    const c = [0, 1, 2].map((k) => {
      const v = lista.map((i) => verso[i * 3 + k]).sort((a, b) => a - b), q = Math.floor((v.length - 1) * coda);
      return (v[q] + v[v.length - 1 - q]) / 2;
    });
    const d = lista.map((i) => Math.hypot(verso[i * 3] - c[0], verso[i * 3 + 1] - c[1], verso[i * 3 + 2] - c[2])).sort((a, b) => a - b);
    const raggio = Math.max(40, d[Math.floor((d.length - 1) * (quali ? 1 : 0.97))]);
    const stretto = Math.min(1, canvas.clientWidth / Math.max(1, canvas.clientHeight));
    vola(c, (raggio * FOCALE * 0.9) / stretto + raggio * 0.2, ms);
  }

  // ---------- Interazione ----------
  const nodoIn = (cx, cy) => {
    const q = canvas.getBoundingClientRect(), x = cx - q.left, y = cy - q.top;
    let meglio = -1, voto = Infinity;
    for (let i = 0; i < N; i++) {
      if (dim[i * 2] <= 0) continue;
      const p = proietta(i, q.width, q.height);
      if (!p) continue;
      const d = Math.hypot(p.x - x, p.y - y), presa = Math.max(p.r, 9);
      if (d > presa) continue;
      const v = p.z + (d > p.r ? cam.dist * 0.3 : 0) + (col[i * 4 + 3] < 0.3 ? cam.dist : 0); // prima chi è davanti e acceso
      if (v < voto) { voto = v; meglio = i; }
    }
    return meglio;
  };
  const dita = new Map();
  let mosso = 0, pizzico = null, ultimoTocco = { t: 0, n: -1 };
  const sposta = (dx, dy) => {
    const k = (2 * cam.dist) / (FOCALE * canvas.clientHeight);
    volo = null;
    for (let c = 0; c < 3; c++) cam.mira[c] += (-dx * R[c] + dy * R[3 + c]) * k;
  };
  const zoom = (f) => { volo = null; cam.dist = Math.min(8000, Math.max(20, cam.dist * f)); chiedi(); };
  canvas.addEventListener("pointerdown", (ev) => {
    canvas.setPointerCapture(ev.pointerId);
    if (!dita.size) mosso = 0;
    dita.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    pizzico = null;
  });
  canvas.addEventListener("pointermove", (ev) => {
    const p = dita.get(ev.pointerId);
    if (!p) {
      if (ev.pointerType === "touch") return;
      const n = nodoIn(ev.clientX, ev.clientY);
      if (n !== sopraNodo) { sopraNodo = n; canvas.style.cursor = n >= 0 ? "pointer" : "grab"; chiedi(); }
      return;
    }
    const dx = ev.clientX - p.x, dy = ev.clientY - p.y;
    p.x = ev.clientX; p.y = ev.clientY; mosso += Math.abs(dx) + Math.abs(dy);
    if (dita.size === 2) {
      mosso += 10;
      const [a, b] = [...dita.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      if (pizzico) zoom(pizzico / d);
      pizzico = d;
      sposta(dx / 2, dy / 2);
    } else if (ev.shiftKey || ev.buttons & 2) sposta(dx, dy);
    else if (mosso > 4) { cam.yaw -= dx * 0.006; cam.pitch = Math.min(1.55, Math.max(-1.55, cam.pitch + dy * 0.006)); }
    chiedi();
  });
  canvas.addEventListener("pointerup", (ev) => {
    dita.delete(ev.pointerId); pizzico = null;
    if (dita.size || mosso > 6) return;
    const n = nodoIn(ev.clientX, ev.clientY), ora = performance.now();
    if (n >= 0 && n === ultimoTocco.n && ora - ultimoTocco.t < 400) { onApri?.(nodi[n]); return; }
    ultimoTocco = { t: ora, n };
    onSeleziona?.(n);
  });
  canvas.addEventListener("pointercancel", (ev) => { dita.delete(ev.pointerId); pizzico = null; });
  canvas.addEventListener("pointerleave", () => { if (sopraNodo >= 0) { sopraNodo = -1; chiedi(); } });
  canvas.addEventListener("contextmenu", (ev) => ev.preventDefault());
  canvas.addEventListener("wheel", (ev) => { ev.preventDefault(); zoom(Math.exp(ev.deltaY * 0.0012)); }, { passive: false });
  canvas.addEventListener("keydown", (ev) => {
    const mosse = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] };
    if (mosse[ev.key]) { cam.yaw += mosse[ev.key][0]; cam.pitch = Math.min(1.55, Math.max(-1.55, cam.pitch + mosse[ev.key][1])); }
    else if (ev.key === "+" || ev.key === "=") zoom(0.85);
    else if (ev.key === "-") zoom(1.18);
    else return;
    ev.preventDefault(); chiedi();
  });
  const misure = new ResizeObserver(() => chiedi());
  misure.observe(contenitore);

  return {
    /** Nuove posizioni: i nodi ci arrivano muovendosi, così si segue dove va ciascuno. */
    disponi(nuove, { subito = false, anelli: r = [], yaw, pitch } = {}) {
      da.set(pos); verso.set(nuove); anelli = r;
      if (yaw !== undefined) cam.yaw = yaw;
      if (pitch !== undefined) cam.pitch = pitch;
      transizione = { ms: subito || calma.matches ? 0.01 : 1100 };
      chiedi();
    },
    /** aspetto: colori [r,g,b] 0-1, accesi 0-1, raggi (0 = nascosto); legami: [{arco, alfa, colore?}]. */
    aspetto({ colori, accesi, raggi, legami, etichette: et, scelto, tema: t }) {
      tema = t; etichette = et; selezionato = scelto;
      for (let i = 0; i < N; i++) { col.set(colori[i], i * 4); col[i * 4 + 3] = accesi[i]; dim[i * 2] = raggi[i]; dim[i * 2 + 1] = FORMA[nodi[i].t] ?? 0; }
      linee = { indici: new Uint32Array(legami.length * 2), pos: new Float32Array(legami.length * 6), col: new Float32Array(legami.length * 8) };
      legami.forEach(({ arco, alfa, colore }, k) => {
        const e = archi[arco];
        linee.indici[k * 2] = e.a; linee.indici[k * 2 + 1] = e.b;
        linee.col.set(colore || colori[e.a], k * 8); linee.col[k * 8 + 3] = alfa;
        linee.col.set(colore || colori[e.b], k * 8 + 4); linee.col[k * 8 + 7] = alfa;
      });
      chiedi();
    },
    inquadra,
    vaiA(i, dist = 170) { vola(verso.subarray(i * 3, i * 3 + 3), Math.min(cam.dist, dist)); },
    gira(si) { gira = si; chiedi(); },
    distruggi() { fermo = true; cancelAnimationFrame(raf); misure.disconnect(); gl.getExtension("WEBGL_lose_context")?.loseContext(); canvas.remove(); sopra.remove(); },
  };
}
