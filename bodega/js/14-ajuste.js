/* v2.88: «Poner en 0» la bodega (ajuste de inventario).
   Para un mal cargue, un despacho mal hecho o cualquier descuadre: los paquetes que figuran en la bodega (nuevos y/o
   devueltos) se sacan de la cuenta de una vez. Se elige qué (todo, solo nuevos o solo devueltos, por empresa o por
   cargue), se desmarca lo que se deja y se confirma escribiendo CERO. Solo el administrador.
   Cada paquete recibe un FALTANTE {aj: número de ajuste, motivo} sin repartidor: queda «Puesto en 0», no cuenta en
   bodega, zonas, planillas ni pagos, y no le llega a nadie. Nada se borra: el ajuste tiene número (AJ-…), quién y
   cuándo, y se puede deshacer (ANULAR de esos FALTANTE: cada paquete vuelve a como estaba). Si un paquete puesto en 0
   aparece, se recibe otra vez en «Recibir» (la app pregunta «¿Volver a ingresarla?»).
   Usa tipos que ya existen (FALTANTE, ANULAR): no cambia Supabase; se sincroniza como cualquier lectura. */
"use strict";
const AJ_MOTIVOS = ["Mal cargue", "Mal despacho", "Conteo físico", "Otro"];
const AJ_DIAS = 30;
function numAjuste(){
  const a = new Date(), ini = String(USER.name || "U").split(/\s+/).map(w => w[0] || "").join("").slice(0, 3).toUpperCase();
  return `AJ-${String(a.getFullYear()).slice(2)}${pad2(a.getMonth()+1)}${pad2(a.getDate())}-${pad2(a.getHours())}${pad2(a.getMinutes())}-${ini}`;
}
// Evento FALTANTE de un ajuste (sin anular) que deja hoy al paquete puesto en 0, o null.
function ajusteDe(p){
  if(!p || p.estado !== "FALTANTE") return null;
  const e = p.evs.filter(x => x.tipo === "FALTANTE").pop();
  return e && e.d && e.d.aj ? e : null;
}
function filtroAjuste(f){
  return p => p.estado === "BODEGA" && (f.que === "todo" || (f.que === "dev") === !!p.esDev)
    && (!f.emp || (p.emp || "") === f.emp) && (!f.lid || (p.recLote || p.espLote) === f.lid);
}
$("btnAjuste").hidden = !USER.admin;
$("btnAjuste").onclick = async () => { if(await asegurarNube("poner en 0 la bodega")){ pintarTodo(); abrirAjuste(); } };
function abrirAjuste(){
  if(!USER.admin){ toast("Solo el administrador puede poner la bodega en 0."); return; }
  const enBod = paquetes(p => p.estado === "BODEGA");
  const emps = [...new Set(enBod.map(p => p.emp || ""))].sort();
  const lids = [...new Set(enBod.map(p => p.recLote || p.espLote).filter(Boolean))]
    .map(lid => LOTES.get(lid)).filter(Boolean).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const op = (v, t) => `<option value="${esc(v)}">${esc(t)}</option>`;
  const otros = cargandoAhora();
  mostrarListado("Poner en 0 la bodega",
    `<p class="hint">Saca de la bodega los paquetes que elijas (por un mal cargue, un mal despacho o un conteo que no cuadra). No se borra nada: queda un ajuste con número, tu nombre y la hora, y se puede <b>deshacer</b>. Lo que está en ruta o entregado no se toca.</p>
     ${otros.length ? `<p class="uerr" id="ajOtros">Ojo: ${esc(otros.map(o => `${o.por} le está cargando a ${repNombre(o.rid)}`).join(" · "))}. Espera a que termine para no descuadrar.</p>` : ""}
     <div class="hdFiltros">
       <label>Qué<select id="ajQue">${op("todo", "Todo lo de la bodega")}${op("nue", "Solo nuevos")}${op("dev", "Solo devueltos")}</select></label>
       <label>Empresa<select id="ajEmp">${op("", "Todas")}${emps.map(e => op(e, e || "Sin empresa")).join("")}</select></label>
       <label>Cargue<select id="ajLid">${op("", "Todos")}${lids.map(l => op(l.lid, `${l.nombre} · ${fechaHora(l.at)}`)).join("")}</select></label>
       <label>Motivo<select id="ajMot">${AJ_MOTIVOS.map(m => op(m, m)).join("")}</select></label>
     </div>
     <div class="row"><button type="button" class="small" id="ajTodos">Marcar todos</button><button type="button" class="small" id="ajNinguno">Desmarcar todos</button></div>
     <p class="hint" id="ajN" role="status"></p>
     <ul class="lista" id="ajLista"></ul>`,
    [["Ajustes anteriores", () => verAjustes()], ["Cancelar", () => $("dlgLista").close()], ["Poner en 0", () => confirmarAjuste(), "danger"]]);
  const btn = [...$("ltActs").children].pop(); btn.id = "ajOk";
  const chks = () => [...$("ltBody").querySelectorAll("input[data-aj]")];
  const cuenta = () => {
    const n = chks().filter(c => c.checked).length, tot = chks().length;
    $("ajN").textContent = tot ? `${n} de ${tot} marcado(s)` : "No hay paquetes en la bodega con esos filtros.";
    btn.textContent = `Poner en 0 (${n})`; btn.disabled = !n;
  };
  const pintar = () => {
    const f = {que: $("ajQue").value, emp: $("ajEmp").value, lid: $("ajLid").value};
    const ps = paquetes(filtroAjuste(f)).sort((a, b) => String(b.devAt || b.recibido || "").localeCompare(String(a.devAt || a.recibido || "")));
    $("ajLista").innerHTML = ps.map(p => `<li class="paq"><label class="chk"><input type="checkbox" data-aj="${esc(p.guia)}" checked> <span><b>${esc(p.guia)}</b> ${p.emp ? `<span class="chip">${esc(p.emp)}</span>` : ""}${p.esDev ? ` <span class="chip warn">Devuelto</span>` : ""}<span class="hint"> · ${esc(p.esDev ? "devuelto " + fechaHora(p.devAt) : p.recibido ? "recibido " + fechaHora(p.recibido) : "en bodega")}${(LOTES.get(p.recLote || p.espLote) || {}).nombre ? " · " + esc(LOTES.get(p.recLote || p.espLote).nombre) : ""}</span></span></label></li>`).join("");
    chks().forEach(c => c.onchange = cuenta);
    cuenta();
  };
  ["ajQue", "ajEmp", "ajLid"].forEach(id => $(id).onchange = pintar);
  $("ajTodos").onclick = () => { chks().forEach(c => c.checked = true); cuenta(); };
  $("ajNinguno").onclick = () => { chks().forEach(c => c.checked = false); cuenta(); };
  pintar();
  async function confirmarAjuste(){
    const gs = chks().filter(c => c.checked).map(c => c.dataset.aj);
    if(!gs.length) return;
    const motivo = $("ajMot").value;
    const v = await pedir({title: "Poner en 0", danger: true, yes: "Poner en 0",
      msg: `${gs.length} paquete(s) dejan de figurar en la bodega (motivo: ${motivo}). Queda registrado con tu nombre, sale un acta para imprimir y se puede deshacer en «Ajustes anteriores».\nEscribe CERO para confirmar.`,
      fields: [{id: "c", label: "Confirmación", type: "text", max: 10}],
      check: x => x.c.trim().toUpperCase() === "CERO" ? "" : "Escribe CERO."});
    if(!v) return;
    const aj = numAjuste();
    let n = 0;
    for(const g of gs){
      const p = paq(g); if(!p || p.estado !== "BODEGA") continue;   // cambió mientras tanto (otro celular)
      registrar("FALTANTE", g, {aj, motivo}); n++;
    }
    pintarTodo();
    toast(`Ajuste ${aj}: ${n} paquete(s) puestos en 0.`);
    verAjuste(aj);
  }
}
// Ajustes de los últimos 30 días (de lo que tiene este celular), el más reciente primero.
function ajustesHechos(){
  const m = new Map(), desde = new Date(Date.now() - AJ_DIAS * 864e5).toISOString();
  for(const p of PAQ.values()) for(const e of p.evs){
    if(e.tipo !== "FALTANTE" || !e.d || !e.d.aj || e.at < desde) continue;
    const o = m.get(e.d.aj) || {aj: e.d.aj, motivo: e.d.motivo || "", at: e.at, por: e.por || "", filas: []};
    o.filas.push({p, e}); if(e.at < o.at) o.at = e.at; m.set(e.d.aj, o);
  }
  return [...m.values()].sort((a, b) => b.at.localeCompare(a.at));
}
function verAjustes(){
  $("dlgLista").classList.remove("conPlanilla");
  const l = ajustesHechos();
  mostrarListado("Ajustes de bodega", l.length
    ? `<p class="hint">Cada «Poner en 0» con su número. Toca uno para ver sus paquetes o deshacerlo.</p><ul class="lista">${l.map(o => `<li class="paq" data-ajn="${esc(o.aj)}"><div><b>${esc(o.aj)}</b> <span class="chip">${esc(o.motivo)}</span></div><div class="hint">${o.filas.length} paquete(s) · ${esc(fechaHora(o.at))} · ${esc(o.por)}</div></li>`).join("")}</ul>`
    : `<p class="hint">Todavía no hay ajustes (o los que hay ya se deshicieron).</p>`,
    [["Historial para imprimir", () => historialAjustes(), "primary"], ["Cerrar", () => $("dlgLista").close()]]);
  $("ltBody").querySelectorAll("li[data-ajn]").forEach(li => li.onclick = () => verAjuste(li.dataset.ajn));
}
/* v2.99: acta del ajuste «Poner en 0», imprimible como las actas de devolución: para llevar el control en papel de lo
   que se sacó de la bodega (cuántos, de qué proveedor/cargue, empresa, zona) y firmarlo. Se vuelve a abrir desde
   «Ajustes anteriores». Las guías que después se volvieron a recibir siguen en el acta con su estado actual. */
function datosAj(aj){
  const o = ajustesHechos().find(x => x.aj === aj); if(!o) return null;
  const filas = o.filas.map(({p, e}) => {
    const i = p.evs.indexOf(e), antes = p.evs.slice(0, i).reverse().find(x => ["RECIBIDO", "DEVUELTO", "ASIGNADO"].includes(x.tipo));
    const l = LOTES.get(p.recLote || p.espLote), z = zonaDir(p) || zonaDe(p);
    return {p, e, guia: p.guia, emp: p.emp || "", prov: provDe(p), cargue: (l && l.nombre) || "", zona: z ? z.nombre : "",
      era: antes && antes.tipo === "DEVUELTO" ? "Devuelto" : "Nuevo", desde: antes ? antes.at : p.recibido, sigue: ajusteDe(p) === e,
      ahora: ajusteDe(p) === e ? "En 0" : (ESTADOS[p.estado] || p.estado)};
  }).sort((a, b) => a.prov.localeCompare(b.prov) || a.cargue.localeCompare(b.cargue) || a.guia.localeCompare(b.guia));
  const cuenta = k => { const m = new Map(); filas.forEach(f => m.set(f[k] || "—", (m.get(f[k] || "—") || 0) + 1)); return [...m].sort((a, b) => b[1] - a[1]); };
  return {aj, motivo: o.motivo, por: o.por, fecha: fechaHora(o.at), filas, n: filas.length, sigue: filas.filter(f => f.sigue).length,
    emp: conteoEmp(filas.map(f => f.p)), porProv: cuenta("prov"), porEra: cuenta("era"), gen: fechaHora(new Date().toISOString()), quien: USER.name};
}
const provCargue = f => f.cargue && f.prov && (f.cargue === f.prov || f.cargue.startsWith(f.prov + " ")) ? f.cargue : [f.prov, f.cargue].filter(Boolean).join(" · ");
function htmlAj(d){
  const conZona = d.filas.some(f => f.zona);
  const caja = (n, t, cls) => `<div class="plBox ${cls || ""}"><b>${n}</b><span>${esc(t)}</span></div>`;
  return `<div class="pl" id="planilla">
    <header class="plHead"><div><div class="plMarca">${marcaSvg()}</div><h1>Acta de ajuste · bodega en 0</h1></div>
      <div class="plNum"><span>N.º</span><b>${esc(d.aj)}</b><span>${esc(d.fecha)}</span></div></header>
    <section class="plInfo">
      <div><span>Motivo</span><b>${esc(d.motivo || "—")}</b></div>
      <div><span>Registró</span><b>${esc(d.por)}</b></div>
      <div><span>Fecha y hora</span><b>${esc(d.fecha)}</b></div>
      <div><span>Paquetes puestos en 0</span><b>${d.n}</b></div>
    </section>
    <section class="plRes">${caja(d.n, "paquetes en 0", "tot")}${d.emp.map(([e, n]) => caja(n, e || "Sin empresa", "em-" + (e || "x").toLowerCase())).join("")}</section>
    <p class="liqNota">Por proveedor: ${d.porProv.map(([k, n]) => `${esc(k)} ${n}`).join(" · ")} &nbsp;·&nbsp; ${d.porEra.map(([k, n]) => `${esc(k)}s ${n}`).join(" · ")}${d.sigue !== d.n ? ` &nbsp;·&nbsp; <b>${d.n - d.sigue} ya se volvieron a recibir o cambiaron</b>` : ""}</p>
    <table class="plTb"><thead><tr><th class="c">#</th><th>Guía</th><th>Empresa</th><th>Proveedor · cargue</th>${conZona ? "<th>Zona</th>" : ""}<th>Estaba</th><th>Ahora</th><th class="c">✓</th></tr></thead>
      <tbody>${d.filas.map((f, i) => `<tr><td class="c">${i + 1}</td><td class="g">${esc(f.guia)}</td><td>${esc(f.emp)}</td><td>${esc(provCargue(f))}</td>${conZona ? `<td>${esc(f.zona)}</td>` : ""}<td>${esc(f.era)}${f.desde ? `<br><small>${esc(fechaHora(f.desde))}</small>` : ""}</td><td>${esc(f.ahora)}</td><td class="c"><span class="plChk"></span></td></tr>`).join("") || `<tr><td colspan="${conZona ? 8 : 7}" class="plVacio">Sin paquetes.</td></tr>`}</tbody></table>
    <section class="plFirmas">
      <div><span>Registró (bodega)</span><div class="plLinea"></div><small>Nombre: ${esc(d.por)}</small><small>Firma</small></div>
      <div><span>Revisó / autorizó</span><div class="plLinea"></div><small>Nombre: ______________________</small><small>Firma</small></div>
    </section>
    <p class="plPie">Paquetes que figuraban en la bodega y se pusieron en 0 (dejan de contar en bodega, zonas, planillas y pagos). No se borra nada: el ajuste se puede deshacer en ☰ → Poner en 0 → Ajustes anteriores. Documento de control interno · generado ${esc(d.gen)} por ${esc(d.quien)}</p>
  </div>`;
}
const textoAj = d => `${MARCA.nombre} · Acta de ajuste (bodega en 0) ${d.aj}\nMotivo: ${d.motivo} · ${d.fecha} · registró ${d.por}\nPaquetes en 0: ${d.n}` +
  (d.emp.length ? ` (${d.emp.map(([e, n]) => (e || "Sin empresa") + " " + n).join(", ")})` : "") + "\nPor proveedor: " + d.porProv.map(([k, n]) => `${k} ${n}`).join(" · ") + "\n" +
  d.filas.map((f, i) => `${i + 1}. ${f.guia}${f.emp ? " · " + f.emp : ""}${f.prov ? " · " + f.prov : ""}${f.sigue ? "" : " · ahora " + f.ahora}`).join("\n");
function excelAj(d){
  descargarXlsx([{nombre: "Ajuste " + d.aj, anchos: [6, 22, 12, 18, 22, 16, 12, 18, 14], filas: [
    [{v: "Acta de ajuste · bodega en 0 " + d.aj, b: true}], ["Motivo", d.motivo], ["Registró", d.por], ["Fecha", d.fecha], ["Paquetes en 0", d.n], [],
    ["#", "Guía", "Empresa", "Proveedor", "Cargue", "Zona", "Estaba", "Desde", "Ahora"].map(v => ({v, b: true})),
    ...d.filas.map((f, i) => [i + 1, f.guia, f.emp, f.prov, f.cargue, f.zona, f.era, f.desde ? fechaHora(f.desde) : "", f.ahora]),
    [], [{v: "Total", b: true}, {v: d.n, b: true}], ...d.emp.map(([e, n]) => [e || "Sin empresa", n]), [], [{v: "Por proveedor", b: true}], ...d.porProv]}],
    `acta-ajuste-${nombreArchivo(d.aj, "ajuste")}.xlsx`);
}
async function compartirAj(d){
  const texto = textoAj(d);
  try{
    if(navigator.share){ await navigator.share({title: "Acta de ajuste " + d.aj, text: texto}); return; }
    window.open("https://wa.me/?text=" + encodeURIComponent(texto), "_blank", "noopener");
  }catch(e){ if(e && e.name === "AbortError") return; toast("No se pudo compartir: " + (e.message || e)); }
}
function verAjuste(aj){
  const d = datosAj(aj);
  if(!d){ verAjustes(); return; }
  mostrarListado("Ajuste " + aj, htmlAj(d),
    [["Imprimir / PDF", () => window.print(), "primary"],
     ["Compartir (WhatsApp)", () => compartirAj(d)],
     ["Copiar texto", async () => { try{ await navigator.clipboard.writeText(textoAj(d)); toast("Acta copiada."); }catch(e){ toast("No se pudo copiar."); } }],
     ["Excel", () => excelAj(d)],
     ["Ajustes anteriores", () => { $("dlgLista").classList.remove("conPlanilla"); verAjustes(); }],
     ["Deshacer ajuste", () => deshacerAjuste(aj), "danger"]]);
  const b = [...$("ltActs").children].pop(); b.id = "ajDeshacer"; b.disabled = !d.sigue;
  $("dlgLista").classList.add("conPlanilla");
  $("dlgLista").addEventListener("close", () => $("dlgLista").classList.remove("conPlanilla"), {once: true});
}
async function deshacerAjuste(aj){
  const o = ajustesHechos().find(x => x.aj === aj); if(!o) return;
  const sigue = o.filas.filter(({p, e}) => ajusteDe(p) === e);
  if(!sigue.length){ toast("No queda nada por deshacer en ese ajuste."); return; }
  if(!await confirmar("Deshacer ajuste", `${sigue.length} paquete(s) vuelven a la bodega como estaban antes del ajuste ${aj}.`, "Deshacer")) return;
  sigue.forEach(({p, e}) => registrar("ANULAR", p.guia, {ref: e.id, motivo: "Ajuste deshecho"}));
  pintarTodo();
  toast(`Ajuste ${aj} deshecho: ${sigue.length} paquete(s) de vuelta en la bodega.`);
  $("dlgLista").classList.remove("conPlanilla");
  verAjustes();
}

/* v3.00: historial de todo lo puesto en 0 (consolidado e imprimible). Rango de fechas; todos los ajustes del rango con
   sus guías, también los deshechos (marcados) para la auditoría. Sale de lo que tiene el celular; para lo que el
   celular ya purgó (más de ~30 días) se puede «Traer de la nube» (solo los movimientos FALTANTE/ANULAR del rango). */
const HA_NUBE = new Map();   // id → evento FALTANTE de ajuste traído de la nube (mientras la app esté abierta)
let HA_ANUL_NUBE = new Set();
function filasHistAj(desde, hasta){
  const evs = new Map();
  for(const e of EV.values()) if(e.tipo === "FALTANTE" && e.d && e.d.aj) evs.set(e.id, e);
  for(const [id, e] of HA_NUBE) if(!evs.has(id)) evs.set(id, e);
  const filas = [];
  for(const e of evs.values()){
    const dia = diaDe(e.at); if(dia < desde || dia > hasta) continue;
    const p = paq(e.guia), deshecho = anuladoEv(e.id) || HA_ANUL_NUBE.has(e.id);
    filas.push({guia: e.guia, aj: e.d.aj, motivo: e.d.motivo || "", at: e.at, por: e.por || "", deshecho,
      emp: (p && p.emp) || empresaPorGuia(e.guia) || "", prov: p ? provDe(p) : "",
      ahora: deshecho ? "Deshecho" : p ? (ajusteDe(p) === e || (p.estado === "FALTANTE") ? "En 0" : (ESTADOS[p.estado] || p.estado)) : "En 0"});
  }
  return filas.sort((a, b) => a.at.localeCompare(b.at) || a.guia.localeCompare(b.guia));
}
function datosHistAj(desde, hasta, conDeshechos){
  const todas = filasHistAj(desde, hasta), filas = conDeshechos ? todas : todas.filter(f => !f.deshecho);
  const aj = new Map();
  for(const f of todas){ const o = aj.get(f.aj) || {aj: f.aj, at: f.at, motivo: f.motivo, por: f.por, n: 0, en0: 0, desh: 0}; o.n++; if(f.deshecho) o.desh++; else if(f.ahora === "En 0") o.en0++; if(f.at < o.at) o.at = f.at; aj.set(f.aj, o); }
  const ajustes = [...aj.values()].filter(o => conDeshechos || o.n > o.desh).sort((a, b) => a.at.localeCompare(b.at));
  const vig = todas.filter(f => !f.deshecho);
  const cuenta = (l, k) => { const m = new Map(); l.forEach(f => m.set(f[k] || "—", (m.get(f[k] || "—") || 0) + 1)); return [...m].sort((a, b) => b[1] - a[1]); };
  return {desde, hasta, conDeshechos, filas, ajustes, total: vig.length, en0: vig.filter(f => f.ahora === "En 0").length, desh: todas.length - vig.length,
    porEmp: cuenta(vig, "emp"), porProv: cuenta(vig, "prov"), porMot: cuenta(vig, "motivo"), gen: fechaHora(new Date().toISOString()), quien: USER.name, nube: HA_NUBE.size > 0};
}
const periodoTxt = d => d.desde === d.hasta ? fechaLarga(d.desde) : `${fechaLarga(d.desde)} – ${fechaLarga(d.hasta)}`;
const fechaLarga = d => { const [y, m, dd] = d.split("-").map(Number); return `${dd} ${MESES[m - 1]} ${y}`; };
function htmlHistAj(d){
  const caja = (n, t, cls) => `<div class="plBox ${cls || ""}"><b>${n}</b><span>${esc(t)}</span></div>`;
  return `<div class="pl" id="planilla">
    <header class="plHead"><div><div class="plMarca">${marcaSvg()}</div><h1>Historial de puestos en 0</h1></div>
      <div class="plNum"><span>Periodo</span><b>${esc(periodoTxt(d))}</b><span>${esc(d.gen)}</span></div></header>
    <section class="plInfo">
      <div><span>Desde</span><b>${esc(fechaLarga(d.desde))}</b></div>
      <div><span>Hasta</span><b>${esc(fechaLarga(d.hasta))}</b></div>
      <div><span>Ajustes</span><b>${d.ajustes.length}</b></div>
      <div><span>Generó</span><b>${esc(d.quien)}</b></div>
    </section>
    <section class="plRes">${caja(d.total, "paquetes puestos en 0", "tot")}${caja(d.en0, "siguen en 0")}${d.total - d.en0 ? caja(d.total - d.en0, "se volvieron a recibir") : ""}${d.desh ? caja(d.desh, "deshechos (no cuentan)") : ""}</section>
    <p class="liqNota">Por empresa: ${d.porEmp.map(([k, n]) => `${esc(k)} ${n}`).join(" · ") || "—"} &nbsp;·&nbsp; Por proveedor: ${d.porProv.map(([k, n]) => `${esc(k)} ${n}`).join(" · ") || "—"} &nbsp;·&nbsp; Por motivo: ${d.porMot.map(([k, n]) => `${esc(k)} ${n}`).join(" · ") || "—"}</p>
    <h2 class="liqTit">Ajustes (${d.ajustes.length})</h2>
    <div class="tbScroll"><table class="plTb haAj"><thead><tr><th>N.º ajuste</th><th>Fecha</th><th>Motivo</th><th>Registró</th><th class="n">Paquetes</th><th class="n">Siguen en 0</th>${d.conDeshechos && d.desh ? '<th class="n">Deshechos</th>' : ""}</tr></thead>
      <tbody>${d.ajustes.map(o => `<tr><td class="g">${esc(o.aj)}</td><td>${esc(fechaHora(o.at))}</td><td>${esc(o.motivo)}</td><td>${esc(o.por)}</td><td class="n">${o.n - (d.conDeshechos ? 0 : o.desh)}</td><td class="n">${o.en0}</td>${d.conDeshechos && d.desh ? `<td class="n">${o.desh}</td>` : ""}</tr>`).join("") || `<tr><td colspan="6" class="plVacio">No hay ajustes en este periodo.</td></tr>`}</tbody></table></div>
    <h2 class="liqTit">Guías (${d.filas.length})</h2>
    <div class="tbScroll"><table class="plTb haGuias"><thead><tr><th class="c">#</th><th>Guía</th><th>Empresa</th><th>Proveedor</th><th>Ajuste</th><th>Fecha</th><th>Ahora</th><th class="c">✓</th></tr></thead>
      <tbody>${d.filas.map((f, i) => `<tr${f.deshecho ? ' class="haDesh"' : ""}><td class="c">${i + 1}</td><td class="g">${esc(f.guia)}</td><td>${esc(f.emp)}</td><td>${esc(f.prov)}</td><td>${esc(f.aj)}</td><td>${esc(fechaHora(f.at))}</td><td>${esc(f.ahora)}</td><td class="c"><span class="plChk"></span></td></tr>`).join("") || `<tr><td colspan="8" class="plVacio">Sin guías.</td></tr>`}</tbody></table></div>
    <section class="plFirmas">
      <div><span>Elaboró (bodega)</span><div class="plLinea"></div><small>Nombre: ${esc(d.quien)}</small><small>Firma</small></div>
      <div><span>Revisó / autorizó</span><div class="plLinea"></div><small>Nombre: ______________________</small><small>Firma</small></div>
    </section>
    <p class="plPie">Paquetes que figuraban en la bodega y se pusieron en 0 con «Poner en 0 la bodega».${d.conDeshechos && d.desh ? " Los deshechos se muestran tachados y no cuentan en los totales." : ""}${d.nube ? " Incluye datos traídos de la nube." : ""} Documento de control interno · generado ${esc(d.gen)} por ${esc(d.quien)}</p>
  </div>`;
}
const textoHistAj = d => `${MARCA.nombre} · Historial de puestos en 0 · ${periodoTxt(d)}\nAjustes: ${d.ajustes.length} · Paquetes en 0: ${d.total} (siguen en 0: ${d.en0})${d.desh ? ` · Deshechos: ${d.desh}` : ""}\n` +
  "Por empresa: " + d.porEmp.map(([k, n]) => `${k} ${n}`).join(" · ") + "\nPor proveedor: " + d.porProv.map(([k, n]) => `${k} ${n}`).join(" · ") + "\n" +
  d.ajustes.map(o => `${o.aj} · ${fechaHora(o.at)} · ${o.motivo} · ${o.por} · ${o.n} paquete(s)`).join("\n");
function excelHistAj(d){
  descargarXlsx([
    {nombre: "Resumen", anchos: [26, 18, 18, 16, 12, 12, 12], filas: [
      [{v: `Historial de puestos en 0 · ${periodoTxt(d)}`, b: true}], ["Generó", d.quien + " · " + d.gen], [],
      ["Paquetes puestos en 0", d.total], ["Siguen en 0", d.en0], ["Deshechos (no cuentan)", d.desh], [],
      ["N.º ajuste", "Fecha", "Motivo", "Registró", "Paquetes", "Siguen en 0", "Deshechos"].map(v => ({v, b: true})),
      ...d.ajustes.map(o => [o.aj, fechaHora(o.at), o.motivo, o.por, o.n, o.en0, o.desh]), [],
      [{v: "Por empresa", b: true}], ...d.porEmp, [], [{v: "Por proveedor", b: true}], ...d.porProv, [], [{v: "Por motivo", b: true}], ...d.porMot]},
    {nombre: "Guías", anchos: [6, 22, 12, 18, 22, 18, 18, 14, 18], filas: [
      ["#", "Guía", "Empresa", "Proveedor", "Ajuste", "Fecha", "Motivo", "Registró", "Ahora"].map(v => ({v, b: true})),
      ...d.filas.map((f, i) => [i + 1, f.guia, f.emp, f.prov, f.aj, fechaHora(f.at), f.motivo, f.por, f.ahora])]}],
    `historial-puestos-en-0-${d.desde}-a-${d.hasta}.xlsx`);
}
async function traerAjustesNube(desde){
  if(!syncOn()){ toast("Conecta la nube primero (☰ → Equipo)."); return false; }
  const ini = new Date(desde + "T00:00:00").toISOString(), fin = new Date(Date.now() + 864e5).toISOString();
  let seq = 0, n = 0;
  for(;;){
    const rows = await sb(`bodega_eventos?select=${COLS_HIST}&tipo=in.(FALTANTE,ANULAR)&at=gte.${encodeURIComponent(ini)}&at=lt.${encodeURIComponent(fin)}&seq=gt.${seq}&order=seq.asc&limit=${LOTE_BAJAR}`) || [];
    for(const e of rows){
      if(typeof e.d === "string") try{ e.d = JSON.parse(e.d); }catch(_){ e.d = {}; }
      if(e.tipo === "FALTANTE" && e.d && e.d.aj){ HA_NUBE.set(e.id, e); n++; }
      else if(e.tipo === "ANULAR" && e.d && e.d.ref) HA_ANUL_NUBE.add(e.d.ref);
    }
    if(rows.length) seq = rows[rows.length - 1].seq;
    if(rows.length < LOTE_BAJAR) break;
  }
  toast(`${n} guía(s) puestas en 0 traídas de la nube.`);
  return true;
}
function historialAjustes(f){
  const primero = [...EV.values()].filter(e => e.tipo === "FALTANTE" && e.d && e.d.aj).map(e => diaDe(e.at)).sort()[0];
  f = f || {desde: primero || hoy(), hasta: hoy(), desh: true};
  const d = datosHistAj(f.desde, f.hasta, f.desh);
  const viejo = (Date.now() - new Date(f.desde + "T00:00:00").getTime()) / 864e5 > 28;
  mostrarListado("Historial de puestos en 0",
    `<div class="haFiltros hdFiltros">
       <label>Desde<input type="date" id="haDesde" value="${esc(f.desde)}" max="${esc(hoy())}"></label>
       <label>Hasta<input type="date" id="haHasta" value="${esc(f.hasta)}" max="${esc(hoy())}"></label>
       <label class="chk"><input type="checkbox" id="haDesh" ${f.desh ? "checked" : ""}> Incluir los deshechos</label>
       ${syncOn() ? `<button type="button" class="small" id="haNube">Traer de la nube</button>` : ""}
     </div>
     ${viejo && !HA_NUBE.size ? `<p class="alerta haFiltros">El celular guarda unos 30 días: para fechas más viejas toca «Traer de la nube».</p>` : ""}
     ${htmlHistAj(d)}`,
    [["Imprimir / PDF", () => window.print(), "primary"], ["Excel", () => excelHistAj(d)],
     ["Copiar texto", async () => { try{ await navigator.clipboard.writeText(textoHistAj(d)); toast("Historial copiado."); }catch(e){ toast("No se pudo copiar."); } }],
     ["Ajustes anteriores", () => verAjustes()]]);
  $("dlgLista").classList.add("conPlanilla");
  $("dlgLista").addEventListener("close", () => $("dlgLista").classList.remove("conPlanilla"), {once: true});
  const leer = () => { const a = $("haDesde").value || f.desde, b = $("haHasta").value || f.hasta; return {desde: a <= b ? a : b, hasta: a <= b ? b : a, desh: $("haDesh").checked}; };
  ["haDesde", "haHasta", "haDesh"].forEach(id => $(id).onchange = () => historialAjustes(leer()));
  if($("haNube")) $("haNube").onclick = async () => { const x = leer(); $("haNube").disabled = true; $("haNube").textContent = "Trayendo…";
    try{ await traerAjustesNube(x.desde); }catch(e){ toast("No se pudo traer de la nube: " + (e.message || e)); } historialAjustes(x); };
}
