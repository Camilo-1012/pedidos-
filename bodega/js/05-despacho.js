/* Despacho: elegir repartidor y escanear lo que se lleva. Avisa si la guía ya la tiene otro, si no se recibió
   o si figura como entregada, y pide confirmar antes de cambiar nada. Planilla de salida por repartidor. */
"use strict";
/* v2.77: repartidores en dos grupos para no buscar entre todos.
   - Despachar («des»): arriba los que aún no salen hoy; plegados abajo, «Ya despachados hoy (N)».
     Despachado = tiene al menos un paquete asignado hoy (el mismo criterio del indicador «asignados hoy»).
   - Devolver («dev»): arriba los que tienen paquetes por liquidar (de hoy o de días anteriores); plegados abajo,
     «Sin paquetes por liquidar (N)».
   Nada se esconde del todo: el grupo plegado es un <details> que se abre con un toque (2.ª salida, correcciones…).
   El elegido no cambia de grupo mientras se trabaja con él (GRUPO_FIJO): se reacomoda al elegir a otro.
   El grupo plegado se abre solo si el elegido está en él. Abierto/cerrado se recuerda por día en este celular. */
const GRUPO_FIJO = {};
function gruposReps(modo){
  const d = hoy(), conAsig = new Set(), conRuta = new Set();
  for(const p of PAQ.values()) if(p.estado === "RUTA") conRuta.add(p.rid);
  if(modo === "des") for(const e of evsDia(d)) if(e.tipo === "ASIGNADO" && (e.d || {}).rid) conAsig.add(e.d.rid);
  return modo === "dev" ? rid => conRuta.has(rid) : rid => !conAsig.has(rid);   // true = pendiente (va arriba)
}
const TXT_LISTOS = {des: n => `Ya despachados hoy (${n})`, dev: n => `Sin paquetes por liquidar (${n})`};
// v2.98: cuando ya salieron todos, avisar (sin preguntar) qué quedó en bodega y de quién.
function avisoQuedan(){
  const d = datosControl(), n = d.tot.c.bod.length;
  return n ? ` <span class="quedan">Quedan <b>${n}</b> en bodega: ${esc(textoAvisoControl(d, true))}.</span>` : "";
}
const TXT_TODOS = {des: "Ya salieron todos hoy. Ábrelos abajo para una 2.ª salida o una corrección.", dev: "Nadie tiene paquetes por liquidar."};
function botonesReps(box, sel, alElegir, modo){
  const reps = repsActivos();
  if(!reps.length){ box.innerHTML = `<p class="hint">No hay repartidores. Agrégalos en el menú ☰ → Repartidores.</p>`; return; }
  const enRuta = new Map(), antes = new Map(), d = hoy();
  for(const p of PAQ.values()) if(p.estado === "RUTA"){ const m = diaDe(p.asignado) === d ? enRuta : antes; if(!m.has(p.rid)) m.set(p.rid, []); m.get(p.rid).push(p); }
  // v2.60: lo de hoy y, aparte, lo que sigue en ruta de días anteriores.
  const lleva = rid => { const l = enRuta.get(rid) || [], a = (antes.get(rid) || []).length;
    return "Hoy " + l.length + (l.length ? " (" + txtEmp(l) + ")" : "") + (a ? " · días anteriores " + a : ""); };
  // v2.76: guarda dónde estaba deslizada la fila para no hacerla saltar al refrescar (sincronización cada pocos segundos).
  // v2.78: con grupos, la fila deslizable es .repsPend (los pendientes); los despachados van en su sección debajo.
  const filaVieja = box.querySelector(".repsPend") || box;
  const scrollAnt = box.dataset.sel === (sel || "") && filaVieja.dataset.ubicada === "1" ? filaVieja.scrollLeft : null;
  const boton = r => `<button type="button" data-rid="${esc(r.rid)}" aria-pressed="${r.rid === sel}">${esc(r.nombre)}<small>${esc(lleva(r.rid))}${VINC.has(r.rid) ? " · 📱" : ""}</small>${zonasDeRep(r.rid).length ? `<small class="zs">${esc(zonasDeRep(r.rid).map(z => z.nombre).join(", "))}</small>` : ""}</button>`;
  if(!modo){ box.innerHTML = reps.map(boton).join(""); }
  else {
    const pend = gruposReps(modo), fijo = GRUPO_FIJO[box.id];
    if(sel && !(fijo && fijo.rid === sel)) GRUPO_FIJO[box.id] = {rid: sel, pend: pend(sel)};
    const esPend = r => r.rid === sel ? GRUPO_FIJO[box.id].pend : pend(r.rid);
    const arriba = reps.filter(esPend), abajo = reps.filter(r => !esPend(r));
    const ab = (prefs.repsAbierto || {})[modo] === hoy() || abajo.some(r => r.rid === sel);
    box.innerHTML = (arriba.length ? `<div class="repsPend">${arriba.map(boton).join("")}</div>` : `<p class="hint repsTodos">${TXT_TODOS[modo]}${modo === "des" ? avisoQuedan() : ""}</p>`) +
      (abajo.length ? `<details class="repsListos"${ab ? " open" : ""}><summary>${esc(TXT_LISTOS[modo](abajo.length))}</summary><div class="repsListosG">${abajo.map(boton).join("")}</div></details>` : "");
    const det = box.querySelector("details.repsListos");
    if(det) det.ontoggle = () => { prefs.repsAbierto = {...(prefs.repsAbierto || {}), [modo]: det.open ? hoy() : ""}; savePrefs(); };
  }
  box.querySelectorAll("button[data-rid]").forEach(b => b.onclick = () => alElegir(b.dataset.rid));
  box.classList.toggle("conSel", !!sel); box.classList.toggle("agrupado", !!modo); box.dataset.sel = sel || "";
  filaDeslizable(modo ? box.querySelector(".repsPend") : box, scrollAnt);
}
/* v2.76: fila deslizable (celular): conserva la posición o, si cambió la elección, muestra la elegida al inicio.
   Solo mueve scrollLeft de la fila (no la página). En el computador la fila no se desliza y no hace nada. */
// Si la fila está oculta (otra pestaña) no se puede medir: queda sin ubicar y se ubica al mostrarse (data-ubicada).
function filaDeslizable(box, antes){
  if(!box) return;
  box.dataset.ubicada = box.clientWidth ? "1" : "0";
  if(!box.clientWidth || box.scrollWidth <= box.clientWidth + 1) return;
  if(antes != null){ box.scrollLeft = antes; return; }
  const b = box.querySelector('[aria-pressed="true"]');
  if(b) box.scrollLeft = Math.max(0, b.offsetLeft - box.offsetLeft - 16);
}
const repActual = () => { const r = REPS.get(prefs.rep); return r && r.activo ? r : null; };
function elegirRep(rid){ prefs.rep = rid; savePrefs(); pintarDespachar(); pintarDevolver(); }

function pintarDespachar(){
  const r = repActual();
  botonesReps($("desReps"), r && r.rid, elegirRep, "des");
  pintarAhora(r);
  $("desInfo").hidden = !r; if(!r) return;
  const x = delRepartidor(r.rid);
  pintarParaQuien(r);
  pintarZonasRep(r);
  pintarZonasDespacho(r.rid);
  pintarSalida(r);
  const sinZona = faltaZona(r);
  ["desScan", "desEscribir"].forEach(id => { $(id).classList.toggle("bloq", sinZona); $(id).setAttribute("aria-disabled", String(sinZona)); });
  kpis($("desKpis"), [[x.asignadosDia.length, "asignados hoy"], [x.enRutaHoy.length, "en ruta de hoy", "zone"], [x.enRutaAntes.length, "en ruta de días anteriores", x.enRutaAntes.length ? "warn" : ""], [x.devueltosDia.length, "devueltos hoy"], [x.entregadosDia.length, "entregados hoy", "ok"]]);
  // Lo que lleva hoy, por empresa (Xcargo / iMile), para cuadrar con cada operador.
  const ce = conteoEmp(x.enRutaHoy);
  $("desEmp").hidden = !ce.length;
  // v2.44: también por proveedor (Daniel, Javier…), para saber de quién es la mercancía que lleva.
  const cp = conteoProv(x.enRutaHoy).filter(([pv]) => pv);
  if(ce.length) kpis($("desEmp"), [...ce.map(([e, n]) => [n, "lleva de " + (e || "sin empresa")]), ...cp.map(([pv, n]) => [n, "de " + pv, "prov"])]);
  const sep = (t, n) => `<li class="vacio sepDia"><b>${esc(t)}</b> · ${n}</li>`;
  const filaL = p => liPaq(p, "Asignado " + fechaHora(p.asignado) + " · toca para corregir");
  pintarLista($("desLista"), [...(x.enRutaAntes.length ? [sep("Hoy", x.enRutaHoy.length)] : []), ...x.enRutaHoy.map(filaL),
    ...(x.enRutaAntes.length ? [sep("De días anteriores (por liquidar)", x.enRutaAntes.length), ...x.enRutaAntes.map(filaL)] : [])], 40, "Todavía no lleva paquetes.");
}

/* v2.84: «Cargando ahora en otro celular». Pedido de Camilo: aunque aquí esté elegido Javier, ver a quién le están
   cargando paquetes desde otro celular (p. ej. Luis despachando a Camilo). Sale de los ASIGNADO que llegaron de la
   nube con otro dispositivo (e.dev ≠ DEV_ID) en los últimos AHORA_MIN minutos, por celular y repartidor. Retraso:
   lo que tarde la sincronización (≈3 s en subir + hasta 15 s en bajar). Sin datos nuevos ni cambios en Supabase. */
const AHORA_MIN = 5;
function cargandoAhora(){
  const lim = Date.now() - AHORA_MIN * 60000, m = new Map();
  const dias = [...new Set([diaDe(new Date(lim).toISOString()), hoy()])];
  for(const e of dias.flatMap(evsDiaTodos)){
    if(e.tipo !== "ASIGNADO" || !e.dev || e.dev === DEV_ID || !e.d || !e.d.rid) continue;
    const t = new Date(e.at).getTime(); if(t < lim || t > Date.now() + 120000) continue;
    const k = e.dev + "|" + e.d.rid, x = m.get(k) || {rid: e.d.rid, por: e.por || "Otro celular", n: 0, ult: 0};
    x.n++; if(t > x.ult){ x.ult = t; x.por = e.por || x.por; } m.set(k, x);
  }
  return [...m.values()].sort((a, b) => b.ult - a.ult);
}
const haceTxt = t => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? "hace " + Math.max(s, 1) + " s" : "hace " + Math.round(s / 60) + " min"; };
function pintarAhora(r){
  const box = $("desAhora"); if(!box) return;
  const l = cargandoAhora();
  box.hidden = !l.length;
  // Marca en el botón del repartidor (por CSS, sin cambiar su texto).
  document.querySelectorAll("#desReps button[data-rid]").forEach(b => { const x = l.find(o => o.rid === b.dataset.rid);
    b.classList.toggle("cargandoOtro", !!x); if(x) b.dataset.cargando = "Cargando: " + x.por; else delete b.dataset.cargando; });
  if(!l.length){ box.innerHTML = ""; return; }
  box.innerHTML = `<b class="ahoraT"><span class="ahoraPunto" aria-hidden="true"></span>Cargando ahora en otro celular</b>
    <ul>${l.map(x => `<li class="${r && x.rid === r.rid ? "mismo" : ""}"><span><b>${esc(x.por)}</b> le está cargando a <b class="ahoraRep">${esc(repNombre(x.rid))}</b></span><span class="hint">${x.n} guía(s) · última ${haceTxt(x.ult)}</span>${r && x.rid === r.rid ? `<span class="ahoraOjo">Ojo: es el mismo repartidor que tienes elegido aquí</span>` : ""}</li>`).join("")}</ul>`;
}
// Se refresca solo (para que «hace N s» avance y se quite a los 5 minutos) mientras Despachar está a la vista.
setInterval(() => { if(document.visibilityState === "visible" && prefs.vista === "vDespachar") pintarAhora(repActual()); }, 15000);

/* v2.83: a quién se le está despachando, siempre a la vista (pedido de Camilo: que no se equivoquen de repartidor).
   Arriba de Despachar un recuadro grande; en el celular también en la barra fija de «Escanear»; y en el escáner
   («Para: NOMBRE»). Solo presentación: el repartidor sigue siendo el elegido en el paso 1. */
function pintarParaQuien(r){
  const s = salidaActual(r.rid), z = s && s.zid && ZONAS.get(s.zid);
  const zs = zonasDeRep(r.rid).map(o => o.nombre);
  const donde = s ? `${ordSal(s.n)} salida${z ? " · " + z.nombre : ""}` : (zs.length ? zs.join(", ") : "Sin zona marcada");
  $("desPara").innerHTML = `<span class="paraEtq">Estás despachando a</span><b class="paraNom">${esc(r.nombre)}</b><span class="paraDet">${esc(donde)}</span>`;
  $("desParaFija").innerHTML = `Para: <b>${esc(r.nombre)}</b>${z ? " · " + esc(z.nombre) : ""}`;
}

/* ===== v2.64: salidas del día (1ª, 2ª, 3ª…), cada una con su zona =====
   Lo escaneado en una salida queda en la zona de la salida (ASIGNADO d.sal, d.zsal), aunque la dirección caiga en
   otra zona; la dirección no se borra. La planilla sale por salida o todas las del día. Sin cambios en Supabase. */
const ordSal = n => n + "ª";
function salidasDe(rid, dia){
  dia = dia || hoy();
  const m = new Map();
  for(const e of evsDia(dia)){
    const d = e.d || {};
    if(e.tipo !== "ASIGNADO" || d.rid !== rid || !d.sal) continue;
    // v2.75: la zona de la salida es la de su asignación más reciente (si se le cambió la zona, manda la nueva).
    const o = m.get(d.sal) || {n: +d.sal, zid: d.zsal || "", at: e.at, ult: e.at}; if(e.at < o.at) o.at = e.at;
    if(e.at >= o.ult){ o.ult = e.at; o.zid = d.zsal || ""; } m.set(d.sal, o);
  }
  return [...m.values()].map(({ult, ...o}) => o).sort((a, b) => a.n - b.n);
}
function salidaActual(rid){
  const s = (prefs.salAct || {})[rid];
  if(s && s.dia === hoy()) return s;
  const l = salidasDe(rid); return l.length ? {...l[l.length - 1], dia: hoy()} : null;
}
const paqDeSalida = (rid, n) => paquetes(p => p.ultRid === rid && p.sal === n && diaDe(p.asignado) === hoy() && p.estado !== "BODEGA");
function fijarSalida(rid, n, zid){ prefs.salAct = {...(prefs.salAct || {}), [rid]: {dia: hoy(), n, zid: zid || ""}}; savePrefs(); }
async function nuevaSalida(r){
  const n = Math.max(0, ...salidasDe(r.rid).map(o => o.n), ...(salidaActual(r.rid) ? [salidaActual(r.rid).n] : [])) + 1;
  const zs = zonasActivas();
  if(!zs.length){ fijarSalida(r.rid, n, ""); pintarDespachar(); return true; }
  const mias = zonasDeRep(r.rid), usadas = new Set(salidasDe(r.rid).map(o => o.zid));
  const orden = [...mias, ...zs.filter(z => !mias.some(m => m.zid === z.zid))];
  const def = (mias.find(z => !usadas.has(z.zid)) || mias[0] || zs[0]).zid;
  const v = await pedir({title: `${ordSal(n)} salida de ${r.nombre}`, msg: "Elige la zona de esta salida. Todo lo que escanees queda en esta zona, aunque la dirección sea de otra.",
    fields: [{id: "zid", label: "Zona", type: "select", options: orden.map(z => [z.zid, z.nombre + (mias.some(m => m.zid === z.zid) ? "" : " (no es de sus zonas)")]), value: def}], yes: "Empezar " + ordSal(n) + " salida"});
  if(!v) return false;
  fijarSalida(r.rid, n, v.zid); pintarDespachar(); return true;
}
// Antes de escanear: si no hay salida hoy, se crea (con una sola zona del repartidor, sola; con varias, se pregunta).
async function exigirSalida(){
  const r = repActual(); if(!r) return false;
  if(salidaActual(r.rid)) return true;
  const mias = zonasDeRep(r.rid);
  if(!zonasActivas().length || mias.length === 1){ fijarSalida(r.rid, 1, mias.length === 1 ? mias[0].zid : ""); pintarDespachar(); return true; }
  return nuevaSalida(r);
}
function pintarSalida(r){
  const box = $("desSalida"); if(!box) return;
  const s = salidaActual(r.rid), l = salidasDe(r.rid);
  if(s && !l.some(o => o.n === s.n)) l.push(s);
  const zn = zid => { const z = ZONAS.get(zid); return z ? z.nombre : ""; };
  box.innerHTML = `<div class="salAct"><div><span class="hint">Salida actual</span><b>${s ? ordSal(s.n) + " salida" + (s.zid ? " · " + esc(zn(s.zid)) : "") : "Ninguna hoy"}</b></div>
      <div class="row" style="gap:6px"><button type="button" class="small" id="desNuevaSal">Nueva salida</button>${zonaSalidaHuerfana(r) ? `<button type="button" class="small" id="desZonaSal">Cambiar a ${esc(zonaSalidaHuerfana(r).map(z => z.nombre).join(" o "))}</button>` : ""}${l.some(o => paqDeSalida(r.rid, o.n).some(p => p.estado === "RUTA" && p.rid === r.rid)) ? `<button type="button" class="small" id="desPasarSal">Pasar salida a otro…</button><button type="button" class="small" id="desDeshacerSal">Deshacer salida…</button>` : ""}</div></div>
    ${l.length > 1 || (l.length && paqDeSalida(r.rid, l[0].n).length) ? `<div class="salLista">${l.map(o => `<span class="chip${s && o.n === s.n ? " zona" : ""}"${s && o.n === s.n && ZONAS.get(o.zid) ? ` style="--zc:${esc(ZONAS.get(o.zid).color)}"` : ""}>${ordSal(o.n)}${o.zid ? " · " + esc(zn(o.zid)) : ""} · ${paqDeSalida(r.rid, o.n).length}</span>`).join("")}</div>` : ""}
    <p class="hint" style="margin:0">${s && s.zid ? "Lo que escanees queda en <b>" + esc(zn(s.zid)) + "</b>, aunque la dirección sea de otra zona." : "Cada salida (1ª, 2ª, 3ª…) sale aparte en la planilla."}</p>`;
  $("desNuevaSal").onclick = () => nuevaSalida(r);
  if($("desPasarSal")) $("desPasarSal").onclick = () => pasarSalida(r);
  if($("desDeshacerSal")) $("desDeshacerSal").onclick = () => deshacerSalida(r);
  if($("desZonaSal")) $("desZonaSal").onclick = () => zonaSalidaTrasCambio(r, "", false, true);
}
/* v2.75: cambiar la zona de la salida actual al cambiarle las zonas al repartidor. Si se le quita la zona de su
   salida actual y se le pone otra, la salida pasa a la zona nueva con sus paquetes en ruta: siguen con él y en la
   misma salida (ASIGNADO {reasigna, de: él mismo, motivo «Cambio de zona», sal, zsal}). Los que él ya reportó desde su
   app («No estaba», devolución) no se tocan, porque una asignación nueva borraría ese reporte. Sin cambios en Supabase. */
// Zonas a las que puede pasar la salida actual, si su zona ya no es del repartidor (si no, null).
function zonaSalidaHuerfana(r){
  const s = salidaActual(r.rid); if(!s || !s.zid) return null;
  const mias = zonasDeRep(r.rid);
  return mias.length && !mias.some(z => z.zid === s.zid) ? mias : null;
}
// zid: zona tocada; agregada: true si se acaba de poner. Con «manual» (botón) siempre pregunta.
async function zonaSalidaTrasCambio(r, zid, agregada, manual){
  const opc = zonaSalidaHuerfana(r); if(!opc) return;
  let nueva = agregada && opc.some(z => z.zid === zid) ? zid : opc.length === 1 ? opc[0].zid : "";
  if(!nueva){
    if(!manual) return;   // quedó con varias zonas: se cambia con el botón «Cambiar a…»
    const s = salidaActual(r.rid);
    const v = await pedir({title: "Zona de la " + ordSal(s.n) + " salida", msg: "Elige la zona nueva de la salida de " + r.nombre + ".",
      fields: [{id: "zid", label: "Zona", type: "select", options: opc.map(z => [z.zid, z.nombre]), value: opc[0].zid}], yes: "Continuar"});
    if(!v) return; nueva = v.zid;
  }
  await cambiarZonaSalida(r, salidaActual(r.rid), nueva);
}
async function cambiarZonaSalida(r, s, zid){
  const zn = id => (ZONAS.get(id) || {}).nombre || "sin zona";
  const ps = paqDeSalida(r.rid, s.n).filter(p => p.estado === "RUTA" && p.rid === r.rid);
  const mover = ps.filter(p => !p.noEstaba && !p.porRep), quedan = ps.length - mover.length;
  if(mover.length && !await confirmar("Cambiar zona de la salida",
    `La ${ordSal(s.n)} salida de ${r.nombre} era de ${zn(s.zid)}. ${mover.length} paquete(s) en ruta pasan a ${zn(zid)} y siguen con ${r.nombre}.` +
    (quedan ? ` ${quedan} ya reportado(s) desde su app quedan como estaban.` : "") + " Lo que escanees desde ahora queda en " + zn(zid) + ". Queda registrado con tu nombre y la hora.",
    "Pasar a " + zn(zid))) return;
  const ds = {sal: s.n, zsal: zid};
  mover.forEach(p => registrar("ASIGNADO", p.guia, {rid: r.rid, reasigna: true, de: r.rid, motivo: "Cambio de zona", ...zonaRuta(p, r.rid, ds), ...ds}));
  fijarSalida(r.rid, s.n, zid);
  pintarTodo();
  toast(`${ordSal(s.n)} salida de ${r.nombre}: ahora es de ${zn(zid)}` + (mover.length ? ` (${mover.length} paquete(s) cambiados).` : "."));
}
/* v2.68: pasar una salida completa a otro repartidor (se despachó al que no era). Mueve los paquetes de esa salida
   que siguen en ruta con este repartidor; conservan la zona y quedan en una salida nueva del otro (mismo número de
   orden siguiente). Los ya entregados o devueltos no se tocan. Le llegan a la Ruta del otro y salen de la de este. */
async function pasarSalida(r){
  const sals = salidasDe(r.rid).map(o => ({...o, ps: paqDeSalida(r.rid, o.n).filter(p => p.estado === "RUTA" && p.rid === r.rid)})).filter(o => o.ps.length);
  if(!sals.length){ toast("No hay salidas de hoy con paquetes en ruta."); return; }
  const zn = zid => (ZONAS.get(zid) || {}).nombre || "sin zona";
  const otros = repsActivos().filter(x => x.rid !== r.rid);
  const s0 = salidaActual(r.rid);
  const v = await pedir({title: "Pasar salida de " + r.nombre, msg: "Los paquetes de la salida que siguen en ruta pasan al repartidor que elijas, con la misma zona. Los entregados o devueltos no se mueven.",
    fields: [{id: "sal", label: "Salida", type: "select", options: sals.map(o => [String(o.n), `${ordSal(o.n)} salida · ${zn(o.zid)} · ${o.ps.length} en ruta`]), value: String(s0 && sals.some(o => o.n === s0.n) ? s0.n : sals[sals.length - 1].n)},
      {id: "rid", label: "Pasar a", type: "select", options: [["", "Elige el repartidor…"], ...otros.map(x => [x.rid, x.nombre])]}],
    yes: "Continuar", check: v => v.rid ? "" : "Elige a quién se la pasas."});
  if(!v) return;
  const o = sals.find(x => x.n === +v.sal), dest = REPS.get(v.rid);
  if(!await confirmar("Pasar salida", `${o.ps.length} paquete(s) de la ${ordSal(o.n)} salida · ${zn(o.zid)} pasan de ${r.nombre} a ${dest.nombre}. Queda registrado con tu nombre y la hora.`, "Pasar " + o.ps.length)) return;
  const n2 = Math.max(0, ...salidasDe(dest.rid).map(x => x.n), ...(salidaActual(dest.rid) ? [salidaActual(dest.rid).n] : [])) + 1;
  const ds = {sal: n2, zsal: o.zid || ""};
  o.ps.forEach(p => registrar("ASIGNADO", p.guia, {rid: dest.rid, reasigna: true, de: r.rid, motivo: "Salida pasada", ...zonaRuta(p, dest.rid, ds), ...ds}));
  if(!salidaActual(dest.rid) || salidaActual(dest.rid).n < n2) fijarSalida(dest.rid, n2, ds.zsal);
  pintarTodo();
  toast(`${o.ps.length} paquete(s) pasados a ${dest.nombre} (${ordSal(n2)} salida · ${zn(o.zid)}).`);
}
/* v3.05: deshacer una salida para volver a escanearla (el despachador cree que la escaneó mal). Los paquetes de esa
   salida que siguen en ruta con el repartidor salen de su ruta: se anulan (ANULAR, motivo «Deshacer salida») sus
   asignaciones de HOY a él, seguidas (también los cambios de zona). Quedan como estaban antes: en bodega, o con el
   repartidor anterior si se los pasaron. Las asignaciones de días anteriores no se tocan (cuentan en llevados y pagos):
   un paquete que salió con él otro día sigue con él. Lo que él ya reportó desde su app no se toca. La salida actual
   se conserva, así lo que se vuelva a escanear queda en la misma salida y zona. Nada se borra: queda en el histórico. */
function asigsDeHoyA(p, rid){
  const evs = p.evs, chain = [];
  let i = evs.length - 1;
  for(; i >= 0; i--){
    const e = evs[i], d = e.d || {};
    if(e.tipo === "UBICACION" || e.tipo === "NOVEDAD") continue;
    if(e.tipo === "ASIGNADO" && d.rid === rid && diaDe(e.at) === hoy()){ chain.push(e); continue; }
    break;
  }
  const prev = i >= 0 ? evs[i] : null, pd = (prev && prev.d) || {};
  const vuelve = !prev ? "bodega" : prev.tipo === "ASIGNADO" ? (pd.rid === rid ? "" : repNombre(pd.rid)) : "bodega";
  return {chain, vuelve};   // vuelve: "bodega", el nombre de otro repartidor, o "" (salió con él otro día: se queda)
}
async function deshacerSalida(r){
  const sals = salidasDe(r.rid).map(o => ({...o, ps: paqDeSalida(r.rid, o.n).filter(p => p.estado === "RUTA" && p.rid === r.rid)})).filter(o => o.ps.length);
  if(!sals.length){ toast("No hay salidas de hoy con paquetes en ruta."); return; }
  const zn = zid => (ZONAS.get(zid) || {}).nombre || "sin zona";
  const s0 = salidaActual(r.rid);
  let o = sals.length === 1 ? sals[0] : null;
  if(!o){
    const v = await pedir({title: "Deshacer salida de " + r.nombre, msg: "Elige la salida que vas a volver a escanear.",
      fields: [{id: "sal", label: "Salida", type: "select", options: sals.map(x => [String(x.n), `${ordSal(x.n)} salida · ${zn(x.zid)} · ${x.ps.length} en ruta`]), value: String(s0 && sals.some(x => x.n === s0.n) ? s0.n : sals[sals.length - 1].n)}],
      yes: "Continuar"});
    if(!v) return;
    o = sals.find(x => x.n === +v.sal);
  }
  if(!await asegurarNube("deshacer la salida de " + r.nombre)) return;
  const filas = o.ps.map(p => ({p, ...asigsDeHoyA(p, r.rid)}))
    .map(f => ({...f, motivoNo: f.p.noEstaba || f.p.porRep ? "ya lo reportó desde su app" : !f.vuelve || !f.chain.length ? "salió con él un día anterior: sigue con él" : ""}));
  const si = filas.filter(f => !f.motivoNo), no = filas.filter(f => f.motivoNo);
  if(!si.length){ toast(`Ningún paquete de la ${ordSal(o.n)} salida se puede deshacer (${no[0].motivoNo}).`); return; }
  const otro = cargandoAhora().find(x => x.rid === r.rid);
  const li = f => `<li class="paq"><label class="chk dsChk"><input type="checkbox" data-ds="${esc(f.p.guia)}" checked> <span><b>${esc(f.p.guia)}</b> ${f.p.emp ? `<span class="chip">${esc(f.p.emp)}</span>` : ""}<span class="hint"> · ${f.vuelve === "bodega" ? "vuelve a bodega" : "vuelve a " + esc(f.vuelve)}</span></span></label></li>`;
  mostrarListado(`Deshacer ${ordSal(o.n)} salida de ${r.nombre}`,
    `<p class="hint">${ordSal(o.n)} salida · <b>${esc(zn(o.zid))}</b>. Quedan marcados todos: los marcados salen de la ruta de <b>${esc(r.nombre)}</b>${VINC.has(r.rid) ? " (y de su app al sincronizar)" : ""}. Después escanéalos otra vez: quedan en la misma salida y zona. Queda en el histórico con tu nombre y la hora.</p>
     ${otro ? `<p class="alerta">${esc(otro.por)} le está cargando a ${esc(r.nombre)} desde otro celular (${esc(haceTxt(otro.ult))}). Espera a que termine: lo que cargue después de deshacer no se quita.</p>` : ""}
     <div class="row"><button type="button" class="small" id="dsTodos">Marcar todos</button><button type="button" class="small" id="dsNinguno">Desmarcar todos</button></div>
     <ul class="lista" id="dsLista">${si.map(li).join("")}</ul>
     ${no.length ? `<h3 style="margin:12px 0 6px">No se quitan (${no.length})</h3><ul class="lista" id="dsNo">${no.map(f => `<li class="paq"><b>${esc(f.p.guia)}</b><span class="hint"> · ${esc(f.motivoNo)}</span></li>`).join("")}</ul>` : ""}
     <p class="hint" id="dsN" role="status"></p>`,
    [["Cancelar", () => $("dlgLista").close()], ["Deshacer", () => confirmarDs(), "danger"]]);
  const chks = () => [...$("ltBody").querySelectorAll("input[data-ds]")];
  const btn = [...$("ltActs").children].pop(); btn.id = "dsOk";
  const cuenta = () => { const n = chks().filter(c => c.checked).length; $("dsN").textContent = `${n} de ${si.length} marcado(s)`; btn.textContent = `Quitar ${n} de ${r.nombre}`; btn.disabled = !n; };
  chks().forEach(c => c.onchange = cuenta);
  $("dsTodos").onclick = () => { chks().forEach(c => c.checked = true); cuenta(); };
  $("dsNinguno").onclick = () => { chks().forEach(c => c.checked = false); cuenta(); };
  cuenta();
  async function confirmarDs(){
    const gs = chks().filter(c => c.checked).map(c => c.dataset.ds);
    if(!gs.length) return;
    if(!await confirmar("Deshacer salida", `${gs.length} paquete(s) de la ${ordSal(o.n)} salida · ${zn(o.zid)} salen de la ruta de ${r.nombre}. Después tienes que escanearlos otra vez.`, "Quitar " + gs.length, true)) return;
    let n = 0;
    for(const g of gs){
      const p = paq(g); if(!p || p.estado !== "RUTA" || p.rid !== r.rid || p.noEstaba || p.porRep) continue;   // cambió mientras tanto
      const x = asigsDeHoyA(p, r.rid); if(!x.vuelve || !x.chain.length) continue;
      x.chain.forEach(e => registrar("ANULAR", g, {ref: e.id, motivo: "Deshacer salida"})); n++;
    }
    if(!salidaActual(r.rid) || salidaActual(r.rid).n !== o.n) fijarSalida(r.rid, o.n, o.zid || "");
    if($("dlgLista").open) $("dlgLista").close();
    pintarTodo();
    toast(`${n} paquete(s) quitados a ${r.nombre}. Escanéalos otra vez: quedan en la ${ordSal(o.n)} salida · ${zn(o.zid)}.`);
  }
}
function datosSalida(rid){ const s = salidaActual(rid); return s ? {sal: s.n, zsal: s.zid || ""} : {}; }
function zonaRuta(p, rid, ds){ const z = ds && ds.zsal && ZONAS.get(ds.zsal); return {...zonaParaRuta(p, rid), ...(z ? {zona: z.nombre} : {})}; }
async function asignarGuia(g){
  const r = repActual(); if(!r) return {tipo:"mal", txt:"Elige primero el repartidor."};
  if(faltaZona(r)) return {tipo:"mal", txt:"Marca primero la zona de " + r.nombre + "."};
  if(!salidaActual(r.rid) && !await exigirSalida()) return {tipo:"mal", txt:"Elige primero la salida (Nueva salida)."};
  const ds = datosSalida(r.rid);
  const p = paq(g), evs = [];
  if(p && p.estado === "RUTA"){
    if(p.rid === r.rid) return {tipo:"rep", txt:"Ya la lleva " + r.nombre};
    if(!await preguntarEnEscaner(`${g} la tiene ${repNombre(p.rid)}. ¿Pasársela a ${r.nombre}?`, "Pasar a " + r.nombre)) return {tipo:"mal", txt:"Omitida: la sigue teniendo " + repNombre(p.rid)};
    const u = ds.zsal ? null : zonaAlDespachar(g, r.rid); if(u) evs.push(u.id);
    evs.push(registrar("ASIGNADO", g, {rid: r.rid, reasigna: true, de: p.rid, ...zonaRuta(paq(g), r.rid, ds), ...ds}).id);
    return {tipo:"ok", txt:`Pasada de ${repNombre(p.rid)} a ${r.nombre}`, evs};
  }
  if(!p){
    // v3.04: la etiqueta trae otro número que el del listado: se despacha la del listado (no se crea otro paquete).
    const cs = parecidasDelListado(g);
    if(cs.length === 1 && await preguntarEnEscaner(preguntaParecida(g, cs[0]) + ` Sale con ${r.nombre}.`, "Sí, es " + cs[0].guia)){
      const nov = notaParecida(g, cs[0]), r2 = await asignarGuia(cs[0].guia);
      return {...r2, txt: "Es " + cs[0].guia + " del listado · " + r2.txt, evs: [nov.id, ...(r2.evs || [])]};
    }
  }
  let recibida = false, nd = null;
  if(entregadaEnLiq(p)){
    // v3.02: cerrada como entregada al liquidar y otra vez se va a cargar: es una devolución que no se descargó.
    // Se registra como devuelta por quien la tenía y sigue el despacho normal.
    const x = datosNoDescargada(p);
    if(!await preguntarEnEscaner(preguntaNoDescargada(g, x) + ` Después sale con ${r.nombre}.`, "Registrar y entregar")) return {tipo:"mal", txt:"Omitida: figura entregada por " + x.nombre};
    nd = registrarNoDescargada(p); evs.push(nd.e.id);
  } else if(p && p.estado === "ESPERADO"){
    // Está en el listado importado: despacharla cuenta también como recibida (en su lote), sin preguntar ni escanear dos veces.
    evs.push(registrar("RECIBIDO", g, {lid: p.espLote, emp: p.emp || (LOTES.get(p.espLote) || {}).emp || "", al_despachar: true}).id);
    recibida = true;
  } else if(!p || p.estado === "ENTREGADO" || p.estado === "FALTANTE"){
    // Fuera de todo listado, o ya cerrada: se confirma, porque puede ser un error de lectura o de otra bodega.
    const por = !p ? "no está en ningún listado ni se ha recibido" : "figura como " + ESTADOS[p.estado].toLowerCase();
    const rara = !p && guiaRara(g);
    if(!await preguntarEnEscaner(rara ? `${AVISO_RARA(g)} Tampoco está en ningún listado. ¿Es la guía y se la entregas a ${r.nombre}?` : `${g} ${por}. ¿Recibirla y entregarla a ${r.nombre}?`, rara ? "Sí, es la guía" : "Recibir y entregar")) return {tipo:"mal", txt: rara ? "Omitida: número raro, revisa la etiqueta" : "Omitida: " + por};
    const l = loteActual(), lid = l && !l.cerrado ? l.lid : "";
    evs.push(registrar("RECIBIDO", g, {lid, emp: (p && p.emp) || (l && l.emp) || "", al_despachar: true}).id);
    recibida = true;
  }
  // v2.54: sin datos (solo la guía): toma la zona del repartidor, que es como el despachador organizó los paquetes.
  const u = ds.zsal ? null : zonaAlDespachar(g, r.rid); if(u) evs.push(u.id);
  evs.push(registrar("ASIGNADO", g, {rid: r.rid, ...zonaRuta(paq(g), r.rid, ds), ...ds}).id);
  const q = paq(g), z = zonaDe(q), zd = ds.zsal ? zonaDir(q) : null;
  const dirOtra = zd && z && zd.zid !== z.zid ? " (dirección en " + zd.nombre + ")" : "";
  // Paquete de una zona que no es de este repartidor: solo se avisa (puede ser un apoyo), no se bloquea.
  const mias = zonasDeRep(r.rid), otraZona = z && mias.length && !mias.some(m => m.zid === z.zid);
  const deQuien = otraZona ? repsDeZona(z.zid).map(x => x.nombre).join(", ") : "";
  return {tipo:"ok", txt:(nd ? `Devolución no descargada de ${nd.nombre}${txtPagada(nd)} · ` : "") + (recibida ? "Recibida y para " : "Para ") + r.nombre + (VINC.has(r.rid) ? " · ya le sale en su app" : "") + (z ? " · " + z.nombre + dirOtra + (u ? " (sin datos: su zona)" : "") : zonasActivas().length ? " · Sin zona" : "") + (otraZona ? " · ⚠ no es de sus zonas" + (deQuien ? " (es de " + deQuien + ")" : "") : "") + (q.nov.length ? " · tiene novedad: " + q.nov[q.nov.length - 1].nota : ""), evs, cls: nd || q.nov.length || otraZona || dirOtra ? "aviso" : ""};
}
/* ---- Corregir una asignación equivocada (v2.37) ----
   Desde Despachar → «Lleva» (tocar el paquete) o desde Consultar. Nada se borra: queda en el histórico que se asignó
   y que se corrigió (quién y cuándo).
   - Pasar a otro repartidor: nueva asignación (reasigna), sin escanear.
   - Quitar la asignación: ANULAR de la última asignación → el paquete vuelve a como estaba antes (en bodega, o con
     el repartidor anterior si fue una reasignación). Al repartidor le sale de su Ruta al sincronizar. */
function ultimaAsignacion(g){
  const evs = POR_GUIA.get(g) || [], anul = new Set(evs.filter(e => e.tipo === "ANULAR").map(e => e.d.ref));
  return evs.filter(e => e.tipo === "ASIGNADO" && !anul.has(e.id)).sort(ordenEv).pop() || null;
}
function corregirAsignacion(g, alTerminar){
  const p = paq(g);
  if(!p || p.estado !== "RUTA"){ toast(p ? "Solo se corrige un paquete que está en ruta (ahora: " + (ESTADOS[p.estado] || p.estado).toLowerCase() + ")." : "No hay registro de esa guía."); return; }
  const ult = ultimaAsignacion(g), quien = repNombre(p.rid);
  const cz = !!(ult && ult.d && ult.d.reasigna && ult.d.de && ult.d.de === ult.d.rid);   // v2.75: fue un cambio de zona
  const antes = ult && ult.d && ult.d.reasigna && ult.d.de && !cz ? repNombre(ult.d.de) : "";
  const fin = msg => { $("dlgLista").close(); pintarTodo(); toast(msg); if(alTerminar) alTerminar(); };
  const otros = repsActivos().filter(r => r.rid !== p.rid);
  mostrarListado("Corregir " + g,
    `<p style="margin:0">La tiene <b>${esc(quien)}</b> desde ${esc(fechaHora(p.asignado))}.${VINC.has(p.rid) ? " Al corregir, le sale de su app al sincronizar." : ""}</p>
     ${p.noEstaba || p.porRep ? `<p class="alerta">${esc(quien)} ya reportó este paquete desde su app; revisa con él antes de cambiarlo.</p>` : ""}
     <h3 style="margin:12px 0 6px">Pasar a otro repartidor</h3>
     <div class="reps" id="ccReps">${otros.map(r => `<button type="button" data-rid="${esc(r.rid)}">${esc(r.nombre)}${zonasDeRep(r.rid).length ? `<small class="zs">${esc(zonasDeRep(r.rid).map(z => z.nombre).join(", "))}</small>` : ""}</button>`).join("") || `<p class="hint">No hay otros repartidores activos.</p>`}</div>
     <h3 style="margin:12px 0 6px">O quitar la asignación</h3>
     <p class="hint" style="margin:0">Si fue un error: ${cz ? `se deshace el último cambio de zona (sigue con <b>${esc(quien)}</b>)` : antes ? `vuelve a <b>${esc(antes)}</b> (la tenía antes)` : "el paquete vuelve a <b>en bodega</b>"}. Queda en el histórico como corregida.</p>`,
    [["Quitar asignación", () => {
      if(!ult){ toast("No se encontró la asignación."); return; }
      registrar("ANULAR", g, {ref: ult.id, motivo: "Asignación equivocada"});
      fin(cz ? `${g}: se deshizo el cambio de zona.` : antes ? `${g}: vuelve a ${antes}.` : `${g}: quitada a ${quien}, vuelve a bodega.`);
    }, "danger"], ...(quitable(p) ? [["Guía mal leída: quitar", async () => { $("dlgLista").close(); await quitarPaquete(g); pintarTodo(); if(alTerminar) alTerminar(); }, "danger"]] : []),
    ["Cancelar", () => $("dlgLista").close()]]);
  $("ccReps").querySelectorAll("button[data-rid]").forEach(b => b.onclick = () => {
    const r = REPS.get(b.dataset.rid); if(!r) return;
    if(faltaZona(r)){ toast(`${r.nombre} no tiene zona: márcasela primero en Despachar.`); return; }
    const ds = datosSalida(r.rid);
    if(!ds.zsal) zonaAlDespachar(g, r.rid);
    registrar("ASIGNADO", g, {rid: r.rid, reasigna: true, de: p.rid, motivo: "Corrección", ...zonaRuta(paq(g), r.rid, ds), ...ds});
    fin(`${g}: pasada de ${quien} a ${r.nombre}.`);
  });
}
$("desLista").addEventListener("click", e => {
  const li = e.target.closest("li[data-guia]"); if(!li || e.target.closest("button")) return;
  corregirAsignacion(li.dataset.guia);
});

// La zona viaja con la asignación: así le aparece al repartidor en su Ruta (su app no conoce las zonas de la bodega).
// zona = la del paquete; zonas = las que tiene marcadas el repartidor en este momento.
function zonaParaRuta(p, rid){
  const z = p && zonaDe(p), mias = zonasDeRep(rid).map(x => x.nombre);
  return {...(z ? {zona: z.nombre} : {}), ...(mias.length ? {zonas: mias.slice(0, 10)} : {})};
}
const cfgDespacho = () => ({
  titulo:"Despachar", alLeer: asignarGuia, destino: () => { const r = repActual(); return r ? r.nombre : ""; },
  objetivo: () => { const r = repActual(); if(!r) return ""; const s = salidaActual(r.rid), zs = zonasDeRep(r.rid).map(z => z.nombre); const l = delRepartidor(r.rid).enRuta;
    const sal = s ? ` · ${ordSal(s.n)} salida${s.zid && ZONAS.get(s.zid) ? " · " + ZONAS.get(s.zid).nombre : ""} (${paqDeSalida(r.rid, s.n).length})` : (zs.length ? " · " + zs.join(", ") : "");
    return `Para: ${r.nombre}${sal} · lleva ${l.length}${l.length ? " (" + txtEmp(l) + ")" : ""}`; },
  contador: () => "asignadas en esta pasada", alCerrar: pintarTodo
});
// v2.37: con zonas creadas, es obligatorio marcarle al repartidor su(s) zona(s) antes de despachar (para que no se olvide).
const faltaZona = r => !!r && zonasActivas().length > 0 && !zonasDeRep(r.rid).length;
function exigirZona(){
  const r = repActual(); if(!r) return false;
  if(!faltaZona(r)) return true;
  toast(`Primero marca la zona de ${r.nombre}.`);
  const box = $("desZonasRep");
  if(box){ box.scrollIntoView({behavior: "smooth", block: "center"}); box.classList.remove("falta"); void box.offsetWidth; box.classList.add("falta"); }
  return false;
}
$("desScan").onclick = async () => { if(exigirZona() && await exigirSalida()) abrirEscaner(cfgDespacho()); };
$("desEscribir").onclick = async () => { if(exigirZona() && await exigirSalida()) escribirGuia(cfgDespacho()); };

/* ---- Planilla de salida ---- */
// Planilla agrupada por zona (y dentro, por calle y carrera): así el repartidor carga en orden.
const nomZona = p => (zonaDe(p) || {nombre: ZONAS.size ? "Sin zona" : ""}).nombre;
function ordenPlanilla(lista){ return lista.slice().sort((a, b) => nomZona(a).localeCompare(nomZona(b), "es", {numeric:true}) || (a.cl ?? 999) - (b.cl ?? 999) || (a.kr ?? 999) - (b.kr ?? 999) || a.guia.localeCompare(b.guia)); }
function textoPlanilla(r, x, sal){
  x = {...x, enRuta: deSalida(x.enRutaHoy || x.enRuta, sal)};   // v2.60: la planilla es la salida de hoy (v2.64: o una salida)
  const st = sal ? datosPlanilla(r, sal).salTxt : "";
  const porEmp = Object.fromEntries(conteoEmp(x.enRuta).map(([e, n]) => [e || "Sin empresa", n]));
  const zs = zonasDeRep(r.rid).map(z => z.nombre);
  const pz = ZONAS.size && x.enRuta.length ? "Por zona: " + resumenZonas(ordenPlanilla(x.enRuta)).map(o => `${o.z} ${o.n}`).join(" · ") + "\n" : "";
  return `Planilla de salida · ${r.nombre}${st ? " · " + st : zs.length ? " · Zonas: " + zs.join(", ") : ""} · ${fechaHora(new Date().toISOString())}\nTotal: ${x.enRuta.length} (${Object.entries(porEmp).map(([k, v]) => k + " " + v).join(", ")})${conteoProv(x.enRuta).some(([pv]) => pv) ? " · Proveedor: " + txtProv(x.enRuta) : ""}\n` + pz +
    ordenPlanilla(x.enRuta).map((p, i) => `${i + 1}. ${p.guia}${p.emp ? " · " + p.emp : ""}${nomZona(p) ? " · " + nomZona(p) : ""}`).join("\n");
}
/* v2.46: planilla con presentación de empresa (impresión / PDF) y para compartir por WhatsApp como imagen. */
// v2.64: sal = número de salida (solo esa), -1 = las de hoy sin número, nada = todo lo de hoy.
const deSalida = (ps, sal) => !sal ? ps : ps.filter(p => sal === -1 ? !p.sal : p.sal === sal);
/* v2.66: planilla de otro día (reimprimir). Hoy = lo que sigue en ruta de hoy (como antes). Otro día = todo lo que
   se le despachó ese día (aunque ya se haya entregado o devuelto), con la salida y la zona con que salió (del evento). */
const zidDeNombre = n => { if(!n) return ""; for(const z of ZONAS.values()) if(z.nombre === n) return z.zid; return ""; };
function psPlanilla(rid, dia){
  if(!dia || dia === hoy()) return delRepartidor(rid).enRutaHoy;
  const out = [];
  for(const p of PAQ.values()){
    const e = p.evs.filter(x => x.tipo === "ASIGNADO" && (x.d || {}).rid === rid && diaDe(x.at) === dia).pop(); if(!e) continue;
    out.push({...p, sal: +e.d.sal || 0, zsal: e.d.zsal || zidDeNombre(e.d.zona), asignado: e.at});
  }
  return out;
}
/* v2.78: sal = "todas" → UNA planilla con todo lo del día: totales sumados, cuadro por zona unificado, lista por zona y
   dirección con la columna «Salida», y el conteo por salida (porSal). Antes salía una planilla por salida, sin sumar. */
const salidaTxt = (r, n, dia, reimp) => { if(n === -1 || !n) return "Sin número de salida";
  const so = salidasDe(r.rid, dia).find(o => o.n === n) || (reimp ? null : salidaActual(r.rid)) || {n};
  return ordSal(so.n) + " salida" + (so.zid && ZONAS.get(so.zid) ? " · " + ZONAS.get(so.zid).nombre : ""); };
const salCorta = p => p.sal ? ordSal(p.sal) : "—";
function datosPlanilla(r, sal, dia){
  dia = dia || hoy();
  const reimp = dia !== hoy(), x = reimp ? null : delRepartidor(r.rid), todas = sal === "todas";
  const ps = ordenPlanilla(deSalida(psPlanilla(r.rid, dia), todas ? 0 : sal)), ahora = new Date();   // v2.60: la salida de hoy
  const ini = r.nombre.split(/\s+/).map(w => w[0] || "").join("").slice(0, 3).toUpperCase();
  const porSal = todas ? opcionesSalida(r, dia).map(n => ({n, txt: salidaTxt(r, n, dia, reimp), cant: deSalida(ps, n).length})) : [];
  const salTxt = todas ? `Todas las salidas del día (${porSal.length})` : sal > 0 || sal === -1 ? salidaTxt(r, sal, dia, reimp) : "";
  const base = reimp && ps.length ? new Date(ps.map(p => p.asignado).sort()[0]) : ahora;
  return {r, ps, ahora, dia, reimp, sal: todas ? 0 : sal || 0, todas, porSal, salTxt, num: `PS-${String(base.getFullYear()).slice(2)}${pad2(base.getMonth()+1)}${pad2(base.getDate())}-${pad2(base.getHours())}${pad2(base.getMinutes())}-${ini}${todas ? "-T" : sal > 0 ? "-S" + sal : ""}`,
    fecha: fechaHora(base.toISOString()), zonas: zonasDeRep(r.rid).map(z => z.nombre), emp: conteoEmp(ps), prov: conteoProv(ps).filter(([pv]) => pv),
    porZona: (() => { const m = new Map(); ps.forEach(p => { const z = nomZona(p) || "—"; m.set(z, (m.get(z) || 0) + 1); }); return m; })(),
    resZonas: resumenZonas(ps), antes: reimp ? 0 : x.enRutaAntes.length};
}
/* v2.56: subtotal por zona (en el orden de la planilla) con el desglose por empresa, para ver cuánto va a cada zona. */
function resumenZonas(ps){
  const m = new Map();
  ps.forEach(p => { const z = nomZona(p) || "—", e = p.emp || "Sin empresa";
    const o = m.get(z) || {z, n: 0, emp: {}}; o.n++; o.emp[e] = (o.emp[e] || 0) + 1; m.set(z, o); });
  return [...m.values()];
}
const empsDe = ps => conteoEmp(ps).map(([e]) => e || "Sin empresa");
function htmlResZonas(d){
  if(!ZONAS.size || !d.ps.length) return "";
  const emps = empsDe(d.ps), cab = emps.map(e => `<th class="c">${esc(e)}</th>`).join("");
  const fila = (z, o, tot) => `<tr${tot ? ' class="plTot"' : ""}><td>${esc(z)}</td>${emps.map(e => `<td class="c">${o.emp[e] || 0}</td>`).join("")}<td class="c"><b>${o.n}</b></td></tr>`;
  const total = {n: d.ps.length, emp: Object.fromEntries(emps.map(e => [e, d.ps.filter(p => (p.emp || "Sin empresa") === e).length]))};
  return `<section class="plZonas"><h2>Paquetes por zona</h2><table class="plTbZ"><thead><tr><th>Zona</th>${cab}<th class="c">Total</th></tr></thead>
    <tbody>${d.resZonas.map(o => fila(o.z, o)).join("")}${fila("Total", total, true)}</tbody></table></section>`;
}
const ubicCorta = p => p.cl != null || p.kr != null ? `Cl ${txtVia(p.cl) || "?"} · Kr ${txtViaKr(p.kr) || "?"}` : "";
function htmlPlanilla(d){
  const caja = (n, t, cls) => `<div class="plBox ${cls || ""}"><b>${n}</b><span>${esc(t)}</span></div>`;
  let zAnt = null, filas = "";
  d.ps.forEach((p, i) => {
    const z = nomZona(p) || "—";
    if(ZONAS.size && z !== zAnt){ filas += `<tr class="plZona"><td colspan="${d.todas ? 8 : 7}">${esc(z)} · ${d.porZona.get(z)} paquete(s)</td></tr>`; zAnt = z; }
    filas += `<tr><td class="c">${i + 1}</td><td class="g">${esc(p.guia)}</td>${d.todas ? `<td class="c plSalC">${esc(salCorta(p))}</td>` : ""}<td>${esc(p.emp || "")}</td><td>${esc(provDe(p) || "")}</td><td>${esc(ZONAS.size ? z : "")}</td><td>${esc(ubicCorta(p))}${p.nov.length ? `<div class="plNov">Novedad: ${esc(p.nov.map(n => n.nota).join("; "))}</div>` : ""}</td><td class="c"><span class="plChk"></span></td></tr>`;
  });
  return `<div class="pl" id="planilla">
    <header class="plHead"><div><div class="plMarca">${marcaSvg()}</div><h1>Planilla de salida</h1>${d.salTxt ? `<div class="plSal">${esc(d.salTxt)}</div>` : ""}${d.reimp ? `<div class="plReimp">Reimpresión · ${esc(fechaHora(d.ahora.toISOString()))}</div>` : ""}</div>
      <div class="plNum"><span>N.º</span><b>${esc(d.num)}</b><span>${esc(d.fecha)}</span></div></header>
    <section class="plInfo">
      <div><span>Repartidor</span><b>${esc(d.r.nombre)}</b></div>
      <div><span>${d.todas ? "Salidas" : d.salTxt ? "Salida" : "Zonas asignadas"}</span><b>${esc(d.todas ? d.porSal.map(o => o.txt).join(" · ") : d.salTxt || d.zonas.join(", ") || "—")}</b></div>
      <div><span>Despachó</span><b>${esc(USER.name)}</b></div>
      <div><span>Fecha y hora</span><b>${esc(d.fecha)}</b></div>
    </section>
    <section class="plRes">${caja(d.ps.length, d.todas ? "paquetes en el día" : "paquetes en total", "tot")}${d.emp.map(([e, n]) => caja(n, e || "Sin empresa", "em-" + (e || "x").toLowerCase())).join("")}${d.prov.map(([pv, n]) => caja(n, "de " + pv)).join("")}</section>
    ${d.todas ? `<section class="plRes plPorSal">${d.porSal.map(o => caja(o.cant, o.txt, "sal")).join("")}</section>` : ""}
    ${htmlResZonas(d)}
    ${d.antes ? `<p class="hint plAntes" style="padding:0 18px">Salida de hoy. No incluye ${d.antes} paquete(s) en ruta de días anteriores.</p>` : ""}
    <table class="plTb"><thead><tr><th class="c">#</th><th>Guía</th>${d.todas ? `<th class="c">Salida</th>` : ""}<th>Empresa</th><th>Proveedor</th><th>Zona</th><th>Ubicación</th><th class="c">✓</th></tr></thead>
      <tbody>${filas || `<tr><td colspan="${d.todas ? 8 : 7}" class="plVacio">Sin paquetes asignados en este momento.</td></tr>`}</tbody></table>
    <section class="plFirmas">
      <div><span>Entregó (bodega)</span><div class="plLinea"></div><small>Nombre: ${esc(USER.name)}</small><small>Firma</small></div>
      <div><span>Recibí conforme (repartidor)</span><div class="plLinea"></div><small>Nombre: ${esc(d.r.nombre)} · C.C. ______________</small><small>Firma</small></div>
    </section>
    <footer class="plPie">${marcaPie()}Recibo los paquetes relacionados en buen estado y me comprometo a entregarlos o devolverlos a la bodega. Documento de control interno · ${MARCA.nombre} · ${esc(d.fecha)}</footer>
  </div>`;
}
// Imagen PNG de la planilla (para WhatsApp): se dibuja en un canvas, sin librerías.
/* v2.67: imagen para WhatsApp en UNA sola hoja HORIZONTAL: a la izquierda los datos (salida, repartidor, totales,
   cuadro por zona y firmas) y a la derecha la lista en varias columnas lado a lado (máx. ~20 filas por columna), con
   letra grande. Antes era una sola imagen muy alta (48 paquetes ≈ 3.000 px) que WhatsApp achicaba y no se leía. */
function imagenesPlanilla(d){
  const F = (w, s) => `${w} ${s}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
  const colEmp = e => e === "Xcargo" ? "#b77d00" : e === "iMile" ? "#0e7f99" : e === "Prochip" ? "#1e7a45" : e === "Amazon" ? "#a14a00" : "#222";
  const items = []; let zAnt = null;
  d.ps.forEach((p, i) => { const z = nomZona(p) || "—"; if(ZONAS.size && z !== zAnt){ items.push({zona: z}); zAnt = z; } items.push({p, i}); });
  if(!items.length) items.push({vacio: true});
  const emps = empsDe(d.ps), hayRZ = ZONAS.size && d.ps.length;
  const P = 40, IZQ = 560, CW = 760, GAP = 28, RH = 60, CAB = 190, TH = 64, PIE = 110;
  const K = Math.max(1, Math.min(4, Math.ceil(items.length / 20))), R = Math.ceil(items.length / K);
  const W = P + IZQ + GAP + K * CW + (K - 1) * GAP + P;
  const altoIzq = CAB + 40 + 4 * 84 + Math.ceil((1 + d.emp.length + d.prov.length + (d.porSal || []).length) / 2) * 120 + (hayRZ ? 80 + (d.resZonas.length + 2) * 58 : 0) + 230;
  const H = Math.max(1080, CAB + 40 + TH + R * RH + PIE, altoIzq + PIE);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  const txt = (t, x, y, f, col, al) => { g.font = f; g.fillStyle = col || "#111"; g.textAlign = al || "left"; g.fillText(String(t), x, y); };
  const corta = (t, max, f) => { g.font = f; t = String(t); while(t.length > 1 && g.measureText(t).width > max) t = t.slice(0, -2) + "…"; return t; };
  const linea = (x1, x2, y) => { g.strokeStyle = "#e3e7e7"; g.lineWidth = 2; g.beginPath(); g.moveTo(x1, y); g.lineTo(x2, y); g.stroke(); };
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
  // Encabezado (todo el ancho)
  g.fillStyle = "#1d2a36"; g.fillRect(0, 0, W, CAB - 12); g.fillStyle = "#f2b705"; g.fillRect(0, CAB - 12, W, 12);
  // v3.22: logo de la empresa a la izquierda; al lado el título y debajo la salida (no se pisan con el N.º).
  const xT = P + marcaCanvas(g, P, 34, 112) + 40, fS = F("700", 34);
  txt("Planilla de salida", xT, d.salTxt ? 88 : 110, F("800", 48), "#fff");
  if(d.salTxt) txt(corta(d.salTxt, W - P - xT - 300, fS), xT, 138, fS, "#f2b705");
  txt("N.º " + d.num, W - P, 70, F("700", 34), "#fff", "right");
  txt(d.fecha + (d.reimp ? " · reimpresión" : ""), W - P, 120, F("500", 30), "#cfd8d8", "right");
  // Columna izquierda: datos, totales, cuadro por zona, firmas
  let y = CAB + 50;
  [["Repartidor", d.r.nombre], d.todas ? ["Salidas", d.porSal.map(o => ordSal(o.n === -1 ? 0 : o.n).replace("0ª", "Sin número")).join(" + ")] : d.salTxt ? ["Salida", d.salTxt] : ["Zonas asignadas", d.zonas.join(", ") || "—"], ["Despachó", USER.name], ["Paquetes", d.ps.length]].forEach(([k, v]) => {
    txt(k.toUpperCase(), P, y, F("700", 24), "#6b7676"); txt(corta(v, IZQ - 10, F("800", 40)), P, y + 44, F("800", 40)); y += 84; });
  y += 10;
  const cajas = [[d.ps.length, d.todas ? "paquetes en el día" : "paquetes"], ...d.emp.map(([e, n]) => [n, e || "Sin empresa"]), ...d.prov.map(([pv, n]) => [n, "de " + pv]), ...(d.porSal || []).map(o => [o.cant, o.txt])], cw = (IZQ - 12) / 2;
  cajas.forEach(([n, t], i) => { const x = P + (i % 2) * (cw + 12), yy = y + Math.floor(i / 2) * 120, col = t === "Xcargo" ? "#e8a317" : t === "iMile" ? "#1fa5c4" : t === "Prochip" ? "#2e9e5b" : t === "Amazon" ? "#e07a1f" : i === 0 ? "#1d2a36" : "#7b5cd6";
    g.fillStyle = "#f4f6f6"; g.fillRect(x, yy, cw, 106); g.fillStyle = col; g.fillRect(x, yy, 10, 106);
    txt(n, x + 28, yy + 58, F("800", 50), col); txt(corta(t, cw - 36, F("600", 26)), x + 28, yy + 94, F("600", 26), "#444"); });
  y += Math.ceil(cajas.length / 2) * 120 + 20;
  if(hayRZ){
    const cw2 = 110, xt = P + IZQ - cw2, xs = emps.map((e, k) => xt - (emps.length - k) * cw2);
    txt("PAQUETES POR ZONA", P, y + 20, F("800", 28), "#1d2a36"); y += 66;
    g.fillStyle = "#1d2a36"; g.fillRect(P - 8, y - 40, IZQ + 16, 58);
    txt("ZONA", P, y, F("700", 22), "#fff"); emps.forEach((e, k) => txt(corta(e.toUpperCase(), cw2 - 6, F("700", 22)), xs[k] + cw2 / 2, y, F("700", 22), "#fff", "center")); txt("TOTAL", xt + cw2 / 2, y, F("700", 22), "#fff", "center");
    y += 58;
    const total = {z: "Total", n: d.ps.length, emp: Object.fromEntries(emps.map(e => [e, d.ps.filter(p => (p.emp || "Sin empresa") === e).length]))};
    [...d.resZonas, total].forEach(o => { const tot = o === total, f = F(tot ? "800" : "600", 30);
      if(tot){ g.fillStyle = "#e9eeee"; g.fillRect(P - 8, y - 40, IZQ + 16, 58); }
      txt(corta(o.z, (xs[0] || xt) - P - 12, f), P, y, f); emps.forEach((e, k) => txt(o.emp[e] || 0, xs[k] + cw2 / 2, y, f, colEmp(e), "center")); txt(o.n, xt + cw2 / 2, y, F("800", 32), "#1d2a36", "center");
      linea(P - 8, P + IZQ + 8, y + 18); y += 58; });
  }
  // Firmas (abajo a la izquierda)
  const yf = H - PIE - 90; g.strokeStyle = "#333"; g.lineWidth = 3;
  [[P, "Entregó (bodega)", USER.name], [P + IZQ / 2 + 10, "Recibí conforme", d.r.nombre]].forEach(([x, t, nom]) => {
    g.beginPath(); g.moveTo(x, yf); g.lineTo(x + IZQ / 2 - 20, yf); g.stroke();
    txt(t, x, yf + 36, F("700", 24)); txt(corta(nom, IZQ / 2 - 20, F("500", 24)), x, yf + 68, F("500", 24), "#555"); });
  // Separador
  const x0 = P + IZQ + GAP / 2; g.fillStyle = "#e3e7e7"; g.fillRect(x0 - 1, CAB + 20, 2, H - CAB - PIE - 20);
  // Lista en K columnas
  for(let k = 0; k < K; k++){
    const cx = P + IZQ + GAP + k * (CW + GAP), sub = [[cx, 56, "#"], [cx + 58, 384, "GUÍA"], [cx + 446, 76, "EMP."], [cx + 526, CW - 526, "UBICACIÓN"]];
    let yy = CAB + 40 + 44;
    g.fillStyle = "#1d2a36"; g.fillRect(cx - 8, yy - 44, CW + 16, TH);
    sub.forEach(([x, , t]) => txt(t, x, yy, F("700", 22), "#fff")); yy += TH;
    let n = 0;
    items.slice(k * R, (k + 1) * R).forEach(it => {
      if(it.vacio){ txt("Sin paquetes asignados en este momento.", cx, yy, F("500", 28), "#666"); yy += RH; return; }
      if(it.zona){ g.fillStyle = "#e9eeee"; g.fillRect(cx - 8, yy - 42, CW + 16, RH); txt(corta(`${it.zona} · ${d.porZona.get(it.zona)}`, CW - 10, F("800", 28)), cx, yy, F("800", 28), "#1d2a36"); yy += RH; n = 0; return; }
      const p = it.p;
      if(n++ % 2){ g.fillStyle = "#f6f8f8"; g.fillRect(cx - 8, yy - 42, CW + 16, RH); }
      const vals = [it.i + 1, p.guia, p.emp === "Xcargo" ? "XC" : p.emp === "iMile" ? "iM" : p.emp === "Prochip" ? "PC" : p.emp === "Amazon" ? "AZ" : (p.emp || ""), (d.todas ? salCorta(p) + " · " : "") + ubicCorta(p)];
      sub.forEach(([x, w], kk) => { const f = kk === 1 ? F("800", 34) : kk === 2 ? F("800", 28) : kk === 3 ? F("500", d.todas ? 23 : 26) : F("500", 28); txt(corta(vals[kk], w - 8, f), x, yy, f, kk === 2 ? colEmp(p.emp) : "#1a1a1a"); });
      linea(cx - 8, cx + CW + 8, yy + 18); yy += RH;
    });
  }
  txt("Documento de control interno · " + MARCA.nombre + (K > 1 ? ` · lista en ${K} columnas: leer de izquierda a derecha` : ""), W / 2, H - 22, F("600", 22), "#8a9494", "center");
  esloganCanvas(g, W / 2, H - 52, W - 2 * P, F("700", 24), MARCA.fondo, "center");
  return Promise.all([new Promise(ok => c.toBlob(ok, "image/png"))]);
}
// Compatibilidad: la primera página.
async function imagenPlanilla(d){ return (await imagenesPlanilla(d))[0]; }
// Archivos PNG de una planilla (una por página).
async function archivosPlanilla(d){
  const base = `planilla-${d.r.nombre.replace(/\s+/g, "-").toLowerCase()}-${d.num}`;
  const bl = await imagenesPlanilla(d);
  return bl.map((b, i) => new File([b], bl.length > 1 ? `${base}-p${i + 1}.png` : `${base}.png`, {type: "image/png"}));
}
async function compartirPlanilla(d){
  const texto = `Planilla de salida ${d.num}${d.salTxt ? " · " + d.salTxt : ""}\nRepartidor: ${d.r.nombre}\nPaquetes: ${d.ps.length}` + (d.emp.length ? ` (${d.emp.map(([e, n]) => (e || "Sin empresa") + " " + n).join(", ")})` : "") + (d.zonas.length ? `\nZonas: ${d.zonas.join(", ")}` : "") + (ZONAS.size && d.ps.length ? "\nPor zona: " + d.resZonas.map(o => `${o.z} ${o.n}`).join(" · ") : "");
  try{
    const files = await archivosPlanilla(d);
    if(navigator.canShare && navigator.canShare({files})){ await navigator.share({files, title: "Planilla de salida", text: texto}); return; }
    // Sin «compartir» (computador): se descargan las imágenes y se abre WhatsApp con el resumen para adjuntarlas.
    files.forEach(f => { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); });
    window.open("https://wa.me/?text=" + encodeURIComponent(texto), "_blank", "noopener");
    toast(files.length > 1 ? `${files.length} imágenes descargadas: adjúntalas en el chat de WhatsApp que se abrió.` : "Imagen descargada: adjúntala en el chat de WhatsApp que se abrió.");
  }catch(e){ if(e && e.name === "AbortError") return; toast("No se pudo compartir: " + (e.message || e)); }
}
// v2.64: con salidas numeradas se elige 1ª, 2ª… o «Todas las del día» (cada salida en su hoja al imprimir).
function opcionesSalida(r, dia){
  dia = dia || hoy();
  const psD = psPlanilla(r.rid, dia), ops = salidasDe(r.rid, dia).filter(o => psD.some(p => p.sal === o.n)).map(o => o.n);
  if(psD.some(p => !p.sal) && ops.length) ops.push(-1);
  return ops;
}
// v3.06: volver (opcional) = función para regresar a quien la abrió (la planilla de pago del día, en Pagos).
function abrirPlanilla(r, sel, dia, volver){
  dia = dia || hoy();
  const ops = opcionesSalida(r, dia);
  if(!ops.length) sel = 0; else if(sel === undefined){ const s = dia === hoy() && salidaActual(r.rid); sel = s && ops.includes(s.n) ? s.n : ops[ops.length - 1]; }
  const ds = [datosPlanilla(r, sel, dia)];   // v2.78: «todas» también es una sola planilla (sumada)
  const etq = s => s === -1 ? "Sin número" : datosPlanilla(r, s, dia).salTxt;
  const psD = psPlanilla(r.rid, dia);
  const fDia = `<div class="plDiaBox"><label>Día de la salida<input type="date" id="plDia" value="${esc(dia)}" max="${esc(hoy())}"></label>
    <span class="hint">${dia === hoy() ? "Hoy: lo que sigue en ruta." : "Reimpresión: todo lo que se le despachó ese día, con la zona con que salió."}</span></div>`;
  const selector = ops.length ? `<div class="salSel" role="group" aria-label="Salida">${ops.map(s => `<button type="button" class="chip" data-sal="${s}" aria-pressed="${s === sel}">${esc(etq(s))} · ${deSalida(psD, s).length}</button>`).join("")}${ops.length > 1 ? `<button type="button" class="chip" data-sal="todas" aria-pressed="${sel === "todas"}">Todas las del día</button>` : ""}</div>` : "";
  const html = ds.map((d, i) => i ? htmlPlanilla(d).replace('id="planilla"', "") : htmlPlanilla(d)).join("");
  mostrarListado("Planilla · " + r.nombre, fDia + selector + html,
    [["Compartir (WhatsApp)", () => ds.length > 1 ? compartirVarias(ds) : compartirPlanilla(ds[0]), "primary"],
     ["Imprimir / PDF", () => window.print()],
     ["Copiar texto", async () => { try{ await navigator.clipboard.writeText(ds.map(textoDeDatos).join("\n\n")); toast("Planilla copiada."); }catch(e){ toast("No se pudo copiar."); } }],
     ["Excel", () => descargarXlsx(ds.map(hojaDeDatos), `planilla-${nombreArchivo(r.nombre, "repartidor")}-${dia}${ds[0].todas ? "-todas" : ds[0].sal > 0 ? "-salida" + ds[0].sal : ""}.xlsx`)],
     ...(volver ? [["Volver al pago del día", volver]] : [])]);
  $("dlgLista").classList.add("conPlanilla");
  $("dlgLista").addEventListener("close", () => $("dlgLista").classList.remove("conPlanilla"), {once: true});
  $("ltBody").querySelectorAll(".salSel button").forEach(b => b.onclick = () => abrirPlanilla(r, b.dataset.sal === "todas" ? "todas" : +b.dataset.sal, dia, volver));
  $("plDia").onchange = e => { const v = e.target.value; if(v && v <= hoy()) abrirPlanilla(r, undefined, v, volver); };
}
// Texto y hoja de Excel a partir de los datos de una planilla (sirven para hoy y para reimprimir otro día).
function textoDeDatos(d){
  const porEmp = d.emp.map(([e, n]) => (e || "Sin empresa") + " " + n).join(", ");
  const pz = ZONAS.size && d.ps.length ? "Por zona: " + d.resZonas.map(o => `${o.z} ${o.n}`).join(" · ") + "\n" : "";
  const ps = d.todas ? "Por salida: " + d.porSal.map(o => `${o.txt} ${o.cant}`).join(" · ") + "\n" : "";
  return `${MARCA.nombre} · Planilla de salida · ${d.r.nombre}${d.salTxt ? " · " + d.salTxt : d.zonas.length ? " · Zonas: " + d.zonas.join(", ") : ""} · ${d.fecha}${d.reimp ? " (reimpresión)" : ""}\nTotal: ${d.ps.length}${porEmp ? " (" + porEmp + ")" : ""}\n` + ps + pz +
    d.ps.map((p, i) => `${i + 1}. ${p.guia}${d.todas ? " · " + salCorta(p) : ""}${p.emp ? " · " + p.emp : ""}${nomZona(p) ? " · " + nomZona(p) : ""}`).join("\n");
}
function hojaDeDatos(d){
  const emps = empsDe(d.ps);
  const conSal = !!d.todas, cS = (p, fila) => conSal ? [...fila.slice(0, 2), salCorta(p), ...fila.slice(2)] : fila;
  return {nombre: (d.todas ? "Todas las salidas" : d.salTxt ? d.salTxt.replace("Sin número de salida", "Sin numero") : "Planilla " + d.r.nombre).slice(0, 31), anchos: conSal ? [6, 22, 9, 18, 9, 9, 12, 30, 13] : [6, 22, 18, 9, 9, 12, 30, 13],
    filas: [conSal ? ["#", "Guía", "Salida", "Zona", "Calle", "Carrera", "Empresa", "Novedad", "Asignado"] : ["#", "Guía", "Zona", "Calle", "Carrera", "Empresa", "Novedad", "Asignado"],
    ...d.ps.map((p, i) => cS(p, [i + 1, p.guia, nomZona(p), txtVia(p.cl), txtViaKr(p.kr), p.emp, p.nov.map(v => v.nota).join("; "), fechaHora(p.asignado)])),
    [], [{v: "Total", b: true}, {v: d.ps.length, b: true}],
    ...(conSal ? [[], [{v: "Por salida", b: true}, {v: "Total", b: true}], ...d.porSal.map(o => [o.txt, o.cant])] : []),
    ...(ZONAS.size && d.ps.length ? [[], [{v: "Paquetes por zona", b: true}, {v: "Total", b: true}, ...emps.map(e => ({v: e, b: true}))], ...d.resZonas.map(o => [o.z, o.n, ...emps.map(e => o.emp[e] || 0)])] : []),
    [], ["Repartidor", d.r.nombre], d.todas ? ["Salidas", d.porSal.map(o => o.txt).join(" · ")] : d.salTxt ? ["Salida", d.salTxt] : ["Zonas", d.zonas.join(", ")], ["Despachó", USER.name], ["Fecha", d.fecha + (d.reimp ? " (reimpresión " + fechaHora(d.ahora.toISOString()) + ")" : "")]]};
}
// Varias salidas: se comparten todas las imágenes juntas (o se descargan si el equipo no deja compartir archivos).
async function compartirVarias(ds){
  try{
    const files = [];
    for(const d of ds) files.push(...await archivosPlanilla(d));
    const texto = ds.map(d => `${d.salTxt || "Planilla"}: ${d.ps.length} paquete(s)`).join("\n");
    if(navigator.canShare && navigator.canShare({files})){ await navigator.share({files, title: "Planillas de salida", text: texto}); return; }
    files.forEach(f => { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); });
    window.open("https://wa.me/?text=" + encodeURIComponent(texto), "_blank", "noopener");
    toast("Imágenes descargadas: adjúntalas en el chat de WhatsApp que se abrió.");
  }catch(e){ if(e && e.name === "AbortError") return; toast("No se pudo compartir: " + (e.message || e)); }
}
$("desPlanilla").onclick = () => { const r = repActual(); if(r) abrirPlanilla(r); };
