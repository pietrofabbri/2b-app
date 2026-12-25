// Motore 3D della vista Spazio: WebGL senza librerie, camera orbitale, etichette su canvas 2D.
// Forma = tipo di nodo. Colore, dimensione, luminosità e posizione li decide chi lo usa (spazio-vista.js).

const FORMA = { documento: 0, concetto: 1, repo: 2, nota: 3 };
const FOCALE = 1.7;

const VS_GUSCI = `attribute vec3 aPos; attribute vec2 aAng; attribute float aR; attribute vec4 aCol;
varying vec4 vCol; varying vec2 vAng;
uniform mat3 uRot; uniform vec3 uMira; uniform vec4 uCam;
void main() {
  vec3 e = uRot * (aPos - uMira); e.xy += aAng * aR;
  float z = uCam.x - e.z;
  gl_Position = vec4(${FOCALE} * e.x / uCam.y, ${FOCALE} * e.y, 0.0, z); vCol = aCol; vAng = aAng;
}`;
const FS_GUSCI = `precision mediump float; varying vec4 vCol; varying vec2 vAng;
void main() {
  float d = length(vAng); if (d > 1.0) discard;
  float bordo = pow(d, 5.0), lucido = max(0.0, 1.0 - length(vAng - vec2(-0.35, 0.45)) * 1.5);
  gl_FragColor = vec4(mix(vCol.rgb, vec3(1.0), lucido * 0.35), vCol.a * (0.16 + 0.5 * bordo) * (1.0 - smoothstep(0.985, 1.0, d)));
}`;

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
  vPx = clamp(2.0 * aDim.x * ${FOCALE} * uPx * 0.5 / max(z, 0.001), 3.0, 180.0);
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

export function creaSpazio(contenitore, grafo, { onSeleziona, onApri, onGuscio, onSopra, onEsci, livelli = false, titoli = null } = {}) {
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
  const col = new Float32Array(N * 4), dim = new Float32Array(N * 2), colV = new Float32Array(N * 4), dimV = new Float32Array(N);
  const accesoV = (i) => colV[i * 4 + 3];
  let linee = { indici: new Uint32Array(0), pos: new Float32Array(0), col: new Float32Array(0) };
  let etichette = [], anelli = [], tema = { sfondo: [1, 1, 1], testo: "#000", carta: "#fff", tenue: "#666" };
  let selezionato = -1, sopraNodo = -1, gira = false, fermo = false, raf = 0;
  const cam = { yaw: 0.6, pitch: 0.35, dist: 900, mira: [0, 0, 0] };
  let volo = null, transizione = null, sfuma = null, attesaLivello = 0;
  // Mappa a livelli: gusci = sfere trasparenti, ponti = legami tra sfere, prendibili = nodi che rispondono al puntatore
  let gusci = [], ponti = [], prendibili = null, contenitoreAttuale = null, sopraGuscio = null;
  const ondeggia = { x: 0, y: 0 };
  /** Si sta arrivando a un altro livello: finché non è finito il gesto che l'ha chiesto non sposta la vista. */
  const inArrivo = () => livelli && (performance.now() < attesaLivello || !!volo?.livello);
  const vicino = () => cam.dist * (livelli ? 0.05 : 0.002);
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
    prog = { nodi: programma(VS_NODI, FS_NODI), linee: programma(VS_LINEE, FS_LINEE), gusci: programma(VS_GUSCI, FS_GUSCI), b: {} };
    for (const n of ["pos", "col", "dim", "lpos", "lcol", "gpos", "gang", "gr", "gcol"]) prog.b[n] = gl.createBuffer();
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
    const yw = cam.yaw + ondeggia.x, pt = cam.pitch + ondeggia.y;
    const cy = Math.cos(yw), sy = Math.sin(yw), cp = Math.cos(pt), sp = Math.sin(pt);
    return [cy, 0, -sy, -sy * sp, cp, -cy * sp, sy * cp, sp, cy * cp]; // righe: destra, alto, verso chi guarda
  };
  let R = base();
  const proietta = (i, w, h) => proiettaPunto(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], dim[i * 2], w, h);
  function proiettaPunto(px, py, pz, raggio, w, h) {
    const x = px - cam.mira[0], y = py - cam.mira[1], z = pz - cam.mira[2];
    const prof = cam.dist - (R[6] * x + R[7] * y + R[8] * z);
    if (prof < vicino()) return null;
    const k = (FOCALE * h * 0.5) / prof;
    return { x: w / 2 + (R[0] * x + R[1] * y + R[2] * z) * k, y: h / 2 - (R[3] * x + R[4] * y + R[5] * z) * k, z: prof, r: Math.max(1.5, raggio * k) };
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
      gl.uniform4f(pr.u("uCam"), cam.dist, w / h, vicino(), livelli ? cam.dist * 4 : cam.dist + 6000);
    };
    if (gusci.length) disegnaGusci(comune);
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

  function disegnaGusci(comune) {
    const prof = (s) => R[6] * s.x + R[7] * s.y + R[8] * s.z, lista = gusci.filter((s) => s.a > 0.004).sort((a, b) => prof(a) - prof(b));
    const n = lista.length, p = new Float32Array(n * 18), ang = new Float32Array(n * 12), r = new Float32Array(n * 6), c = new Float32Array(n * 24);
    const Q = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
    lista.forEach((s, k) => {
      ang.set(Q, k * 12);
      for (let v = 0; v < 6; v++) { p.set([s.x, s.y, s.z], k * 18 + v * 3); r[k * 6 + v] = s.r; c.set([...s.colore, s.a], k * 24 + v * 4); }
    });
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    comune(prog.gusci);
    collega(prog.gusci, "aPos", prog.b.gpos, p, 3); collega(prog.gusci, "aAng", prog.b.gang, ang, 2); collega(prog.gusci, "aR", prog.b.gr, r, 1); collega(prog.gusci, "aCol", prog.b.gcol, c, 4);
    gl.drawArrays(gl.TRIANGLES, 0, n * 6);
    for (const a of ["aPos", "aAng", "aR", "aCol"]) gl.disableVertexAttribArray(prog.gusci.a(a));
  }

  /** Testo su più righe, centrato, con alone. Restituisce le righe che entrano in `largo`. */
  function aCapo(testo, largo, max) {
    const righe = [""];
    for (const parola of testo.split(/\s+/)) {
      const prova = righe.at(-1) ? `${righe.at(-1)} ${parola}` : parola;
      if (ctx.measureText(prova).width <= largo || !righe.at(-1)) righe[righe.length - 1] = prova;
      else if (righe.length < max) righe.push(parola);
      else { righe[max - 1] += "…"; break; }
    }
    return righe;
  }
  const scriviCentrato = (righe, x, y, passo) => righe.forEach((t, k) => { ctx.strokeText(t, x, y + k * passo); ctx.fillText(t, x, y + k * passo); });
  const css = (c, a) => `rgba(${c.map((v) => Math.round(v * 255)).join(",")},${a})`;

  /** Ponti e nomi della mappa a livelli. I nomi delle sfere hanno la precedenza su quelli dei documenti. */
  function scriviMappa(w, h) {
    const vista = new Map();
    const dove = (k) => {
      if (vista.has(k)) return vista.get(k);
      const s = k[0] === "g" ? gusci.find((x) => x.k === k) : null, i = Number(k.slice(1));
      const p = s ? proiettaPunto(s.x, s.y, s.z, s.r, w, h) : k[0] === "d" ? proietta(i, w, h) : null;
      vista.set(k, p);
      return p;
    };
    const velo = sfuma ? sfuma.k : 1;
    const attivo = sopraGuscio ?? (sopraNodo >= 0 ? `d${sopraNodo}` : null), etichettePonte = [];
    ctx.lineCap = "round";
    for (const b of ponti) {
      const suo = attivo && (b.a === attivo || b.b === attivo);
      if ((attivo && !suo) || (b.nascosto && !suo)) continue;
      const p = dove(b.a), q = dove(b.b);
      if (!p || !q) continue;
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (d < p.r + q.r) continue;
      const mx = (p.x + q.x) / 2 - dy * 0.12, my = (p.y + q.y) / 2 + dx * 0.12;
      const verso_ = (c) => { const l = Math.hypot(mx - c.x, my - c.y) || 1; return [c.x + ((mx - c.x) / l) * c.r, c.y + ((my - c.y) / l) * c.r]; };
      const [x1, y1] = verso_(p), [x2, y2] = verso_(q);
      const sf = ctx.createLinearGradient(x1, y1, x2, y2);
      sf.addColorStop(0, css(b.colori[0], (suo ? 0.9 : 0.42) * velo)); sf.addColorStop(1, css(b.colori[1], (suo ? 0.9 : 0.42) * velo));
      ctx.strokeStyle = sf; ctx.lineWidth = b.largo;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(mx, my, x2, y2); ctx.stroke();
      // il perché del legame si scrive sull'altra sfera, sotto il suo nome
      const altro = b.a === attivo ? q : p;
      if (suo && b.testo) etichettePonte.push([b.testo, altro.x, altro.y + Math.max(26, altro.r * 0.5)]);
    }
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round"; ctx.strokeStyle = tema.carta; ctx.fillStyle = tema.testo;
    const occupati = [];
    const libero = (q) => !occupati.some((o) => q[0] < o[2] && q[2] > o[0] && q[1] < o[3] && q[3] > o[1]);
    for (const s of gusci) {
      if (!s.testo || s.via) continue;
      const p = dove(s.k);
      if (!p || p.x < -p.r || p.x > w + p.r) continue;
      const forte = s.k === attivo, corpo = Math.round(Math.max(12, Math.min(19, p.r * 0.2)));
      if (p.r < 16 && !forte) continue;
      ctx.globalAlpha = velo * (s.spento && !forte ? 0.5 : 1);
      ctx.font = `600 ${corpo}px system-ui, sans-serif`;
      const righe = aCapo(s.testo, Math.max(84, p.r * 1.7), 3), alto = righe.length * corpo * 1.15 + (s.sotto ? 14 : 0), y0 = p.y - alto / 2 + corpo * 0.6;
      ctx.lineWidth = 5; scriviCentrato(righe, p.x, y0, corpo * 1.15);
      if (s.sotto) { ctx.font = "12px system-ui, sans-serif"; ctx.fillStyle = tema.testo; scriviCentrato([s.sotto], p.x, y0 + righe.length * corpo * 1.15, 14); }
      occupati.push([p.x - p.r * 0.7, p.y - alto / 2, p.x + p.r * 0.7, p.y + alto / 2]);
      if (forte) { ctx.lineWidth = 2; ctx.strokeStyle = tema.testo; ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 2, 0, Math.PI * 2); ctx.stroke(); ctx.strokeStyle = tema.carta; }
    }
    ctx.globalAlpha = 1;
    const lista = [...new Set([sopraNodo, selezionato, ...etichette])].filter((i) => i >= 0 && dim[i * 2] > 0 && (!prendibili || prendibili.has(i)));
    for (const i of lista) {
      const p = proietta(i, w, h);
      if (!p || p.x < 0 || p.x > w || p.y < 0 || p.y > h) continue;
      const forte = i === selezionato || i === sopraNodo;
      ctx.font = `${forte ? "600 13px" : "12px"} system-ui, sans-serif`;
      const righe = aCapo(titoli[i], forte ? 220 : Math.max(96, Math.min(150, p.r * 5)), forte ? 4 : 2), lw = Math.max(...righe.map((t) => ctx.measureText(t).width));
      const y = p.y + p.r + 11, x = Math.min(w - lw / 2 - 4, Math.max(lw / 2 + 4, p.x)), q = [x - lw / 2 - 2, y - 8, x + lw / 2 + 2, y + righe.length * 14 - 6];
      if (!forte && !libero(q)) continue;
      occupati.push(q);
      ctx.globalAlpha = velo * (accesoV(i) < 0.3 && !forte ? 0.45 : 1);
      ctx.lineWidth = 4; scriviCentrato(righe, x, y, 14);
      ctx.globalAlpha = 1;
      if (forte) { ctx.lineWidth = 2; ctx.strokeStyle = tema.testo; ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 3, 0, Math.PI * 2); ctx.stroke(); ctx.strokeStyle = tema.carta; }
    }
    // perché due sfere sono unite: i temi in comune, solo su quella indicata
    ctx.font = "12px system-ui, sans-serif";
    const cartellini = [];
    for (const [t, x, y] of etichettePonte.slice(0, 6)) {
      const righe = aCapo(t, 150, 2), lw = Math.max(...righe.map((r) => ctx.measureText(r).width)), q = [x - lw / 2 - 7, y - 11, x + lw / 2 + 7, y + righe.length * 14 - 3];
      if (cartellini.some((o) => q[0] < o[2] && q[2] > o[0] && q[1] < o[3] && q[3] > o[1])) continue;
      cartellini.push(q);
      ctx.fillStyle = tema.carta; ctx.strokeStyle = tema.tenue; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(q[0], q[1], q[2] - q[0], q[3] - q[1], 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = tema.testo; righe.forEach((r, k) => ctx.fillText(r, x, y + k * 14));
    }
  }

  function scriviEtichette(w, h, dpr) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (livelli) { scriviMappa(w, h); return; }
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
      if (volo.giro) { cam.yaw = volo.giro[0] * (1 - k); cam.pitch = volo.giro[1] * (1 - k); }
      if (t < 1) ancora = true; else volo = null;
    }
    if (sfuma) {
      sfuma.t0 ??= ora;
      const k = sfuma.k = Math.min(1, (ora - sfuma.t0) / sfuma.ms);
      for (let i = 0; i < N * 4; i++) col[i] = sfuma.col[i] + (colV[i] - sfuma.col[i]) * k;
      for (let i = 0; i < N; i++) dim[i * 2] = dimV[i] > 0 && sfuma.dim[i] <= 0 ? dimV[i] : k < 1 && dimV[i] <= 0 ? sfuma.dim[i] * (1 - k) : dimV[i];
      for (const s of gusci) s.a = s.da + (s.alfa - s.da) * k;
      if (k < 1) ancora = true; else { sfuma = null; gusci = gusci.filter((s) => !s.via); }
    }
    if (gira) { cam.yaw += Math.min(50, ora - ultimo) * 0.00012; ancora = true; }
    ultimo = ora;
    disegna();
    if (ancora) chiedi();
  }

  function vola(mira, dist, ms = 800) { volo = { da: cam.mira.slice(), a: Array.from(mira), d0: cam.dist, d1: livelli ? dist : Math.max(30, dist), ms: calma.matches ? 0.01 : ms }; chiedi(); }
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
    vola(c, (raggio * FOCALE) / stretto + raggio * 0.2, ms);
  }

  // ---------- Interazione ----------
  const guscioIn = (cx, cy) => {
    const q = canvas.getBoundingClientRect(), x = cx - q.left, y = cy - q.top;
    let meglio = null, voto = Infinity;
    for (const s of gusci) {
      if (s.via || !s.testo) continue;
      const p = proiettaPunto(s.x, s.y, s.z, s.r, q.width, q.height);
      if (!p) continue;
      const d = Math.hypot(p.x - x, p.y - y) / Math.max(p.r, 14);
      if (d < 1 && d < voto) { voto = d; meglio = s; }
    }
    return meglio;
  };
  /** Zoom della mappa: verso il puntatore; oltre una soglia si entra nella sfera indicata o si torna al livello sopra. */
  function zoomLivelli(f, cx, cy) {
    if (inArrivo()) return;
    const q = canvas.getBoundingClientRect(), k = (2 * cam.dist) / (FOCALE * q.height), prima = cam.dist;
    zoom(f);
    const dx = (cx - q.left - q.width / 2) * k, dy = (cy - q.top - q.height / 2) * k, t = 1 - cam.dist / prima;
    if (f < 1) for (let c = 0; c < 3; c++) cam.mira[c] += (dx * R[c] - dy * R[3 + c]) * t;
    const s = f < 1 ? guscioIn(cx, cy) : null;
    const attesa = () => { attesaLivello = performance.now() + 900; };
    if (s && proiettaPunto(s.x, s.y, s.z, s.r, q.width, q.height)?.r > Math.min(q.width, q.height) * 0.36) { attesa(); onGuscio?.(s.k); }
    else if (f > 1 && contenitoreAttuale && (FOCALE * contenitoreAttuale.r) / cam.dist < 0.55) { attesa(); onEsci?.(); }
  }
  const nodoIn = (cx, cy) => {
    const q = canvas.getBoundingClientRect(), x = cx - q.left, y = cy - q.top;
    let meglio = -1, voto = Infinity;
    for (let i = 0; i < N; i++) {
      if (dim[i * 2] <= 0 || (prendibili && !prendibili.has(i))) continue;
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
  const zoom = (f) => { volo = null; cam.dist = Math.min(8000, Math.max(livelli ? 0.5 : 20, cam.dist * f)); chiedi(); };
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
      if (livelli) {
        const q = canvas.getBoundingClientRect(), g_ = n < 0 ? guscioIn(ev.clientX, ev.clientY)?.k ?? null : null;
        if (!calma.matches && ev.pointerType === "mouse") { ondeggia.x = ((ev.clientX - q.left) / q.width - 0.5) * -0.16; ondeggia.y = ((ev.clientY - q.top) / q.height - 0.5) * 0.12; chiedi(); }
        if (g_ !== sopraGuscio || n !== sopraNodo) { sopraGuscio = g_; sopraNodo = n; canvas.style.cursor = g_ || n >= 0 ? "pointer" : "grab"; onSopra?.(g_ ?? (n >= 0 ? `d${n}` : null)); chiedi(); }
        return;
      }
      if (n !== sopraNodo) { sopraNodo = n; canvas.style.cursor = n >= 0 ? "pointer" : "grab"; chiedi(); }
      return;
    }
    const dx = ev.clientX - p.x, dy = ev.clientY - p.y;
    p.x = ev.clientX; p.y = ev.clientY; mosso += Math.abs(dx) + Math.abs(dy);
    if (dita.size === 2) {
      mosso += 10;
      const [a, b] = [...dita.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      if (pizzico) { if (livelli) zoomLivelli(pizzico / d, (a.x + b.x) / 2, (a.y + b.y) / 2); else zoom(pizzico / d); }
      pizzico = d;
      if (inArrivo()) return; // altrimenti due dita ancora giù fermerebbero la vista a metà strada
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
    const s = livelli && n < 0 ? guscioIn(ev.clientX, ev.clientY) : null;
    if (s) { onGuscio?.(s.k); return; }
    onSeleziona?.(n);
  });
  canvas.addEventListener("pointercancel", (ev) => { dita.delete(ev.pointerId); pizzico = null; });
  canvas.addEventListener("pointerleave", () => { if (sopraNodo >= 0 || sopraGuscio) { sopraNodo = -1; sopraGuscio = null; onSopra?.(null); chiedi(); } });
  canvas.addEventListener("contextmenu", (ev) => ev.preventDefault());
  canvas.addEventListener("wheel", (ev) => { ev.preventDefault(); const f = Math.exp(Math.max(-120, Math.min(120, ev.deltaY)) * 0.0018); if (livelli) zoomLivelli(f, ev.clientX, ev.clientY); else zoom(f); }, { passive: false });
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
      for (let i = 0; i < N; i++) { colV.set(colori[i], i * 4); colV[i * 4 + 3] = accesi[i]; dimV[i] = raggi[i]; dim[i * 2 + 1] = FORMA[nodi[i].t] ?? 0; }
      if (!livelli) { col.set(colV); for (let i = 0; i < N; i++) dim[i * 2] = dimV[i]; }
      linee = { indici: new Uint32Array(legami.length * 2), pos: new Float32Array(legami.length * 6), col: new Float32Array(legami.length * 8) };
      legami.forEach(({ arco, alfa, colore }, k) => {
        const e = archi[arco];
        linee.indici[k * 2] = e.a; linee.indici[k * 2 + 1] = e.b;
        linee.col.set(colore || colori[e.a], k * 8); linee.col[k * 8 + 3] = alfa;
        linee.col.set(colore || colori[e.b], k * 8 + 4); linee.col[k * 8 + 7] = alfa;
      });
      chiedi();
    },
    /** Solo mappa a livelli: che cosa si vede adesso. Il cambio è graduale, così si capisce da dove si arriva. */
    livello({ gusci: nuovi, ponti: p, prendibili: pr, dentro, subito, ...aspetto }) {
      const prima = new Map(gusci.map((s) => [s.k, s])), chiavi = new Set(nuovi.map((s) => s.k));
      gusci = [...gusci.filter((s) => !chiavi.has(s.k)).map((s) => ({ ...s, da: s.a, alfa: 0, via: true })), ...nuovi.map((s) => { const a = prima.get(s.k)?.a ?? 0; return { ...s, a, da: a }; })];
      sopraGuscio = null; sopraNodo = -1; ponti = p; prendibili = pr; contenitoreAttuale = dentro;
      sfuma = { col: col.slice(), dim: Float32Array.from({ length: N }, (_, i) => dim[i * 2]), ms: subito || calma.matches ? 0.01 : 700, k: 0 };
      this.aspetto(aspetto);
    },
    /** Evidenzia dalla lista accanto alla scena. */
    indica(k) { sopraGuscio = k?.[0] === "g" ? k : null; sopraNodo = k?.[0] === "d" ? Number(k.slice(1)) : -1; chiedi(); },
    /** Porta la sfera s a riempire la scena, guardandola di fronte. */
    entra(s, subito) {
      const stretto = Math.min(1, canvas.clientWidth / Math.max(1, canvas.clientHeight));
      attesaLivello = performance.now() + 900;
      vola([s.x, s.y, s.z], ((s.r * FOCALE) / stretto) * 1.09, subito ? 0.01 : 900);
      volo.livello = true;
      if (Math.abs(cam.yaw) + Math.abs(cam.pitch) > 1e-3) volo.giro = [Math.atan2(Math.sin(cam.yaw), Math.cos(cam.yaw)), cam.pitch];
    },
    inquadra,
    vaiA(i, dist = 170) { vola(verso.subarray(i * 3, i * 3 + 3), Math.min(cam.dist, dist)); },
    gira(si) { gira = si; chiedi(); },
    distruggi() { fermo = true; cancelAnimationFrame(raf); misure.disconnect(); gl.getExtension("WEBGL_lose_context")?.loseContext(); canvas.remove(); sopra.remove(); },
  };
}
