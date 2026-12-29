/* Sincronización con Supabase (mismo proyecto que Ruta de Entregas, tablas bodega_*; ver supabase/bodega.sql).
   Solo se AGREGAN eventos: cada celular sube los suyos y baja los de los demás por número de orden (seq).
   Sin señal, los eventos quedan en IndexedDB y suben cuando vuelve. La clave pública es segura de publicar:
   lo que protege los datos son las reglas RLS. Sesión de Supabase: una por celular (la cuenta de la bodega). */
"use strict";
const SB_URL = "https://aptyzcodlubefqrscmvc.supabase.co";
const SB_KEY = "sb_publishable_dNrUbYZmql3Qei4-peiJNQ_4waYeXkx";
const SYNC_KEY = "bodega.sync.v1";
const SYNC_EVERY = 15000, LOTE_SUBIR = 200, LOTE_BAJAR = 1000, SOLAPE_SEQ = 500, DIAS_INICIALES = 30;
// sync = {email, uid, nombre, rol, access, refresh, exp, seq, last, err, catalogo}
let sync = store.get(SYNC_KEY) || null;
const saveSync = () => store.set(SYNC_KEY, sync);
const syncOn = () => !!(sync && sync.refresh);

/* ---- Sesión (igual que pedidos-/js/11-equipo.js) ---- */
async function sbAuth(grant, body){
  const r = await fetch(`${SB_URL}/auth/v1/token?grant_type=${grant}`, {method:"POST", headers:{apikey:SB_KEY, "Content-Type":"application/json"}, body:JSON.stringify(body)});
  const j = await r.json().catch(() => ({}));
  if(!r.ok){ const e = new Error(j.error_description || j.msg || j.message || ("HTTP " + r.status)); e.status = r.status; throw e; }
  return j;
}
function setTokens(j){ sync.access = j.access_token; sync.refresh = j.refresh_token; sync.exp = Date.now() + (j.expires_in || 3600) * 1000; if(j.user && j.user.id) sync.uid = j.user.id; }
async function sbToken(){
  if(!syncOn()) throw new Error("No has conectado la nube.");
  if(!sync.access || Date.now() > sync.exp - 60000){
    try{ setTokens(await sbAuth("refresh_token", {refresh_token: sync.refresh})); saveSync(); }
    catch(e){
      if(e.status === 400 || e.status === 401){ sync.access = sync.refresh = null; sync.err = "La sesión venció: vuelve a conectar la nube."; saveSync(); pintarSync(); }
      throw e;
    }
  }
  return sync.access;
}
async function sb(path, opt = {}){
  const t = await sbToken();
  const r = await fetch(SB_URL + "/rest/v1/" + path, {...opt, headers:{apikey:SB_KEY, Authorization:"Bearer " + t, "Content-Type":"application/json", ...(opt.headers || {})}});
  if(!r.ok){ const j = await r.json().catch(() => ({})); const e = new Error(j.message || ("HTTP " + r.status)); e.status = r.status; e.code = j.code; throw e; }
  if(r.status === 204 || r.status === 201) { const txt = await r.text(); return txt ? JSON.parse(txt) : null; }
  const txt = await r.text(); return txt ? JSON.parse(txt) : null;
}
const filaNube = e => ({id: e.id, at: e.at, tipo: e.tipo, guia: e.guia, d: e.d, por: e.por, dev: e.dev});
const COLS = "seq,id,at,tipo,guia,d,por,dev";

/* ---- Sincronizar: 1) subir lo pendiente, 2) bajar lo nuevo de los demás ---- */
let syncing = null, syncTimer = null, rechazados = 0;
function syncNow(manual){
  if(!syncOn()) return Promise.resolve();
  if(syncing) return syncing;
  if(!navigator.onLine){ if(manual) toast("Sin internet: se sincroniza cuando vuelva la señal."); return Promise.resolve(); }
  syncing = doSync(manual).finally(() => { syncing = null; saveSync(); pintarSync(); if(typeof trasSincronizar === "function") trasSincronizar(); });   // v3.17: 17-celulares.js
  return syncing;
}
// v3.04: el servidor cancela una consulta que pasa de ~8 s («statement timeout», 57014). Un lote grande (un celular que
// juntó cientos de lecturas sin señal) se parte en mitades hasta que pase, en vez de fallar siempre igual.
const esLentitud = e => e && (e.code === "57014" || e.status === 504 || e.status === 503 || /statement timeout|canceling statement/i.test(e.message || ""));
async function subir(lista){
  try{ await sb("bodega_eventos?on_conflict=id", {method:"POST", headers:{Prefer:"resolution=ignore-duplicates,return=minimal"}, body:JSON.stringify(lista.map(filaNube))}); await marcarSubidos(lista.map(e => e.id)); return; }
  catch(e){
    if(esLentitud(e) && lista.length > 10){ const m = Math.ceil(lista.length / 2); await subir(lista.slice(0, m)); await subir(lista.slice(m)); return; }
    if(e.status !== 403 && e.status !== 400 && e.code !== "42501" && e.code !== "23514") throw e;
  }
  // Algún evento no lo acepta el servidor (permiso o dato inválido): se suben uno por uno y se apartan los rechazados.
  for(const ev of lista){
    try{ await sb("bodega_eventos?on_conflict=id", {method:"POST", headers:{Prefer:"resolution=ignore-duplicates,return=minimal"}, body:JSON.stringify([filaNube(ev)])}); await marcarSubidos([ev.id]); }
    catch(e){ if(e.status === 403 || e.status === 400 || e.code === "42501" || e.code === "23514"){ ev.sub = 2; await idbPutMuchos([ev]); rechazados++; } else throw e; }
  }
}
async function doSync(manual){
  pintarSync("Sincronizando…");
  let llegaron = 0;
  try{
    const pend = pendientesSubir();
    for(let i = 0; i < pend.length; i += LOTE_SUBIR) await subir(pend.slice(i, i + LOTE_SUBIR));
    if(typeof subirDatosEntrega === "function") await subirDatosEntrega().catch(e => console.warn("datos de entrega", e));
    if(typeof subirLiquidaciones === "function") await subirLiquidaciones().catch(e => console.warn("liquidaciones", e));   // v3.07
    // Primera vez en este celular: todo el catálogo (repartidores y lotes) y los últimos 30 días de paquetes.
    if(!sync.catalogo){
      const cat = await sb(`bodega_eventos?select=${COLS}&tipo=in.(REP,REP_ZONAS,ZONA,LOTE,LOTE_CERRADO,PAGO,TARIFA)&order=seq.asc`) || [];
      llegaron += aplicarRemotos(cat);
      const desde = new Date(Date.now() - DIAS_INICIALES * 864e5).toISOString();
      let seq = 0;
      for(;;){
        const rows = await sb(`bodega_eventos?select=${COLS}&srv_at=gte.${encodeURIComponent(desde)}&seq=gt.${seq}&order=seq.asc&limit=${LOTE_BAJAR}`) || [];
        llegaron += aplicarRemotos(rows);
        if(rows.length) seq = rows[rows.length - 1].seq;
        if(rows.length < LOTE_BAJAR) break;
      }
      if(!seq){ const u = await sb(`bodega_eventos?select=seq&order=seq.desc&limit=1`) || []; seq = u.length ? u[0].seq : 0; }
      sync.seq = seq; sync.catalogo = true;
    } else {
      // Se repasan los últimos SOLAPE_SEQ números: un evento que se guardó en el servidor un instante después de otro
      // con número mayor no se pierde (los repetidos se ignoran por su id).
      let desde = Math.max(0, (sync.seq || 0) - SOLAPE_SEQ);
      for(;;){
        const rows = await sb(`bodega_eventos?select=${COLS}&seq=gt.${desde}&order=seq.asc&limit=${LOTE_BAJAR}`) || [];
        llegaron += aplicarRemotos(rows);
        if(rows.length){ desde = rows[rows.length - 1].seq; if(desde > (sync.seq || 0)) sync.seq = desde; }
        if(rows.length < LOTE_BAJAR) break;
      }
    }
    await traerVinculos();
    sync.last = Date.now(); sync.err = rechazados ? `${rechazados} lectura(s) no las aceptó el servidor (permiso). Revisa el rol de esta cuenta.` : "";
    if(llegaron && !manual) toast(`Llegaron ${llegaron} lectura(s) de otros celulares.`);
    if(manual) toast(llegaron ? `Sincronizado: llegaron ${llegaron} lectura(s).` : "Sincronizado.");
  }catch(e){
    sync.err = "No se pudo sincronizar (" + (e.message || e) + "). Se reintenta solo.";
    if(manual) toast(sync.err);
  }
}
/* v3.04: antes de cerrar algo que otro equipo pudo haber cerrado (una liquidación, el cierre del día, poner en 0), el
   equipo debe estar al día con la nube. Caso real (11 dic): un celular no subió la liquidación del 10 dic (389
   entregas); en la mañana se volvió a cerrar desde el PC y quedó hecha dos veces. Se intenta sincronizar primero; si no
   se puede, se explica por qué y solo se sigue si la persona lo confirma. Sin nube conectada no aplica. */
const NUBE_FRESCA_MIN = 3;
function estadoNube(){
  if(!syncOn()) return {ok: true};
  const pend = pendientesSubir().length, min = sync.last ? (Date.now() - sync.last) / 60000 : null;
  const por = !navigator.onLine ? "no hay internet" : sync.err ? "la nube dio error (" + sync.err.replace(/^No se pudo sincronizar \(|\)\. Se reintenta solo\.$/g, "") + ")"
    : min == null ? "este equipo todavía no ha sincronizado nunca" : pend ? `tiene ${pend} lectura(s) sin subir`
    : min >= NUBE_FRESCA_MIN ? `la última sincronización fue hace ${Math.round(min)} min` : "";
  return {ok: !por, por, pend};
}
async function asegurarNube(que){
  if(!syncOn()) return true;
  if(navigator.onLine){ pintarSync("Sincronizando…"); await syncNow(false).catch(() => {}); }
  const x = estadoNube(); if(x.ok) return true;
  return confirmar("Este equipo no está al día", `Antes de ${que}, sincroniza: ${x.por}. Si otro equipo ya lo hizo, quedaría hecho dos veces y los conteos no cuadran. Revisa ☰ → Equipo.`, "Seguir de todas formas", true);
}

// Después de cada lectura se sube a los pocos segundos (agrupa varias seguidas).
alCambiar(origen => { if(origen === "local" && syncOn()){ clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(false), 3000); } pintarSync(); });
setInterval(() => { if(document.visibilityState === "visible") syncNow(false); }, SYNC_EVERY);
document.addEventListener("visibilitychange", () => { if(document.visibilityState === "visible") syncNow(false); });
addEventListener("online", () => syncNow(false));

/* ---- Conectar / desconectar ---- */
async function conectarNube(email, pass){
  sync = {email: email.trim().toLowerCase(), seq: 0, catalogo: false};
  try{
    setTokens(await sbAuth("password", {email: sync.email, password: pass}));
    const m = await sb(`bodega_miembros?select=nombre,rol&user_id=eq.${sync.uid}`) || [];
    if(!m.length) throw new Error("Esta cuenta no está autorizada en la bodega (pídele al administrador que la agregue en Supabase).");
    sync.nombre = m[0].nombre; sync.rol = m[0].rol; saveSync();
  }catch(e){ sync = null; store.del(SYNC_KEY); throw e; }
  await syncNow(true);
}
function desconectarNube(){
  const pend = pendientesSubir().length;
  sync = null; store.del(SYNC_KEY); pintarSync();
  if(pend) toast(`Desconectado. Quedan ${pend} lectura(s) sin subir: suben cuando vuelvas a conectar.`);
}

/* ---- Indicador y diálogo ---- */
function pintarSync(msg){
  const chip = $("syncChip"), pend = pendientesSubir().length;
  chip.hidden = false;
  if(!syncOn()){ chip.textContent = "⚠ Solo en este celular" + (pend ? ` · ${pend} sin subir` : ""); chip.className = "small hbtn syncChip warn"; }
  else if(msg){ chip.textContent = msg; chip.className = "small hbtn syncChip"; }
  else {
    const min = sync.last ? Math.floor((Date.now() - sync.last) / 60000) : null;
    const mal = sync.err || min == null || min >= 5;
    chip.textContent = (mal ? "⚠ " : "✓ ") + (sync.err ? "Nube: revisar" : min == null ? "Sin sincronizar" : min < 1 ? "Sinc. ahora" : `Sinc. hace ${min} min`) + (pend ? ` · ${pend} sin subir` : "");
    chip.className = "small hbtn syncChip" + (mal ? " warn" : " ok");
  }
  chip.title = chip.textContent + " · Toca para ver el equipo";   // v2.76: en el celular el chip se recorta
  if($("dlgTeam").open) pintarEquipo();
}
setInterval(() => pintarSync(), 30000);
function pintarEquipo(){
  const on = syncOn();
  $("tmOff").hidden = on; $("tmOn").hidden = !on;
  if(on){
    $("tmWho").textContent = `Conectado como ${sync.nombre || sync.email} (${sync.rol || "bodega"}) · ${sync.email}`;
    const pend = pendientesSubir().length;
    $("tmStat").textContent = (sync.last ? "Última sincronización: " + fechaHora(new Date(sync.last).toISOString()) : "Aún no sincroniza.") + (pend ? ` · ${pend} lectura(s) por subir.` : " · Todo subido.");
  }
  $("tmErr").textContent = (sync && sync.err) || "";
  if(typeof pintarCelulares === "function") pintarCelulares();
}
function abrirEquipo(){ $("hdrMenu").hidden = true; pintarEquipo(); $("dlgTeam").showModal(); pintarCelulares(); leerCelulares(true); }
$("btnTeam").onclick = abrirEquipo;
$("syncChip").onclick = abrirEquipo;
$("tmConnect").onclick = async () => {
  const e = $("tmEmail").value, p = $("tmPass").value;
  if(!e.trim() || !p){ $("tmErr").textContent = "Escribe el correo y la contraseña."; return; }
  $("tmConnect").disabled = true; $("tmErr").textContent = "Conectando…";
  try{ await conectarNube(e, p); $("tmPass").value = ""; pintarEquipo(); }
  catch(x){ $("tmErr").textContent = /invalid/i.test(x.message) ? "Correo o contraseña incorrectos." : x.message; }
  finally{ $("tmConnect").disabled = false; }
};
$("tmSync").onclick = () => syncNow(true).then(pintarEquipo);
$("tmDisc").onclick = async () => { if(await confirmar("Desconectar la nube", "Este celular deja de compartir lecturas. Lo que ya tiene se queda aquí.", "Desconectar", true)) desconectarNube(); pintarEquipo(); };

/* ---- Histórico (consultas directas a la nube, sin mezclarlas con los datos del celular) ---- */
const COLS_HIST = COLS + ",srv_at";
// Una guía: exacta, o que termine en lo escrito (4+ caracteres). Máximo 500 movimientos.
async function nubeGuia(txt){
  const t = String(txt).replace(/[^A-Za-z0-9-]/g, "").toUpperCase(); if(t.length < 4) return [];
  const exacta = await sb(`bodega_eventos?select=${COLS_HIST}&guia=eq.${encodeURIComponent(t)}&order=at.asc&limit=500`) || [];
  if(exacta.length) return exacta;
  return await sb(`bodega_eventos?select=${COLS_HIST}&guia=like.*${encodeURIComponent(t)}&order=guia.asc,at.asc&limit=500`) || [];
}
// Todos los movimientos con hora de lectura (at) en [desde, hasta), por páginas de 1 000 (orden seq).
async function nubeRango(desde, hasta, progreso, tipos){   // tipos (v3.29): solo esos movimientos
  const out = []; let seq = 0;
  for(;;){
    const rows = await sb(`bodega_eventos?select=${COLS_HIST}${tipos ? `&tipo=in.(${tipos.join(",")})` : ""}&at=gte.${encodeURIComponent(desde)}&at=lt.${encodeURIComponent(hasta)}&seq=gt.${seq}&order=seq.asc&limit=${LOTE_BAJAR}`) || [];
    out.push(...rows);
    if(rows.length) seq = rows[rows.length - 1].seq;
    if(progreso && rows.length) progreso(out.length);
    if(rows.length < LOTE_BAJAR || out.length > 300000) break;
  }
  return out;
}

/* ---- Conexión con Ruta (v2.31): repartidor de la bodega ↔ su cuenta de Ruta ----
   Con el vínculo, lo que se le despacha le aparece en su Ruta y sus «Entregado» / «No estaba» llegan aquí solos. */
const VINC = new Map((sync && sync.vinc || []).map(v => [v.rid, v]));   // rid → {rid, user_id, nombre}
async function traerVinculos(){
  try{
    const rows = await sb("bodega_vinculos?select=rid,user_id,nombre") || [];
    VINC.clear(); rows.forEach(v => VINC.set(v.rid, v));
    if(sync){ sync.vinc = rows; saveSync(); }
  }catch(e){ if(e.status !== 404) console.warn("vínculos", e); }   // 404: aún no se corrió la parte nueva de bodega.sql
}
async function vincularApp(r){
  if(!syncOn()){ toast("Conecta primero la nube (☰ → Equipo) con una cuenta de administrador."); return; }
  if(!navigator.onLine){ toast("Vincular necesita internet."); return; }
  let cuentas;
  try{ cuentas = await sb("rpc/bodega_cuentas_ruta", {method:"POST", body:"{}"}) || []; }
  catch(e){ toast("No se pudo leer el equipo de Ruta (" + (e.message || e) + "). ¿Se corrió supabase/bodega.sql?"); return; }
  if(!cuentas.length){ toast("No hay cuentas en el equipo de Ruta (o esta cuenta no es administradora)."); return; }
  const otro = uid => [...VINC.values()].find(x => x.user_id === uid && x.rid !== r.rid);
  const act = VINC.get(r.rid);
  const v = await pedir({title:"App de Ruta de " + r.nombre, msg:"Elige su cuenta de Ruta. Lo que le despaches le aparecerá en su app, y sus «Entregado» y «No estaba» llegarán aquí solos.",
    fields:[{id:"u", label:"Cuenta de Ruta", type:"select", value: act ? act.user_id : "", options:[["", "— Sin vincular"], ...cuentas.map(c => [c.user_id, c.nombre + (otro(c.user_id) ? " (ya es de " + repNombre(otro(c.user_id).rid) + ")" : "")])]}],
    yes:"Guardar", check: v => v.u && otro(v.u) ? "Esa cuenta ya está vinculada a otro repartidor: desvincúlala primero." : ""});
  if(!v) return;
  try{
    if(!v.u){ if(act) await sb(`bodega_vinculos?rid=eq.${encodeURIComponent(r.rid)}`, {method:"DELETE", headers:{Prefer:"return=minimal"}}); }
    else await sb("bodega_vinculos?on_conflict=rid", {method:"POST", headers:{Prefer:"resolution=merge-duplicates,return=minimal"}, body:JSON.stringify([{rid: r.rid, user_id: v.u, nombre: (cuentas.find(c => c.user_id === v.u) || {}).nombre || ""}])});
    await traerVinculos(); pintarReps(); pintarTodo();
    toast(v.u ? `${r.nombre} quedó vinculado: lo que le despaches le saldrá en su app.` : `${r.nombre} quedó sin app vinculada.`);
  }catch(e){ toast("No se pudo guardar (" + (e.message || e) + "). Solo un administrador puede vincular."); }
}

/* ---- v2.41: datos de entrega del listado (dirección, teléfono, nombre…) → tabla bodega_datos_entrega ----
   No van al histórico (bodega_eventos) ni a IndexedDB: se suben a la nube y el repartidor los ve solo cuando el
   paquete está asignado a él. Sin señal o sin nube conectada, esperan en este celular hasta subir (y se borran de aquí). */
const DATOS_KEY = "bodega.datos.pend.v1";
function guardarDatosEntrega(lista){
  const pend = new Map((store.get(DATOS_KEY) || []).map(d => [d.guia, d]));
  lista.forEach(d => pend.set(d.guia, d));
  store.set(DATOS_KEY, [...pend.values()]);
  subirDatosEntrega().catch(e => console.warn("datos de entrega", e));
}
let subiendoDatos = null;
function subirDatosEntrega(){
  if(subiendoDatos) return subiendoDatos;
  subiendoDatos = (async () => {
    let pend = store.get(DATOS_KEY) || [];
    if(!pend.length || !syncOn() || !navigator.onLine) return;
    while(pend.length){
      const lote = pend.slice(0, 500);
      try{ await sb("bodega_datos_entrega?on_conflict=guia", {method:"POST", headers:{Prefer:"resolution=merge-duplicates,return=minimal"}, body:JSON.stringify(lote)}); }
      catch(e){
        // Falta correr supabase/datos-entrega.sql: se guardan hasta que exista la tabla (no se pierden).
        if(e.status === 404 || e.code === "PGRST205" || e.code === "42P01"){ if(!subirDatosEntrega.avisado){ subirDatosEntrega.avisado = true; toast("Para enviar dirección y teléfono a los repartidores falta correr supabase/datos-entrega.sql."); } return; }
        throw e;
      }
      const hechos = new Set(lote.map(d => d.guia));
      pend = (store.get(DATOS_KEY) || []).filter(d => !hechos.has(d.guia));
      if(pend.length) store.set(DATOS_KEY, pend); else store.del(DATOS_KEY);
    }
  })().finally(() => { subiendoDatos = null; });
  return subiendoDatos;
}
addEventListener("online", () => subirDatosEntrega().catch(() => {}));
