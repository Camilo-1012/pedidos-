/* v3.29: INGRESOS POR PROVEEDOR (semana, quincena, mes o fechas).
   Responde «¿cuántos paquetes me entregó cada proveedor?». Solo lee: no registra movimientos ni toca Supabase.
   Regla de conteo (una sola, para el celular y para la nube: ingresoDe):
   - una guía INGRESA una sola vez: el día de su primer RECIBIDO vigente (escaneada, importada como «ya en bodega» o al
     despacharla). Repetirla en otro listado, devolverla el repartidor o confirmarla con el escáner no la suma otra vez;
   - si ya había salido (entregada, faltante, puesta en 0 o devuelta al proveedor) y se vuelve a recibir, es un
     REINGRESO: se muestra aparte y no se suma;
   - «sin escanear» = ingresó solo por el listado y nunca pasó por el escáner (ni al recibir ni al despachar);
   - el proveedor es el del cargue (igual que provDe): el primer cargue que la listó o, sin listado, donde se recibió.
   El celular conserva completos unos 30 días; un periodo más viejo se marca INCOMPLETO hasta «Traer de la nube». */
"use strict";
const ING_DIAS = 29;                       // igual que qLocal en 13-pagos.js
const ING_SALIO = new Set(["ENTREGADO", "FALTANTE", "RETORNO"]);
const ING_NUBE = new Map();                // "desde|hasta" → {recs, at} (mientras la app esté abierta)
const MESES_ING = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
const DIA_ING = ["dom","lun","mar","mié","jue","vie","sáb"];
let ingSel = null, ING_VISTA = null;       // {t: sem|qui|mes|fec, desde, hasta, prov}; solo en memoria

/* ---- Periodos (días «AAAA-MM-DD», ambos incluidos) ---- */
const aDiaIng = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const deDiaIng = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 12); };
const masDiasIng = (s, n) => { const d = deDiaIng(s); d.setDate(d.getDate() + n); return aDiaIng(d); };
function rangoIng(t, dia){
  const d = deDiaIng(dia), y = d.getFullYear(), m = d.getMonth();
  if(t === "sem"){ const l = masDiasIng(dia, -((d.getDay() + 6) % 7)); return [l, masDiasIng(l, 6)]; }   // lunes a domingo
  if(t === "qui") return d.getDate() <= 15 ? [aDiaIng(new Date(y, m, 1, 12)), aDiaIng(new Date(y, m, 15, 12))] : [aDiaIng(new Date(y, m, 16, 12)), aDiaIng(new Date(y, m + 1, 0, 12))];
  return [aDiaIng(new Date(y, m, 1, 12)), aDiaIng(new Date(y, m + 1, 0, 12))];
}
const moverIng = (s, n) => rangoIng(s.t, n < 0 ? masDiasIng(s.desde, -1) : masDiasIng(s.hasta, 1));
function nombreIng(s){
  const a = deDiaIng(s.desde);
  if(s.t === "mes") return `${MESES_ING[a.getMonth()]} ${a.getFullYear()}`;
  if(s.t === "qui") return nombreQuincena(quincenaDe(a.toISOString()));
  return (s.t === "sem" ? "Semana " : "") + periodoTxt(s);
}

/* ---- Cálculo ---- */
// evs: movimientos vigentes de UNA guía, en orden. Misma función para el celular (p.evs) y para lo traído de la nube.
function ingresoDe(guia, evs){
  const r = {guia, emp: "", esp: "", esps: [], rec: "", at: "", por: "", fis: false, re: []};
  let salio = false;
  for(const e of evs){
    const d = e.d || {};
    if(d.emp && !r.emp) r.emp = d.emp;
    if(e.tipo === "ESPERADO"){ if(!r.esp) r.esp = d.lid || ""; if(d.lid && !r.esps.includes(d.lid)) r.esps.push(d.lid); }
    else if(e.tipo === "RECIBIDO"){
      if(!r.at){ r.at = e.at; r.rec = d.lid || ""; r.por = e.por || ""; }
      else if(salio && !d.confirma) r.re.push(e.at);
      if(!d.al_importar) r.fis = true;
      salio = false;
    } else if(ING_SALIO.has(e.tipo)) salio = true;
    else if(e.tipo === "ASIGNADO" || e.tipo === "DEVUELTO"){ r.fis = true; salio = false; }
  }
  r.emp = empresaPorGuia(guia) || r.emp;
  return r;
}
const cargueIng = r => LOTES.has(r.esp) ? r.esp : LOTES.has(r.rec) ? r.rec : "";
const provIng = r => (LOTES.get(cargueIng(r)) || {}).prov || "";
const recsLocales = () => paquetes().map(p => ingresoDe(p.guia, p.evs));
// Eventos sueltos (nube + celular) → un registro por guía, sin lo anulado.
function recsDeEventos(evs){
  const anul = new Set(evs.filter(e => e.tipo === "ANULAR").map(e => (e.d || {}).ref)), m = new Map();
  evs.forEach(e => { if(!e.guia || e.tipo === "ANULAR" || anul.has(e.id)) return; const l = m.get(e.guia); l ? l.push(e) : m.set(e.guia, [e]); });
  return [...m].map(([g, l]) => ingresoDe(g, l.sort(ordenEv)));
}
const claveIng = s => s.desde + "|" + s.hasta;
const localIng = s => deDiaIng(s.desde).getTime() >= Date.now() - ING_DIAS * 864e5;
function datosIng(s){
  const nube = ING_NUBE.get(claveIng(s)), recs = nube ? nube.recs : recsLocales();
  const en = at => { if(!at) return false; const d = diaDe(at); return d >= s.desde && d <= s.hasta; };
  const todosProv = new Set(), ing = [], re = [], cargues = new Map();
  const cg = lid => cargues.get(lid) || (cargues.set(lid, {lid, l: LOTES.get(lid) || null, listado: 0, ing: 0, ya: 0, falta: 0}), cargues.get(lid));
  for(const r of recs){
    const lid = cargueIng(r), prov = provIng(r), x = en(r.at);
    if(x) todosProv.add(prov);
    if(r.re.some(en)){ todosProv.add(prov); if(s.prov == null || prov === s.prov) re.push(r); }
    if(x && (s.prov == null || prov === s.prov)){ ing.push(r); cg(lid).ing++; }
    for(const l of r.esps){ const c = cg(l); c.listado++; if(l !== lid) c.ya++; else if(!r.at) c.falta++; }
  }
  ing.sort((a, b) => a.at.localeCompare(b.at) || a.guia.localeCompare(b.guia));
  const emps = EMPRESAS.filter(e => ing.some(r => (r.emp || "Otra") === e));
  const fila = l => ({l, n: l.length, se: l.filter(r => !r.fis).length, emp: emps.map(e => l.filter(r => (r.emp || "Otra") === e).length)});
  const provs = [...new Set(ing.map(provIng))].sort((a, b) => (!a) - (!b) || a.localeCompare(b, "es"));
  const dias = new Map(); ing.forEach(r => { const k = diaDe(r.at), l = dias.get(k); l ? l.push(r) : dias.set(k, [r]); });
  // Cargues: los que ingresaron algo en el periodo y los creados en él (aunque todo ya estuviera en otro).
  const lista = [...cargues.values()].filter(c => c.ing || (c.l && !c.l.anulado && en(c.l.at) && (s.prov == null || (c.l.prov || "") === s.prov)))
    .sort((a, b) => ((a.l || {}).at || "9").localeCompare((b.l || {}).at || "9"));
  return {s, ing, re, emps, tot: fila(ing), provs: provs.map(pv => ({pv, ...fila(ing.filter(r => provIng(r) === pv))})),
    dias: [...dias].map(([dia, l]) => ({dia, ...fila(l), prov: provs.map(pv => l.filter(r => provIng(r) === pv).length)})), cargues: lista,
    todosProv: [...todosProv].sort((a, b) => (!a) - (!b) || a.localeCompare(b, "es")), nube, incompleto: !nube && !localIng(s),
    gen: fechaHora(new Date().toISOString()), quien: USER.name};
}

/* ---- Presentación ---- */
const nomProvIng = pv => pv || "Sin proveedor";
const nomCargueIng = c => c.l ? c.l.nombre : "Sin cargue (llegó sin listado)";
const diaTxtIng = k => { const d = deDiaIng(k); return `${DIA_ING[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]}`; };
const AVISO_ING = "Periodo de hace más de un mes: el celular ya no guarda todo y el total está INCOMPLETO.";
function htmlIng(d){
  const caja = (n, t, cls) => `<div class="plBox ${cls || ""}"><b>${n}</b><span>${esc(t)}</span></div>`;
  const n = (v, pv, emp, dia) => v ? `<button type="button" class="ingN" data-pv="${esc(pv)}" data-emp="${esc(emp)}" data-dia="${esc(dia || "")}">${v}</button>` : "0";
  const T = "*", uno = d.s.prov != null;
  const filaP = (tit, f, pv) => `<td>${esc(tit)}</td>${d.emps.map((e, i) => `<td class="n">${n(f.emp[i], pv, e)}</td>`).join("")}<td class="n ingT">${n(f.n, pv, T)}</td><td class="n${f.se ? " ingSe" : ""}">${n(f.se, pv, "sin")}</td>`;
  // Por día: una columna por proveedor; con un solo proveedor elegido, por operador.
  const colsD = uno ? d.emps : d.provs.map(p => nomProvIng(p.pv)), totD = uno ? d.tot.emp : d.provs.map(p => p.n);
  return `<div class="pl" id="planilla">
    <header class="plHead"><div><div class="plMarca">${marcaSvg()}</div><h1>Ingresos por proveedor</h1></div>
      <div class="plNum"><span>Periodo</span><b>${esc(nombreIng(d.s))}</b><span>${esc(d.gen)}</span></div></header>
    ${d.incompleto ? `<p class="ingMal">⚠ ${AVISO_ING}</p>` : ""}
    <section class="plInfo">
      <div><span>Desde</span><b>${esc(fechaLarga(d.s.desde))}</b></div>
      <div><span>Hasta</span><b>${esc(fechaLarga(d.s.hasta))}${d.s.hasta > hoy() && d.s.desde <= hoy() ? " (va hasta hoy)" : ""}</b></div>
      <div><span>Proveedor</span><b>${esc(uno ? nomProvIng(d.s.prov) : "Todos")}</b></div>
      <div><span>Generó</span><b>${esc(d.quien)}</b></div>
    </section>
    <section class="plRes">${caja(d.tot.n, "paquetes ingresaron", "tot")}${caja(d.tot.n - d.tot.se, "pasaron por el escáner")}${d.tot.se ? caja(d.tot.se, "sin escanear (solo en el listado)", "demas") : ""}${d.re.length ? caja(d.re.length, "volvieron a ingresar (no se suman)") : ""}</section>
    <h2 class="liqTit">Por proveedor</h2>
    <div class="tbScroll"><table class="plTb ingTb ingProv"><thead><tr><th>Proveedor</th>${d.emps.map(e => `<th class="n">${esc(e)}</th>`).join("")}<th class="n">Total</th><th class="n">Sin esc.</th></tr></thead>
      <tbody>${d.provs.map(p => `<tr>${filaP(nomProvIng(p.pv), p, p.pv)}</tr>`).join("") || `<tr><td colspan="${d.emps.length + 3}" class="plVacio">No ingresó nada en este periodo.</td></tr>`}
      ${d.provs.length > 1 ? `<tr class="plTot">${filaP("Total", d.tot, T)}</tr>` : ""}</tbody></table></div>
    ${d.dias.length ? `<h2 class="liqTit">Por día</h2>
    <div class="tbScroll"><table class="plTb ingTb ingDias"><thead><tr><th>Día</th>${colsD.map(c => `<th class="n">${esc(c)}</th>`).join("")}<th class="n">Total</th></tr></thead>
      <tbody>${d.dias.map(x => `<tr><td>${esc(diaTxtIng(x.dia))}</td>${(uno ? x.emp : x.prov).map((v, i) => `<td class="n">${uno ? n(v, d.s.prov, d.emps[i], x.dia) : n(v, d.provs[i].pv, T, x.dia)}</td>`).join("")}<td class="n ingT">${n(x.n, T, T, x.dia)}</td></tr>`).join("")}
      <tr class="plTot"><td>Total</td>${totD.map(v => `<td class="n">${v}</td>`).join("")}<td class="n">${d.tot.n}</td></tr></tbody></table></div>` : ""}
    ${d.cargues.length ? `<h2 class="liqTit">Por cargue</h2>
    <div class="tbScroll"><table class="plTb ingTb ingCarg"><thead><tr><th>Cargue</th><th class="n">Listado</th><th class="n">Ingresó</th><th class="n">Ya estaban</th><th class="n">No llegó</th></tr></thead>
      <tbody>${d.cargues.map(c => `<tr><td><b>${esc(nomCargueIng(c))}</b><small>${esc([c.l && c.l.prov && c.l.prov !== c.l.nombre ? c.l.prov : "", c.l ? fechaHora(c.l.at) : ""].filter(Boolean).join(" · "))}</small></td><td class="n">${c.listado || "—"}</td><td class="n ingT">${c.ing}</td><td class="n">${c.ya || "—"}</td><td class="n">${c.falta || "—"}</td></tr>`).join("")}
      <tr class="plTot"><td>Total</td><td></td><td class="n">${d.tot.n}</td><td></td><td></td></tr></tbody></table></div>
    <p class="liqNota ingNota">Ya estaban: guías del listado que ya venían en un cargue anterior; se cuentan una sola vez, allá.</p>` : ""}
    <section class="plFirmas">
      <div><span>Elaboró (bodega)</span><div class="plLinea"></div><small>Nombre: ${esc(d.quien)}</small><small>Firma</small></div>
      <div><span>Conforme (proveedor)</span><div class="plLinea"></div><small>Nombre: ${uno && d.s.prov ? esc(d.s.prov) : "______________________"}</small><small>Firma</small></div>
    </section>
    <p class="plPie">${marcaPie()}Cada guía cuenta una sola vez, el día en que ingresó a la bodega por primera vez.${d.nube ? " Incluye datos de la nube traídos el " + esc(d.nube.at) + "." : ""}</p>
  </div>`;
}
const textoIng = d => `${MARCA.nombre} · Ingresos por proveedor · ${nombreIng(d.s)}\n${d.incompleto ? "⚠ INCOMPLETO: faltan datos de la nube.\n" : ""}` +
  d.provs.map(p => `${nomProvIng(p.pv)}: ${p.n} (${d.emps.map((e, i) => [e, p.emp[i]]).filter(x => x[1]).map(([e, v]) => `${e} ${v}`).join(", ")})`).join("\n") +
  `\nTotal: ${d.tot.n}${d.tot.se ? ` · sin escanear: ${d.tot.se}` : ""}${d.re.length ? ` · volvieron a ingresar (no se suman): ${d.re.length}` : ""}`;
function excelIng(d){
  const C = xlC, per = "Periodo: " + nombreIng(d.s) + " (" + periodoTxt(d.s) + ")", prov = "Proveedor: " + (d.s.prov != null ? nomProvIng(d.s.prov) : "Todos");
  const info = [per, prov, d.incompleto ? AVISO_ING : "", "Cada guía cuenta una sola vez, el día en que ingresó por primera vez.", `Generado: ${d.gen} por ${d.quien}`];
  const ahora = r => { const p = paq(r.guia); return p ? ESTADOS[p.estado] || "" : ""; };
  descargarXlsx([
    xlHojaPro("Por proveedor", "Ingresos por proveedor", info, ["Proveedor", ...d.emps, "Total", "Sin escanear"], d.provs.map(p => [nomProvIng(p.pv), ...p.emp, p.n, p.se]),
      [C.tot("TOTAL"), ...d.tot.emp.map(C.tot), C.tot(d.tot.n), C.tot(d.tot.se)], [30, ...d.emps.map(() => 12), 12, 14]),
    xlHojaPro("Por día", "Ingresos por día", info, ["Fecha", "Día", ...d.provs.map(p => nomProvIng(p.pv)), "Total"], d.dias.map(x => [C.centro(dmyB(x.dia)), diaTxtIng(x.dia), ...x.prov, x.n]),
      [C.tot("TOTAL"), C.tot(""), ...d.provs.map(p => C.tot(p.n)), C.tot(d.tot.n)], [14, 14, ...d.provs.map(() => 14), 12]),
    xlHojaPro("Por cargue", "Ingresos por cargue", [...info, "Ya estaban: guías del listado que ya venían en un cargue anterior."], ["Cargue", "Proveedor", "Creado", "Listado", "Ingresó", "Ya estaban", "No llegó"],
      d.cargues.map(c => [nomCargueIng(c), (c.l && c.l.prov) || "", C.centro(c.l ? fechaHora(c.l.at) : ""), c.listado, c.ing, c.ya, c.falta]),
      [C.tot("TOTAL"), C.tot(""), C.tot(""), C.tot(""), C.tot(d.tot.n), C.tot(""), C.tot("")], [34, 16, 16, 11, 11, 12, 11]),
    xlHojaPro("Guías", "Guías que ingresaron", info, ["Guía", "Operador", "Proveedor", "Cargue", "Ingresó", "Registró", "Escaneada", "Estado hoy"],
      d.ing.map(r => [r.guia, r.emp || "Otra", nomProvIng(provIng(r)), (LOTES.get(cargueIng(r)) || {}).nombre || "Sin cargue", C.centro(fechaHora(r.at)), r.por, r.fis ? "Sí" : "No", ahora(r)]),
      [C.tot("TOTAL"), C.tot(d.tot.n), ...Array(6).fill(0).map(() => C.tot(""))], [22, 12, 16, 30, 16, 16, 12, 22])
  ], `ingresos-${d.s.prov ? nombreArchivo(d.s.prov) + "-" : ""}${d.s.desde}-a-${d.s.hasta}.xlsx`);
}
// Guías detrás de un número (pv/emp «*» = todos; emp «sin» = sin escanear).
function verIngLista(pv, emp, dia){
  const d = ING_VISTA; if(!d) return;
  const l = d.ing.filter(r => (pv === "*" || provIng(r) === pv) && (emp === "*" || (emp === "sin" ? !r.fis : (r.emp || "Otra") === emp)) && (!dia || diaDe(r.at) === dia));
  const tit = [pv === "*" ? "Todos" : nomProvIng(pv), emp === "*" ? "" : emp === "sin" ? "sin escanear" : emp, dia ? diaTxtIng(dia) : nombreIng(d.s)].filter(Boolean).join(" · ");
  $("dlgLista").classList.remove("conPlanilla");
  mostrarListado(`Ingresos (${l.length})`, `<p class="hint">${esc(tit)}. Toca una guía para ver su recorrido.</p><ul class="lista" id="ingLista"></ul>`, [["Volver a Ingresos", () => abrirIngresos(), "primary"]]);
  pintarLista($("ingLista"), l.map(r => { const p = paq(r.guia), x = `Ingresó ${fechaHora(r.at)}${r.por ? " · " + esc(r.por) : ""} · ${esc(nomProvIng(provIng(r)))}${r.fis ? "" : " · sin escanear"}`;
    return p ? liPaq(p, x) : `<li><b>${esc(r.guia)}</b> <span class="hint">${esc(r.emp)} · ${x} · solo en la nube</span></li>`; }), 60);
}

/* ---- Nube ----
   Antes del periodo (30 días): solo lo necesario para saber si la guía ya había ingresado. Durante y 16 días después:
   también despachos y devoluciones (para «sin escanear»). Después: solo anulaciones. Se une con lo del celular por id. */
async function traerIngNube(s, avance){
  const iso = (dia, n) => { const [y, m, d] = masDiasIng(dia, n).split("-").map(Number); return new Date(y, m - 1, d).toISOString(); };
  const fin = new Date(Date.now() + 864e5).toISOString(), a = iso(s.desde, 0), b0 = iso(s.hasta, 17), b = b0 < fin ? b0 : fin;
  let n = 0; const p = base => x => avance(base + x);
  const evs = await nubeRango(iso(s.desde, -30), a, p(0), ["RECIBIDO", "ESPERADO", "FALTANTE", "RETORNO", "ANULAR"]); n = evs.length;
  const dur = await nubeRango(a, b, p(n), ["RECIBIDO", "ESPERADO", "ASIGNADO", "DEVUELTO", "ENTREGADO", "FALTANTE", "RETORNO", "ANULAR"]); n += dur.length;
  const des = b < fin ? await nubeRango(b, fin, p(n), ["ANULAR"]) : [];
  const m = new Map();
  for(const l of [evs, dur, des]) for(const e of l){ if(typeof e.d === "string") try{ e.d = JSON.parse(e.d); }catch(_){ e.d = {}; } m.set(e.id, {id: e.id, at: new Date(e.at).toISOString(), tipo: e.tipo, guia: e.guia, d: e.d || {}, por: e.por || ""}); }
  for(const e of EV.values()) if(e.guia && !m.has(e.id)) m.set(e.id, e);
  ING_NUBE.set(claveIng(s), {recs: recsDeEventos([...m.values()]), at: fechaHora(new Date().toISOString())});
}

/* ---- Pantalla ---- */
function abrirIngresos(s){
  if(s) ingSel = s;
  if(!ingSel){ const [desde, hasta] = rangoIng("qui", hoy()); ingSel = {t: "qui", desde, hasta, prov: null}; }
  s = ingSel;
  let d = datosIng(s);
  if(s.prov != null && !d.todosProv.includes(s.prov)) d.todosProv.push(s.prov);   // sin ingresos en este periodo: sigue elegido, en 0
  ING_VISTA = d;
  const T = [["sem", "Semana"], ["qui", "Quincena"], ["mes", "Mes"], ["fec", "Fechas"]], sig = s.t !== "fec" && s.hasta < hoy();
  mostrarListado("Ingresos por proveedor", `<div class="haFiltros ingFil">
      <div class="ingTipo" role="group" aria-label="Periodo">${T.map(([k, t]) => `<button type="button" data-ing="${k}" aria-pressed="${s.t === k}">${t}</button>`).join("")}</div>
      ${s.t === "fec" ? `<div class="ingFechas"><label>Desde<input type="date" id="ingDesde" value="${esc(s.desde)}" max="${esc(hoy())}"></label><label>Hasta<input type="date" id="ingHasta" value="${esc(s.hasta)}" max="${esc(hoy())}"></label></div>`
        : `<div class="ingNav"><button type="button" id="ingAnt" aria-label="Periodo anterior">←</button><b id="ingPer" aria-live="polite">${esc(nombreIng(s))}</b><button type="button" id="ingSig" aria-label="Periodo siguiente"${sig ? "" : " disabled"}>→</button></div>`}
      <label>Proveedor<select id="ingProv"><option value="*">Todos</option>${d.todosProv.map(pv => `<option value="${esc(pv)}"${s.prov === pv ? " selected" : ""}>${esc(nomProvIng(pv))}</option>`).join("")}</select></label>
      ${d.incompleto ? `<p class="alerta" id="ingFalta">${AVISO_ING}${syncOn() ? "" : " Conecta la nube en ☰ → Equipo."}</p>` : ""}
      ${syncOn() && !localIng(s) ? `<button type="button" class="${d.incompleto ? "primary" : "small"}" id="ingNube">${d.nube ? "Traer otra vez de la nube" : "Traer de la nube"}</button>` : ""}
    </div>${htmlIng(d)}`,
    [["Imprimir / PDF", () => window.print(), "primary"], ["Excel", () => excelIng(d)],
     ["Copiar texto", async () => { try{ await navigator.clipboard.writeText(textoIng(d)); toast("Resumen copiado."); }catch(e){ toast("No se pudo copiar."); } }]]);
  const dlg = $("dlgLista");
  dlg.classList.add("conPlanilla");
  dlg.addEventListener("close", () => dlg.classList.remove("conPlanilla"), {once: true});
  $("ltBody").querySelectorAll("button[data-ing]").forEach(b => b.onclick = () => { const t = b.dataset.ing;
    // El nuevo periodo contiene hoy si el actual lo contenía; si no, arranca donde empezaba el que se veía.
    const ref = s.desde <= hoy() && s.hasta >= hoy() ? hoy() : s.desde;
    const [x, y] = t === "fec" ? [s.desde, s.hasta < hoy() ? s.hasta : hoy()] : rangoIng(t, ref); abrirIngresos({...s, t, desde: x, hasta: y}); });
  if($("ingAnt")){ const ir = n => { const [x, y] = moverIng(s, n); abrirIngresos({...s, desde: x, hasta: y}); }; $("ingAnt").onclick = () => ir(-1); $("ingSig").onclick = () => ir(1); }
  if($("ingDesde")) ["ingDesde", "ingHasta"].forEach(id => $(id).onchange = () => { const a = $("ingDesde").value || s.desde, b = $("ingHasta").value || s.hasta; abrirIngresos({...s, desde: a <= b ? a : b, hasta: a <= b ? b : a}); });
  $("ingProv").onchange = e => abrirIngresos({...s, prov: e.target.value === "*" ? null : e.target.value});
  $("ltBody").querySelectorAll("button.ingN").forEach(b => b.onclick = () => verIngLista(b.dataset.pv, b.dataset.emp, b.dataset.dia));
  if($("ingNube")) $("ingNube").onclick = async () => {
    if(!navigator.onLine){ toast("Sin internet: traer de la nube necesita señal."); return; }
    const b = $("ingNube"); b.disabled = true; b.textContent = "Trayendo…";
    try{ await traerIngNube(s, n => { b.textContent = `Trayendo… ${n} movimientos`; }); }
    catch(e){ toast("No se pudo traer de la nube: " + (e.message || e)); }
    if(dlg.open && ingSel === s && $("ingNube")) abrirIngresos(); };
}
$("btnIngresos").onclick = () => { $("hdrMenu").hidden = true; abrirIngresos(); };
