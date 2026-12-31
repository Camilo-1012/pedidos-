/* v3.30: GUÍAS DEVUELTAS de la quincena, una por una: qué guía es, de qué operador, por qué no se entregó y si era de
   otra zona. Antes la liquidación solo daba la cantidad y el motivo quedaba perdido entre todas las llevadas.
   Sale de las mismas filas que cuentan «Devolvió» (llevDet con cat «dev»), así que siempre cuadra con Pagos.
   Solo lectura, salvo «Corregir motivo» (corregirMotivo, v3.28). La dirección es solo calle y carrera (Ley 1581). */
"use strict";
/* ¿Era fuera de zona? Se compara la calle y la carrera del paquete con las zonas DE HOY y con la zona de esa salida.
   k: "si" (en ninguna zona, o lo dice el motivo) · "otra" (es de otra de nuestras zonas) · "duda" (el motivo dice fuera
   de zona y la dirección dice que no) · "no" · "sin" (sin dirección: no se puede saber). */
function validaZona(evs, zsal, motivo){
  const dice = /^fuera de zona/i.test(motivo || "");
  const u = evs.filter(e => e.tipo === "UBICACION").pop(), d = (u && u.d) || {}, sal = zsal && ZONAS.get(zsal);
  const cl = Number.isFinite(d.cl) ? d.cl : null, kr = Number.isFinite(d.kr) ? d.kr : null, mano = d.zid && !d.auto && ZONAS.get(d.zid);
  const dir = ubicTxtFz({cl, kr}), hay = zonasActivas().length > 0;
  // La zona de la salida primero: si dos zonas se cruzan, no se acusa de «otra zona» una dirección que sí es de la suya.
  const enSal = sal && sal.activa && (sal.cl.concat(sal.kr).some(v => v != null)) && cl != null && kr != null && dentro(cl, sal.cl) && dentro(kr, sal.kr);
  const z = mano || (enSal ? sal : zonaPorUbic(cl, kr));
  if(z){
    const de = z.nombre + (mano ? " (zona elegida a mano)" : ` (${dir})`);
    if(sal && z.zid !== sal.zid) return {k: dice ? "si" : "otra", txt: `Es de otra zona: ${de}; salió a ${sal.nombre}`};
    return dice ? {k: "duda", txt: `Revisar: el motivo dice fuera de zona, pero es de ${de}`} : {k: "no", txt: `No: es de ${de}`};
  }
  if(cl != null && kr != null && hay) return {k: "si", txt: `Sí: ${dir} no está en ninguna zona`};
  if(dice) return {k: "si", txt: "Sí, según el motivo" + (dir ? ` (${dir})` : " (sin dirección para comprobarlo)")};
  return {k: "sin", txt: !hay ? "No hay zonas creadas para comparar" : dir ? `Dirección incompleta (${dir}): no se puede saber` : "Sin dirección registrada: no se puede saber"};
}
// Una fila por devolución. evs = movimientos vigentes de la guía (del celular, o los que trajo la nube en x.evs).
function infoDev(rid, x){
  const p = PAQ.get(x.guia), evs = x.evs || (p && p.evs) || [], dia = diaDe(x.at);
  const i = evs.findIndex(e => e.tipo === "ASIGNADO" && e.d && e.d.rid === rid && e.at === x.at);
  let dv = null, ret = null, sal = i >= 0 ? evs[i].d : {};
  for(let k = i + 1; i >= 0 && k < evs.length; k++){   // mismo tramo que destinoSalida: hasta la siguiente salida
    const e = evs[k], d = e.d || {};
    if(e.tipo === "ASIGNADO"){ if(d.rid === rid && diaDe(e.at) === dia){ sal = d; continue; } break; }
    if(e.tipo === "DEVUELTO") dv = e; else if(e.tipo === "RETORNO") ret = e;
  }
  const d = (dv && dv.d) || {}, motivo = d.motivo || (ret && ret.d.motivo) || "Sin motivo", z = sal.zsal && ZONAS.get(sal.zsal);
  return {guia: x.guia, emp: x.emp || "", at: x.at, zona: z ? z.nombre : sal.zona || "", id: dv ? dv.id : "", motivo,
    volvio: (dv || ret || {}).at || "", por: (dv || ret || {}).por || "", como: d.nd ? "no se había descargado" : d.liq ? "al cerrar la liquidación" : "",
    val: validaZona(p && !evs.some(e => e.tipo === "UBICACION") ? p.evs : evs, sal.zsal, motivo), hoy: p ? dondeEstaHist(p) : "—", local: !!(p && dv)};
}
const devueltasDe = (rid, s) => s.llevDet.filter(x => x.cat === "dev").map(x => infoDev(rid, x));
const cuentaDev = (l, k) => { const m = new Map(); l.forEach(x => m.set(k(x), (m.get(k(x)) || 0) + 1)); return [...m].sort((a, b) => b[1] - a[1]).map(([v, n]) => `${v} ${n}`).join(" · "); };
const VAL_CORTO = {si: "fuera de zona", otra: "de otra zona", duda: "zona por revisar"};
// Resumen en una línea: motivos y cuántas eran de fuera.
function resumenDevs(l){
  const n = k => l.filter(x => x.val.k === k).length;
  return `Por motivo: ${cuentaDev(l, x => x.motivo)}. Zona: ` + [n("si") && `${n("si")} fuera de zona`, n("otra") && `${n("otra")} de otra zona nuestra`, n("no") && `${n("no")} de su zona`, n("duda") && `${n("duda")} por revisar`, n("sin") && `${n("sin")} sin poder comprobar`].filter(Boolean).join(" · ") + ".";
}
// Sección de la hoja de liquidación (pantalla, impresión y PDF).
function htmlDevs(l){
  if(!l.length) return "";
  return `<h2 class="liqTit" id="liqDevs">Guías devueltas (${l.length})</h2><p class="liqNota">${esc(resumenDevs(l))} No se pagan.</p>
    <div class="tbScroll dvScroll"><table class="plTb dvTabla"><thead><tr><th class="c">#</th><th>Guía y operador</th><th>Por qué volvió</th><th>¿Fuera de zona?</th><th>Salió</th><th>Dónde está hoy</th></tr></thead>
      <tbody>${l.map((x, i) => `<tr><td class="c">${i + 1}</td><td class="g">${esc(x.guia)}<br><span class="opNom em-${esc(x.emp.toLowerCase())}">${esc(nomOperador(x.emp))}</span></td><td><b>${esc(x.motivo)}</b><br>${esc(fechaHora(x.volvio))}${x.por ? " · " + esc(x.por) : ""}</td><td class="dv-${x.val.k}">${esc(x.val.txt)}</td><td>${esc(fechaHora(x.at))}${x.zona ? `<br>${esc(x.zona)}` : ""}</td><td>${esc(x.hoy)}</td></tr>`).join("")}</tbody></table></div>`;
}
const textoDevs = l => l.length ? `\nDevueltas (${l.length}):\n` + l.map(x => `• ${x.guia} · ${nomOperador(x.emp)} · ${x.motivo}${VAL_CORTO[x.val.k] && !/^fuera de zona/i.test(x.motivo) ? ` (${VAL_CORTO[x.val.k]})` : ""}`).join("\n") : "";
const CAB_DEV = ["Guía", "Operador", "Salió", "Zona de la salida", "Volvió", "Motivo", "¿Fuera de zona?", "Registró", "Cómo se registró", "Dónde está hoy"];
const filaDevXls = x => [x.guia, nomOperador(x.emp), fechaHora(x.at), x.zona, x.volvio ? fechaHora(x.volvio) : "", x.motivo, x.val.txt, x.por, x.como || "escaneada en Devolver", x.hoy];
const ANCHOS_DEV = [22, 14, 16, 18, 16, 24, 50, 14, 24, 40];
// Lista para el celular: Pagos → repartidor → «Ver devoluciones». emp: operador elegido ("*" = todos).
function abrirDevueltas(rid, q, emp = "*"){
  const r = REPS.get(rid) || {nombre: repNombre(rid)}, todas = devueltasDe(rid, resumenQuincena(rid, q));
  const ops = [...new Set(todas.map(x => x.emp))]; if(!ops.includes(emp)) emp = "*";
  const l = todas.filter(x => emp === "*" || x.emp === emp);
  mostrarListado(`Devoluciones · ${r.nombre}`, `<p class="hint" style="margin:0">${esc(nombreQuincena(q))}, por día de salida. No se pagan.</p>
    ${ops.length > 1 ? `<div class="boOrden pgEst" id="dvOps" role="group" aria-label="Operador"><button type="button" data-emp="*" aria-pressed="${emp === "*"}">Todos (${todas.length})</button>${ops.map(e => `<button type="button" data-emp="${esc(e)}" aria-pressed="${e === emp}">${esc(nomOperador(e))} (${todas.filter(x => x.emp === e).length})</button>`).join("")}</div>` : ""}
    ${l.length ? `<p id="dvRes" style="margin:0">${esc(resumenDevs(l))}</p>` : `<p class="hint">Sin devoluciones en esta quincena.</p>`}
    <ul class="dvLista">${l.map(x => `<li><div class="dvCab"><b>${esc(x.guia)}</b><span class="opNom em-${esc(x.emp.toLowerCase())}">${esc(nomOperador(x.emp))}</span></div>
      <div class="dvMot">${esc(x.motivo)}</div><div class="dvVal dv-${x.val.k}"><span class="hint">Fuera de zona:</span> ${esc(x.val.txt)}</div>
      <div class="hint">Salió ${esc(fechaHora(x.at))}${x.zona ? " a " + esc(x.zona) : ""} · volvió ${esc(fechaHora(x.volvio))}${x.por ? " · registró " + esc(x.por) : ""}${x.como ? ` (${x.como})` : ""}<br>Hoy: ${esc(x.hoy)}</div>
      ${x.local ? `<button type="button" class="small" data-dvcorr="${esc(x.id)}" data-g="${esc(x.guia)}">Corregir motivo</button>` : ""}</li>`).join("")}</ul>
    ${l.some(x => x.motivo === "No estaba") ? `<p class="hint">«No estaba» es el motivo que sale elegido por defecto en Devolver: si no fue eso, corrígelo aquí.</p>` : ""}`,
    [...(l.length ? [["Copiar texto", async () => { try{ await navigator.clipboard.writeText(`${r.nombre} · ${nombreQuincena(q)}` + textoDevs(l)); toast("Devoluciones copiadas."); }catch(e){ toast("No se pudo copiar."); } }]] : []),
     ["Liquidación", () => abrirLiq(rid, q)], ["Volver a Pagos", abrirPagos]]);
  $("ltBody").scrollTop = 0; $("dlgLista").scrollTop = 0;   // viene de Pagos, que queda desplazado
  $("ltBody").querySelectorAll("#dvOps button").forEach(b => b.onclick = () => abrirDevueltas(rid, q, b.dataset.emp));
  $("ltBody").querySelectorAll("button[data-dvcorr]").forEach(b => b.onclick = async () => {
    const caja = $("dlgLista"), y = $("ltBody").scrollTop, yd = caja.scrollTop, mot = await corregirMotivo(b.dataset.g, b.dataset.dvcorr); if(!mot) return;
    abrirDevueltas(rid, q, emp); $("ltBody").scrollTop = y; caja.scrollTop = yd; toast(`${b.dataset.g}: motivo corregido a «${mot}».`);
  });
}
