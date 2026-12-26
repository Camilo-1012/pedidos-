/* v3.12: la ruta en Excel y en papel.
   1) «Abrir ruta en Excel»: las paradas pendientes en el orden de la app (mismo orden y números de la lista).
   2) El repartidor la reorganiza en Excel o Google Sheets: moviendo filas o cambiando los números de «Orden»
      (se pueden usar decimales: 3,5 va entre la 3 y la 4).
   3) «Subir ruta desde Excel»: vista previa con los números nuevos y, al confirmar, el orden se aplica con
      aplicarOrdenManual (el mismo del «Orden manual» de v2.69): misma dirección junta, entregadas fijas, con la ruta
      en curso las pendientes se numeran seguido. No llama a optimize: la app no la vuelve a ordenar sola.
   4) «Imprimir ruta»: hoja con casillas ✓ (imprimir o guardar en PDF).
   Cómo se sabe qué hizo el repartidor en el Excel: la columna «Clave (no tocar)» lleva «puesto.id» del momento de
   exportar. Si algún «Orden» ya no es su puesto original, manda la columna «Orden»; si no, manda el orden de las filas.
   Ley 1581: el archivo y la hoja impresa NO llevan nombre, teléfono ni notas del cliente (el archivo sale del celular).
   Solo cambia el orden de este celular: nada nuevo se sincroniza ni se guarda en Supabase. Funciona sin señal. */
"use strict";
const RX_COLS = ["Orden", "Parada", "Dirección", "Torre / apto", "Barrio", "Zona", "Guías", "Paq.", "Empresa", "Estado", "Clave (no tocar)"];
const RX_ANCHOS = [8, 8, 34, 22, 16, 12, 24, 6, 10, 14, 18];
const RX_SIN_DIR = "Sin dirección (complétala en la app)";
let rxPrevia = null;   // {ids, nombre} de la vista previa abierta

// Las que se van a entregar, en el orden de la lista (sin entregadas, devoluciones ni ejemplos).
function rxParadas(){ return state.stops.filter(s=>s.status !== "done" && !s.example && !esDevol(s)); }
function rxHoy(){ const d = new Date(), p = x=>String(x).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`; }
function rxDir(s){ return sinDirBod(s) ? RX_SIN_DIR : (s.label || s.addr || ""); }
function rxApto(s){ const u = (s.unit || "").trim(); return u || (s.type && s.type !== "casa" ? unitText(s) : ""); }
function rxEmp(s){ return [...new Set(guias(s).map(empDeGuia).filter(Boolean))].join(", "); }
function rxEstado(s){ return s.status === "fail" ? "No estaba (reintento)" : "Pendiente"; }

/* ============ 1) Exportar ============ */
function rxHoja(lista){
  const paq = lista.reduce((a, s)=>a + (s.qty || 1), 0);
  const cuerpo = lista.map((s, i)=>[xlC.centro(i + 1), xlC.centro(stopNum(s)), rxDir(s), rxApto(s), s.barrio || "", s.zone || "",
    guias(s).join(" "), s.qty || 1, rxEmp(s), rxEstado(s), `${i + 1}.${s.id}`]);
  return xlHojaPro("Ruta", `Ruta de entregas · ${rxHoy()}`, [
    `${lista.length} parada(s) · ${paq} paquete(s) · en el orden de la app (Orden 1 = la primera)`,
    "Para reorganizar: mueve las filas o cambia los números de «Orden» (puedes usar decimales: 3,5 va entre la 3 y la 4).",
    "No borres la columna «Clave». Luego, en la app: Ruta → «Subir ruta desde Excel». Solo se toma el orden: los demás cambios no se aplican."
  ], RX_COLS, cuerpo, null, RX_ANCHOS);
}
async function rxExportar(){
  const lista = rxParadas();
  if(!lista.length){ toast("No hay paradas pendientes para abrir en Excel."); return; }
  const nombre = `ruta-${rxHoy()}.xlsx`, blob = xlsxBlob([rxHoja(lista)]);
  const aviso = `${lista.length} parada(s). Ábrelo en Excel o Google Sheets, reorganízalo y súbelo con «Subir ruta desde Excel».`;
  // En el celular: menú Compartir (Excel, Sheets, WhatsApp…). Si no se puede, se descarga.
  try{
    const f = new File([blob], nombre, {type: blob.type});
    if(navigator.canShare && navigator.canShare({files: [f]})){
      await navigator.share({files: [f], title: "Ruta para organizar"});
      toast(aviso); return;
    }
  }catch(e){ if(e && e.name === "AbortError") return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href), 4000);
  toast(aviso);
}

/* ============ 2) Leer el archivo reorganizado ============ */
const rxNorm = t=>String(t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
function rxNumero(t){
  const v = String(t ?? "").trim().replace(/\s/g, "").replace(",", ".");
  return v === "" || !/^-?\d+(\.\d+)?$/.test(v) ? NaN : Number(v);
}
// filas (de leerTabla) → {ids, modo, avisos…} o {error}
function rxInterpretar(filas){
  const cabI = filas.findIndex(f=>f.some(c=>rxNorm(c).startsWith("clave")) || (f.some(c=>rxNorm(c) === "orden") && f.some(c=>rxNorm(c).startsWith("guia"))));
  if(cabI < 0) return {error: "El archivo no tiene las columnas de la ruta («Orden», «Guías», «Clave»). Usa el archivo que sale de «Abrir ruta en Excel»."};
  const cab = filas[cabI].map(rxNorm), col = f=>cab.findIndex(f);
  const cO = col(c=>c === "orden"), cC = col(c=>c.startsWith("clave")), cG = col(c=>c.startsWith("guia")), cD = col(c=>c.startsWith("direccion"));
  const porId = new Map(state.stops.map(s=>[s.id, s]));
  const porGuia = new Map();
  for(const s of state.stops) if(s.status !== "done" && !s.example) for(const g of guias(s)) porGuia.set(gNorm(g), s);
  const leidas = [], vistos = new Set(), desconocidas = [], entregadas = [], repetidas = [], devol = [];
  filas.slice(cabI + 1).forEach((f, k)=>{
    if(!f.some(c=>String(c ?? "").trim())) return;   // fila vacía
    const clave = cC >= 0 ? String(f[cC] ?? "").trim() : "", m = clave.match(/^(\d+)\.(.+)$/);
    let s = m ? porId.get(m[2]) : null;
    if(!s && cG >= 0) for(const g of String(f[cG] ?? "").split(/[,\s]+/).filter(Boolean)){ s = porGuia.get(gNorm(g)); if(s) break; }
    const txt = (cD >= 0 && String(f[cD] ?? "").trim()) || (cG >= 0 && String(f[cG] ?? "").trim()) || `fila ${cabI + k + 2}`;
    if(!s){ desconocidas.push(txt); return; }
    if(s.status === "done"){ entregadas.push(txt); return; }
    if(esDevol(s)){ devol.push(txt); return; }
    if(vistos.has(s)){ repetidas.push(txt); return; }
    vistos.add(s);
    leidas.push({s, fila: k, pos: m && porId.get(m[2]) === s ? Number(m[1]) : null, orden: cO >= 0 ? rxNumero(f[cO]) : NaN});
  });
  if(!leidas.length) return {error: "No reconocí ninguna parada de tu ruta actual en este archivo. ¿Es el de hoy y de este celular?" +
    (entregadas.length ? ` (${entregadas.length} ya están entregadas.)` : "")};
  // ¿Cambió números en «Orden» o movió filas?
  const conPos = leidas.filter(x=>x.pos != null);
  const editoOrden = conPos.some(x=>Number.isFinite(x.orden) && x.orden !== x.pos) || (!conPos.length && cO >= 0 && leidas.some(x=>Number.isFinite(x.orden)));
  const movioFilas = conPos.some((x, i)=>i > 0 && x.pos < conPos[i - 1].pos);
  const sinOrden = editoOrden ? leidas.filter(x=>!Number.isFinite(x.orden)) : [];
  const orden = editoOrden
    ? leidas.slice().sort((a, b)=>((Number.isFinite(a.orden) ? a.orden : Infinity) - (Number.isFinite(b.orden) ? b.orden : Infinity)) || a.fila - b.fila)
    : leidas;
  const enArchivo = new Set(leidas.map(x=>x.s));
  const faltan = rxParadas().filter(s=>!enArchivo.has(s));
  return {ids: orden.map(x=>x.s.id), modo: editoOrden ? "orden" : "filas", movioFilas: editoOrden && movioFilas,
    desconocidas, entregadas, repetidas, devol, sinOrden: sinOrden.map(x=>rxDir(x.s)), faltan};
}
// Aplica el orden sobre una copia y devuelve las pendientes con su número nuevo; deja la ruta como estaba.
function rxSimular(ids){
  const copia = state.stops.slice(), nums = new Map(state.stops.map(s=>[s, s.num])), om = state.ordenManual;
  const antes = rxParadas();
  try{
    if(!aplicarOrdenManual(ids)) return null;
    numerar();
    return rxParadas().map((s, i)=>({s, num: s.num, antes: nums.get(s), mueve: antes[i] !== s}));
  } finally {
    state.stops = copia; for(const [s, n] of nums) s.num = n; state.ordenManual = om;
  }
}

/* ============ 3) Vista previa y aplicar ============ */
function rxLista(titulo, arr){
  if(!arr.length) return "";
  const vs = arr.slice(0, 4).map(esc).join(" · ") + (arr.length > 4 ? ` · y ${arr.length - 4} más` : "");
  return `<li>${titulo} (${arr.length}): <span class="rxDet">${vs}</span></li>`;
}
function rxMostrar(r, nombre){
  const body = $("rxBody"); rxPrevia = null; $("rxOk").hidden = false; $("rxOk").disabled = true;
  if(r.error){
    body.innerHTML = `<p class="rxErr" role="alert">${esc(r.error)}</p>`; $("rxOk").hidden = true;
    $("dlgRutaXls").showModal(); return;
  }
  const sim = rxSimular(r.ids);
  if(!sim){ body.innerHTML = `<p class="rxErr" role="alert">No hay paradas pendientes para ordenar.</p>`; $("rxOk").hidden = true; $("dlgRutaXls").showModal(); return; }
  const mueven = sim.filter(x=>x.mueve).length;
  // Pedidos de la misma dirección que en el archivo quedaron separados: la app los deja juntos (regla fija).
  const posArch = new Map(r.ids.map((id, i)=>[id, i]));
  let juntadas = 0; const vistas = new Set();
  for(const id of r.ids){
    const s = state.stops.find(x=>x.id === id); if(!s || vistas.has(stopKey(s))) continue; vistas.add(stopKey(s));
    const ps = grupoMover(s).map(g=>posArch.get(g.id)).filter(p=>p != null).sort((a, b)=>a - b);
    if(ps.length > 1 && ps[ps.length - 1] - ps[0] !== ps.length - 1) juntadas += ps.length;
  }
  const avisos = [
    rxLista("Siguen después, en su lugar actual, porque no estaban en el archivo (llegaron después o se borró la fila)", r.faltan.map(rxDir)),
    rxLista("Sin número en «Orden»: van al final del archivo", r.sinOrden),
    rxLista("No son de tu ruta actual: no se tienen en cuenta", r.desconocidas),
    rxLista("Ya entregadas: no se mueven", r.entregadas),
    rxLista("Devoluciones: no se mueven", r.devol),
    rxLista("Repetidas en el archivo: se tomó la primera", r.repetidas),
    juntadas ? `<li>${juntadas} pedidos de la misma dirección estaban separados en el archivo: quedan juntos (en el lugar del primero).</li>` : "",
    r.movioFilas ? `<li>También moviste filas: se tomó la columna «Orden».</li>` : ""
  ].filter(Boolean).join("");
  const modo = r.modo === "orden" ? "los números de la columna «Orden»" : "el orden de las filas";
  const nums = sim.map(x=>x.num).filter(Boolean);
  body.innerHTML = `<p class="rxRes"><b>${sim.length} parada(s)</b> · numeradas ${Math.min(...nums)} a ${Math.max(...nums)} · se tomó ${modo}.<br>
    ${mueven ? `<b>${mueven}</b> cambian de puesto.` : "El archivo tiene el mismo orden que la app: no hay nada que cambiar."}</p>
    ${avisos ? `<ul class="rxAvisos">${avisos}</ul>` : ""}
    <p class="hint rxNota">Solo se toma el orden: direcciones u otros datos cambiados en el Excel no se aplican.</p>
    <ol class="rxLista">${sim.map(x=>`<li class="${x.mueve ? "rxMov" : ""}"><b class="rxN">${x.num || ""}</b><span class="rxDir">${esc(rxDir(x.s))}${rxApto(x.s) ? ` <span class="rxApto">· ${esc(rxApto(x.s))}</span>` : ""}</span>${x.mueve && x.antes && x.antes !== x.num ? `<span class="rxAntes">antes ${x.antes}</span>` : ""}</li>`).join("")}</ol>`;
  rxPrevia = {ids: r.ids, nombre};
  $("rxOk").disabled = !mueven;
  $("dlgRutaXls").showModal();
}
function rxAplicar(){
  const p = rxPrevia; rxPrevia = null; $("dlgRutaXls").close();
  if(!p) return;
  if(!aplicarOrdenManual(p.ids)){ toast("No hay paradas pendientes para ordenar."); return; }
  // Las paradas del archivo quedan como «ya ordenadas»: lo automático (pedido nuevo, señal, GPS) solo inserta las
  // nuevas y respeta este orden, y el aviso «sin ordenar» no las cuenta. Sin esto, si nunca se tocó «Ordenar ruta»,
  // el primer reacomodo automático reordenaba toda la ruta. Las que no venían en el archivo siguen como nuevas.
  const prev = state.suggestedIds || [], ya = new Set(prev), vivas = new Set(state.stops.map(s=>s.id));
  state.suggestedIds = [...prev, ...p.ids.filter(id=>!ya.has(id) && vivas.has(id))];
  if(typeof ordenPropio === "function") ordenPropio();   // v3.14: también a los otros equipos
  save(); render();
  const nums = rxParadas().map(s=>s.num).filter(Boolean);
  toast(`Ruta tomada del Excel: paradas ${Math.min(...nums)} a ${Math.max(...nums)} en tu orden. La app no la vuelve a ordenar sola.`);
}
async function rxSubir(archivo){
  if(!archivo) return;
  let filas;
  try{ filas = await leerTabla(archivo); }
  catch(e){ rxMostrar({error: "No se pudo leer el archivo: " + (e && e.message || e) + "."}, archivo.name); return; }
  rxMostrar(rxInterpretar(filas), archivo.name);
}

/* ============ 4) Imprimir ============ */
function rxImprimir(){
  const lista = rxParadas();
  if(!lista.length){ toast("No hay paradas pendientes para imprimir."); return; }
  const paq = lista.reduce((a, s)=>a + (s.qty || 1), 0), d = new Date();
  const hora = d.toLocaleString("es-CO", {day: "2-digit", month: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit"});
  $("impRuta").innerHTML = `<div class="irHead"><div><b class="irMarca">${MARCA.nombre}</b><h1>Ruta de entregas</h1><p>${esc(rxHoy())} · ${lista.length} parada(s) · ${paq} paquete(s)</p></div><p class="irHora">Impresa ${esc(hora)}</p></div>
    <table class="irTb"><thead><tr><th class="irOk">✓</th><th>N.º</th><th>Dirección</th><th>Torre / apto</th><th>Barrio</th><th>Guías</th><th>Paq.</th></tr></thead>
    <tbody>${lista.map(s=>`<tr><td class="irOk"><span class="irCaja"></span></td><td class="irN">${stopNum(s)}</td><td>${esc(rxDir(s))}${s.status === "fail" ? ' <i>(no estaba)</i>' : ""}</td><td>${esc(rxApto(s))}</td><td>${esc(s.barrio || "")}</td><td class="irG">${esc(guias(s).join(" "))}</td><td class="irN">${s.qty || 1}</td></tr>`).join("")}</tbody></table>
    <p class="irPie">Sin datos del cliente (Ley 1581): nombre y teléfono están en la app.</p>`;
  document.body.classList.add("imprimiendoRuta");
  const fin = ()=>{ document.body.classList.remove("imprimiendoRuta"); window.removeEventListener("afterprint", fin); };
  window.addEventListener("afterprint", fin);
  try{ window.print(); }catch(e){ fin(); }
  setTimeout(fin, 60000);   // por si el navegador no avisa «afterprint»
}

/* ============ Botones ============ */
$("btnRutaXls").onclick = ()=>rxExportar();
$("btnRutaXlsSubir").onclick = ()=>{ $("rxFile").value = ""; $("rxFile").click(); };
$("rxFile").addEventListener("change", e=>rxSubir(e.target.files && e.target.files[0]));
$("btnRutaImp").onclick = ()=>rxImprimir();
$("rxNo").onclick = ()=>{ rxPrevia = null; $("dlgRutaXls").close(); };
$("rxOk").onclick = ()=>rxAplicar();
