/* v3.07: «Mis pagos» del repartidor — lado Bodega: publicar la liquidación de cada repartidor.
   Decisión (17 dic): el repartidor ve en su app de Ruta EXACTAMENTE lo que ve quien paga (no se recalcula en la Ruta:
   el cálculo de pagos vive solo aquí y está validado con SQL). Se publica una copia por repartidor y quincena en la
   tabla bodega_liquidaciones (supabase/liquidaciones.sql), que se reemplaza en cada publicación:
   - al «Cerrar liquidación» de un repartidor (quincena de hoy y la que toca pagar),
   - al «Marcar pagado» o «Deshacer último pago» (esa quincena),
   - con «Publicar al repartidor» en su Liquidación.
   Sin señal queda en una cola del celular (LIQ_KEY) y sube con la sincronización (doSync) o al volver la señal; la
   copia se arma AL SUBIR, con los datos que haya en ese momento. Si falta correr el script, la cola espera (no se
   pierde). Sin datos del cliente (Ley 1581): guía, día, salida, zona, empresa, cómo terminó y valor. No se escribe en
   bodega_eventos ni cambia la sincronización entre celulares de la bodega. */
"use strict";
const LIQ_KEY = "bodega.liqPend.v1", LIQ_PUB_KEY = "bodega.liqPub.v1";
let liqTimer = null, subiendoLiq = null, liqFalta = false;
// Texto que ve el repartidor para lo que no se paga (sin nombres de otros repartidores).
const CAT_REP = {dev: "Devuelta", fal: "Faltante", ruta: "En ruta (sin liquidar)", otraSalida: "Volvió a salir otro día (cuenta ese día)",
  otro: "La terminó otro repartidor", bodega: "Volvió a la bodega", error: "No cuenta"};
function snapLiq(rid, q){
  const r = REPS.get(rid) || {rid, nombre: repNombre(rid)}, s = resumenQuincena(rid, q), tarifa = tarifaActual(), filas = filasPago(rid, s);
  const c = cuentaPago(rid, q, s), desc = c.d, movs = lineasMov(q, c, movsDe(rid, q)), fp = fechaPago(q);
  const dias = new Map();
  // v3.11: [5] = valor del día (cada guía con la tarifa de su empresa: Amazon puede ir distinto).
  filas.forEach(x => { const o = dias.get(x.dia) || [x.dia, 0, 0, 0, 0, 0]; o[1]++; if(x.paga){ o[2]++; o[5] += x.valor; } else if(x.cat === "dev") o[3]++; else o[4]++; dias.set(x.dia, o); });
  const pagos = pagosVigentes(s.pagos).filter(p => !p.mov).map(p => [p.at, p.n, p.valor, txtPagoAj(p)]);
  return {v: 1, rid, nombre: r.nombre, q, quincena: nombreQuincena(q), pago: diaDe(fp.toISOString()), tarifa, tarTxt: txtTarifas(s.tar),
    n: s.n, valor: s.valor, pagN: s.pagN, pagV: s.pagV, pendN: s.pendN, pendV: c.total, movs: movs.map(x => [x.at || "", x.t, x.v, x.m]), resto: c.resto, descN: desc.n, descV: desc.v,
    demasN: demasDe(s), llev: s.llev, dev: s.dev, fal: s.fal, no: s.llevNo.length,
    dias: [...dias.values()].sort((a, b) => a[0].localeCompare(b[0])),
    g: filas.map(x => [x.guia, x.dia, x.sal || 0, x.zona || "", x.emp || "", x.paga ? "ent" : x.cat, x.paga ? "Entregada" : x.cat === "dev" ? x.fin : CAT_REP[x.cat] || "No se paga", x.valor]),
    pagos, gen: new Date().toISOString(), por: USER.name};
}
const qsAPublicar = () => [...new Set([quincenaDe(new Date().toISOString()), quincenaAPagar()])];
/* v3.09: todos los repartidores con movimiento en la quincena de hoy o en la que toca pagar. Se hace sola una vez al
   día (primera sincronización del día en este celular: LIQ_DIA_KEY) y con «Publicar a todos» en Pagos, para que
   «Mis pagos» nunca quede vacío esperando a que se cierre una liquidación. Devuelve cuántos repartidores. */
const LIQ_DIA_KEY = "bodega.liqDia.v1";
function publicarTodos(){
  const qs = qsAPublicar(); let n = 0;
  // Solo las quincenas en las que ese repartidor tiene movimiento (no se publican quincenas vacías).
  [...REPS.values()].forEach(r => { const con = qs.filter(q => { const s = resumenQuincena(r.rid, q); return s.llev || s.n || s.pagN || movsDe(r.rid, q).length; });
    if(con.length){ programarLiq(r.rid, con); n++; } });
  store.set(LIQ_DIA_KEY, hoy());
  return n;
}
function programarLiq(rid, qs){
  if(!rid) return;
  const p = store.get(LIQ_KEY) || {}, t = Date.now();
  (qs || qsAPublicar()).forEach(q => { p[rid + "|" + q] = t; });
  store.set(LIQ_KEY, p);
  clearTimeout(liqTimer); liqTimer = setTimeout(() => subirLiquidaciones().catch(e => console.warn("liquidaciones", e)), 3000);
}
const liqPublicada = (rid, q) => (store.get(LIQ_PUB_KEY) || {})[rid + "|" + q] || null;
const liqPendiente = (rid, q) => !!(store.get(LIQ_KEY) || {})[rid + "|" + q];
function subirLiquidaciones(){
  if(subiendoLiq) return subiendoLiq;
  subiendoLiq = (async () => {
    if(!syncOn() || !navigator.onLine) return;
    if(store.get(LIQ_DIA_KEY) !== hoy()) publicarTodos();   // v3.09: una vez al día, todos
    const ks = Object.keys(store.get(LIQ_KEY) || {});
    if(!ks.length) return;
    for(const k of ks){
      const t = (store.get(LIQ_KEY) || {})[k], [rid, q] = k.split("|");
      // Solo con los datos completos de la quincena (en el celular o traídos de la nube): nunca publicar una parcial.
      if(REPS.has(rid) && qConocida(q)){
        try{
          await sb("bodega_liquidaciones?on_conflict=rid,q", {method: "POST", headers: {Prefer: "resolution=merge-duplicates,return=minimal"},
            body: JSON.stringify([{rid, q, datos: snapLiq(rid, q), at: new Date().toISOString(), por: USER.name}])});
          liqFalta = false;
          const pub = store.get(LIQ_PUB_KEY) || {}; pub[k] = new Date().toISOString(); store.set(LIQ_PUB_KEY, pub);
        }catch(e){
          // Falta correr supabase/liquidaciones.sql (tabla inexistente): la cola espera, no se pierde nada.
          if(e.status === 404 || e.code === "42P01" || e.code === "PGRST205"){ liqFalta = true; return; }
          throw e;
        }
      }
      // Se quita de la cola solo si nadie la volvió a pedir mientras subía.
      const p = store.get(LIQ_KEY) || {}; if(p[k] === t){ delete p[k]; store.set(LIQ_KEY, p); }
    }
  })().finally(() => { subiendoLiq = null; });
  return subiendoLiq;
}
// Estado de la publicación, para la Liquidación.
function txtPublicacion(rid, q){
  const pub = liqPublicada(rid, q);
  if(liqFalta) return "⚠ «Mis pagos» del repartidor aún no está activo en la nube: falta correr supabase/liquidaciones.sql.";
  if(!syncOn()) return "Para que el repartidor la vea en su app («Mis pagos»), conecta la nube (☰ → Equipo).";
  if(liqPendiente(rid, q)) return "Pendiente de publicar al repartidor (sube con la próxima sincronización).";
  return pub ? `Publicada al repartidor («Mis pagos» en su app): ${fechaHora(pub)}.` : "Aún no se ha publicado al repartidor.";
}
async function publicarLiqYa(rid, q){
  programarLiq(rid, [q]); clearTimeout(liqTimer);
  try{ await subirLiquidaciones(); }catch(e){ toast("No se pudo publicar: " + (e.message || e)); }
  toast(liqPendiente(rid, q) ? txtPublicacion(rid, q) : `Liquidación publicada: ${repNombre(rid)} ya la ve en «Mis pagos».`);
  if($("liqPub")) $("liqPub").textContent = txtPublicacion(rid, q);
}
window.addEventListener("online", () => subirLiquidaciones().catch(() => {}));
