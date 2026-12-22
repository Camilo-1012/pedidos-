/* Botones generales, respaldo, actualizaciones, app instalable y arranque. */
"use strict";
/* ============ Botones generales ============ */
// Menú del encabezado (usuario, equipo, bloquear, instalar): se cierra al elegir algo o al tocar fuera.
function menuHdr(abrir){
  const m = $("hdrMenu"), b = $("btnMenu");
  const on = abrir === undefined ? m.hidden : abrir;
  m.hidden = !on; b.setAttribute("aria-expanded", String(on));
}
$("btnMenu").onclick = e=>{ e.stopPropagation(); menuHdr(); };
$("hdrMenu").addEventListener("click", e=>{ if(e.target.closest("button")) menuHdr(false); });
document.addEventListener("click", e=>{ if(!$("hdrMenu").hidden && !e.target.closest("#hdrMenu, #btnMenu")) menuHdr(false); });
// Método de carga más usado: se cuenta cada uso y el que más se usa pasa a ser el botón grande de «Agregar paquete».
const CARGA_BTN = {scan:"btnScan", foto:"photoLbl", pegar:"btnPaste", escribir:"btnManual", dictar:"btnVoice", varias:"btnBulk2"};
function usoCarga(k){ const u = state.usoCarga || (state.usoCarga = {}); u[k] = (u[k]||0) + 1; save(); pintarCarga(); }
function pintarCarga(){
  const u = state.usoCarga || {};
  // Escanear sigue siendo el grande hasta que otro método se use más (y al menos 5 veces).
  let top = "scan";
  for(const k in CARGA_BTN) if((u[k]||0) >= 5 && (u[k]||0) > (u[top]||0)) top = k;
  for(const [k, id] of Object.entries(CARGA_BTN)){
    const el = $(id); if(!el) continue;
    const grande = k === top;
    el.classList.toggle("usoTop", grande);
    el.classList.toggle("primary", grande);
    if(k === "scan") el.style.flexBasis = grande ? "100%" : "";
    if(k === "varias") el.classList.toggle("dark", !grande);
  }
}
$("btnScan").addEventListener("click", ()=>usoCarga("scan"));
$("btnScan2").addEventListener("click", ()=>usoCarga("scan"));
$("photo").addEventListener("change", ()=>usoCarga("foto"));
$("btnPaste").addEventListener("click", ()=>usoCarga("pegar"));
$("btnManual").addEventListener("click", ()=>usoCarga("escribir"));
$("btnVoice").addEventListener("click", ()=>usoCarga("dictar"));
$("btnBulk2").addEventListener("click", ()=>usoCarga("varias"));
pintarCarga();
// Tarjetas con todos los botones o compactas («⋯»).
$("optCompletas").checked = !!state.tarjetasCompletas;
$("optCompletas").addEventListener("change", e=>{ state.tarjetasCompletas = e.target.checked; save(); render(); });
$("btnPaste").onclick = ()=>openText("one");
$("btnBulk").onclick = ()=>openText("bulk");
$("btnBulk2").onclick = ()=>openText("bulk");
$("btnManual").onclick = ()=>openEdit({addr:""}, true, 0);   // v2.53: queda abierto para cargar uno tras otro
$("btnVoice").onclick = ()=>{ openEdit({addr:""}, true); startDictation(); };
// «Ordenar ruta»: reordena todo. Antes de la primera entrega los números siguen el nuevo orden (1, 2, 3…);
// después, cada paquete conserva su número.
// v2.69: si se movieron paradas a mano, se pregunta antes de perder ese orden.
$("btnSort").onclick = ()=>{
  const varias = state.stops.filter(s=>s.status!=="done").length > 1;
  // v2.86: con la ruta en curso, ordenar también cambia los números de las pendientes (quedan seguidos: 31, 32, 33…).
  const msg = [state.ordenManual && varias ? "Moviste paradas a mano: si ordenas de nuevo, se pierde ese orden." : "",
    rutaEnCurso() && varias ? "Las paradas pendientes quedarán numeradas en el orden nuevo (los entregados no cambian). Si ya escribiste números en los paquetes, tendrás que corregirlos." : ""].filter(Boolean);
  if(msg.length) confirmBox("Ordenar de nuevo", msg.join(" ") + " ¿Ordenar?", ()=>optimize(false));
  else optimize(false);
};
// Dirección de partida escrita: manda sobre la última entrega si se escribe después (state.startAt).
$("start").addEventListener("change", e=>{
  state.start = e.target.value.trim(); state.startAt = Date.now();
  if(state.start) state.startGPS = null;
  save(); render();
  if(state.start && !parseAddress(state.start)) toast("No reconozco esa dirección; no se está usando. Escríbela así: Carrera 149C # 137-20.");
  else optimize(true, {estable:true});
});
// Punto de partida por GPS: la posición exacta del celular. Se puede volver a tocar a mitad de ruta para recalcular desde donde se está.
$("btnGps").onclick = ()=>{
  if(!navigator.geolocation){ toast("Este celular no permite usar la ubicación aquí."); return; }
  const btn = $("btnGps"); btn.disabled = true; btn.textContent = "Buscando tu ubicación…";
  navigator.geolocation.getCurrentPosition(pos=>{
    btn.disabled = false; btn.textContent = "Actualizar mi ubicación";
    const {latitude:lat, longitude:lng, accuracy} = pos.coords;
    if(meters({lat,lng},{lat:4.65,lng:-74.1}) > 45000){ toast("Tu ubicación está fuera de Bogotá; no se usó como punto de partida."); return; }
    const gxy = inverseEstimate(lat, lng), t = Date.now();
    state.startGPS = {lat, lng, acc:Math.round(accuracy), t, x:gxy?gxy.x:null, y:gxy?gxy.y:null, dir:direccionAprox(gxy)};
    if(!state.salidaAt) state.salidaAt = Date.now();   // salida a ruta (para el Excel)
    state.start = ""; $("start").value = "";
    save(); render();
    toast(accuracy>300 ? "Ubicación tomada, pero poco precisa. Activa el GPS para mejorarla." : navigator.onLine ? "Ubicación tomada. Buscando en qué calle estás…" : `Ubicación tomada. Sin internet: cerca de ≈ ${state.startGPS.dir || "?"} (aproximado).`);
    // En ruta no se revuelve el orden del vehículo (ver estabilizar en js/02-ruta.js); si conviene reordenar, se avisa.
    optimize(true, {estable:true});
    if(!navigator.onLine) return;
    // Dirección según el mapa (calle, carrera y placa) y barrio. Corrige la estimación de la cuadrícula.
    Promise.all([cruceDeGps(lat, lng).catch(()=>undefined), lugarDeGps(lat, lng)]).then(([c, l])=>{
      const g = state.startGPS; if(!g || g.t !== t) return;
      if(l && l.barrio) g.barrio = l.barrio;
      if(c === undefined && !(l && l.dir)){ save(); render(); toast(`El mapa no respondió. Ubicación aproximada: ${g.dir || "sin dato"}.`); return; }
      if(!c && !(l && l.dir)){ save(); render(); toast(`No encontré el nombre de la calle en el mapa. Aproximado: ${g.dir || "sin dato"}.`); return; }
      // Si el mapa tiene la placa exacta sobre la misma vía, se usa esa; si no, la calculada.
      const exacta = l && l.dir && (!c || l.dir.startsWith(c.via + " #")) ? l.dir : "";
      g.dirMapa = exacta || (c && c.dir) || "";
      g.placaExacta = !!exacta;
      g.cruce = c ? c.texto : "";
      const pa = g.dirMapa ? parseAddress(g.dirMapa) : null;
      if(pa){ g.x = pa.x; g.y = pa.y; } else if(c && c.x != null){ g.x = c.x; g.y = c.y; }
      g.dir = "";
      save(); render(); toast("Estás en " + (g.dirMapa || g.cruce) + ".");
      optimize(true, {estable:true});
    });
  }, err=>{
    btn.disabled = false; btn.textContent = state.startGPS ? "Actualizar mi ubicación" : "Usar mi ubicación actual";
    toast({1:"No hay permiso de ubicación. Actívalo para esta app en los ajustes del celular.",2:"No se pudo obtener la ubicación. Activa el GPS e intenta de nuevo.",3:"La ubicación tardó demasiado. Intenta de nuevo al aire libre."}[err.code] || "No se pudo obtener la ubicación.");
  }, {enableHighAccuracy:true, timeout:20000, maximumAge:0});
};
$("btnGpsClear").onclick = ()=>{ state.startGPS = null; save(); $("btnGps").textContent = "Usar mi ubicación actual"; optimize(true, {estable:true}); };
// Cómo ordenar: automático con el mapa o por direcciones (carreras/calles de mayor a menor).
for(const r of document.querySelectorAll("input[name=ordenModo], input[name=ordPrim]")) r.addEventListener("change", ()=>{
  if(!r.checked) return;
  if(r.name === "ordenModo") state.ordenModo = r.value; else state.ordenPrimero = r.value;
  save(); render(); optimize(false);
});
// v2.86: sentido de cada eje por separado (antes una sola casilla «De menor a mayor» para los dos).
for(const r of document.querySelectorAll("input[name=ordKr], input[name=ordCl]")) r.addEventListener("change", ()=>{
  if(!r.checked) return;
  // La primera vez se fijan los dos con lo que había, para que el otro eje no cambie.
  state.ordenAscKr = ascEje("x"); state.ordenAscCl = ascEje("y");
  state[r.name === "ordKr" ? "ordenAscKr" : "ordenAscCl"] = r.value === "asc";
  save(); render(); optimize(false);
});
$("byZone").addEventListener("change", e=>{ state.byZone = e.target.checked; save(); optimize(true); });
$("roundTrip").addEventListener("change", e=>{ state.roundTrip = e.target.checked; save(); optimize(true); });
$("routeOpts").addEventListener("toggle", ()=>{ if(!!state.optsOpen !== $("routeOpts").open){ state.optsOpen = $("routeOpts").open; save(); } });
$("realRoads").addEventListener("change", e=>{ state.realRoads = e.target.checked; save(); optimize(); });
$("btnMap").onclick = ()=>{ const w=$("mapWrap"); w.hidden=!w.hidden; $("btnMap").textContent = w.hidden?"Ver":"Ocultar"; drawMap(); };
addEventListener("resize", ()=>drawMap());
$("btnNext").onclick = ()=>{
  const s = nextStop();
  if(!s){ toast("No quedan entregas pendientes."); return; }
  const li = document.querySelector(`li[data-id="${s.id}"]`); if(li) li.scrollIntoView({behavior:"smooth",block:"center"});
  openExternal(navUrl(s));
};
$("zOn").addEventListener("change", e=>{ state.zone = {...zone(), on:e.target.checked}; save(); render(); optimize(true); });
$("zEntry").addEventListener("change", e=>{ state.zone = {...zone(), entry:parseInt(e.target.value,10)||0}; save(); optimize(true); });
$("zSectors").addEventListener("change", e=>{ state.zone = {...zone(), sectors:e.target.checked}; save(); optimize(true); });
$("zOutLast").addEventListener("change", e=>{ state.zone = {...zone(), outLast:e.target.checked}; save(); optimize(true); });
for(const [id,k] of [["zMinCra","minCra"],["zMaxCra","maxCra"],["zMinCl","minCl"],["zMaxCl","maxCl"]]){
  $(id).addEventListener("change", e=>{ const v = parseInt(e.target.value,10); if(!isNaN(v)){ state.zone = {...zone(), [k]:v, name:"Zona personalizada"}; save(); render(); } });
}
$("btnRestore").onclick = ()=>{ if(state.suggestedIds){ applyOrder(state.suggestedIds); save(); render(); toast("Se restauró el orden sugerido."); } };
$("btnHist").onclick = ()=>{ recordDay(); renderHist(); $("dlgHist").showModal(); };
$("frmHist").addEventListener("submit", e=>{ e.preventDefault(); $("dlgHist").close(); });
$("histCsvPed").onclick = ()=>{ if(!histLoad().length){ toast("Aún no hay jornadas para exportar."); return; } excelPedidos(); };
$("histCsv").onclick = ()=>{ if(!histLoad().length){ toast("Aún no hay jornadas para exportar."); return; } excelResumen(); };
$("histClear").onclick = ()=>{ $("dlgHist").close(); confirmBox("Borrar historial", "Se borran los resúmenes de todas las jornadas guardadas en este celular.", ()=>{ store.set(HIST_KEY, []); toast("Historial borrado."); }); };
$("btnReport").onclick = ()=>{ $("repText").textContent = dayReport(); $("dlgReport").showModal(); };
$("frmReport").addEventListener("submit", e=>{ e.preventDefault(); $("dlgReport").close(); });
$("repCopy").onclick = async ()=>{ try{ await navigator.clipboard.writeText($("repText").textContent); toast("Reporte copiado."); }catch(e){ toast("No se pudo copiar: mantén presionado el texto para copiarlo."); } };
$("repShare").onclick = async ()=>{
  const text = $("repText").textContent;
  if(navigator.share){ try{ await navigator.share({title:"Reporte del día", text}); return; }catch(e){ if(e.name==="AbortError") return; } }
  openExternal("https://wa.me/?text=" + encodeURIComponent(text));
};
$("autoWaze").addEventListener("change", e=>{ state.autoWaze = e.target.checked; save(); });
for(const id of ["navWaze","navMaps"]) $(id).addEventListener("change", e=>{
  if(!e.target.checked) return;
  state.navApp = e.target.value; save(); render();   // render() también repinta el modo conducción
  toast(`Listo: las paradas se abren en ${navNombre()}.`);
});
function renderLearn(){
  const n = Object.keys(learned).length;
  $("learnOn").checked = state.learnOn !== false;
  geoPermission().then(st=>{
    $("learnInfo").textContent = (n ? (n===1 ? "1 dirección" : `${n} direcciones`) + " con ubicación exacta en este celular. " : "Aún no hay direcciones aprendidas. ")
      + (st === "granted" ? "La próxima vez que llegue una de esas direcciones se ubica exacta, sin depender del mapa."
         : "Para aprender, primero toca «Usar mi ubicación actual» y permite la ubicación.")
      + " Solo se guarda si el GPS tiene buena precisión (±50 m) y estás cerca de la dirección.";
  });
  $("learnClear").hidden = !n;
}
async function renderTiles(){
  if(!window.caches) return;
  try{
    const has = (await caches.keys()).includes("ruta-tiles-v1");
    const n = has ? (await (await caches.open("ruta-tiles-v1")).keys()).length : 0;
    $("tileInfo").textContent = n ? `Mapas guardados para usar sin señal: ${n} cuadros (≈ ${Math.max(1,Math.round(n*20/1024))} MB).` : "El mapa guarda las calles que vas viendo para mostrarlas sin señal.";
    $("tileClear").hidden = !n;
  }catch(e){}
}
$("tileClear").onclick = ()=>confirmBox("Borrar mapas guardados", "El mapa volverá a descargar las calles cuando lo abras con señal.", async ()=>{ await caches.delete("ruta-tiles-v1"); store.set("rutaEntregas.tilesSeen", false); renderTiles(); toast("Mapas guardados borrados."); });
document.querySelector("#learnOn").closest("details").addEventListener("toggle", e=>{ if(e.target.open) renderTiles(); });
$("learnOn").addEventListener("change", e=>{ state.learnOn = e.target.checked; save(); renderLearn(); });
$("learnClear").onclick = ()=>confirmBox("Borrar ubicaciones aprendidas", "Las direcciones se volverán a ubicar con el mapa, como al principio.", ()=>{
  learned = {}; store.set(LEARN_KEY, learned);
  for(const st of state.stops) if(st.geo==="gps"){ st.lat = null; st.lng = null; st.geo = null; }
  save(); render(); renderLearn(); toast("Ubicaciones aprendidas borradas.");
});
$("orsKey").addEventListener("change", e=>{ state.orsKey = e.target.value.trim(); save(); toast(state.orsKey ? "Clave guardada en este celular." : "Clave borrada."); });
$("btnMaps").onclick = ()=>{
  const next = state.stops.filter(s=>s.status!=="done" && s.x!==null).slice(0,9);
  if(!next.length){ toast("No hay paradas ubicadas."); return; }
  const a = document.createElement("a"); a.href = mapsMultiUrl(next); a.target="_blank"; a.rel="noopener"; document.body.appendChild(a); a.click(); a.remove();
};
for(const id of ["vehCarro","vehMoto","vehPie"]) $(id).addEventListener("change", e=>{
  if(!e.target.checked) return;
  const antesPie = esPie();
  state.vehiculo = e.target.value; save(); render();
  // Entre carro y moto solo cambian los tiempos. Al entrar o salir de «A pie» cambian los caminos: se recalcula, pero
  // la ruta no se reordena sola (estable); si hay un orden claramente mejor, la app lo ofrece y tú decides.
  toast(antesPie !== esPie()
    ? (esPie() ? "A pie: caminos peatonales y tiempos de caminar. Si hay un orden mejor, la app te lo ofrece; para reordenar toca «Ordenar ruta»."
               : `Vuelve a ${e.target.value === "moto" ? "moto" : "carro"}: con sentidos de las vías. Si hay un orden mejor, la app te lo ofrece.`)
    : `Tiempos estimados para ${e.target.value === "moto" ? "moto" : "carro"}.`);
  optimize(true, {estable:true});
});
$("addCard").addEventListener("toggle", e=>{ if((state.addOpen !== false) !== e.target.open){ state.addOpen = e.target.open; save(); } });
$("routeCard").addEventListener("toggle", e=>{ if(state.rutaOpen !== e.target.open){ state.rutaOpen = e.target.open; save(); } });
$("btnCopy").onclick = async ()=>{
  let n=0;
  const txt = state.stops.filter(s=>s.status!=="done").map(s=>`${++n}. ${s.label||s.addr}${(s.qty||1)>1?" x"+s.qty:""}${" ["+unitText(s," ")+"]"}${s.zone?" (ST "+s.zone+")":""}${s.name?" - "+s.name:""}${s.phone?" - "+s.phone:""}`).join("\n");
  try{ await navigator.clipboard.writeText(txt); toast("Lista copiada."); }
  catch(e){ openText("bulk"); $("txtTitle").textContent="Copia esta lista"; $("txtHint").textContent="Mantén presionado para seleccionar y copiar."; $("txtArea").value=txt; }
};
$("btnClearDone").onclick = ()=>{ state.stops = state.stops.filter(s=>s.status!=="done"); save(); render(); };
$("btnNew").onclick = ()=>{
  if(state.stops.length===0){ toast("Ya estás en una jornada limpia. Toma la primera foto."); return; }
  const pend = state.stops.filter(s=>s.status!=="done").length;
  confirmBox("Empezar jornada nueva",
    (pend ? `Quedan ${pend} paquete(s) sin entregar. ` : "") + "Se guarda el resumen del día en el historial y se borran todos los paquetes de este celular. El punto de partida se conserva." + otroCel(),
    ()=>{ recordDay(); state.dayId=null; state.stops=[]; state.seeded=true; state.lastDoneId=null; state.cmpFirst=null; state.cmpLast=null; state.suggestedIds=null; LASTM=null; state.startGPS=null; state.salidaAt=null; state.loadOn=false; state.loadExtra=[]; save(); render(); window.scrollTo(0,0); toast("Jornada nueva lista. Toma la primera foto."); });
};
// Con el equipo conectado, borrar aquí también borra en el otro celular de la misma cuenta.
const otroCel = ()=> typeof syncOn === "function" && syncOn() ? " Como estás conectado al equipo, también se quitan del otro celular con tu misma cuenta." : "";
$("btnClearAll").onclick = ()=>confirmBox("Borrar toda la jornada","Se eliminan todos los paquetes y sus datos de este celular." + otroCel(),()=>{ state.stops=[]; state.lastDoneId=null; state.dayId=null; state.suggestedIds=null; state.salidaAt=null; save(); render(); toast("Jornada borrada. Lo que ya se había entregado sigue en el historial."); });

/* ============ Respaldo (archivo en el celular) ============ */
// Formato 2: {app, v:2, fecha, state, hist}. Lleva la jornada, los ajustes y el historial (resúmenes por pedido, sin nombres).
// Los respaldos viejos (solo la jornada) se siguen pudiendo restaurar.
$("btnBackup").onclick = ()=>{
  const data = {app:"ruta-entregas", v:2, fecha:new Date().toISOString(), state, hist: histLoad(), acum: acumLoad()};
  const blob = new Blob([JSON.stringify(data,null,1)],{type:"application/json"});
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
  a.download = "ruta-" + new Date().toISOString().slice(0,10) + ".json";
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  toast(`Respaldo guardado en Descargas (jornada + ${data.hist.length} día(s) de historial). Contiene datos de clientes: bórralo cuando no lo necesites.`);
};
// Junta dos historiales sin duplicar días: si un día está en ambos, queda el que tenga la última entrega más tarde.
function mergeHist(cur, inc){
  const m = new Map(cur.map(x=>[x.id, x]));
  for(const x of inc){
    if(!x || !x.id || typeof x.inicio !== "number") continue;
    const y = m.get(x.id);
    if(!y || (x.fin||0) > (y.fin||0)) m.set(x.id, x);
  }
  const limit = Date.now() - HIST_DAYS*864e5;
  return [...m.values()].filter(x=>x.inicio >= limit).sort((a,b)=>a.inicio-b.inicio).slice(-150);
}
$("restoreFile").addEventListener("change", async e=>{
  const f = e.target.files && e.target.files[0]; e.target.value=""; if(!f) return;
  try{
    const d = JSON.parse(await f.text());
    const st = d && d.v === 2 ? d.state : d;
    if(!st || !Array.isArray(st.stops)) throw new Error("formato");
    const stops = st.stops.filter(s=>s && typeof s.addr==="string").map(s=>({...mkStop(s), ...s}));
    const hist = d && d.v === 2 && Array.isArray(d.hist) ? d.hist : [];
    const cur = histLoad(), merged = mergeHist(cur, hist), nuevos = merged.length - cur.length;
    confirmBox("Restaurar respaldo",
      `Se reemplaza la lista actual por ${stops.length} parada(s) del archivo` + (hist.length ? ` y se juntan ${hist.length} día(s) de historial con los que ya tienes (${Math.max(0,nuevos)} nuevo(s); los de más de ${HIST_DAYS} días no se guardan).` : ". Este respaldo no trae historial."),
      ()=>{
        state = {...st, stops, seeded:true, driveOn:false};
        save();
        if(hist.length) store.set(HIST_KEY, merged);
        // Acumulado general: se agregan los días que no estén (los que ya están se conservan).
        if(d && d.acum && typeof d.acum === "object"){ const a = acumLoad(); for(const k in d.acum){ const x = d.acum[k]; if(!a[k] && x && typeof x.f === "string") a[k] = x; } store.set(ACUM_KEY, a); }
        render(); toast("Respaldo restaurado.");
      });
  }catch(err){ toast("Ese archivo no es un respaldo válido de la app."); }
});

/* ============ App instalable y sin conexión ============ */
// Al bloquear: apaga la cámara y cierra ventanas abiertas para que no queden datos a la vista.
window.RUTA_onLock = ()=>{ try{ stopScan(); }catch(e){} };
const APP_VERSION = "3.17";
$("ver").textContent = "Versión " + APP_VERSION + ". Funciona sin internet una vez abierta la primera vez.";
if(navigator.storage && navigator.storage.estimate){
  navigator.storage.estimate().then(e=>{ if(e && e.usage) $("ver").textContent += ` Espacio usado en este celular: ${(e.usage/1048576).toFixed(1).replace(".",",")} MB (la mayor parte es el lector de etiquetas).`; }).catch(()=>{});
}
function netState(){ if(SERVED) $("net").hidden = navigator.onLine; }
addEventListener("online", ()=>{ netState(); if(state.stops.some(s=>s.status!=="done")) optimize(true, {estable:true}); }); addEventListener("offline", netState); netState();
// Pide al navegador no borrar los datos de la app cuando falte espacio.
if(navigator.storage && navigator.storage.persist){ navigator.storage.persist().catch(()=>{}); }
let deferredInstall = null;
addEventListener("beforeinstallprompt", e=>{ e.preventDefault(); deferredInstall = e; $("btnInstall").hidden = false; });
$("btnInstall").onclick = async ()=>{
  if(!deferredInstall) return;
  deferredInstall.prompt(); await deferredInstall.userChoice.catch(()=>{}); deferredInstall = null; $("btnInstall").hidden = true;
};
addEventListener("appinstalled", ()=>{ $("btnInstall").hidden = true; toast("App instalada. Búscala en tu pantalla de inicio como «Ruta»."); });
/* ---- Actualizaciones ----
   La versión nueva se descarga sola, pero no reemplaza a la actual hasta que se toca «Actualizar»:
   así nunca se recarga en medio de una edición. Al recargar no se pide el PIN (la sesión sigue). */
let swReg = null, wantReload = false;
function showUpdate(w){
  if(!w || !navigator.serviceWorker.controller) return;
  $("upd").hidden = false; $("updBtn").disabled = false; $("updBtn").textContent = "Actualizar";
  $("updBtn").onclick = ()=>{
    save(); wantReload = true;
    $("updBtn").disabled = true; $("updBtn").textContent = "Actualizando…";
    w.postMessage({type:"skipWaiting"});
    setTimeout(()=>location.reload(), 5000); // por si el navegador no avisa el cambio
  };
  try{ w.postMessage({type:"version"}); }catch(e){}
}
function watchInstall(nw){
  if(!nw) return;
  nw.addEventListener("statechange", ()=>{ if(nw.state==="installed") showUpdate(nw); });
}
async function checkUpdate(manual){
  if(!swReg){ if(manual) toast("Las actualizaciones necesitan abrir la app desde su dirección https."); return; }
  if(!navigator.onLine){ if(manual) toast("Sin internet: busca la actualización cuando tengas señal."); return; }
  try{ await swReg.update(); }catch(e){ if(manual) toast("No se pudo revisar. Intenta de nuevo con buena señal."); return; }
  if(!manual) return;
  if(swReg.waiting) showUpdate(swReg.waiting);
  else if(swReg.installing) toast("Descargando la versión nueva… en un momento aparece el botón Actualizar.");
  else toast("Ya tienes la última versión (" + APP_VERSION + ").");
}
if("serviceWorker" in navigator && location.protocol !== "file:"){
  navigator.serviceWorker.addEventListener("message", e=>{
    if(e.data && e.data.type==="version" && e.data.version !== APP_VERSION) $("updTxt").textContent = "Hay una versión nueva (" + e.data.version + ").";
  });
  navigator.serviceWorker.addEventListener("controllerchange", ()=>{ if(wantReload){ wantReload = false; location.reload(); } });
  navigator.serviceWorker.register("sw.js").then(reg=>{
    swReg = reg;
    if(reg.waiting) showUpdate(reg.waiting);
    watchInstall(reg.installing);
    reg.addEventListener("updatefound", ()=>watchInstall(reg.installing));
    // Revisa al volver a la app y cada 30 minutos.
    document.addEventListener("visibilitychange", ()=>{ if(document.visibilityState==="visible") checkUpdate(false); });
    setInterval(()=>checkUpdate(false), 30*60000);
  }).catch(err=>console.warn("SW", err));
}
$("btnUpdCheck").onclick = ()=>checkUpdate(true);
// Precarga el lector de etiquetas en segundo plano para que la primera foto sea rápida y funcione sin señal.
if("requestIdleCallback" in window){ requestIdleCallback(()=>{ if(navigator.onLine) getWorker().catch(()=>{}); }, {timeout:8000}); }

render();
// Con todos los archivos cargados (ver js/00-acceso.js) se pinta de nuevo: la lista y el modo conducción usan funciones
// de los archivos que cargan después de este.
addEventListener("ruta-lista", ()=>{ render(); if(state.driveOn && typeof renderDrive === "function") renderDrive(); });
