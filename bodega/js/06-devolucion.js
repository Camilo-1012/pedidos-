/* Devoluciones y liquidación: el repartidor vuelve, se escanean los que no entregó (con motivo) y al cerrar se
   decide el resto: entregado, faltante o «sigue con él» (lo lleva otra vez mañana).
   Cuadre: asignados = entregados + devueltos + faltantes + siguen en ruta. */
"use strict";
function pintarDevolver(){
  const r = repActual();
  botonesReps($("devReps"), r && r.rid, elegirRep);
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
  const kd = $("devKpis").children[2];   // «devueltos hoy»
  if(kd){ kd.classList.add("link"); kd.setAttribute("role", "button"); kd.tabIndex = 0; kd.title = "Ver cuáles";
    kd.onclick = kd.onkeydown = ev => { if(ev.type === "keydown" && ev.key !== "Enter" && ev.key !== " ") return; $("hDevHoy").scrollIntoView({behavior: "smooth", block: "start"}); }; }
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
$("devCerrar").onclick = () => {
  const r = repActual(); if(!r) return;
  const x = delRepartidor(r.rid); if(!x.enRuta.length) return;
  mostrarListado("Liquidar a " + r.nombre,
    (VINC.has(r.rid)
      ? `<p class="hint">${esc(r.nombre)} usa la app: sus entregas ya llegaron solas. Estos paquetes no los reportó como entregados ni los devolvió: por defecto <b>siguen con él</b>. Cambia los que entregó sin marcar o los que no aparecen (faltante).</p>`
      : `<p class="hint">Estos paquetes no se devolvieron. Por defecto quedan como <b>entregados</b>. Cambia los que trajo de vuelta (devolución, con su motivo), los que no aparecen (faltante) o los que el repartidor sigue llevando.</p>`) + `
     <div class="row"><button type="button" class="small" id="lqTodos">Todos entregados</button></div>
     <ul class="lista">${x.enRuta.map(p => `<li class="paq"><div><b>${esc(p.guia)}</b> ${p.emp ? `<span class="chip">${esc(p.emp)}</span>` : ""}<div class="hint">Salió ${esc(fechaHora(p.asignado))}</div></div>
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
  $("dlgLista").close(); pintarTodo();
  toast(`Liquidación de ${r.nombre}: ${ent} entregados` + (dev ? `, ${dev} devoluciones` : "") + (fal ? `, ${fal} faltantes` : "") + ".");
}
