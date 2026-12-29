/* v3.07: «Mis pagos» — lo que la bodega liquida al repartidor, en su app de Ruta.
   La bodega publica una copia de la liquidación de cada repartidor por quincena (bodega/js/16-mispagos.js →
   tabla bodega_liquidaciones). Aquí se pide SOLO la propia con bodega_mi_liquidacion() (Supabase la filtra por el
   vínculo cuenta ↔ repartidor: nadie ve la de otro) y se muestra tal cual: no se recalcula nada en la Ruta, así que
   el repartidor ve exactamente lo que ve quien paga. Se guarda una copia en el celular para verla sin señal (no lleva
   datos del cliente: guía, día, salida, zona, empresa, cómo terminó y valor).
   Diferente de «Acumulado de esta app» (antes «Acumulado y pagos», js/04-jornada.js), que cuenta solo lo marcado en esta app; ese no se quitó. */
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
/* v3.09: la quincena como planilla (mismo diseño de la planilla de despacho, css/planilla.css): totales arriba y el
   desglose DÍA POR DÍA (llevó, entregó, devolvió, valor) con un botón «Planilla» en cada día; total, pagado y por pagar.
   Pedido de Camilo: que el repartidor tenga control por día, no solo un acumulado. */
function pintarMisPagos(){
  const x = mpData(), filas = (x && x.filas) || [], aviso = mpAviso(x);
  if(x && !x.rid && !mpErr){ $("mpBody").innerHTML = `<p class="alerta">Tu cuenta no está vinculada a un repartidor de la bodega. Pídele al administrador que te vincule (Bodega → ☰ → Repartidores → «Vincular app»).</p>`; return; }
  if(!filas.length){ $("mpBody").innerHTML = aviso + (mpErr && !x ? "" : `<p class="alerta">La bodega aún no ha publicado tu liquidación. Se publica todos los días y cuando te cierran la liquidación o registran un pago. Toca «Actualizar» más tarde.</p>`) + `<button type="button" id="mpAct">Actualizar</button>`; $("mpAct").onclick = abrirMisPagos; return; }
  // Al abrir: la quincena con saldo por pagar más antigua (la que toca cobrar); si no hay, la más reciente.
  if(!filas.some(f => f.q === mpQ)){ const pend = filas.filter(f => f.datos.pendV > 0); mpQ = pend.length ? pend[pend.length - 1].q : filas[0].q; }
  const L = filas.find(f => f.q === mpQ), d = L.datos;
  const caja = (n, t, cls) => `<div class="plBox ${cls || ""}"><b>${n}</b><span>${esc(t)}</span></div>`;
  const ini = String(d.nombre || "R").split(/\s+/).map(w => w[0] || "").join("").slice(0, 3).toUpperCase();
  const filasDia = d.dias.map(([dia, l, e, dv, , vd]) => `<tr class="mpFilaDia" data-dia="${esc(dia)}"><td><b>${esc(mpDiaTxt(dia))}</b></td><td class="n">${l}</td><td class="n">${e}</td><td class="n${dv ? " mpDev" : ""}">${dv}</td><td class="n">${cop(vd != null ? vd : e * d.tarifa)}</td>
      <td class="c"><button type="button" class="small mpVerDia" data-dia="${esc(dia)}" aria-label="Ver la planilla del ${esc(mpDiaTxt(dia))}">Ver ›</button></td></tr>`).join("");
  $("mpBody").innerHTML = `${aviso}
    <label>Quincena<select id="mpQ">${filas.map(f => `<option value="${esc(f.q)}"${f.q === mpQ ? " selected" : ""}>${esc(f.datos.quincena)} · se paga el ${esc(mpDiaTxt(f.datos.pago))}</option>`).join("")}</select></label>
    <div class="pl mpPl" id="mpQuincena">
      <header class="plHead"><div><div class="plMarca">${marcaSvg()}</div><h1>Mis pagos</h1><div class="plSal">${esc(d.quincena)}</div></div>
        <div class="plNum"><span>N.º</span><b>${esc(`LQ-${d.q.slice(2, 4)}${d.q.slice(5, 7)}-Q${d.q.slice(-1)}-${ini}`)}</b><span>Se paga el ${esc(mpDiaTxt(d.pago))}</span></div></header>
      <section class="plInfo">
        <div><span>Repartidor</span><b>${esc(d.nombre || USER.name)}</b></div>
        <div><span>Días con salida</span><b>${d.dias.length}</b></div>
        <div><span>Tarifa</span><b>${esc(mpTarifa(d))} por entregada</b></div>
        <div><span>Actualizado por la bodega</span><b>${esc(mpHora(d.gen || L.at))}</b></div>
      </section>
      <section class="plRes">${caja(d.llev, "llevó", "tot")}${caja(d.n, "entregó (se pagan)", "sal")}${caja(d.dev, "devolvió", "mpBoxDev")}${d.fal ? caja(d.fal, "faltantes") : ""}</section>
      <h2 class="mpPlTit">Día por día</h2>
      <table class="plTb mpQTb"><thead><tr><th>Día</th><th class="n">Llevó</th><th class="n">Entregó</th><th class="n">Devolvió</th><th class="n">Valor</th><th class="c">Ver</th></tr></thead>
        <tbody>${filasDia || `<tr><td colspan="6" class="plVacio">Sin salidas en esta quincena.</td></tr>`}
          <tr class="plTot"><td>Total</td><td class="n">${d.llev}</td><td class="n">${d.n}</td><td class="n">${d.dev}</td><td class="n">${cop(d.valor)}</td><td></td></tr></tbody></table>
      <section class="plRes mpCobro">${caja(cop(d.valor), "valor quincena", "tot")}${caja(cop(d.pagV), "pagado", "sal")}${caja(cop(d.pendV), "por pagar", d.pendV ? "mpBoxPend" : "")}</section>
      ${d.descV ? `<p class="mpPlNota">Se descuentan ${cop(d.descV)} pagados de más en otra quincena.</p>` : ""}
      ${(d.movs || []).length ? `<h2 class="mpPlTit">Anticipos, descuentos y bonificaciones</h2><table class="plTb mpMovsTb"><thead><tr><th>Qué es</th><th>Motivo</th><th class="n">Valor</th></tr></thead>
        <tbody>${d.movs.map(([at, t, v, m]) => `<tr><td>${esc(t)}${at ? `<small class="mpAj">${esc(mpHora(at))}</small>` : ""}</td><td>${esc(m || "—")}</td><td class="n">${v < 0 ? "−" : "+"}${cop(Math.abs(v))}</td></tr>`).join("")}</tbody></table>
        <p class="mpPlNota">${d.pendV ? "«Por pagar» ya los tiene en cuenta." : "Se cruzan con lo que ganas en la quincena."}${d.resto ? ` ${cop(-d.resto)} pasan a la siguiente quincena.` : ""}</p>` : ""}
      ${d.pagos.length ? `<h2 class="mpPlTit">Pagos registrados</h2><table class="plTb mpPagosTb"><thead><tr><th>Fecha</th><th class="n">Entregadas</th><th class="n">Valor</th></tr></thead>
        <tbody>${d.pagos.map(([at, n, v, aj]) => `<tr><td>${esc(mpHora(at))}${aj ? `<small class="mpAj">${esc(aj)}</small>` : ""}</td><td class="n">${n}</td><td class="n">${cop(v)}</td></tr>`).join("")}</tbody></table>` : ""}
      <footer class="plPie">${marcaPie()}Se pagan solo las entregadas: cada una cuenta el día que salió contigo. Las devueltas no se pagan. Toca un día para ver su planilla con las guías. Si algo no te cuadra, díselo a la bodega con el número de guía.</footer>
    </div>
    <button type="button" id="mpAct">Actualizar</button>`;
  $("mpQ").onchange = e => { mpQ = e.target.value; pintarMisPagos(); };
  $("mpAct").onclick = abrirMisPagos;
  // Toda la fila del día abre su planilla (el botón «Ver ›» queda como señal).
  $("mpBody").querySelectorAll(".mpFilaDia").forEach(tr => tr.onclick = () => pintarDiaMP(tr.dataset.dia));
}
/* v3.08: el día como planilla, con el mismo diseño de la planilla de salida de despacho (css/planilla.css): cabecera,
   datos, totales, cuadro por salida y zona, y la lista de guías agrupada por salida · zona con cómo terminó cada una y su
   valor. Los datos son los publicados por la bodega (los mismos de su «Planilla de pago del día»). Sin dirección ni datos
   del cliente: la copia publicada no los lleva. */
const mpSalTxt = (sal, zona) => (sal ? sal + "ª salida" : "Sin número de salida") + (zona ? " · " + zona : "");
// v3.11: la bodega publica las tarifas (general y Amazon) en tarTxt; las publicaciones anteriores solo traen la general.
const mpTarifa = d => d.tarTxt || cop(d.tarifa);
function pintarDiaMP(dia){
  const L = ((mpData() || {}).filas || []).find(f => f.q === mpQ); if(!L) return pintarMisPagos();
  const d = L.datos, dias = d.dias.map(x => x[0]), i = dias.indexOf(dia);
  const gs = d.g.filter(g => g[1] === dia).sort((a, b) => (a[2] || 99) - (b[2] || 99) || String(a[3]).localeCompare(String(b[3]), "es"));
  const ent = gs.filter(g => g[5] === "ent").length, dev = gs.filter(g => g[5] === "dev").length, otras = gs.length - ent - dev, valor = gs.reduce((t, g) => t + (g[7] || 0), 0);
  const grupos = new Map();
  gs.forEach(g => { const k = mpSalTxt(g[2], g[3]), o = grupos.get(k) || {k, n: 0, ent: 0, dev: 0, otras: 0, valor: 0}; o.n++; if(g[5] === "ent") o.ent++; else if(g[5] === "dev") o.dev++; else o.otras++; o.valor += g[7] || 0; grupos.set(k, o); });
  const caja = (n, t, cls) => `<div class="plBox ${cls || ""}"><b>${n}</b><span>${esc(t)}</span></div>`;
  const ini = String(d.nombre || "R").split(/\s+/).map(w => w[0] || "").join("").slice(0, 3).toUpperCase();
  let gAnt = null, filas = "";
  gs.forEach((g, k) => {
    const [guia, , sal, zona, emp, cat, txt, v] = g, grp = mpSalTxt(sal, zona);
    if(grp !== gAnt){ filas += `<tr class="plZona"><td colspan="4">${esc(grp)} · ${grupos.get(grp).n} paquete(s)</td></tr>`; gAnt = grp; }
    filas += `<tr class="${cat === "ent" ? "mpOk" : cat === "dev" ? "mpNoDev" : "mpNo"}"><td class="c">${k + 1}</td><td class="g">${esc(guia)}${emp ? `<small>${esc(emp)}</small>` : ""}</td><td>${esc(txt)}</td><td class="n">${cop(v)}</td></tr>`;
  });
  $("mpBody").innerHTML = `
    <label>Fecha de salida<select id="mpDia">${d.dias.map(([k, l, e, dv]) => `<option value="${esc(k)}"${k === dia ? " selected" : ""}>${esc(mpDiaTxt(k))} · llevó ${l} · entregó ${e} · devolvió ${dv}</option>`).join("")}</select></label>
    <div class="row"><button type="button" class="small" id="mpAnt"${i > 0 ? "" : " disabled"}>← Día anterior</button><button type="button" class="small" id="mpSig"${i >= 0 && i < dias.length - 1 ? "" : " disabled"}>Día siguiente →</button></div>
    <div class="pl mpPl" id="mpPlanilla">
      <header class="plHead"><div><div class="plMarca">${marcaSvg()}</div><h1>Planilla del día</h1><div class="plSal">${esc(mpDiaTxt(dia))}</div></div>
        <div class="plNum"><span>N.º</span><b>${esc(`PD-${dia.slice(2, 4)}${dia.slice(5, 7)}${dia.slice(8, 10)}-${ini}`)}</b><span>${esc(d.quincena)}</span></div></header>
      <section class="plInfo">
        <div><span>Repartidor</span><b>${esc(d.nombre || USER.name)}</b></div>
        <div><span>Se paga el</span><b>${esc(mpDiaTxt(d.pago))}</b></div>
        <div><span>Salidas</span><b>${esc([...grupos.keys()].join(" · ") || "—")}</b></div>
        <div><span>Tarifa</span><b>${esc(mpTarifa(d))} por entregada</b></div>
      </section>
      <section class="plRes">${caja(gs.length, "llevó", "tot")}${caja(ent, "entregó (se pagan)", "sal")}${caja(dev, "devolvió", "mpBoxDev")}${otras ? caja(otras, "otras (no se pagan)") : ""}${caja(cop(valor), "valor del día", "tot")}</section>
      <section class="plZonas"><h2>Por salida y zona</h2>
        <table class="plTbZ"><thead><tr><th>Salida</th><th class="c">Llevó</th><th class="c">Entregó</th><th class="c">Devolvió</th></tr></thead>
          <tbody>${[...grupos.values()].map(o => `<tr><td>${esc(o.k)}</td><td class="c">${o.n}</td><td class="c">${o.ent}</td><td class="c">${o.dev}</td></tr>`).join("")}
            <tr class="plTot"><td>Total</td><td class="c">${gs.length}</td><td class="c">${ent}</td><td class="c">${dev}</td></tr></tbody></table></section>
      <table class="plTb mpPlTb"><thead><tr><th class="c">#</th><th>Guía</th><th>Cómo terminó</th><th class="n">Valor</th></tr></thead>
        <tbody>${filas || `<tr><td colspan="4" class="plVacio">Sin guías este día.</td></tr>`}
          <tr class="plTot"><td></td><td>Total del día</td><td>${ent} entregadas</td><td class="n">${cop(valor)}</td></tr></tbody></table>
      <footer class="plPie">${marcaPie()}Se pagan solo las entregadas que salieron este día (${valor === ent * d.tarifa ? `${ent} × ${cop(d.tarifa)} = ` : `${ent} entregadas = `}${cop(valor)}). Las devueltas no se pagan. Liquidación de la bodega actualizada ${esc(mpHora(d.gen || L.at))}. Si algo no te cuadra, díselo a la bodega con el número de guía.</footer>
    </div>
    <button type="button" id="mpVolver">← Volver a la quincena</button>`;
  $("mpDia").onchange = e => pintarDiaMP(e.target.value);
  $("mpAnt").onclick = () => { if(i > 0) pintarDiaMP(dias[i - 1]); };
  $("mpSig").onclick = () => { if(i >= 0 && i < dias.length - 1) pintarDiaMP(dias[i + 1]); };
  $("mpVolver").onclick = pintarMisPagos;
  $("dlgMisPagos").scrollTop = 0;
}
$("btnMisPagos").onclick = abrirMisPagos;
$("pyMis").onclick = () => { $("dlgPay").close(); abrirMisPagos(); };
