/* ============ Pagos a repartidores por QUINCENA (v2.44) ============
   Se paga cada paquete ENTREGADO a la tarifa (por defecto $1.600). Devoluciones, faltantes y lo que sigue en ruta
   no se cuentan ni se pagan. La fecha que cuenta es la de la entrega (reportada por el repartidor desde su Ruta o
   liquidada en Devolver). Quincenas: del 1 al 15 (pago el 17) y del 16 al fin de mes (pago el 2) (v2.91).
   - TARIFA {valor}: la cambia el administrador; cada pago guarda la tarifa con la que se liquidó.
   - PAGO {rid, q, n, valor, tarifa}: «Marcar pagado» de un repartidor en una quincena. Si después llegan más
     entregados de esa quincena, aparece la diferencia pendiente. Deshacer = PAGO con n y valor negativos.
   Datos en este celular: los paquetes cerrados se purgan a los 30 días; quincenas más viejas, en el histórico. */
"use strict";
const TARIFA_DEF = 1600;
const tarifaActual = () => (TARIFA.v != null && TARIFA.v >= 0 ? TARIFA.v : TARIFA_DEF);
const pesos = n => "$" + Math.round(n || 0).toLocaleString("es-CO");
/* v3.11: TARIFA POR EMPRESA. Las empresas de EMP_TARIFA (Amazon) se pagan con su propia tarifa (TARIFA_EMP, la pone el
   administrador en Pagos); mientras no se le ponga, pagan la general. Cada guía cae en una «clase» de tarifa: "" (general)
   o el nombre de la empresa. Lo pagado se lleva por clase (PAGO {porT}); sin Amazon todo da exactamente igual que antes. */
const EMP_TARIFA = ["Amazon"];
const empPago = p => (p && (empresaPorGuia(p.guia || "") || p.emp)) || "";
const claseTarifa = p => { const e = empPago(p); return EMP_TARIFA.includes(e) ? e : ""; };
const tarifaClase = k => k && TARIFA_EMP[k] && TARIFA_EMP[k].v > 0 ? TARIFA_EMP[k].v : tarifaActual();
const tarifaDe = p => tarifaClase(claseTarifa(p));
const valorDe = lista => lista.reduce((a, p) => a + tarifaDe(p), 0);
function porClase(lista){ const m = new Map(); lista.forEach(p => { const k = claseTarifa(p); m.set(k, (m.get(k) || 0) + 1); }); return m; }
const clasesOrden = m => [...m].filter(([, n]) => n).sort((a, b) => (a[0] > b[0]) - (a[0] < b[0]));
const soloGeneral = m => clasesOrden(m).every(([k]) => !k);
// «120 × $1.600» (como siempre) o «120 × $1.600 + 35 Amazon × $2.000».
const txtValor = m => clasesOrden(m).map(([k, n]) => `${n}${k ? " " + k : ""} × ${pesos(tarifaClase(k))}`).join(" + ") || `0 × ${pesos(tarifaActual())}`;
// «N entregado(s) × $1.600» o «N entregado(s): 120 × $1.600 + 35 Amazon × $2.000».
const txtEntregados = (m, n) => soloGeneral(m) ? `${n} entregado(s) × ${pesos(tarifaActual())}` : `${n} entregado(s): ${txtValor(m)}`;
// Tarifas que aplican a una lista: «$1.600» o «$1.600 · Amazon $2.000».
const txtTarifas = m => pesos(tarifaActual()) + clasesOrden(m).filter(([k]) => k).map(([k]) => ` · ${k} ${pesos(tarifaClase(k))}`).join("");
const MESES = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];

// Quincenas (decisión de Camilo, v2.91; antes v2.49 era 2–16 / 17–1): cortes del 1 al 15 (se paga el 17) y del 16 al
// último día del mes (se paga el 2 del mes siguiente). «2026-11-1» = 1 al 15 de noviembre; «2026-11-2» = 16 al 30.
const Q_CACHE = new Map();
function quincenaDe(iso){
  let v = typeof iso === "string" ? Q_CACHE.get(iso) : undefined;
  if(v !== undefined) return v;
  const d = new Date(iso);
  v = `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${d.getDate() <= 15 ? 1 : 2}`;
  if(typeof iso === "string"){ if(Q_CACHE.size > 300000) Q_CACHE.clear(); Q_CACHE.set(iso, v); }
  return v;
}
// [inicio, fin) de la quincena.
function rangoQuincena(q){
  const [y, m, h] = q.split("-").map(Number);
  return h === 1 ? [new Date(y, m - 1, 1), new Date(y, m - 1, 16)] : [new Date(y, m - 1, 16), new Date(y, m, 1)];
}
function nombreQuincena(q){
  const [y, m, h] = q.split("-").map(Number);
  return h === 1 ? `1–15 ${MESES[m - 1]} ${y}` : `16–${new Date(y, m, 0).getDate()} ${MESES[m - 1]} ${y}`;
}
// Días de pago: la quincena del 1 al 15 se paga el 17; la del 16 al fin de mes, el 2 del mes siguiente.
function fechaPago(q){ const [y, m, h] = q.split("-").map(Number); return h === 1 ? new Date(y, m - 1, 17) : new Date(y, m, 2); }
const textoFecha = d => `${d.getDate()} ${MESES[d.getMonth()]}`;
// La quincena que toca pagar ahora: del 3 al 17 → la del 1–15; del 18 al 2 → la del 16 al fin de mes.
function quincenaAPagar(hoyD){
  const d = hoyD || new Date(), dia = d.getDate();
  if(dia <= 2){ const p = new Date(d.getFullYear(), d.getMonth(), 0); return `${p.getFullYear()}-${pad2(p.getMonth()+1)}-2`; }
  return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${dia <= 17 ? 1 : 2}`;
}
function quincenasRecientes(n){
  const out = []; let d = new Date();
  for(let i = 0; i < n; i++){
    const q = quincenaDe(d.toISOString()); out.push(q);
    const [ini] = rangoQuincena(q); d = new Date(ini.getTime() - 86400000);
  }
  return out;
}

/* v2.92: cada entregado cuenta en el DÍA QUE SALIÓ con el repartidor (su despacho), no en la hora en que se cerró la
   liquidación (que suele ser al otro día: 37 del 1 dic liquidados el 2 a las 06:06 salían como «2 dic: 60»). Con eso
   también cae en la quincena de su salida. Salida = el primer ASIGNADO a ese repartidor de la tanda que terminó en
   la entrega (volver a dárselo a él mismo —2.ª salida, cambio de zona— no la mueve). Sin despacho registrado: la
   fecha de la entrega. evs = movimientos vigentes en orden; i = índice del ENTREGADO. */
const CORTA_SALIDA = new Set(["RECIBIDO", "DEVUELTO", "ENTREGADO", "FALTANTE", "RETORNO"]);
function salidaDe(evs, i){
  const rid = (evs[i].d || {}).rid; let at = "";
  for(let k = i - 1; k >= 0; k--){
    const e = evs[k], d = e.d || {};
    // v2.93: la salida es el despacho más cercano antes de la entrega (si se le volvió a dar otro día —salió otra vez,
    // cambio de zona—, la entrega cuenta el día de esa última salida; así cuadra con la tabla por día).
    if(e.tipo === "ASIGNADO"){ if(rid && d.rid && d.rid !== rid) break; at = e.at; break; }
    // Recibir y despachar en el mismo escaneo (guía sin recepción) quedan con la misma hora y su orden puede salir
    // invertido: un RECIBIDO antes de encontrar el despacho no corta.
    if(e.tipo === "RECIBIDO" && !at) continue;
    if(CORTA_SALIDA.has(e.tipo)) break;
  }
  return at || evs[i].at;
}
/* v3.13: cachés por paquete. calcPaq crea un objeto nuevo cada vez que cambian los movimientos de la guía, así que una
   WeakMap por paquete queda vieja sola (no hay que invalidarla) y no retiene memoria de paquetes ya recalculados. */
const SALIDA_P = new WeakMap();
function salidaP(p){
  let v = SALIDA_P.get(p); if(v !== undefined) return v;
  let i = p.evs.length - 1; while(i >= 0 && p.evs[i].tipo !== "ENTREGADO") i--;
  v = i < 0 ? p.cerrado : salidaDe(p.evs, i);
  SALIDA_P.set(p, v); return v;
}
const salioDe = x => x.salio || salidaP(x);
// Entregados de un repartidor (uno por guía), por la quincena de su salida, en orden de salida.
/* v3.13: índice por repartidor, calculado en una sola pasada y reutilizado mientras no llegue ningún movimiento nuevo
   (VER_DATOS): guías que alguna vez se le asignaron, sus entregadas y cuántas tiene en ruta. Antes, cada repartidor y
   cada quincena recorrían los 18.000 paquetes de los 30 días. El orden de cada lista es el mismo de PAQ. */
let IDX_REP = {ver: -1};
function indiceReps(){
  if(IDX_REP.ver === VER_DATOS) return IDX_REP;
  const asig = new Map(), ent = new Map(), ruta = new Map(), add = (m, k, p) => { const l = m.get(k); l ? l.push(p) : m.set(k, [p]); };
  for(const p of PAQ.values()){
    for(const rid of ridsAsignados(p)) add(asig, rid, p);
    if(p.estado === "ENTREGADO") add(ent, p.ultRid || p.rid, p);
    if(p.estado === "RUTA") ruta.set(p.rid, (ruta.get(p.rid) || 0) + 1);
  }
  return (IDX_REP = {ver: VER_DATOS, asig, ent, ruta});
}
function entregadosDe(rid, q){
  return (indiceReps().ent.get(rid) || []).filter(p => !q || quincenaDe(salidaP(p)) === q)
    .sort((a, b) => salidaP(a).localeCompare(salidaP(b)) || a.cerrado.localeCompare(b.cerrado));
}
function devueltosDe(rid, q){
  let n = 0;
  for(const e of EV.values()) if(e.tipo === "DEVUELTO" && e.d.rid === rid && quincenaDe(e.at) === q && !anuladoEv(e.id)) n++;
  return n;
}
const anuladoEv = (() => { let cache = null, tam = -1; return id => { if(tam !== EV.size){ cache = new Set([...EV.values()].filter(e => e.tipo === "ANULAR").map(e => e.d.ref)); tam = EV.size; } return cache.has(id); }; })();
const pagosDe = (rid, q) => PAGOS.filter(p => p.rid === rid && p.q === q);
function resumenQuincena(rid, q){
  const nube = !qLocal(q) && NUBE_Q.get(q), xn = nube && (nube.get(rid) || {ent: [], llev: new Set(), det: [], no: [], dev: 0, fal: 0});
  const ent = xn ? xn.ent : entregadosDe(rid, q), pg = pagosDe(rid, q);
  const pagN = pg.reduce((a, p) => a + (+p.n || 0), 0), pagV = pg.reduce((a, p) => a + (+p.valor || 0), 0);
  // v3.11: pendientes por clase de tarifa (general / Amazon). Con una sola clase = entregados − pagados, como antes.
  const tar = porClase(ent), pagT = new Map(), pendT = new Map();
  pg.forEach(p => { if(p.porT) Object.entries(p.porT).forEach(([k, n]) => pagT.set(k, (pagT.get(k) || 0) + (+n || 0))); else pagT.set("", (pagT.get("") || 0) + (+p.n || 0)); });
  new Set([...tar.keys(), ...pagT.keys()]).forEach(k => { const n = Math.max(0, (tar.get(k) || 0) - (pagT.get(k) || 0)); if(n) pendT.set(k, n); });
  const pendN = [...pendT.values()].reduce((a, n) => a + n, 0), pendV = [...pendT].reduce((a, [k, n]) => a + n * tarifaClase(k), 0);
  const loc = xn ? null : conteosLocales(rid, q), det = xn ? (xn.det || []) : loc.det, cuadre = cuadreDe(det, ent);
  // v2.93: devueltos y faltantes salen del resultado de cada salida (así llevados = suma de resultados, sin diferencias).
  return {q, ent, n: ent.length, valor: valorDe(ent), tar, pendT, pagN, pagV, pendN, pendV, dev: cuadre.dev,
    llev: det.length, llevDet: det, llevNo: xn ? (xn.no || []) : loc.no, fal: cuadre.fal, cuadre, nube: !!xn, enRuta: indiceReps().ruta.get(rid) || 0, pagos: pg};
}
/* v3.02: PAGADO DE MÁS. Si en una quincena ya pagada hoy le cuentan menos entregados de los que se le pagaron (sobre todo
   devoluciones no descargadas: se cerraron como «Entregado», se le pagaron y después volvieron a la bodega y salieron
   con otro), la diferencia se le pagó de más. También pasa al mover entregados de quincena (cambio de cortes en v2.91,
   día de salida en v2.92): ahí la otra quincena queda pendiente por lo mismo y se compensan. Solo se calcula en
   quincenas con datos completos (en el celular o traídas de la nube). Al «Marcar pagado» se descuenta del pago: queda
   un PAGO {descN, descV} en la quincena que se paga y, por cada quincena pagada de más, un PAGO de ajuste {n<0, valor<0,
   ajuste, de: id del pago, en: quincena}; «Deshacer último pago» deshace los dos. Sin cambios en Supabase. */
const qConocida = q => qLocal(q) || NUBE_Q.has(q);
const demasDe = s => Math.max(0, s.pagN - s.n);
// v3.26: sin los anticipos y descuentos que se cruzaron en el pago (no cambian lo que valió cada paquete).
const tarifaPagada = s => s.pagN > 0 ? Math.round((s.pagV - movAplicado(s.pagos)) / s.pagN) : tarifaActual();
// Guías que se le pagaron en la quincena q y hoy ya no le cuentan como entregadas (volvieron a la bodega).
function pagadasQueVolvieron(rid, q){
  const pg = pagosDe(rid, q).filter(p => p.n > 0 && !p.anula && !pagosDe(rid, q).some(x => x.anula === p.id));
  if(!pg.length) return [];
  const ultPago = pg.map(p => p.at).sort().pop(), cuentan = new Set(resumenQuincena(rid, q).ent.map(p => p.guia)), out = [];
  for(const p of PAQ.values()){
    if(cuentan.has(p.guia)) continue;
    const i = p.evs.findIndex((e, k) => e.tipo === "ENTREGADO" && (e.d || {}).rid === rid && e.at <= ultPago && quincenaDe(salidaDe(p.evs, k)) === q);
    if(i < 0) continue;
    const despues = p.evs.slice(i + 1).find(e => e.tipo === "DEVUELTO" || e.tipo === "ASIGNADO" || e.tipo === "RECIBIDO");
    out.push({p, entregada: p.evs[i].at, volvio: despues ? despues.at : "", ahora: ESTADOS[p.estado] + (p.estado === "RUTA" ? " con " + repNombre(p.rid) : p.estado === "ENTREGADO" ? " por " + repNombre(p.ultRid) : "")});
  }
  return out.sort((a, b) => a.entregada.localeCompare(b.entregada));
}
// Saldo de pagos del repartidor en todas las quincenas conocidas: pendiente, pagado de más y neto.
function saldoPagos(rid){
  const qs = new Set([...PAGOS.filter(p => p.rid === rid).map(p => p.q), ...entregadosDe(rid).map(p => quincenaDe(salidaP(p)))]);
  const filas = [];
  qs.forEach(q => { if(!qConocida(q)) return; const s = resumenQuincena(rid, q); filas.push({q, s, pend: s.pendN, demas: demasDe(s), t: tarifaPagada(s)}); });
  filas.sort((a, b) => a.q.localeCompare(b.q));
  const demasN = filas.reduce((a, f) => a + f.demas, 0), demasV = filas.reduce((a, f) => a + f.demas * f.t, 0);
  return {filas, demasN, demasV};
}
// Descuento que se aplica al pagar la quincena q: pagadas de más de OTRAS quincenas, hasta lo que se paga ahora.
function descuentoAl(rid, q, pendN){
  let quedan = pendN; const out = [];
  for(const f of saldoPagos(rid).filas){
    if(f.q === q || !f.demas || !quedan) continue;
    const k = Math.min(f.demas, quedan); out.push({q: f.q, k, t: f.t, v: k * f.t}); quedan -= k;
  }
  return {lista: out, n: out.reduce((a, x) => a + x.k, 0), v: out.reduce((a, x) => a + x.v, 0)};
}
/* v3.26: ANTICIPOS, DESCUENTOS Y BONIFICACIONES. Cada uno es un evento PAGO {n: 0, valor: 0, mov: {t, v, m}} de una quincena
   (v con signo: anticipo y descuento restan, bonificación suma). Va dentro de PAGO para no tocar Supabase, y con n y valor
   en 0 un celular sin actualizar no lo cuenta como pago. No cambian los entregados ni el «valor de la quincena»: solo lo
   que se entrega en plata.
   - Se aplican al «Marcar pagado» de su quincena; el pago guarda movQ {quincena de origen: valor aplicado}.
   - Si restan más de lo que gana, se paga $0 y lo que falta pasa a la siguiente quincena con pendientes.
   - Si su quincena ya estaba pagada, se aplican en la siguiente; una bonificación también se puede pagar sola.
   - Quitar uno, o deshacer el pago, lo anula (queda registrado). Todo se cuenta por evento vigente: repetir la anulación
     desde dos celulares no la aplica dos veces. */
const MOV_TIPO = {anticipo: ["Anticipo", -1], descuento: ["Descuento", -1], bono: ["Bonificación", 1]};
const movNombre = t => (MOV_TIPO[t] || ["Ajuste"])[0];
const pesosS = v => (v < 0 ? "−" : "+") + pesos(Math.abs(v));
function pagosVigentes(l){ const an = new Set(PAGOS.map(p => p.anula).filter(Boolean)); return l.filter(p => !p.anula && !an.has(p.id)); }
const movsDe = (rid, q) => pagosVigentes(PAGOS.filter(p => p.rid === rid && p.mov && (!q || p.q === q))).sort((a, b) => a.at.localeCompare(b.at));
const sumaMovQ = p => p.movQ ? Object.values(p.movQ).reduce((a, v) => a + (+v || 0), 0) : 0;
const movAplicado = pagos => pagosVigentes(pagos).reduce((a, p) => a + sumaMovQ(p), 0);
// Saldo sin aplicar por quincena de origen: registrado − aplicado en pagos vigentes.
function saldosMov(rid){
  const m = new Map(), add = (q, v) => m.set(q, (m.get(q) || 0) + v);
  movsDe(rid).forEach(p => add(p.q, p.mov.v));
  if(m.size) pagosVigentes(PAGOS.filter(p => p.rid === rid && p.movQ)).forEach(p => Object.entries(p.movQ).forEach(([q, v]) => add(q, -(+v || 0))));
  return [...m].filter(([, v]) => v).sort((a, b) => a[0].localeCompare(b[0]));
}
// Quincena en la que se aplica un saldo: la suya si tiene algo por pagar; si no, la siguiente que tenga; si no hay, la suya.
function destinoMov(rid, q){
  if(resumenQuincena(rid, q).pendN) return q;
  const sig = [...new Set(entregadosDe(rid).map(p => quincenaDe(salidaP(p))))].filter(x => x > q && qConocida(x)).sort();
  return sig.find(x => resumenQuincena(rid, x).pendN) || q;
}
/* Cuenta de lo que se entrega al pagar la quincena: pendiente − pagado de más ± anticipos, descuentos y bonificaciones.
   {d: descuento de pagadas de más, base, l: [{q, v}] aplicado por origen, mov: suma, total, resto: lo que no alcanzó (≤ 0)} */
function cuentaPago(rid, q, s){
  const d = s.pendN ? descuentoAl(rid, q, s.pendN) : {n: 0, v: 0, lista: []}, base = Math.max(0, s.pendV - d.v);
  const sal = saldosMov(rid).filter(([o]) => destinoMov(rid, o) === q);
  let quedan = base + sal.reduce((a, [, v]) => a + Math.max(0, v), 0), resto = 0; const l = [];
  sal.forEach(([o, v]) => { const x = v > 0 ? v : -Math.min(-v, quedan); if(v < 0){ quedan += x; resto += v - x; } if(x) l.push({q: o, v: x}); });
  const mov = l.reduce((a, x) => a + x.v, 0);
  return {d, base, l, mov, total: base + mov, resto};
}
// Renglones para mostrar: los de esta quincena y lo que viene de otra.
const lineasMov = (q, c, movs) => [...movs.map(p => ({id: p.id, at: p.at, t: movNombre(p.mov.t), v: p.mov.v, m: p.mov.m, por: p.por})), ...c.l.filter(x => x.q !== q).map(x => ({t: "Saldo de " + nombreQuincena(x.q), v: x.v, m: ""}))];
const txtCuentaPago = (q, c) => (c.l.length ? `${pesos(c.base)} ${c.l.map(x => pesosS(x.v).replace(/^(.)/, "$1 ") + (x.q === q ? "" : ` (de ${nombreQuincena(x.q)})`)).join(" ")} = ${pesos(c.total)}` : "");
const txtResto = c => c.resto ? `${pesos(-c.resto)} no alcanzan a descontarse en este pago: pasan a la siguiente quincena.` : "";
const ultPagoDe = pagos => pagosVigentes(pagos).filter(p => p.n > 0 || p.movQ).pop();
async function registrarMov(rid){
  if(motivoNoPaga()){ toast(motivoNoPaga()); return; }
  const q = qSel, r = REPS.get(rid), num = x => Number(String(x).replace(/[^\d]/g, ""));
  const v = await pedir({title: "Anticipo o descuento", msg: `${r.nombre} · quincena ${nombreQuincena(q)}.\nEl repartidor ve el valor y el motivo en su liquidación.`,
    fields: [{id: "t", label: "Qué es", type: "select", options: [["anticipo", "Anticipo (ya se le entregó plata)"], ["descuento", "Descuento (paquete perdido, daño…)"], ["bono", "Bonificación (se le suma)"]]},
      {id: "v", label: "Valor en pesos", type: "text", num: true, max: 12, ph: "50000"}, {id: "m", label: "Motivo (sin datos del cliente)", type: "text", max: 80}],
    yes: "Guardar", check: x => /[-,]/.test(x.v) || !(num(x.v) > 0) ? "Escribe el valor en pesos, sin signos ni decimales." : num(x.v) > 5000000 ? "El valor máximo es $5.000.000." : !x.m.trim() ? "Escribe el motivo." : ""});
  if(!v) return;
  const val = num(v.v) * MOV_TIPO[v.t][1];
  registrar("PAGO", null, {rid, q, n: 0, valor: 0, tarifa: tarifaActual(), mov: {t: v.t, v: val, m: v.m.trim()}});
  if(typeof programarLiq === "function") programarLiq(rid, [q, destinoMov(rid, q)]);
  toast(`${movNombre(v.t)} registrado: ${r.nombre} · ${pesosS(val)}.`);
  abrirPagos();
}
function quitarMov(id){
  const p = PAGOS.find(x => x.id === id); if(!p || !p.mov) return;
  if(motivoNoPaga()){ toast(motivoNoPaga()); return; }
  // Si ya se había cruzado en un pago, el saldo queda al contrario y se corrige en el siguiente.
  const usado = !saldosMov(p.rid).some(([q, v]) => q === p.q && Math.sign(v) === Math.sign(p.mov.v) && Math.abs(v) >= Math.abs(p.mov.v));
  if(!confirm(`¿Quitar ${movNombre(p.mov.t).toLowerCase()} de ${pesosS(p.mov.v)} a ${repNombre(p.rid)} (${p.mov.m})?${usado ? "\nYa se tuvo en cuenta en un pago: la diferencia se corrige en el siguiente." : ""}\nQueda registrado que se quitó.`)) return;
  registrar("PAGO", null, {rid: p.rid, q: p.q, n: 0, valor: 0, tarifa: tarifaActual(), anula: p.id});
  if(typeof programarLiq === "function") programarLiq(p.rid, [p.q, destinoMov(p.rid, p.q)]);
  pgUlt = p.rid; toast("Quitado."); abrirPagos();
}
const txtMovPago = p => p.movQ && sumaMovQ(p) ? `${sumaMovQ(p) < 0 ? "Con anticipos y descuentos" : "Con bonificación"} (${pesosS(sumaMovQ(p))})` : "";
const txtPagoAj = p => [txtPagoAj0(p), txtMovPago(p)].filter(Boolean).join(" · ");
const txtPagoAj0 = p => p.ajuste ? `Descuento de ${-p.n} pagada(s) de más (se descontó en ${p.en ? nombreQuincena(p.en) : "otro pago"})` : p.descN ? `Pago con descuento de ${p.descN} pagada(s) de más (−${pesos(p.descV)})` : "";
// Acumulado pendiente de todas las quincenas con datos en este celular.
function pendienteTotal(rid){
  const qs = new Set(entregadosDe(rid).map(p => quincenaDe(salidaP(p))));
  let n = 0, valor = 0; qs.forEach(q => { const s = resumenQuincena(rid, q); n += s.pendN; valor += s.pendV; });
  return {n, valor};
}

/* v3.18: POR OPERADOR (Xcargo, iMile, Prochip, Amazon…): cuántas llevó, entregó, devolvió, tiene en ruta y cuánto vale
   cada uno. Sale de los mismos conteos de la quincena (llevDet y ent), así que cada columna suma el total de Pagos y de
   la liquidación. «otros» = faltantes, volvieron a salir, las terminó otro, volvieron a la bodega (CAT_CORTO). */
const CAT_CORTO = {fal: "faltantes", otraSalida: "volvieron a salir otro día", otro: "las terminó otro repartidor", bodega: "volvieron a la bodega sin registrar devolución"};
function porOperador(s){
  const m = new Map(), fila = e => m.get(e) || (m.set(e, {emp: e, llev: 0, ent: 0, dev: 0, ruta: 0, otros: 0, valor: 0, tarifa: tarifaClase(EMP_TARIFA.includes(e) ? e : "")}), m.get(e));
  s.llevDet.forEach(x => { const o = fila(x.emp || ""); o.llev++; if(x.cat === "dev" || x.cat === "ruta") o[x.cat]++; else if(x.cat !== "ent") o.otros++; });
  s.ent.forEach(p => { const o = fila(empPago(p)); o.ent++; o.valor += tarifaDe(p); });
  return [...m.values()].sort((a, b) => (!a.emp) - (!b.emp) || EMPRESAS.indexOf(a.emp) - EMPRESAS.indexOf(b.emp));
}
const nomOperador = e => e === "Otra" ? "Otro operador" : e || "Sin operador";
const totOperador = l => l.reduce((a, o) => { ["llev", "ent", "dev", "ruta", "otros", "valor"].forEach(k => a[k] += o[k]); return a; }, {llev: 0, ent: 0, dev: 0, ruta: 0, otros: 0, valor: 0});
/* v3.31: Xcargo e iMile son lo mismo para el pago (misma tarifa general): salen sumados en una fila, con lo entregado de
   cada uno debajo (partes). Solo al mostrar: porOperador, la tarifa y lo que se paga no cambian. */
const EMP_JUNTAS = ["Xcargo", "iMile"], NOM_JUNTAS = EMP_JUNTAS.join(" + ");
function juntarOperadores(l){
  const x = l.filter(o => EMP_JUNTAS.includes(o.emp));
  if(x.length < 2 || x.some(o => o.tarifa !== x[0].tarifa)) return l;
  const i = l.indexOf(x[0]), junta = {emp: NOM_JUNTAS, ...totOperador(x), tarifa: x[0].tarifa, partes: x};
  return [...l.slice(0, i), junta, ...l.slice(i + 1).filter(o => !x.includes(o))];
}
const txtPartes = o => o.partes ? "Entregó: " + o.partes.map(p => `${p.emp} ${p.ent} de ${p.llev}`).join(" · ") : "";
// Columnas: [campo, título]. «Otros» solo sale si hay alguno.
const colsOperador = t => [["llev", "Llevó"], ["ent", "Entregó"], ["dev", "Devolvió"], ["ruta", "En ruta"], ...(t.otros ? [["otros", "Otros"]] : [])];
// Lo que no se explica solo con la tabla: qué son «Otros» y entregadas sin despacho en la quincena.
function notaOperador(s){
  const c = s.cuadre, ot = Object.keys(CAT_CORTO).filter(k => c[k]).map(k => `${CAT_CORTO[k]} ${c[k]}`);
  return [ot.length ? `Otros (no se pagan aquí): ${ot.join(" · ")}.` : "", c.sinSalida ? `${c.sinSalida} entregada(s) sin despacho registrado: se pagan, pero no están en «Llevó».` : ""].filter(Boolean).join(" ");
}
const htmlOperador = (s, cls) => tablaOperador(porOperador(s), cls, notaOperador(s));
function tablaOperador(l, cls, nota){
  if(!l.length) return `<p class="hint" style="margin:0">Sin movimientos en esta quincena.</p>`;
  l = juntarOperadores(l);
  const t = totOperador(l), cols = colsOperador(t);
  const celda = (o, k) => `<td class="n${k === "ent" ? " opEnt" : ""}${o[k] ? "" : " cero"}">${o[k]}</td>`;
  return `<table class="opTb ${cls}${t.otros ? " opOtros" : ""}"><thead><tr><th>Operador</th>${cols.map(([, x]) => `<th class="n">${x}</th>`).join("")}<th class="n">Se paga</th></tr></thead>
    <tbody>${l.map(o => `<tr data-emp="${esc(o.emp)}"><td><span class="opNom em-${esc(o.emp.toLowerCase())}">${esc(nomOperador(o.emp))}</span>${o.partes ? `<small class="opPartes">${esc(txtPartes(o))}</small>` : ""}</td>${cols.map(([k]) => celda(o, k)).join("")}<td class="n opVal"><b>${pesos(o.valor)}</b>${o.ent ? `<small>${o.ent} × ${pesos(o.tarifa)}</small>` : ""}</td></tr>`).join("")}
      ${l.length > 1 ? `<tr class="plTot"><td>Total</td>${cols.map(([k]) => celda(t, k)).join("")}<td class="n opVal"><b>${pesos(t.valor)}</b></td></tr>` : ""}</tbody></table>
    ${nota ? `<p class="${cls.includes("plTb") ? "liqNota" : "hint"} opNota">${esc(nota)}</p>` : ""}`;
}
// v3.25: suma de varios repartidores, una fila por operador (total general de Pagos). Mismo orden que porOperador.
function sumarOperadores(listas){
  const m = new Map();
  listas.flat().forEach(o => { const a = m.get(o.emp); m.set(o.emp, a ? {...a, ...totOperador([a, o])} : {...o}); });
  return [...m.values()].sort((a, b) => (!a.emp) - (!b.emp) || EMPRESAS.indexOf(a.emp) - EMPRESAS.indexOf(b.emp));
}
const textoOperador = s => juntarOperadores(porOperador(s)).map(o => `• ${nomOperador(o.emp)}: llevó ${o.llev}, entregó ${o.ent}, devolvió ${o.dev}${o.ruta ? `, en ruta ${o.ruta}` : ""}${o.otros ? `, otros ${o.otros}` : ""} → ${o.ent} × ${pesos(o.tarifa)} = ${pesos(o.valor)}${o.partes ? ` (${txtPartes(o)})` : ""}`).join("\n");

/* v3.26: MARCAR Y DESHACER PAGOS, SOLO EL ADMINISTRADOR. En cada celular el primer usuario queda como administrador de
   ESE celular, así que no basta con USER.admin: si está conectado a la nube, la cuenta de la nube también debe serlo. */
function motivoNoPaga(){
  if(!USER.admin) return "Solo el administrador marca o deshace pagos.";
  if(syncOn() && sync.rol && sync.rol !== "admin") return `Solo el administrador marca o deshace pagos: este equipo está conectado con la cuenta de ${sync.nombre || sync.email}, que no es de administrador (☰ → Equipo).`;
  return "";
}
/* v3.26: REVISIÓN ANTES DE PAGAR. Junta lo que todavía puede cambiar el valor de la quincena. Solo avisa: no cambia
   conteos ni impide pagar. Sale de los mismos datos de cada tarjeta (resumenQuincena). */
function avisosDe(s){
  const pagan = new Set(s.ent.map(p => p.guia));
  return {
    ruta: s.llevDet.filter(x => x.cat === "ruta").map(x => ({guia: x.guia, txt: "salió " + fechaHora(x.at)})),
    // Volvió y no se registró la devolución, o se cerró como entregada y hoy no le cuenta. Si otro la llevó y la entregó
    // no es aviso: ya se le paga solo al último que la entrega.
    volvio: s.llevDet.filter(x => x.cat === "bodega" || (x.cat === "ent" && !pagan.has(x.guia))).map(x => ({guia: x.guia, txt: x.cat === "ent" ? "Se cerró como entregada, pero hoy no le cuenta" : x.fin})),
    sinOp: s.ent.filter(p => ["", "Otra"].includes(empPago(p))).map(p => ({guia: p.guia, txt: "se paga a " + pesos(tarifaDe(p))})),
    sinSal: s.cuadre.sinSalida
  };
}
const txtAvisosRep = s => { const a = avisosDe(s); return [a.ruta.length ? `${a.ruta.length} en ruta sin liquidar` : "", a.volvio.length ? `${a.volvio.length} ${a.volvio.length === 1 ? "volvió" : "volvieron"} a la bodega sin registrar devolución` : "", a.sinOp.length ? `${a.sinOp.length} sin operador reconocido` : ""].filter(Boolean); };
function revisionPago(filas, q){
  const out = [], av = filas.map(f => ({r: f.r, a: avisosDe(f.s)}));
  const suma = k => { const l = av.filter(x => x.a[k].length).map(x => ({nombre: x.r.nombre, l: x.a[k]})).sort((a, b) => b.l.length - a.l.length); return {l, n: l.reduce((a, x) => a + x.l.length, 0)}; };
  const quienes = l => l.slice(0, 3).map(x => `${x.nombre}: ${x.l.length}`).join(" · ") + (l.length > 3 ? ` · y ${l.length - 3} más` : "");
  const fila = (k, mal, bien, tit) => { const x = suma(k); out.push(x.n ? {k, mal: true, t: mal(x.n), d: quienes(x.l), l: x.l, tit} : {k, t: bien}); };
  const [, fin] = rangoQuincena(q);
  if(Date.now() < fin.getTime()) out.push({k: "fin", info: true, t: `La quincena va hasta el ${textoFecha(new Date(fin.getTime() - 1))}: el valor todavía puede subir.`});
  if(!qConocida(q)) out.push({k: "nube", mal: true, t: "Los datos de esta quincena están incompletos en este equipo.", d: "Usa «Traer de la nube» antes de pagar."});
  fila("ruta", n => `${n} en ruta sin liquidar`, "Todo lo que salió está liquidado", "En ruta sin liquidar");
  const deHoy = filas.reduce((n, f) => n + f.s.llevDet.filter(x => x.cat === "ruta" && diaDe(x.at) === hoy()).length, 0), ru = out.find(x => x.k === "ruta");
  if(ru.mal && deHoy) ru.t += ` (${deHoy} de hoy)`;
  fila("volvio", n => `${n} ${n === 1 ? "volvió" : "volvieron"} a la bodega sin registrar devolución`, "Nada volvió sin su devolución", "Volvieron a la bodega");
  fila("sinOp", n => `${n} entregada${n === 1 ? "" : "s"} sin operador reconocido`, "Todas las entregadas tienen operador", "Entregadas sin operador reconocido");
  if(!syncOn()) out.push({k: "sinc", mal: true, t: "Este equipo no está conectado a la nube.", d: "Solo cuenta lo escaneado aquí."});
  else {
    const pend = pendientesSubir().length, min = sync.last ? minDesde(sync.last) : null;
    if(pend || min == null || min >= CEL_ATASCO || !navigator.onLine) out.push({k: "sinc", mal: true, t: "Este equipo no está al día con la nube.", d: `${pend ? pend + " lectura(s) por subir. " : ""}${min == null ? "Aún no ha sincronizado." : "Última sincronización " + txtMin(min) + "."}`});
    else out.push({k: "sinc", t: "Este equipo está al día con la nube"});
    if(esAdminNube()){
      if(!celLista) out.push({k: "cels", info: true, t: celError ? "No se pudo revisar a los otros celulares." : "Revisando los otros celulares…", d: celError});
      else { const pas = minDesde(celLista.at), l = celLista.filas.filter(f => f.dev !== DEV_ID).map(f => { const x = {...f, hace_min: f.hace_min + pas}; return {x, e: estadoCel(x)}; }).filter(o => o.e.k === "mal" || o.e.k === "viejo" || (o.x.reporta && o.x.pend));
        out.push(l.length ? {k: "cels", mal: true, t: `${l.length} celular(es) por revisar`, d: l.map(o => `${o.x.usuario || o.x.cuenta || "Sin nombre"}: ${o.x.pend ? o.x.pend + " sin subir" : o.e.t.toLowerCase()}`).join(" · "), equipo: true} : {k: "cels", t: "Ningún otro celular reporta lecturas sin subir"}); }
    }
  }
  return out;
}
let pgFilas = [], pgRevAbierta = false;
function pintarRevision(){
  const box = $("pgRev"); if(!box) return;
  const l = revisionPago(pgFilas, qSel), n = l.filter(x => x.mal).length;
  box.className = "pgRev plegable" + (n ? " hay" : ""); box.open = pgRevAbierta;
  box.innerHTML = `<summary><b>${n ? `Revisar antes de pagar · ${n} aviso${n > 1 ? "s" : ""}` : "✓ Revisado: sin avisos para pagar"}</b></summary>
    <ul class="pgRevL">${l.map(x => `<li data-k="${x.k}" class="${x.mal ? "mal" : x.info ? "info" : "ok"}"><span><b>${esc(x.t)}</b>${x.d ? `<small>${esc(x.d)}</small>` : ""}</span>${x.l || x.equipo ? `<button type="button" class="small" data-rev="${x.k}">Ver</button>` : ""}</li>`).join("")}</ul>
    <p class="hint">Solo avisa: no cambia los conteos ni impide pagar. Lo que nadie escaneó no se puede ver aquí.</p>`;
  box.querySelectorAll("button[data-rev]").forEach(b => b.onclick = () => {
    const x = l.find(y => y.k === b.dataset.rev);
    if(x.equipo){ $("dlgLista").close(); abrirEquipo(); $("tmCels").scrollIntoView({block: "start"}); return; }
    mostrarListado(`${x.tit} · ${nombreQuincena(qSel)}`, `<p class="hint" style="margin:0">Toca una guía para ver su recorrido.</p>${x.l.map(o => `<h3 class="pgRevRep">${esc(o.nombre)} (${o.l.length})</h3>
      <ol class="pgGuias">${o.l.map(g => `<li data-guia="${esc(g.guia)}"><b>${esc(g.guia)}</b> <span class="hint">${esc(g.txt)}</span></li>`).join("")}</ol>`).join("")}`, [["Volver a Pagos", abrirPagos]]);
  });
}

let qSel = quincenaAPagar();
/* v3.06: filtro por repartidor en Pagos. Solo en memoria (no en prefs): al volver a abrir la app se ven todos, para que
   nadie encuentre la lista filtrada sin darse cuenta. */
let pgRepSel = "";
/* v3.26: lista corta. Cada repartidor es una fila que se abre al tocarla (pgAbiertas), con filtro por estado del pago
   (pgEst). Con 3 o menos en la lista salen abiertos. Todo en memoria, como el filtro por repartidor. */
let pgEst = "", pgUlt = "", pgTocadas = new Map();
const PG_EST = [["", "Todos", f => f.mov], ["pend", "Por pagar", f => f.porPagar], ["pag", "Pagados", f => f.s.pagN > 0 && !f.porPagar], ["sin", "Sin movimiento", f => !f.mov]];
function abrirPagos(){
  const volvia = $("dlgLista").open && $("ltTitle").textContent !== "Pagos a repartidores";
  $("dlgLista").classList.remove("conPlanilla");
  const qs = quincenasRecientes(6); if(!qs.includes(qSel)) qSel = qs[0];
  const reps = [...REPS.values()].filter(r => r.activo || entregadosDe(r.rid, qSel).length || pagosDe(r.rid, qSel).length).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  if(pgRepSel && !reps.some(r => r.rid === pgRepSel)) pgRepSel = "";
  const filas = reps.filter(r => !pgRepSel || r.rid === pgRepSel).map(r => ({r, s: resumenQuincena(r.rid, qSel), t: pendienteTotal(r.rid), sal: saldoPagos(r.rid)}));
  filas.forEach(f => { f.movs = movsDe(f.r.rid, qSel); f.c = cuentaPago(f.r.rid, qSel, f.s); f.desc = f.c.d; f.pagar = f.c.total; f.porPagar = f.s.pendN > 0 || f.pagar > 0;
    f.mov = !!(f.s.n || f.s.llev || f.s.pagN || f.s.enRuta || f.sal.demasN || f.t.n || f.movs.length || f.c.l.length); });
  pgFilas = filas;
  const noPaga = motivoNoPaga();
  if(pgEst && !filas.some(PG_EST.find(e => e[0] === pgEst)[2])) pgEst = "";
  const lista = pgRepSel ? filas : filas.filter(PG_EST.find(e => e[0] === pgEst)[2]);
  const abierta = rid => pgTocadas.has(rid) ? pgTocadas.get(rid) : lista.length <= 3;
  // v3.02: «por pagar» ya con el descuento de lo pagado de más en otras quincenas.
  const tot = filas.reduce((a, f) => ({n: a.n + f.s.n, valor: a.valor + f.s.valor, pend: a.pend + f.pagar, pag: a.pag + f.s.pagV, mov: a.mov + f.c.mov}), {n: 0, valor: 0, pend: 0, pag: 0, mov: 0});
  mostrarListado("Pagos a repartidores", `
    <label>Quincena<select id="pgQ">${qs.map(q => `<option value="${q}"${q === qSel ? " selected" : ""}>${nombreQuincena(q)} · se paga el ${textoFecha(fechaPago(q))}${q === quincenaAPagar() ? " (la que toca)" : ""}</option>`).join("")}</select></label>
    <label>Repartidor<select id="pgRep"><option value="">Todos (${reps.length})</option>${reps.map(r => `<option value="${esc(r.rid)}"${r.rid === pgRepSel ? " selected" : ""}>${esc(r.nombre)}</option>`).join("")}</select></label>
    ${(() => { const fp = fechaPago(qSel), hoy0 = new Date(); hoy0.setHours(0, 0, 0, 0);
      const venc = hoy0 > fp && tot.pend > 0, esHoy = hoy0.getTime() === fp.getTime();
      return `<p class="${venc ? "alerta" : "hint"}" style="margin:0">Día de pago: <b>${textoFecha(fp)}</b>${esHoy ? " (hoy)" : venc ? ` · ⚠ quedan ${pesos(tot.pend)} sin pagar` : ""}</p>`; })()}
    <details class="pgRev plegable" id="pgRev"></details>
    <div class="row" style="align-items:center"><span class="hint">Tarifa: <b id="pgTarifa">${pesos(tarifaActual())}</b> por entregado</span>${USER.admin ? `<button type="button" class="small" id="pgCambiar">Cambiar tarifa</button>` : ""}</div>
    <div class="row" style="align-items:center">${EMP_TARIFA.map(e => `<span class="hint">${e}: <b id="pgTarifa${e}">${pesos(tarifaClase(e))}</b> por entregado${TARIFA_EMP[e] && TARIFA_EMP[e].v > 0 ? "" : " (la general)"}</span>${USER.admin ? `<button type="button" class="small" data-tarifa="${e}">Tarifa ${e}</button>` : ""}`).join("")}</div>
    ${typeof publicarTodos === "function" ? `<div class="row pgPubRow"><button type="button" class="small" id="pgPub">Publicar a todos en «Mis pagos»</button><span class="hint">Cada repartidor ve su liquidación, día por día, en su app. Se publica sola una vez al día y al cerrar liquidaciones o marcar pagos.</span></div>` : ""}
    ${pgRepSel ? `<p class="hint pgFiltro" style="margin:0">Totales solo de <b>${esc(repNombre(pgRepSel))}</b>. «Planilla por día» = lo que se le paga por cada fecha de salida.</p>` : ""}
    <div class="kpis pgKpis" id="pgTot">
      <div class="kpi"><b>${tot.n}</b><span>entregados</span></div>
      <div class="kpi zone"><b>${pesos(tot.valor)}</b><span>valor quincena</span></div>
      <div class="kpi ok"><b>${pesos(tot.pag)}</b><span>pagado</span></div>
      <div class="kpi"><b>${pesos(tot.pend)}</b><span>por pagar</span></div>
    </div>
    ${tot.mov ? `<p class="hint" id="pgTotMov" style="margin:0">«Por pagar» ya incluye <b>${pesosS(tot.mov)}</b> de anticipos, descuentos y bonificaciones.</p>` : ""}
    ${pgRepSel ? "" : `<section class="pgTotOp" id="pgTotOp"><div class="pgHead"><b>Total por operador</b><span class="hint">todos los repartidores</span></div>
      ${(l => tablaOperador(l, "pgOps", totOperador(l).otros ? "Otros (no se pagan aquí): faltantes, volvieron a salir o las terminó otro. El detalle está en cada repartidor." : ""))(sumarOperadores(filas.map(f => porOperador(f.s))))}</section>`}
    <p class="hint" style="margin:0">Solo se pagan los entregados. Devoluciones, faltantes y lo que sigue en ruta no se cuentan. «Liquidación» = hoja para revisar, imprimir y compartir el pago de cada uno.</p>
    ${qLocal(qSel) ? "" : NUBE_Q.has(qSel) ? `<p class="hint" id="pgNubeOk" style="margin:0">☁ Datos de esta quincena traídos de la nube.</p>`
      : `<div class="alerta" id="pgNubeAviso" style="margin:0">Esta quincena es de hace más de un mes: el celular ya no guarda todos sus paquetes y los conteos pueden salir incompletos. ${syncOn() ? `<button type="button" class="small primary" id="pgNube">Traer de la nube</button>` : "Conecta la nube (☰ → Equipo) para verla completa."}</div>`}
    ${(() => { const dm = filas.filter(f => f.sal.demasN); return dm.length ? `<div class="alerta pgDemasTot" style="margin:0">⚠ <b>Pagado de más:</b> ${dm.map(f => `${esc(f.r.nombre)} ${f.sal.demasN} = ${pesos(f.sal.demasV)}`).join(" · ")}. Se descuenta solo al marcar su próximo pago.</div>` : ""; })()}
    ${noPaga ? `<p class="hint" id="pgNoPaga" style="margin:0">${esc(noPaga)}</p>` : ""}
    ${pgRepSel ? "" : `<div class="boOrden pgEst" id="pgEst" role="group" aria-label="Mostrar">${PG_EST.map(([k, tx, fn]) => [k, tx, filas.filter(fn).length]).filter(([k, , n]) => n || !k).map(([k, tx, n]) => `<button type="button" data-est="${k}" aria-pressed="${k === pgEst}">${tx} (${n})</button>`).join("")}</div>`}
    <div class="pgLista">${lista.map(({r, s, t, sal, desc: d, pagar, c, movs, porPagar}) => `
      <details class="pgCard" data-rid="${esc(r.rid)}"${abierta(r.rid) ? " open" : ""}>
        <summary><span class="pgHead"><b>${esc(r.nombre)}</b><span class="pgValor">${pesos(s.valor)}</span></span>
          <span class="pgSub">${s.n} entregado${s.n === 1 ? "" : "s"}${porPagar ? ` · <b class="pgPend">por pagar ${pesos(pagar)}</b>` : s.pagN ? ` · <b class="pgOk">✓ pagado</b>` : ""}${demasDe(s) ? " · ⚠ pagado de más" : ""}</span></summary>
        <div class="pgBody">
        ${htmlOperador(s, "pgOps")}
        <div class="hint pgEstado">${s.pagN ? `Pagado: ${s.pagN} = ${pesos(s.pagV)}` : "Sin pagos en esta quincena"}${s.pendN ? ` · <b class="pgPend">Pendiente: ${s.pendN} = ${pesos(s.pendV)}</b>` : demasDe(s) ? "" : s.n ? " · ✓ al día" : ""}</div>
        ${s.enRuta !== s.cuadre.ruta ? `<div class="hint">En ruta ahora, contando otras quincenas: ${s.enRuta}.</div>` : ""}
        ${s.llevNo.length ? `<div class="hint">${s.llevNo.length} guía(s) escaneadas a su nombre por error (pasaron a otro el mismo día) no cuentan como llevadas.</div>` : ""}
        ${t.n > s.pendN ? `<div class="hint">Acumulado pendiente (todas las quincenas): <b>${t.n} = ${pesos(t.valor)}</b></div>` : ""}
        ${demasDe(s) ? `<div class="pgDemas">⚠ <b>Pagado de más en esta quincena: ${demasDe(s)} = ${pesos(demasDe(s) * tarifaPagada(s))}</b>. Se le pagaron y hoy ya no le cuentan como entregadas (volvieron a la bodega: devoluciones no descargadas).</div>` : ""}
        ${(() => { return d.n ? `<div class="pgDemas">Al marcar pagado se descuentan <b>${d.n} = ${pesos(d.v)}</b> pagadas de más en ${d.lista.map(x => nombreQuincena(x.q)).join(", ")}: a pagar <b>${pesos(Math.max(0, s.pendV - d.v))}</b>.</div>` : sal.demasN && !demasDe(s) ? `<div class="pgDemas">Tiene <b>${sal.demasN} = ${pesos(sal.demasV)}</b> pagados de más en otra quincena: se descuentan en su próximo pago.</div>` : ""; })()}
        ${movs.length || c.l.length || c.resto ? `<div class="pgMovs"><b>Anticipos, descuentos y bonificaciones</b>
          <ul>${lineasMov(qSel, c, movs).map(x => `<li><span>${esc(x.t)}${x.m ? ": " + esc(x.m) : ""}${x.at ? `<small>${esc(fechaHora(x.at))} · ${esc(x.por || "")}</small>` : ""}</span><b class="${x.v < 0 ? "resta" : "suma"}">${pesosS(x.v)}</b>${x.id && !noPaga ? `<button type="button" class="small" data-qmov="${esc(x.id)}">Quitar</button>` : ""}</li>`).join("")}</ul>
          ${c.l.length ? `<p class="pgCuentaP">A pagar: ${txtCuentaPago(qSel, c)}</p>` : movs.length && !c.resto ? `<p class="hint">Ya se tuvieron en cuenta en un pago${porPagar ? "" : " o se aplican en la siguiente quincena"}.</p>` : ""}${c.resto ? `<p class="hint">${esc(txtResto(c))}</p>` : ""}</div>` : ""}
        <div class="row">
          ${porPagar && !noPaga ? `<button type="button" class="small primary" data-a="pagar">Marcar pagado ${pesos(pagar)}</button>` : ""}
          ${demasDe(s) ? `<button type="button" class="small" data-a="demas">Ver pagadas de más</button>` : ""}
          ${ultPagoDe(s.pagos) && !noPaga ? `<button type="button" class="small" data-a="deshacer">Deshacer último pago</button>` : ""}
          ${noPaga ? "" : `<button type="button" class="small" data-a="mov">Anticipo o descuento</button>`}
          ${s.n || s.llev || s.pagN || movs.length ? `<button type="button" class="small" data-a="liq">Liquidación</button>` : ""}
          ${s.dev ? `<button type="button" class="small" data-a="devs">Ver devoluciones (${s.dev})</button>` : ""}
          ${s.n ? `<button type="button" class="small" data-a="ver">Ver guías</button>` : ""}
          ${s.llev || s.n ? `<button type="button" class="small" data-a="dias">Planilla por día</button>` : ""}
        </div></div>
      </details>`).join("") || `<p class="hint">${reps.length ? "Nadie tiene movimientos en esta quincena." : "No hay repartidores."}</p>`}</div>`,
    [["Excel de la quincena", () => excelQuincena(qSel)], ["Cerrar", () => $("dlgLista").close()]]);
  $("pgQ").onchange = e => { qSel = e.target.value; abrirPagos(); };
  $("pgRep").onchange = e => { pgRepSel = e.target.value; abrirPagos(); };
  pintarRevision();
  $("pgRev").addEventListener("click", e => { if(e.target.closest("summary")) pgRevAbierta = !$("pgRev").open; });
  if(esAdminNube()) leerCelulares().then(pintarRevision);
  if($("pgEst")) $("pgEst").querySelectorAll("button").forEach(b => b.onclick = () => { pgEst = b.dataset.est; abrirPagos(); });
  $("ltBody").querySelectorAll(".pgCard > summary").forEach(x => x.addEventListener("click", () => { const c = x.parentElement; pgTocadas.set(c.dataset.rid, !c.open); }));
  // Al volver de la liquidación, las guías o la planilla: a la fila del mismo repartidor, no al comienzo de la lista.
  if(volvia && pgUlt && !pgRepSel){ const c = $("ltBody").querySelector(`.pgCard[data-rid="${CSS.escape(pgUlt)}"]`); if(c) c.scrollIntoView({block: "center"}); }
  pgUlt = "";
  if($("pgPub")) $("pgPub").onclick = async () => {
    const n = publicarTodos(); clearTimeout(liqTimer);
    try{ await subirLiquidaciones(); }catch(e){ toast("No se pudo publicar: " + (e.message || e)); return; }
    toast(liqFalta ? "«Mis pagos» aún no está activo en la nube: falta correr supabase/liquidaciones.sql." : !syncOn() ? "Conecta la nube (☰ → Equipo) para publicar." :
      Object.keys(store.get(LIQ_KEY) || {}).length ? `Quedó pendiente: se publicará con la próxima sincronización (${n} repartidor(es)).` : `Publicada la liquidación de ${n} repartidor(es) en «Mis pagos».`);
  };
  if($("pgCambiar")) $("pgCambiar").onclick = () => cambiarTarifa();
  $("ltBody").querySelectorAll("button[data-tarifa]").forEach(b => b.onclick = () => cambiarTarifa(b.dataset.tarifa));
  if($("pgNube")) $("pgNube").onclick = () => traerQuincenaNube(qSel);
  $("ltBody").querySelectorAll("button[data-qmov]").forEach(b => b.onclick = () => quitarMov(b.dataset.qmov));
  $("ltBody").querySelectorAll(".pgCard button[data-a]").forEach(b => b.onclick = () => accionPago(b.dataset.a, b.closest(".pgCard").dataset.rid));
}
function accionPago(a, rid){
  const r = REPS.get(rid), s = resumenQuincena(rid, qSel);
  pgUlt = rid; pgTocadas.set(rid, true);
  if((a === "pagar" || a === "deshacer") && motivoNoPaga()){ toast(motivoNoPaga()); return; }
  if(a === "mov"){ registrarMov(rid); return; }
  if(a === "pagar"){
    // v3.02: si se le pagó de más en otra quincena, se descuenta de este pago (no se le paga dos veces la misma guía).
    const c = cuentaPago(rid, qSel, s), d = c.d, total = c.total, ojo = txtAvisosRep(s);
    if(!s.pendN && !total) return;
    if(!confirm(`¿Registrar el pago a ${r.nombre}?\n${txtEntregados(s.pendT, s.pendN)} = ${pesos(s.pendV)}\nQuincena ${nombreQuincena(qSel)}.` +
      (d.n ? `\nDescuento: ${d.n} pagada(s) de más en ${d.lista.map(x => nombreQuincena(x.q)).join(", ")} = −${pesos(d.v)}` : "") +
      (c.l.length ? `\nAnticipos, descuentos y bonificaciones: ${pesosS(c.mov)}` : "") + (c.resto ? `\n${txtResto(c)}` : "") + (d.n || c.l.length ? `\nA pagar: ${pesos(total)}` : "") + (ojo.length ? `\n\n⚠ Sin resolver: ${ojo.join("; ")}.` : ""))) return;
    const pago = registrar("PAGO", null, {rid, q: qSel, n: s.pendN, valor: total, tarifa: tarifaActual(), porT: Object.fromEntries(s.pendT), ...(d.n ? {descN: d.n, descV: d.v} : {}), ...(c.l.length ? {movQ: Object.fromEntries(c.l.map(x => [x.q, x.v]))} : {})});
    d.lista.forEach(x => registrar("PAGO", null, {rid, q: x.q, n: -x.k, valor: -x.v, tarifa: x.t, ajuste: true, de: pago.id, en: qSel}));
    toast(`Pago registrado: ${r.nombre} · ${pesos(total)}${d.n ? ` (con descuento de ${pesos(d.v)})` : ""}.`);
  } else if(a === "deshacer"){
    const ult = ultPagoDe(s.pagos);
    if(!ult){ toast("No hay pagos para deshacer."); return; }
    if(!confirm(`¿Deshacer el pago de ${pesos(ult.valor)} a ${r.nombre}?${ult.descN ? ` También se deshace el descuento de ${ult.descN} pagada(s) de más.` : ""}${ult.movQ ? " Los anticipos y descuentos de ese pago vuelven a quedar pendientes." : ""} Queda registrado que se deshizo.`)) return;
    registrar("PAGO", null, {rid, q: qSel, n: -ult.n, valor: -ult.valor, tarifa: ult.tarifa, anula: ult.id, ...(ult.porT ? {porT: Object.fromEntries(Object.entries(ult.porT).map(([k, n]) => [k, -n]))} : {})});
    // v3.02: el descuento que hizo ese pago en otras quincenas también se deshace.
    PAGOS.filter(x => x.de === ult.id && x.ajuste && !PAGOS.some(y => y.anula === x.id)).forEach(x => registrar("PAGO", null, {rid, q: x.q, n: -x.n, valor: -x.valor, tarifa: x.tarifa, anula: x.id}));
    toast("Pago deshecho.");
  }
  if(a === "pagar" || a === "deshacer"){ if(typeof programarLiq === "function") programarLiq(rid, [...new Set([qSel, ...saldosMov(rid).map(([q]) => destinoMov(rid, q))])]); }   // v3.07; v3.26: también donde quede el saldo
  if(a === "demas"){
    const l = pagadasQueVolvieron(rid, qSel), dm = demasDe(s);
    mostrarListado(`${r.nombre} · pagadas de más (${dm})`, `<p class="hint" style="margin:0">En ${esc(nombreQuincena(qSel))} se le pagaron ${s.pagN} y hoy le cuentan ${s.n} entregadas: <b>${dm} = ${pesos(dm * tarifaPagada(s))}</b> de más. Se descuentan al marcar su próximo pago.</p>
      ${l.length ? `<ol class="pgGuias">${l.map(x => `<li data-guia="${esc(x.p.guia)}"><b>${esc(x.p.guia)}</b> <span class="hint">liquidada como entregada ${esc(fechaHora(x.entregada))}${x.volvio ? " · volvió " + esc(fechaHora(x.volvio)) : ""} · ahora: ${esc(x.ahora)}</span></li>`).join("")}</ol>` : ""}
      ${dm > l.length ? `<p class="hint">${dm - l.length} de la diferencia no son guías que volvieron: entregas que ahora cuentan en otra quincena (cambio de cortes o día de salida); allá figuran como pendientes y se compensan.</p>` : ""}`,
      [["Volver", abrirPagos]]);
    return;
  } else if(a === "devs"){
    abrirDevueltas(rid, qSel); return;
  } else if(a === "liq"){
    abrirLiq(rid, qSel); return;
  } else if(a === "dias"){
    abrirDiaPago(rid, qSel); return;
  } else if(a === "ver"){
    mostrarListado(`${r.nombre} · ${nombreQuincena(qSel)}`, `<p class="hint" style="margin:0">${s.n} entregado(s) = ${pesos(s.valor)}</p>
      <ol class="pgGuias">${s.ent.map(p => `<li><b>${esc(p.guia)}</b> <span class="hint">${esc(p.emp || "")} · salió ${esc(fechaHora(salioDe(p)))} · cerrada ${esc(fechaHora(p.cerrado))}${p.porRep ? " · reportado por él" : ""}</span></li>`).join("")}</ol>`,
      [["Volver", abrirPagos]]);
    return;
  }
  abrirPagos();
}
// Sin empresa: la general. Con empresa (Amazon): la suya; el evento lleva también la general vigente (ver 02-datos.js).
function cambiarTarifa(emp){
  if(!USER.admin){ toast("Solo el administrador cambia la tarifa."); return; }
  const v = prompt(emp ? `Valor por paquete de ${emp} entregado (en pesos, sin puntos):` : "Valor por paquete entregado (en pesos, sin puntos):", String(emp ? tarifaClase(emp) : tarifaActual()));
  if(v == null) return;
  const n = Math.round(Number(String(v).replace(/[^\d]/g, "")));
  if(!Number.isFinite(n) || n <= 0 || n > 100000){ toast("Valor no válido."); return; }
  registrar("TARIFA", null, emp ? {valor: tarifaActual(), valorEmp: {[emp]: n}} : {valor: n});
  toast((emp ? `Tarifa ${emp}: ` : "Tarifa: ") + pesos(n) + " por entregado. Aplica a lo que no se ha pagado.");
  abrirPagos();
}
function excelQuincena(q){
  const reps = [...REPS.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const res = reps.map(r => ({r, s: resumenQuincena(r.rid, q)})).filter(x => x.s.n || x.s.pagN || x.s.dev || movsDe(x.r.rid, q).length).map(x => { const c = cuentaPago(x.r.rid, q, x.s); return {...x, fila: [x.s.n, x.s.dev, x.s.valor, x.s.pagN, x.s.pagV, x.s.pendN, x.s.pendV, c.total - x.s.pendV, c.total]}; });
  const hojas = [{nombre: "Resumen", anchos: [24, 12, 12, 14, 12, 14, 12, 14, 20, 14], filas: [
    [{v: "Pagos a repartidores · quincena " + nombreQuincena(q), b: true}], ["Tarifa por entregado", tarifaActual()], ...EMP_TARIFA.map(e => ["Tarifa " + e, tarifaClase(e)]), [],
    ["Repartidor", "Entregados", "Devueltos", "Valor", "Pagados", "Pagado", "Pendientes", "Por pagar", "Anticipos y descuentos", "A pagar"].map(v => ({v, b: true})),
    ...res.map(({r, fila}) => [r.nombre, ...fila]),
    [{v: "Total", b: true}, ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => ({v: res.reduce((a, x) => a + x.fila[i], 0), b: true}))],
    ...(l => l.length ? [[], [{v: "Anticipos, descuentos y bonificaciones", b: true}], ["Repartidor", "Tipo", "Valor", "Fecha", "Registró", "Motivo"].map(v => ({v, b: true})), ...l.map(p => [repNombre(p.rid), movNombre(p.mov.t), p.mov.v, fechaHora(p.at), p.por || "", p.mov.m])] : [])(res.flatMap(x => movsDe(x.r.rid, q)))
  ]}];
  // v3.30: las devoluciones de todos, guía por guía, con motivo y zona.
  const devs = reps.flatMap(r => devueltasDe(r.rid, resumenQuincena(r.rid, q)).map(x => [r.nombre, ...filaDevXls(x)]));
  if(devs.length) hojas.push({nombre: "Devoluciones", anchos: [24, ...ANCHOS_DEV], filas: [["Repartidor", ...CAB_DEV].map(v => ({v, b: true})), ...devs]});
  for(const {r, s} of res){
    if(!s.n) continue;
    const dias = new Map(); s.ent.forEach(p => { const d = diaDe(salioDe(p)), o = dias.get(d) || [0, 0]; o[0]++; o[1] += tarifaDe(p); dias.set(d, o); });
    hojas.push({nombre: r.nombre.slice(0, 28), anchos: [14, 22, 10, 18, 20, 18], filas: [
      [{v: r.nombre + " · " + nombreQuincena(q), b: true}], [],
      ["Día de salida", "Entregados", "Valor"].map(v => ({v, b: true})), ...[...dias].sort((a, b) => a[0].localeCompare(b[0])).map(([d, [n, v]]) => [d, n, v]), [],
      ["#", "Guía", "Empresa", "Salió", "Entregado (cierre)", "Cómo"].map(v => ({v, b: true})),
      ...s.ent.map((p, i) => [i + 1, p.guia, p.emp || "", fechaHora(salioDe(p)), fechaHora(p.cerrado), p.porRep ? "Reportado en su app" : "Liquidado en bodega"])
    ]});
  }
  descargarXlsx(hojas, `pagos-${q}.xlsx`);
}
if($("btnPagos")) $("btnPagos").onclick = () => { pgUlt = ""; pgTocadas.clear(); pgEst = ""; pgRevAbierta = false; abrirPagos(); };

/* ===== v2.89: liquidación de la quincena por repartidor (revisar, imprimir y compartir el pago) =====
   Llevados = guías distintas que se le despacharon en la quincena (ASIGNADO vigente a él con fecha en la quincena).
   Entregados = los que se pagan (mismo cálculo de Pagos). Devueltos y faltantes = registrados en la quincena a su nombre.
   La efectividad (entregados ÷ llevados) es orientativa: puede entregar en esta quincena algo que llevó en la anterior.
   Quincenas de hace más de ~1 mes: el celular ya purgó los paquetes cerrados (30 días); «Traer de la nube» baja los
   movimientos de la quincena (+16 días para ver correcciones posteriores) y los cuenta igual, sin mezclarlos con los datos
   del celular (quedan en NUBE_Q mientras la app esté abierta). Los pagos (PAGO) siempre están completos en el celular. */
const NUBE_Q = new Map();   // q → Map(rid → {ent:[{guia, emp, cerrado, porRep}], llev:Set, dev, fal})
// La quincena está completa en el celular si empezó hace menos de 29 días (los paquetes cerrados se purgan a los 30).
const qLocal = q => rangoQuincena(q)[0].getTime() >= Date.now() - 29 * 864e5;
// v3.13: llevadasPorDia por paquete y quincena en caché (depende de sus movimientos, de la quincena y de los nombres de
// los repartidores en los textos: VER_CAT). Se entregan copias para que nadie modifique lo guardado.
const LLEV_P = new WeakMap();
function llevadasDeP(p, q){
  let m = LLEV_P.get(p); if(!m || m.ver !== VER_CAT){ m = {ver: VER_CAT, q: new Map()}; LLEV_P.set(p, m); }
  let l = m.q.get(q); if(!l){ l = llevadasPorDia(p.evs, q); m.q.set(q, l); }
  return l;
}
// Repartidores que alguna vez tuvieron asignada la guía (para no recorrer las de los demás).
const RIDS_P = new WeakMap();
function ridsAsignados(p){
  let s = RIDS_P.get(p);
  if(!s){ s = new Set(); for(const e of p.evs) if(e.tipo === "ASIGNADO" && e.d && e.d.rid) s.add(e.d.rid); RIDS_P.set(p, s); }
  return s;
}
function conteosLocales(rid, q){
  const det = [], no = [];
  for(const p of indiceReps().asig.get(rid) || []){
    for(const x of llevadasDeP(p, q)) if(x.rid === rid) (x.cuenta ? det : no).push({...x, emp: x.emp || empPago(p)});   // v3.18: operador también si la guía no tiene formato conocido
  }
  det.sort((a, b) => a.at.localeCompare(b.at)); no.sort((a, b) => a.at.localeCompare(b.at));
  return {llev: det.length, det, no};
}
/* v2.92: «llevados» como las planillas (y el script de Supabase): cada día que la guía sale con él cuenta una vez ese
   día; si salió el 1, volvió y salió otra vez el 2, cuenta el 1 y el 2. Devuelve una fila por guía, repartidor y día. */
function llevadasPorDia(evs, q){
  const dias = new Set(evs.filter(e => e.tipo === "ASIGNADO" && e.d && e.d.rid && quincenaDe(e.at) === q).map(e => diaDe(e.at)));
  const out = [];
  for(const dia of dias) for(const [rid, x] of llevadosGuia(evs, at => diaDe(at) === dia))
    out.push(x.cuenta ? {...x, rid, ...destinoSalida(evs, rid, x.at)} : {...x, rid, cat: "error"});
  return out;
}
/* v2.93: cómo terminó CADA salida (cuadre sin diferencias). Desde el despacho hasta la siguiente salida de la guía
   (a otro repartidor, o a él otro día), lo último que pasó: entregada / devuelta / faltante; si no pasó nada, sigue en
   ruta. Una guía cerrada como «Entregado» en la liquidación que después volvió a salir NO fue una entrega de esa salida
   (volvió a la bodega): «otraSalida» si volvió a salir con él, «otro» si la llevó (y entregó) otro repartidor.
   cat: ent | dev | fal | ruta | otraSalida | otro | bodega. Siempre: llevados = suma de las categorías. */
const CAT_TXT = {ent: "Entregadas (se pagan)", dev: "Devueltas", fal: "Faltantes", ruta: "En ruta (sin liquidar)",
  otraSalida: "Volvieron a salir con el mismo repartidor otro día", otro: "Las terminó otro repartidor", bodega: "Volvieron a la bodega sin registrar devolución"};
const CAT_ORDEN = ["ent", "dev", "fal", "ruta", "otraSalida", "otro", "bodega"];
function destinoSalida(evs, rid, at){
  const i = evs.findIndex(e => e.tipo === "ASIGNADO" && e.d && e.d.rid === rid && e.at === at), dia = diaDe(at);
  let est = null, rec = false, sig = null, mot = "";
  for(let k = i + 1; k < evs.length; k++){
    const e = evs[k], d = e.d || {};
    if(e.tipo === "ASIGNADO"){ if(d.rid === rid && diaDe(e.at) === dia) continue; sig = e; break; }
    if(e.tipo === "RECIBIDO"){ if(e.at !== at) rec = true; continue; }
    if(e.tipo === "DEVUELTO") mot = d.motivo || "";   // v3.30: el motivo no se pierde al entregarla al proveedor
    if(e.tipo === "ENTREGADO" || e.tipo === "DEVUELTO" || e.tipo === "FALTANTE" || e.tipo === "RETORNO") est = e;
  }
  const quien = e => repNombre(e.d.rid), cuando = e => diaTxt(diaDe(e.at));
  if(est && (est.tipo === "DEVUELTO" || est.tipo === "RETORNO")) return {cat: "dev", fin: "Devuelta" + ((mot = mot || est.d.motivo) ? " · " + mot : "") + (est.tipo === "RETORNO" ? " (y entregada al proveedor)" : "")};
  if(est && est.tipo === "FALTANTE") return {cat: "fal", fin: est.d.aj ? "Puesta en 0 (ajuste " + est.d.aj + ")" : "Faltante"};
  if(est && est.tipo === "ENTREGADO"){
    if(!sig) return (est.d.rid || rid) === rid ? {cat: "ent", fin: "Entregada"} : {cat: "otro", fin: "Entregada por " + quien(est)};
    if(sig.d.rid === rid) return {cat: "otraSalida", fin: `Se cerró como entregada pero volvió a salir con el mismo repartidor el ${cuando(sig)} (cuenta en esa salida)`};
    return {cat: "otro", fin: `Se cerró como entregada pero volvió a la bodega y la llevó ${quien(sig)} el ${cuando(sig)} (se le paga a quien la entregó)`};
  }
  if(sig) return sig.d.rid === rid ? {cat: "otraSalida", fin: `Siguió en ruta y volvió a salir el ${cuando(sig)}`} : {cat: "otro", fin: `Pasó a ${quien(sig)} el ${cuando(sig)}`};
  if(rec) return {cat: "bodega", fin: "Volvió a la bodega sin registrar devolución"};
  return {cat: "ruta", fin: "En ruta (sin liquidar)"};
}
function cuadreDe(det, ent){
  const c = Object.fromEntries(CAT_ORDEN.map(k => [k, 0])); det.forEach(x => { c[x.cat] = (c[x.cat] || 0) + 1; });
  c.llev = det.length; c.pagados = ent.length; c.sinSalida = Math.max(0, ent.length - c.ent);   // entregados cuya salida no está en la quincena
  c.ok = CAT_ORDEN.reduce((a, k) => a + c[k], 0) === c.llev && c.ent + c.sinSalida === c.pagados;
  return c;
}
/* v2.90: «llevados» = guías que de verdad salieron con el repartidor en la quincena. Antes contaba toda guía escaneada
   a su nombre aunque se corrigiera: si se le cargó por error y el MISMO DÍA pasó a otro repartidor (escaneada a otro,
   «Corregir asignación», «Pasar salida») sin que él reportara nada, no la llevó y no cuenta. Si él la reportó
   (entregada / no entregada) o el cambio fue otro día, sí la llevó. Volver a escanearla a él mismo (2.ª salida, cambio de
   zona) no la duplica. evs = movimientos vigentes de una guía, en orden. Devuelve rid → {guia, at, fin, cuenta}. */
function llevadosGuia(evs, q){
  const dentro = typeof q === "function" ? q : at => quincenaDe(at) === q;
  const out = new Map();
  for(let i = 0; i < evs.length; i++){
    const e = evs[i], rid = e.tipo === "ASIGNADO" && e.d && e.d.rid;
    if(!rid || !dentro(e.at) || (out.has(rid) && out.get(rid).cuenta)) continue;
    let fin = "En ruta", cuenta = true, reporto = false;
    for(let j = i + 1; j < evs.length; j++){
      const x = evs[j], dx = x.d || {};
      if(x.tipo === "ASIGNADO"){
        if(dx.rid === rid) continue;
        const mismoDia = diaDe(x.at) === diaDe(e.at);
        cuenta = reporto || !mismoDia; fin = (cuenta ? "Después la llevó " : "Pasó a ") + repNombre(dx.rid) + (cuenta ? "" : " el mismo día (no la llevó)"); break;
      }
      if(x.tipo === "NO_ENTREGADO" && dx.rid === rid){ reporto = true; fin = "Reportada no entregada"; continue; }
      if(x.tipo === "ENTREGADO"){ fin = dx.rid && dx.rid !== rid ? "Entregada por " + repNombre(dx.rid) : "Entregada"; break; }
      if(x.tipo === "DEVUELTO"){ fin = "Devuelta"; break; }
      if(x.tipo === "FALTANTE"){ fin = dx.aj ? "Puesta en 0" : "Faltante"; break; }
      if(x.tipo === "RECIBIDO"){ if(x.at === e.at) continue; fin = "Volvió a la bodega"; break; }   // mismo escaneo (recibir + despachar)
      if(x.tipo === "RETORNO"){ fin = "Devuelta al proveedor"; break; }
    }
    out.set(rid, {guia: e.guia, at: e.at, fin, cuenta, emp: empresaPorGuia(e.guia) || ""});
  }
  return out;
}
// Mismos conteos a partir de una lista de movimientos (los de la nube).
const TIPOS_ESTADO = new Set(["RECIBIDO", "ASIGNADO", "DEVUELTO", "ENTREGADO", "FALTANTE", "RETORNO"]);
function resumenEventosQ(evs, q){
  const anul = new Set(evs.filter(e => e.tipo === "ANULAR").map(e => e.d && e.d.ref));
  const vale0 = evs.filter(e => e.guia && e.tipo !== "ANULAR" && !anul.has(e.id)).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const corr = motivosCorr(vale0), vale = corr.size ? vale0.map(e => conMotivo(e, corr)) : vale0;   // v3.28: motivo corregido
  const m = new Map(), de = rid => m.get(rid) || (m.set(rid, {ent: [], llev: new Set(), dev: 0, fal: 0}), m.get(rid));
  const ult = new Map(), emp = new Map();
  for(const e of vale){
    const d = e.d || {};
    if(d.emp && !emp.has(e.guia)) emp.set(e.guia, d.emp);
    if(TIPOS_ESTADO.has(e.tipo)) ult.set(e.guia, e);
    if(!d.rid || quincenaDe(e.at) !== q) continue;
    if(e.tipo === "DEVUELTO") de(d.rid).dev++;
    else if(e.tipo === "FALTANTE") de(d.rid).fal++;
  }
  const porGuia = new Map(); vale.forEach(e => { const l = porGuia.get(e.guia) || []; l.push(e); porGuia.set(e.guia, l); });
  for(const [g, e] of ult){
    if(e.tipo !== "ENTREGADO" || !e.d || !e.d.rid) continue;
    const l = porGuia.get(g), salio = salidaDe(l, l.lastIndexOf(e));
    if(quincenaDe(salio) === q) de(e.d.rid).ent.push({guia: g, emp: empresaPorGuia(g) || emp.get(g) || "", cerrado: e.at, salio, porRep: !!e.d.por_rep});
  }
  for(const evsG of porGuia.values()) for(const x of llevadasPorDia(evsG, q)){ x.emp = x.emp || emp.get(x.guia) || ""; if(x.cat === "dev") x.evs = evsG; const o = de(x.rid); if(x.cuenta) o.llev.add(x.guia + "|" + diaDe(x.at)); (x.cuenta ? (o.det = o.det || []) : (o.no = o.no || [])).push(x); }
  m.forEach(x => { x.ent.sort((a, b) => a.salio.localeCompare(b.salio) || a.cerrado.localeCompare(b.cerrado)); x.det = (x.det || []).sort((a, b) => a.at.localeCompare(b.at)); x.no = (x.no || []).sort((a, b) => a.at.localeCompare(b.at)); });
  return m;
}
async function traerQuincenaNube(q){
  if(!syncOn()){ toast("Conecta la nube primero (☰ → Equipo)."); return; }
  // 7 días antes: para conocer el día de salida de lo que se liquidó dentro de la quincena.
  const [ini0, fin] = rangoQuincena(q), ini = new Date(ini0.getTime() - 7 * 864e5), hasta = new Date(Math.min(Date.now() + 864e5, fin.getTime() + 16 * 864e5));
  const b = $("pgNube"); if(b){ b.disabled = true; b.textContent = "Trayendo…"; }
  try{
    const evs = await nubeRango(ini.toISOString(), hasta.toISOString(), n => { if(b) b.textContent = `Trayendo… ${n}`; });
    evs.forEach(e => { if(typeof e.d === "string") try{ e.d = JSON.parse(e.d); }catch(_){ e.d = {}; } });
    NUBE_Q.set(q, resumenEventosQ(evs, q));
    toast(`Quincena ${nombreQuincena(q)}: ${evs.length} movimiento(s) de la nube.`);
  }catch(e){ toast("No se pudo traer de la nube: " + (e.message || e)); }
  if($("dlgLista").open && $("pgQ")) abrirPagos();
}

// v2.92: por día de salida: [día, llevadas, entregadas] (las entregadas, en el día que salieron). v3.06: compartida con
// la planilla de pago por día, para que la liquidación y cada día den siempre las mismas cifras.
function diasDeQuincena(s){
  // v3.08: [día, llevadas, entregadas, devueltas] (devueltas = llevadas ese día que terminaron devueltas, del cuadre).
  // v3.11: [4] = valor de ese día (cada guía con la tarifa de su empresa).
  const dias = new Map(), fila = k => dias.get(k) || (dias.set(k, [k, 0, 0, 0, 0]), dias.get(k));
  s.llevDet.forEach(x => { const f = fila(diaDe(x.at)); f[1]++; if(x.cat === "dev") f[3]++; }); s.ent.forEach(p => { const f = fila(diaDe(salioDe(p))); f[2]++; f[4] += tarifaDe(p); });
  return [...dias.values()].sort((a, b) => a[0].localeCompare(b[0]));
}
function datosLiq(rid, q){
  const r = REPS.get(rid) || {rid, nombre: repNombre(rid)}, s = resumenQuincena(rid, q), tarifa = tarifaActual();
  const ini = String(r.nombre || "R").split(/\s+/).map(w => w[0] || "").join("").slice(0, 3).toUpperCase();
  const pagos = pagosVigentes(s.pagos).filter(p => !p.mov), c = cuentaPago(rid, q, s);
  return {r, q, s, c, movs: lineasMov(q, c, movsDe(rid, q)), tarifa, tarTxt: txtTarifas(s.tar), mixto: !soloGeneral(s.tar), num: `LQ-${q.slice(2, 4)}${q.slice(5, 7)}-Q${q.slice(8)}-${ini}`, quincena: nombreQuincena(q), diaPago: textoFecha(fechaPago(q)) + " " + fechaPago(q).getFullYear(),
    dias: diasDeQuincena(s), emp: conteoEmp(s.ent), devs: devueltasDe(rid, s),
    llevDias: (() => { const m = new Map(); s.llevDet.forEach(x => { const k = diaDe(x.at); m.set(k, (m.get(k) || 0) + 1); }); return [...m].sort((a, b) => a[0].localeCompare(b[0])); })(), pagos, efect: s.llev ? Math.round(100 * s.n / s.llev) : null,
    gen: fechaHora(new Date().toISOString()), por: USER.name,
    demas: demasDe(s), demasV: demasDe(s) * tarifaPagada(s), volvieron: demasDe(s) ? pagadasQueVolvieron(rid, q) : []};
}
const diaTxt = d => { const [y, m, dd] = d.split("-").map(Number); return `${["dom","lun","mar","mié","jue","vie","sáb"][new Date(y, m - 1, dd).getDay()]} ${dd} ${MESES[m - 1]}`; };
function htmlLiq(d){
  const caja = (n, t, cls) => `<div class="plBox ${cls || ""}"><b>${n}</b><span>${esc(t)}</span></div>`;
  return `<div class="pl" id="planilla">
    <header class="plHead"><div><div class="plMarca">${marcaSvg()}</div><h1>Liquidación de quincena</h1></div>
      <div class="plNum"><span>N.º</span><b>${esc(d.num)}</b><span>${esc(d.gen)}</span></div></header>
    <section class="plInfo">
      <div><span>Repartidor</span><b>${esc(d.r.nombre)}</b></div>
      <div><span>Quincena</span><b>${esc(d.quincena)}</b></div>
      <div><span>Día de pago</span><b>${esc(d.diaPago)}</b></div>
      <div><span>Tarifa por entregado</span><b>${esc(d.tarTxt)}</b></div>
    </section>
    <section class="plRes liqRes">${caja(d.s.llev, "llevados")}${caja(d.s.n, "entregados (se pagan)", "tot")}${caja(d.s.dev, "devueltos")}${d.s.fal ? caja(d.s.fal, "faltantes") : ""}${d.efect != null ? caja(d.efect + " %", "efectividad") : ""}</section>
    <section class="plRes liqRes">${caja(pesos(d.s.valor), "valor de la quincena", "tot")}${caja(pesos(d.s.pagV), "pagado")}${caja(pesos(d.c.total), "por pagar")}${d.demas ? caja(pesos(d.demasV), "pagado de más", "demas") : ""}</section>
    ${d.demas ? `<p class="alerta">⚠ Pagado de más: ${d.demas} guía(s) = ${pesos(d.demasV)}. Se le pagaron y hoy ya no le cuentan como entregadas (volvieron a la bodega). Se descuentan en su próximo pago.${d.volvieron.length ? " Guías: " + d.volvieron.map(x => esc(x.p.guia)).join(", ") + "." : ""}</p>` : ""}
    ${d.movs.length ? `<h2 class="liqTit">Anticipos, descuentos y bonificaciones</h2>
    <table class="plTb liqMovs"><thead><tr><th>Fecha</th><th>Qué es</th><th>Motivo</th><th class="n">Valor</th></tr></thead>
      <tbody>${d.movs.map(x => `<tr><td>${x.at ? esc(fechaHora(x.at)) : "—"}</td><td>${esc(x.t)}</td><td>${esc(x.m || "—")}</td><td class="n">${pesosS(x.v)}</td></tr>`).join("")}</tbody></table>
    ${d.c.l.length || d.c.resto ? `<p class="liqNota"><b>${d.c.l.length ? "A pagar: " + txtCuentaPago(d.q, d.c) + "." : ""}</b> ${esc(txtResto(d.c))}</p>` : ""}` : ""}
    <h2 class="liqTit">Por operador</h2>
    ${htmlOperador(d.s, "plTb liqOps")}
    ${htmlCuadre(d)}
    <h2 class="liqTit">Por día de salida</h2>
    <table class="plTb liqDias"><thead><tr><th>Día</th><th class="n">Llevados</th><th class="n">Entregados</th><th class="n">Devueltos</th><th class="n">Valor</th></tr></thead>
      <tbody>${d.dias.map(([dia, l, n, dv, v]) => `<tr><td><button type="button" class="liqDiaBtn" data-dia="${esc(dia)}">${esc(diaTxt(dia))}</button></td><td class="n">${l}</td><td class="n">${n}</td><td class="n">${dv}</td><td class="n">${pesos(v)}</td></tr>`).join("") || `<tr><td colspan="5" class="plVacio">Sin movimientos en esta quincena.</td></tr>`}
        <tr class="plTot"><td>Total</td><td class="n">${d.s.llev}</td><td class="n">${d.s.n}</td><td class="n">${d.s.dev}</td><td class="n">${pesos(d.s.valor)}</td></tr></tbody></table>
    <p class="liqNota">Cada entregado cuenta el día que salió con el repartidor, aunque la liquidación se haya cerrado después.</p>
    ${d.pagos.length ? `<h2 class="liqTit">Pagos registrados</h2><table class="plTb"><thead><tr><th>Fecha</th><th class="n">Paquetes</th><th class="n">Valor</th><th>Registró</th></tr></thead>
      <tbody>${d.pagos.map(p => `<tr><td>${esc(fechaHora(p.at))}${txtPagoAj(p) ? `<br><small>${esc(txtPagoAj(p))}</small>` : ""}</td><td class="n">${p.n}</td><td class="n">${pesos(p.valor)}</td><td>${esc(p.por || "")}</td></tr>`).join("")}</tbody></table>` : ""}
    ${htmlDevs(d.devs)}
    <h2 class="liqTit">Guías llevadas (${d.s.llev})</h2>
    <p class="liqNota">Como en las planillas: cada día que salió con el repartidor (si volvió y salió otra vez, cuenta otra vez ese día). Llevadas por día: ${d.llevDias.map(([dia, n]) => `${esc(diaTxt(dia))} ${n}`).join(" · ") || "—"}.</p>
    <table class="plTb liqLlev"><thead><tr><th class="c">#</th><th>Guía</th><th>Salió</th><th>Cómo terminó</th></tr></thead>
      <tbody>${d.s.llevDet.map((x, i) => `<tr><td class="c">${i + 1}</td><td class="g">${esc(x.guia)}</td><td>${esc(fechaHora(x.at))}</td><td>${esc(x.fin)}</td></tr>`).join("") || `<tr><td colspan="4" class="plVacio">Sin guías llevadas.</td></tr>`}</tbody></table>
    ${d.s.llevNo.length ? `<h2 class="liqTit">No cuentan como llevadas (${d.s.llevNo.length})</h2><p class="liqNota">Se escanearon a su nombre y el mismo día pasaron a otro repartidor sin que él reportara nada (despacho corregido).</p>
    <table class="plTb liqNo"><thead><tr><th class="c">#</th><th>Guía</th><th>Escaneada</th><th>Qué pasó</th></tr></thead>
      <tbody>${d.s.llevNo.map((x, i) => `<tr><td class="c">${i + 1}</td><td class="g">${esc(x.guia)}</td><td>${esc(fechaHora(x.at))}</td><td>${esc(x.fin)}</td></tr>`).join("")}</tbody></table>` : ""}
    <h2 class="liqTit">Guías entregadas (${d.s.n})</h2>
    <table class="plTb liqGuias"><thead><tr><th class="c">#</th><th>Guía</th><th>Empresa</th><th>Salió</th><th>Entregada (cierre)</th><th>Cómo</th></tr></thead>
      <tbody>${d.s.ent.map((p, i) => `<tr><td class="c">${i + 1}</td><td class="g">${esc(p.guia)}</td><td>${esc(p.emp || "")}</td><td>${esc(fechaHora(salioDe(p)))}</td><td>${esc(fechaHora(p.cerrado))}</td><td>${p.porRep ? "En su app" : "Liquidado en bodega"}</td></tr>`).join("") || `<tr><td colspan="6" class="plVacio">Sin entregados.</td></tr>`}</tbody></table>
    <section class="plFirmas">
      <div><span>Pagó (bodega)</span><div class="plLinea"></div><small>Nombre: ${esc(d.por)}</small><small>Firma</small></div>
      <div><span>Recibí conforme (repartidor)</span><div class="plLinea"></div><small>Nombre: ${esc(d.r.nombre)} · C.C. ______________</small><small>Firma</small></div>
    </section>
    <p class="plPie">${marcaPie()}Se pagan solo los paquetes entregados (${txtValor(d.s.tar)} = ${pesos(d.s.valor)}). Devoluciones, faltantes y lo que sigue en ruta no se pagan.${d.s.nube ? " Datos traídos de la nube." : ""} Documento de control interno · ${esc(d.gen)}</p>
  </div>`;
}
// v2.93: cuadre de lo llevado: cada salida con su resultado; la suma siempre da los llevados.
const REVISAR = x => x.cat === "otro" || x.cat === "bodega" || (x.cat === "otraSalida" && /cerró como entregada/.test(x.fin));
function htmlCuadre(d){
  const c = d.s.cuadre, rev = d.s.llevDet.filter(REVISAR);
  const filas = CAT_ORDEN.filter(k => c[k] || k === "ent" || k === "dev").map(k => `<tr${k === "ent" ? ' class="liqPaga"' : ""}><td>${esc(CAT_TXT[k])}</td><td class="n">${c[k]}</td></tr>`).join("");
  return `<h2 class="liqTit">Cuadre de lo llevado</h2>
    <table class="plTb liqCuadre"><tbody>${filas}
      <tr class="plTot"><td>Llevados (suma)</td><td class="n">${c.llev}</td></tr>
      ${c.sinSalida ? `<tr><td>Entregadas sin despacho registrado (se pagan)</td><td class="n">${c.sinSalida}</td></tr>` : ""}
      <tr class="plTot"><td>Se pagan</td><td class="n">${d.s.n}</td></tr></tbody></table>
    ${c.ok ? "" : `<p class="alerta">⚠ El cuadre no cierra: revisar con el administrador antes de pagar.</p>`}
    ${rev.length ? `<p class="liqNota"><b>Para revisar (${rev.length}):</b> se cerraron como entregadas y no terminaron en una entrega de esta salida; no se pagan aquí.</p>
    <table class="plTb liqRevisar"><thead><tr><th class="c">#</th><th>Guía</th><th>Salió</th><th>Qué pasó</th></tr></thead>
      <tbody>${rev.map((x, i) => `<tr><td class="c">${i + 1}</td><td class="g">${esc(x.guia)}</td><td>${esc(fechaHora(x.at))}</td><td>${esc(x.fin)}</td></tr>`).join("")}</tbody></table>` : ""}`;
}
const textoCuadre = c => "Cuadre: " + CAT_ORDEN.filter(k => c[k]).map(k => `${CAT_TXT[k]} ${c[k]}`).join(" · ") + ` = ${c.llev} llevados`;
const textoLiq = d => `${MARCA.nombre} · Liquidación ${d.num}\nRepartidor: ${d.r.nombre}\nQuincena: ${d.quincena} · se paga el ${d.diaPago}\n` +
  `Llevados: ${d.s.llev} · Entregados: ${d.s.n} · Devueltos: ${d.s.dev}${d.s.fal ? " · Faltantes: " + d.s.fal : ""}\n` +
  (d.s.llev || d.s.n ? "Por operador:\n" + textoOperador(d.s) + "\n" : "") +
  textoCuadre(d.s.cuadre) + "\n" +
  `Valor: ${txtValor(d.s.tar)} = ${pesos(d.s.valor)} · Pagado: ${pesos(d.s.pagV)} · Por pagar: ${pesos(d.c.total)}\n` +
  (d.movs.length ? "Anticipos, descuentos y bonificaciones:\n" + d.movs.map(x => `• ${x.t}${x.m ? " (" + x.m + ")" : ""}: ${pesosS(x.v)}`).join("\n") + "\n" + (d.c.resto ? txtResto(d.c) + "\n" : "") : "") +
  (d.demas ? `⚠ Pagado de más: ${d.demas} = ${pesos(d.demasV)} (volvieron a la bodega; se descuentan en el próximo pago)\n` : "") +
  (d.dias.length ? "Por día de salida (llevados/entregados/devueltos): " + d.dias.map(([dia, l, n, dv]) => `${diaTxt(dia)} ${l}/${n}/${dv}`).join(" · ") : "") + textoDevs(d.devs);
function excelLiq(d){
  descargarXlsx([{nombre: "Liquidación", anchos: [6, 22, 12, 18, 20], filas: [
    [{v: "Liquidación de quincena " + d.num, b: true}], ["Repartidor", d.r.nombre], ["Quincena", d.quincena], ["Día de pago", d.diaPago], ["Tarifa por entregado", d.mixto ? d.tarTxt : d.tarifa], [],
    ["Llevados", d.s.llev], ["Entregados (se pagan)", d.s.n], ["Devueltos", d.s.dev], ["Faltantes", d.s.fal], ["Efectividad", d.efect != null ? d.efect + " %" : ""],
    ["Valor de la quincena", d.s.valor], ["Pagado", d.s.pagV], ["Por pagar", d.c.total], ...d.movs.map(x => [x.t, x.v, "", x.m, x.at ? fechaHora(x.at) : ""]), ...(d.c.resto ? [["Pasa a la siguiente quincena", d.c.resto]] : []), ...(d.demas ? [["Pagado de más (se descuenta)", d.demasV], ...d.volvieron.map(x => ["  " + x.p.guia, "volvió " + (x.volvio ? fechaHora(x.volvio) : "") + " · ahora: " + x.ahora])] : []), [],
    ["Operador", "Llevó", "Entregó", "Devolvió", "En ruta", "Otros", "Tarifa", "Se paga"].map(v => ({v, b: true})), ...juntarOperadores(porOperador(d.s)).flatMap(o => o.partes ? [o, ...o.partes.map(p => ({...p, sub: true}))] : [o]).map(o => [(o.sub ? "   de " : "") + nomOperador(o.emp), o.llev, o.ent, o.dev, o.ruta, o.otros, o.tarifa, o.valor]),
    (t => [{v: "Total", b: true}, ...[t.llev, t.ent, t.dev, t.ruta, t.otros, "", t.valor].map(v => ({v, b: true}))])(totOperador(porOperador(d.s))), [],
    [{v: "Cuadre de lo llevado", b: true}, {v: "Guías", b: true}], ...CAT_ORDEN.filter(k => d.s.cuadre[k] || k === "ent" || k === "dev").map(k => [CAT_TXT[k], d.s.cuadre[k]]),
    [{v: "Llevados (suma)", b: true}, {v: d.s.cuadre.llev, b: true}], ...(d.s.cuadre.sinSalida ? [["Entregadas sin despacho registrado", d.s.cuadre.sinSalida]] : []), [{v: "Se pagan", b: true}, {v: d.s.n, b: true}], [],
    ...(d.s.llevDet.some(REVISAR) ? [[{v: "Para revisar (no se le pagan)", b: true}], ["Guía", "Salió", "Qué pasó"].map(v => ({v, b: true})), ...d.s.llevDet.filter(REVISAR).map(x => [x.guia, fechaHora(x.at), x.fin]), []] : []),
    ["Día de salida", "Llevados", "Entregados", "Devueltos", "Valor"].map(v => ({v, b: true})), ...d.dias.map(([dia, l, n, dv, v]) => [diaTxt(dia), l, n, dv, v]), [{v: "Total", b: true}, {v: d.s.llev, b: true}, {v: d.s.n, b: true}, {v: d.s.dev, b: true}, {v: d.s.valor, b: true}], [],
    ...(d.pagos.length ? [["Pago registrado", "Paquetes", "Valor", "Registró"].map(v => ({v, b: true})), ...d.pagos.map(p => [fechaHora(p.at) + (txtPagoAj(p) ? " · " + txtPagoAj(p) : ""), p.n, p.valor, p.por || ""]), []] : []),
    ["#", "Guía", "Empresa", "Salió", "Entregada (cierre)", "Cómo"].map(v => ({v, b: true})),
    ...d.s.ent.map((p, i) => [i + 1, p.guia, p.emp || "", fechaHora(salioDe(p)), fechaHora(p.cerrado), p.porRep ? "En su app" : "Liquidado en bodega"]),
    [], ["Generado", d.gen + " por " + d.por]]},
    ...(d.devs.length ? [{nombre: "Devueltas", anchos: ANCHOS_DEV, filas: [
      [{v: `Guías devueltas por ${d.r.nombre} · ${d.quincena} (${d.devs.length})`, b: true}], [resumenDevs(d.devs)], [], CAB_DEV.map(v => ({v, b: true})), ...d.devs.map(filaDevXls)]}] : []),
    {nombre: "Llevadas", anchos: [6, 22, 18, 40], filas: [
      [{v: `Guías llevadas por ${d.r.nombre} · ${d.quincena} (${d.s.llev})`, b: true}], [],
      ["Día", "Llevadas"].map(v => ({v, b: true})), ...d.llevDias.map(([dia, n]) => [diaTxt(dia), n]), [{v: "Total", b: true}, {v: d.s.llev, b: true}], [],
      ["#", "Guía", "Salió", "Cómo terminó"].map(v => ({v, b: true})), ...d.s.llevDet.map((x, i) => [i + 1, x.guia, fechaHora(x.at), x.fin]),
      ...(d.s.llevNo.length ? [[], [{v: `No cuentan (${d.s.llevNo.length}): pasaron a otro el mismo día`, b: true}], ...d.s.llevNo.map((x, i) => [i + 1, x.guia, fechaHora(x.at), x.fin])] : [])]}], `liquidacion-${nombreArchivo(d.r.nombre, "repartidor")}-${d.q}.xlsx`);
}
// Imagen PNG para WhatsApp (como la planilla): datos y totales a la izquierda, guías en columnas a la derecha.
function imagenLiq(d){
  const F = (w, sz) => `${w} ${sz}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
  const n = d.s.ent.length, K = Math.max(1, Math.min(3, Math.ceil(n / 25))), R = Math.max(1, Math.ceil(n / K));
  const P = 40, IZQ = 600, CW = 620, GAP = 28, RH = 44, CAB = 150;
  const W = P + IZQ + GAP + K * CW + (K - 1) * GAP + P;
  const ops = juntarOperadores(porOperador(d.s)), tOp = totOperador(ops);
  const altoIzq = CAB + 40 + 4 * 70 + 2 * 130 + 60 + (d.dias.length + 2) * 44 + 370 + d.movs.length * 30 + (ops.length ? (ops.length + 1) * 44 + 100 : 0);
  const nd = d.devs.length, Rd = Math.ceil(nd / K), yDev = CAB + 40 + 40 + R * RH + 50;   // v3.30: devueltas debajo de las entregadas
  const H = Math.max(900, (nd ? yDev + 20 + Rd * RH : CAB + 40 + 60 + R * RH) + 80, altoIzq);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  const txt = (t, x, y, f, col, al) => { g.font = f; g.fillStyle = col || "#111"; g.textAlign = al || "left"; g.fillText(String(t), x, y); };
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#1d2a36"; g.fillRect(0, 0, W, CAB);
  const xT = P + marcaCanvas(g, P, 30, 90) + 36;   // v3.22: logo de la empresa
  txt("Liquidación de quincena", xT, 92, F(800, 46), "#fff");
  txt(d.num, W - P, 70, F(800, 34), "#fff", "right"); txt(d.gen, W - P, 110, F(400, 22), "#cfd8dc", "right");
  let y = CAB + 50;
  [["Repartidor", d.r.nombre], ["Quincena", d.quincena], ["Día de pago", d.diaPago], ["Tarifa", d.tarTxt + " por entregado"]].forEach(([k, v]) => {
    txt(k, P, y, F(600, 20), "#5f6b70"); txt(v, P, y + 32, F(800, 28)); y += 70; });
  const caja = (x, yy, w, num, t, fondo, col) => { g.fillStyle = fondo; g.fillRect(x, yy, w, 112); txt(num, x + 18, yy + 58, F(800, 44), col || "#111"); txt(t, x + 18, yy + 94, F(600, 20), "#33403f"); };
  const w2 = (IZQ - 16) / 2;
  caja(P, y, w2, d.s.n, "entregados (se pagan)", "#fff4cc"); caja(P + w2 + 16, y, w2, d.s.llev, "llevados", "#eef2f3"); y += 128;
  caja(P, y, w2, pesos(d.s.valor), "valor quincena", "#fff4cc"); caja(P + w2 + 16, y, w2, pesos(d.c.total), d.c.total ? "por pagar" : "por pagar (al día)", "#eef2f3"); y += 146;
  d.movs.forEach(x => { const val = pesosS(x.v); txt(val, P + IZQ, y, F(800, 20), x.v < 0 ? "#b3261e" : "#1e7a45", "right"); let q = x.t + (x.m ? ": " + x.m : ""); g.font = F(600, 19); while(q.length > 4 && g.measureText(q).width > IZQ - 140) q = q.replace(/.…?$/, "…"); txt(q, P, y, F(600, 19), "#33403f"); y += 30; });
  const cc = d.s.cuadre, otros = ["fal", "ruta", "otraSalida", "otro", "bodega"].filter(k => cc[k]).map(k => `${CAT_TXT[k].replace(" (sin liquidar)", "")} ${cc[k]}`);
  if(d.demas) otros.push(`⚠ Pagado de más ${d.demas} = ${pesos(d.demasV)} (se descuenta)`);
  txt(`Devueltas ${cc.dev}${d.efect != null ? " · Efectividad " + d.efect + " %" : ""} · Pagado ${pesos(d.s.pagV)}`, P, y, F(600, 21), "#33403f"); y += 30;
  if(otros.length){ txt(otros.join(" · "), P, y, F(600, 19), "#8a4b00"); y += 30; }
  y += 16;
  if(ops.length){   // v3.18: por operador, para que el repartidor vea cuántos llevó y entregó de cada uno
    txt("Por operador", P, y, F(800, 24)); y += 14;
    const cols = colsOperador(tOp), xV = P + IZQ - 12, x0 = P + 205, paso = (xV - 135 - x0) / Math.max(1, cols.length - 1);
    const linea = (nom, o, f) => { txt(nom, P + 12, y + 30, F(700, 19)); cols.forEach(([k], i) => txt(o[k], x0 + i * paso, y + 30, F(k === "ent" ? 800 : f, 22), "#111", "right")); txt(pesos(o.valor), xV, y + 30, F(f, 22), "#111", "right"); y += 44; };
    g.fillStyle = "#1d2a36"; g.fillRect(P, y, IZQ, 40); txt("Operador", P + 12, y + 27, F(700, 15), "#fff"); cols.forEach(([, t], i) => txt(t, x0 + i * paso, y + 27, F(700, tOp.otros ? 13 : 15), "#fff", "right")); txt("Se paga", xV, y + 27, F(700, 15), "#fff", "right"); y += 40;
    ops.forEach((o, i) => { if(i % 2){ g.fillStyle = "#f4f6f6"; g.fillRect(P, y, IZQ, 44); } linea(nomOperador(o.emp), o, 500); });
    g.fillStyle = "#e9eeee"; g.fillRect(P, y, IZQ, 44); linea("Total", tOp, 800); y += 42;
  }
  txt("Por día de salida", P, y, F(800, 24)); y += 14;
  const cL = P + IZQ - 330, cE = P + IZQ - 180;
  g.fillStyle = "#1d2a36"; g.fillRect(P, y, IZQ, 40); txt("Día", P + 12, y + 28, F(700, 18), "#fff"); txt("Llevados", cL, y + 28, F(700, 18), "#fff", "right"); txt("Entregados", cE, y + 28, F(700, 18), "#fff", "right"); txt("Valor", P + IZQ - 12, y + 28, F(700, 18), "#fff", "right"); y += 40;
  d.dias.forEach(([dia, l, k, , v], i) => { if(i % 2){ g.fillStyle = "#f4f6f6"; g.fillRect(P, y, IZQ, 44); } txt(diaTxt(dia), P + 12, y + 30, F(500, 22)); txt(l, cL, y + 30, F(500, 22), "#111", "right"); txt(k, cE, y + 30, F(700, 22), "#111", "right"); txt(pesos(v), P + IZQ - 12, y + 30, F(500, 22), "#111", "right"); y += 44; });
  g.fillStyle = "#e9eeee"; g.fillRect(P, y, IZQ, 44); txt("Total", P + 12, y + 30, F(800, 22)); txt(d.s.llev, cL, y + 30, F(800, 22), "#111", "right"); txt(d.s.n, cE, y + 30, F(800, 22), "#111", "right"); txt(pesos(d.s.valor), P + IZQ - 12, y + 30, F(800, 22), "#111", "right"); y += 70;
  g.strokeStyle = "#333"; g.lineWidth = 2;
  [[P, "Pagó (bodega)", d.por], [P + w2 + 16, "Recibí conforme", d.r.nombre]].forEach(([x, t, nom]) => { g.beginPath(); g.moveTo(x, y + 50); g.lineTo(x + w2, y + 50); g.stroke(); txt(t, x, y + 80, F(600, 18), "#5f6b70"); txt(nom, x, y + 106, F(600, 20)); });
  const X0 = P + IZQ + GAP, Y0 = CAB + 40;
  txt(`Guías entregadas (${n})`, X0, Y0 + 10, F(800, 26));
  const colEmp = e => e === "Xcargo" ? "#b77d00" : e === "iMile" ? "#0e7f99" : e === "Prochip" ? "#1e7a45" : e === "Amazon" ? "#a14a00" : "#555";
  const ab = e => e === "Xcargo" ? "XC" : e === "iMile" ? "iM" : e === "Prochip" ? "PC" : e === "Amazon" ? "AZ" : "";
  d.s.ent.forEach((p, i) => {
    const col = Math.floor(i / R), fila = i % R, x = X0 + col * (CW + GAP), yy = Y0 + 40 + fila * RH;
    if(fila % 2){ g.fillStyle = "#f4f6f6"; g.fillRect(x, yy, CW, RH); }
    txt(i + 1, x + 44, yy + 31, F(500, 20), "#5f6b70", "right");
    txt(p.guia, x + 58, yy + 31, F(800, 26));
    txt(ab(p.emp), x + 390, yy + 31, F(800, 20), colEmp(p.emp));
    txt("salió " + fechaHora(salioDe(p)), x + CW - 10, yy + 31, F(400, 19), "#33403f", "right");
  });
  if(!n) txt("Sin entregados en esta quincena.", X0, Y0 + 70, F(500, 24), "#5f6b70");
  if(nd) txt(`Guías devueltas (${nd}) · no se pagan`, X0, yDev, F(800, 26));
  d.devs.forEach((x, i) => {
    const fila = i % Rd, xx = X0 + Math.floor(i / Rd) * (CW + GAP), yy = yDev + 20 + fila * RH;
    if(fila % 2){ g.fillStyle = "#f4f6f6"; g.fillRect(xx, yy, CW, RH); }
    txt(i + 1, xx + 44, yy + 31, F(500, 20), "#5f6b70", "right"); txt(x.guia, xx + 58, yy + 31, F(700, 24)); txt(ab(x.emp), xx + 350, yy + 31, F(800, 20), colEmp(x.emp));
    let m = x.motivo; g.font = F(600, 18); while(m.length > 4 && g.measureText(m).width > CW - 400) m = m.replace(/.…?$/, "…");
    txt(m, xx + CW - 10, yy + 31, F(600, 18), "#8a4b00", "right");
  });
  txt(`Se pagan solo los entregados: ${txtValor(d.s.tar)} = ${pesos(d.s.valor)}`, P, H - 28, F(600, 20), "#33403f");
  esloganCanvas(g, W - P, H - 28, W - 2 * P - g.measureText(`Se pagan solo los entregados: ${txtValor(d.s.tar)} = ${pesos(d.s.valor)}`).width - 30, F(700, 20), MARCA.fondo, "right");
  return new Promise(res => c.toBlob(res, "image/png"));
}
async function compartirLiq(d){
  const texto = textoLiq(d);
  try{
    const b = await imagenLiq(d), f = new File([b], `liquidacion-${nombreArchivo(d.r.nombre, "repartidor")}-${d.q}.png`, {type: "image/png"});
    if(navigator.canShare && navigator.canShare({files: [f]})){ await navigator.share({files: [f], title: "Liquidación " + d.num, text: texto}); return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    window.open("https://wa.me/?text=" + encodeURIComponent(texto), "_blank", "noopener");
    toast("Imagen descargada: adjúntala en el chat de WhatsApp que se abrió.");
  }catch(e){ if(e && e.name === "AbortError") return; toast("No se pudo compartir: " + (e.message || e)); }
}
function abrirLiq(rid, q){
  const d = datosLiq(rid, q);
  const aviso = !qLocal(q) && !NUBE_Q.has(q) ? `<p class="alerta liqAviso">Quincena de hace más de un mes: puede salir incompleta. En Pagos toca «Traer de la nube».</p>` : "";
  const fDia = d.dias.length ? `<div class="plDiaBox"><label>Ver la planilla de pago de un día<select id="liqDiaSel"><option value="">Elige la fecha…</option>${d.dias.map(([dia, l, n, dv, v]) => `<option value="${esc(dia)}">${esc(diaTxt(dia))} · ${l} llevadas · ${n} entregadas · ${dv} devueltas = ${pesos(v)}</option>`).join("")}</select></label>
    <span class="hint">O toca el día en «Por día de salida».</span></div>` : "";
  const pub = typeof txtPublicacion === "function" ? `<p class="hint liqPubTxt" id="liqPub" style="margin:0 0 8px">${esc(txtPublicacion(rid, q))}</p>` : "";
  mostrarListado("Liquidación · " + d.r.nombre, aviso + pub + fDia + htmlLiq(d),
    [["Compartir (WhatsApp)", () => compartirLiq(d), "primary"],
     ["Imprimir / PDF", () => window.print()],
     ["Copiar texto", async () => { try{ await navigator.clipboard.writeText(textoLiq(d)); toast("Liquidación copiada."); }catch(e){ toast("No se pudo copiar."); } }],
     ["Excel", () => excelLiq(d)],
     ...(typeof publicarLiqYa === "function" ? [["Publicar al repartidor", () => publicarLiqYa(rid, q)]] : []),
     ["Volver a Pagos", abrirPagos]]);
  $("dlgLista").classList.add("conPlanilla");
  $("dlgLista").addEventListener("close", () => $("dlgLista").classList.remove("conPlanilla"), {once: true});
  $("ltBody").querySelectorAll(".liqDiaBtn").forEach(b => b.onclick = () => abrirDiaPago(rid, q, b.dataset.dia));
  if($("liqDiaSel")) $("liqDiaSel").onchange = e => { if(e.target.value) abrirDiaPago(rid, q, e.target.value); };
}

/* v3.06: PLANILLA DE PAGO POR DÍA. Pedido de Camilo: quien paga debe poder ver, por fecha, la planilla de ese día y lo
   que se paga de ella. Sale de los mismos cálculos de la liquidación (resumenQuincena: llevadas por día de salida y
   entregados por día de salida), así que la suma de los días es exactamente la liquidación. Por cada guía llevada ese
   día: salida, zona, empresa, cómo terminó y valor. Se compara con la planilla original (psPlanilla), que además trae
   las guías escaneadas por error que el mismo día pasaron a otro repartidor (no cuentan). Solo lectura: no registra
   nada, no cambia Supabase ni la sincronización. */
function salidaLlevada(rid, x){
  const p = PAQ.get(x.guia), dia = diaDe(x.at);
  const e = p ? p.evs.filter(e => e.tipo === "ASIGNADO" && e.d && e.d.rid === rid && diaDe(e.at) === dia).pop() : null;
  const d = e ? e.d : {}, z = d.zsal && ZONAS.get(d.zsal);
  return {sal: +d.sal || 0, zona: z ? z.nombre : d.zona || ""};
}
/* v3.07: todas las guías de la quincena con su día de salida, salida, zona, cómo terminó y si se pagan. La usan la
   planilla de pago del día (Bodega) y lo que se publica al repartidor («Mis pagos» en la Ruta): mismas filas, mismas
   cifras. Entregadas cuya salida no está entre las llevadas (raro: datos incompletos) se agregan igual. */
function filasPago(rid, s){
  const tarifa = tarifaActual(), diaPaga = new Map(s.ent.map(p => [p.guia, diaDe(salioDe(p))]));
  const filas = s.llevDet.map(x => ({...x, dia: diaDe(x.at), ...salidaLlevada(rid, x)}));
  const vistas = new Set(filas.map(x => x.guia + "|" + x.dia));
  s.ent.forEach(p => { const dia = diaPaga.get(p.guia); if(!vistas.has(p.guia + "|" + dia)) filas.push({guia: p.guia, at: salioDe(p), dia, emp: p.emp || "", cat: "ent", fin: "Entregada", ...salidaLlevada(rid, {guia: p.guia, at: salioDe(p)})}); });
  filas.forEach(x => { x.paga = diaPaga.get(x.guia) === x.dia; x.valor = x.paga ? tarifaDe(x) : 0; });
  return filas.sort((a, b) => a.dia.localeCompare(b.dia) || (a.sal || 99) - (b.sal || 99) || (a.zona || "").localeCompare(b.zona || "", "es") || a.at.localeCompare(b.at));
}
function datosDiaPago(rid, q, dia){
  const r = REPS.get(rid) || {rid, nombre: repNombre(rid)}, s = resumenQuincena(rid, q), tarifa = tarifaActual(), dias = diasDeQuincena(s);
  const filas = filasPago(rid, s).filter(x => x.dia === dia);
  const porSal = new Map();
  filas.forEach(x => { const k = x.sal || 0, o = porSal.get(k) || {sal: k, zona: x.zona, llev: 0, ent: 0, dev: 0, otras: 0, valor: 0};
    o.llev++; if(x.paga){ o.ent++; o.valor += x.valor; } else if(x.cat === "dev") o.dev++; else o.otras++; porSal.set(k, o); });
  const no = s.llevNo.filter(x => diaDe(x.at) === dia);
  const ent = filas.filter(x => x.paga).length, dev = filas.filter(x => !x.paga && x.cat === "dev").length;
  // Planilla original: solo con los datos del celular y de un día ya cerrado (la de hoy muestra lo que sigue en ruta).
  const plan = !s.nube && dia !== hoy() ? psPlanilla(rid, dia).length : null;
  const ini = String(r.nombre || "R").split(/\s+/).map(w => w[0] || "").join("").slice(0, 3).toUpperCase();
  return {r, q, s, dia, dias, tarifa, filas, porSal: [...porSal.values()].sort((a, b) => (a.sal || 99) - (b.sal || 99)), no, plan,
    llev: filas.length, ent, dev, otras: filas.length - ent - dev, valor: filas.reduce((a, x) => a + x.valor, 0),
    tarDia: porClase(filas.filter(x => x.paga)), tarTxt: txtTarifas(porClase(filas.filter(x => x.paga))),
    num: `PD-${dia.slice(2, 4)}${dia.slice(5, 7)}${dia.slice(8, 10)}-${ini}`, quincena: nombreQuincena(q),
    diaPago: textoFecha(fechaPago(q)) + " " + fechaPago(q).getFullYear(), gen: fechaHora(new Date().toISOString()), por: USER.name};
}
const salTxtPago = o => o.sal ? ordSal(o.sal) + " salida" + (o.zona ? " · " + o.zona : "") : (o.zona ? "Sin número · " + o.zona : "Sin número de salida");
function txtPlanOriginal(d){
  if(d.plan == null) return d.dia === hoy() ? "Hoy la planilla original muestra solo lo que sigue en ruta." : "";
  const n = d.no.length;
  return d.plan === d.llev + n ? `Planilla original del día: ${d.plan} guía(s) = ${d.llev} llevadas` + (n ? ` + ${n} escaneada(s) por error que pasaron a otro repartidor el mismo día (no cuentan)` : "") + "."
    : `Planilla original del día: ${d.plan} guía(s); aquí cuentan ${d.llev} llevadas${n ? ` y ${n} escaneada(s) por error` : ""}. La diferencia son guías que cambiaron después (revisar en Consultar).`;
}
function htmlDiaPago(d){
  const caja = (n, t, cls) => `<div class="plBox ${cls || ""}"><b>${n}</b><span>${esc(t)}</span></div>`;
  return `<div class="pl" id="planilla">
    <header class="plHead"><div><div class="plMarca">${marcaSvg()}</div><h1>Planilla de pago del día</h1><div class="plSal">${esc(diaTxt(d.dia))}</div></div>
      <div class="plNum"><span>N.º</span><b>${esc(d.num)}</b><span>${esc(d.gen)}</span></div></header>
    <section class="plInfo">
      <div><span>Repartidor</span><b>${esc(d.r.nombre)}</b></div>
      <div><span>Día de salida</span><b>${esc(diaTxt(d.dia))}</b></div>
      <div><span>Quincena</span><b>${esc(d.quincena)} · se paga el ${esc(d.diaPago)}</b></div>
      <div><span>Tarifa por entregado</span><b>${esc(d.tarTxt)}</b></div>
    </section>
    <section class="plRes liqRes pdRes">${caja(d.llev, "llevadas")}${caja(d.ent, "entregadas (se pagan)", "tot")}${caja(d.dev, "devueltas")}${d.otras ? caja(d.otras, "otras (no se pagan)") : ""}${caja(pesos(d.valor), "valor del día", "tot")}</section>
    ${txtPlanOriginal(d) ? `<p class="liqNota pdPlan">${esc(txtPlanOriginal(d))}</p>` : ""}
    <h2 class="liqTit">Por salida</h2>
    <div class="tbScroll"><table class="plTb pdSal"><thead><tr><th>Salida</th><th class="n">Llevadas</th><th class="n">Entregadas</th><th class="n">Devueltas</th><th class="n">Otras</th><th class="n">Valor</th></tr></thead>
      <tbody>${d.porSal.map(o => `<tr><td>${esc(salTxtPago(o))}</td><td class="n">${o.llev}</td><td class="n">${o.ent}</td><td class="n">${o.dev}</td><td class="n">${o.otras}</td><td class="n">${pesos(o.valor)}</td></tr>`).join("") || `<tr><td colspan="6" class="plVacio">Sin salidas este día.</td></tr>`}
        <tr class="plTot"><td>Total del día</td><td class="n">${d.llev}</td><td class="n">${d.ent}</td><td class="n">${d.dev}</td><td class="n">${d.otras}</td><td class="n">${pesos(d.valor)}</td></tr></tbody></table></div>
    <h2 class="liqTit">Guías del día (${d.llev})</h2>
    <div class="tbScroll"><table class="plTb pdGuias"><thead><tr><th class="c">#</th><th>Guía</th><th>Salida</th><th>Zona</th><th>Empresa</th><th>Cómo terminó</th><th class="n">Valor</th></tr></thead>
      <tbody>${d.filas.map((x, i) => `<tr class="${x.paga ? "pdPaga" : "pdNo"}"><td class="c">${i + 1}</td><td class="g">${esc(x.guia)}</td><td>${x.sal ? esc(ordSal(x.sal)) : "—"}</td><td>${esc(x.zona || "—")}</td><td>${esc(x.emp || "")}</td><td>${esc(x.paga ? "Entregada · se paga" : x.fin)}</td><td class="n">${pesos(x.valor)}</td></tr>`).join("") || `<tr><td colspan="7" class="plVacio">Sin guías este día.</td></tr>`}</tbody></table></div>
    ${d.no.length ? `<h2 class="liqTit">No cuentan (${d.no.length})</h2><p class="liqNota">Se escanearon a su nombre y el mismo día pasaron a otro repartidor sin que él reportara nada.</p>
    <div class="tbScroll"><table class="plTb pdNoCuentan"><thead><tr><th class="c">#</th><th>Guía</th><th>Escaneada</th><th>Qué pasó</th></tr></thead>
      <tbody>${d.no.map((x, i) => `<tr><td class="c">${i + 1}</td><td class="g">${esc(x.guia)}</td><td>${esc(fechaHora(x.at))}</td><td>${esc(x.fin)}</td></tr>`).join("")}</tbody></table></div>` : ""}
    <section class="plFirmas">
      <div><span>Revisó (bodega)</span><div class="plLinea"></div><small>Nombre: ${esc(d.por)}</small><small>Firma</small></div>
      <div><span>Recibí conforme (repartidor)</span><div class="plLinea"></div><small>Nombre: ${esc(d.r.nombre)} · C.C. ______________</small><small>Firma</small></div>
    </section>
    <p class="plPie">${marcaPie()}Se pagan solo las entregadas que salieron este día (${txtValor(d.tarDia)} = ${pesos(d.valor)}). La suma de todos los días es la liquidación de la quincena (${d.s.n} = ${pesos(d.s.valor)}).${d.s.nube ? " Datos traídos de la nube (salida y zona pueden faltar)." : ""} Documento de control interno · ${esc(d.gen)}</p>
  </div>`;
}
function excelDiaPago(d){
  descargarXlsx([{nombre: "Pago del dia", anchos: [6, 22, 22, 18, 12, 46, 12], filas: [
    [{v: "Planilla de pago del día " + d.num, b: true}], ["Repartidor", d.r.nombre], ["Día de salida", diaTxt(d.dia)], ["Quincena", d.quincena + " · se paga el " + d.diaPago], ["Tarifa por entregado", soloGeneral(d.tarDia) ? d.tarifa : d.tarTxt], [],
    ["Llevadas", d.llev], ["Entregadas (se pagan)", d.ent], ["Devueltas", d.dev], ["Otras (no se pagan)", d.otras], [{v: "Valor del día", b: true}, {v: d.valor, b: true}],
    ...(txtPlanOriginal(d) ? [[txtPlanOriginal(d)]] : []), [],
    [{v: "Salida", b: true}, {v: "Llevadas", b: true}, {v: "Entregadas", b: true}, {v: "Devueltas", b: true}, {v: "Otras", b: true}, {v: "Valor", b: true}],
    ...d.porSal.map(o => [salTxtPago(o), o.llev, o.ent, o.dev, o.otras, o.valor]), [],
    ["#", "Guía", "Salida", "Zona", "Empresa", "Cómo terminó", "Valor"],
    ...d.filas.map((x, i) => [i + 1, x.guia, x.sal ? ordSal(x.sal) : "", x.zona, x.emp, x.paga ? "Entregada · se paga" : x.fin, x.valor]),
    [], [{v: "Total", b: true}, d.llev, "", "", "", "", {v: d.valor, b: true}],
    ...(d.no.length ? [[], [{v: "No cuentan (escaneadas por error)", b: true}], ...d.no.map((x, i) => [i + 1, x.guia, fechaHora(x.at), "", "", x.fin])] : [])]}],
    `pago-dia-${nombreArchivo(d.r.nombre, "repartidor")}-${d.dia}.xlsx`);
}
// v3.07: el resumen del día en texto, para mandarlo al repartidor por WhatsApp.
const textoDiaPago = d => `${MARCA.nombre} · Planilla de pago ${d.num}\nRepartidor: ${d.r.nombre}\nDía de salida: ${diaTxt(d.dia)} · quincena ${d.quincena} (se paga el ${d.diaPago})\n` +
  `Llevadas ${d.llev} · Entregadas (se pagan) ${d.ent} · Devueltas ${d.dev}${d.otras ? ` · Otras ${d.otras}` : ""}\nValor del día: ${txtValor(d.tarDia)} = ${pesos(d.valor)}\n` +
  d.porSal.map(o => `${salTxtPago(o)}: ${o.llev} llevadas, ${o.ent} entregadas = ${pesos(o.valor)}`).join("\n") + "\n\n" +
  d.filas.map((x, i) => `${i + 1}. ${x.guia}${x.sal ? " · " + ordSal(x.sal) : ""}${x.zona ? " · " + x.zona : ""} · ${x.paga ? "Entregada " + pesos(x.valor) : x.fin}`).join("\n");
async function compartirDiaPago(d){
  const texto = textoDiaPago(d);
  try{ if(navigator.share){ await navigator.share({title: "Planilla de pago " + d.num, text: texto}); return; } }
  catch(e){ if(e && e.name === "AbortError") return; }
  window.open("https://wa.me/?text=" + encodeURIComponent(texto), "_blank", "noopener");
}
function abrirDiaPago(rid, q, dia){
  const r = REPS.get(rid) || {rid, nombre: repNombre(rid)}, dias = diasDeQuincena(resumenQuincena(rid, q));
  if(!dia || !dias.some(x => x[0] === dia)) dia = dia || (dias.length ? dias[dias.length - 1][0] : rangoQuincena(q)[0].toISOString().slice(0, 10));
  const d = datosDiaPago(rid, q, dia), i = dias.findIndex(x => x[0] === dia);
  const ops = dias.some(x => x[0] === dia) ? dias : [...dias, [dia, 0, 0]].sort((a, b) => a[0].localeCompare(b[0]));
  const ctl = `<div class="plDiaBox pdCtl"><label>Fecha de salida<select id="pdDia">${ops.map(([k, l, n, , v]) => `<option value="${esc(k)}"${k === dia ? " selected" : ""}>${esc(diaTxt(k))} · ${l} llevadas · ${n} entregadas = ${pesos(v || 0)}</option>`).join("")}</select></label>
    <div class="row"><button type="button" class="small" id="pdAnt"${i > 0 ? "" : " disabled"}>← Día anterior</button><button type="button" class="small" id="pdSig"${i >= 0 && i < dias.length - 1 ? "" : " disabled"}>Día siguiente →</button></div>
    <span class="hint">${dias.length} día(s) con salidas en ${esc(d.quincena)}. Quincena: ${d.s.n} entregadas = ${pesos(d.s.valor)}.</span></div>`;
  const volverAqui = () => abrirDiaPago(rid, q, dia);
  mostrarListado("Pago del día · " + r.nombre, ctl + htmlDiaPago(d),
    [["Imprimir / PDF", () => window.print(), "primary"],
     ["Compartir (WhatsApp)", () => compartirDiaPago(d)],
     ["Excel", () => excelDiaPago(d)],
     ...(d.plan != null ? [["Planilla original del día", () => abrirPlanilla(r, opcionesSalida(r, dia).length > 1 ? "todas" : undefined, dia, volverAqui)]] : []),
     ["Liquidación de la quincena", () => abrirLiq(rid, q)],
     ["Volver a Pagos", abrirPagos]]);
  $("dlgLista").classList.add("conPlanilla");
  $("dlgLista").addEventListener("close", () => $("dlgLista").classList.remove("conPlanilla"), {once: true});
  $("pdDia").onchange = e => abrirDiaPago(rid, q, e.target.value);
  $("pdAnt").onclick = () => { if(i > 0) abrirDiaPago(rid, q, dias[i - 1][0]); };
  $("pdSig").onclick = () => { if(i >= 0 && i < dias.length - 1) abrirDiaPago(rid, q, dias[i + 1][0]); };
  $("ltBody").scrollTop = 0;
}
