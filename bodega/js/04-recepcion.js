/* Recepción en bodega: lotes (cada llegada de mercancía), listado esperado, escaneo en ráfaga, faltantes y sobrantes. */
"use strict";
/* ---- Piezas de interfaz que usan varias pantallas ---- */
function chipEstado(p){
  const cls = {ESPERADO:"warn", BODEGA:"", RUTA:"zone", ENTREGADO:"ok", FALTANTE:"bad", RETORNADO:"prov"}[p.estado] || "";
  return `<span class="chip ${cls}">${esc(ESTADOS[p.estado] || "—")}${p.estado === "RUTA" ? " · " + esc(repNombre(p.rid)) : ""}</span>`;
}
function liPaq(p, extra){
  const z = ZONAS.size ? zonaDe(p) : null;
  const pv = provDe(p);
  const marcas = [ZONAS.size ? chipZona(z) : "", pv ? `<span class="chip prov">${esc(pv)}</span>` : "", p.emp ? `<span class="chip em-${esc(p.emp.toLowerCase())}">${esc(p.emp)}</span>` : "", p.nov.length ? `<span class="chip warn">Novedad</span>` : "",
    p.conflicto ? `<span class="chip bad">Conflicto</span>` : "",
    p.estado === "RUTA" && p.noEstaba ? `<span class="chip warn">${esc(reporteNo(p))} ${esc(horaDe(p.noEstaba))} · debe volver</span>` : "",
    p.estado === "ENTREGADO" && p.porRep ? `<span class="chip ok">Reportado por el repartidor</span>` : "", p.devs ? `<span class="chip">Devuelto ${p.devs}×</span>` : ""].join("");
  return `<li class="paq" data-guia="${esc(p.guia)}"><div><b>${esc(p.guia)}</b> ${chipEstado(p)}${marcas}</div>${extra ? `<div class="hint">${extra}</div>` : ""}</li>`;
}
// v2.76: explicación de cada indicador (se ve al pasar el mouse o dejar el dedo encima), para quien no conoce la bodega.
const AYUDA_KPI = {"esperados": "Paquetes que trae el listado de este lote", "recibidos": "Paquetes de este lote ya escaneados en la bodega",
  "faltan": "Paquetes del listado que todavía no se han escaneado", "fuera del listado": "Paquetes escaneados que no venían en el listado",
  "asignados hoy": "Paquetes que se le entregaron hoy a este repartidor", "en ruta de hoy": "Lo que salió hoy con él y aún no se liquida",
  "en ruta de días anteriores": "Lo que lleva de otros días sin liquidar", "devueltos hoy": "Paquetes que hoy volvieron a la bodega sin entregar",
  "entregados hoy": "Paquetes que hoy quedaron entregados", "por liquidar": "Paquetes que el repartidor tiene y falta cerrar"};
const ayudaKpi = t => AYUDA_KPI[t] || AYUDA_KPI[String(t).replace(/ \(.*\)$/, "")] || "";
function kpis(el, lista){ el.innerHTML = lista.map(([n, t, cls]) => `<div class="kpi ${cls || ""}"${ayudaKpi(t) ? ` title="${esc(ayudaKpi(t))}"` : ""}><b>${n}</b><span>${esc(t)}</span></div>`).join(""); }
// Lista larga: se muestran las primeras N y un botón para ver todas (evita pintar miles de filas en un celular de gama media).
function pintarLista(ul, items, tope, vacio){
  tope = tope || 60;
  if(!items.length){ ul.innerHTML = `<li class="vacio">${esc(vacio || "Nada por ahora.")}</li>`; return; }
  ul.innerHTML = items.slice(0, tope).join("") + (items.length > tope ? `<li class="vacio"><button type="button" class="small" data-mas>Ver las ${items.length}</button></li>` : "");
  const b = ul.querySelector("[data-mas]"); if(b) b.onclick = () => pintarLista(ul, items, items.length);
}
function mostrarListado(titulo, html, acciones){
  $("ltTitle").textContent = titulo; $("ltBody").innerHTML = html;
  const box = $("ltActs"); box.innerHTML = "";
  (acciones || []).forEach(([txt, fn, cls]) => { const b = document.createElement("button"); b.type = "button"; b.textContent = txt; if(cls) b.className = cls; b.onclick = fn; box.appendChild(b); });
  if(!$("dlgLista").open) $("dlgLista").showModal();
}

/* ---- Lotes ---- */
const lotesAbiertos = () => [...LOTES.values()].filter(l => !l.cerrado && !l.anulado).sort((a, b) => b.at.localeCompare(a.at));
// v2.60: cargues de hoy y cargues abiertos de días anteriores (se separan para que cada día empiece en cero).
const esDeHoy = l => diaDe(l.at) === hoy();
const lotesViejosAbiertos = () => lotesAbiertos().filter(l => !esDeHoy(l));
const loteActual = () => { const l = LOTES.get(prefs.lote); return l && !l.anulado ? l : null; };
/* v2.47: los lotes cerrados de los últimos 30 días también se pueden elegir (grupo «Cerrados»), para reabrirlos,
   revisarlos o anular un cargue equivocado que ya se cerró. Los anulados no aparecen. */
const DIAS_CERRADOS = 30;
const lotesCerrados = () => {
  const desde = new Date(Date.now() - DIAS_CERRADOS * 864e5).toISOString();
  return [...LOTES.values()].filter(l => l.cerrado && !l.anulado && (l.cerrado >= desde || l.at >= desde))
    .sort((a, b) => String(b.cerrado).localeCompare(String(a.cerrado))).slice(0, 40);
};
function pintarSelectLotes(){
  const sel = $("recLote"), abiertos = lotesAbiertos(), act = loteActual();
  const cerrados = lotesCerrados();
  if(act && act.cerrado && !cerrados.includes(act)) cerrados.unshift(act);
  if(!act && abiertos.length){ prefs.lote = abiertos[0].lid; savePrefs(); }
  const op = l => `<option value="${esc(l.lid)}">${esc(l.nombre)}${l.prov ? " · " + esc(l.prov) : ""}${l.cerrado ? " (cerrado " + esc(fechaHora(l.cerrado)) + ")" : ""}</option>`;
  const hayAct = !!LOTES.get(prefs.lote) && !LOTES.get(prefs.lote).anulado;
  const deHoy = abiertos.filter(esDeHoy), viejos = abiertos.filter(l => !esDeHoy(l));
  const opD = l => op(l).replace("</option>", " · " + esc(fechaHora(l.at)) + "</option>");
  sel.innerHTML = (hayAct ? "" : `<option value="">${abiertos.length ? "Elige un lote…" : "No hay lotes abiertos"}</option>`) +
    (deHoy.length ? `<optgroup label="Abiertos de hoy">${deHoy.map(op).join("")}</optgroup>` : "") +
    (viejos.length ? `<optgroup label="Abiertos de días anteriores">${viejos.map(opD).join("")}</optgroup>` : "") +
    (cerrados.length ? `<optgroup label="Cerrados (últimos ${DIAS_CERRADOS} días)">${cerrados.map(op).join("")}</optgroup>` : "");
  sel.value = hayAct ? prefs.lote : "";
}
/* v2.44: acumulado general de todas las cargas abiertas (cada proveedor tiene su lote), por empresa. */
function pintarAcumulado(){
  const box = $("recAcum"); if(!box) return;
  // v2.60: el acumulado es del día (cargues creados hoy); los abiertos de días anteriores se avisan aparte.
  const viejos = lotesViejosAbiertos();
  const aviso = viejos.length ? `<div class="avisoDia"><span>${viejos.length} cargue(s) abierto(s) de días anteriores (${esc(viejos.map(l => l.nombre).join(", ").slice(0, 120))}).</span>
    <button type="button" class="small" id="recCerrarViejos">Cerrar cargues de días anteriores</button></div>` : "";
  // v2.74: todos los cargues de hoy (abiertos y cerrados, menos los anulados); cada paquete cuenta una vez.
  const deHoyT = [...LOTES.values()].filter(l => !l.anulado && esDeHoy(l)), abiertos = new Set(deHoyT.map(l => l.lid));
  const nAb = deHoyT.filter(l => !l.cerrado).length;
  const ps = paquetes(p => abiertos.has(p.recLote) || p.esps.some(x => abiertos.has(x)));
  if(!ps.length || abiertos.size < 1){ box.innerHTML = aviso; enlazarViejos(); return; }
  // v3.01: tabla como el Control, con TODOS los estados del listado, así la fila siempre suma el Total (antes faltaban
  // columnas: puestos en 0, devueltos al proveedor, faltantes). Cada número se toca para ver las guías.
  const porProv = conteoProv(ps).map(([pv]) => [pv || "Sin proveedor", ps.filter(p => provDe(p) === pv)]);
  const filas = porProv.length > 1 ? [...porProv, ["Total", ps]] : porProv;
  const cols = COLS_ACUM.filter(([k, , , fija]) => fija || ps.some(p => claseAcum(p) === k));
  ACUM_VISTA = {ps, porProv};
  const celda = (pv, l, k, t) => { const n = k === "tot" ? l.length : l.filter(p => claseAcum(p) === k).length;
    return `<td class="n" data-l="${esc(t)}">${n ? `<button type="button" class="ctrlN${k === "tot" ? " acTot" : ""}" data-pv="${esc(pv)}" data-k="${k}">${n}</button>` : `<span class="cero">0</span>`}</td>`; };
  const suma = l => { const x = cols.filter(([k]) => k !== "tot").map(([k, t]) => [l.filter(p => claseAcum(p) === k).length, t.toLowerCase()]).filter(([n]) => n);
    return `${l.length} = ${x.map(([n, t]) => `${n} ${t}`).join(" + ") || "0"}`; };
  box.innerHTML = aviso + `<div class="acumCab"><h3>Acumulado de hoy · ${abiertos.size} cargue(s)${nAb !== abiertos.size ? ` (${nAb} abierto(s))` : ""}</h3><button type="button" class="small" id="recIngresos">Semana, quincena o mes</button></div>
    <div class="ctrlScroll"><table class="ctrlTb acumTb"><thead><tr><th>Proveedor</th>${cols.map(([, t, a]) => `<th title="${esc(a)}">${esc(t)}</th>`).join("")}</tr></thead>
    <tbody>${filas.map(([pv, l]) => `<tr class="${pv === "Total" && porProv.length > 1 ? "tot" : ""}"><th scope="row">${esc(pv)}</th>${cols.map(([k, t]) => celda(pv, l, k, CORTO_ACUM[k] || t)).join("")}</tr>`).join("")}</tbody></table></div>
    <p class="hint acumSuma" style="margin:4px 0 0">${esc(suma(ps))} · ${esc(txtEmp(ps))}</p>
    <p class="hint" style="margin:2px 0 0">Todas las guías de los listados de hoy, según dónde están ahora. Toca un número para ver cuáles.</p>`;
  box.querySelectorAll("button.ctrlN").forEach(b => b.onclick = () => verAcumulado(b.dataset.pv, b.dataset.k));
  $("recIngresos").onclick = () => abrirIngresos();   // v3.29: 18-ingresos.js
  enlazarViejos();
}
// Columnas del Acumulado de hoy: [clave, título, ayuda, siempre visible]. Cada paquete cae en una sola (suman el Total).
const COLS_ACUM = [
  ["tot", "Total", "Guías en los listados de hoy (cada una una vez).", true],
  ["bod", "En bodega", "Están en la bodega (nuevas o devueltas).", true],
  ["ruta", "En ruta", "Las tiene un repartidor.", true],
  ["ent", "Entregados", "Ya figuran entregadas (también las que el proveedor volvió a listar y ya se habían entregado).", true],
  ["pr", "Por recibir", "Vienen en el listado y no han llegado.", true],
  ["ret", "Devueltos al proveedor", "Se devolvieron al proveedor con acta (AD o AF fuera de zona).", false],
  ["aj", "Puestos en 0", "Se pusieron en 0 con «Poner en 0 la bodega».", false],
  ["fal", "Faltantes", "Quedaron como faltantes al liquidar.", false],
  ["otro", "Otros", "Otro estado.", false]];
const CORTO_ACUM = {ret: "Al proveedor", aj: "En 0"};   // etiqueta corta en el celular (cada número lleva su etiqueta encima)
let ACUM_VISTA = null;
function claseAcum(p){
  switch(p.estado){
    case "BODEGA": return "bod"; case "RUTA": return "ruta"; case "ENTREGADO": return "ent"; case "ESPERADO": return "pr";
    case "RETORNADO": return "ret"; case "FALTANTE": return typeof ajusteDe === "function" && ajusteDe(p) ? "aj" : "fal";
    default: return "otro";
  }
}
function detalleAcum(p){
  const l = LOTES.get(p.recLote || p.espLote), ult = t => p.evs.filter(e => e.tipo === t).pop();
  const k = claseAcum(p);
  if(k === "ent"){ const e = ult("ENTREGADO"), cargueHoy = [...p.esps].map(x => LOTES.get(x)).filter(x => x && esDeHoy(x)).sort((a, b) => a.at.localeCompare(b.at))[0];
    const antes = e && cargueHoy && e.at < cargueHoy.at;
    return `Entregada ${e ? esc(fechaHora(e.at)) : ""}${e && e.d && e.d.rid ? " por " + esc(repNombre(e.d.rid)) : ""}${antes ? ` · <b>ya estaba entregada antes del listado de hoy</b>` : ""}`; }
  if(k === "ret") return `Devuelta al proveedor ${esc(fechaHora(p.retAt))}${p.retActa ? " · acta " + esc(p.retActa) : ""}`;
  if(k === "aj"){ const e = ajusteDe(p); return `Puesta en 0 ${esc(fechaHora(e.at))} · ajuste ${esc(e.d.aj)}${e.d.motivo ? " · " + esc(e.d.motivo) : ""}`; }
  if(k === "fal"){ const e = ult("FALTANTE"); return `Faltante ${e ? esc(fechaHora(e.at)) : ""}${e && e.d && e.d.rid ? " · " + esc(repNombre(e.d.rid)) : ""}`; }
  if(k === "ruta") return `La tiene ${esc(repNombre(p.rid))} desde ${esc(fechaHora(p.asignado))}`;
  if(k === "pr") return `En el listado${l && l.nombre ? " · cargue " + esc(l.nombre) : ""} · no ha llegado`;
  return `${p.recibido ? "Recibida " + esc(fechaHora(p.recibido)) : ""}${l && l.nombre ? " · cargue " + esc(l.nombre) : ""}`;
}
function verAcumulado(pv, k){
  if(!ACUM_VISTA) return;
  const l = pv === "Total" ? ACUM_VISTA.ps : ((ACUM_VISTA.porProv.find(([x]) => x === pv) || [])[1] || []);
  const ps = (k === "tot" ? l : l.filter(p => claseAcum(p) === k)).slice().sort((a, b) => claseAcum(a).localeCompare(claseAcum(b)) || a.guia.localeCompare(b.guia));
  const [, titulo, ayuda] = COLS_ACUM.find(c => c[0] === k);
  mostrarListado(`${titulo} · ${pv} (${ps.length})`,
    `<p class="hint">${esc(ayuda)} Del Acumulado de hoy. Toca una para ver su recorrido.</p>${(() => { const n = ps.filter(p => /ya estaba entregada/.test(detalleAcum(p))).length;
      return n ? `<p class="alerta">${n} de ${ps.length} ya estaban entregadas antes del listado de hoy (el proveedor las volvió a listar).</p>` : ""; })()}<ul class="lista">${ps.map(p => liPaq(p, detalleAcum(p))).join("")}</ul>`);
}
// Cierra (no borra) los cargues abiertos de días anteriores; cada uno se puede reabrir desde «Cerrados».
function enlazarViejos(){
  const b = $("recCerrarViejos"); if(!b) return;
  b.onclick = async () => {
    const viejos = lotesViejosAbiertos(); if(!viejos.length) return;
    const falt = viejos.reduce((n, l) => n + (statsLote(l.lid).faltan || 0), 0);
    if(!await confirmar("Cerrar cargues de días anteriores", `Se cierran ${viejos.length} cargue(s): ${viejos.map(l => l.nombre).join(", ")}. No se borra nada: lo recibido sigue en bodega o en ruta${falt ? ` y ${falt} esperado(s) sin recibir quedan para reclamarlos` : ""}. Cada uno se puede reabrir.`, "Cerrar " + viejos.length)) return;
    viejos.forEach(l => registrar("LOTE_CERRADO", null, {lid: l.lid}));
    if(viejos.some(l => l.lid === prefs.lote)){ prefs.lote = null; savePrefs(); }
    pintarTodo(); toast(viejos.length + " cargue(s) de días anteriores cerrado(s).");
  };
}
/* v2.98: control de bodega por proveedor. Todo lo que está físicamente en bodega, de cualquier día, por proveedor:
   en bodega · sin zona (sin calle ni carrera) · fuera de zona (dirección fuera de todas las zonas, sin despachar) ·
   de días anteriores (nuevos que llegaron otro día) · devueltos · por recibir (en el listado de un cargue abierto y sin
   llegar). Cada número abre la lista. La franja de aviso solo sale si hay días anteriores, sin zona o fuera de zona.
   Se calcula con lo del celular (mismos datos en los dos): sin cambios en Supabase; funciona sin señal. */
const diasEnBodega = p => p.recibido ? Math.max(0, Math.floor((new Date(hoy() + "T00:00:00") - new Date(diaDe(p.recibido) + "T00:00:00")) / 864e5)) : 0;
const sinZonaB = p => p.estado === "BODEGA" && !zonaDe(p) && p.cl == null && p.kr == null && !p.zidManual;
const COLS_CTRL = [
  ["bod", "En bodega", p => p.estado === "BODEGA", "Todo lo que está en la bodega (nuevos y devueltos), escaneado o solo por el listado importado."],
  ["se", "Sin escanear", p => sinEscanear(p), "Vinieron en el listado importado y nadie los ha escaneado en la bodega: puede que no hayan llegado o que hayan salido sin escanear. Escanéalos en Recibir para confirmarlos."],
  ["sz", "Sin zona", p => sinZonaB(p), "Sin calle ni carrera: toman la zona del repartidor al despacharlos."],
  ["fz", "Fuera de zona", p => fueraDeZona(p), "Dirección fuera de todas las zonas y sin despachar: se devuelven con acta AF (Devolver)."],
  ["ant", "Días anteriores", p => enBodegaNuevo(p) && diasEnBodega(p) > 0, "Llegaron otro día y todavía no salen a ruta."],
  ["dev", "Devueltos", p => esDevuelto(p), "Volvieron de la ruta y esperan cargarse otra vez o volver al proveedor."],
  ["pr", "Por recibir", p => p.estado === "ESPERADO" && p.esps.some(l => { const x = LOTES.get(l); return x && !x.anulado && !x.cerrado; }), "Vienen en el listado de un cargue abierto y no han llegado."]];
function datosControl(){
  const filas = new Map();
  for(const p of PAQ.values()){
    if(p.estado !== "BODEGA" && p.estado !== "ESPERADO") continue;
    const pv = provDe(p) || "";
    let f = filas.get(pv); if(!f){ f = {pv, c: {}}; COLS_CTRL.forEach(([k]) => f.c[k] = []); filas.set(pv, f); }
    for(const [k, , fn] of COLS_CTRL) if(fn(p)) f.c[k].push(p);
  }
  const l = [...filas.values()].filter(f => COLS_CTRL.some(([k]) => f.c[k].length)).sort((a, b) => b.c.bod.length - a.c.bod.length || a.pv.localeCompare(b.pv, "es"));
  const tot = {pv: "Total", c: {}}; COLS_CTRL.forEach(([k]) => tot.c[k] = l.flatMap(f => f.c[k]));
  return {filas: l, tot};
}
// «Daniel: 3 de días anteriores, 2 sin zona · Javier: 1 fuera de zona» (lo que hay que mirar).
function textoAvisoControl(d, conBodega){
  return d.filas.map(f => { const x = [conBodega && f.c.bod.length ? f.c.bod.length + " en bodega" : "", f.c.ant.length ? f.c.ant.length + " de días anteriores" : "", f.c.sz.length ? f.c.sz.length + " sin zona" : "", f.c.fz.length ? f.c.fz.length + " fuera de zona" : "", f.c.se.length ? f.c.se.length + " sin escanear" : ""].filter(Boolean);
    return x.length ? `${f.pv || "Sin proveedor"}: ${x.join(", ")}` : ""; }).filter(Boolean).join(" · ");
}
function pintarControlProv(){
  const box = $("ctrlBody"); if(!box) return;
  const d = datosControl(), t = d.tot.c.bod.length;
  $("ctrlTot").textContent = t + " en bodega";
  const aviso = textoAvisoControl(d, false);
  $("ctrlAviso").hidden = !aviso;
  $("ctrlAviso").innerHTML = aviso ? `<b>⚠ Revisar en bodega</b> <span>${esc(aviso)}</span>` : "";
  if(!d.filas.length){ box.innerHTML = `<p class="hint">No hay paquetes en bodega ni por recibir.</p>`; return; }
  const celda = (f, k) => { const n = f.c[k].length; return `<td class="n" data-l="${esc(COLS_CTRL.find(c => c[0] === k)[1])}">${n ? `<button type="button" class="ctrlN${["ant", "sz", "fz", "se"].includes(k) ? " alerta" : ""}" data-pv="${esc(f.pv)}" data-k="${k}">${n}</button>` : `<span class="cero">0</span>`}</td>`; };
  const fila = (f, cls) => `<tr class="${cls || ""}"><th scope="row">${esc(f === d.tot ? "Total" : f.pv || "Sin proveedor")}</th>${COLS_CTRL.map(([k]) => celda(f, k)).join("")}</tr>`;
  box.innerHTML = `<div class="ctrlScroll"><table class="ctrlTb"><thead><tr><th>Proveedor</th>${COLS_CTRL.map(([k, t, , a]) => `<th title="${esc(a)}">${esc(t)}${["se", "sz", "fz", "ant", "dev"].includes(k) ? `<small class="ctrlDe">de «En bodega»</small>` : ""}</th>`).join("")}</tr></thead>
    <tbody>${d.filas.map(f => fila(f)).join("")}${d.filas.length > 1 ? fila(d.tot, "tot") : ""}</tbody></table></div>
    <div class="row ctrlAcc"><button type="button" class="small" id="ctrlExcel">Excel del control</button></div>
    <p class="hint">«En bodega» es todo lo que está hoy en la bodega, de cualquier día. Sin escanear, Sin zona, Fuera de zona, Días anteriores y Devueltos <b>son parte de «En bodega»</b> (no se suman); Por recibir es aparte. Toca un número para ver los paquetes.</p>`;
  box.querySelectorAll("button.ctrlN").forEach(b => b.onclick = () => verControl(b.dataset.pv, b.dataset.k));
  $("ctrlExcel").onclick = () => excelControl(d);
}
function verControl(pv, k){
  const d = datosControl(), f = pv === "Total" ? d.tot : d.filas.find(x => x.pv === pv); if(!f) return;
  const [, titulo, , ayuda] = COLS_CTRL.find(c => c[0] === k);
  const ps = f.c[k].slice().sort((a, b) => String(a.recibido || a.devAt || "").localeCompare(String(b.recibido || b.devAt || "")));
  const ubi = p => p.cl != null || p.kr != null ? [p.cl != null ? "Calle " + txtVia(p.cl) : "", p.kr != null ? "Carrera " + txtViaKr(p.kr) : ""].filter(Boolean).join(" · ") : "sin calle ni carrera";
  mostrarListado(`${titulo} · ${pv === "Total" ? "todos" : pv || "Sin proveedor"} (${ps.length})`,
    `<p class="hint">${esc(ayuda)} Toca uno para ver su recorrido.</p><ul class="lista">${ps.map(p => { const l = LOTES.get(p.recLote || p.espLote), dd = diasEnBodega(p);
      return liPaq(p, [p.recibido ? "Recibido " + esc(fechaHora(p.recibido)) : "Sin llegar", l && l.nombre ? "cargue " + esc(l.nombre) : "", esc(ubi(p)), dd > 0 && p.estado === "BODEGA" ? `<b>${dd} día(s) en bodega</b>` : ""].filter(Boolean).join(" · ")); }).join("")}</ul>`);
}
function excelControl(d){
  const fecha = hoy();
  descargarXlsx([{nombre: "Control", anchos: [22, 12, 13, 12, 14, 16, 12, 14], filas: [
    [{v: "Control de bodega por proveedor · " + fechaHora(new Date().toISOString()), b: true}], [],
    ["Proveedor", ...COLS_CTRL.map(c => c[1])],
    ...d.filas.map(f => [f.pv || "Sin proveedor", ...COLS_CTRL.map(([k]) => f.c[k].length)]),
    [{v: "Total", b: true}, ...COLS_CTRL.map(([k]) => ({v: d.tot.c[k].length, b: true}))]]},
   {nombre: "Paquetes", anchos: [22, 18, 16, 18, 14, 12, 12, 22, 18, 10], filas: [
    ["Guía", "Proveedor", "Estado", "Escaneado", "Empresa", "Calle", "Carrera", "Cargue", "Recibido", "Días"],
    ...[...d.tot.c.bod, ...d.tot.c.pr].map(p => [p.guia, provDe(p) || "Sin proveedor", ESTADOS[p.estado] || p.estado, p.estado === "BODEGA" ? (sinEscanear(p) ? "No (solo listado)" : "Sí") : "", p.emp || "", p.cl != null ? txtVia(p.cl) : "", p.kr != null ? txtViaKr(p.kr) : "",
      (LOTES.get(p.recLote || p.espLote) || {}).nombre || "", p.recibido ? fechaHora(p.recibido) : "", p.estado === "BODEGA" ? diasEnBodega(p) : ""])]}],
   `control-bodega-${fecha}.xlsx`);
}
function pintarRecibir(){
  pintarSelectLotes();
  pintarControlProv();
  pintarAcumulado();
  if(typeof pintarCierre === "function") pintarCierre();   // v3.04 (15-cierre.js)
  const l = loteActual();
  $("recInfo").hidden = !l;
  if(!l) return;
  $("recUbicLbl").hidden = !zonasActivas().length; $("recUbic").checked = prefs.pedirUbicSin === true;
  pintarZonasRecibir();
  const s = statsLote(l.lid);
  kpis($("recKpis"), [[s.esperado || "—", "esperados"], [s.rec, "recibidos", "ok"], [s.esperado ? s.faltan : "—", "faltan", s.faltan ? "warn" : ""], [s.sobr, "fuera del listado", s.sobr ? "warn" : ""]]);
  const cerrado = !!l.cerrado;
  $("recScan").disabled = $("recEscribir").disabled = cerrado;
  $("recCerrar").textContent = cerrado ? "Reabrir lote" : "Cerrar lote";
  $("recNota").textContent = (l.prov ? "Proveedor: " + l.prov + " · " : "") + (l.emp ? l.emp + " · " : "") + "Creado " + fechaHora(l.at) + (cerrado ? " · Cerrado " + fechaHora(l.cerrado) : "") +
    (s.esp ? "" : " · Sin listado esperado: los faltantes se calculan con la cantidad que escribiste.");
  const todos = paquetes(p => delLoteP(p, l.lid) && !!p.recibido);
  // v2.45: filtro por empresa (Todas · Xcargo · iMile) y dos vistas: «Últimas» (en orden de lectura) y «Por zona».
  const empresas = conteoEmp(todos);
  if(prefs.recEmp && !empresas.some(([e]) => e === prefs.recEmp)) prefs.recEmp = "";
  const fEmp = prefs.recEmp || "";
  $("recEmpF").hidden = empresas.length < 2;
  $("recEmpF").innerHTML = [["", "Todas", todos.length], ...empresas.map(([e, n]) => [e, e || "Sin empresa", n])]
    .map(([e, t, n]) => `<button type="button" class="chip fchip em-${esc((e || "todas").toLowerCase())}" data-emp="${esc(e)}" aria-pressed="${e === fEmp}">${esc(t)} ${n}</button>`).join("");
  $("recEmpF").querySelectorAll("button").forEach(b => b.onclick = () => { prefs.recEmp = b.dataset.emp; savePrefs(); pintarRecibir(); });
  const lista = todos.filter(p => !fEmp || (p.emp || "") === fEmp);
  const ver = prefs.recVer === "zona" && zonasActivas().length ? "zona" : "ultimas";
  document.querySelectorAll(".recVer button").forEach(b => { b.setAttribute("aria-pressed", b.dataset.ver === ver); b.onclick = () => { prefs.recVer = b.dataset.ver; savePrefs(); pintarRecibir(); }; });
  document.querySelector(".recVer").hidden = !zonasActivas().length;
  $("recListaT").textContent = ver === "zona" ? "Paquetes por zona" : "Últimas lecturas";
  $("recLista").hidden = ver === "zona"; $("recGrupos").hidden = ver !== "zona";
  const linea = p => liPaq(p, (ver === "zona" ? ubicTxt(p) + " · " : "") + "Recibido " + fechaHora(p.recibido) + (p.esps.includes(l.lid) || !s.esp ? "" : " · fuera del listado") + (p.recLote && p.recLote !== l.lid ? " · llegó antes en «" + ((LOTES.get(p.recLote) || {}).nombre || "otro cargue") + "»" : ""));
  if(ver === "ultimas"){
    pintarLista($("recLista"), lista.sort((a, b) => b.recibido.localeCompare(a.recibido)).map(linea), 30, "Aún no hay paquetes recibidos en este lote.");
    return;
  }
  // Por zona: un bloque plegable por zona (color de la zona), con el número por empresa; adentro, separados por empresa.
  const grupos = new Map();
  lista.forEach(p => { const z = zonaDe(p), k = z ? z.zid : ""; if(!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(p); });
  const orden = [...zonasActivas().map(z => z.zid), ""].filter(k => grupos.has(k));
  const abiertos = new Set(prefs.recAbiertos || []);
  $("recGrupos").innerHTML = orden.map(k => {
    const z = k ? ZONAS.get(k) : null, ps = grupos.get(k);
    const ce = Object.fromEntries(conteoEmp(ps).map(([e, n]) => [e || "—", n]));
    return `<details class="zgrp" style="--zc:${esc(z ? z.color : "#777")}" data-zid="${esc(k)}"${abiertos.has(k) ? " open" : ""}>
      <summary><b>${esc(z ? z.nombre : "Sin zona")}</b><span class="zgN">${ps.length}</span><small class="zemp">${desgloseEmp(ce)}</small></summary>
      <div class="zgBody"></div></details>`;
  }).join("") || `<p class="hint">Aún no hay paquetes recibidos en este lote.</p>`;
  // Se pinta adentro solo al abrir (un lote de 600 no pinta 600 filas de una).
  const llenar = d => {
    const ps = grupos.get(d.dataset.zid) || [];
    d.querySelector(".zgBody").innerHTML = conteoEmp(ps).map(([emp, n]) => `<h4 class="grpEmp em-${esc((emp || "x").toLowerCase())}">${esc(emp || "Sin empresa")} · ${n}</h4><ul class="lista">${ps.filter(p => (p.emp || "") === emp).sort((a, b) => (a.cl ?? 999) - (b.cl ?? 999) || (a.kr ?? 999) - (b.kr ?? 999)).map(linea).join("")}</ul>`).join("");
  };
  $("recGrupos").querySelectorAll("details").forEach(d => {
    if(d.open) llenar(d);
    d.ontoggle = () => {
      const a = new Set(prefs.recAbiertos || []); d.open ? a.add(d.dataset.zid) : a.delete(d.dataset.zid);
      prefs.recAbiertos = [...a]; savePrefs(); if(d.open) llenar(d);
    };
  });
}
$("recUbic").onchange = e => { prefs.pedirUbicSin = e.target.checked; savePrefs(); };
$("recLote").onchange = e => { prefs.lote = e.target.value || null; savePrefs(); pintarRecibir(); };
/* v2.80: proveedor de un cargue. El nombre escrito solo vale si en la lista se eligió «Otro…»: antes, escribir algo en
   «Si es otro proveedor» con «Daniel» elegido creaba el cargue a nombre de lo escrito (caso real: «Primer lote»). */
const camposProv = actual => [{id:"prov", label:"Proveedor (quién trae la mercancía)", type:"select", options:[...proveedores(), ["", "Otro…"]], value: actual},
  {id:"provN", label:"Si es otro proveedor, su nombre (elige «Otro…» en la lista)", type:"text", max:30}];
const errorProv = v => !v.prov && !v.provN.trim() ? "Elige el proveedor o escribe su nombre."
  : v.prov && v.provN.trim() ? `Elegiste «${v.prov}» en la lista y escribiste «${v.provN.trim()}». Para un proveedor nuevo elige «Otro…»; si es ${v.prov}, borra el nombre escrito.` : "";
const provElegido = v => (v.prov || v.provN.trim()).slice(0, 30);
$("recNuevo").onclick = async () => {
  const v = await pedir({title:"Nuevo lote de recepción", msg:"Un lote es cada llegada de paquetes (un camión, un corte del día). Sirve para cuadrar lo esperado contra lo recibido.",
    fields:[...camposProv(),
      {id:"emp", label:"Empresa", type:"select", options:EMPRESAS}, {id:"nom", label:"Nombre (opcional)", type:"text", max:40}, {id:"n", label:"Cantidad esperada (opcional)", type:"text", max:5}],
    yes:"Crear", check: v => errorProv(v) || (v.n.trim() && !/^\d{1,5}$/.test(v.n.trim()) ? "La cantidad debe ser un número." : "")});
  if(!v) return;
  const d = new Date(), lid = uuid(), prov = provElegido(v);
  const nombre = v.nom.trim() || `${prov} · ${v.emp} ${pad2(d.getDate())}/${pad2(d.getMonth()+1)} ${horaDe(d.toISOString())}`;
  registrar("LOTE", null, {lid, nombre, emp: v.emp, esperado: +v.n || 0, prov});
  prefs.lote = lid; savePrefs(); pintarRecibir();
  toast("Lote «" + nombre + "» creado. Ya puedes escanear.");
};

/* ---- Recibir una guía ---- */
async function recibirGuia(g){
  const l = loteActual(); if(!l || l.cerrado) return {tipo:"mal", txt:"No hay un lote abierto."};
  const p = paq(g), s = statsLote(l.lid);
  // v3.02: importada y nunca escaneada: leerla aquí confirma que está físicamente en la bodega.
  if(p && sinEscanear(p)){
    const e = registrar("RECIBIDO", g, {lid: p.recLote || l.lid, emp: p.emp || l.emp, confirma: true});
    return {tipo:"ok", txt:"Confirmada en bodega (estaba solo en el listado)" + (p.recLote && p.recLote !== l.lid ? " · es de otro lote" : ""), evs:[e.id]};
  }
  if(p && p.estado === "BODEGA") return {tipo:"rep", txt:"Ya estaba en bodega" + (p.recLote && p.recLote !== l.lid ? " (de otro lote)" : "")};
  if(p && p.estado === "RUTA"){
    if(!await preguntarEnEscaner(`${g} figura en ruta con ${repNombre(p.rid)}. ¿Recibirla en bodega como devuelta?`, "Recibir como devuelta")) return {tipo:"mal", txt:"Omitida: sigue en ruta con " + repNombre(p.rid)};
    const e = registrar("DEVUELTO", g, {rid: p.rid, motivo: "Recibida en bodega"});
    return {tipo:"ok", txt:"Devuelta por " + repNombre(e.d.rid), evs:[e.id]};
  }
  if(entregadaEnLiq(p)){
    // v3.02: se cerró como entregada al liquidar y está en la bodega: es una devolución que no se descargó.
    const x = datosNoDescargada(p);
    if(!await preguntarEnEscaner(preguntaNoDescargada(g, x), "Registrar devolución")) return {tipo:"mal", txt:"Omitida: figura entregada por " + x.nombre};
    const y = registrarNoDescargada(p);
    return {tipo:"ok", txt:`Devuelta por ${y.nombre} · no se había descargado${txtPagada(y)}`, evs:[y.e.id], cls:"aviso"};
  }
  if(p && (p.estado === "ENTREGADO" || p.estado === "FALTANTE")){
    if(!await preguntarEnEscaner(`${g} figura como ${ESTADOS[p.estado].toLowerCase()}. ¿Volver a ingresarla a la bodega?`, "Ingresar")) return {tipo:"mal", txt:"Omitida: figura como " + ESTADOS[p.estado].toLowerCase()};
  }
  if(!p){
    // v3.04: número de la etiqueta distinto al del listado → se recibe la del listado.
    const cs = parecidasDelListado(g);
    if(cs.length === 1 && await preguntarEnEscaner(preguntaParecida(g, cs[0]), "Sí, es " + cs[0].guia)){
      const nov = notaParecida(g, cs[0]), r2 = await recibirGuia(cs[0].guia);
      return {...r2, txt: "Es " + cs[0].guia + " del listado · " + r2.txt, evs: [nov.id, ...(r2.evs || [])]};
    }
  }
  if(!p && l.emp !== "Otra" && guiaRara(g) && !await preguntarEnEscaner(AVISO_RARA(g) + " ¿Guardarla así?", "Sí, es la guía")) return {tipo:"mal", txt:"Omitida: número raro, revisa la etiqueta"};
  const e = registrar("RECIBIDO", g, {lid: l.lid, emp: l.emp}), evs = [e.id];
  const enListado = p && p.esps.includes(l.lid);
  let txt = enListado ? "Recibida · en el listado" : p && p.espLote ? "Recibida · estaba en el listado de otro lote" : s.esp ? "Recibida · NO está en el listado" : "Recibida";
  // Zonificación: el paquete sin datos (no vino en un listado con dirección) se recibe solo con la guía.
  // v2.54: ya no se pregunta por defecto; la zona se le pone al despacharlo (la del repartidor). Si se marca
  // «Pedir calle y carrera…», se pide en el mismo paso como antes.
  if(zonasActivas().length){
    if(prefs.pedirUbicSin === true && !tieneUbic(paq(g))){ const u = guardarUbicacion(g, await pedirUbicacion(g)); if(u) evs.push(u.id); }
    const z = zonaDe(paq(g)); txt += " → " + (z ? z.nombre : "sin zona");
  }
  return {tipo:"ok", txt, evs, cls: s.esp && !enListado ? "aviso" : ""};
}
const cfgRecibir = () => ({
  titulo:"Recibir en bodega", alLeer: recibirGuia,
  objetivo: () => { const l = loteActual(); if(!l) return ""; const s = statsLote(l.lid); return `Lote ${l.nombre} · ${s.rec} recibidos` + (s.esperado ? ` de ${s.esperado} · faltan ${s.faltan}` : ""); },
  contador: () => "recibidas en esta pasada", alCerrar: pintarTodo
});
$("recScan").onclick = () => abrirEscaner(cfgRecibir());
$("recEscribir").onclick = () => escribirGuia(cfgRecibir());

/* ---- Listado esperado (manifiesto) ----
   Formato del listado de Xcargo / iMile aún sin confirmar: se acepta texto pegado o un archivo .csv/.txt y se toma
   toda palabra que parezca guía. Un .xlsx se debe guardar antes como CSV. */
function guardarManifiesto(lid){
  const l = LOTES.get(lid), gs = guiasDeTexto($("mfTxt").value);
  if(!gs.length){ $("mfInfo").textContent = "No se encontró ninguna guía en el texto."; return; }
  let nuevas = 0, otras = 0;
  gs.forEach(g => {
    const p = paq(g);
    if(p && p.esps.includes(lid)) return;
    if(p && p.espLote) otras++;
    registrar("ESPERADO", g, {lid, emp: l.emp}); nuevas++;
  });
  $("dlgLista").close(); pintarTodo();
  toast(`${nuevas} guía(s) agregadas al listado` + (otras ? ` · ${otras} de ellas también venían en otro cargue` : "") + ".");
}
// v2.51: exportar lo recibido en el lote elegido (abierto o cerrado).
$("recExcel").onclick = () => { const l = loteActual(); if(l) excelLote(l.lid); };
$("recFaltan").onclick = () => {
  const l = loteActual(); if(!l) return;
  const falt = paquetes(p => p.esps.includes(l.lid) && p.estado === "ESPERADO").sort((a, b) => a.guia.localeCompare(b.guia));
  const sobr = statsLote(l.lid).esp ? paquetes(p => p.recLote === l.lid && !p.espLote) : [];
  mostrarListado("Faltantes y sobrantes · " + l.nombre,
    `<h3>Faltan (${falt.length})</h3><ul class="lista">${falt.map(p => liPaq(p)).join("") || "<li class='vacio'>Ninguno.</li>"}</ul>
     <h3>Recibidos fuera del listado (${sobr.length})</h3><ul class="lista">${sobr.map(p => liPaq(p)).join("") || "<li class='vacio'>Ninguno.</li>"}</ul>`,
    [["Excel", () => excelLote(l.lid)]]);
};
/* ---- Anular un cargue (v2.45): «cargamos el archivo que no era» ----
   Solo si ninguno de sus paquetes salió de la bodega (asignado, entregado, devuelto, faltante). Nada se borra: se
   registran ANULAR de las lecturas de ese lote (listado, recepción y su ubicación) y el lote queda «anulado» en el
   histórico. Los paquetes que también estaban en otro lote siguen allá. Luego se puede importar el archivo correcto. */
function revisarAnulable(l){
  const guias = new Set(), bloq = [];
  for(const [g, evs] of POR_GUIA){
    if(!evs.some(e => (e.tipo === "ESPERADO" || e.tipo === "RECIBIDO") && e.d.lid === l.lid)) continue;
    guias.add(g);
    const p = paq(g);
    // v2.74: si el paquete llegó en otro cargue (este solo lo repetía en su listado), anular este no lo toca: no bloquea.
    const propio = p && (p.recLote === l.lid || (!p.recLote && p.espLote === l.lid));
    if(propio && (p.estado === "RUTA" || p.estado === "ENTREGADO" || p.estado === "FALTANTE" || p.devs)) bloq.push(p);
  }
  return {guias, bloq};
}
async function anularCargue(){
  const l = loteActual(); if(!l) return;
  const {guias, bloq} = revisarAnulable(l);
  if(bloq.length){
    mostrarListado("No se puede anular «" + l.nombre + "»", `<p class="alerta">${bloq.length} paquete(s) de este cargue ya salieron de la bodega (asignados, entregados o devueltos). Corrige primero esas asignaciones (Despachar → Lleva → tocar el paquete → «Quitar asignación») y vuelve a intentar.</p><ul class="lista">${bloq.slice(0, 50).map(p => liPaq(p, "")).join("")}</ul>`);
    return;
  }
  const v = await pedir({title: "Anular el cargue «" + l.nombre + "»",
    msg: `Se quitan sus ${guias.size} paquete(s) de la bodega (los que también están en otro cargue siguen allá). Queda en el histórico que se anuló, quién y cuándo. Después puedes importar el archivo correcto.\nEscribe ANULAR para confirmar.`,
    fields: [{id: "c", label: "Confirmación", type: "text", max: 10}], yes: "Anular cargue",
    check: x => x.c.trim().toUpperCase() === "ANULAR" ? "" : "Escribe ANULAR."});
  if(!v) return;
  for(const g of guias){
    const evs = POR_GUIA.get(g) || [], anul = new Set(evs.filter(e => e.tipo === "ANULAR").map(e => e.d.ref));
    const deOtro = evs.some(e => (e.tipo === "ESPERADO" || e.tipo === "RECIBIDO") && e.d.lid !== l.lid && !anul.has(e.id));
    for(const e of evs.slice()){
      if(anul.has(e.id) || e.tipo === "ANULAR") continue;
      const delLote = (e.tipo === "ESPERADO" || e.tipo === "RECIBIDO") && e.d.lid === l.lid;
      if(delLote || (!deOtro && (e.tipo === "UBICACION" || e.tipo === "NOVEDAD"))) registrar("ANULAR", g, {ref: e.id, motivo: "Cargue anulado"});
    }
  }
  registrar("LOTE", null, {lid: l.lid, nombre: l.nombre, emp: l.emp, esperado: l.esperado, prov: l.prov || "", anulado: true});
  prefs.lote = null; savePrefs(); pintarTodo();
  toast(`Cargue «${l.nombre}» anulado: ${guias.size} paquete(s) fuera de la bodega.`);
}
$("recAnular").onclick = anularCargue;
/* v2.80: «Cambiar proveedor» del cargue elegido. Un evento LOTE con el mismo lid y el proveedor nuevo: vale el último
   (se sincroniza al otro celular y queda en el historial). Los paquetes toman el proveedor de su primer cargue
   (provDe), así que pasan todos al nuevo en el acumulado, la planilla y el Excel. No cambia estados, repartidores,
   cierre ni anulación. Si el nombre del cargue empezaba con el proveedor anterior (nombre automático), se corrige. */
async function cambiarProveedor(){
  const l = loteActual(); if(!l) return;
  const v = await pedir({title: "Cambiar proveedor", msg: `Cargue «${l.nombre}». Hoy está a nombre de «${l.prov || "sin proveedor"}».\nSus paquetes pasan al proveedor nuevo en el acumulado, la planilla y el Excel. No cambia nada más.`,
    fields: camposProv(l.prov), yes: "Cambiar", check: errorProv});
  if(!v) return;
  const prov = provElegido(v);
  if(prov === (l.prov || "")){ toast("El cargue ya está a nombre de «" + prov + "»."); return; }
  const nombre = l.prov && l.nombre.startsWith(l.prov + " · ") ? (prov + l.nombre.slice(l.prov.length)).slice(0, 40) : l.nombre;
  const n = paquetes(p => p.espLote === l.lid || (!p.espLote && p.recLote === l.lid)).length;
  registrar("LOTE", null, {lid: l.lid, nombre, emp: l.emp, esperado: l.esperado, prov});
  pintarTodo();
  toast(`Cargue a nombre de «${prov}»: ${n} paquete(s) cambiados.`);
}
$("recProv").onclick = cambiarProveedor;
$("recCerrar").onclick = async () => {
  const l = loteActual(); if(!l) return;
  if(l.cerrado){ registrar("LOTE", null, {lid: l.lid, nombre: l.nombre, emp: l.emp, esperado: l.esperado, prov: l.prov || "", reabrir: true}); pintarTodo(); return; }
  const s = statsLote(l.lid);
  const msg = s.esperado ? `Recibidos ${s.rec} de ${s.esperado}.` + (s.faltan ? ` Faltan ${s.faltan}: quedan como «esperados sin recibir» para reclamarlos.` : " No falta ninguno.") : `Recibidos ${s.rec}.`;
  if(!await confirmar("Cerrar " + l.nombre, msg + " Un lote cerrado no recibe más lecturas (se puede reabrir).", "Cerrar lote")) return;
  registrar("LOTE_CERRADO", null, {lid: l.lid});
  prefs.lote = null; savePrefs(); pintarTodo();
};
// v2.98: el control se abre o se recoge y se recuerda por celular (por defecto abierto en el PC, recogido en el celular).
(() => { const d = $("recControl"); if(!d) return;
  d.open = prefs.ctrlAbierto != null ? !!prefs.ctrlAbierto : matchMedia("(min-width:1024px)").matches;
  d.addEventListener("toggle", () => { prefs.ctrlAbierto = d.open; savePrefs(); }); })();
