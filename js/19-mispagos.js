/* v3.07: «Mis pagos» — lo que la bodega liquida al repartidor, en su app de Ruta.
   La bodega publica una copia de la liquidación de cada repartidor por quincena (bodega/js/16-mispagos.js →
   tabla bodega_liquidaciones). Aquí se pide SOLO la propia con bodega_mi_liquidacion() (Supabase la filtra por el
   vínculo cuenta ↔ repartidor: nadie ve la de otro) y se muestra tal cual: no se recalcula nada en la Ruta, así que
   el repartidor ve exactamente lo que ve quien paga. Se guarda una copia en el celular para verla sin señal (no lleva
   datos del cliente: guía, día, salida, zona, empresa, cómo terminó y valor).
   Diferente de «Acumulado y pagos» (js/04-jornada.js), que cuenta solo lo marcado en esta app; ese no se quitó. */
"use strict";
const MP_KEY = "rutaEntregas.u." + USER.id + ".misPagos.v1";
let mpQ = null, mpErr = "";
const mpData = () => store.get(MP_KEY);   // {at, rid, filas: [{q, datos, at}]}
const MP_DIAS = ["dom","lun","mar","mié","jue","vie","sáb"], MP_MES = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
const mpDiaTxt = d => { const [y, m, dd] = d.split("-").map(Number); return `${MP_DIAS[new Date(y, m - 1, dd).getDay()]} ${dd} ${MP_MES[m - 1]}`; };
const mpHora = iso => { const d = new Date(iso); return `${d.getDate()} ${MP_MES[d.getMonth()]} ${d.toLocaleTimeString("es-CO", {hour: "numeric", minute: "2-digit"})}`; };
async function traerMisPagos(){
  mpErr = "";
  if(!syncOn()){ mpErr = "equipo"; return; }
  if(!navigator.onLine){ mpErr = "red"; return; }
  try{
    const rid = await sbBod("rpc/bodega_mi_rid", {method: "POST", body: "{}"});
    if(typeof rid !== "string" || !rid){ store.set(MP_KEY, {at: new Date().toISOString(), rid: null, filas: []}); return; }
    const rows = await sbBod("rpc/bodega_mi_liquidacion", {method: "POST", body: "{}"}) || [];
    store.set(MP_KEY, {at: new Date().toISOString(), rid, filas: rows.filter(r => r && r.datos && r.datos.v === 1).sort((a, b) => b.q.localeCompare(a.q))});
  }catch(e){ mpErr = e.status === 404 || e.code === "PGRST202" ? "inactivo" : "red"; }
}
function mpAviso(x){
  const ult = x && x.at ? ` Última consulta: ${mpHora(x.at)}.` : "";
  if(mpErr === "equipo") return `<p class="alerta">Para ver tus pagos conecta tu cuenta del equipo: Más opciones → Equipo.${ult}</p>`;
  if(mpErr === "red") return `<p class="hint mpAviso">Sin conexión: se muestra lo último que se descargó.${ult}</p>`;
  if(mpErr === "inactivo") return `<p class="alerta">La bodega aún no ha activado «Mis pagos». Pregúntale al administrador.</p>`;
  return "";
}
async function abrirMisPagos(){
  $("mpBody").innerHTML = `<p class="hint">Consultando a la bodega…</p>`;
  if(!$("dlgMisPagos").open) $("dlgMisPagos").showModal();
  await traerMisPagos();
  pintarMisPagos();
}
function pintarMisPagos(){
  const x = mpData(), filas = (x && x.filas) || [], aviso = mpAviso(x);
  if(x && !x.rid && !mpErr){ $("mpBody").innerHTML = `<p class="alerta">Tu cuenta no está vinculada a un repartidor de la bodega. Pídele al administrador que te vincule (Bodega → ☰ → Repartidores → «Vincular app»).</p>`; return; }
  if(!filas.length){ $("mpBody").innerHTML = aviso + (mpErr && !x ? "" : `<p class="hint">La bodega aún no ha publicado tu liquidación. Se publica cuando cierra tu liquidación del día o registra un pago.</p>`) + `<button type="button" id="mpAct">Actualizar</button>`; $("mpAct").onclick = abrirMisPagos; return; }
  if(!filas.some(f => f.q === mpQ)) mpQ = filas[0].q;
  const L = filas.find(f => f.q === mpQ), d = L.datos;
  $("mpBody").innerHTML = `${aviso}
    <label>Quincena<select id="mpQ">${filas.map(f => `<option value="${esc(f.q)}"${f.q === mpQ ? " selected" : ""}>${esc(f.datos.quincena)} · se paga el ${esc(mpDiaTxt(f.datos.pago))}</option>`).join("")}</select></label>
    <p class="hint" style="margin:0">Liquidación de la bodega · actualizada ${esc(mpHora(L.datos.gen || L.at))}${d.por ? " por " + esc(d.por) : ""}.</p>
    <div class="mpKpis">
      <div><b>${d.n}</b><span>entregadas (se pagan)</span></div>
      <div class="tot"><b>${cop(d.valor)}</b><span>valor quincena</span></div>
      <div><b>${cop(d.pagV)}</b><span>pagado</span></div>
      <div class="${d.pendV ? "pend" : ""}"><b>${cop(d.pendV)}</b><span>por pagar</span></div>
    </div>
    <p class="hint" style="margin:0">${d.llev} llevadas · ${d.n} entregadas · ${d.dev} devueltas${d.fal ? ` · ${d.fal} faltantes` : ""} · ${cop(d.tarifa)} por entregada.${d.descV ? ` Se descuentan ${cop(d.descV)} pagados de más en otra quincena.` : ""}</p>
    <h3 class="mpT">Por día de salida <small>(toca un día para ver sus guías)</small></h3>
    <div class="mpTb mpDias" role="table">
      <div class="mpR mpH"><span>Día</span><span>Llevadas</span><span>Entregadas</span><span>Valor</span></div>
      ${d.dias.map(([dia, l, e]) => `<button type="button" class="mpR" data-dia="${esc(dia)}"><span>${esc(mpDiaTxt(dia))} ›</span><span>${l}</span><span>${e}</span><span>${cop(e * d.tarifa)}</span></button>`).join("") || `<p class="hint">Sin salidas en esta quincena.</p>`}
      <div class="mpR tot"><span>Total</span><span>${d.llev}</span><span>${d.n}</span><span>${cop(d.valor)}</span></div>
    </div>
    ${d.pagos.length ? `<h3 class="mpT">Pagos registrados</h3><ul class="mpPagos">${d.pagos.map(([at, n, v, aj]) => `<li><b>${cop(v)}</b> · ${n} entregada(s) · ${esc(mpHora(at))}${aj ? `<br><small>${esc(aj)}</small>` : ""}</li>`).join("")}</ul>` : ""}
    <p class="hint">Se pagan solo las entregadas. Cada entrega cuenta el día que salió contigo. Si algo no te cuadra, díselo a la bodega con el número de guía.</p>
    <button type="button" id="mpAct">Actualizar</button>`;
  $("mpQ").onchange = e => { mpQ = e.target.value; pintarMisPagos(); };
  $("mpAct").onclick = abrirMisPagos;
  $("mpBody").querySelectorAll(".mpDias button[data-dia]").forEach(b => b.onclick = () => pintarDiaMP(b.dataset.dia));
}
function pintarDiaMP(dia){
  const L = ((mpData() || {}).filas || []).find(f => f.q === mpQ); if(!L) return pintarMisPagos();
  const d = L.datos, dias = d.dias.map(x => x[0]), i = dias.indexOf(dia), fila = d.dias[i] || [dia, 0, 0, 0, 0];
  const gs = d.g.filter(g => g[1] === dia);
  $("mpBody").innerHTML = `
    <label>Fecha de salida<select id="mpDia">${d.dias.map(([k, l, e]) => `<option value="${esc(k)}"${k === dia ? " selected" : ""}>${esc(mpDiaTxt(k))} · ${e} entregadas = ${cop(e * d.tarifa)}</option>`).join("")}</select></label>
    <div class="row"><button type="button" class="small" id="mpAnt"${i > 0 ? "" : " disabled"}>← Día anterior</button><button type="button" class="small" id="mpSig"${i >= 0 && i < dias.length - 1 ? "" : " disabled"}>Día siguiente →</button></div>
    <div class="mpKpis">
      <div><b>${fila[1]}</b><span>llevadas</span></div>
      <div class="tot"><b>${fila[2]}</b><span>entregadas (se pagan)</span></div>
      <div><b>${fila[3]}</b><span>devueltas</span></div>
      <div class="tot"><b>${cop(fila[2] * d.tarifa)}</b><span>valor del día</span></div>
    </div>
    <h3 class="mpT">Guías del ${esc(mpDiaTxt(dia))} (${gs.length})</h3>
    <ol class="mpGuias">${gs.map(([g, , sal, zona, emp, cat, txt, v]) => `<li class="${cat === "ent" ? "ok" : "no"}"><div><b>${esc(g)}</b><span>${esc([sal ? sal + "ª salida" : "", zona, emp].filter(Boolean).join(" · "))}</span></div><div><span>${esc(txt)}</span><b>${cop(v)}</b></div></li>`).join("") || `<p class="hint">Sin guías este día.</p>`}</ol>
    <button type="button" id="mpVolver">← Volver a la quincena</button>`;
  $("mpDia").onchange = e => pintarDiaMP(e.target.value);
  $("mpAnt").onclick = () => { if(i > 0) pintarDiaMP(dias[i - 1]); };
  $("mpSig").onclick = () => { if(i >= 0 && i < dias.length - 1) pintarDiaMP(dias[i + 1]); };
  $("mpVolver").onclick = pintarMisPagos;
  $("dlgMisPagos").scrollTop = 0;
}
$("btnMisPagos").onclick = abrirMisPagos;
$("pyMis").onclick = () => { $("dlgPay").close(); abrirMisPagos(); };
