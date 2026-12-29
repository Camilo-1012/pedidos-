/* Datos: registro de eventos (solo se agregan, nunca se cambian ni se borran) y estado calculado de cada paquete.
   Cada acción de la bodega es un evento: {id, at, tipo, guia, d:{…}, por, dev, sub}.
   El estado de un paquete se calcula con TODOS sus eventos ordenados por hora (at); así, lecturas hechas sin señal en
   otro celular se acomodan en su lugar cuando llegan, y no hay sobrescrituras que pierdan información.
   Se guarda en IndexedDB (aguanta decenas de miles de eventos; localStorage no). */
"use strict";
const TIPOS = ["REP","REP_ZONAS","ZONA","LOTE","LOTE_CERRADO","ESPERADO","RECIBIDO","NOVEDAD","UBICACION","ASIGNADO","DEVUELTO","ENTREGADO","NO_ENTREGADO","FALTANTE","ANULAR","PAGO","TARIFA","RETORNO"];
const ESTADOS = {ESPERADO:"Esperado (sin recibir)", BODEGA:"En bodega", RUTA:"En ruta", ENTREGADO:"Entregado", FALTANTE:"Faltante", RETORNADO:"Devuelto al proveedor"};
const RETENER_DIAS = 30;   // en el celular: paquetes cerrados (entregados/faltantes) hace más de 30 días se quitan

const EV = new Map();        // id → evento
const POR_GUIA = new Map();  // guía → [eventos]
const PAQ = new Map();       // guía → estado calculado
const REPS = new Map();      // rid → {rid, nombre, activo}
// rid → {zids:[…], at}: zonas que se le asignan al repartidor (en Despachar). Una zona puede tener varios.
const REPZ = new Map();
const ZONAS = new Map();
// v2.44: pagos por quincena y tarifa por entregado (catálogo, sin guía).
const PAGOS = [];
const TARIFA = {v: null, at: ""};
// v3.11: tarifa propia de una empresa (Amazon): emp → {v, at}. Llega en TARIFA {valorEmp: {Amazon: n}, valor: general}.
const TARIFA_EMP = {};     // zid → {zid, nombre, color, cl:[desde,hasta], kr:[desde,hasta], rid, activa} (ver js/10-zonas.js)
const LOTES = new Map();     // lid → {lid, nombre, emp, esperado, cerrado, at}
let idb = null, idbFalla = false;

/* ---- IndexedDB mínimo ---- */
function idbAbrir(){
  return new Promise((ok, mal) => {
    if(!("indexedDB" in window)) return mal(new Error("sin IndexedDB"));
    const r = indexedDB.open("bodega", 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      const ev = db.createObjectStore("ev", {keyPath: "id"}); ev.createIndex("sub", "sub");
      db.createObjectStore("kv");
    };
    r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
  });
}
function idbTx(store, modo, fn){
  return new Promise((ok, mal) => {
    if(!idb) return ok(null);
    const tx = idb.transaction(store, modo), st = tx.objectStore(store);
    let out = null; const r = fn(st); if(r) r.onsuccess = () => { out = r.result; };
    tx.oncomplete = () => ok(out); tx.onerror = () => mal(tx.error); tx.onabort = () => mal(tx.error);
  });
}
const idbPutMuchos = evs => idbTx("ev", "readwrite", st => { evs.forEach(e => st.put(e)); }).catch(e => { idbFalla = true; console.warn(e); });
const kvGet = k => idbTx("kv", "readonly", st => st.get(k)).catch(() => null);
const kvSet = (k, v) => idbTx("kv", "readwrite", st => st.put(v, k)).catch(() => null);

/* ---- Cálculo del estado de un paquete ---- */
const ordenEv = (a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
/* v3.28: MOTIVO CORREGIDO de una devolución. El DEVUELTO no se toca (los eventos no se editan): se registra
   NOVEDAD {ref: id del DEVUELTO, mot: motivo nuevo, nota} y al leer se usa el último. Es NOVEDAD para que no cambie el
   estado del paquete y para no tocar Supabase; una versión anterior la muestra como novedad con su nota.
   evs: vigentes y en orden. conMotivo devuelve el mismo evento con el motivo nuevo (sin modificar el guardado). */
const motivosCorr = evs => { const m = new Map(); for(const e of evs) if(e.tipo === "NOVEDAD" && e.d && e.d.ref && e.d.mot) m.set(e.d.ref, e.d.mot); return m; };
const conMotivo = (e, m) => e.tipo === "DEVUELTO" && m.has(e.id) ? Object.create(e, {d: {value: {...e.d, motivo: m.get(e.id)}, enumerable: true}}) : e;
function calcPaq(guia){
  const evs = (POR_GUIA.get(guia) || []).slice().sort(ordenEv);
  const anulados = new Set(evs.filter(e => e.tipo === "ANULAR").map(e => e.d.ref));
  const p = {guia, emp:"", estado:"", espLote:"", esps:[], recLote:"", rid:"", ultRid:"", recibido:"", asignado:"", cerrado:"",
    devs:0, motivo:"", nov:[], pars:[], conflicto:"", sinRecibir:false, ult:"", cl:null, kr:null, zidManual:"", noEstaba:"", intentos:0, porRep:false, esDev:false, fisico:false, nd:false, devAt:"", sal:0, zsal:"", retAt:"", retProv:"", retActa:"", evs:[]};
  const corr = motivosCorr(evs.filter(e => !anulados.has(e.id)));
  for(const e0 of evs){
    VIVOS.delete(e0);
    if(e0.tipo === "ANULAR" || anulados.has(e0.id)) continue;
    VIVOS.add(e0);
    const e = corr.size ? conMotivo(e0, corr) : e0;
    p.evs.push(e); p.ult = e.at;
    const d = e.d || {};
    if(d.emp && !p.emp) p.emp = d.emp;
    switch(e.tipo){
      case "ESPERADO": if(!p.estado) p.estado = "ESPERADO"; if(!p.espLote) p.espLote = d.lid || ""; if(d.lid && !p.esps.includes(d.lid)) p.esps.push(d.lid); break;
      case "RECIBIDO":
        // v3.02: p.fisico = se escaneó en la bodega (no solo vino en el listado importado). Un escaneo de confirmación
        // (d.confirma) sobre un importado lo vuelve físico sin cambiar nada más.
        if(p.estado === "BODEGA" && p.recibido){ if(!d.al_importar) p.fisico = true; break; }   // repetida: no cambia nada más
        p.estado = "BODEGA"; p.esDev = false; p.zsal = ""; p.sal = 0; p.fisico = !d.al_importar; if(!p.recibido){ p.recibido = e.at; p.recLote = d.lid || ""; }
        break;
      case "ASIGNADO":
        // Dos celulares asignaron la misma guía a repartidores distintos sin ver la otra lectura (sin señal).
        // Una reasignación confirmada o un cierre posterior lo resuelven.
        p.conflicto = p.estado === "RUTA" && p.rid && p.rid !== d.rid && !d.reasigna
          ? `Asignada a ${repNombre(p.rid)} y a ${repNombre(d.rid)} (lecturas de dos celulares, quizá sin señal).` : "";
        if(p.estado !== "BODEGA" && p.estado !== "RUTA") p.sinRecibir = true;
        p.estado = "RUTA"; p.rid = p.ultRid = d.rid; p.asignado = e.at; p.cerrado = ""; p.noEstaba = ""; p.porRep = false; p.esDev = false;
        p.sal = +d.sal || 0; p.zsal = d.zsal || "";   // v2.64: número de salida del día y zona de esa salida (manda sobre la dirección)
        break;
      case "DEVUELTO": p.noEstaba = ""; p.conflicto = ""; p.estado = "BODEGA"; p.esDev = true; p.fisico = true; p.nd = !!d.nd; p.zsal = ""; p.sal = 0; p.devAt = e.at; p.devs++; p.motivo = d.motivo || ""; p.ultRid = d.rid || p.rid; p.rid = ""; break;
      // Entregado: al liquidar (despachador) o reportado por el repartidor desde su Ruta (d.por_rep), que es definitivo.
      case "ENTREGADO": p.conflicto = ""; p.noEstaba = ""; p.estado = "ENTREGADO"; p.cerrado = e.at; p.ultRid = d.rid || p.rid; p.porRep = !!d.por_rep; break;
      // «No estaba» reportado desde la Ruta: sigue en ruta con él y debe volver a la bodega (o reintentar).
      case "NO_ENTREGADO": if(p.estado === "RUTA"){ p.noEstaba = e.at; p.intentos++; p.motivo = d.motivo || "No estaba"; } break;
      // v2.63: la bodega le entrega el devuelto a su proveedor (acta de devolución): sale de la bodega.
      case "RETORNO": p.estado = "RETORNADO"; p.esDev = false; p.rid = ""; p.retAt = e.at; p.retProv = d.prov || ""; p.retActa = d.acta || ""; break;
      case "FALTANTE": p.conflicto = ""; p.estado = "FALTANTE"; p.cerrado = e.at; p.ultRid = d.rid || p.rid; p.rid = ""; break;
      case "NOVEDAD": if(d.mot) break; p.nov.push({at: e.at, nota: d.nota, por: e.por}); if(d.par) p.pars.push(d.par); break;   // v3.04: otro número de su etiqueta
      // Ubicación para la zona: solo número de calle y de carrera (sin placa, Ley 1581) o una zona elegida a mano.
      case "UBICACION":
        if(d.zid){ p.zidManual = d.zid; p.cl = p.kr = null; }
        else { p.cl = Number.isFinite(d.cl) ? d.cl : null; p.kr = Number.isFinite(d.kr) ? d.kr : null; p.zidManual = ""; }
        p.zonaAuto = !!(d.zid && d.auto);   // v2.54: zona del repartidor puesta al despachar un paquete sin datos
        break;
    }
  }
  // Sin recepción ni listado (p. ej. solo quedó su ubicación de un cargue anulado): no es un paquete.
  if(!p.evs.length || !p.estado) PAQ.delete(guia); else PAQ.set(guia, p);
  p.emp = empresaPorGuia(guia) || p.emp;          // el formato del código manda sobre el lote o el listado
  return p;
}
// v3.13: cambia con cada evento de catálogo (repartidores, zonas, tarifas…): invalida cachés que usan sus nombres.
let VER_CAT = 0;
function aplicarCatalogo(e){
  VER_CAT++;
  const d = e.d || {};
  if(e.tipo === "REP"){
    const r = REPS.get(d.rid);
    if(!r || r.at <= e.at) REPS.set(d.rid, {rid: d.rid, nombre: d.nombre, activo: d.activo !== false, at: e.at});
  } else if(e.tipo === "PAGO"){
    PAGOS.push({id: e.id, at: e.at, por: e.por, rid: d.rid, q: d.q, n: +d.n || 0, valor: +d.valor || 0, tarifa: +d.tarifa || 0, anula: d.anula || "",
      // v3.02: descuento de pagadas de más (descN/descV en el pago) y el ajuste que lo compensa en la quincena pagada de más (ajuste, de).
      descN: +d.descN || 0, descV: +d.descV || 0, ajuste: !!d.ajuste, de: d.de || "", en: d.en || "",
      // v3.11: cuántos de cada tarifa se pagaron ({"": n, Amazon: n}); los pagos anteriores son todos de la general.
      porT: d.porT && typeof d.porT === "object" ? d.porT : null,
      // v3.26: anticipo, descuento o bonificación (mov {t, v con signo, m motivo}; va con n = 0 y valor = 0) y, en un pago,
      // cuánto de esos saldos se aplicó, por quincena de origen (movQ {q: v}). Ver «ANTICIPOS» en 13-pagos.js.
      mov: d.mov && typeof d.mov === "object" ? {t: String(d.mov.t || ""), v: +d.mov.v || 0, m: String(d.mov.m || "")} : null,
      movQ: d.movQ && typeof d.movQ === "object" ? d.movQ : null});
  } else if(e.tipo === "TARIFA"){
    // v3.11: el evento de una tarifa por empresa trae también la general vigente en «valor» (así un celular con una
    // versión anterior no cambia la general por error: la vuelve a poner igual).
    if(d.valor != null && TARIFA.at <= e.at){ TARIFA.v = +d.valor; TARIFA.at = e.at; }
    if(d.valorEmp && typeof d.valorEmp === "object") for(const [emp, v] of Object.entries(d.valorEmp)){
      const x = TARIFA_EMP[emp]; if(!x || x.at <= e.at) TARIFA_EMP[emp] = {v: +v, at: e.at};
    }
  } else if(e.tipo === "REP_ZONAS"){
    const x = REPZ.get(d.rid);
    if(!x || x.at <= e.at) REPZ.set(d.rid, {zids: Array.isArray(d.zids) ? d.zids : [], at: e.at});
  } else if(e.tipo === "ZONA"){
    const z = ZONAS.get(d.zid);
    if(!z || z.at <= e.at) ZONAS.set(d.zid, {zid: d.zid, nombre: d.nombre, color: d.color || "", cl: d.cl || [null, null], kr: d.kr || [null, null], rid: d.rid || "", activa: d.activa !== false, at: e.at});
  } else if(e.tipo === "LOTE" || e.tipo === "LOTE_CERRADO"){
    // Pueden llegar en desorden desde otros celulares: se decide por la hora de cada evento.
    const l = LOTES.get(d.lid) || {lid: d.lid, nombre: "Lote", emp: "", esperado: 0, at: e.at, datosAt: "", cerradoAt: "", abiertoAt: "", cerrado: ""};
    if(e.tipo === "LOTE"){
      if(e.at >= l.datosAt){ Object.assign(l, {nombre: d.nombre, emp: d.emp, esperado: d.esperado || 0, prov: d.prov || "", anulado: d.anulado ? e.at : ""}); l.datosAt = e.at; }
      if(e.at < l.at) l.at = e.at;
      if(d.reabrir && e.at > l.abiertoAt) l.abiertoAt = e.at;
    } else if(e.at > l.cerradoAt) l.cerradoAt = e.at;
    l.cerrado = l.cerradoAt && l.cerradoAt > l.abiertoAt ? l.cerradoAt : "";
    LOTES.set(d.lid, l);
  }
}
const DIA_EV = new Map(), VIVOS = new WeakSet();
function evsDiaTodos(dia){ return DIA_EV.get(dia) || []; }
function evsDia(dia){ return evsDiaTodos(dia).filter(e => VIVOS.has(e) && PAQ.has(e.guia)); }
// v3.13: VER_DATOS cambia con cada movimiento nuevo o purga: invalida los índices calculados sobre todos los paquetes.
let VER_DATOS = 0;
function indexar(e){
  if(EV.has(e.id)) return false;
  EV.set(e.id, e); VER_DATOS++;
  if(e.guia){ const l = POR_GUIA.get(e.guia); l ? l.push(e) : POR_GUIA.set(e.guia, [e]);
    const k = diaDe(e.at), d = DIA_EV.get(k); d ? d.push(e) : DIA_EV.set(k, [e]); }
  else aplicarCatalogo(e);
  return true;
}
const repNombre = rid => (REPS.get(rid) || {}).nombre || (rid ? "repartidor borrado" : "—");

/* ---- Cambios ---- */
const oyentes = [];
const alCambiar = fn => oyentes.push(fn);
function avisar(origen){ oyentes.forEach(fn => { try{ fn(origen); }catch(e){ console.error(e); } }); }

// Registra una acción de este celular. Devuelve el evento.
function registrar(tipo, guia, d){
  if(!TIPOS.includes(tipo)) throw new Error("tipo " + tipo);
  let at = new Date().toISOString();
  // Dos lecturas en el mismo milisegundo: se separan para que el orden sea el de la lectura.
  const prev = guia && POR_GUIA.get(guia);
  if(prev && prev.length){ const max = prev.reduce((m, x) => x.at > m ? x.at : m, ""); if(at <= max) at = new Date(new Date(max).getTime() + 1).toISOString(); }
  const e = {id: uuid(), at, tipo, guia: guia || null, d: d || {}, por: USER.name, dev: DEV_ID, sub: 0};
  indexar(e);
  if(guia) calcPaq(guia);
  idbPutMuchos([e]);
  avisar("local");
  return e;
}
// Eventos que llegan de la nube (de otros celulares). Devuelve cuántos eran nuevos.
function aplicarRemotos(lista){
  const guardar = [], guias = new Set();
  let ajenos = 0;
  for(const r of lista){
    const e = {id: r.id, at: new Date(r.at).toISOString(), tipo: r.tipo, guia: r.guia || null, d: r.d || {}, por: r.por || "", dev: r.dev || "", sub: 1};
    if(!TIPOS.includes(e.tipo)) continue;
    if(EV.has(e.id)){ const loc = EV.get(e.id); if(!loc.sub){ loc.sub = 1; guardar.push(loc); } continue; }
    indexar(e); guardar.push(e); ajenos++; if(e.guia) guias.add(e.guia);
  }
  if(!guardar.length) return 0;
  guias.forEach(calcPaq);
  // Un cambio de nombre de repartidor cambia el texto de los conflictos: se recalculan los que tengan.
  if(lista.some(r => r.tipo === "REP" || r.tipo === "ZONA")) [...PAQ.values()].filter(p => p.conflicto).forEach(p => calcPaq(p.guia));
  idbPutMuchos(guardar);
  if(ajenos) avisar("nube");
  return ajenos;
}
const pendientesSubir = () => [...EV.values()].filter(e => !e.sub).sort(ordenEv);
function marcarSubidos(ids){
  const evs = ids.map(id => EV.get(id)).filter(Boolean);
  evs.forEach(e => { e.sub = 1; });
  return idbPutMuchos(evs);
}

/* ---- Limpieza local: paquetes cerrados hace más de RETENER_DIAS (en la nube siguen) ---- */
async function purgar(){
  const lim = Date.now() - RETENER_DIAS * 864e5, quitar = [];
  for(const p of PAQ.values()){
    if((p.estado === "ENTREGADO" || p.estado === "FALTANTE") && new Date(p.cerrado).getTime() < lim && (POR_GUIA.get(p.guia) || []).every(e => e.sub)) quitar.push(p.guia);
  }
  if(!quitar.length) return 0;
  const ids = [];
  const quitados = new Set();
  quitar.forEach(g => { (POR_GUIA.get(g) || []).forEach(e => { EV.delete(e.id); ids.push(e.id); quitados.add(e); }); POR_GUIA.delete(g); PAQ.delete(g); });
  VER_DATOS++;
  for(const [k, l] of DIA_EV){ const r = l.filter(e => !quitados.has(e)); if(r.length) DIA_EV.set(k, r); else DIA_EV.delete(k); }
  await idbTx("ev", "readwrite", st => { ids.forEach(id => st.delete(id)); }).catch(() => null);
  return quitar.length;
}

/* ---- Consultas ---- */
const paq = g => PAQ.get(g) || null;
const repsActivos = () => [...REPS.values()].filter(r => r.activo).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
const paquetes = filtro => [...PAQ.values()].filter(filtro || (() => true));
// Búsqueda: guía exacta, o que termine en los números escritos (4 o más).
function buscarGuias(txt){
  const g = normGuia(txt); if(g && PAQ.has(g)) return [PAQ.get(g)];
  const t = String(txt || "").replace(/\s+/g, "").toUpperCase(); if(t.length < 4) return [];
  return paquetes(p => p.guia.endsWith(t) || (t.length >= 6 && p.guia.includes(t))).slice(0, 30);
}
/* v2.44: PROVEEDOR = la persona que entrega la mercancía (Daniel, Javier…), distinto de la empresa (Xcargo/iMile, que
   ambos manejan). Va en el lote (cada cargue es de un proveedor) y cada paquete lo toma de su lote. */
const PROVEEDORES_BASE = ["Daniel", "Javier"];
function proveedores(){
  const s = new Set(PROVEEDORES_BASE);
  for(const l of LOTES.values()) if(l.prov) s.add(l.prov);
  return [...s].sort((a, b) => a.localeCompare(b, "es"));
}
// v2.50: lo que reportó el repartidor desde su Ruta («No estaba» o «Devolución: <motivo>»).
const reporteNo = p => p.motivo && p.motivo.startsWith("Devolución") ? p.motivo : "No estaba";
// v2.74: paquetes de un cargue = recibidos en él o que vienen en su listado (aunque hayan llegado antes en otro).
const delLoteP = (p, lid) => p.recLote === lid || p.esps.includes(lid);
const provDe = p => { const l = LOTES.get(p.espLote) || LOTES.get(p.recLote); return (l && l.prov) || ""; };
function conteoProv(lista){
  const m = new Map(); lista.forEach(p => { const k = provDe(p); m.set(k, (m.get(k) || 0) + 1); });
  return [...m].sort((a, b) => (!a[0]) - (!b[0]) || a[0].localeCompare(b[0], "es"));
}
const txtProv = lista => conteoProv(lista).map(([pv, n]) => n + " " + (pv || "sin proveedor")).join(" · ");
function statsLote(lid){
  let esp = 0, rec = 0, sobr = 0, recEsp = 0;
  for(const p of PAQ.values()){
    // v2.74: una guía puede venir en el listado de varios cargues (p. ej. el 2.º listado del día repite guías del 1.º):
    // cuenta en cada uno. Si ya se recibió en otro cargue, en este cuenta como recibida (no es faltante).
    const e = p.esps.includes(lid), r = p.recLote === lid;
    if(e) esp++;
    if(r){ rec++; if(e) recEsp++; else if(!p.espLote) sobr++; }
    else if(e && p.recibido){ rec++; recEsp++; }
  }
  const l = LOTES.get(lid) || {};
  const esperado = Math.max(esp, l.esperado || 0);
  return {esp, esperado, rec, faltan: esp ? esp - recEsp : Math.max(0, esperado - rec), sobr: esp ? sobr : 0};
}
// Lo que tiene un repartidor: en ruta (por liquidar) y lo de un día (asignados, devueltos, entregados, faltantes).
// v2.61: en bodega por devolución (volvió de la ruta y espera volver a cargarse) vs. en bodega nuevo (llegó en un cargue).
const esDevuelto = p => p.estado === "BODEGA" && !!p.esDev;
const enBodegaNuevo = p => p.estado === "BODEGA" && !p.esDev;
// v3.02: «en bodega» solo porque vino en el listado importado (nadie lo ha escaneado en la bodega). Puede no haber
// llegado o haber salido sin escanear: es lo que hay que revisar. Se vuelve «escaneado» al leerlo en Recibir.
const sinEscanear = p => p.estado === "BODEGA" && !p.esDev && !p.fisico;
/* v3.04: el código que se escanea en la etiqueta a veces no es igual al número del listado (prefijo, sufijo u otro
   formato). Antes, la guía escaneada se creaba como paquete nuevo y la del listado quedaba «en bodega» para siempre:
   el mismo paquete contaba dos veces y la bodega salía descuadrada. Se buscan en el listado (por recibir o sin escanear)
   guías que contengan a la leída o al revés, o que terminen en los mismos 8 números. Solo se usa si hay UNA. */
const digitosFin = (g, n) => String(g).replace(/\D/g, "").slice(-n);
function parecidasDelListado(g){
  if(!g || g.length < 10) return [];
  const fin = digitosFin(g, 8);
  return paquetes(p => p.guia !== g && p.guia.length >= 10 && (p.estado === "ESPERADO" || sinEscanear(p))
    && (p.guia.includes(g) || g.includes(p.guia) || (fin.length === 8 && digitosFin(p.guia, 8) === fin)));
}
function preguntaParecida(g, c){
  const l = LOTES.get(c.espLote) || LOTES.get(c.recLote), de = l ? ` (listado ${l.nombre}${l.prov && !l.nombre.startsWith(l.prov) ? " · " + l.prov : ""})` : "";
  return `${g} no está en ningún listado, pero se parece a ${c.guia}${de}. ¿Es el mismo paquete? Se registra como ${c.guia} y no se crea otro.`;
}
// Guía del listado a la que ya se emparejó ese número de etiqueta (para que la 2.ª lectura no cree otro paquete).
function aliasDe(g){ for(const p of PAQ.values()) if(p.pars.length && p.pars.includes(g)) return p.guia; return ""; }
// Registra que la etiqueta traía otro número (queda en el recorrido de la guía del listado).
const notaParecida = (g, c) => registrar("NOVEDAD", c.guia, {nota: "Etiqueta leída como " + g, par: g});
function delRepartidor(rid, dia){
  dia = dia || hoy();
  const r = {enRuta:[], asignadosDia:[], devueltosDia:[], entregadosDia:[], faltantesDia:[]};
  const f = new Map();
  for(const e of evsDia(dia)){
    if((e.d || {}).rid !== rid) continue;
    const x = f.get(e.guia) || f.set(e.guia, {asig: false, dev: false, ent: 0, fal: 0}).get(e.guia);
    if(e.tipo === "ASIGNADO") x.asig = true;
    if(e.tipo === "DEVUELTO") x.dev = true;
    if(e.tipo === "ENTREGADO") x.ent++;
    if(e.tipo === "FALTANTE") x.fal++;
  }
  for(const p of PAQ.values()){
    if(p.estado === "RUTA" && p.rid === rid) r.enRuta.push(p);
    const x = f.get(p.guia); if(!x) continue;
    for(let i = 0; i < x.ent; i++) r.entregadosDia.push(p);
    for(let i = 0; i < x.fal; i++) r.faltantesDia.push(p);
    if(x.asig) r.asignadosDia.push(p);
    if(x.dev) r.devueltosDia.push(p);
  }
  const porHora = k => (a, b) => (b[k] || "").localeCompare(a[k] || "");
  r.enRuta.sort(porHora("asignado")); r.asignadosDia.sort(porHora("asignado"));
  // v2.60: cada día empieza en cero. «De hoy» = despachado hoy y sigue en ruta; lo de días anteriores queda aparte (control).
  r.enRutaHoy = r.enRuta.filter(p => diaDe(p.asignado) === hoy());
  r.enRutaAntes = r.enRuta.filter(p => diaDe(p.asignado) !== hoy());
  return r;
}
function resumenDia(dia){
  dia = dia || hoy();
  const filas = new Map();
  const fila = rid => filas.get(rid) || (filas.set(rid, {rid, nombre: repNombre(rid), asignados:0, devueltos:0, entregados:0, faltantes:0, enRuta:0}), filas.get(rid));
  let recibidos = 0;
  for(const p of PAQ.values()){
    if(p.estado === "RUTA") fila(p.rid).enRuta++;
    const vistos = new Set();
    for(const e of p.evs){
      if(diaDe(e.at) !== dia) continue;
      const rid = (e.d || {}).rid, k = e.tipo + "|" + rid;
      if(vistos.has(k)) continue; vistos.add(k);
      if(e.tipo === "RECIBIDO"){ if(!(e.d || {}).confirma) recibidos++; }   // v3.02: confirmar un importado no es otra llegada
      else if(e.tipo === "DEVUELTO") fila(rid).devueltos++;
      else if(e.tipo === "ENTREGADO") fila(rid).entregados++;
      else if(e.tipo === "FALTANTE" && rid) fila(rid).faltantes++;   // v2.88: el ajuste «Poner en 0» no tiene repartidor
    }
    // v2.90: asignados = guías que salieron con él ese día (una vez); no cuenta la escaneada por error que pasó a otro ese día.
    if(p.evs.some(e => e.tipo === "ASIGNADO" && diaDe(e.at) === dia))
      for(const [rid, x] of llevadosGuia(p.evs, at => diaDe(at) === dia)) if(x.cuenta) fila(rid).asignados++;
  }
  return {recibidos, filas: [...filas.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))};
}

/* ---- Arranque ---- */
async function datosIniciar(){
  try{ idb = await idbAbrir(); }
  catch(e){ idbFalla = true; console.warn("IndexedDB", e); return; }
  const todos = await idbTx("ev", "readonly", st => st.getAll()).catch(() => []) || [];
  todos.forEach(indexar);
  POR_GUIA.forEach((_, g) => calcPaq(g));
}
