/* Consulta: buscar una guía y ver su recorrido completo; listados de lo que está en bodega, en ruta, con conflicto o
   con novedad; resumen del día por repartidor. */
"use strict";
const TXT_EV = {ESPERADO:"En listado esperado", RECIBIDO:"Recibida en bodega", NOVEDAD:"Novedad", UBICACION:"Ubicación", ASIGNADO:"Despachada", DEVUELTO:"Devuelta",
  ENTREGADO:"Entregada", NO_ENTREGADO:"No entregado (reporte del repartidor)", FALTANTE:"Marcada faltante", ANULAR:"Lectura deshecha", RETORNO:"Devuelta al proveedor"};
function detalleEv(e){
  const d = e.d || {};
  switch(e.tipo){
    case "ESPERADO": return (LOTES.get(d.lid) || {}).nombre || (d.lid ? "" : "sin lote");
    case "RECIBIDO": return ((LOTES.get(d.lid) || {}).nombre || (d.lid ? "" : "Sin lote")) + (d.al_despachar ? " · al despacharla (sin escaneo de recepción)" : d.al_importar ? " · al importar el listado" : d.confirma ? " · escaneada: confirma que está en bodega" : "");
    case "ASIGNADO": return "a " + repNombre(d.rid) + (d.reasigna && d.de && d.de !== d.rid ? " (antes la tenía " + repNombre(d.de) + ")" : "") + (d.motivo ? " · " + d.motivo.toLowerCase() : "");
    case "DEVUELTO": return "por " + repNombre(d.rid) + (d.motivo ? " · " + d.motivo : "");
    case "ENTREGADO": return d.por_rep ? "reportó " + repNombre(d.rid) + " desde su app" : "al liquidar a " + repNombre(d.rid);
    case "NO_ENTREGADO": return repNombre(d.rid) + (d.motivo ? " · " + d.motivo : "");
    case "FALTANTE": return d.aj ? `puesta en 0 · ajuste ${d.aj}` + (d.motivo ? " · " + d.motivo : "") : repNombre(d.rid);
    case "RETORNO": return "a " + (d.prov || "proveedor") + (d.acta ? " · acta " + d.acta : "");
    case "NOVEDAD": return d.nota || "";
    case "UBICACION": return d.zid ? "zona elegida: " + ((ZONAS.get(d.zid) || {}).nombre || "zona borrada") : `Calle ${txtVia(d.cl) || "?"} · Carrera ${txtViaKr(d.kr) || "?"}`;
    default: return "";
  }
}
/* v2.94: movimientos más claros. Cada movimiento separa al REPARTIDOR (resaltado) de QUIÉN LO REGISTRÓ en la app
   (despachó, liquidó, recibió…), con un color por tipo. Se usa en «Recorrido de la guía» y en «Historial en la nube». */
const ROL_EV = {ESPERADO: "Importó", RECIBIDO: "Recibió", ASIGNADO: "Despachó", DEVUELTO: "Recibió la devolución", NO_ENTREGADO: "Registró",
  FALTANTE: "Registró", RETORNO: "Entregó al proveedor", UBICACION: "Registró", NOVEDAD: "Registró"};
const CLS_EV = {ESPERADO: "esp", RECIBIDO: "rec", ASIGNADO: "asig", DEVUELTO: "dev", ENTREGADO: "ent", NO_ENTREGADO: "dev", FALTANTE: "fal", RETORNO: "ret"};
const rolEv = e => e.tipo === "ENTREGADO" ? ((e.d || {}).por_rep ? "Lo reportó en su app" : "Liquidó") : (ROL_EV[e.tipo] || "Registró");
function queEv(e, zona){
  const d = e.d || {}, rep = rid => `<b class="movRep">${esc(repNombre(rid))}</b>`, mot = d.motivo ? " · " + esc(d.motivo) : "";
  switch(e.tipo){
    case "ASIGNADO": return "a " + rep(d.rid) + (d.reasigna && d.de && d.de !== d.rid ? ` <span class="movNota">(antes la tenía ${esc(repNombre(d.de))})</span>` : "") + (d.motivo ? ` <span class="movNota">· ${esc(d.motivo.toLowerCase())}</span>` : "")
      + (zona ? ` · zona <b class="movZona">${esc(zona)}</b>` : ` · <span class="movNota">sin zona</span>`) + (salTxt(d) ? ` <span class="movNota">· ${salTxt(d)}</span>` : "");
    case "ENTREGADO": return "por " + rep(d.rid) + ` <span class="movNota">· ${d.por_rep ? "reportada desde su app" : "al cerrar la liquidación"}</span>`;
    case "DEVUELTO": return "por " + rep(d.rid) + mot;
    case "NO_ENTREGADO": return rep(d.rid) + mot;
    case "FALTANTE": return d.rid && !d.aj ? rep(d.rid) : esc(detalleEv(e));
    default: return esc(detalleEv(e));
  }
}
/* Zona para la que iba un despacho: la de la salida (ASIGNADO d.zsal), la que se le mandó a la Ruta (d.zona) o, si no
   hay, la de la dirección registrada antes (UBICACION) o la del paquete en este celular. evs en orden; i = índice. */
function zonaAsig(evs, i){
  const d = evs[i].d || {}, z = d.zsal && ZONAS.get(d.zsal);
  if(z) return z.nombre;
  if(d.zona) return d.zona;
  for(let k = i - 1; k >= 0; k--){
    const u = evs[k]; if(u.tipo !== "UBICACION") continue;
    const ud = u.d || {}, zu = ud.zid ? ZONAS.get(ud.zid) : zonaPorUbic(ud.cl, ud.kr);
    if(zu) return zu.nombre;
  }
  const zp = zonaDir(paq(evs[i].guia));
  return zp ? zp.nombre : "";
}
const salTxt = d => d && d.sal ? `${d.sal}ª salida` : "";
// Un movimiento: hora + tipo (color) · qué pasó (repartidor resaltado) · quién lo registró, celular y subida.
function liMov(e, extra, anulado, zona){
  return `<li class="mov t-${CLS_EV[e.tipo] || "otro"}${anulado ? " anulado" : ""}">
    <div class="movCab"><time>${esc(fechaHora(e.at))}</time> <b class="movTipo">${esc(TXT_EV[e.tipo] || e.tipo)}</b></div>
    <div class="movQue">${queEv(e, zona)}</div>
    <div class="movPor">${esc(rolEv(e))}: <b>${esc(e.por || "?")}</b>${extra || ""}</div></li>`;
}
// Resumen arriba (v2.94): estado y el recorrido en tres pasos —Recibida → Despachada (quién despachó, a qué repartidor,
// zona y salida) → Entregada / Devuelta / pendiente—, con el color solo en el indicador de cada paso.
function resumenMov(evs){
  const corr = motivosCorr(evs); evs = evs.map(e => conMotivo(e, corr));   // v3.28
  const ult = t => [...evs].reverse().find(e => t.includes(e.tipo));
  const iAsg = evs.map(e => e.tipo).lastIndexOf("ASIGNADO"), zona = iAsg >= 0 ? zonaAsig(evs, iAsg) : "";
  const rec = ult(["RECIBIDO"]), asg = ult(["ASIGNADO"]), fin = ult(["RECIBIDO", "ASIGNADO", "DEVUELTO", "ENTREGADO", "FALTANTE", "RETORNO"]);
  const nSal = evs.filter(e => e.tipo === "ASIGNADO" && !(e.d || {}).reasigna).length;
  const est = !fin ? ["Sin recibir", "esp"] : {RECIBIDO: ["En bodega", "rec"], ASIGNADO: ["En ruta", "asig"], DEVUELTO: ["Devuelta a la bodega", "dev"], ENTREGADO: ["Entregada", "ent"],
    FALTANTE: [(fin.d || {}).aj ? "Puesta en 0" : "Faltante", "fal"], RETORNO: ["Devuelta al proveedor", "ret"]}[fin.tipo];
  const lote = rec && LOTES.get((rec.d || {}).lid);
  const paso = (cls, tit, quien, meta, extra, hecho) => `<li class="paso t-${cls}${hecho === false ? " pend" : ""}"><span class="pDot" aria-hidden="true"></span>
    <div class="pCuerpo"><p class="pTit">${esc(tit)}</p>${quien ? `<p class="pTxt">${quien}</p>` : ""}${meta ? `<p class="pMeta">${esc(meta)}</p>` : ""}${extra || ""}</div></li>`;
  const b = t => `<b>${esc(t)}</b>`;
  const p1 = rec ? paso("rec", "Recibida", "Recibió " + b(rec.por || "?"), fechaHora(rec.at) + (lote && lote.nombre ? " · cargue " + lote.nombre : ""))
    : paso("rec", "Recibida", "", "Sin recepción registrada", "", false);
  const datos = asg ? `<div class="pDatos">
      <div class="dato mrRep"><span>Repartidor</span> <b>${esc(repNombre(asg.d.rid))}</b></div>
      <div class="dato mrZona"><span>Zona</span> <b>${esc(zona || "Sin zona")}</b></div>
</div>` : "";
  const p2 = asg ? paso("asig", "Despachada", "Despachó " + b(asg.por || "?"), [fechaHora(asg.at), salTxt(asg.d), nSal > 1 ? `salió ${nSal} veces` : ""].filter(Boolean).join(" · "), datos)
    : paso("asig", "Despachada", "", "Aún no se despacha", "", false);
  let p3;
  if(fin && fin.tipo === "ENTREGADO") p3 = paso("ent mrEnt", "Entregada", "Entregó " + b(repNombre(fin.d.rid)), `${fechaHora(fin.at)} · ${fin.d.por_rep ? "lo reportó en su app" : "al cerrar la liquidación · registró " + (fin.por || "?")}`);
  else if(fin && fin.tipo === "DEVUELTO") p3 = paso("dev", "Devuelta", "Devolvió " + b(repNombre(fin.d.rid)), `${fechaHora(fin.at)}${fin.d.motivo ? " · " + fin.d.motivo : ""} · la recibió ${fin.por || "?"}`);
  else if(fin && fin.tipo === "RETORNO") p3 = paso("ret", "Devuelta al proveedor", b(fin.d.prov || "Proveedor"), `${fechaHora(fin.at)}${fin.d.acta ? " · acta " + fin.d.acta : ""} · registró ${fin.por || "?"}`);
  else if(fin && fin.tipo === "FALTANTE") p3 = paso("fal", est[0], "", `${fechaHora(fin.at)} · registró ${fin.por || "?"}`);
  else p3 = paso("ent", "Entregada", "", fin && fin.tipo === "ASIGNADO" ? "Pendiente: la tiene el repartidor" : "Pendiente", "", false);
  return `<div class="movRes"><span class="mrEst t-${est[1]}">${esc(est[0])}</span><ol class="mrPasos">${p1}${p2}${p3}</ol></div>`;
}
/* v2.81: «¿Quién la tiene?» — respuesta directa arriba de la ficha: un repartidor (y desde cuándo), la bodega, el
   proveedor, aún sin llegar, entregada o faltante. Sale del estado calculado (mismos datos en los dos celulares). */
function quienLaTiene(p){
  const lote = LOTES.get(p.recLote) || LOTES.get(p.espLote), pv = provDe(p);
  const origen = [lote && lote.nombre ? "Cargue «" + lote.nombre + "»" : "", pv ? "proveedor " + pv : ""].filter(Boolean).join(" · ");
  const salida = p.sal ? ` · ${p.sal}ª salida` : "";
  switch(p.estado){
    case "RUTA": return {cls:"ruta", etq:"La tiene el repartidor", quien: repNombre(p.rid), icono:"🛵",
      det: [`Despachada ${fechaHora(p.asignado)}${salida}`, p.noEstaba ? `Reportó «${p.motivo || "No estaba"}» ${fechaHora(p.noEstaba)}: sigue a su cargo hasta liquidarla en Devolver` : "", p.sinRecibir ? "Se despachó sin escaneo de recepción" : ""], origen};
    case "BODEGA": return p.esDev
      ? {cls:"bodega", etq:"Está en la bodega", quien:"En bodega (devuelta)", icono:"🏬",
         det: [`Devuelta ${fechaHora(p.devAt)}${p.ultRid ? " por " + repNombre(p.ultRid) : ""}${p.motivo ? " · " + p.motivo : ""}`], origen}
      : {cls:"bodega", etq:"Está en la bodega", quien:"En bodega", icono:"🏬",
         det: [p.recibido ? `Recibida ${fechaHora(p.recibido)} · hace ${diasDesde(p.recibido)} día(s)` : ""], origen};
    case "ESPERADO": return {cls:"esperado", etq:"Aún no llega a la bodega", quien:"Sin recibir", icono:"⏳",
      det: ["Viene en un listado, pero nadie la ha escaneado en Recibir"], origen};
    case "ENTREGADO": return {cls:"ok", etq:"Entregada al cliente", quien: repNombre(p.ultRid), icono:"✓",
      det: [`Entregó ${repNombre(p.ultRid)} · ${fechaHora(p.cerrado)}`, p.porRep ? "Lo reportó el repartidor desde su app" : "Registrada al liquidar en Devolver"], origen};
    case "FALTANTE": if(ajusteDe(p)){ const a = ajusteDe(p).d; return {cls:"bad", etq:"Puesta en 0 (ajuste de bodega)", quien:"Fuera de la bodega", icono:"0",
      det: [`Ajuste ${a.aj} · ${a.motivo || "sin motivo"} · ${fechaHora(p.cerrado)}`, "Si está físicamente, recíbela otra vez en «Recibir» o deshaz el ajuste en ☰ → Poner en 0 → Ajustes anteriores"], origen}; }
      return {cls:"bad", etq:"Faltante", quien: repNombre(p.ultRid), icono:"!",
      det: [`Marcada faltante ${fechaHora(p.cerrado)} · última persona que la tuvo`], origen};
    case "RETORNADO": return {cls:"prov", etq:"Devuelta al proveedor", quien: p.retProv || "Proveedor", icono:"↩",
      det: [fechaHora(p.retAt) + (p.retActa ? " · acta " + p.retActa : "")], origen};
    default: return {cls:"", etq:"Estado", quien: ESTADOS[p.estado] || "—", icono:"", det:[], origen};
  }
}
function htmlDonde(p){
  const d = quienLaTiene(p), det = d.det.filter(Boolean);
  return `<div class="donde d-${d.cls}" role="status"><div class="dondeIco" aria-hidden="true">${esc(d.icono)}</div><div class="dondeTxt">
    <span class="dondeEtq">${esc(d.etq)}</span><b class="dondeQuien">${esc(d.quien)}</b>
    ${det.map(t => `<span class="dondeDet">${esc(t)}</span>`).join("")}${d.origen ? `<span class="dondeOri">${esc(d.origen)}</span>` : ""}</div>
    ${p.estado === "RUTA" ? `<button type="button" class="small" id="conCorregir">Corregir asignación</button>` : ""}</div>`;
}
function verPaquete(g){
  const p = paq(g);
  if(!p){
    const q = POR_GUIA.get(g) || [];
    $("conRes").innerHTML = q.length ? `<div class="ficha"><b class="guiaG">${esc(g)}</b> <span class="chip">Quitado de la bodega</span><p class="hint">Se anularon sus lecturas (cargado por error). Si llega, recíbelo de nuevo.</p></div>`
      : `<p class="hint">No hay registro de ${esc(g)} en este celular.</p>`;
    return;
  }
  const todos = (POR_GUIA.get(g) || []).slice().sort(ordenEv), anul = new Set(todos.filter(e => e.tipo === "ANULAR").map(e => e.d.ref));
  const motivoAnul = new Map(todos.filter(e => e.tipo === "ANULAR" && e.d.motivo).map(e => [e.d.ref, e.d.motivo.toLowerCase() + " · " + (e.por || "")]));
  const nAnul = todos.filter(e => e.tipo !== "ANULAR" && anul.has(e.id)).length;
  // v2.82: recorrido plegable; se recuerda abierto/cerrado (por defecto cerrado en el celular, abierto en PC).
  const nMov = todos.filter(e => e.tipo !== "ANULAR" && !anul.has(e.id)).length;
  const recAbierto = typeof prefs.conRecAbierto === "boolean" ? prefs.conRecAbierto : !matchMedia("(max-width: 599px)").matches;
  $("conRes").innerHTML = `<div class="ficha"><div><b class="guiaG">${esc(p.guia)}</b> ${chipEstado(p)} ${p.emp ? `<span class="chip">${esc(p.emp)}</span>` : ""}</div>
    ${ZONAS.size ? `<div class="row" style="align-items:center">${chipZona(zonaDe(p))}<span class="hint">${esc(ubicTxt(p))}</span><button type="button" class="small" id="conUbic">Ubicación</button></div>` : ""}
    ${p.conflicto ? `<p class="alerta">${esc(p.conflicto)}</p><div class="row" id="conResolver"></div>` : ""}
    ${htmlDonde(p)}
    <div class="row"><button type="button" class="small" id="conNube">Historial completo (nube)</button>${quitable(p) ? `<button type="button" class="small bad" id="conQuitar">${p.estado === "RUTA" ? "Quitar: guía mal leída" : "Quitar de la bodega (cargado por error)"}</button>` : ""}</div>
    <details class="plegable recorrido" id="conRecorrido"${recAbierto ? " open" : ""}><summary><b>Recorrido de la guía</b><span class="hint">${nMov} movimiento(s)</span></summary>
    ${nAnul ? `<div class="recHdr"><button type="button" class="small" id="conVerAnul" aria-pressed="false">Ver lecturas corregidas (${nAnul})</button></div>` : ""}
    <ol class="linea movs${nAnul ? " ocultaAnul" : ""}" id="conLinea">${todos.filter(e => e.tipo !== "ANULAR").map((e, i, arr) => liMov(e, `${e.sub ? "" : " · sin subir"}${anul.has(e.id) ? (motivoAnul.has(e.id) ? " · corregida: " + esc(motivoAnul.get(e.id)) : " · deshecha") : ""}`, anul.has(e.id), e.tipo === "ASIGNADO" ? zonaAsig(arr, i) : "")).join("")}</ol></details></div>`;
  $("conRecorrido").ontoggle = ev => { prefs.conRecAbierto = ev.target.open; savePrefs(); };
  $("conNube").onclick = () => historialNube(g);
  if($("conVerAnul")) $("conVerAnul").onclick = ev => { const ver = $("conLinea").classList.toggle("ocultaAnul") === false;
    ev.currentTarget.setAttribute("aria-pressed", String(ver)); ev.currentTarget.textContent = (ver ? "Ocultar" : "Ver") + ` lecturas corregidas (${nAnul})`; };
  if($("conQuitar")) $("conQuitar").onclick = () => quitarPaquete(g);
  if($("conCorregir")) $("conCorregir").onclick = () => corregirAsignacion(g, () => verPaquete(g));
  if($("conUbic")) $("conUbic").onclick = async () => { const u = guardarUbicacion(g, await pedirUbicacion(g)); if(u){ verPaquete(g); pintarTodo(); } };
  if(p.conflicto){
    // Resolver: confirmar quién la tiene de verdad (queda como reasignación explícita).
    const cand = [...new Set(p.evs.filter(e => e.tipo === "ASIGNADO").map(e => e.d.rid))].slice(-3);
    const box = $("conResolver");
    cand.forEach(rid => { const b = document.createElement("button"); b.type = "button"; b.className = "small"; b.textContent = "La tiene " + repNombre(rid);
      b.onclick = () => { registrar("ASIGNADO", g, {rid, reasigna: true, resuelve: true}); verPaquete(g); pintarTodo(); toast("Conflicto resuelto: la tiene " + repNombre(rid) + "."); }; box.appendChild(b); });
  }
}
/* v2.58: quitar un paquete cargado por error (leído o importado sin ser de esta bodega). Nada se borra: se anulan sus
   lecturas (listado, recepción, ubicación, novedades) con el motivo, quién y cuándo, y deja de contar en bodega, zonas
   y lotes. v2.71: también si ya se despachó (guía mal leída al despachar), en un solo paso: se anula también el
   despacho y le sale de la Ruta al repartidor. No se puede si ya tiene entrega, devolución, faltante o el repartidor
   ya lo reportó (eso se corrige primero). */
const SALIDAS = ["DEVUELTO", "ENTREGADO", "NO_ENTREGADO", "FALTANTE", "RETORNO"];
const quitable = p => !!p && ["BODEGA", "ESPERADO", "RUTA"].includes(p.estado) && !p.porRep && !p.noEstaba && !p.evs.some(e => SALIDAS.includes(e.tipo));
async function quitarPaquete(g){
  const p = paq(g);
  if(!quitable(p)){ toast("No se puede quitar: ya tiene entrega, devolución o reporte del repartidor. Corrige eso primero."); return; }
  const lote = (LOTES.get(p.recLote || p.espLote) || {}).nombre, quien = p.estado === "RUTA" ? repNombre(p.rid) : "";
  if(!await confirmar("Quitar " + g, `${quien ? "Se le quita a " + quien + " (le sale de su ruta) y se" : "Se"} quita de la bodega${lote ? " y del cargue «" + lote + "»" : ""}: deja de contar en recibidos, zonas y planillas. Queda en el histórico quién lo quitó y cuándo. Si vuelve a llegar, se recibe de nuevo.`, "Quitar paquete", true)) return;
  p.evs.forEach(e => registrar("ANULAR", g, {ref: e.id, motivo: "Cargado por error"}));
  pintarTodo();
  verPaquete(g);
  toast(g + " quitado de la bodega.");
}
function buscar(txt){
  const res = buscarGuias(txt);
  if(!res.length){ $("conRes").innerHTML = `<p class="hint">Sin resultados para «${esc(txt)}». Escribe la guía completa o sus últimos 4+ números.</p>`; return; }
  if(res.length === 1){ verPaquete(res[0].guia); return; }
  $("conRes").innerHTML = `<ul class="lista">${res.map(p => liPaq(p)).join("")}</ul>`;
  $("conRes").querySelectorAll("li[data-guia]").forEach(li => li.onclick = () => verPaquete(li.dataset.guia));
}
$("conForm").addEventListener("submit", e => { e.preventDefault(); const t = $("conGuia").value.trim(); if(t) buscar(t); });
$("conScan").onclick = () => abrirEscaner({titulo:"Consultar guía", contador: () => "consultadas",
  alLeer: async g => { setTimeout(() => { cerrarEscaner(); $("conGuia").value = g; buscar(g); }, 0); const p = paq(g); return p ? {tipo:"ok", txt: ESTADOS[p.estado] || ""} : {tipo:"mal", txt:"Sin registro"}; }});
// Clic en cualquier paquete de una lista de Consulta: abre su recorrido.
document.addEventListener("click", e => {
  const li = e.target.closest("#conListaBox li[data-guia], #dlgLista li[data-guia]");
  if(!li || e.target.closest("select,button")) return;
  if($("dlgLista").open) $("dlgLista").close();
  mostrarVista("vConsultar"); $("conGuia").value = li.dataset.guia; verPaquete(li.dataset.guia); $("conRes").scrollIntoView({block:"nearest"});
});
let conFiltro = "";
/* v2.72: «Nuevos al despachar»: paquetes que no venían en ningún listado ni se escanearon en Recibir; se crearon al
   despacharlos (Despachar → «Recibir y entregar»). Sirve para revisar guías mal leídas o que llegaron sin listado. */
const recAlDespachar = p => { const e = p.evs.find(x => x.tipo === "RECIBIDO"); return e && e.d.al_despachar && !p.espLote ? e : null; };
function listaConsulta(f){
  conFiltro = f;
  const def = {
    bodega: ["En bodega (nuevos)", enBodegaNuevo, p => `Recibido hace ${diasDesde(p.recibido)} día(s)`, (a, b) => a.recibido.localeCompare(b.recibido)],
    dev: ["Devueltos en bodega", esDevuelto, p => `Devuelto ${fechaHora(p.devAt)}${p.ultRid ? " por " + esc(repNombre(p.ultRid)) : ""} · ${esc(p.motivo || "sin motivo")}`, (a, b) => String(b.devAt).localeCompare(String(a.devAt))],
    ruta: ["En ruta", p => p.estado === "RUTA", p => "Con " + esc(repNombre(p.rid)) + " desde " + fechaHora(p.asignado), (a, b) => repNombre(a.rid).localeCompare(repNombre(b.rid), "es")],
    conf: ["Conflictos", p => !!p.conflicto, p => esc(p.conflicto), null],
    nov: ["Con novedad", p => p.nov.length && p.estado !== "ENTREGADO", p => esc(p.nov.map(n => n.nota).join("; ")), null],
    nuevos: ["Nuevos al despachar", p => !!recAlDespachar(p), p => { const e = recAlDespachar(p); return `${fechaHora(e.at)} · ${esc(e.por || "")} · ${esc(ESTADOS[p.estado] || p.estado)}${p.rid ? " con " + esc(repNombre(p.rid)) : ""}${empresaPorGuia(p.guia) ? "" : " · ⚠ número raro"}`; }, (a, b) => recAlDespachar(b).at.localeCompare(recAlDespachar(a).at)]
  }[f];
  const items = paquetes(def[1]); if(def[3]) items.sort(def[3]);
  $("conListaBox").innerHTML = `<h3>${def[0]} (${items.length})</h3><ul class="lista" id="conLista"></ul>`;
  pintarLista($("conLista"), items.map(p => liPaq(p, def[2](p))), 50, "Ninguno.");
}
$("conBodega").onclick = () => listaConsulta("bodega");
$("conRuta").onclick = () => listaConsulta("ruta");
$("conDevueltos").onclick = () => listaConsulta("dev");
$("conConflictos").onclick = () => listaConsulta("conf");
$("conNovedades").onclick = () => listaConsulta("nov");
$("conNuevos").onclick = () => listaConsulta("nuevos");
$("conZonas").onclick = () => {
  conFiltro = "";
  const b = conteoZonas(p => p.estado === "BODEGA"), r = conteoZonas(p => p.estado === "RUTA");
  const fila = (zid, nom, color, extra) => `<tr data-zid="${esc(zid)}"><td>${color ? `<span class="zdot" style="--zc:${esc(color)}"></span>` : ""}${esc(nom)}<div class="hint">${esc(extra)}</div></td><td>${zid ? b.m.get(zid) || 0 : b.sin}</td><td>${zid ? r.m.get(zid) || 0 : r.sin}</td></tr>`;
  $("conListaBox").innerHTML = `<h3>Por zona</h3>` + (zonasActivas().length ? `<table class="tb zt"><thead><tr><th>Zona</th><th>En bodega</th><th>En ruta</th></tr></thead><tbody>` +
    zonasActivas().map(z => fila(z.zid, z.nombre, z.color, rangoTxt(z) + (z.rid ? " · " + repNombre(z.rid) : ""))).join("") + fila("", "Sin zona", "", "Sin ubicación o fuera de todas las zonas") + `</tbody></table><p class="hint">Toca una zona para ver los paquetes en bodega.</p>` : `<p class="hint">No hay zonas. Créalas en el menú ☰ → Zonas.</p>`);
  $("conListaBox").querySelectorAll("tr[data-zid]").forEach(tr => tr.onclick = () => listaZona(tr.dataset.zid, p => p.estado === "BODEGA"));
};
function pintarConsultar(){
  const nConf = paquetes(p => !!p.conflicto).length;
  $("conNConf").hidden = !nConf; $("conNConf").textContent = nConf;
  const r = resumenDia();
  $("conResumen").innerHTML = `<p class="hint">Recibidos hoy: <b>${r.recibidos}</b></p>` + (r.filas.length ? `<table class="tb"><thead><tr><th>Repartidor</th><th>Asig.</th><th>Dev.</th><th>Entr.</th><th>Falt.</th><th>En ruta</th></tr></thead><tbody>` +
    r.filas.map(f => `<tr><td>${esc(f.nombre)}</td><td>${f.asignados}</td><td>${f.devueltos}</td><td>${f.entregados}</td><td>${f.faltantes}</td><td>${f.enRuta}</td></tr>`).join("") + `</tbody></table>` : `<p class="hint">Sin movimientos de repartidores hoy.</p>`);
  if(conFiltro) listaConsulta(conFiltro);
}

/* ============ Histórico en la nube ============
   El celular guarda 30 días; la nube guarda TODO (no se borra nada: ver supabase/bodega.sql).
   Sirve para auditar: quién recibió, quién despachó y a qué repartidor, quién liquidó, desde qué celular y cuándo subió. */
const filaHist = e => ({...e, at: new Date(e.at).toISOString()});
async function historialNube(txt){
  if(!syncOn()){ toast("Conecta la nube (☰ → Equipo) para ver el histórico completo."); return; }
  if(!navigator.onLine){ toast("Sin internet: el histórico completo necesita señal."); return; }
  mostrarListado("Historial en la nube", `<p class="hint">Buscando ${esc(txt)}…</p>`);
  try{
    const rows = (await nubeGuia(txt)).map(filaHist);
    if(!rows.length){ $("ltBody").innerHTML = `<p class="hint">No hay registros de «${esc(txt)}» en la nube.</p>`; return; }
    const porGuia = new Map(); rows.forEach(e => { const l = porGuia.get(e.guia); l ? l.push(e) : porGuia.set(e.guia, [e]); });
    $("ltBody").innerHTML = [...porGuia].map(([g, evs]) => {
      const anul = new Set(evs.filter(e => e.tipo === "ANULAR").map(e => e.d.ref));
      const vig = evs.filter(e => e.tipo !== "ANULAR").sort(ordenEv);
      return `<div class="ficha fichaHist"><b class="guiaG">${esc(g)}</b>${resumenMov(vig.filter(e => !anul.has(e.id)))}
        <p class="movTit">Movimientos (${vig.length})</p><ol class="linea movs">${vig.map((e, i) =>
        liMov(e, ` <span class="movDev">· celular ${esc(e.dev || "?")}${e.srv_at ? " · subido " + esc(fechaHora(e.srv_at)) : ""}${anul.has(e.id) ? " · deshecha" : ""}</span>`, anul.has(e.id), e.tipo === "ASIGNADO" ? zonaAsig(vig, i) : "")).join("")}</ol></div>`;
    }).join("") + (rows.length >= 500 ? `<p class="hint">Se muestran los primeros 500 movimientos: escribe la guía completa.</p>` : "");
  }catch(e){ $("ltBody").innerHTML = `<p class="uerr">No se pudo consultar la nube (${esc(e.message || e)}).</p>`; }
}
$("hisGuia").onclick = async () => {
  const v = await pedir({title:"Historial de una guía", msg:"Guía completa o sus últimos 4+ números. Se busca en todo el histórico de la nube.", fields:[{id:"g", label:"Guía", type:"text", max:40}],
    yes:"Buscar", check: v => v.g.replace(/\s+/g, "").length >= 4 ? "" : "Escribe al menos 4 caracteres."});
  if(v) historialNube(v.g.replace(/\s+/g, "").toUpperCase());
};
$("hisExcel").onclick = async () => {
  const d = hoy(), reps = [...REPS.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const v = await pedir({title:"Excel del histórico", msg: syncOn() ? "Movimientos de la nube entre las dos fechas (incluidas)." : "⚠ La nube no está conectada: solo saldrá lo que tiene este celular (últimos 30 días).",
    fields:[{id:"de", label:"Desde", type:"date", value: d.slice(0, 8) + "01"}, {id:"a", label:"Hasta", type:"date", value: d},
      {id:"r", label:"Repartidor", type:"select", options:[["", "Todos (incluye recepción)"], ...reps.map(r => [r.rid, r.nombre + (r.activo ? "" : " (inactivo)")])]}],
    yes:"Descargar", check: v => !v.de || !v.a ? "Elige las dos fechas." : v.de > v.a ? "«Desde» debe ser antes de «Hasta»." : ""});
  if(!v) return;
  const desde = new Date(v.de + "T00:00:00"), hasta = new Date(v.a + "T00:00:00"); hasta.setDate(hasta.getDate() + 1);
  let evs;
  try{
    if(syncOn()){
      if(!navigator.onLine){ toast("Sin internet: el histórico necesita señal."); return; }
      toast("Descargando el histórico…");
      evs = (await nubeRango(desde.toISOString(), hasta.toISOString(), n => toast(`Descargando… ${n} movimientos`))).map(filaHist);
    } else evs = [...EV.values()].filter(e => e.at >= desde.toISOString() && e.at < hasta.toISOString());
  }catch(e){ toast("No se pudo descargar (" + (e.message || e) + ")."); return; }
  excelHistorico(evs, v.de, v.a, v.r);
};
