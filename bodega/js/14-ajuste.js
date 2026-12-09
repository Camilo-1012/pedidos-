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
$("btnAjuste").onclick = () => abrirAjuste();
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
    [["Cerrar", () => $("dlgLista").close(), "primary"]]);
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
    <header class="plHead"><div><div class="plMarca">RUTA DE ENTREGAS · BODEGA</div><h1>Acta de ajuste · bodega en 0</h1></div>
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
const textoAj = d => `Acta de ajuste (bodega en 0) ${d.aj}\nMotivo: ${d.motivo} · ${d.fecha} · registró ${d.por}\nPaquetes en 0: ${d.n}` +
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
