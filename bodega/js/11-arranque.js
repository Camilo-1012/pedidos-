/* Arranque de la pantalla Bodega: versión, navegación entre secciones, menú, repartidores, actualizaciones y carga de datos.
   Es la misma app que Ruta de Entregas: al publicar, el mismo número aquí, en js/09-arranque.js (APP_VERSION) y en sw.js (CACHE). */
"use strict";
const APP_VERSION = "3.03";

/* ---- Secciones ---- */
const VISTAS = ["vRecibir", "vDespachar", "vDevolver", "vConsultar"];
function mostrarVista(v){
  if(!VISTAS.includes(v)) v = "vRecibir";
  VISTAS.forEach(x => { $(x).hidden = x !== v; });
  document.querySelectorAll("nav.tabs button").forEach(b => { if(b.dataset.v === v) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  prefs.vista = v; savePrefs(); pintarVista();
}
document.querySelectorAll("nav.tabs button").forEach(b => b.onclick = () => { mostrarVista(b.dataset.v); scrollTo(0, 0); });
// v2.76: la barra «Escanear» del celular se fija justo encima de las pestañas; su altura cambia con la letra y el celular.
const medirTabs = () => document.documentElement.style.setProperty("--tabsH", (document.querySelector("nav.tabs").offsetHeight || 0) + "px");
medirTabs(); addEventListener("resize", medirTabs);
if(window.ResizeObserver) new ResizeObserver(medirTabs).observe(document.querySelector("nav.tabs"));
function pintarVista(){
  ({vRecibir: pintarRecibir, vDespachar: pintarDespachar, vDevolver: pintarDevolver, vConsultar: pintarConsultar})[prefs.vista]();
}
function pintarCabecera(){
  let b = 0, v = 0, r = 0, a = 0, e = 0, se = 0; const d = hoy();
  for(const p of PAQ.values()){ if(p.estado === "BODEGA"){ if(p.esDev) v++; else { b++; if(!p.fisico) se++; } } else if(p.estado === "RUTA"){ if(diaDe(p.asignado) === d) r++; else a++; } else if(p.estado === "ENTREGADO" && diaDe(p.cerrado) === d) e++; }
  $("stBodega").textContent = b; $("stDev").textContent = v; $("stDevBox").classList.toggle("warn", v > 0); $("stRuta").textContent = r; $("stAntes").textContent = a; $("stEntHoy").textContent = e;
  $("stAntesBox").classList.toggle("warn", a > 0);
  // v3.02: cuántos de «en bodega» solo vinieron en el listado importado (nadie los escaneó).
  $("stSinEsc").hidden = !se; $("stSinEsc").textContent = se ? se + " sin escanear" : "";
  $("stBodegaBox").classList.toggle("warn", se > 0);
}
// v2.60: tocar «de días anteriores» muestra quién tiene pendientes de otros días.
$("stAntesBox").onclick = () => {
  const filas = repsActivos().map(r => [r, delRepartidor(r.rid).enRutaAntes]).filter(([, l]) => l.length).sort((x, y) => y[1].length - x[1].length);
  mostrarListado("En ruta de días anteriores", filas.length
    ? `<p class="hint">Paquetes despachados otro día que siguen en ruta: si ya se entregaron (según Xcargo/iMile), ciérralos en Devolver → «Cerrar liquidación»; si no, deben volver a la bodega.</p>
       <ul class="lista">${filas.map(([r, l]) => `<li class="paq" data-rid="${esc(r.rid)}"><div><b>${esc(r.nombre)}</b> <span class="chip warn">${l.length}</span></div><div class="hint">${esc(txtEmp(l))} · desde ${esc(fechaHora(l[l.length - 1].asignado))}</div></li>`).join("")}</ul>`
    : `<p class="hint">No hay paquetes de días anteriores en ruta.</p>`);
  $("ltBody").querySelectorAll("li[data-rid]").forEach(li => li.onclick = () => { $("dlgLista").close(); prefs.rep = li.dataset.rid; savePrefs(); mostrarVista("vDevolver"); scrollTo(0, 0); });
};
// v2.97: tocar «en bodega (nuevos)» muestra cuáles son, como «devueltos»: los que llevan más días primero, con su
// cargue, cuándo llegaron y quién los recibió. Tocar uno abre su recorrido en Consultar.
// v3.03: se puede ordenar «Por zona» (por defecto: resumen con cuántos hay en cada zona y cuántos sin escanear, y la
// lista agrupada por zona) o «Por llegada» (como antes: sin escanear primero y los más viejos arriba). Se recuerda por
// celular en prefs.bodOrden (no se sincroniza).
function listaEnBodega(){
  const modo = prefs.bodOrden === "llegada" ? "llegada" : "zona";
  const porLlegada = (a, b) => (a.fisico ? 1 : 0) - (b.fisico ? 1 : 0) || String(a.recibido || "").localeCompare(String(b.recibido || ""));
  const ps = paquetes(enBodegaNuevo).sort(porLlegada);
  const nSe = ps.filter(sinEscanear).length;
  const dias = p => p.recibido ? Math.floor((new Date(hoy() + "T00:00:00") - new Date(diaDe(p.recibido) + "T00:00:00")) / 864e5) : 0;
  const viejos = ps.filter(p => dias(p) > 0).length;
  const fila = p => { const d = dias(p), l = LOTES.get(p.recLote || p.espLote), rec = p.evs.find(e => e.tipo === "RECIBIDO"), se = sinEscanear(p);
    return liPaq(p, `${se ? "En el listado desde " + esc(fechaHora(p.recibido)) + " · <b>sin escanear</b>" : p.recibido ? "Recibido " + esc(fechaHora(p.recibido)) + (rec && rec.por ? " por " + esc(rec.por) : "") : "En bodega"}${l && l.nombre ? " · cargue " + esc(l.nombre) : ""}${d > 0 ? ` · <b>${d} día(s) en bodega</b>` : ""}`); };
  let cuerpo = "";
  if(modo === "zona"){
    // Grupos en el orden de las zonas (como en Despachar) y «Sin zona» al final; en cada zona, sin escanear primero.
    const orden = zonasActivas().map(z => z.zid), grupos = new Map();
    ps.forEach(p => { const z = zonaDe(p), k = z ? z.zid : ""; (grupos.get(k) || grupos.set(k, []).get(k)).push(p); });
    const claves = [...grupos.keys()].sort((a, b) => (a === "") - (b === "") || (orden.indexOf(a) < 0 ? 999 : orden.indexOf(a)) - (orden.indexOf(b) < 0 ? 999 : orden.indexOf(b)) || String((ZONAS.get(a) || {}).nombre || "").localeCompare(String((ZONAS.get(b) || {}).nombre || ""), "es"));
    const zTxt = k => k ? (ZONAS.get(k) || {}).nombre || "Zona borrada" : "Sin zona";
    const zCol = k => k ? (ZONAS.get(k) || {}).color || "#455a64" : "#8a949c";
    cuerpo = `<table class="boZonas"><thead><tr><th>Zona</th><th class="n">En bodega</th><th class="n">Sin escanear</th></tr></thead><tbody>${claves.map(k => { const l = grupos.get(k), s = l.filter(sinEscanear).length;
        return `<tr><td><button type="button" class="boIr" data-ir="${esc(k)}" style="--zc:${esc(zCol(k))}">${esc(zTxt(k))}</button></td><td class="n">${l.length}</td><td class="n${s ? " boSe" : ""}">${s || "—"}</td></tr>`; }).join("")}
        <tr class="plTot"><td>Total</td><td class="n">${ps.length}</td><td class="n${nSe ? " boSe" : ""}">${nSe || "—"}</td></tr></tbody></table>
      <ul class="lista">${claves.map(k => { const l = grupos.get(k), s = l.filter(sinEscanear).length;
        return `<li class="vacio sepDia boGrupo" id="bz-${esc(k || "sin")}" style="--zc:${esc(zCol(k))}"><b>${esc(zTxt(k))}</b> · ${l.length}${s ? ` · <span class="boSe">${s} sin escanear</span>` : ""}</li>` +
          l.slice().sort((a, b) => porLlegada(a, b) || (a.cl ?? 0) - (b.cl ?? 0) || (a.kr ?? 0) - (b.kr ?? 0)).map(fila).join(""); }).join("")}</ul>`;
  } else {
    cuerpo = `<ul class="lista">${ps.map((p, i) => {
      const sep = nSe && (i === 0 || i === nSe) ? `<li class="vacio sepDia"><b>${i === 0 ? "Sin escanear (solo en el listado)" : "Escaneados en la bodega"}</b> · ${i === 0 ? nSe : ps.length - nSe}</li>` : "";
      return sep + fila(p); }).join("")}</ul>`;
  }
  mostrarListado(`En bodega · nuevos (${ps.length})`, ps.length
    ? `<p class="hint">Llegaron a la bodega y esperan salir a ruta. Al despacharlos salen de esta lista. ${esc(txtEmp(ps))}${viejos ? ` · <b>${viejos} de días anteriores</b>${modo === "llegada" ? " (arriba)" : ""}` : ""}. Toca uno para ver su recorrido.</p>
       ${nSe ? `<p class="avisoSinEsc"><b>${nSe} sin escanear:</b> vinieron en el listado importado y nadie los ha escaneado en la bodega. Si están en la estantería, escanéalos en Recibir para confirmarlos; si no están, no llegaron o salieron sin escanear.</p>` : ""}
       <div class="segm boOrden" role="group" aria-label="Ordenar"><span class="hint">Ordenar:</span><button type="button" id="boOrdZona" aria-pressed="${modo === "zona"}">Por zona</button><button type="button" id="boOrdLleg" aria-pressed="${modo === "llegada"}">Por llegada</button></div>
       ${cuerpo}`
    : `<p class="hint">No hay paquetes nuevos en bodega.</p>`);
  if(!ps.length) return;
  $("boOrdZona").onclick = () => { prefs.bodOrden = "zona"; savePrefs(); listaEnBodega(); };
  $("boOrdLleg").onclick = () => { prefs.bodOrden = "llegada"; savePrefs(); listaEnBodega(); };
  $("ltBody").querySelectorAll("button.boIr").forEach(b => b.onclick = () => { const g = $("bz-" + (b.dataset.ir || "sin")); if(g) g.scrollIntoView({behavior: "smooth", block: "start"}); });
}
$("stBodegaBox").onclick = listaEnBodega;
// v2.61: tocar «devueltos» muestra cuáles volvieron de la ruta (motivo, de quién, cuándo) y esperan volver a cargarse.
$("stDevBox").onclick = () => {
  const ps = paquetes(esDevuelto).sort((a, b) => String(b.devAt).localeCompare(String(a.devAt)));
  mostrarListado(`Devueltos en bodega (${ps.length})`, ps.length
    ? `<p class="hint">Volvieron de la ruta y están en bodega para cargarse otra vez. Al despacharlos salen de esta lista. Toca uno para ver su recorrido.</p>
       <ul class="lista">${ps.map(p => liPaq(p, `Devuelto ${fechaHora(p.devAt)}${p.ultRid ? " por " + esc(repNombre(p.ultRid)) : ""} · ${esc(p.motivo || "sin motivo")}`)).join("")}</ul>`
    : `<p class="hint">No hay devoluciones en bodega.</p>`);
};
function pintarTodo(){ pintarCabecera(); pintarVista(); if(SC.cfg) pintarEscaner(); }
// Lo que llega de otros celulares se pinta, salvo que haya un formulario abierto (no se le mueve la pantalla a nadie).
let pintarT = null;
alCambiar(origen => {
  clearTimeout(pintarT);
  pintarT = setTimeout(() => { pintarCabecera(); if(SC.cfg) pintarEscaner(); if(origen === "local" || !document.querySelector("dialog[open]:not(#dlgScan)")) pintarVista(); }, origen === "local" ? 0 : 150);
});

/* ---- Menú ---- */
$("btnMenu").onclick = e => { e.stopPropagation(); const m = $("hdrMenu"); m.hidden = !m.hidden; $("btnMenu").setAttribute("aria-expanded", String(!m.hidden)); };
document.addEventListener("click", e => { if(!$("hdrMenu").hidden && !e.target.closest("#hdrMenu, #btnMenu")){ $("hdrMenu").hidden = true; $("btnMenu").setAttribute("aria-expanded", "false"); } });
$("hdrMenu").addEventListener("click", e => { if(e.target.closest("button")) $("hdrMenu").hidden = true; });
$("btnExcel").onclick = () => excelDia();
$("btnMore").onclick = () => { $("moSonido").checked = !!prefs.sonido; $("moVer").textContent = "Versión " + APP_VERSION + " · " + EV.size + " lecturas guardadas en este celular" + (idbFalla ? " · ⚠ no se pudo guardar en el celular (modo privado o sin espacio)" : "") + "."; $("dlgMore").showModal(); };
$("moSonido").onchange = e => { prefs.sonido = e.target.checked; savePrefs(); };
$("moBorrar").onclick = async () => {
  const pend = pendientesSubir().length;
  const v = await pedir({title:"Borrar los datos de este celular", msg:(pend ? `⚠ Hay ${pend} lectura(s) que NO se han subido a la nube y se perderán.\n` : "Todo está subido a la nube; se puede volver a bajar.\n") + "Escribe BORRAR para confirmar.",
    fields:[{id:"c", label:"Confirmación", type:"text"}], yes:"Borrar", danger:true, check: v => v.c.trim().toUpperCase() === "BORRAR" ? "" : "Escribe BORRAR."});
  if(!v) return;
  if(idb) idb.close();
  await new Promise(r => { const q = indexedDB.deleteDatabase("bodega"); q.onsuccess = q.onerror = q.onblocked = r; });
  store.del(SYNC_KEY); store.del(PREF_KEY); location.reload();
};

/* ---- Repartidores (los maneja un administrador; el servidor también lo exige) ---- */
function pintarReps(){
  const todos = [...REPS.values()].sort((a, b) => (b.activo - a.activo) || a.nombre.localeCompare(b.nombre, "es"));
  const admin = USER.admin;
  $("rpNota").textContent = admin ? "Para que a un repartidor le salgan sus paquetes en su celular, créalo en ☰ → Personas (queda vinculado solo) o usa «Vincular app». Desactivar no borra su historial." : "Solo un administrador agrega o cambia repartidores.";
  $("rpAdd").hidden = !admin;
  $("rpList").innerHTML = todos.length ? "" : `<p class="hint">Aún no hay repartidores.</p>`;
  todos.forEach(r => {
    const enRuta = delRepartidor(r.rid).enRuta.length;
    const row = document.createElement("div"); row.className = "urow" + (r.activo ? "" : " inactivo");
    row.innerHTML = `<div><b></b><div class="hint" style="margin:0"></div></div>`;
    row.querySelector("b").textContent = r.nombre;
    const v = VINC.get(r.rid);
    row.querySelector(".hint").textContent = (r.activo ? "Activo" : "Inactivo") + (enRuta ? ` · ${enRuta} en ruta` : "") + (v ? ` · 📱 App de Ruta: ${v.nombre || "vinculada"}` : " · Sin app vinculada");
    if(admin){
      const acts = document.createElement("div"); acts.className = "row";
      const bn = document.createElement("button"); bn.type = "button"; bn.className = "small"; bn.textContent = "Cambiar nombre";
      bn.onclick = async () => { const v = await pedir({title:"Nombre de " + r.nombre, fields:[{id:"n", label:"Nombre", type:"text", value:r.nombre, max:30}], check: v => validarNombreRep(v.n, r.rid)}); if(v){ registrar("REP", null, {rid: r.rid, nombre: limpiarNombre(v.n), activo: r.activo}); pintarReps(); pintarTodo(); } };
      const ba = document.createElement("button"); ba.type = "button"; ba.className = "small" + (r.activo ? " danger" : ""); ba.textContent = r.activo ? "Desactivar" : "Activar";
      ba.onclick = async () => {
        if(r.activo && enRuta && !await confirmar("Desactivar a " + r.nombre, `Tiene ${enRuta} paquete(s) en ruta. Liquídalo antes, o quedarán pendientes a su nombre.`, "Desactivar igual", true)) return;
        registrar("REP", null, {rid: r.rid, nombre: r.nombre, activo: !r.activo}); pintarReps(); pintarTodo();
      };
      const bv = document.createElement("button"); bv.type = "button"; bv.className = "small"; bv.textContent = v ? "Cambiar app" : "Vincular app";
      bv.onclick = () => vincularApp(r);
      acts.append(bn, bv, ba); row.appendChild(acts);
    }
    $("rpList").appendChild(row);
  });
}
const limpiarNombre = n => n.trim().replace(/\s+/g, " ");
function validarNombreRep(n, rid){
  n = limpiarNombre(n);
  if(!n) return "Escribe el nombre.";
  if([...REPS.values()].some(r => r.rid !== rid && r.nombre.toLowerCase() === n.toLowerCase())) return "Ya hay un repartidor con ese nombre.";
  return "";
}
$("btnReps").onclick = () => { pintarReps(); $("dlgReps").showModal(); };
$("rpAdd").onclick = async () => {
  const v = await pedir({title:"Agregar repartidor", fields:[{id:"n", label:"Nombre (como lo conocen en la bodega)", type:"text", max:30}], yes:"Agregar", check: v => validarNombreRep(v.n)});
  if(!v) return;
  registrar("REP", null, {rid: "r" + uuid().slice(0, 8), nombre: limpiarNombre(v.n), activo: true});
  pintarReps(); pintarTodo();
};

/* ---- Sin señal ---- */
const pintarRed = () => { $("net").hidden = navigator.onLine; };
addEventListener("online", pintarRed); addEventListener("offline", pintarRed);

/* ---- Instalar ---- */
let deferredInstall = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferredInstall = e; $("btnInstall").hidden = false; });
$("btnInstall").onclick = async () => { if(!deferredInstall) return; deferredInstall.prompt(); await deferredInstall.userChoice.catch(() => {}); deferredInstall = null; $("btnInstall").hidden = true; };

/* ---- Actualizaciones (como en Ruta de Entregas: la versión nueva espera a que se toque «Actualizar») ---- */
let swReg = null, wantReload = false;
function showUpdate(w){
  if(!w || !navigator.serviceWorker.controller) return;
  $("upd").hidden = false; $("updBtn").disabled = false; $("updBtn").textContent = "Actualizar";
  $("updBtn").onclick = () => { wantReload = true; $("updBtn").disabled = true; $("updBtn").textContent = "Actualizando…"; w.postMessage({type:"skipWaiting"}); setTimeout(() => location.reload(), 5000); };
  try{ w.postMessage({type:"version"}); }catch(e){}
}
function watchInstall(nw){ if(nw) nw.addEventListener("statechange", () => { if(nw.state === "installed") showUpdate(nw); }); }
async function checkUpdate(manual){
  if(!swReg){ if(manual) toast("Las actualizaciones necesitan abrir la app desde su dirección https."); return; }
  if(!navigator.onLine){ if(manual) toast("Sin internet: busca la actualización cuando tengas señal."); return; }
  try{ await swReg.update(); }catch(e){ if(manual) toast("No se pudo revisar. Intenta de nuevo con buena señal."); return; }
  if(!manual) return;
  if(swReg.waiting) showUpdate(swReg.waiting);
  else if(swReg.installing) toast("Descargando la versión nueva… en un momento aparece el botón Actualizar.");
  else toast("Ya tienes la última versión (" + APP_VERSION + ").");
}
$("moUpd").onclick = () => checkUpdate(true);
if("serviceWorker" in navigator && location.protocol !== "file:"){
  navigator.serviceWorker.addEventListener("message", e => { if(e.data && e.data.type === "version" && e.data.version !== APP_VERSION) $("updTxt").textContent = "Hay una versión nueva (" + e.data.version + ")."; });
  navigator.serviceWorker.addEventListener("controllerchange", () => { if(wantReload){ wantReload = false; location.reload(); } });
  navigator.serviceWorker.register("sw.js").then(reg => {
    swReg = reg;
    if(reg.waiting) showUpdate(reg.waiting);
    watchInstall(reg.installing);
    reg.addEventListener("updatefound", () => watchInstall(reg.installing));
    document.addEventListener("visibilitychange", () => { if(document.visibilityState === "visible") checkUpdate(false); });
    setInterval(() => checkUpdate(false), 30 * 60000);
  }).catch(err => console.warn("SW", err));
}

/* ---- Inicio ---- */
(async () => {
  await datosIniciar();
  pintarRed();
  mostrarVista(prefs.vista);
  pintarCabecera(); pintarSync();
  window.BODEGA_DATOS = true;   // lo usan las pruebas automáticas
  purgar().then(n => { if(n) pintarTodo(); });
  syncNow(false);
})();
