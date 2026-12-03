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
      msg: `${gs.length} paquete(s) dejan de figurar en la bodega (motivo: ${motivo}). Queda registrado con tu nombre y se puede deshacer en «Ajustes anteriores».\nEscribe CERO para confirmar.`,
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
  const l = ajustesHechos();
  mostrarListado("Ajustes de bodega", l.length
    ? `<p class="hint">Cada «Poner en 0» con su número. Toca uno para ver sus paquetes o deshacerlo.</p><ul class="lista">${l.map(o => `<li class="paq" data-ajn="${esc(o.aj)}"><div><b>${esc(o.aj)}</b> <span class="chip">${esc(o.motivo)}</span></div><div class="hint">${o.filas.length} paquete(s) · ${esc(fechaHora(o.at))} · ${esc(o.por)}</div></li>`).join("")}</ul>`
    : `<p class="hint">Todavía no hay ajustes (o los que hay ya se deshicieron).</p>`,
    [["Cerrar", () => $("dlgLista").close(), "primary"]]);
  $("ltBody").querySelectorAll("li[data-ajn]").forEach(li => li.onclick = () => verAjuste(li.dataset.ajn));
}
function verAjuste(aj){
  const o = ajustesHechos().find(x => x.aj === aj);
  if(!o){ verAjustes(); return; }
  const sigue = o.filas.filter(({p, e}) => ajusteDe(p) === e);
  mostrarListado("Ajuste " + aj,
    `<p class="hint">Motivo: <b>${esc(o.motivo)}</b> · ${esc(fechaHora(o.at))} · ${esc(o.por)}. ${o.filas.length} paquete(s) puestos en 0${sigue.length !== o.filas.length ? `; ${o.filas.length - sigue.length} ya se volvieron a recibir o cambiaron` : ""}.</p>
     <ul class="lista">${o.filas.map(({p}) => liPaq(p, ajusteDe(p) ? "Puesto en 0" : "Ahora: " + esc(ESTADOS[p.estado] || p.estado))).join("")}</ul>`,
    [["Ajustes anteriores", () => verAjustes()], ["Deshacer ajuste", () => deshacerAjuste(aj), "danger"], ["Cerrar", () => $("dlgLista").close(), "primary"]]);
  const b = [...$("ltActs").children][1]; b.id = "ajDeshacer"; b.disabled = !sigue.length;
}
async function deshacerAjuste(aj){
  const o = ajustesHechos().find(x => x.aj === aj); if(!o) return;
  const sigue = o.filas.filter(({p, e}) => ajusteDe(p) === e);
  if(!sigue.length){ toast("No queda nada por deshacer en ese ajuste."); return; }
  if(!await confirmar("Deshacer ajuste", `${sigue.length} paquete(s) vuelven a la bodega como estaban antes del ajuste ${aj}.`, "Deshacer")) return;
  sigue.forEach(({p, e}) => registrar("ANULAR", p.guia, {ref: e.id, motivo: "Ajuste deshecho"}));
  pintarTodo();
  toast(`Ajuste ${aj} deshecho: ${sigue.length} paquete(s) de vuelta en la bodega.`);
  verAjustes();
}
