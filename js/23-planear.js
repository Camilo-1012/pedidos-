/* v3.20: «Planear en el mapa»: mapa grande con las paradas numeradas y, al lado, la tabla para revisar y mover la ruta.
   v3.21: también en el celular (mapa arriba y lista abajo; css/planear.css): se mueve con ▲▼ o el número, sin arrastrar.
   No calcula un orden distinto: usa «Ordenar ruta», aplicarOrdenManual y moverAPuesto
   (js/02-ruta.js), así que se cumplen las mismas reglas (misma dirección junta, números fijos con la ruta en curso) y el
   orden viaja a los otros equipos con ordenPropio (js/22-orden-sync.js).
   - Trazado, km y minutos: un solo pedido /route al servidor de calles cuando el orden cambia (con espera y caché). Sin
     internet o sin «calles reales»: líneas rectas punteadas y tiempos aproximados por cuadras.
   - Hora de llegada: salida + manejo + minutos por entrega (4 por dirección, ajustable) + 1,5 min por cada pedido más en
     la misma dirección. No incluye trancón ni parqueo.
   - Preferencias en este equipo (rutaEntregas.plan.v1); no se sincronizan.
   Ley 1581: en la pantalla no salen nombre, teléfono ni notas; al servidor de calles solo van coordenadas (como siempre). */
"use strict";
const PM_KEY = "rutaEntregas.plan.v1", PM_ESPERA = 900, PM_EXTRA = 90, PM_DESHACER = 40;
const pmMouse = matchMedia("(pointer: fine)");   // arrastrar filas solo con mouse: con el dedo chocaría con deslizar la lista
let pmPref = Object.assign({min: 4}, store.get(PM_KEY) || {});
let PMAP = null, PMCAPA = null, pmFoco = null, pmFirma = "", pmMapaFirma = "", pmArrastra = null, pmAviso = false, pmUbicando = "", pmTimer = null, pmReloj = null, pmCalculo = null;
const pmTrazos = new Map(), pmPila = [];   // trazos ya pedidos (clave → {geom, tramos}) y órdenes anteriores
let pmFallo = "";                          // clave del último trazado que no respondió (no se insiste con el mismo orden)
const pmAbierto = ()=>!$("plan").hidden;
// Paradas que se ven: pendientes y «No estaba» (sin entregadas, devoluciones ni ejemplos), en el orden de la lista.
const pmParadas = ()=>state.stops.filter(s=>s.status !== "done" && !s.example && !esDevol(s));
// Posición: la guardada; si aún no se ubicó, la estimada por calle y carrera (se dibuja punteada, no se guarda).
function pmPos(s){
  if(s.lat != null) return {lat: s.lat, lng: s.lng, exacta: s.geo === "osm" || s.geo === "gps"};
  if(s.x == null) return null;
  const e = estimate(s.x, s.y); return e ? {...e, exacta: false} : null;
}
const pmHora = seg=>{ const m = Math.round(seg / 60) % 1440, h = Math.floor(m / 60); return (h % 12 || 12) + ":" + String(m % 60).padStart(2, "0") + (h < 12 ? " a. m." : " p. m."); };
const pmDur = seg=>{ const m = Math.round(seg / 60); return m < 60 ? m + " min" : Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0"); };
const pmSalida = ()=>{ const [h, m] = ($("pmSale").value || "08:00").split(":"); return h * 3600 + m * 60; };

/* ---- Tramos: del servidor si ya llegó el trazado de este orden; si no, aproximados por cuadras ---- */
function pmPuntos(lista){
  const o = currentOrigin(), og = o && (o.lat != null ? o : o.x != null ? {...o, ...(estimate(o.x, o.y) || {})} : null);
  const pts = lista.map(s=>({s, p: pmPos(s)})).filter(q=>q.p);
  return {o: og && og.lat != null ? og : null, origen: o, pts};
}
// Punto de partida escrito que no se encontró en el mapa: su lugar es estimado (puede quedar a varias cuadras).
const pmInicioAprox = ()=>{ const o = currentOrigin(), sp = parseAddress(state.start); return !!(o && sp && !o.id && !o.gps && !o.entry) && !learned[geoKey(sp)] && !geoCache[geoKey(sp)] && !(state.startGeo && state.startGeo.label === sp.label && state.startGeo.geo === "osm"); };
const pmClave = (o, pts)=>(esPie() ? "p" : "c") + "|" + [...(o ? [o] : []), ...pts.map(q=>q.p)].map(ll).join(";");
function pmTramos(lista){
  const {o, origen, pts} = pmPuntos(lista), clave = pmClave(o, pts), t = pmTrazos.get(clave), f = esMoto() ? MOTO_TIEMPO : 1;
  const out = new Map(); let prev = origen;
  pts.forEach((q, i)=>{
    const j = i - (o ? 0 : 1);
    if(t) out.set(q.s.id, j < 0 ? {seg: 0, m: 0} : {seg: t.tramos[j].seg * f, m: t.tramos[j].m});
    else { const d = prev && prev.x != null && q.s.x != null ? gridDist(prev, q.s) : 0; out.set(q.s.id, {seg: d * segCuadra() * f, m: d * KM_PER_UNIT * 1000}); }
    if(q.s.x != null) prev = q.s;
  });
  return {out, real: !!t, geom: t && t.geom, clave, o, pts};
}
async function pmPedirTrazo(o, pts){
  const coords = [...(o ? [o] : []), ...pts.map(q=>q.p)];
  for(const sv of osrmServers()){
    try{
      const geom = [], tramos = [];
      for(let i = 0; i < coords.length - 1; i += 49){
        const j = await getJSON(sv.base + "/route/v1/driving/" + coords.slice(i, i + 50).map(ll).join(";") + "?overview=full&geometries=geojson", {}, 25000);
        if(j.code !== "Ok" || !j.routes || !j.routes[0]) throw new Error(j.code || "respuesta inválida");
        geom.push(...j.routes[0].geometry.coordinates.map(([lng, lat])=>[lat, lng]));
        tramos.push(...j.routes[0].legs.map(l=>({seg: l.duration, m: l.distance})));
      }
      if(tramos.length !== coords.length - 1) throw new Error("tramos incompletos");
      return {geom, tramos};
    }catch(e){ console.warn("Planear: trazado", sv.name, e); }
  }
  return null;
}
function pmPrepararTrazo(T){
  clearTimeout(pmTimer);
  if(T.real || T.pts.length + (T.o ? 1 : 0) < 2 || state.realRoads === false || !navigator.onLine || pmFallo === T.clave || pmUbicando || optimizing) return;
  pmTimer = setTimeout(async ()=>{
    const r = await pmPedirTrazo(T.o, T.pts);
    if(r){ pmTrazos.set(T.clave, r); if(pmTrazos.size > 30) pmTrazos.delete(pmTrazos.keys().next().value); pmFallo = ""; } else pmFallo = T.clave;
    if(pmAbierto()) renderPlan();
  }, PM_ESPERA);
}

/* ---- Pintar (la llama render() en cada cambio; si la pantalla está cerrada no hace nada) ---- */
function renderPlan(){
  if(!$("plan") || !pmAbierto()) return;
  // Si se está calculando la ruta, se repinta al terminar (una vez por cálculo, dure lo que dure).
  if(optimizing && optimizing !== pmCalculo){ const c = pmCalculo = optimizing; c.finally(()=>setTimeout(()=>{ if(pmCalculo === c) pmCalculo = null; renderPlan(); }, 0)); }
  numerar();
  const lista = pmParadas(), T = pmTramos(lista), filas = [];
  let t = pmSalida(), man = 0, metros = 0, ant = null;
  for(const s of lista){
    const tr = T.out.get(s.id) || {seg: 0, m: 0}, junta = ant && stopKey(ant) === stopKey(s);
    t += tr.seg; man += tr.seg; metros += tr.m;
    filas.push({s, tr, junta, llega: t});
    t += junta ? PM_EXTRA : pmPref.min * 60;
    t += ((s.qty || 1) - 1) * PM_EXTRA; ant = s;
  }
  const paq = lista.reduce((a, s)=>a + (s.qty || 1), 0), dirs = new Set(lista.map(stopKey)).size, ap = T.real ? "" : "≈ ";
  $("pmKpi").innerHTML = [[dirs, dirs === 1 ? "dirección" : "direcciones"], [paq, paq === 1 ? "pedido" : "pedidos"], [ap + (metros / 1000).toFixed(1).replace(".", ","), "km"],
    [ap + pmDur(man), "manejando"], [lista.length ? ap + pmHora(t) : "—", "terminas"]].map(([a, b])=>`<div><b>${esc(a)}</b><span>${b}</span></div>`).join("");
  const ini = $("pmStart"), o = currentOrigin();
  if(document.activeElement !== ini) ini.value = state.start || "";
  ini.placeholder = o && o.id ? "Sigue desde tu última entrega: " + o.label : o && o.gps ? "Se usa tu ubicación" : o && o.entry ? "Sin escribir: entra por " + o.label : "Ej: Calle 134 # 45-10 (sin escribir, la app elige por dónde empezar)";
  $("pmVeh").value = esPie() ? "pie" : esMoto() ? "moto" : "carro";
  const rev = lista.filter(s=>!pmPos(s)).length, aprox = lista.filter(s=>{ const p = pmPos(s); return p && !p.exacta; }).length;
  $("pmNota").textContent = optimizing ? "Calculando la ruta… " + (state.routeNote || "") : pmUbicando || [
    !lista.length ? "No hay paradas pendientes. Agrega paquetes y vuelve a abrir esta pantalla." : "",
    rev ? `${rev} dirección(es) no se entienden y no salen en el mapa: corrígelas en la lista de la Ruta.` : "",
    aprox ? `${aprox} con ubicación aproximada (borde punteado): revisa que estén bien antes de salir.` : "",
    lista.length ? (T.real ? "Recorrido por calles reales, sin trancón." : navigator.onLine && state.realRoads !== false && pmFallo !== T.clave ? "Calculando el recorrido por las calles…" : "Recorrido aproximado en línea recta (sin calles reales).") : "",
    state.start && !parseAddress(state.start) ? `No se reconoce el punto de partida «${state.start}»: no se está usando.` : "",
    lista.length && pmInicioAprox() ? "El punto de partida (cuadro verde punteado) es aproximado: puede quedar a varias cuadras. Prueba con otra dirección cercana." : "",
    lista.length && rutaEnCurso() ? "La ruta ya empezó: al mover filas, las pendientes se numeran de nuevo." : "",
    typeof ordenEstadoTxt === "function" ? ordenEstadoTxt().trim() : ""].filter(Boolean).join(" ");
  $("pmDeshacer").disabled = !pmPila.length;
  pmTabla(filas); pmMapa(T); pmPrepararTrazo(T);
}
function pmTabla(filas){
  // No se repinta mientras se escribe un puesto o se arrastra una fila (la sincronización llama render() cada 10 s).
  const act = document.activeElement;
  if(pmArrastra || (act && act.classList.contains("pmNum") && act.value !== act.defaultValue)) return;
  const html = filas.map(({s, tr, junta, llega})=>{
    const p = pmPos(s), chips = [];
    if(!p) chips.push("Revisar dirección"); else if(!p.exacta) chips.push("Ubicación aproximada");
    if(s.status === "fail") chips.push("No estaba"); if(zoneIssue(s)) chips.push("Fuera de zona");
    const sub = [(s.qty || 1) > 1 ? s.qty + " paquetes" : "", (s.unit || "").trim() ? unitText(s) : "", guias(s).join(", ")].filter(Boolean).join(" · ");
    return `<tr draggable="${pmMouse.matches}" data-id="${esc(s.id)}" class="${pmFoco === s.id ? "foco" : ""}">
      <td><input type="number" class="pmNum" inputmode="numeric" min="1" value="${s.num || ""}" aria-label="Puesto de ${esc(s.label || s.addr)}"></td>
      <td class="pmDir"><button type="button" class="pmVer">${esc(s.label || s.addr || "Falta la dirección")}</button>${sub ? `<span class="pmSub">${esc(sub)}</span>` : ""}${chips.map(c=>`<span class="chip warn">${c}</span>`).join(" ")}</td>
      <td class="pmC">${s.qty || 1}</td>
      <td class="pmR">${junta ? "misma dirección" : `<span>${(tr.m / 1000).toFixed(1).replace(".", ",")} km</span> <span>${pmDur(tr.seg)}</span>`}</td>
      <td class="pmR">${pmHora(llega)}</td>
      <td class="pmMv"><button type="button" data-mv="-1" aria-label="Subir">▲</button><button type="button" data-mv="1" aria-label="Bajar">▼</button></td></tr>`;
  }).join("");
  if(html === pmFirma) return;
  const id = act && act.closest && act.closest("#pmTb") ? act.closest("tr").dataset.id : null, sel = id && (act.dataset.mv ? `[data-mv="${act.dataset.mv}"]` : act.classList.contains("pmNum") ? ".pmNum" : ".pmVer");
  pmFirma = html; $("pmTb").innerHTML = html;
  if(id){ const el = $("pmTb").querySelector(`tr[data-id="${CSS.escape(id)}"] ${sel}`); if(el) el.focus({preventScroll: true}); }
}
// Un pin por punto: varias paradas en la misma esquina muestran sus números juntos («7, 8» o «40–43»).
function pmTxtNums(ns){
  const out = []; ns = [...ns].sort((a, b)=>a - b);
  for(let i = 0; i < ns.length; i++){ let j = i; while(ns[j + 1] === ns[j] + 1) j++; out.push(j - i > 1 ? ns[i] + "–" + ns[j] : j > i ? ns[i] + ", " + ns[j] : ns[i]); i = j; }
  return out.length > 2 ? out.slice(0, 2).join(", ") + "…" : out.join(", ");
}
function pmMapa(T){
  if(typeof L === "undefined") return;
  if(!PMAP){
    PMAP = L.map("pmMap", {zoomControl: true, zoomSnap: .5});
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {maxZoom: 19, crossOrigin: true, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(PMAP);
    PMCAPA = L.layerGroup().addTo(PMAP); PMAP.setView([4.71, -74.07], 13);
  }
  const firma = JSON.stringify([T.clave, T.real, pmFoco, pmInicioAprox(), T.pts.map(q=>[q.s.id, q.s.num, q.p.exacta])]);
  if(firma === pmMapaFirma) return;
  pmMapaFirma = firma; PMCAPA.clearLayers();
  const recta = [...(T.o ? [[T.o.lat, T.o.lng]] : []), ...T.pts.map(q=>[q.p.lat, q.p.lng])];
  if(recta.length > 1){
    if(T.geom){ L.polyline(T.geom, {color: "#fff", weight: 8, opacity: .8, interactive: false}).addTo(PMCAPA); L.polyline(T.geom, {color: "#c8321a", weight: 4, interactive: false}).addTo(PMCAPA); }
    else L.polyline(recta, {color: "#c8321a", weight: 3, dashArray: "6 7", interactive: false}).addTo(PMCAPA);
  }
  if(T.o) L.marker([T.o.lat, T.o.lng], {interactive: false, icon: L.divIcon({className: "", html: `<div class="pin start${pmInicioAprox() ? " est" : ""}"></div>`, iconSize: [26, 26]})}).addTo(PMCAPA);
  const g = new Map();
  for(const q of T.pts){ const k = q.p.lat.toFixed(5) + "," + q.p.lng.toFixed(5); g.has(k) ? g.get(k).push(q) : g.set(k, [q]); }
  for(const l of g.values()){
    const txt = pmTxtNums(l.map(q=>q.s.num)), foco = l.some(q=>q.s.id === pmFoco), dirs = [...new Set(l.map(q=>q.s.label || q.s.addr))];
    const w = Math.max(28, 14 + txt.length * 7);
    const m = L.marker([l[0].p.lat, l[0].p.lng], {title: `Parada ${txt}: ${dirs.join(" / ")}`, zIndexOffset: foco ? 1000 : 0,
      icon: L.divIcon({className: "", html: `<div class="pmPin${l.every(q=>q.p.exacta) ? "" : " est"}${foco ? " foco" : ""}">${esc(txt)}</div>`, iconSize: [w, 28]})}).addTo(PMCAPA);
    m.on("click", ()=>{ const i = l.findIndex(q=>q.s.id === pmFoco); pmEnfocar(l[(i + 1) % l.length].s.id, false); });   // otro toque: la siguiente de esa esquina
  }
}
function pmAjustar(){
  if(!PMAP) return; PMAP.invalidateSize();
  const {o, pts} = pmPuntos(pmParadas()), b = [...(o ? [o] : []), ...pts.map(q=>q.p)].map(p=>[p.lat, p.lng]);
  if(b.length) PMAP.fitBounds(b, {padding: [36, 36], maxZoom: 17});
}
function pmEnfocar(id, mover){
  pmFoco = id; renderPlan();
  const tr = $("pmTb").querySelector(`tr[data-id="${CSS.escape(id)}"]`);
  if(!mover && tr) tr.scrollIntoView({block: "center"});
  if(mover){ const s = state.stops.find(x=>x.id === id), p = s && pmPos(s); if(p && PMAP) PMAP.panTo([p.lat, p.lng]); }
}

/* ---- Mover paradas ---- */
const pmOrden = ()=>state.stops.filter(s=>s.status !== "done").map(s=>s.id + ":" + s.num).join();
function pmGuardar(){ const d = ordenDatos(); if(d.ids.length){ pmPila.push({...d, firma: pmOrden()}); if(pmPila.length > PM_DESHACER) pmPila.shift(); } }
// Cierra un cambio de orden hecho aquí: queda como orden del repartidor (lo automático no lo deshace) y se comparte.
function pmCerrarCambio(){
  const prev = state.suggestedIds || [], ya = new Set(prev);
  state.suggestedIds = [...prev, ...pmParadas().filter(s=>s.x !== null && !ya.has(s.id)).map(s=>s.id)];
  if(typeof ordenPropio === "function") ordenPropio();
  save(); render();
}
// Si la app está calculando (pedido nuevo, vehículo, calles reales), el cambio espera a que termine para no perderse.
function pmEsperar(fn){
  if(!optimizing) return false;
  toast("Terminando de calcular la ruta; tu cambio se aplica enseguida.");
  optimizing.finally(()=>setTimeout(()=>{ if(pmAbierto()) fn(); }, 0));
  return true;
}
function pmConfirmar(fn){
  if(!rutaEnCurso() || pmAviso) return fn();
  confirmBox("La ruta ya empezó", "Al mover filas, las paradas pendientes se numeran de nuevo (las entregadas no cambian). Si ya escribiste números en los paquetes, tendrás que corregirlos. ¿Seguir?", ()=>{ pmAviso = true; fn(); });
}
function pmReordenar(ids, foco){
  pmConfirmar(()=>{ pmGuardar(); if(!aplicarOrdenManual(ids)){ pmPila.pop(); return; } pmFoco = foco; pmCerrarCambio(); });
}
// Pone la parada (con las de su misma dirección) antes o después de otra.
function pmPoner(id, ref, despues){
  if(pmEsperar(()=>pmPoner(id, ref, despues))) return;
  const s = state.stops.find(x=>x.id === id), r = state.stops.find(x=>x.id === ref); if(!s || !r || s === r) return;
  const g = grupoMover(s), gr = grupoMover(r); if(g.includes(r)) return;
  const ids = pmParadas().filter(x=>!g.includes(x)).map(x=>x.id), pos = gr.map(x=>ids.indexOf(x.id)).filter(i=>i >= 0);
  ids.splice(despues ? Math.max(...pos) + 1 : Math.min(...pos), 0, ...g.map(x=>x.id));
  pmReordenar(ids, id);
}
function pmPaso(id, d){
  if(pmEsperar(()=>pmPaso(id, d))) return;
  const l = pmParadas(), s = l.find(x=>x.id === id); if(!s) return;
  const g = grupoMover(s), idx = g.map(x=>l.indexOf(x)).filter(i=>i >= 0), v = l[d < 0 ? Math.min(...idx) - 1 : Math.max(...idx) + 1];
  if(v) pmPoner(id, v.id, d > 0);
}
function pmPuesto(id, txt){
  if(pmEsperar(()=>pmPuesto(id, txt))) return;
  const s = state.stops.find(x=>x.id === id), n = parseInt(txt, 10), max = state.stops.filter(x=>x.status !== "done").length;
  pmFirma = "";   // obliga a repintar la fila aunque el orden no cambie
  if(!s || n === s.num) return renderPlan();
  if(!(n >= 1) || n > 999 || (!rutaEnCurso() && n > max)){ toast(`Escribe un número del 1 al ${rutaEnCurso() ? 999 : max}.`); return renderPlan(); }
  pmGuardar(); if(moverAPuesto(s, n)){ pmFoco = id; pmCerrarCambio(); } else { pmPila.pop(); renderPlan(); }
}
function pmDeshacerUno(){
  if(pmEsperar(pmDeshacerUno)) return;
  let a; const hoy = pmOrden();
  do a = pmPila.pop(); while(a && a.firma === hoy);   // p. ej. «Ordenar ruta» que se canceló
  if(!a) return renderPlan();
  ordenAplicar(a);
  if(typeof ordenPropio === "function") ordenPropio();
  save(); render(); toast("Orden anterior recuperado.");
}

/* ---- Abrir y cerrar ---- */
async function pmUbicar(){
  // Ubica en el mapa lo que aún no tiene posición, sin cambiar el orden (lo mismo que hace «Ordenar ruta» al empezar).
  const l = pmParadas().filter(s=>s.lat == null && s.x != null);
  if(!l.length || !navigator.onLine || state.realRoads === false || optimizing || pmUbicando) return;
  pmUbicando = `Ubicando ${l.length} dirección(es) en el mapa…`; renderPlan();
  try{ overpassDown = false; await locateAll(l, (i, n)=>{ pmUbicando = `Ubicando direcciones en el mapa: ${i} de ${n}…`; if(pmAbierto()) $("pmNota").textContent = pmUbicando; }); save(); }
  catch(e){ console.warn("Planear: ubicar", e); }
  pmUbicando = ""; render(); if(pmAbierto()) pmAjustar();
}
function abrirPlan(){
  if(tocando) return toast("Termina o cancela «Orden manual» primero.");
  const d = new Date(); d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5);
  $("pmSale").value = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  $("pmMin").value = pmPref.min; pmPila.length = 0; pmFirma = pmMapaFirma = pmFallo = ""; pmFoco = null; pmAviso = false;
  pmVista(false, false); $("plan").hidden = false; document.body.classList.add("planeando");
  for(const el of document.querySelectorAll("header.top, main, .toolbar")) el.inert = true;
  try{ history.pushState({plan: 1}, ""); }catch(e){}   // «Atrás» del celular cierra esta pantalla, no la app
  renderPlan(); pmAjustar(); $("pmCerrar").focus();
  // Avance de «Ordenar ruta»: el cálculo cambia el texto sin repintar.
  clearInterval(pmReloj);
  pmReloj = setInterval(()=>{ if(optimizing) $("pmNota").textContent = "Calculando la ruta… " + (state.routeNote || ""); }, 400);
  pmUbicar();
}
function cerrarPlan(porAtras){
  if(!pmAbierto()) return;
  clearTimeout(pmTimer); clearInterval(pmReloj); pmArrastra = null; $("plan").hidden = true; document.body.classList.remove("planeando");
  for(const el of document.querySelectorAll("header.top, main, .toolbar")) el.inert = false;
  if(porAtras !== true && history.state && history.state.plan){ try{ history.back(); }catch(e){} }
  $("btnMenu").focus();   // el botón está dentro del menú, que ya se cerró
}
// Celular: las opciones (partida, vehículo, hora, minutos) van recogidas y el mapa se puede agrandar.
function pmVista(opc, grande){
  const p = $("plan"); p.classList.toggle("conOpc", opc); p.classList.toggle("grande", grande);
  $("pmOpc").setAttribute("aria-expanded", String(opc)); $("pmGrande").setAttribute("aria-pressed", String(grande));
  $("pmGrande").textContent = grande ? "Ver más lista" : "Mapa grande";
}
$("pmOpc").onclick = ()=>pmVista(!$("plan").classList.contains("conOpc"), false);
$("pmGrande").onclick = ()=>{ pmVista(false, !$("plan").classList.contains("grande")); pmAjustar(); };
$("btnPlan").onclick = abrirPlan;
$("pmCerrar").onclick = ()=>cerrarPlan();
addEventListener("popstate", ()=>{ if(pmAbierto()) cerrarPlan(true); });
$("pmAjustar").onclick = pmAjustar;
$("pmDeshacer").onclick = pmDeshacerUno;
$("pmOrdenar").onclick = ()=>{ pmGuardar(); $("btnSort").click(); renderPlan(); };   // mismas preguntas y mismo cálculo de siempre
$("pmVeh").addEventListener("change", e=>$({moto: "vehMoto", pie: "vehPie"}[e.target.value] || "vehCarro").click());
// El mismo campo de la sección Ruta: guarda, valida y recalcula sin deshacer el orden.
$("pmStart").addEventListener("change", e=>{ $("start").value = e.target.value.trim(); $("start").dispatchEvent(new Event("change")); });
$("pmSale").addEventListener("change", ()=>renderPlan());
$("pmMin").addEventListener("change", e=>{ const v = parseFloat(String(e.target.value).replace(",", ".")); if(v >= 0 && v <= 60){ pmPref.min = v; store.set(PM_KEY, pmPref); } e.target.value = pmPref.min; renderPlan(); });
addEventListener("resize", ()=>{ if(pmAbierto() && PMAP) PMAP.invalidateSize(); });
addEventListener("online", ()=>{ pmFallo = ""; if(pmAbierto()) renderPlan(); });
document.addEventListener("keydown", e=>{ if(e.key === "Escape" && pmAbierto() && !document.querySelector("dialog[open]") && $("lock").hidden) cerrarPlan(); });
$("pmTb").addEventListener("click", e=>{
  const tr = e.target.closest("tr"), b = e.target.closest("[data-mv]"); if(!tr) return;
  if(b) return pmPaso(tr.dataset.id, +b.dataset.mv);
  if(!e.target.closest(".pmNum")) pmEnfocar(tr.dataset.id, true);
});
$("pmTb").addEventListener("change", e=>{ if(e.target.classList.contains("pmNum")){ const v = e.target.value; e.target.value = e.target.defaultValue; pmPuesto(e.target.closest("tr").dataset.id, v); } });
$("pmTb").addEventListener("keydown", e=>{ if(e.key === "Enter" && e.target.classList.contains("pmNum")){ e.preventDefault(); e.target.dispatchEvent(new Event("change", {bubbles: true})); } });
// Arrastrar filas con el mouse. En pantallas táctiles se usan ▲▼ o el número.
const pmMarca = (tr, y)=>{ for(const f of $("pmTb").querySelectorAll(".arriba, .abajo")) f.classList.remove("arriba", "abajo"); if(!tr) return false; const r = tr.getBoundingClientRect(), d = y > r.top + r.height / 2; tr.classList.add(d ? "abajo" : "arriba"); return d; };
$("pmTb").addEventListener("dragstart", e=>{ const tr = e.target.closest("tr"); if(!tr) return; pmArrastra = tr.dataset.id; tr.classList.add("mueve"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", tr.dataset.id); });
$("pmTb").addEventListener("dragover", e=>{ if(!pmArrastra) return; e.preventDefault(); pmMarca(e.target.closest("tr"), e.clientY); });
$("pmTb").addEventListener("drop", e=>{ if(!pmArrastra) return; e.preventDefault(); const tr = e.target.closest("tr"), id = pmArrastra, d = pmMarca(tr, e.clientY); pmMarca(null); pmArrastra = null; if(tr) pmPoner(id, tr.dataset.id, d); });
$("pmTb").addEventListener("dragend", ()=>{ pmArrastra = null; pmMarca(null); pmFirma = ""; renderPlan(); });
