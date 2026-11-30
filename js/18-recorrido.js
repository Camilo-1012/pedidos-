/* v2.73: «Recorrido del día». Desde Historial → una jornada → «Ver recorrido».
   Compara el orden en que se entregó (por la hora de cada entrega) con el orden que habría propuesto la app para esas
   mismas paradas, y marca:
   - Esperas largas: ≥ ESPERA_MIN minutos desde la parada anterior (manejar + puerta).
   - Misma cuadra aparte: la cuadra ya se había visitado antes y no fue la parada anterior.
   - Vuelta: la parada obligó a ir y volver (≥ VUELTA_MIN cuadras) y quedaba mucho mejor entre otras dos.
   Todo sale del historial de este celular (guía, dirección, estado y hora; sin nombres ni teléfonos) y de la
   cuadrícula de calles y carreras: funciona sin internet. Las distancias son aproximadas (≈100 m por cuadra), sirven
   para comparar los dos órdenes, no como kilómetros exactos. No cambia la ruta ni el historial. */
const ESPERA_MIN = 10, VUELTA_MIN = 3, VUELTA_AHORRO = 2;   // cuadras (≈100 m c/u)

// Paradas de la jornada en el orden real: pedidos seguidos con la misma dirección son una sola parada.
function paradasDeJornada(x){
  const peds = (x.pedidos || []).filter(p => p.h && p.e !== "Pendiente").slice().sort((a, b) => a.h - b.h);
  const out = [];
  for(const p of peds){
    const k = stopKey({addr: p.d}), ult = out[out.length - 1];
    if(ult && ult.k === k){ ult.n += p.q || 1; ult.hFin = p.h; if(p.e === "Entregado") ult.ent += p.q || 1; else ult.no += p.q || 1; continue; }
    const pa = parseAddress(p.d);
    out.push({k, d: p.d, addr: p.d, label: pa ? pa.label : p.d, id: "rc" + out.length, status: "pend", h: p.h, hFin: p.h, n: p.q || 1,
      ent: p.e === "Entregado" ? p.q || 1 : 0, no: p.e === "Entregado" ? 0 : p.q || 1, x: pa ? pa.x : null, y: pa ? pa.y : null, cuadra: cuadraKey({addr: p.d})});
  }
  out.forEach((s, i) => s.nr = i + 1);
  return out;
}
function analizarRecorrido(x){
  const ps = paradasDeJornada(x), geo = ps.filter(s => s.x != null);
  const d = (a, b) => gridDist(a, b);
  const largoDe = arr => arr.reduce((L, s, i) => i ? L + d(arr[i - 1], s) : 0, 0);
  // Orden de la app: el mismo cálculo de «Ordenar ruta» sin internet, saliendo de la primera parada entregada.
  let sug = geo.slice();
  if(geo.length > 2){
    const guardado = lastBlocks;
    try{
      const resto = orderStops(geo[0], geo.slice(1), false);
      sug = juntarMismaDireccion([geo[0], ...letrasEnOrden(geo[0], resto, false)]);
      if(sug[0] !== geo[0]) sug = [geo[0], ...sug.filter(s => s !== geo[0])];
    } finally { lastBlocks = guardado; }
  }
  const real = largoDe(geo), propuesto = Math.min(largoDe(sug), real);
  // Marcas por parada.
  const vistas = new Map();
  ps.forEach((s, i) => {
    s.marcas = [];
    const prev = ps[i - 1];
    if(prev){ s.gap = Math.round((s.h - prev.hFin) / 60000); if(s.gap >= ESPERA_MIN) s.marcas.push({t: "espera", txt: `${s.gap} min desde la anterior`}); }
    if(s.cuadra){ const j = vistas.get(s.cuadra); if(j != null && j !== i - 1) s.marcas.push({t: "cuadra", txt: `misma cuadra que la #${ps[j].nr}`}); vistas.set(s.cuadra, i); }
  });
  // Vueltas: un tramo de 1 a 3 paradas seguidas que obliga a ir y volver. Se prueba quitar el tramo y meterlo (en
  // cualquier sentido) entre otras dos paradas; si así se ahorran ≥ VUELTA_AHORRO cuadras, se marca. Se toma primero el
  // tramo que más ahorra y no se marcan tramos que se cruzan.
  const cand = [];
  for(let i = 1; i < geo.length - 1; i++) for(let L = 1; L <= 3 && i + L < geo.length; L++){
    const blo = geo.slice(i, i + L), a = geo[i - 1], b = geo[i + L], ini = blo[0], fin = blo[L - 1];
    const desvio = d(a, ini) + d(fin, b) - d(a, b);
    if(desvio < VUELTA_MIN) continue;
    let mejor = null;
    for(let j = 0; j < geo.length - 1; j++){
      if(j >= i - 1 && j <= i + L - 1) continue;
      const p = geo[j], q = geo[j + 1];
      const c = Math.min(d(p, ini) + d(fin, q), d(p, fin) + d(ini, q)) - d(p, q);
      if(!mejor || c < mejor.c) mejor = {c, p, q};
    }
    // También al final del recorrido (dejar ese tramo para el último).
    const z = geo[geo.length - 1];
    if(z !== fin && !blo.includes(z)){ const c = Math.min(d(z, ini), d(z, fin)); if(!mejor || c < mejor.c) mejor = {c, p: z, q: null}; }
    if(mejor && desvio - mejor.c >= VUELTA_AHORRO) cand.push({i, L, blo, desvio, ahorro: desvio - mejor.c, p: mejor.p, q: mejor.q});
  }
  cand.sort((x, y) => y.ahorro - x.ahorro);
  const usadas = new Set();
  for(const c of cand){
    if(c.blo.some(s => usadas.has(s))) continue;
    c.blo.forEach(s => usadas.add(s));
    const nums = c.blo.map(s => "#" + s.nr), quien = nums.length > 1 ? "las " + nums.slice(0, -1).join(", ") + " y " + nums[nums.length - 1] : "esta parada";
    c.blo.forEach(s => s.marcas.push({t: "vuelta", txt: `vuelta de ≈ ${fmtKm(c.ahorro * KM_PER_UNIT)} de más: ${quien} quedaba${nums.length > 1 ? "n" : ""} ${c.q ? `mejor entre la #${c.p.nr} y la #${c.q.nr}` : `mejor al final, después de la #${c.p.nr}`}`}));
  }
  const min = ps.length > 1 ? Math.round((ps[ps.length - 1].hFin - ps[0].h) / 60000) : 0;
  const pedidos = ps.reduce((a, s) => a + s.n, 0);
  const esperas = ps.filter(s => s.marcas.some(m => m.t === "espera"));
  const manejo = Math.round(real * segCuadra() * (esMoto() ? MOTO_TIEMPO : 1) / 60);
  return {ps, geo, sug, km: real * KM_PER_UNIT, kmSug: propuesto * KM_PER_UNIT, min, pedidos, esperas, manejo,
    sinUbic: ps.filter(s => s.x == null), vueltas: ps.filter(s => s.marcas.some(m => m.t === "vuelta" || m.t === "cuadra"))};
}
// Plano con la cuadrícula: norte arriba; las carreras crecen hacia el occidente (izquierda), como en Suba.
function svgRecorrido(r, conSug){
  const g = r.geo; if(g.length < 2) return "";
  const xs = g.map(s => s.x), ys = g.map(s => s.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const W = 320, H = Math.max(180, Math.min(420, W * ((y1 - y0 + 1) / (x1 - x0 + 1)))), M = 18;
  const sx = s => M + (x1 - s.x) / Math.max(0.5, x1 - x0) * (W - 2 * M), sy = s => M + (y1 - s.y) / Math.max(0.5, y1 - y0) * (H - 2 * M);
  const linea = arr => arr.map(s => sx(s).toFixed(1) + "," + sy(s).toFixed(1)).join(" ");
  const mal = s => s.marcas.some(m => m.t === "vuelta" || m.t === "cuadra");
  return `<svg class="recMapa" viewBox="0 0 ${W} ${H.toFixed(0)}" role="img" aria-label="Plano del recorrido">
    ${conSug ? `<polyline class="recSug" points="${linea(r.sug)}"/>` : ""}
    <polyline class="recReal" points="${linea(g)}"/>
    ${g.map(s => `<g class="${mal(s) ? "mal" : ""}"><circle cx="${sx(s).toFixed(1)}" cy="${sy(s).toFixed(1)}" r="8"/><text x="${sx(s).toFixed(1)}" y="${(sy(s) + 3.5).toFixed(1)}">${s.nr}</text></g>`).join("")}
    <text class="recN" x="${W - 4}" y="12">N ↑</text></svg>`;
}
let recActual = null;
function verRecorrido(id){
  const x = histLoad().find(j => j.id === id); if(!x) return;
  const r = analizarRecorrido(x); recActual = {x, r, sug: false};
  pintarRecorrido();
  $("dlgRec").showModal();
}
function pintarRecorrido(){
  const {x, r, sug} = recActual;
  const extra = r.km - r.kmSug, pct = r.kmSug > 0 ? Math.round(100 * extra / r.kmSug) : 0;
  const porPed = r.pedidos ? (r.min / r.pedidos).toFixed(1).replace(".", ",") : "—";
  const marcas = s => s.marcas.map(m => `<span class="recM ${m.t}">${m.t === "espera" ? "⏱" : "⚠"} ${esc(m.txt)}</span>`).join("");
  $("recTitle").textContent = "Recorrido del " + fmtDate(x.inicio);
  $("recBody").innerHTML = `<div class="recRes">
      <div><b>${r.pedidos}</b><span>pedidos en ${r.ps.length} paradas</span></div>
      <div><b>${hmm(r.min) || "—"}</b><span>de la 1.ª a la última · ${porPed} min por pedido</span></div>
      <div><b>≈ ${fmtKm(r.km)}</b><span>recorrido real · la app: ≈ ${fmtKm(r.kmSug)}</span></div>
      <div class="${pct >= 10 ? "malo" : ""}"><b>${pct > 0 ? "+" + pct + " %" : "0 %"}</b><span>${pct > 0 ? "≈ " + fmtKm(extra) + " de más" : "igual al de la app"}</span></div>
    </div>
    <p class="hint">Manejar ≈ ${r.manejo} min; el resto (≈ ${Math.max(0, r.min - r.manejo)} min) se fue en las puertas y esperas.${r.esperas.length ? ` ${r.esperas.length} espera(s) de ${ESPERA_MIN} min o más.` : ""} Distancias aproximadas por calles y carreras.</p>
    ${svgRecorrido(r, sug)}
    <label class="peCheck"><input type="checkbox" id="recSugChk"${sug ? " checked" : ""}> Ver también el orden de la app (línea punteada)</label>
    ${r.vueltas.length ? `<p class="recAviso">⚠ ${r.vueltas.length} parada(s) fuera de orden: en rojo en el plano.</p>` : `<p class="hint">Sin vueltas grandes ni cuadras repetidas.</p>`}
    <ol class="recLista">${r.ps.map(s => `<li class="${s.marcas.length ? "conM" : ""}"><span class="recNr">${s.nr}</span><div><b>${esc(s.label)}</b>
      <span class="hint">${hhmm(s.h)}${s.gap != null ? ` · +${s.gap} min` : ""}${s.n > 1 ? ` · ${s.n} pedidos` : ""}${s.no ? ` · ${s.no} no entregado(s)` : ""}${s.x == null ? " · dirección no reconocida (no entra en el plano)" : ""}</span>${marcas(s)}</div></li>`).join("")}</ol>
    <p class="hint">El orden de la app sale de la primera parada entregada, sin internet. Sirve para comparar; con internet y sentidos de las vías puede variar un poco.</p>`;
  $("recSugChk").onchange = e => { recActual.sug = e.target.checked; pintarRecorrido(); };
}
document.getElementById("histList").addEventListener("click", e => { const b = e.target.closest("button[data-rec]"); if(b) verRecorrido(b.dataset.rec); });
