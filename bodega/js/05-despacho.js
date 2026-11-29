/* Despacho: elegir repartidor y escanear lo que se lleva. Avisa si la guía ya la tiene otro, si no se recibió
   o si figura como entregada, y pide confirmar antes de cambiar nada. Planilla de salida por repartidor. */
"use strict";
function botonesReps(box, sel, alElegir){
  const reps = repsActivos();
  if(!reps.length){ box.innerHTML = `<p class="hint">No hay repartidores. Agrégalos en el menú ☰ → Repartidores.</p>`; return; }
  const enRuta = new Map(), antes = new Map(), d = hoy();
  for(const p of PAQ.values()) if(p.estado === "RUTA"){ const m = diaDe(p.asignado) === d ? enRuta : antes; if(!m.has(p.rid)) m.set(p.rid, []); m.get(p.rid).push(p); }
  // v2.60: lo de hoy y, aparte, lo que sigue en ruta de días anteriores.
  const lleva = rid => { const l = enRuta.get(rid) || [], a = (antes.get(rid) || []).length;
    return "Hoy " + l.length + (l.length ? " (" + txtEmp(l) + ")" : "") + (a ? " · días anteriores " + a : ""); };
  box.innerHTML = reps.map(r => `<button type="button" data-rid="${esc(r.rid)}" aria-pressed="${r.rid === sel}">${esc(r.nombre)}<small>${esc(lleva(r.rid))}${VINC.has(r.rid) ? " · 📱" : ""}</small>${zonasDeRep(r.rid).length ? `<small class="zs">${esc(zonasDeRep(r.rid).map(z => z.nombre).join(", "))}</small>` : ""}</button>`).join("");
  box.querySelectorAll("button").forEach(b => b.onclick = () => alElegir(b.dataset.rid));
}
const repActual = () => { const r = REPS.get(prefs.rep); return r && r.activo ? r : null; };
function elegirRep(rid){ prefs.rep = rid; savePrefs(); pintarDespachar(); pintarDevolver(); }

function pintarDespachar(){
  const r = repActual();
  botonesReps($("desReps"), r && r.rid, elegirRep);
  $("desInfo").hidden = !r; if(!r) return;
  const x = delRepartidor(r.rid);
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

/* ===== v2.64: salidas del día (1ª, 2ª, 3ª…), cada una con su zona =====
   Lo escaneado en una salida queda en la zona de la salida (ASIGNADO d.sal, d.zsal), aunque la dirección caiga en
   otra zona; la dirección no se borra. La planilla sale por salida o todas las del día. Sin cambios en Supabase. */
const ordSal = n => n + "ª";
function salidasDe(rid, dia){
  dia = dia || hoy();
  const m = new Map();
  for(const p of PAQ.values()) for(const e of p.evs){
    const d = e.d || {};
    if(e.tipo !== "ASIGNADO" || d.rid !== rid || !d.sal || diaDe(e.at) !== dia) continue;
    const o = m.get(d.sal) || {n: +d.sal, zid: d.zsal || "", at: e.at}; if(e.at < o.at) o.at = e.at; m.set(d.sal, o);
  }
  return [...m.values()].sort((a, b) => a.n - b.n);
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
      <button type="button" class="small" id="desNuevaSal">Nueva salida</button></div>
    ${l.length > 1 || (l.length && paqDeSalida(r.rid, l[0].n).length) ? `<div class="salLista">${l.map(o => `<span class="chip${s && o.n === s.n ? " zona" : ""}"${s && o.n === s.n && ZONAS.get(o.zid) ? ` style="--zc:${esc(ZONAS.get(o.zid).color)}"` : ""}>${ordSal(o.n)}${o.zid ? " · " + esc(zn(o.zid)) : ""} · ${paqDeSalida(r.rid, o.n).length}</span>`).join("")}</div>` : ""}
    <p class="hint" style="margin:0">${s && s.zid ? "Lo que escanees queda en <b>" + esc(zn(s.zid)) + "</b>, aunque la dirección sea de otra zona." : "Cada salida (1ª, 2ª, 3ª…) sale aparte en la planilla."}</p>`;
  $("desNuevaSal").onclick = () => nuevaSalida(r);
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
  let recibida = false;
  if(p && p.estado === "ESPERADO"){
    // Está en el listado importado: despacharla cuenta también como recibida (en su lote), sin preguntar ni escanear dos veces.
    evs.push(registrar("RECIBIDO", g, {lid: p.espLote, emp: p.emp || (LOTES.get(p.espLote) || {}).emp || "", al_despachar: true}).id);
    recibida = true;
  } else if(!p || p.estado === "ENTREGADO" || p.estado === "FALTANTE"){
    // Fuera de todo listado, o ya cerrada: se confirma, porque puede ser un error de lectura o de otra bodega.
    const por = !p ? "no está en ningún listado ni se ha recibido" : "figura como " + ESTADOS[p.estado].toLowerCase();
    if(!await preguntarEnEscaner(`${g} ${por}. ¿Recibirla y entregarla a ${r.nombre}?`, "Recibir y entregar")) return {tipo:"mal", txt:"Omitida: " + por};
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
  return {tipo:"ok", txt:(recibida ? "Recibida y para " : "Para ") + r.nombre + (VINC.has(r.rid) ? " · ya le sale en su app" : "") + (z ? " · " + z.nombre + dirOtra + (u ? " (sin datos: su zona)" : "") : zonasActivas().length ? " · Sin zona" : "") + (otraZona ? " · ⚠ no es de sus zonas" + (deQuien ? " (es de " + deQuien + ")" : "") : "") + (q.nov.length ? " · tiene novedad: " + q.nov[q.nov.length - 1].nota : ""), evs, cls: q.nov.length || otraZona || dirOtra ? "aviso" : ""};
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
  const antes = ult && ult.d && ult.d.reasigna && ult.d.de ? repNombre(ult.d.de) : "";
  const fin = msg => { $("dlgLista").close(); pintarTodo(); toast(msg); if(alTerminar) alTerminar(); };
  const otros = repsActivos().filter(r => r.rid !== p.rid);
  mostrarListado("Corregir " + g,
    `<p style="margin:0">La tiene <b>${esc(quien)}</b> desde ${esc(fechaHora(p.asignado))}.${VINC.has(p.rid) ? " Al corregir, le sale de su app al sincronizar." : ""}</p>
     ${p.noEstaba || p.porRep ? `<p class="alerta">${esc(quien)} ya reportó este paquete desde su app; revisa con él antes de cambiarlo.</p>` : ""}
     <h3 style="margin:12px 0 6px">Pasar a otro repartidor</h3>
     <div class="reps" id="ccReps">${otros.map(r => `<button type="button" data-rid="${esc(r.rid)}">${esc(r.nombre)}${zonasDeRep(r.rid).length ? `<small class="zs">${esc(zonasDeRep(r.rid).map(z => z.nombre).join(", "))}</small>` : ""}</button>`).join("") || `<p class="hint">No hay otros repartidores activos.</p>`}</div>
     <h3 style="margin:12px 0 6px">O quitar la asignación</h3>
     <p class="hint" style="margin:0">Si fue un error: ${antes ? `vuelve a <b>${esc(antes)}</b> (la tenía antes)` : "el paquete vuelve a <b>en bodega</b>"}. Queda en el histórico como corregida.</p>`,
    [["Quitar asignación", () => {
      if(!ult){ toast("No se encontró la asignación."); return; }
      registrar("ANULAR", g, {ref: ult.id, motivo: "Asignación equivocada"});
      fin(antes ? `${g}: vuelve a ${antes}.` : `${g}: quitada a ${quien}, vuelve a bodega.`);
    }, "danger"], ["Cancelar", () => $("dlgLista").close()]]);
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
  titulo:"Despachar", alLeer: asignarGuia,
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
function datosPlanilla(r, sal, dia){
  dia = dia || hoy();
  const reimp = dia !== hoy(), x = reimp ? null : delRepartidor(r.rid);
  const ps = ordenPlanilla(deSalida(psPlanilla(r.rid, dia), sal)), ahora = new Date();   // v2.60: la salida de hoy
  const ini = r.nombre.split(/\s+/).map(w => w[0] || "").join("").slice(0, 3).toUpperCase();
  const so = sal > 0 ? (salidasDe(r.rid, dia).find(o => o.n === sal) || (reimp ? null : salidaActual(r.rid)) || {n: sal}) : null;
  const salTxt = so ? ordSal(so.n) + " salida" + (so.zid && ZONAS.get(so.zid) ? " · " + ZONAS.get(so.zid).nombre : "") : sal === -1 ? "Sin número de salida" : "";
  const base = reimp && ps.length ? new Date(ps.map(p => p.asignado).sort()[0]) : ahora;
  return {r, ps, ahora, dia, reimp, sal: sal || 0, salTxt, num: `PS-${String(base.getFullYear()).slice(2)}${pad2(base.getMonth()+1)}${pad2(base.getDate())}-${pad2(base.getHours())}${pad2(base.getMinutes())}-${ini}${sal > 0 ? "-S" + sal : ""}`,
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
    if(ZONAS.size && z !== zAnt){ filas += `<tr class="plZona"><td colspan="7">${esc(z)} · ${d.porZona.get(z)} paquete(s)</td></tr>`; zAnt = z; }
    filas += `<tr><td class="c">${i + 1}</td><td class="g">${esc(p.guia)}</td><td>${esc(p.emp || "")}</td><td>${esc(provDe(p) || "")}</td><td>${esc(ZONAS.size ? z : "")}</td><td>${esc(ubicCorta(p))}${p.nov.length ? `<div class="plNov">Novedad: ${esc(p.nov.map(n => n.nota).join("; "))}</div>` : ""}</td><td class="c"><span class="plChk"></span></td></tr>`;
  });
  return `<div class="pl" id="planilla">
    <header class="plHead"><div><div class="plMarca">RUTA DE ENTREGAS · BODEGA</div><h1>Planilla de salida</h1>${d.salTxt ? `<div class="plSal">${esc(d.salTxt)}</div>` : ""}${d.reimp ? `<div class="plReimp">Reimpresión · ${esc(fechaHora(d.ahora.toISOString()))}</div>` : ""}</div>
      <div class="plNum"><span>N.º</span><b>${esc(d.num)}</b><span>${esc(d.fecha)}</span></div></header>
    <section class="plInfo">
      <div><span>Repartidor</span><b>${esc(d.r.nombre)}</b></div>
      <div><span>${d.salTxt ? "Salida" : "Zonas asignadas"}</span><b>${esc(d.salTxt || d.zonas.join(", ") || "—")}</b></div>
      <div><span>Despachó</span><b>${esc(USER.name)}</b></div>
      <div><span>Fecha y hora</span><b>${esc(d.fecha)}</b></div>
    </section>
    <section class="plRes">${caja(d.ps.length, "paquetes en total", "tot")}${d.emp.map(([e, n]) => caja(n, e || "Sin empresa", "em-" + (e || "x").toLowerCase())).join("")}${d.prov.map(([pv, n]) => caja(n, "de " + pv)).join("")}</section>
    ${htmlResZonas(d)}
    ${d.antes ? `<p class="hint plAntes" style="padding:0 18px">Salida de hoy. No incluye ${d.antes} paquete(s) en ruta de días anteriores.</p>` : ""}
    <table class="plTb"><thead><tr><th class="c">#</th><th>Guía</th><th>Empresa</th><th>Proveedor</th><th>Zona</th><th>Ubicación</th><th class="c">✓</th></tr></thead>
      <tbody>${filas || `<tr><td colspan="7" class="plVacio">Sin paquetes asignados en este momento.</td></tr>`}</tbody></table>
    <section class="plFirmas">
      <div><span>Entregó (bodega)</span><div class="plLinea"></div><small>Nombre: ${esc(USER.name)}</small><small>Firma</small></div>
      <div><span>Recibí conforme (repartidor)</span><div class="plLinea"></div><small>Nombre: ${esc(d.r.nombre)} · C.C. ______________</small><small>Firma</small></div>
    </section>
    <footer class="plPie">Recibo los paquetes relacionados en buen estado y me comprometo a entregarlos o devolverlos a la bodega. Documento de control interno · Ruta de Entregas · ${esc(d.fecha)}</footer>
  </div>`;
}
// Imagen PNG de la planilla (para WhatsApp): se dibuja en un canvas, sin librerías.
/* v2.67: imagen para WhatsApp en PÁGINAS del tamaño de una pantalla de celular (1080×1920, vertical) y letra grande:
   una sola imagen muy alta (48 paquetes ≈ 3.000 px) WhatsApp la reduce y la comprime, y no se lee. Cada página lleva
   su encabezado y «Página n de N»; la primera, los datos, totales y el cuadro por zona; la última, las firmas. */
function imagenesPlanilla(d){
  const W = 1080, HP = 1920, P = 40, RH = 76, PIE = 80;
  const F = (w, s) => `${w} ${s}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
  const colEmp = e => e === "Xcargo" ? "#b77d00" : e === "iMile" ? "#0e7f99" : "#222";
  // Filas de la tabla: encabezado de zona + paquetes.
  const items = []; let zAnt = null;
  d.ps.forEach((p, i) => { const z = nomZona(p) || "—"; if(ZONAS.size && z !== zAnt){ items.push({zona: z}); zAnt = z; } items.push({p, i, z}); });
  if(!items.length) items.push({vacio: true});
  const emps = empsDe(d.ps), hayRZ = ZONAS.size && d.ps.length;
  const altoPrimera = 230 + 190 + 150 + (hayRZ ? 70 + (d.resZonas.length + 2) * 64 + 30 : 0);   // encabezado + datos + cajas + cuadro por zona
  const altoOtra = 150, altoCab = RH, FIRMAS = 260;
  // Reparto en páginas.
  const pags = []; let cur = {items: [], y: altoPrimera + altoCab};
  for(const it of items){ if(cur.y + RH > HP - PIE){ pags.push(cur); cur = {items: [], y: altoOtra + altoCab}; } cur.items.push(it); cur.y += RH; }
  if(cur.y + FIRMAS > HP - PIE){ pags.push(cur); cur = {items: [], y: altoOtra, soloFirmas: true}; }
  pags.push(cur);
  const N = pags.length;
  const dibujar = (pg, k) => {
    const H = N === 1 ? Math.max(1200, pg.y + FIRMAS + PIE) : HP;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d");
    const txt = (t, x, y, f, col, al) => { g.font = f; g.fillStyle = col || "#111"; g.textAlign = al || "left"; g.fillText(String(t), x, y); };
    const corta = (t, max, f) => { g.font = f; t = String(t); while(t.length > 1 && g.measureText(t).width > max) t = t.slice(0, -2) + "…"; return t; };
    const linea = y => { g.strokeStyle = "#e3e7e7"; g.lineWidth = 2; g.beginPath(); g.moveTo(P - 10, y); g.lineTo(W - P + 10, y); g.stroke(); };
    g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
    let y;
    if(k === 0){
      g.fillStyle = "#1f2a2a"; g.fillRect(0, 0, W, 210); g.fillStyle = "#f5c22d"; g.fillRect(0, 210, W, 10);
      txt("RUTA DE ENTREGAS · BODEGA", P, 56, F("700", 26), "#f5c22d");
      txt("Planilla de salida", P, 118, F("800", 56), "#fff");
      if(d.salTxt) txt(corta(d.salTxt, W - 2 * P - 300, F("800", 40)), P, 178, F("800", 40), "#f5c22d");
      txt("N.º " + d.num, W - P, 60, F("700", 28), "#fff", "right");
      txt(d.fecha + (d.reimp ? " · reimpresión" : ""), W - P, 100, F("500", 26), "#cfd8d8", "right");
      const info = [["Repartidor", d.r.nombre], d.salTxt ? ["Salida", d.salTxt] : ["Zonas asignadas", d.zonas.join(", ") || "—"], ["Despachó", USER.name], ["Paquetes", d.ps.length]];
      info.forEach(([kk, v], i) => { const x = P + (i % 2) * ((W - 2 * P) / 2), yy = 270 + Math.floor(i / 2) * 88; txt(kk.toUpperCase(), x, yy, F("700", 22), "#6b7676"); txt(corta(v, (W - 2 * P) / 2 - 20, F("800", 36)), x, yy + 42, F("800", 36)); });
      y = 440;
      const cajas = [[d.ps.length, "paquetes"], ...d.emp.map(([e, n]) => [n, e || "Sin empresa"]), ...d.prov.map(([pv, n]) => [n, "de " + pv])];
      const cw = (W - 2 * P - (cajas.length - 1) * 12) / cajas.length;
      cajas.forEach(([n, t], i) => { const x = P + i * (cw + 12), col = t === "Xcargo" ? "#e8a317" : t === "iMile" ? "#1fa5c4" : i === 0 ? "#1f2a2a" : "#7b5cd6";
        g.fillStyle = "#f4f6f6"; g.fillRect(x, y, cw, 120); g.fillStyle = col; g.fillRect(x, y, 10, 120);
        txt(n, x + 28, y + 66, F("800", 52), col); txt(corta(t, cw - 36, F("600", 24)), x + 28, y + 102, F("600", 24), "#444"); });
      y += 160;
      if(hayRZ){
        const cw2 = 170, xs = emps.map((e, kk) => W - P - (emps.length - kk + 1) * cw2), xt = W - P - cw2;
        txt("PAQUETES POR ZONA", P, y + 20, F("800", 28), "#1f2a2a"); y += 70;
        g.fillStyle = "#1f2a2a"; g.fillRect(P - 10, y - 44, W - 2 * P + 20, 64);
        txt("ZONA", P, y, F("700", 24), "#fff"); emps.forEach((e, kk) => txt(corta(e.toUpperCase(), cw2 - 10, F("700", 24)), xs[kk] + cw2 / 2, y, F("700", 24), "#fff", "center")); txt("TOTAL", xt + cw2 / 2, y, F("700", 24), "#fff", "center");
        y += 64;
        const total = {z: "Total", n: d.ps.length, emp: Object.fromEntries(emps.map(e => [e, d.ps.filter(p => (p.emp || "Sin empresa") === e).length]))};
        [...d.resZonas, total].forEach(o => { const tot = o === total, f = F(tot ? "800" : "600", 30);
          if(tot){ g.fillStyle = "#e9eeee"; g.fillRect(P - 10, y - 44, W - 2 * P + 20, 64); }
          txt(corta(o.z, xs[0] - P - 20, f), P, y, f); emps.forEach((e, kk) => txt(o.emp[e] || 0, xs[kk] + cw2 / 2, y, f, colEmp(e), "center")); txt(o.n, xt + cw2 / 2, y, F("800", 32), "#1f2a2a", "center");
          linea(y + 20); y += 64; });
        y += 30;
      }
    } else {
      g.fillStyle = "#1f2a2a"; g.fillRect(0, 0, W, 120); g.fillStyle = "#f5c22d"; g.fillRect(0, 120, W, 8);
      txt(corta(`Planilla · ${d.r.nombre}${d.salTxt ? " · " + d.salTxt : ""}`, W - 2 * P, F("800", 38)), P, 58, F("800", 38), "#fff");
      txt("N.º " + d.num, P, 100, F("600", 24), "#cfd8d8");
      y = altoOtra;
    }
    // Tabla
    // La zona va en el título de cada grupo (y de la salida): la tabla deja más espacio a la guía y la ubicación.
    const cols = [[P, 64, "#"], [P + 66, 420, "GUÍA"], [P + 494, 150, "EMPRESA"], [P + 650, W - P - (P + 650), "UBICACIÓN"]];
    if(!pg.soloFirmas){
      y += 52; g.fillStyle = "#1f2a2a"; g.fillRect(P - 10, y - 50, W - 2 * P + 20, RH);
      cols.forEach(([x, , t]) => txt(t, x, y, F("700", 24), "#fff")); y += RH;
      let n = 0;
      pg.items.forEach(it => {
        if(it.vacio){ txt("Sin paquetes asignados en este momento.", P, y, F("500", 30), "#666"); y += RH; return; }
        if(it.zona){ g.fillStyle = "#e9eeee"; g.fillRect(P - 10, y - 50, W - 2 * P + 20, RH); txt(`${it.zona} · ${d.porZona.get(it.zona)} paquete(s)`, P, y, F("800", 30), "#1f2a2a"); y += RH; n = 0; return; }
        const p = it.p;
        if(n++ % 2){ g.fillStyle = "#f6f8f8"; g.fillRect(P - 10, y - 50, W - 2 * P + 20, RH); }
        const vals = [it.i + 1, p.guia, p.emp || "", ubicCorta(p)];
        cols.forEach(([x, w], kk) => { const f = kk === 1 ? F("800", 38) : F("500", 30); txt(corta(vals[kk], w - 10, f), x, y, f, kk === 2 ? colEmp(p.emp) : "#1a1a1a"); });
        linea(y + 24); y += RH;
      });
    }
    if(k === N - 1){
      y += 120; g.strokeStyle = "#333"; g.lineWidth = 3;
      [[P, "Entregó (bodega)", USER.name], [W / 2 + 20, "Recibí conforme (repartidor)", d.r.nombre]].forEach(([x, t, nom]) => {
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + W / 2 - P - 30, y); g.stroke();
        txt(t, x, y + 42, F("700", 28)); txt(corta(nom, W / 2 - P - 30, F("500", 26)), x, y + 80, F("500", 26), "#555"); });
    }
    txt(`${N > 1 ? `Página ${k + 1} de ${N} · ` : ""}Documento de control interno · Ruta de Entregas`, W / 2, H - 32, F("600", 24), "#8a9494", "center");
    return new Promise(ok => c.toBlob(ok, "image/png"));
  };
  return Promise.all(pags.map(dibujar));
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
function abrirPlanilla(r, sel, dia){
  dia = dia || hoy();
  const ops = opcionesSalida(r, dia);
  if(!ops.length) sel = 0; else if(sel === undefined){ const s = dia === hoy() && salidaActual(r.rid); sel = s && ops.includes(s.n) ? s.n : ops[ops.length - 1]; }
  const lista = sel === "todas" ? ops : [sel];
  const ds = lista.map(s => datosPlanilla(r, s, dia));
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
     ["Excel", () => descargarXlsx(ds.map(hojaDeDatos), `planilla-${nombreArchivo(r.nombre, "repartidor")}-${dia}${ds.length === 1 && ds[0].sal > 0 ? "-salida" + ds[0].sal : ""}.xlsx`)]]);
  $("dlgLista").classList.add("conPlanilla");
  $("dlgLista").addEventListener("close", () => $("dlgLista").classList.remove("conPlanilla"), {once: true});
  $("ltBody").querySelectorAll(".salSel button").forEach(b => b.onclick = () => abrirPlanilla(r, b.dataset.sal === "todas" ? "todas" : +b.dataset.sal, dia));
  $("plDia").onchange = e => { const v = e.target.value; if(v && v <= hoy()) abrirPlanilla(r, undefined, v); };
}
// Texto y hoja de Excel a partir de los datos de una planilla (sirven para hoy y para reimprimir otro día).
function textoDeDatos(d){
  const porEmp = d.emp.map(([e, n]) => (e || "Sin empresa") + " " + n).join(", ");
  const pz = ZONAS.size && d.ps.length ? "Por zona: " + d.resZonas.map(o => `${o.z} ${o.n}`).join(" · ") + "\n" : "";
  return `Planilla de salida · ${d.r.nombre}${d.salTxt ? " · " + d.salTxt : d.zonas.length ? " · Zonas: " + d.zonas.join(", ") : ""} · ${d.fecha}${d.reimp ? " (reimpresión)" : ""}\nTotal: ${d.ps.length}${porEmp ? " (" + porEmp + ")" : ""}\n` + pz +
    d.ps.map((p, i) => `${i + 1}. ${p.guia}${p.emp ? " · " + p.emp : ""}${nomZona(p) ? " · " + nomZona(p) : ""}`).join("\n");
}
function hojaDeDatos(d){
  const emps = empsDe(d.ps);
  return {nombre: (d.salTxt ? d.salTxt.replace("Sin número de salida", "Sin numero") : "Planilla " + d.r.nombre).slice(0, 31), anchos: [6, 22, 18, 9, 9, 12, 30, 13], filas: [["#", "Guía", "Zona", "Calle", "Carrera", "Empresa", "Novedad", "Asignado"],
    ...d.ps.map((p, i) => [i + 1, p.guia, nomZona(p), txtVia(p.cl), txtViaKr(p.kr), p.emp, p.nov.map(v => v.nota).join("; "), fechaHora(p.asignado)]),
    [], [{v: "Total", b: true}, {v: d.ps.length, b: true}],
    ...(ZONAS.size && d.ps.length ? [[], [{v: "Paquetes por zona", b: true}, {v: "Total", b: true}, ...emps.map(e => ({v: e, b: true}))], ...d.resZonas.map(o => [o.z, o.n, ...emps.map(e => o.emp[e] || 0)])] : []),
    [], ["Repartidor", d.r.nombre], d.salTxt ? ["Salida", d.salTxt] : ["Zonas", d.zonas.join(", ")], ["Despachó", USER.name], ["Fecha", d.fecha + (d.reimp ? " (reimpresión " + fechaHora(d.ahora.toISOString()) + ")" : "")]]};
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
