/* Devoluciones y liquidación: el repartidor vuelve, se escanean los que no entregó (con motivo) y al cerrar se
   decide el resto: entregado, faltante o «sigue con él» (lo lleva otra vez mañana).
   Cuadre: asignados = entregados + devueltos + faltantes + siguen en ruta. */
"use strict";
function pintarDevolver(){
  pintarDevProv();
  const r = repActual();
  botonesReps($("devReps"), r && r.rid, elegirRep, "dev");
  $("devInfo").hidden = !r; if(!r) return;
  const x = delRepartidor(r.rid);
  const noEstaba = x.enRuta.filter(p => p.noEstaba).length;
  kpis($("devKpis"), [[x.enRutaHoy.length + (x.enRutaAntes.length ? " + " + x.enRutaAntes.length : ""), x.enRutaAntes.length ? "por liquidar (hoy + días anteriores)" : "por liquidar", "zone"], [noEstaba, "no entregados (no estaba / devolución): deben volver", noEstaba ? "warn" : ""], [x.devueltosDia.length, "devueltos hoy"], [x.entregadosDia.length, "entregados hoy" + (VINC.has(r.rid) ? " (en vivo)" : ""), "ok"]]);
  $("devCerrar").disabled = !x.enRuta.length;
  $("devNota").textContent = VINC.has(r.rid)
    ? `${r.nombre} usa la app: sus «Entregado» y «No estaba» llegan solos. Escanea lo que devuelve; al cerrar, lo que no reportó sigue con él, salvo lo que marques.`
    : "Al cerrar, los paquetes que no devolvió quedan como entregados, salvo los que marques como devolución o faltantes.";
  // Primero los «No estaba» (son los que tienen que volver a la bodega).
  const noPrim = l => l.slice().sort((a, b) => (b.noEstaba ? 1 : 0) - (a.noEstaba ? 1 : 0));
  const sep = (t, n) => `<li class="vacio sepDia"><b>${esc(t)}</b> · ${n}</li>`;
  const filaD = p => liPaq(p, "Salió " + fechaHora(p.asignado));
  pintarLista($("devLista"), [...(x.enRutaAntes.length ? [sep("Hoy", x.enRutaHoy.length)] : []), ...noPrim(x.enRutaHoy).map(filaD),
    ...(x.enRutaAntes.length ? [sep("De días anteriores", x.enRutaAntes.length), ...noPrim(x.enRutaAntes).map(filaD)] : [])], 40, "No tiene paquetes por liquidar.");
  // v2.57: cuáles se devolvieron hoy (no solo cuántos): guía, hora, motivo y dónde está ahora; lo último primero.
  const devs = devueltosHoy(r.rid);
  $("devHoyN").textContent = devs.length;
  pintarLista($("devHoy"), devs.map(({p, e}) => liPaq(p, `Devuelto ${horaDe(e.at)} · ${esc((e.d || {}).motivo || "sin motivo")}` + (e.por ? ` · recibió ${esc(e.por)}` : "") + (p.estado !== "BODEGA" ? ` · ahora: ${esc(ESTADOS[p.estado] || p.estado)}` + (p.estado === "RUTA" ? " con " + esc(repNombre(p.rid)) : "") : ""))), 40, "Hoy no ha devuelto paquetes.");
  // v3.02: devoluciones que no se descargaron (cerradas como entregadas y aparecieron después en la bodega).
  const nds = noDescargadasDe(r.rid).filter(e => paq(e.guia));
  $("devNdBox").hidden = !nds.length; $("devNdN").textContent = nds.length;
  pintarLista($("devNd"), nds.map(e => { const p = paq(e.guia), ent = (POR_GUIA.get(e.guia) || []).filter(x => x.tipo === "ENTREGADO" && x.at < e.at && !anuladoEv(x.id)).sort(ordenEv).pop();
    return liPaq(p, (ent ? "Liquidada como entregada " + esc(fechaHora(ent.at)) + " · " : "") + "apareció " + esc(fechaHora(e.at)) + (e.por ? " · registró " + esc(e.por) : "") +
      (p.estado !== "BODEGA" ? " · ahora: " + esc(ESTADOS[p.estado] || p.estado) + (p.estado === "RUTA" ? " con " + esc(repNombre(p.rid)) : "") : "")); }), 40, "");
  const kd = $("devKpis").children[2];   // «devueltos hoy»
  if(kd){ kd.classList.add("link"); kd.setAttribute("role", "button"); kd.tabIndex = 0; kd.title = "Ver cuáles";
    kd.onclick = kd.onkeydown = ev => { if(ev.type === "keydown" && ev.key !== "Enter" && ev.key !== " ") return; $("hDevHoy").scrollIntoView({behavior: "smooth", block: "start"}); }; }
}
/* v3.02: devolución no descargada. Una guía cerrada como «Entregado» al liquidar (no reportada por el repartidor en su
   app) que vuelve a aparecer en la bodega no se entregó: el repartidor la devolvió y no se escaneó en Devolver. Al
   escanearla (Recibir, Despachar o Devolver) se registra como DEVUELTO a nombre de quien la tenía, con d.nd = true:
   deja de contarle como entregada en Pagos y queda en su liquidación como devuelta. Tipo de evento existente (sin
   cambios en Supabase). Si su quincena ya se marcó pagada, solo se avisa: lo pagado no se toca. */
const ND_MOTIVO = "Devolución no descargada";
const entregadaEnLiq = p => !!p && p.estado === "ENTREGADO" && !p.porRep;
function quincenaPagada(rid, q){
  const ps = pagosDe(rid, q);
  return ps.some(x => x.n > 0 && !ps.some(y => y.anula === x.id));
}
// Datos de la entrega que se va a corregir (antes de registrar): quién, cuándo y si su quincena ya se pagó.
function datosNoDescargada(p){
  const rid = p.ultRid || p.rid, q = quincenaDe(salidaP(p));
  return {rid, nombre: repNombre(rid), cuando: p.cerrado, q, pagada: !!rid && quincenaPagada(rid, q), t: typeof tarifaDe === "function" ? tarifaDe(p) : 0};
}
function registrarNoDescargada(p, motivo){
  const x = datosNoDescargada(p);
  const e = registrar("DEVUELTO", p.guia, {rid: x.rid, motivo: motivo || ND_MOTIVO, nd: true});
  return {...x, e};
}
const txtPagada = x => x.pagada ? ` · ⚠ la quincena ${nombreQuincena(x.q)} ya se le pagó: descuéntale ${pesos(x.t || tarifaActual())}` : "";
const preguntaNoDescargada = (g, x) => `${g} figura entregada por ${x.nombre}${x.cuando ? " (" + fechaHora(x.cuando) + ")" : ""}. Si está aquí, no se entregó: es una devolución que no se descargó. ¿Registrarla como devuelta por ${x.nombre}?`;
// Devoluciones no descargadas registradas para un repartidor (las del celular, sin las anuladas), la más reciente primero.
function noDescargadasDe(rid){
  const out = [];
  for(const e of EV.values()) if(e.tipo === "DEVUELTO" && e.d && e.d.nd && e.d.rid === rid && !anuladoEv(e.id)) out.push(e);
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
// Devoluciones del día de un repartidor: [{p, e}] con el último DEVUELTO de hoy de cada paquete (sin los anulados).
function devueltosHoy(rid, dia){
  dia = dia || hoy();
  const out = [];
  for(const p of delRepartidor(rid, dia).devueltosDia){
    const e = p.evs.filter(v => v.tipo === "DEVUELTO" && diaDe(v.at) === dia && (v.d || {}).rid === rid).pop();
    if(e) out.push({p, e});
  }
  return out.sort((a, b) => String(b.e.at).localeCompare(String(a.e.at)));
}
async function devolverGuia(g){
  const r = repActual(); if(!r) return {tipo:"mal", txt:"Elige primero el repartidor."};
  const p = paq(g);
  // v2.50: si el repartidor la marcó como «Devolución» desde su Ruta y aquí se deja el motivo por defecto, se usa el suyo.
  const motivo = $("devMotivo").value === "No estaba" && p && p.noEstaba && p.motivo && p.motivo.startsWith("Devolución: ") ? p.motivo.slice(12) : $("devMotivo").value;
  if(!p || p.estado === "ESPERADO") return {tipo:"mal", txt:"No figura despachada. Si llegó a la bodega, recíbela en «Recibir»."};
  if(p.estado === "BODEGA") return {tipo:"rep", txt:"Ya está en bodega" + (p.motivo ? " (devuelta: " + p.motivo + ")" : "")};
  if(p.estado === "RUTA" && p.rid !== r.rid){
    if(!await preguntarEnEscaner(`${g} figura con ${repNombre(p.rid)}, no con ${r.nombre}. ¿Registrar la devolución a nombre de ${repNombre(p.rid)}?`, "Registrar")) return {tipo:"mal", txt:"Omitida: figura con " + repNombre(p.rid)};
    const e = registrar("DEVUELTO", g, {rid: p.rid, motivo});
    return {tipo:"ok", txt:`Devuelta (era de ${repNombre(p.rid)}) · ${motivo}`, evs:[e.id], cls:"aviso"};
  }
  if(entregadaEnLiq(p)){
    // v3.02: cerrada como entregada al liquidar y está aquí: devolución no descargada (con el motivo elegido).
    const x = datosNoDescargada(p);
    if(!await preguntarEnEscaner(preguntaNoDescargada(g, x), "Registrar devolución")) return {tipo:"mal", txt:"Omitida: figura entregada por " + x.nombre};
    // Aquí sí se elige el motivo (filtros del historial); la marca «no descargada» va aparte (d.nd).
    const y = registrarNoDescargada(p, motivo);
    return {tipo:"ok", txt:`Devuelta · ${motivo} · no se había descargado (era de ${y.nombre})${txtPagada(y)}`, evs:[y.e.id], cls:"aviso"};
  }
  if(p.estado === "ENTREGADO" || p.estado === "FALTANTE"){
    if(!await preguntarEnEscaner(`${g} figura como ${ESTADOS[p.estado].toLowerCase()}. ¿Registrarla como devuelta a la bodega?`, "Registrar devuelta")) return {tipo:"mal", txt:"Omitida: figura como " + ESTADOS[p.estado].toLowerCase()};
    const e = registrar("DEVUELTO", g, {rid: p.ultRid || r.rid, motivo});
    return {tipo:"ok", txt:"Devuelta · " + motivo, evs:[e.id], cls:"aviso"};
  }
  const e = registrar("DEVUELTO", g, {rid: r.rid, motivo});
  return {tipo:"ok", txt:"Devuelta · " + motivo, evs:[e.id]};
}
const cfgDevolver = () => ({
  titulo:"Devoluciones", alLeer: devolverGuia,
  objetivo: () => { const r = repActual(); return r ? `De: ${r.nombre} · motivo: ${$("devMotivo").value} · por liquidar ${delRepartidor(r.rid).enRuta.length}` : ""; },
  contador: () => "devueltas en esta pasada", alCerrar: pintarTodo
});
$("devScan").onclick = () => repActual() && abrirEscaner(cfgDevolver());
$("devEscribir").onclick = () => repActual() && escribirGuia(cfgDevolver());

/* ---- Cerrar liquidación ---- */
$("devCerrar").onclick = async () => {
  const r0 = repActual(); if(!r0) return;
  // v3.04: no liquidar con el equipo atrasado frente a la nube (la misma liquidación se cerraría dos veces).
  if(!await asegurarNube("cerrar la liquidación de " + r0.nombre)) return;
  pintarTodo();
  const r = repActual(); if(!r || r.rid !== r0.rid) return;
  const x = delRepartidor(r.rid);
  if(!x.enRuta.length){ toast(r.nombre + " ya no tiene paquetes por liquidar (puede que otro equipo ya cerró su liquidación)."); return; }
  mostrarListado("Liquidar a " + r.nombre,
    (VINC.has(r.rid)
      ? `<p class="hint">${esc(r.nombre)} usa la app: sus entregas ya llegaron solas. Estos paquetes no los reportó como entregados ni los devolvió: por defecto <b>siguen con él</b>. Cambia los que entregó sin marcar o los que no aparecen (faltante).</p>`
      : `<p class="hint">Estos paquetes no se devolvieron. Por defecto quedan como <b>entregados</b>. Cambia los que trajo de vuelta (devolución, con su motivo), los que no aparecen (faltante) o los que el repartidor sigue llevando.</p>`) + `
     <div class="row"><button type="button" class="small" id="lqTodos">Todos entregados</button></div>
     <fieldset class="lqBusca"><legend>Marcar rápido (escáner o guía)</legend>
       <div class="row"><label>Marcar como<select id="lqComo"><option value="DEVUELTO">Devolución</option><option value="FALTANTE">Faltante</option><option value="SIGUE">Sigue con él</option><option value="ENTREGADO">Entregado</option></select></label>
         <label id="lqComoMotL">Motivo<select id="lqComoMot">${motivosHtml($("devMotivo").value)}</select></label></div>
       <div class="row"><input id="lqGuia" placeholder="Guía o sus últimos 4+ números" autocomplete="off" aria-label="Guía a marcar"><button type="button" class="small" id="lqMarcar">Marcar</button><button type="button" class="small primary" id="lqScan">Escanear</button></div>
       <p class="hint" id="lqMsg" role="status"></p>
     </fieldset>
     <ul class="lista">${x.enRuta.map(p => `<li class="paq" data-lq="${esc(p.guia)}"><div><b>${esc(p.guia)}</b> ${p.emp ? `<span class="chip">${esc(p.emp)}</span>` : ""}<div class="hint">Salió ${esc(fechaHora(p.asignado))}</div></div>
       <div class="lqSel"><select data-guia="${esc(p.guia)}" aria-label="Resultado de ${esc(p.guia)}"><option value="ENTREGADO">Entregado</option><option value="DEVUELTO">Devolución</option><option value="FALTANTE">Faltante</option><option value="SIGUE"${VINC.has(r.rid) ? " selected" : ""}>Sigue con él</option></select>
       <select class="lqMot" data-mot="${esc(p.guia)}" aria-label="Motivo de la devolución de ${esc(p.guia)}" hidden>${motivosHtml(p.noEstaba && p.motivo ? p.motivo : $("devMotivo").value)}</select></div>${p.noEstaba ? `<div class="hint">${esc(reporteNo(p))} ${esc(horaDe(p.noEstaba))}: debe devolverlo</div>` : ""}</li>`).join("")}</ul>
     <p class="hint" id="lqRes" role="status"></p>`,
    [["Cancelar", () => $("dlgLista").close()], ["Confirmar liquidación", () => confirmarLiquidacion(r), "primary"]]);
  const res = () => {
    const c = {ENTREGADO:0, DEVUELTO:0, FALTANTE:0, SIGUE:0};
    $("ltBody").querySelectorAll("select[data-guia]").forEach(s => { c[s.value]++; $("ltBody").querySelector(`select[data-mot="${CSS.escape(s.dataset.guia)}"]`).hidden = s.value !== "DEVUELTO"; });
    $("lqRes").textContent = `Entregados ${c.ENTREGADO} · Devoluciones ${c.DEVUELTO} · Faltantes ${c.FALTANTE} · Siguen con él ${c.SIGUE} · Devueltos hoy (escaneados) ${x.devueltosDia.length}`;
  };
  $("ltBody").querySelectorAll("select[data-guia]").forEach(s => s.onchange = res);
  $("lqTodos").onclick = () => { $("ltBody").querySelectorAll("select[data-guia]").forEach(s => { s.value = "ENTREGADO"; }); res(); };
  $("ltBody").querySelectorAll("select[data-mot]").forEach(s => s.onclick = e => e.stopPropagation());
  // v2.63: buscar y marcar por escáner o escribiendo la guía (completa o sus últimos 4+ números), sin buscar uno por uno.
  const guias = x.enRuta.map(p => p.guia);
  $("lqComo").onchange = () => { $("lqComoMotL").hidden = $("lqComo").value !== "DEVUELTO"; };
  $("lqComo").onchange();
  const marcar = texto => {
    const t = String(texto || "").toUpperCase().replace(/[^A-Z0-9-]/g, "");
    if(t.length < 4) return {tipo: "mal", txt: "Escribe la guía o al menos sus últimos 4 números."};
    const g = normGuia(t);
    let cands = g && guias.includes(g) ? [g] : guias.filter(x => x.endsWith(t));
    if(!cands.length) return {tipo: "mal", txt: `${t} no está en la liquidación de ${r.nombre}.`};
    if(cands.length > 1) return {tipo: "mal", txt: `Hay ${cands.length} guías que terminan en ${t}: escribe más números.`};
    const gu = cands[0], s = $("ltBody").querySelector(`select[data-guia="${CSS.escape(gu)}"]`), como = $("lqComo").value;
    s.value = como;
    if(como === "DEVUELTO") $("ltBody").querySelector(`select[data-mot="${CSS.escape(gu)}"]`).value = $("lqComoMot").value;
    res();
    const li = $("ltBody").querySelector(`li[data-lq="${CSS.escape(gu)}"]`);
    li.classList.remove("lqHit"); void li.offsetWidth; li.classList.add("lqHit");
    if(!$("dlgScan").open) li.scrollIntoView({block: "nearest"});
    const nom = {DEVUELTO: "Devolución · " + $("lqComoMot").value, FALTANTE: "Faltante", SIGUE: "Sigue con él", ENTREGADO: "Entregado"}[como];
    $("lqMsg").textContent = `${gu}: ${nom}.`;
    return {tipo: "ok", txt: nom};
  };
  const usarGuia = () => { const r2 = marcar($("lqGuia").value); $("lqMsg").textContent = r2.tipo === "ok" ? $("lqMsg").textContent : r2.txt; if(r2.tipo === "ok") $("lqGuia").value = ""; pitar(r2.tipo); $("lqGuia").focus(); };
  $("lqMarcar").onclick = usarGuia;
  $("lqGuia").addEventListener("keydown", e => { if(e.key === "Enter"){ e.preventDefault(); usarGuia(); } });
  $("lqScan").onclick = () => abrirEscaner({titulo: "Marcar en la liquidación", alLeer: async g => marcar(g),
    objetivo: () => `${r.nombre} · marcar como ${$("lqComo").selectedOptions[0].textContent}${$("lqComo").value === "DEVUELTO" ? " (" + $("lqComoMot").value + ")" : ""}`,
    contador: () => "marcadas en esta pasada"});
  res();
};
// v2.62: motivos de devolución (los mismos de «Motivo de la devolución»), con el elegido marcado.
function motivosHtml(sel){
  const ms = [...$("devMotivo").options].map(o => o.value || o.textContent);
  if(sel && !ms.includes(sel)) ms.unshift(sel);
  return ms.map(m => `<option${m === sel ? " selected" : ""}>${esc(m)}</option>`).join("");
}
async function confirmarLiquidacion(r){
  const sel = [...$("ltBody").querySelectorAll("select[data-guia]")];
  const falt = sel.filter(s => s.value === "FALTANTE").length, devs = sel.filter(s => s.value === "DEVUELTO").length;
  if(falt && !await confirmar("Faltantes", `Vas a marcar ${falt} paquete(s) como faltantes de ${r.nombre}. Queda registrado con tu nombre y la hora.`, "Marcar y cerrar", true)) return;
  if(devs && !await confirmar("Devoluciones", `${devs} paquete(s) quedan como devueltos por ${r.nombre} y pasan a «devueltos en bodega». Confirma que están físicamente en la bodega.`, "Sí, están en bodega")) return;
  let ent = 0, fal = 0, dev = 0;
  sel.forEach(s => {
    const p = paq(s.dataset.guia); if(!p || p.estado !== "RUTA" || p.rid !== r.rid) return;   // cambió mientras tanto (otro celular)
    if(s.value === "ENTREGADO"){ registrar("ENTREGADO", p.guia, {rid: r.rid}); ent++; }
    else if(s.value === "DEVUELTO"){ const m = $("ltBody").querySelector(`select[data-mot="${CSS.escape(p.guia)}"]`); registrar("DEVUELTO", p.guia, {rid: r.rid, motivo: (m && m.value) || "Otro", liq: true}); dev++; }
    else if(s.value === "FALTANTE"){ registrar("FALTANTE", p.guia, {rid: r.rid}); fal++; }
  });
  // v2.96: al cerrar la liquidación se le desmarcan todas las zonas (la próxima salida se le eligen de nuevo). No toca
  // paquetes: lo que «sigue con él» conserva su zona y su salida. Se sincroniza al otro celular (REP_ZONAS).
  const zs = zonasDeRep(r.rid);
  if(zs.length){
    registrar("REP_ZONAS", null, {rid: r.rid, zids: [], motivo: "Cierre de liquidación"});
    if(prefs.zonaSin && prefs.zonaSin[r.rid]){ prefs.zonaSin = {...prefs.zonaSin, [r.rid]: ""}; savePrefs(); }
  }
  $("dlgLista").close(); pintarTodo();
  if(typeof programarLiq === "function") programarLiq(r.rid);   // v3.07: el repartidor lo ve en «Mis pagos»
  toast(`Liquidación de ${r.nombre}: ${ent} entregados` + (dev ? `, ${dev} devoluciones` : "") + (fal ? `, ${fal} faltantes` : "") + "." +
    (zs.length ? ` Zonas desmarcadas (${zs.map(z => z.nombre).join(", ")}).` : ""));
}

/* ===== v2.63: devolver al proveedor =====
   Los devueltos en bodega se le entregan a su proveedor (Daniel, Javier…): se escanean uno por uno (solo devueltos) y
   pasan a «Devuelto al proveedor» (evento RETORNO {prov, acta, motivo}); el contador de devueltos baja. Al terminar
   sale el acta (número AD-…, lista, totales por empresa, firmas) para WhatsApp, PDF y Excel. Nada se borra. */
let RET = null;
const devueltosDeProv = prov => paquetes(p => esDevuelto(p) && provDe(p) === prov);
function numActa(prov, pre){
  const a = new Date(), ini = String(prov || "P").split(/\s+/).map(w => w[0] || "").join("").slice(0, 3).toUpperCase();
  return `${pre || "AD"}-${String(a.getFullYear()).slice(2)}${pad2(a.getMonth()+1)}${pad2(a.getDate())}-${pad2(a.getHours())}${pad2(a.getMinutes())}-${ini}`;
}
$("devProvBtn").onclick = async () => {
  const devs = paquetes(esDevuelto);
  if(!devs.length){ toast("No hay devueltos en bodega para entregar al proveedor."); return; }
  const cp = conteoProv(devs);
  const v = await pedir({title: "Devolver al proveedor", msg: "Elige a quién le entregas los devueltos. Después escanea cada paquete que le entregas: solo se aceptan paquetes que están en «devueltos en bodega».",
    fields: [{id: "prov", label: "Proveedor", type: "select", options: [...cp.map(([pv, n]) => [pv, `${pv || "Sin proveedor"} · ${n} devuelto(s)`]), ...proveedores().filter(pv => !cp.some(([x]) => x === pv)).map(pv => [pv, pv + " · 0 devueltos"])]},
      {id: "provN", label: "Si no tiene proveedor, nombre de quien recibe", type: "text", max: 30},
      {id: "todos", label: "Sin escanear otra vez: entregar de una vez los devueltos que ya escaneé (se pueden quitar de la lista, a mano o escaneándolos)", type: "check", value: !!prefs.retTodos}],
    yes: "Continuar", check: v => !v.prov && !v.provN.trim() ? "Escribe el nombre de quien recibe." : ""});
  if(!v) return;
  const prov = (v.prov || v.provN.trim()).slice(0, 30);
  prefs.retTodos = !!v.todos; savePrefs();
  if(v.todos){ retornarVarios(prov, !v.prov); return; }
  RET = {prov, acta: numActa(prov), sinProv: !v.prov};
  abrirEscaner({titulo: "Devolver a " + prov, alLeer: retornarGuia,
    objetivo: () => RET ? `Para: ${RET.prov} · acta ${RET.acta} · le quedan ${devueltosDeProv(RET.sinProv ? "" : RET.prov).length} devuelto(s) en bodega` : "",
    contador: () => "entregados al proveedor",
    alCerrar: () => { const a = RET && RET.acta; RET = null; pintarTodo(); if(a && datosActa(a).ps.length) verActa(a); }});
};
async function retornarGuia(g){
  if(!RET) return {tipo: "mal", txt: "Elige primero el proveedor."};
  const p = paq(g);
  if(!p) return {tipo: "mal", txt: "No hay registro de esa guía en la bodega."};
  if(p.estado === "RETORNADO") return {tipo: "rep", txt: `Ya se entregó a ${p.retProv || "su proveedor"} el ${fechaHora(p.retAt)}${p.retActa ? " (acta " + p.retActa + ")" : ""}`};
  if(!esDevuelto(p)) return {tipo: "mal", txt: `No está en devueltos (${(ESTADOS[p.estado] || p.estado || "sin estado").toLowerCase()}${p.estado === "RUTA" ? " con " + repNombre(p.rid) : ""}): no se entrega.`};
  const pv = provDe(p);
  if(pv && pv !== RET.prov && !await preguntarEnEscaner(`${g} es de ${pv}, no de ${RET.prov}. ¿Entregársela igual a ${RET.prov}?`, "Entregar a " + RET.prov))
    return {tipo: "mal", txt: "Omitida: es de " + pv};
  const e = registrar("RETORNO", g, {prov: RET.prov, acta: RET.acta, motivo: p.motivo || "", rid: p.ultRid || ""});
  return {tipo: "ok", txt: `Entregada a ${RET.prov}` + (p.emp ? " · " + p.emp : "") + (p.motivo ? " · " + p.motivo : ""), evs: [e.id]};
}
/* v2.87: entregar al proveedor los devueltos que ya se escanearon al volver a la bodega, sin escanearlos otra vez.
   Lista de los devueltos del proveedor (todos marcados; se desmarca lo que no se entrega) → confirmar → un RETORNO por
   paquete con la misma acta, igual que al escanear (se sincroniza igual; el acta y el historial no cambian).
   v3.19: «Escanear para quitar» desmarca de la lista el paquete leído (se queda en bodega). No registra ningún
   movimiento: solo cambia lo marcado antes de generar el acta. */
function retornarVarios(prov, sinProv){
  const ps = devueltosDeProv(sinProv ? "" : prov).sort((a, b) => String(a.devAt || "").localeCompare(String(b.devAt || "")));
  if(!ps.length){ toast(`${prov} no tiene devueltos en bodega.`); return; }
  const acta = numActa(prov);
  mostrarListado("Devolver a " + prov,
    `<p class="hint">Devueltos en bodega de <b>${esc(sinProv ? "sin proveedor" : prov)}</b>. Quedan marcados todos: desmarca los que no le entregas, o escanéalos con «Escanear para quitar». Se registran como entregados al proveedor con el acta <b>${esc(acta)}</b>, sin escanearlos otra vez.</p>
     <button type="button" class="rvScan" id="rvScan">Escanear para quitar</button>
     <div class="row"><button type="button" class="small" id="rvTodos">Marcar todos</button><button type="button" class="small" id="rvNinguno">Desmarcar todos</button></div>
     <ul class="lista" id="rvLista">${ps.map(p => `<li class="paq"><label class="chk rvChk"><input type="checkbox" data-rv="${esc(p.guia)}" checked> <span><b>${esc(p.guia)}</b> ${p.emp ? `<span class="chip">${esc(p.emp)}</span>` : ""}<span class="hint"> · devuelto ${esc(fechaHora(p.devAt))}${p.motivo ? " · " + esc(p.motivo) : ""}</span></span></label></li>`).join("")}</ul>
     <p class="hint" id="rvN" role="status"></p>`,
    [["Cancelar", () => $("dlgLista").close()], ["Entregar", () => confirmarVarios(), "primary"]]);
  const chks = () => [...$("ltBody").querySelectorAll("input[data-rv]")];
  const btn = [...$("ltActs").children].pop(); btn.id = "rvOk";
  const cuenta = () => { const n = chks().filter(c => c.checked).length; const f = ps.length - n;
    chks().forEach(c => c.closest("li").classList.toggle("rvFuera", !c.checked));
    $("rvN").textContent = `${n} de ${ps.length} marcado(s)` + (f ? ` · ${f} se queda(n) en bodega` : ""); btn.textContent = `Entregar ${n} a ${prov}`; btn.disabled = !n; };
  chks().forEach(c => c.onchange = cuenta);
  $("rvScan").onclick = () => abrirEscaner({titulo: "Quitar de la devolución", alLeer: quitarLeida,
    objetivo: () => `Escanea lo que NO se le entrega a ${prov} · quedan ${chks().filter(c => c.checked).length} de ${ps.length} para el acta ${acta}`,
    contador: () => "quitados de la devolución"});
  async function quitarLeida(g){
    const c = chks().find(x => x.dataset.rv === g), p = paq(g);
    if(!c){
      if(!p) return {tipo: "mal", txt: "No hay registro de esa guía en la bodega."};
      if(p.estado === "RETORNADO") return {tipo: "mal", txt: `Ya se había entregado a ${p.retProv || "su proveedor"}${p.retActa ? " (acta " + p.retActa + ")" : ""}: no está en esta lista.`};
      return {tipo: "mal", txt: "No está en esta lista" + (esDevuelto(p) ? `: es de ${provDe(p) || "un cargue sin proveedor"}.` : ` (${(ESTADOS[p.estado] || p.estado || "sin estado").toLowerCase()}${p.estado === "RUTA" ? " con " + repNombre(p.rid) : ""}).`)};
    }
    if(!c.checked) return {tipo: "rep", txt: "Ya estaba quitado: se queda en bodega."};
    c.checked = false; cuenta();
    return {tipo: "ok", txt: "Quitado: se queda en bodega" + (p && p.emp ? " · " + p.emp : "") + (p && p.motivo ? " · " + p.motivo : ""), undo: () => { c.checked = true; cuenta(); }};
  }
  $("rvTodos").onclick = () => { chks().forEach(c => c.checked = true); cuenta(); };
  $("rvNinguno").onclick = () => { chks().forEach(c => c.checked = false); cuenta(); };
  cuenta();
  async function confirmarVarios(){
    const gs = chks().filter(c => c.checked).map(c => c.dataset.rv);
    if(!gs.length) return;
    if(!await confirmar("Devolver al proveedor", `Vas a registrar ${gs.length} paquete(s) como entregados a ${prov} (acta ${acta}).${gs.length < ps.length ? ` ${ps.length - gs.length} se queda(n) en bodega.` : ""} Confirma que se los estás entregando físicamente.`, "Sí, se los entrego")) return;
    let n = 0;
    for(const g of gs){
      const p = paq(g); if(!p || !esDevuelto(p)) continue;   // cambió mientras tanto (otro celular)
      registrar("RETORNO", g, {prov, acta, motivo: p.motivo || "", rid: p.ultRid || ""}); n++;
    }
    if($("dlgLista").open) $("dlgLista").close();
    pintarTodo();
    toast(`${n} paquete(s) entregados a ${prov} · acta ${acta}.`);
    if(n) verActa(acta);
  }
}
// Acta: sale de los eventos RETORNO vigentes (sin los deshechos) con ese número, así se puede volver a abrir.
function datosActa(acta){
  const filas = [];
  for(const p of PAQ.values()){ const e = p.evs.find(x => x.tipo === "RETORNO" && (x.d || {}).acta === acta); if(e) filas.push({p, e}); }
  filas.sort((a, b) => String(a.e.at).localeCompare(String(b.e.at)));
  const ps = filas.map(f => f.p), e0 = filas[0] && filas[0].e;
  return {acta, filas, ps, prov: e0 ? e0.d.prov : "", fecha: e0 ? fechaHora(e0.at) : "", por: e0 ? e0.por : USER.name, emp: conteoEmp(ps), fz: !!(e0 && e0.d.fz)};
}
function htmlActa(d){
  const caja = (n, t, cls) => `<div class="plBox ${cls || ""}"><b>${n}</b><span>${esc(t)}</span></div>`;
  const filas = d.filas.map(({p, e}, i) => `<tr><td class="c">${i + 1}</td><td class="g">${esc(p.guia)}</td><td>${esc(p.emp || "")}</td><td>${esc(e.d.motivo || "")}</td>${d.fz ? "" : `<td>${esc(e.d.rid ? repNombre(e.d.rid) : "")}</td>`}<td class="c"><span class="plChk"></span></td></tr>`).join("");
  return `<div class="pl" id="planilla">
    <header class="plHead"><div><div class="plMarca">${marcaSvg()}</div><h1>${d.fz ? "Acta de devolución · fuera de zona" : "Acta de devolución al proveedor"}</h1></div>
      <div class="plNum"><span>N.º</span><b>${esc(d.acta)}</b><span>${esc(d.fecha)}</span></div></header>
    <section class="plInfo">
      <div><span>Proveedor</span><b>${esc(d.prov)}</b></div>
      <div><span>Entregó (bodega)</span><b>${esc(d.por)}</b></div>
      <div><span>Fecha y hora</span><b>${esc(d.fecha)}</b></div>
      <div><span>Paquetes</span><b>${d.ps.length}</b></div>
    </section>
    <section class="plRes">${caja(d.ps.length, "paquetes devueltos", "tot")}${d.emp.map(([e, n]) => caja(n, e || "Sin empresa", "em-" + (e || "x").toLowerCase())).join("")}</section>
    <table class="plTb"><thead><tr><th class="c">#</th><th>Guía</th><th>Empresa</th><th>Motivo</th>${d.fz ? "" : "<th>Devolvió</th>"}<th class="c">✓</th></tr></thead>
      <tbody>${filas || `<tr><td colspan="${d.fz ? 5 : 6}" class="plVacio">Sin paquetes en esta acta.</td></tr>`}</tbody></table>
    <section class="plFirmas">
      <div><span>Entregó (bodega)</span><div class="plLinea"></div><small>Nombre: ${esc(d.por)}</small><small>Firma</small></div>
      <div><span>Recibí conforme (proveedor)</span><div class="plLinea"></div><small>Nombre: ${esc(d.prov)} · C.C. ______________</small><small>Firma</small></div>
    </section>
    <p class="plPie">${marcaPie()}Recibo los paquetes relacionados, devueltos ${d.fz ? "por estar fuera de la zona de entrega (no se despacharon)" : "por no poderse entregar"}. Documento de control interno · ${MARCA.nombre} · ${esc(d.fecha)}</p>
  </div>`;
}
const textoActa = d => `${MARCA.nombre} · Acta de devolución ${d.fz ? "(fuera de zona) " : "al proveedor "}${d.acta}\nProveedor: ${d.prov} · ${d.fecha}\nPaquetes: ${d.ps.length}` +
  (d.emp.length ? ` (${d.emp.map(([e, n]) => (e || "Sin empresa") + " " + n).join(", ")})` : "") + "\n" +
  d.filas.map(({p, e}, i) => `${i + 1}. ${p.guia}${p.emp ? " · " + p.emp : ""}${e.d.motivo ? " · " + e.d.motivo : ""}`).join("\n");
function excelActa(d){
  descargarXlsx([{nombre: "Acta " + d.acta, anchos: [6, 22, 12, 26, 18, 16], filas: [
    [{v: "Acta de devolución al proveedor " + d.acta, b: true}], ["Proveedor", d.prov], ["Entregó (bodega)", d.por], ["Fecha", d.fecha], [],
    ["#", "Guía", "Empresa", "Motivo de la devolución", "Lo devolvió", "Volvió a bodega"],
    ...d.filas.map(({p, e}, i) => [i + 1, p.guia, p.emp || "", e.d.motivo || "", e.d.rid ? repNombre(e.d.rid) : "", fechaHora(p.devAt || p.recibido)]),
    [], [{v: "Total", b: true}, {v: d.ps.length, b: true}], ...d.emp.map(([e, n]) => [e || "Sin empresa", n])]}],
    `acta-devolucion-${nombreArchivo(d.prov, "proveedor")}-${nombreArchivo(d.acta, "acta")}.xlsx`);
}
async function compartirActa(d){
  const texto = textoActa(d);
  try{
    if(navigator.share){ await navigator.share({title: "Acta de devolución " + d.acta, text: texto}); return; }
    window.open("https://wa.me/?text=" + encodeURIComponent(texto), "_blank", "noopener");
  }catch(e){ if(e && e.name === "AbortError") return; toast("No se pudo compartir: " + (e.message || e)); }
}
function verActa(acta){
  const d = datosActa(acta);
  mostrarListado("Acta · " + d.prov, htmlActa(d),
    [["Compartir (WhatsApp)", () => compartirActa(d), "primary"],
     ["Imprimir / PDF", () => window.print()],
     ["Copiar texto", async () => { try{ await navigator.clipboard.writeText(textoActa(d)); toast("Acta copiada."); }catch(e){ toast("No se pudo copiar."); } }],
     ["Excel", () => excelActa(d)]]);
  $("dlgLista").classList.add("conPlanilla");
  $("dlgLista").addEventListener("close", () => $("dlgLista").classList.remove("conPlanilla"), {once: true});
}
// Actas de los últimos 60 días (de los eventos que hay en este celular), la más reciente primero.
$("devActas").onclick = () => {
  const m = new Map(), desde = new Date(Date.now() - 60 * 864e5).toISOString();
  for(const p of PAQ.values()) for(const e of p.evs) if(e.tipo === "RETORNO" && e.at >= desde){
    const a = (e.d || {}).acta || "sin número"; const o = m.get(a) || {acta: a, prov: e.d.prov || "", at: e.at, n: 0}; o.n++; if(e.at < o.at) o.at = e.at; m.set(a, o);
  }
  const l = [...m.values()].sort((a, b) => b.at.localeCompare(a.at));
  mostrarListado("Actas de devolución", l.length
    ? `<ul class="lista">${l.map(o => `<li class="paq" data-acta="${esc(o.acta)}"><div><b>${esc(o.acta)}</b> <span class="chip prov">${esc(o.prov)}</span></div><div class="hint">${o.n} paquete(s) · ${esc(fechaHora(o.at))}</div></li>`).join("")}</ul>`
    : `<p class="hint">Todavía no hay actas de devolución.</p>`);
  $("ltBody").querySelectorAll("li[data-acta]").forEach(li => li.onclick = () => verActa(li.dataset.acta));
};
function pintarDevProv(){
  const n = paquetes(esDevuelto).length;
  $("devProvN").textContent = n; $("devProvN").hidden = !n;
  const f = paquetes(fueraDeZona).length;
  $("devFueraN").textContent = f; $("devFueraN").hidden = !f;
}

/* ===== v2.95: devolver al proveedor los paquetes fuera de zona =====
   Paquetes en bodega que nunca se despacharon y cuya calle/carrera no cae en ninguna zona activa (no son de ninguna
   ruta). Se le devuelven a su proveedor con un acta aparte (AF-…), motivo «Fuera de zona (Calle · Carrera)». Mismo
   evento RETORNO {prov, acta, motivo, rid:"", fz:true}: sincroniza igual, sale de «en bodega», queda en el histórico y
   en «Actas de devolución». Los que no tienen calle ni carrera (sin datos) no cuentan: van con la zona del repartidor. */
const ubicTxtFz = p => [p.cl != null ? "Calle " + txtVia(p.cl) : "", p.kr != null ? "Carrera " + txtViaKr(p.kr) : ""].filter(Boolean).join(" · ");
const fueraDeZona = p => enBodegaNuevo(p) && (p.cl != null || p.kr != null) && !p.zidManual && zonasActivas().length > 0 && !zonaDe(p)
  && !p.evs.some(e => e.tipo === "ASIGNADO");
$("devFueraBtn").onclick = async () => {
  const fz = paquetes(fueraDeZona);
  if(!fz.length){ toast("No hay paquetes fuera de zona en bodega (con dirección fuera de todas las zonas y sin despachar)."); return; }
  const cp = conteoProv(fz);
  const v = await pedir({title: "Devolver fuera de zona", msg: `Hay ${fz.length} paquete(s) en bodega con dirección fuera de todas las zonas y que nunca se despacharon. Elige a quién se los entregas: salen en una lista (todos marcados) y se registran con un acta aparte.`,
    fields: [{id: "prov", label: "Proveedor", type: "select", options: cp.map(([pv, n]) => [pv, `${pv || "Sin proveedor"} · ${n} fuera de zona`])},
      {id: "provN", label: "Si no tiene proveedor, nombre de quien recibe", type: "text", max: 30}],
    yes: "Continuar", check: v => !v.prov && !v.provN.trim() ? "Escribe el nombre de quien recibe." : ""});
  if(!v) return;
  devolverFueraZona((v.prov || v.provN.trim()).slice(0, 30), v.prov);
};
function devolverFueraZona(prov, provFiltro){
  const ps = paquetes(p => fueraDeZona(p) && provDe(p) === (provFiltro || "")).sort((a, b) => (a.cl ?? 999) - (b.cl ?? 999) || (a.kr ?? 999) - (b.kr ?? 999));
  if(!ps.length){ toast("Ese proveedor no tiene paquetes fuera de zona."); return; }
  const acta = numActa(prov, "AF");
  mostrarListado("Fuera de zona · " + prov,
    `<p class="hint">En bodega, sin despachar y con dirección fuera de todas las zonas. Quedan marcados todos: desmarca los que no le entregas a <b>${esc(prov)}</b>. Acta <b>${esc(acta)}</b>.</p>
     <div class="row"><button type="button" class="small" id="fzTodos">Marcar todos</button><button type="button" class="small" id="fzNinguno">Desmarcar todos</button></div>
     <ul class="lista" id="fzLista">${ps.map(p => `<li class="paq"><label class="chk rvChk"><input type="checkbox" data-fz="${esc(p.guia)}" checked> <span><b>${esc(p.guia)}</b> ${p.emp ? `<span class="chip">${esc(p.emp)}</span>` : ""}<span class="hint"> · ${esc(ubicTxtFz(p))} · recibido ${esc(fechaHora(p.recibido))}</span></span></label></li>`).join("")}</ul>
     <p class="hint" id="fzN" role="status"></p>`,
    [["Cancelar", () => $("dlgLista").close()], ["Entregar", () => confirmarFz(), "primary"]]);
  const chks = () => [...$("ltBody").querySelectorAll("input[data-fz]")];
  const btn = [...$("ltActs").children].pop(); btn.id = "fzOk";
  const cuenta = () => { const n = chks().filter(c => c.checked).length; $("fzN").textContent = `${n} de ${ps.length} marcado(s)`; btn.textContent = `Entregar ${n} a ${prov}`; btn.disabled = !n; };
  chks().forEach(c => c.onchange = cuenta);
  $("fzTodos").onclick = () => { chks().forEach(c => c.checked = true); cuenta(); };
  $("fzNinguno").onclick = () => { chks().forEach(c => c.checked = false); cuenta(); };
  cuenta();
  async function confirmarFz(){
    const gs = chks().filter(c => c.checked).map(c => c.dataset.fz);
    if(!gs.length) return;
    if(!await confirmar("Devolver fuera de zona", `Vas a registrar ${gs.length} paquete(s) fuera de zona como entregados a ${prov} (acta ${acta}). Confirma que se los estás entregando físicamente.`, "Sí, se los entrego")) return;
    let n = 0;
    for(const g of gs){
      const p = paq(g); if(!p || !fueraDeZona(p)) continue;   // cambió mientras tanto (otro celular lo despachó o le puso zona)
      registrar("RETORNO", g, {prov, acta, motivo: "Fuera de zona" + (ubicTxtFz(p) ? " (" + ubicTxtFz(p) + ")" : ""), rid: "", fz: true}); n++;
    }
    if($("dlgLista").open) $("dlgLista").close();
    pintarTodo();
    toast(`${n} paquete(s) fuera de zona entregados a ${prov} · acta ${acta}.`);
    if(n) verActa(acta);
  }
}

/* ===== v2.65: historial de devoluciones (para reclamos) =====
   Cada devolución registrada (escaneada, en la liquidación o después de liquidar) con fecha y hora, guía, empresa,
   proveedor, repartidor, motivo, quién la registró y dónde está hoy el paquete. Filtros por fechas, repartidor,
   motivo, proveedor y guía; exporta a Excel y se imprime (v3.27). Usa lo que tiene este celular (últimos 30 días); para más atrás,
   Consultar → «Excel por fechas» (nube). Las devoluciones deshechas no salen. */
function devolucionesHist(f){
  const de = f.de ? new Date(f.de + "T00:00:00").toISOString() : "", a = f.a ? (() => { const d = new Date(f.a + "T00:00:00"); d.setDate(d.getDate() + 1); return d.toISOString(); })() : "";
  const g = (f.g || "").toUpperCase().replace(/[^A-Z0-9-]/g, "");
  const out = [];
  for(const p of PAQ.values()) for(const e of p.evs){
    if(e.tipo !== "DEVUELTO") continue;
    const d = e.d || {};
    if(de && e.at < de || a && e.at >= a) continue;
    if(f.rid && d.rid !== f.rid) continue;
    if(f.mot && (d.motivo || "Sin motivo") !== f.mot) continue;
    if(f.prov && provDe(p) !== f.prov) continue;
    if(g && !p.guia.includes(g)) continue;
    out.push({p, e});
  }
  return out.sort((x, y) => String(y.e.at).localeCompare(String(x.e.at)));
}
function dondeEsta(p){
  if(p.estado === "RETORNADO") return `Entregado al proveedor ${p.retProv || ""}${p.retActa ? " (acta " + p.retActa + ")" : ""} · ${fechaHora(p.retAt)}`;
  if(p.estado === "BODEGA") return p.esDev ? "En bodega (devuelto)" : "En bodega";
  if(p.estado === "RUTA") return "En ruta con " + repNombre(p.rid) + " desde " + fechaHora(p.asignado);
  return (ESTADOS[p.estado] || p.estado || "—") + (p.cerrado ? " · " + fechaHora(p.cerrado) : "");
}
function filtrosHist(){
  const v = id => ($(id) || {}).value || "";
  return {de: v("hdDe"), a: v("hdA"), rid: v("hdRep"), mot: v("hdMot"), prov: v("hdProv"), g: v("hdGuia")};
}
function pintarHist(){
  const l = devolucionesHist(filtrosHist());
  $("hdN").textContent = `${l.length} devolución(es)` + (l.length ? " · " + txtEmp(l.map(x => x.p)) : "");
  pintarLista($("hdLista"), l.map(({p, e}) => liPaq(p, `<b>Devuelto ${esc(fechaHora(e.at))}</b><br>${esc((e.d || {}).motivo || "Sin motivo")} · repartidor ${esc(repNombre((e.d || {}).rid))} · registró ${esc(e.por || "—")}${e.d && e.d.liq ? " (en la liquidación)" : ""}<br>Hoy: ${esc(dondeEsta(p))}`)), 50, "No hay devoluciones con esos filtros.");
}
$("devHist").onclick = () => { HD_ANEX = []; HD_FUERA = new Set(); abrirHist(); };
// f: filtros con los que se abre (al volver de la vista para imprimir se conservan los que había).
function abrirHist(f){
  $("dlgLista").classList.remove("conPlanilla");
  const d = hoy(), d7 = diaDe(new Date(Date.now() - 6 * 864e5).toISOString());
  const reps = [...REPS.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const todos = devolucionesHist({});
  const mots = [...new Set(todos.map(x => (x.e.d || {}).motivo || "Sin motivo"))].sort((a, b) => a.localeCompare(b, "es"));
  const provs = [...new Set(todos.map(x => provDe(x.p)).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  const op = (v, t) => `<option value="${esc(v)}">${esc(t)}</option>`;
  mostrarListado("Historial de devoluciones",
    `<p class="hint">Cada devolución con su motivo, repartidor, quién la registró y dónde está hoy el paquete. Este celular guarda los últimos 30 días; para más atrás usa Consultar → «Excel por fechas».</p>
    <div class="hdFiltros">
      <label>Desde<input type="date" id="hdDe" value="${d7}"></label>
      <label>Hasta<input type="date" id="hdA" value="${d}"></label>
      <label>Repartidor<select id="hdRep">${op("", "Todos")}${reps.map(r => op(r.rid, r.nombre)).join("")}</select></label>
      <label>Motivo<select id="hdMot">${op("", "Todos")}${mots.map(m => op(m, m)).join("")}</select></label>
      <label>Proveedor<select id="hdProv">${op("", "Todos")}${provs.map(pv => op(pv, pv)).join("")}</select></label>
      <label>Guía<input id="hdGuia" placeholder="Guía o parte" autocomplete="off"></label>
    </div>
    <p class="hint" id="hdN" role="status"></p>
    <ul class="lista" id="hdLista"></ul>`,
    [["Imprimir / PDF", () => verHistDev(filtrosHist())], ["Excel", () => excelHist(filtrosHist())], ["Cerrar", () => $("dlgLista").close(), "primary"]]);
  $("ltActs").children[0].id = "hdImprimir";
  if(f) for(const [id, v] of [["hdDe", f.de], ["hdA", f.a], ["hdRep", f.rid], ["hdMot", f.mot], ["hdProv", f.prov], ["hdGuia", f.g]]) $(id).value = v || "";
  ["hdDe", "hdA", "hdRep", "hdMot", "hdProv"].forEach(id => $(id).onchange = pintarHist);
  $("hdGuia").oninput = pintarHist;
  pintarHist();
}
/* v3.27: el historial para imprimir o guardar en PDF, con los mismos filtros y todas las guías (la lista en pantalla
   muestra 50). Es un informe: no registra nada ni reemplaza el acta de «Devolver al proveedor».
   HD_ANEX: guías puntuales que se agregan a mano aunque no cumplan los filtros (o no tengan devolución). Van con su
   estado real y suman en el total de guías. La marca «Anexada» solo se ve en pantalla: no se imprime ni va en el Excel
   (la hoja puede ser para un tercero). Solo viven mientras el historial está abierto. */
let HD_ANEX = [];
/* v3.28: devoluciones (id del movimiento) que se quitan a mano de la hoja. Solo no se imprimen ni salen en su Excel: la
   devolución sigue registrada. Con guías quitadas o anexadas la hoja dice «guías seleccionadas», para que no parezca el
   total del periodo. */
let HD_FUERA = new Set();
function anexosHist(filas){
  const ya = new Set(filas.map(x => x.p.guia));
  return HD_ANEX.filter(g => !ya.has(g)).map(g => paq(g)).filter(Boolean)
    .map(p => ({p, e: p.evs.filter(v => v.tipo === "DEVUELTO").pop() || null}));
}
function dondeEstaHist(p){
  const e = ajusteDe(p); return e ? `Puesta en 0 (ajuste ${e.d.aj}) · ${fechaHora(e.at)}` : dondeEsta(p);
}
// Agrega una o varias guías (escritas, pegadas o con lector). Devuelve el texto con lo que pasó.
function anexarGuias(txt, f){
  const gs = guiasDeTexto(txt), lista = devolucionesHist(f), enLista = new Set(lista.filter(x => !HD_FUERA.has(x.e.id)).map(x => x.p.guia)), ok = [], ya = [], no = [];
  if(!gs.length) return {ok, txt: "Escribe la guía completa."};
  gs.forEach(g => { if(!paq(g)) no.push(g); else if(enLista.has(g) || HD_ANEX.includes(g)) ya.push(g);
    else {
      const fuera = lista.filter(x => x.p.guia === g);   // se había quitado: vuelve a su sitio, no como anexada
      if(fuera.length) fuera.forEach(x => HD_FUERA.delete(x.e.id)); else HD_ANEX.push(g);
      ok.push(g);
    } });
  return {ok, txt: [ok.length && `Anexada(s): ${ok.join(", ")}`, ya.length && `Ya estaba(n): ${ya.join(", ")}`, no.length && `Sin registro en la bodega: ${no.join(", ")}`].filter(Boolean).join(" · ")};
}
function datosHistDev(f){
  const todas = devolucionesHist(f), filas = todas.filter(x => !HD_FUERA.has(x.e.id)), anex = anexosHist(todas);
  const hoja = [...filas, ...anex];
  const cuenta = k => { const m = new Map(); hoja.forEach(x => { const v = k(x) || "—"; m.set(v, (m.get(v) || 0) + 1); }); return [...m].sort((a, b) => b[1] - a[1]); };
  return {f, todas, filas, anex, fuera: todas.length - filas.length, hoja, emp: conteoEmp(hoja.map(x => x.p)), porProv: cuenta(x => provDe(x.p)), porRep: cuenta(x => x.e ? repNombre((x.e.d || {}).rid) : "Sin repartidor"),
    porMot: cuenta(x => x.e ? (x.e.d || {}).motivo || "Sin motivo" : "Sin devolución registrada"), gen: fechaHora(new Date().toISOString()), quien: USER.name};
}
function htmlHistDev(d){
  const f = d.f, caja = (n, t, cls) => `<div class="plBox ${cls || ""}"><b>${n}</b><span>${esc(t)}</span></div>`;
  const lista = l => l.map(([k, n]) => `${esc(k)} ${n}`).join(" · ");
  const periodo = f.de && f.de === f.a ? fechaLarga(f.de) : `${f.de ? fechaLarga(f.de) : "Inicio"} – ${f.a ? fechaLarga(f.a) : "hoy"}`;
  // Si una anexada no cumple el filtro, la cabecera dice «Varios» (no afirma algo que la tabla contradice).
  const varios = (val, txt, k) => !val ? "Todos" : d.anex.some(x => k(x) !== val) ? "Varios" : txt;
  const conProv = !f.prov || d.anex.some(x => provDe(x.p) !== f.prov);
  const fila = ({p, e}, i, anexa) => { const v = (e && e.d) || {};
    return `<tr${anexa ? ' class="hdAnexa"' : ""}><td class="c">${i + 1}</td><td class="g">${esc(p.guia)}${anexa ? '<small class="hdMarca">Anexada</small>' : ""}<button type="button" class="hdQuitar" ${anexa ? "data-quitar" : "data-fuera"}="${esc(anexa ? p.guia : e.id)}" aria-label="Quitar ${esc(p.guia)} de la hoja">Quitar</button></td><td>${esc(p.emp || "")}</td>${conProv ? `<td>${esc(provDe(p))}</td>` : ""}<td class="hdFecha">${e ? esc(fechaHora(e.at)) : "—"}</td><td>${e ? `${esc(v.motivo || "Sin motivo")}<button type="button" class="hdQuitar hdCorr" data-corr="${esc(e.id)}" aria-label="Corregir el motivo de ${esc(p.guia)}">Corregir</button>` : "Sin devolución registrada"}</td><td>${e ? `${esc(repNombre(v.rid))}<br><small>Registró ${esc(e.por || "—")}</small>` : "—"}</td><td>${esc(dondeEstaHist(p))}</td><td class="c"><span class="plChk"></span></td></tr>`; };
  return `<div class="pl" id="planilla">
    <header class="plHead"><div><div class="plMarca">${marcaSvg()}</div><h1>Historial de devoluciones</h1></div>
      <div class="plNum"><span>Periodo</span><b>${esc(periodo)}</b><span>Generado ${esc(d.gen)}</span></div></header>
    <section class="plInfo">
      <div><span>Proveedor</span><b>${esc(varios(f.prov, f.prov, x => provDe(x.p)))}</b></div>
      <div><span>Repartidor</span><b>${esc(varios(f.rid, repNombre(f.rid), x => ((x.e || {}).d || {}).rid))}</b></div>
      <div><span>Motivo</span><b>${esc(varios(f.mot, f.mot, x => x.e ? (x.e.d || {}).motivo || "Sin motivo" : ""))}</b></div>
      <div><span>Generó</span><b>${esc(d.quien)}</b></div>
    </section>
    <section class="plRes">${caja(d.hoja.length, "guías", "tot")}${d.emp.map(([e, n]) => caja(n, e || "Sin empresa", "em-" + (e || "x").toLowerCase())).join("")}</section>
    ${d.hoja.length ? `<p class="liqNota">${!conProv ? "" : `Por proveedor: ${lista(d.porProv)} &nbsp;·&nbsp; `}Por repartidor: ${lista(d.porRep)} &nbsp;·&nbsp; Por motivo: ${lista(d.porMot)}</p>` : ""}
    <div class="tbScroll"><table class="plTb hdTabla"><thead><tr><th class="c">#</th><th>Guía</th><th>Empresa</th>${conProv ? "<th>Proveedor</th>" : ""}<th>Devuelto</th><th>Motivo</th><th>Repartidor</th><th>Dónde está hoy</th><th class="c">✓</th></tr></thead>
      <tbody>${d.filas.map((x, i) => fila(x, i)).join("")}${d.anex.map((x, i) => fila(x, d.filas.length + i, true)).join("")}</tbody></table></div>
    <section class="plFirmas">
      <div><span>Elaboró (bodega)</span><div class="plLinea"></div><small>Nombre: ${esc(d.quien)}</small><small>Firma</small></div>
      <div><span>Revisó / recibió</span><div class="plLinea"></div><small>Nombre: ______________________</small><small>Firma</small></div>
    </section>
    <p class="plPie">${marcaPie()}Devoluciones registradas en la bodega y dónde está hoy cada paquete.${d.anex.length || d.fuera ? " Relación de guías seleccionadas; puede no incluir todas las del periodo." : ""} Informe de control interno: no reemplaza el acta de devolución al proveedor · ${MARCA.nombre} · ${esc(d.gen)}</p>
  </div>`;
}
/* v3.28: corrige el motivo de una devolución ya registrada (ver motivosCorr en 02-datos.js). Queda quién y cuándo; no
   cambia estado, repartidor, fecha ni pagos. Las actas de entrega al proveedor ya hechas conservan el motivo que tenían. */
async function corregirMotivo(guia, id){
  const buscar = () => { const p = paq(guia); return p && p.evs.find(e => e.id === id); };
  const e = buscar(); if(!e) return "";
  const antes = (e.d || {}).motivo || "Sin motivo", ms = [...$("devMotivo").options].map(o => o.value);
  const otro = v => v.mot === "Otro" ? v.otro.trim() : "", nuevo = v => otro(v) || v.mot;
  const v = await pedir({title: "Corregir motivo", msg: `${guia} · hoy dice «${antes}». Se corrige en la app para todos los equipos y queda registrado con tu nombre.`,
    fields: [{id: "mot", label: "Motivo correcto", type: "select", options: ms, value: ms.includes(antes) ? antes : "Otro"},
      {id: "otro", label: "Si es «Otro», escríbelo (opcional, sin datos del cliente)", type: "text", max: 40}],
    yes: "Corregir", check: v => v.otro.trim() && v.mot !== "Otro" ? "Para usar el motivo escrito, elige «Otro» en la lista." : nuevo(v) === antes ? "Es el mismo motivo que ya tiene." : ""});
  if(!v || !buscar()) return "";
  const mot = nuevo(v);
  registrar("NOVEDAD", guia, {ref: id, mot, nota: `Motivo de la devolución corregido: «${antes}» → «${mot}»`});
  if(typeof programarLiq === "function" && e.d.rid) programarLiq(e.d.rid);   // «Mis pagos» muestra el motivo
  pintarTodo();
  return mot;
}
function verHistDev(f, aviso){
  const d = datosHistDev(f), cajas = [$("dlgLista"), $("ltBody")];
  mostrarListado("Historial de devoluciones",
    `<div class="hdFiltros haFiltros"><label>Anexar otra guía<input id="hdAnexTxt" placeholder="Una o varias guías" autocomplete="off" autocapitalize="characters"></label>
      <button type="button" class="small" id="hdAnexBtn">Anexar</button>
      ${d.fuera ? `<button type="button" class="small" id="hdRestaurar">Restaurar quitadas (${d.fuera})</button>` : ""}</div>
    <p class="hint haFiltros" id="hdAnexInfo" role="status">${esc(aviso || "")}</p>${htmlHistDev(d)}`,
    [["Imprimir / PDF", () => window.print(), "primary"], ["Excel", () => excelHist(f, d.anex, d.filas)], ["Volver a los filtros", () => abrirHist(f)]]);
  $("ltActs").children[0].disabled = !(d.filas.length + d.anex.length);
  const anexar = () => { const x = anexarGuias($("hdAnexTxt").value, f); if(x.ok.length) verHistDev(f, x.txt); else $("hdAnexInfo").textContent = x.txt; };
  $("hdAnexBtn").onclick = anexar;
  $("hdAnexTxt").onkeydown = ev => { if(ev.key === "Enter"){ ev.preventDefault(); anexar(); } };
  // Al quitar se queda en la misma parte de la lista.
  const quitar = txt => { const y = cajas.map(c => c.scrollTop); verHistDev(f, txt); cajas.forEach((c, i) => { c.scrollTop = y[i]; }); };
  $("ltBody").querySelectorAll("[data-quitar]").forEach(b => b.onclick = () => { HD_ANEX = HD_ANEX.filter(g => g !== b.dataset.quitar); quitar("Quitada: " + b.dataset.quitar); });
  $("ltBody").querySelectorAll("[data-fuera]").forEach(b => b.onclick = () => { HD_FUERA.add(b.dataset.fuera); quitar("Quitada de la hoja (la devolución sigue registrada)."); });
  $("ltBody").querySelectorAll("[data-corr]").forEach(b => b.onclick = async () => {
    const x = d.hoja.find(y => y.e && y.e.id === b.dataset.corr), mot = x && await corregirMotivo(x.p.guia, x.e.id); if(!mot) return;
    quitar(`${x.p.guia}: motivo corregido a «${mot}».` + (f.mot && f.mot !== mot ? ` Ya no sale con el filtro «${f.mot}».` : ""));
  });
  if($("hdRestaurar")) $("hdRestaurar").onclick = () => { d.todas.forEach(x => HD_FUERA.delete(x.e.id)); verHistDev(f, "Se restauraron las quitadas."); };
  $("dlgLista").classList.add("conPlanilla");
  $("dlgLista").addEventListener("close", () => $("dlgLista").classList.remove("conPlanilla"), {once: true});
}
function excelHist(f, anex, filas){
  const l = filas || devolucionesHist(f), an = anex || [];
  if(!l.length && !an.length){ toast("No hay devoluciones con esos filtros."); return; }
  descargarXlsx([{nombre: "Devoluciones", anchos: [16, 22, 10, 12, 20, 24, 14, 10, 40], filas: [
    ["Fecha y hora", "Guía", "Empresa", "Proveedor", "Repartidor", "Motivo", "Registró", "En liquidación", "Dónde está hoy"],
    ...l.map(({p, e}) => [fechaHora(e.at), p.guia, p.emp || "", provDe(p), repNombre((e.d || {}).rid), (e.d || {}).motivo || "Sin motivo", e.por || "", e.d && e.d.liq ? "Sí" : "", dondeEsta(p)]),
    ...an.map(({p, e}) => [e ? fechaHora(e.at) : "", p.guia, p.emp || "", provDe(p), e ? repNombre((e.d || {}).rid) : "", e ? (e.d || {}).motivo || "Sin motivo" : "Sin devolución registrada", e ? e.por || "" : "", e && e.d && e.d.liq ? "Sí" : "", dondeEstaHist(p)]),
    [], [{v: "Total", b: true}, {v: l.length + an.length, b: true}],
    an.length || filas && filas.length < devolucionesHist(f).length ? ["Nota", "Relación de guías seleccionadas; puede no incluir todas las del periodo."] :
    ["Filtros", `${f.de || "…"} a ${f.a || "…"}${f.rid ? " · " + repNombre(f.rid) : ""}${f.mot ? " · " + f.mot : ""}${f.prov ? " · " + f.prov : ""}${f.g ? " · guía " + f.g : ""}`]]}],
    `devoluciones-${f.de || "inicio"}-a-${f.a || hoy()}.xlsx`);
}
