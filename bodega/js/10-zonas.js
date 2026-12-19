/* Zonificación: zonas por rangos de calles y carreras («desde–hasta»), como la zona de trabajo de Ruta de Entregas
   (pedidos-/js/03-mapas.js → zoneIssue), pero varias y con repartidor habitual.
   La zona de un paquete NO se guarda: se calcula con su ubicación (número de calle y de carrera) y las zonas vigentes,
   así que cambiar un rango rezonifica todo sin migrar datos. Se puede elegir la zona a mano (queda fija).
   Para minimizar datos (Ley 1581) solo se guardan los números de calle y carrera, sin placa ni nada del cliente. */
"use strict";
const COLORES_ZONA = [["#2f6fdf","Azul"],["#d0421b","Rojo"],["#1f8a4c","Verde"],["#c98a00","Amarillo"],["#7b3fbf","Morado"],["#0f8b8d","Turquesa"],["#c2185b","Fucsia"],["#6d4c41","Café"],["#455a64","Gris"]];

/* ---- Números de vía: «145», «145B» (cuenta como 145), «10 Sur» / «10S» (negativo), «5 Este» (negativo).
   «5E» es la letra E (Carrera 5E), no Este: por eso Este va escrito completo. ---- */
function numVia(t){
  t = String(t ?? "").trim().toUpperCase();
  if(!t) return null;
  const m = /^(\d{1,3})\s*(?:[A-H])?\s*(?:BIS)?\s*(?:[A-H])?\s*(SUR|S|ESTE|E)?$/.exec(t);
  if(!m) return NaN;
  return m[2] ? -(+m[1]) : +m[1];
}
const txtVia = n => n == null ? "" : n < 0 ? Math.abs(n) + " Sur" : String(n);
const txtViaKr = n => n == null ? "" : n < 0 ? Math.abs(n) + " Este" : String(n);
function rangoTxt(z){
  const r = (a, nom, f) => a[0] == null && a[1] == null ? "" : `${nom} ${a[0] == null ? "…" : f(a[0])}–${a[1] == null ? "…" : f(a[1])}`;
  return [r(z.cl, "Calle", txtVia), r(z.kr, "Carrera", txtViaKr)].filter(Boolean).join(" · ") || "Sin rango";
}
const dentro = (v, a) => {
  if(a[0] == null && a[1] == null) return true;
  if(v == null) return false;
  const lo = a[0] == null ? -Infinity : a[1] == null ? a[0] : Math.min(a[0], a[1]);
  const hi = a[1] == null ? Infinity : a[0] == null ? a[1] : Math.max(a[0], a[1]);
  return v >= lo && v <= hi;
};
// Zonas activas en orden de nombre: si dos se cruzan, gana la primera (por eso conviene llamarlas Z1, Z2…).
const COL_ZONAS = new Intl.Collator("es", {numeric: true});
let ZA_CACHE = {k: null, v: []};
function zonasActivas(){
  let k = ""; for(const z of ZONAS.values()) k += z.zid + "|" + z.at + "|" + z.activa + "|" + z.nombre + ";";
  if(k !== ZA_CACHE.k) ZA_CACHE = {k, v: [...ZONAS.values()].filter(z => z.activa).sort((a, b) => COL_ZONAS.compare(a.nombre, b.nombre))};
  return ZA_CACHE.v.slice();
}
function zonaPorUbic(cl, kr){
  if(cl == null && kr == null) return null;
  return zonasActivas().find(z => (z.cl[0] != null || z.cl[1] != null || z.kr[0] != null || z.kr[1] != null) && dentro(cl, z.cl) && dentro(kr, z.kr)) || null;
}
// Zonas del repartidor: las marcadas en Despachar; si nunca se le marcaron, las que lo tienen como habitual.
function zonasDeRep(rid){
  const x = REPZ.get(rid);
  const ids = x ? x.zids : zonasActivas().filter(z => z.rid === rid).map(z => z.zid);
  return zonasActivas().filter(z => ids.includes(z.zid));
}
const repsDeZona = zid => repsActivos().filter(r => zonasDeRep(r.rid).some(z => z.zid === zid));
function zonaDe(p){
  if(!p) return null;
  // v2.64: despachado en una salida con zona: esa zona manda (aunque la dirección caiga en otra). Al volver a bodega se quita.
  if(p.zsal){ const z = ZONAS.get(p.zsal); if(z && z.activa) return z; }
  return zonaDir(p);
}
// Zona según la dirección (calle/carrera) o la elegida a mano, sin la de la salida.
function zonaDir(p){
  if(!p) return null;
  if(p.zidManual){ const z = ZONAS.get(p.zidManual); return z && z.activa ? z : null; }
  return zonaPorUbic(p.cl, p.kr);
}
const tieneUbic = p => !!(p.zidManual || p.cl != null || p.kr != null);
function chipZona(z, extra){
  if(!z) return `<span class="chip zsin">Sin zona${extra ? " " + extra : ""}</span>`;
  return `<span class="chip zona" style="--zc:${esc(z.color || "#455a64")}">${esc(z.nombre)}${extra ? " " + extra : ""}</span>`;
}
// Cruce de dos rectángulos (ejes abiertos = sin límite). Devuelve el texto del cruce o "".
function cruce(a, b){
  const eje = (x, y) => {
    const lo = Math.max(x[0] == null ? -Infinity : Math.min(x[0], x[1] ?? x[0]), y[0] == null ? -Infinity : Math.min(y[0], y[1] ?? y[0]));
    const hi = Math.min(x[1] == null ? Infinity : Math.max(x[1], x[0] ?? x[1]), y[1] == null ? Infinity : Math.max(y[1], y[0] ?? y[1]));
    return lo <= hi ? [lo, hi] : null;
  };
  const c = eje(a.cl, b.cl), k = eje(a.kr, b.kr);
  if(!c || !k) return "";
  const f = (r, g) => `${isFinite(r[0]) ? g(r[0]) : "…"}–${isFinite(r[1]) ? g(r[1]) : "…"}`;
  return `Calle ${f(c, txtVia)} × Carrera ${f(k, txtViaKr)}`;
}

/* ---- Pedir la ubicación de un paquete ----
   En el escáner: panel con calle y carrera (teclado numérico) y botones de zona; la cámara no lee mientras tanto.
   Fuera del escáner: formulario. Devuelve {cl, kr} | {zid} | null (saltar). */
function pedirUbicacion(g){
  if($("dlgScan").open) return new Promise(res => {
    const zs = zonasActivas();
    $("ubGuia").textContent = g; $("ubCl").value = ""; $("ubKr").value = ""; $("ubErr").textContent = "";
    $("ubZonas").innerHTML = zs.map(z => `<button type="button" class="small zbtn" style="--zc:${esc(z.color || "#455a64")}" data-zid="${esc(z.zid)}">${esc(z.nombre)}</button>`).join("");
    const vista = () => { const cl = numVia($("ubCl").value), kr = numVia($("ubKr").value);
      const z = Number.isNaN(cl) || Number.isNaN(kr) ? null : zonaPorUbic(cl, kr);
      $("ubPrev").innerHTML = cl == null && kr == null ? "" : Number.isNaN(cl) || Number.isNaN(kr) ? "Revisa los números." : "Queda en " + chipZona(z); };
    const fin = v => { $("scUbic").hidden = true; SC.preguntando = null; res(v); };
    $("ubCl").oninput = $("ubKr").oninput = vista; vista();
    $("ubZonas").querySelectorAll("button").forEach(b => b.onclick = () => fin({zid: b.dataset.zid}));
    $("ubSaltar").onclick = () => fin(null);
    $("ubOk").onclick = () => {
      const cl = numVia($("ubCl").value), kr = numVia($("ubKr").value);
      if(cl == null && kr == null){ $("ubErr").textContent = "Escribe la calle y la carrera, o toca una zona."; return; }
      if(Number.isNaN(cl) || Number.isNaN(kr)){ $("ubErr").textContent = "Solo el número de la vía (ej. 145 o 145B)."; return; }
      fin({cl, kr});
    };
    $("ubCl").onkeydown = e => { if(e.key === "Enter"){ e.preventDefault(); $("ubKr").focus(); } };
    $("ubKr").onkeydown = e => { if(e.key === "Enter"){ e.preventDefault(); $("ubOk").click(); } };
    SC.preguntando = () => fin(null);   // al cerrar el escáner se salta
    $("scUbic").hidden = false; setTimeout(() => { if(document.activeElement !== $("ubKr")) $("ubCl").focus(); }, 30);
  });
  return pedir({title:"Ubicación de " + g, msg:"Número de la calle y de la carrera (sin placa). O elige la zona directamente.",
    fields:[{id:"cl", label:"Calle (ej. 145, 145B o 10 Sur)", type:"text", max:12}, {id:"kr", label:"Carrera (ej. 104, 104B o 5 Este)", type:"text", max:12},
      {id:"zid", label:"Zona", type:"select", options:[["", "Según la calle y la carrera"], ...zonasActivas().map(z => [z.zid, z.nombre])]}],
    yes:"Guardar", check: v => v.zid ? "" : (Number.isNaN(numVia(v.cl)) || Number.isNaN(numVia(v.kr))) ? "Revisa los números de calle y carrera." : numVia(v.cl) == null && numVia(v.kr) == null ? "Escribe la calle y la carrera, o elige la zona." : ""
  }).then(v => !v ? null : v.zid ? {zid: v.zid} : {cl: numVia(v.cl), kr: numVia(v.kr)});
}
function guardarUbicacion(g, v){
  if(!v) return null;
  return registrar("UBICACION", g, v.zid ? {zid: v.zid} : {cl: v.cl, kr: v.kr});
}

/* ---- Resumen por zona ---- */
function conteoZonas(filtro){
  // m: zid → total; e: zid ("" = sin zona) → {Xcargo: n, iMile: n…} (v2.45: desglose por empresa en cada zona).
  const m = new Map(), e = new Map(); let sin = 0;
  for(const p of PAQ.values()){
    if(!filtro(p)) continue;
    const z = zonaDe(p), k = z ? z.zid : "";
    if(z) m.set(k, (m.get(k) || 0) + 1); else sin++;
    const x = e.get(k) || {}; x[p.emp || "—"] = (x[p.emp || "—"] || 0) + 1; e.set(k, x);
  }
  return {m, sin, e};
}
// «XC 20 · iM 8» debajo del número de cada zona.
const ABR_EMP = {Xcargo: "XC", iMile: "iM", Prochip: "PC", Amazon: "AZ", Otra: "Otra", "—": "?"};
function desgloseEmp(x){
  if(!x) return "";
  return Object.entries(x).sort((a, b) => EMPRESAS.indexOf(a[0]) - EMPRESAS.indexOf(b[0]))
    .map(([emp, n]) => `<i class="em em-${esc((emp === "—" ? "x" : emp).toLowerCase())}">${esc(ABR_EMP[emp] || emp)} ${n}</i>`).join("");
}
function pintarZonasRecibir(){
  const box = $("recZonas"), l = loteActual();
  if(!box) return;
  if(!zonasActivas().length || !l){ box.innerHTML = ""; return; }
  const {m, sin, e} = conteoZonas(p => delLoteP(p, l.lid) && p.estado === "BODEGA");
  box.innerHTML = `<h3>En bodega de este lote, por zona</h3><div class="zgrid">${zonasActivas().map(z => `<button type="button" class="zcell" style="--zc:${esc(z.color)}" data-zid="${esc(z.zid)}"><b>${m.get(z.zid) || 0}</b><span>${esc(z.nombre)}</span><small class="zemp">${desgloseEmp(e.get(z.zid))}</small></button>`).join("")}<button type="button" class="zcell sin" data-zid=""><b>${sin}</b><span>Sin zona</span><small class="zemp">${desgloseEmp(e.get(""))}</small></button></div>`;
  box.querySelectorAll("button").forEach(b => b.onclick = () => listaZona(b.dataset.zid, p => delLoteP(p, l.lid) && p.estado === "BODEGA"));
}
// Despachar: zonas del repartidor elegido primero, con lo que hay en bodega de cada una.
function pintarZonasDespacho(rid){
  const box = $("desZonas"); if(!box) return;
  const zs = zonasActivas(); if(!zs.length){ box.innerHTML = ""; return; }
  const {m, sin, e} = conteoZonas(p => p.estado === "BODEGA");
  // v3.02: de esos, cuántos solo vinieron en el listado (sin escanear): el total sirve para planear; esto, para revisar.
  const se = conteoZonas(sinEscanear), nSe = [...se.m.values()].reduce((a, n) => a + n, 0) + se.sin;
  const seTxt = n => n ? `<small class="zse">${n} sin escanear</small>` : "";
  const mias = new Set(zonasDeRep(rid).map(z => z.zid));
  const suyas = zs.filter(z => mias.has(z.zid)), otras = zs.filter(z => !mias.has(z.zid));
  const otrosRep = z => repsDeZona(z.zid).filter(r => r.rid !== rid).map(r => r.nombre).join(", ");
  const celda = z => `<button type="button" class="zcell${mias.has(z.zid) ? " suya" : ""}" style="--zc:${esc(z.color)}" data-zid="${esc(z.zid)}"><b>${m.get(z.zid) || 0}</b><span>${esc(z.nombre)}${otrosRep(z) ? " · " + esc(otrosRep(z)) : ""}</span><small class="zemp">${desgloseEmp(e.get(z.zid))}</small>${seTxt(se.m.get(z.zid))}</button>`;
  const total = [...m.values()].reduce((a, n) => a + n, 0) + sin;
  const abierto = typeof prefs.desZonasAbierto === "boolean" ? prefs.desZonasAbierto : !matchMedia("(max-width: 599px)").matches;
  box.innerHTML = `<details class="plegable"${abierto ? " open" : ""}><summary><h3>En bodega por zona</h3><span class="hint">${total} paquete(s)${nSe ? ` · <b class="zseTot">${nSe} sin escanear</b>` : ""}</span></summary><div class="zgrid">${suyas.map(celda).join("")}${otras.map(celda).join("")}<button type="button" class="zcell sin" data-zid=""><b>${sin}</b><span>Sin zona</span><small class="zemp">${desgloseEmp(e.get(""))}</small>${seTxt(se.sin)}</button></div></details>`;
  box.querySelector("details").ontoggle = ev => { prefs.desZonasAbierto = ev.target.open; savePrefs(); };
  box.querySelectorAll("button").forEach(b => b.onclick = () => listaZona(b.dataset.zid, p => p.estado === "BODEGA"));
}
function listaZona(zid, filtro){
  const z = zid ? ZONAS.get(zid) : null;
  const items = paquetes(p => filtro(p) && ((zonaDe(p) || {}).zid || "") === zid).sort((a, b) => (a.cl ?? 0) - (b.cl ?? 0) || (a.kr ?? 0) - (b.kr ?? 0) || a.guia.localeCompare(b.guia));
  mostrarListado((z ? z.nombre : "Sin zona") + ` (${items.length})`, (z ? `<p class="hint">${esc(rangoTxt(z))}${z.rid ? " · " + esc(repNombre(z.rid)) : ""}</p>` : `<p class="hint">Toca un paquete para ver su recorrido, ponerle ubicación o quitarlo si se cargó por error.</p>`) +
    (items.length ? conteoEmp(items).map(([emp, n]) => `<h3 class="grpEmp em-${esc((emp || "x").toLowerCase())}">${esc(emp || "Sin empresa")} · ${n}</h3><ul class="lista">${items.filter(p => (p.emp || "") === emp).map(p => liPaq(p, ubicTxt(p) + (sinEscanear(p) ? " · <b>sin escanear</b>" : ""))).join("")}</ul>`).join("") : "<ul class='lista'><li class='vacio'>Ninguno.</li></ul>"));
}
const ubicTxt = p => p.zonaAuto ? "Sin datos · zona del repartidor al despachar" : p.zidManual ? "Zona elegida a mano" : p.cl != null || p.kr != null ? `Calle ${txtVia(p.cl) || "?"} · Carrera ${txtViaKr(p.kr) || "?"}` : "Sin ubicación";

/* ---- Administrar zonas (solo administrador; el servidor también lo exige) ---- */
function pintarZonasAdmin(){
  const todos = [...ZONAS.values()].sort((a, b) => (b.activa - a.activa) || a.nombre.localeCompare(b.nombre, "es", {numeric:true}));
  const admin = USER.admin, {m} = conteoZonas(p => p.estado === "BODEGA" || p.estado === "RUTA");
  $("znNota").textContent = (admin ? "Cada zona es un rango de calles y de carreras (desde–hasta). Deja vacío un eje si no lo limita. Si dos zonas se cruzan, en el cruce gana la primera por nombre: llámalas Z1, Z2…" : "Solo un administrador crea o cambia zonas.");
  $("znAdd").hidden = !admin;
  $("znList").innerHTML = todos.length ? "" : `<p class="hint">Aún no hay zonas.</p>`;
  todos.forEach(z => {
    const row = document.createElement("div"); row.className = "urow" + (z.activa ? "" : " inactivo");
    row.innerHTML = `<div><span class="zdot" style="--zc:${esc(z.color)}"></span><b></b><div class="hint" style="margin:0"></div></div>`;
    row.querySelector("b").textContent = z.nombre;
    row.querySelector(".hint").textContent = rangoTxt(z) + (z.rid ? " · " + repNombre(z.rid) : "") + ` · ${m.get(z.zid) || 0} en bodega o ruta` + (z.activa ? "" : " · Inactiva");
    if(admin){
      const acts = document.createElement("div"); acts.className = "row";
      const be = document.createElement("button"); be.type = "button"; be.className = "small"; be.textContent = "Editar"; be.onclick = () => editarZona(z);
      const ba = document.createElement("button"); ba.type = "button"; ba.className = "small" + (z.activa ? " danger" : ""); ba.textContent = z.activa ? "Desactivar" : "Activar";
      ba.onclick = () => { registrar("ZONA", null, {...datosZona(z), activa: !z.activa}); pintarZonasAdmin(); pintarTodo(); };
      acts.append(be, ba); row.appendChild(acts);
    }
    $("znList").appendChild(row);
  });
}
const datosZona = z => ({zid: z.zid, nombre: z.nombre, color: z.color, cl: z.cl, kr: z.kr, rid: z.rid || "", activa: z.activa});
async function editarZona(z){
  const nueva = !z, usados = new Set([...ZONAS.values()].map(x => x.color));
  z = z || {zid: "z" + uuid().slice(0, 8), nombre: "Z" + (ZONAS.size + 1) + " ", color: (COLORES_ZONA.find(([c]) => !usados.has(c)) || COLORES_ZONA[0])[0], cl:[null, null], kr:[null, null], rid: "", activa: true};
  const v = await pedir({title: nueva ? "Nueva zona" : "Editar " + z.nombre, msg:"Rango de la zona: «desde» y «hasta». Ej.: Calle 132 a 145 y Carrera 104 a 130. Sur: 10S o 10 Sur · Este: 5 Este.",
    fields:[{id:"n", label:"Nombre (ej. Z1 Tibabuyes)", type:"text", value:z.nombre.trim(), max:30},
      {id:"cd", label:"Calle desde", type:"text", value:txtVia(z.cl[0]), max:8, ph:"vacío = sin límite"}, {id:"ch", label:"Calle hasta", type:"text", value:txtVia(z.cl[1]), max:8, ph:"vacío = sin límite"},
      {id:"kd", label:"Carrera desde", type:"text", value:txtViaKr(z.kr[0]), max:8, ph:"vacío = sin límite"}, {id:"kh", label:"Carrera hasta", type:"text", value:txtViaKr(z.kr[1]), max:8, ph:"vacío = sin límite"},
      {id:"c", label:"Color", type:"select", options:COLORES_ZONA, value:z.color},
      {id:"r", label:"Repartidor habitual (opcional; las zonas de cada repartidor también se marcan en Despachar)", type:"select", options:[["", "—"], ...repsActivos().map(r => [r.rid, r.nombre])], value:z.rid || ""}],
    yes:"Guardar", check: v => {
      const nom = v.n.trim().replace(/\s+/g, " ");
      if(!nom) return "Escribe el nombre.";
      if([...ZONAS.values()].some(x => x.zid !== z.zid && x.nombre.toLowerCase() === nom.toLowerCase())) return "Ya hay una zona con ese nombre.";
      const nums = [v.cd, v.ch, v.kd, v.kh].map(numVia);
      if(nums.some(Number.isNaN)) return "Los límites son números de vía (ej. 132, 145B, 10S).";
      if(nums.every(n => n == null)) return "Pon al menos un límite de calle o de carrera.";
      return "";
    }});
  if(!v) return;
  const n = numVia;
  const d = {zid: z.zid, nombre: v.n.trim().replace(/\s+/g, " "), color: v.c, cl:[n(v.cd), n(v.ch)], kr:[n(v.kd), n(v.kh)], rid: v.r, activa: z.activa};
  const cruces = zonasActivas().filter(x => x.zid !== d.zid).map(x => [x, cruce(d, x)]).filter(([, c]) => c);
  if(cruces.length && !await confirmar("La zona se cruza con otras", cruces.map(([x, c]) => `${x.nombre}: ${c}`).join("\n") + "\nEn el cruce gana la primera por nombre.", "Guardar igual")) return;
  registrar("ZONA", null, d);
  pintarZonasAdmin(); pintarTodo();
}
$("btnZonas").onclick = () => { pintarZonasAdmin(); $("dlgZonas").showModal(); };
$("znAdd").onclick = () => editarZona(null);

/* ---- Despachar: «Zonas de <repartidor>» (se marcan o desmarcan con un toque; quedan hasta que se cambien) ---- */
function pintarZonasRep(r){
  const box = $("desZonasRep"); if(!box) return;
  const zs = zonasActivas();
  if(!r){ box.innerHTML = ""; return; }
  if(!zs.length){ box.innerHTML = `<p class="hint">Para asignarle zonas, créalas primero en ☰ → Zonas.</p>`; return; }
  const mias = new Set(zonasDeRep(r.rid).map(z => z.zid));
  const enBod = conteoZonas(p => p.estado === "BODEGA").m;   // v2.76: cuántos hay en bodega de cada zona, en el mismo botón
  const zAnt = box.querySelector(".zsel.zMias"), scrollAnt = zAnt && zAnt.dataset.rid === r.rid && zAnt.classList.contains("conSel") && mias.size && zAnt.dataset.ubicada === "1" ? zAnt.scrollLeft : null;
  box.innerHTML = `<h3>Zonas de ${esc(r.nombre)}</h3><p class="${mias.size ? "hint" : "uerr pideZona"}" style="margin:0">${mias.size ? "Toca para quitar o agregar. Al escanear se avisa si un paquete es de otra zona." : "Obligatorio: toca la zona (o las zonas) que va a llevar. Después podrás escanear."}</p>
    <div class="zsel zMias${mias.size ? " conSel" : ""}" data-rid="${esc(r.rid)}" role="group" aria-label="Zonas de ${esc(r.nombre)}">${zs.map(z => {
      const otros = repsDeZona(z.zid).filter(x => x.rid !== r.rid).map(x => x.nombre);
      return `<button type="button" style="--zc:${esc(z.color || "#455a64")}" data-zid="${esc(z.zid)}" aria-pressed="${mias.has(z.zid)}">${esc(z.nombre)}${otros.length ? `<small> · ${esc(otros.join(", "))}</small>` : ""}<small class="zcnt" title="Paquetes de esta zona que están en la bodega">${enBod.get(z.zid) || 0} en bodega</small></button>`;
    }).join("")}</div>` + (mias.size > 1 && !(salidaActual(r.rid) || {}).zid ? (() => { const zs2 = zonasDeRep(r.rid), sel = zonaSinDatosDe(r.rid);
      return `<p class="hint" style="margin:8px 0 0">Paquetes sin datos (sin calle ni carrera) van a la zona: <small>(si no eliges, quedan «Sin zona»)</small></p>
    <div class="zsel" id="desZonaSin" role="group" aria-label="Zona de los paquetes sin datos">${zs2.map(z => `<button type="button" style="--zc:${esc(z.color || "#455a64")}" data-zsin="${esc(z.zid)}" aria-pressed="${sel && sel.zid === z.zid}">${esc(z.nombre)}</button>`).join("")}</div>`; })() : "");
  filaDeslizable(box.querySelector(".zsel.zMias"), scrollAnt);
  box.querySelectorAll("button[data-zid]").forEach(b => b.onclick = async () => {
    const ids = new Set(zonasDeRep(r.rid).map(z => z.zid)), zid = b.dataset.zid, agregada = !ids.has(zid);
    agregada ? ids.add(zid) : ids.delete(zid);
    registrar("REP_ZONAS", null, {rid: r.rid, zids: [...ids]});
    pintarTodo();
    await zonaSalidaTrasCambio(r, zid, agregada);   // v2.75: la salida actual sigue a la zona nueva (05-despacho.js)
  });
  box.querySelectorAll("button[data-zsin]").forEach(b => b.onclick = () => {
    const ya = (prefs.zonaSin || {})[r.rid] === b.dataset.zsin;   // tocar la elegida la quita
    prefs.zonaSin = {...(prefs.zonaSin || {}), [r.rid]: ya ? "" : b.dataset.zsin}; savePrefs(); pintarZonasRep(r);
  });
}
/* v2.54: zona que toma un paquete sin datos al despacharlo: la del repartidor (si tiene varias, la elegida en
   Despachar → «Paquetes sin datos van a la zona»; por defecto la primera). Es preferencia de este celular. */
function zonaSinDatosDe(rid){
  const mias = zonasDeRep(rid); if(!mias.length) return null;
  if(mias.length === 1) return mias[0];
  // v2.56: con varias zonas ya no se adivina (antes caían todos en la primera e inflaban su subtotal): solo si se eligió.
  const zid = (prefs.zonaSin || {})[rid];
  return mias.find(z => z.zid === zid) || null;
}
// Evento UBICACION {zid, auto} si el paquete no tiene calle/carrera ni zona propia (o la tenía puesta por otro despacho).
function zonaAlDespachar(g, rid){
  const p = paq(g); if(!p || !zonasActivas().length || (tieneUbic(p) && !p.zonaAuto)) return null;
  const z = zonaSinDatosDe(rid);
  if(!z) return p.zonaAuto ? registrar("UBICACION", g, {cl: null, kr: null}) : null;   // traía la zona de otro repartidor: queda «Sin zona»
  if(p.zonaAuto && p.zidManual === z.zid) return null;
  return registrar("UBICACION", g, {zid: z.zid, auto: true});
}
