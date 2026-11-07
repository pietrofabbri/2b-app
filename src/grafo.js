// Grafo interattivo su <canvas>, senza librerie: layout a forze, zoom, trascinamento, tocco.
// Dati: _grafo/grafo.json del second brain { nodi: [{id,l,t,r,s,u,p,g}], archi: [[da, a, tipo, peso]] }.

const COLORI = { repo: "#3b82f6", concetto: "#eab308", documento: "#9ca3af", nota: "#22c55e" };
export const TIPI = Object.keys(COLORI);
export const coloreTipo = (t) => COLORI[t] || "#a855f7";

export function creaGrafo(contenitore, dati, { onApri, onSeleziona } = {}) {
  const canvas = document.createElement("canvas");
  contenitore.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  const visibili = new Set(TIPI);
  let evidenzia = "";

  const nodi = dati.nodi.map((n, i) => {
    const a = (i / dati.nodi.length) * Math.PI * 2;
    const r = 200 + Math.random() * 200;
    return { ...n, x: Math.cos(a) * r, y: Math.sin(a) * r, vx: 0, vy: 0, raggio: 3 + Math.min(9, Math.sqrt(n.g || 1) * 1.6) };
  });
  const archi = dati.archi.filter((a) => nodi[a[0]] && nodi[a[1]]).map((a) => ({ a: nodi[a[0]], b: nodi[a[1]], tipo: a[2], peso: a[3] ?? 1 }));
  const vicini = new Map(nodi.map((n) => [n, new Set()]));
  for (const e of archi) { vicini.get(e.a).add(e.b); vicini.get(e.b).add(e.a); }

  let vista = { x: 0, y: 0, k: 0.8 };
  let selezionato = null;
  let calore = 1;
  let fermo = false;

  const attivo = (n) => visibili.has(n.t);

  function passo() {
    const lista = nodi.filter(attivo);
    // repulsione (approssimata: solo coppie vicine per griglia)
    const cella = 80;
    const griglia = new Map();
    for (const n of lista) {
      const k = `${Math.floor(n.x / cella)},${Math.floor(n.y / cella)}`;
      (griglia.get(k) || griglia.set(k, []).get(k)).push(n);
    }
    for (const n of lista) {
      const cx = Math.floor(n.x / cella), cy = Math.floor(n.y / cella);
      for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
        for (const m of griglia.get(`${cx + dx},${cy + dy}`) || []) {
          if (m === n) continue;
          let ddx = n.x - m.x, ddy = n.y - m.y;
          let d2 = ddx * ddx + ddy * ddy || 0.01;
          if (d2 > 40000) continue;
          const f = (900 / d2) * calore;
          n.vx += ddx * f * 0.05; n.vy += ddy * f * 0.05;
        }
      }
    }
    for (const e of archi) {
      if (!attivo(e.a) || !attivo(e.b)) continue;
      const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = ((d - 60) / d) * 0.02 * Math.min(1, e.peso) * calore;
      e.a.vx += dx * f; e.a.vy += dy * f; e.b.vx -= dx * f; e.b.vy -= dy * f;
    }
    for (const n of lista) {
      n.vx -= n.x * 0.002 * calore; n.vy -= n.y * 0.002 * calore; // gravità verso il centro
      if (n === trascinato) continue;
      n.x += n.vx; n.y += n.vy; n.vx *= 0.82; n.vy *= 0.82;
    }
    calore = Math.max(0.02, calore * 0.992);
  }

  function disegna() {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2 + vista.x, h / 2 + vista.y);
    ctx.scale(vista.k, vista.k);
    const scuro = matchMedia("(prefers-color-scheme: dark)").matches;
    const fuoco = selezionato ? vicini.get(selezionato) : null;
    const corrisponde = (n) => evidenzia && n.l.toLowerCase().includes(evidenzia);
    ctx.lineWidth = 1 / vista.k;
    for (const e of archi) {
      if (!attivo(e.a) || !attivo(e.b)) continue;
      const vicino = selezionato && (e.a === selezionato || e.b === selezionato);
      ctx.strokeStyle = vicino ? (scuro ? "rgba(230,232,234,.7)" : "rgba(31,35,40,.6)") : (scuro ? "rgba(230,232,234,.08)" : "rgba(31,35,40,.08)");
      ctx.beginPath(); ctx.moveTo(e.a.x, e.a.y); ctx.lineTo(e.b.x, e.b.y); ctx.stroke();
    }
    for (const n of nodi) {
      if (!attivo(n)) continue;
      const spento = (fuoco && n !== selezionato && !fuoco.has(n)) || (evidenzia && !corrisponde(n));
      ctx.globalAlpha = spento ? 0.18 : 1;
      ctx.fillStyle = coloreTipo(n.t);
      ctx.beginPath(); ctx.arc(n.x, n.y, n.raggio, 0, Math.PI * 2); ctx.fill();
      if (n === selezionato) { ctx.lineWidth = 2 / vista.k; ctx.strokeStyle = scuro ? "#fff" : "#000"; ctx.stroke(); ctx.lineWidth = 1 / vista.k; }
      const etichetta = !spento && (vista.k > 1.3 || n.t === "repo" || n.raggio > 10.5 || n === selezionato || (fuoco && fuoco.has(n)) || corrisponde(n));
      if (etichetta) {
        ctx.fillStyle = scuro ? "#e6e8ea" : "#1f2328";
        ctx.font = `${12 / vista.k}px system-ui, sans-serif`;
        ctx.fillText(n.l, n.x + n.raggio + 3 / vista.k, n.y + 4 / vista.k);
      }
    }
    ctx.globalAlpha = 1;
  }

  let rafId = 0;
  function ciclo() {
    if (fermo) return;
    if (calore > 0.03 || trascinato) passo();
    disegna();
    rafId = requestAnimationFrame(ciclo);
  }

  // Coordinate e interazione
  const nelMondo = (px, py) => {
    const r = canvas.getBoundingClientRect();
    return { x: (px - r.left - r.width / 2 - vista.x) / vista.k, y: (py - r.top - r.height / 2 - vista.y) / vista.k };
  };
  const nodoIn = (px, py) => {
    const p = nelMondo(px, py);
    let migliore = null, dmin = Infinity;
    for (const n of nodi) {
      if (!attivo(n)) continue;
      const d = Math.hypot(n.x - p.x, n.y - p.y);
      if (d < Math.max(n.raggio + 4 / vista.k, 8 / vista.k) && d < dmin) { migliore = n; dmin = d; }
    }
    return migliore;
  };

  let trascinato = null, pan = null, mosso = false;
  const puntatori = new Map();
  let pinch = null;
  canvas.addEventListener("pointerdown", (ev) => {
    canvas.setPointerCapture(ev.pointerId);
    puntatori.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    mosso = false;
    if (puntatori.size === 2) {
      const [a, b] = [...puntatori.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: vista.k };
      trascinato = null; pan = null;
      return;
    }
    const n = nodoIn(ev.clientX, ev.clientY);
    if (n) { trascinato = n; calore = Math.max(calore, 0.3); }
    else pan = { x: ev.clientX - vista.x, y: ev.clientY - vista.y };
  });
  canvas.addEventListener("pointermove", (ev) => {
    if (!puntatori.has(ev.pointerId)) return;
    puntatori.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    mosso = true;
    if (pinch && puntatori.size === 2) {
      const [a, b] = [...puntatori.values()];
      vista.k = Math.min(6, Math.max(0.15, pinch.k * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d)));
      return;
    }
    if (trascinato) { const p = nelMondo(ev.clientX, ev.clientY); trascinato.x = p.x; trascinato.y = p.y; trascinato.vx = trascinato.vy = 0; }
    else if (pan) { vista.x = ev.clientX - pan.x; vista.y = ev.clientY - pan.y; }
  });
  const fine = (ev) => {
    const eraTrascinato = trascinato;
    puntatori.delete(ev.pointerId);
    if (puntatori.size < 2) pinch = null;
    trascinato = null; pan = null;
    if (!mosso) {
      const n = eraTrascinato || nodoIn(ev.clientX, ev.clientY);
      selezionato = n === selezionato ? null : n;
      onSeleziona?.(selezionato);
    }
  };
  canvas.addEventListener("pointerup", fine);
  canvas.addEventListener("pointercancel", fine);
  canvas.addEventListener("dblclick", (ev) => { const n = nodoIn(ev.clientX, ev.clientY); if (n) onApri?.(n); });
  canvas.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    const prima = nelMondo(ev.clientX, ev.clientY);
    vista.k = Math.min(6, Math.max(0.15, vista.k * Math.exp(-ev.deltaY * 0.0015)));
    const dopo = nelMondo(ev.clientX, ev.clientY);
    vista.x += (dopo.x - prima.x) * vista.k; vista.y += (dopo.y - prima.y) * vista.k;
  }, { passive: false });

  ciclo();
  return {
    mostraTipo(t, si) { si ? visibili.add(t) : visibili.delete(t); calore = 0.5; },
    evidenzia(testo) { evidenzia = String(testo || "").toLowerCase().trim(); },
    seleziona(id) { selezionato = nodi.find((n) => n.id === id) || null; onSeleziona?.(selezionato); },
    distruggi() { fermo = true; cancelAnimationFrame(rafId); canvas.remove(); },
  };
}
