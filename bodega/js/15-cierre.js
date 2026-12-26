/* v3.04: «Cierre del día»: contar la bodega y cuadrar.
   Problema real: la app decía «quedan N en bodega» y físicamente no había nada (importados que nunca llegaron o que
   salieron sin escanear, etiquetas con otro número). Nadie sabía qué era cada uno y se terminaba poniendo en 0 a ciegas.
   Cómo funciona:
   1) Se escanea todo lo que está físicamente en la bodega (nuevos y devueltos). Cada lectura se compara con la app:
      - en bodega → contada (si solo estaba en el listado, queda confirmada: RECIBIDO {confirma});
      - por recibir (listado) → llegó: RECIBIDO en su cargue;
      - en ruta → se pregunta si se recibe como devuelta (DEVUELTO {motivo: «Encontrada en el conteo»});
      - cerrada como entregada → «devolución no descargada» (v3.02);
      - entregada/faltante/devuelta al proveedor → se pregunta si se vuelve a ingresar;
      - número parecido a una guía del listado → se pregunta si es la misma (v3.04);
      - desconocida → se pregunta si se recibe. Lo que no se acepta queda en «Sobran».
   2) «Faltan» = lo que la app tiene en bodega y no se contó. Cada uno se resuelve: «Salió con…» (ASIGNADO al
      repartidor que lo llevó sin escanear: así se le liquida y se le paga) o «No está: poner en 0» con motivo
      (FALTANTE {aj: CD-…, motivo, cierre: true}: es un ajuste como «Poner en 0», con acta y se puede deshacer).
   3) Acta del cierre: según la app, contados, faltan, sobran y cómo se resolvió cada uno; imprimir o compartir.
   Todo con tipos de evento que ya existen (sin cambios en Supabase). El conteo en curso (qué guías se contaron) es de
   este equipo y de hoy (store); lo que se registra (recibidos, devueltos, asignados, puestos en 0) se sincroniza. */
"use strict";
const CD_KEY = "bodega.cierre.v1", CD_MOTIVOS = ["No llegó (solo estaba en el listado)", "Salió sin escanear", "No aparece en el conteo"];
let CD = null;
function cdCargar(){ const x = store.get(CD_KEY); CD = x && x.dia === hoy() ? x : null; return CD; }
function cdIniciar(){ CD = {dia: hoy(), num: numAjuste().replace(/^AJ/, "CD"), ini: new Date().toISOString(), por: USER.name, vistas: [], sobran: [], res: []}; cdGuardar(); }
const cdGuardar = () => store.set(CD_KEY, CD);
function cdMarcar(g){ if(!CD.vistas.includes(g)) CD.vistas.push(g); CD.sobran = CD.sobran.filter(x => x.g !== g); cdGuardar(); }
function cdSobra(g, txt){ if(!CD.sobran.some(x => x.g === g)) CD.sobran.push({g, txt, at: new Date().toISOString()}); cdGuardar(); }
function datosConteo(){
  const vistas = new Set(CD ? CD.vistas : []), app = paquetes(p => p.estado === "BODEGA");
  const faltan = app.filter(p => !vistas.has(p.guia)).sort((a, b) => String(a.recibido || a.devAt || "").localeCompare(String(b.recibido || b.devAt || "")));
  return {app, contadas: app.filter(p => vistas.has(p.guia)), faltan, sobran: CD ? CD.sobran.filter(x => { const p = paq(x.g); return !(p && p.estado === "BODEGA" && vistas.has(x.g)); }) : [], res: CD ? CD.res : []};
}
async function contarGuia(g){
  if(!CD) cdIniciar();
  const p = paq(g);
  if(p && p.estado === "BODEGA"){
    if(CD.vistas.includes(g)) return {tipo: "rep", txt: "Ya contada"};
    let evs = [], txt = p.esDev ? "En bodega ✓ (devuelto)" : "En bodega ✓";
    if(sinEscanear(p)){ evs = [registrar("RECIBIDO", g, {lid: p.recLote || p.espLote || "", emp: p.emp || "", confirma: true}).id]; txt = "En bodega ✓ · confirmada (estaba solo en el listado)"; }
    cdMarcar(g); return {tipo: "ok", txt, evs};
  }
  if(!p){
    const cs = parecidasDelListado(g);
    if(cs.length === 1 && await preguntarEnEscaner(preguntaParecida(g, cs[0]), "Sí, es " + cs[0].guia)){
      const nov = notaParecida(g, cs[0]), r2 = await contarGuia(cs[0].guia);
      return {...r2, txt: "Es " + cs[0].guia + " del listado · " + r2.txt, evs: [nov.id, ...(r2.evs || [])]};
    }
    if(!await preguntarEnEscaner(`${g} no está en ningún listado ni en la app. ¿Recibirla en la bodega?`, "Recibir")){ cdSobra(g, "No está en ningún listado"); return {tipo: "mal", txt: "Sobra: no está en ningún listado", cls: "aviso"}; }
    const l = loteActual(), e = registrar("RECIBIDO", g, {lid: l && !l.cerrado ? l.lid : "", emp: empresaPorGuia(g) || (l && l.emp) || ""});
    cdMarcar(g); return {tipo: "ok", txt: "Recibida (no estaba en ningún listado)", evs: [e.id], cls: "aviso"};
  }
  if(p.estado === "ESPERADO"){
    const e = registrar("RECIBIDO", g, {lid: p.espLote || "", emp: p.emp || ""});
    cdMarcar(g); return {tipo: "ok", txt: "Llegó: estaba por recibir (queda en bodega)", evs: [e.id]};
  }
  if(p.estado === "RUTA"){
    if(!await preguntarEnEscaner(`${g} figura en ruta con ${repNombre(p.rid)}. ¿Recibirla en bodega como devuelta?`, "Recibir como devuelta")){ cdSobra(g, "En ruta con " + repNombre(p.rid)); return {tipo: "mal", txt: "Sobra: sigue en ruta con " + repNombre(p.rid), cls: "aviso"}; }
    const e = registrar("DEVUELTO", g, {rid: p.rid, motivo: "Encontrada en el conteo"});
    cdMarcar(g); return {tipo: "ok", txt: "Devuelta por " + repNombre(e.d.rid) + " (estaba en ruta)", evs: [e.id], cls: "aviso"};
  }
  if(entregadaEnLiq(p)){
    const x = datosNoDescargada(p);
    if(!await preguntarEnEscaner(preguntaNoDescargada(g, x), "Registrar devolución")){ cdSobra(g, "Figura entregada por " + x.nombre); return {tipo: "mal", txt: "Sobra: figura entregada por " + x.nombre, cls: "aviso"}; }
    const y = registrarNoDescargada(p);
    cdMarcar(g); return {tipo: "ok", txt: `Devuelta por ${y.nombre} · no se había descargado${txtPagada(y)}`, evs: [y.e.id], cls: "aviso"};
  }
  const est = (ESTADOS[p.estado] || p.estado).toLowerCase();
  if(!await preguntarEnEscaner(`${g} figura como ${est}. ¿Volver a ingresarla a la bodega?`, "Ingresar")){ cdSobra(g, "Figura como " + est); return {tipo: "mal", txt: "Sobra: figura como " + est, cls: "aviso"}; }
  const e = registrar("RECIBIDO", g, {lid: p.recLote || p.espLote || "", emp: p.emp || ""});
  cdMarcar(g); return {tipo: "ok", txt: "Vuelve a la bodega (figuraba como " + est + ")", evs: [e.id], cls: "aviso"};
}
const cfgCierre = () => ({
  titulo: "Cierre del día · contar la bodega", alLeer: contarGuia,
  objetivo: () => { const d = datosConteo(); return `Contados ${d.contadas.length} de ${d.app.length} · faltan ${d.faltan.length}` + (d.sobran.length ? ` · sobran ${d.sobran.length}` : ""); },
  contador: () => "contadas en esta pasada", alCerrar: () => { pintarTodo(); abrirCierre(); }
});
// Resumen del día en Recibir (y quién debe cerrar).
function pintarCierre(){
  const box = $("cdBox"); if(!box) return;
  cdCargar();
  const d = datosConteo();
  let txt, cls = "";
  if(!CD) txt = d.app.length ? `Pendiente: hay ${d.app.length} en bodega según la app. Al final del día, cuéntalos.` : "La app no tiene paquetes en bodega.";
  else if(!d.faltan.length && !d.sobran.length){ txt = `Cuadró ✓ · ${d.contadas.length} contados` + (d.res.length ? ` · ${d.res.length} resueltos` : "") + ` (${horaDe(CD.ini)} · ${CD.por})`; cls = "ok"; }
  else { txt = `En curso: contados ${d.contadas.length} de ${d.app.length} · faltan ${d.faltan.length}` + (d.sobran.length ? ` · sobran ${d.sobran.length}` : ""); cls = "warn"; }
  $("cdEstado").textContent = txt; box.className = "cdBox " + cls;
}
async function abrirCierre(){
  cdCargar();
  const d = datosConteo();
  const nunca = d.faltan.filter(sinEscanear), devs = d.faltan.filter(p => p.esDev), antes = d.faltan.filter(p => !p.esDev && !sinEscanear(p));
  const fila = p => { const l = LOTES.get(p.recLote || p.espLote), z = zonaDe(p);
    return `<li class="paq"><label class="chk"><input type="checkbox" data-cd="${esc(p.guia)}" checked> <span><b>${esc(p.guia)}</b> ${p.emp ? `<span class="chip">${esc(p.emp)}</span>` : ""}<span class="hint"> · ${esc(p.esDev ? "devuelto " + fechaHora(p.devAt) + (p.ultRid ? " por " + repNombre(p.ultRid) : "") : (sinEscanear(p) ? "importado " : "recibido ") + fechaHora(p.recibido))}${l ? " · " + esc(l.nombre) : ""}${z ? " · " + esc(z.nombre) : ""}${diasEnBodega(p) ? ` · ${diasEnBodega(p)} día(s)` : ""}</span></span></label></li>`; };
  const grupo = (t, ps, ayuda) => ps.length ? `<h3 class="cdG">${esc(t)} · ${ps.length}</h3><p class="hint">${ayuda}</p><ul class="lista">${ps.map(fila).join("")}</ul>` : "";
  const resN = d.res.length;
  mostrarListado("Cierre del día",
    `<p class="hint">Escanea <b>todo lo que está físicamente en la bodega</b> (nuevos y devueltos). La app lo compara con lo que debería haber: lo que falta se resuelve con un motivo y sale un acta. Así la bodega cuadra todos los días.</p>
     <div class="kpis" id="cdKpis"></div>
     <div class="row"><button type="button" class="primary" id="cdScan">${CD && CD.vistas.length ? "Seguir contando" : "Empezar a contar"}</button><button type="button" class="small" id="cdEscribir">Escribir guía</button>${CD ? `<button type="button" class="small" id="cdReiniciar">Empezar de nuevo</button>` : ""}</div>
     ${!CD || !CD.vistas.length ? `<p class="hint">Todavía no has contado nada: escanea primero y después resuelve lo que falte.</p>` : ""}
     ${d.faltan.length ? `<h3>Faltan · ${d.faltan.length}</h3><p class="hint">Están en la bodega según la app y no se contaron. Marca los que vas a resolver igual.</p>
       <div class="row"><button type="button" class="small" id="cdTodos">Marcar todos</button><button type="button" class="small" id="cdNinguno">Desmarcar todos</button></div>
       ${grupo("Solo en el listado (nunca se escanearon)", nunca, "Lo más común: no llegaron o salieron sin escanear.")}
       ${grupo("Se escanearon antes", antes, "Llegaron a la bodega: si no están, salieron sin escanear o se perdieron.")}
       ${grupo("Devueltos", devs, "Volvieron de un repartidor: si no están, quizá ya se le entregaron al proveedor sin acta.")}
       <div class="row cdAcc"><button type="button" id="cdAsignar">Salió con un repartidor…</button><button type="button" class="danger" id="cdCero">No está: poner en 0…</button></div>
       <p class="hint" id="cdN" role="status"></p>`
      : CD && CD.vistas.length ? `<p class="cdOk">✓ No falta nada: todo lo que la app tiene en bodega se contó.</p>` : ""}
     ${d.sobran.length ? `<h3>Sobran · ${d.sobran.length}</h3><p class="hint">Se escanearon y no se recibieron en la bodega (respondiste «no» o la guía es de otro lado). Revísalos: si son nuestros, escanéalos otra vez y responde «sí».</p><ul class="lista">${d.sobran.map(x => `<li class="paq"><div><b>${esc(x.g)}</b></div><div class="hint">${esc(x.txt)}</div></li>`).join("")}</ul>` : ""}
     ${resN ? `<p class="hint">Resueltos hoy en el cierre: ${resN} (están en el acta).</p>` : ""}`,
    [["Acta del cierre", () => verActaCierre(), "primary"], ["Cerrar", () => $("dlgLista").close()]]);
  kpis($("cdKpis"), [[d.app.length, "en bodega según la app"], [d.contadas.length, "contados", "ok"], [d.faltan.length, "faltan", d.faltan.length ? "warn" : ""], [d.sobran.length, "sobran", d.sobran.length ? "warn" : ""]]);
  $("cdScan").onclick = () => { $("dlgLista").close(); if(!CD) cdIniciar(); abrirEscaner(cfgCierre()); };
  $("cdEscribir").onclick = async () => { $("dlgLista").close(); if(!CD) cdIniciar(); await escribirGuia(cfgCierre()); pintarTodo(); abrirCierre(); };
  if($("cdReiniciar")) $("cdReiniciar").onclick = async () => {
    if(!await confirmar("Empezar de nuevo", "Se borra el conteo de hoy en este equipo (qué guías se contaron). Lo que ya se registró (recibidos, devueltos, puestos en 0) no se toca.", "Empezar de nuevo", true)) return;
    store.del(CD_KEY); CD = null; pintarTodo(); abrirCierre();
  };
  if(!d.faltan.length) return;
  const chks = () => [...$("ltBody").querySelectorAll("input[data-cd]")];
  const marcadas = () => chks().filter(c => c.checked).map(c => c.dataset.cd);
  const cuenta = () => { const n = marcadas().length; $("cdN").textContent = `${n} de ${chks().length} marcado(s)`; $("cdAsignar").disabled = $("cdCero").disabled = !n; };
  chks().forEach(c => c.onchange = cuenta); cuenta();
  $("cdTodos").onclick = () => { chks().forEach(c => c.checked = true); cuenta(); };
  $("cdNinguno").onclick = () => { chks().forEach(c => c.checked = false); cuenta(); };
  const sinContar = () => !CD || !CD.vistas.length;
  $("cdAsignar").onclick = async () => {
    const gs = marcadas(); if(!gs.length) return;
    if(!await asegurarNube("resolver el cierre del día")) return;
    const reps = repsActivos(); if(!reps.length){ toast("No hay repartidores activos."); return; }
    const v = await pedir({title: "Salieron sin escanear", msg: `${gs.length} paquete(s) se fueron con un repartidor sin escanearlos. Quedan en ruta con él: se le liquidan y se le pagan como cualquier otro. Queda registrado con tu nombre y la hora.`,
      fields: [{id: "rid", label: "Repartidor", type: "select", options: [["", "Elige el repartidor…"], ...reps.map(r => [r.rid, r.nombre])]}],
      yes: "Pasar a ruta", check: x => x.rid ? "" : "Elige el repartidor."});
    if(!v) return;
    if(!CD) cdIniciar();
    let n = 0;
    for(const g of gs){
      const p = paq(g); if(!p || p.estado !== "BODEGA") continue;   // cambió mientras tanto (otro equipo)
      registrar("ASIGNADO", g, {rid: v.rid, motivo: "Salió sin escanear (cierre del día)", sinEsc: true, ...zonaParaRuta(p, v.rid)});
      CD.res.push({g, como: "asig", rid: v.rid, at: new Date().toISOString(), por: USER.name}); n++;
    }
    cdGuardar(); pintarTodo(); toast(`${n} paquete(s) pasan a ruta con ${repNombre(v.rid)}.`); abrirCierre();
  };
  $("cdCero").onclick = async () => {
    const gs = marcadas(); if(!gs.length) return;
    if(sinContar()){ toast("Primero cuenta la bodega: sin conteo, todo saldría como faltante."); return; }
    if(!await asegurarNube("resolver el cierre del día")) return;
    const todosLista = gs.every(g => { const p = paq(g); return p && sinEscanear(p); });
    const v = await pedir({title: "No están en la bodega", danger: true, yes: "Poner en 0",
      msg: `${gs.length} paquete(s) dejan de figurar en la bodega. Es un ajuste con número, tu nombre y la hora (se ve en ☰ → Poner en 0 → Ajustes anteriores, con acta, y se puede deshacer). Si alguno aparece, se recibe otra vez.`,
      fields: [{id: "mot", label: "Motivo", type: "select", options: CD_MOTIVOS, value: todosLista ? CD_MOTIVOS[0] : CD_MOTIVOS[2]}]});
    if(!v) return;
    const aj = CD.num;
    let n = 0;
    for(const g of gs){
      const p = paq(g); if(!p || p.estado !== "BODEGA") continue;
      registrar("FALTANTE", g, {aj, motivo: v.mot, cierre: true});
      CD.res.push({g, como: "cero", motivo: v.mot, aj, at: new Date().toISOString(), por: USER.name}); n++;
    }
    cdGuardar(); pintarTodo(); toast(`${n} paquete(s) puestos en 0 (${aj} · ${v.mot}).`); abrirCierre();
  };
}
/* ---- Acta del cierre ---- */
function datosCierre(){
  const d = datosConteo(), ahora = new Date().toISOString();
  const res = (CD ? CD.res : []).map(r => { const p = paq(r.g) || {guia: r.g, emp: ""}; return {...r, p, ahora: p.estado ? (ajusteDe(p) && ajusteDe(p).d.aj === r.aj ? "En 0" : ESTADOS[p.estado] || p.estado) : ""}; });
  return {num: CD ? CD.num : numAjuste().replace(/^AJ/, "CD"), fecha: fechaHora(CD ? CD.ini : ahora), por: CD ? CD.por : USER.name, gen: fechaHora(ahora), quien: USER.name,
    app: d.app.length, contados: d.contadas.length, faltan: d.faltan, sobran: d.sobran, res,
    asig: res.filter(r => r.como === "asig").length, cero: res.filter(r => r.como === "cero").length, cuadra: CD && CD.vistas.length && !d.faltan.length && !d.sobran.length};
}
function htmlCierre(d){
  const caja = (n, t, cls) => `<div class="plBox ${cls || ""}"><b>${n}</b><span>${esc(t)}</span></div>`;
  const tb = (cab, filas) => `<table class="plTb"><thead><tr>${cab.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${filas || `<tr><td colspan="${cab.length}" class="plVacio">Ninguno.</td></tr>`}</tbody></table>`;
  return `<div class="pl" id="planilla">
    <header class="plHead"><div><div class="plMarca">${marcaSvg()}</div><h1>Acta de cierre del día</h1></div>
      <div class="plNum"><span>N.º</span><b>${esc(d.num)}</b><span>${esc(d.fecha)}</span></div></header>
    <section class="plInfo">
      <div><span>Contó</span><b>${esc(d.por)}</b></div>
      <div><span>Empezó</span><b>${esc(d.fecha)}</b></div>
      <div><span>Resultado</span><b>${d.cuadra ? (d.res.length ? `Cuadró después de resolver ${d.res.length}` : "Cuadró sin diferencias") : d.faltan.length || d.sobran.length ? "Con diferencias" : "Sin conteo"}</b></div>
    </section>
    <section class="plRes">${caja(d.app, "en bodega según la app", "tot")}${caja(d.contados, "contados")}${caja(d.faltan.length, "faltan sin resolver")}${caja(d.sobran.length, "sobran")}${caja(d.asig, "salieron sin escanear")}${caja(d.cero, "puestos en 0")}</section>
    <h3>Resueltos en el cierre (${d.res.length})</h3>
    ${tb(["#", "Guía", "Empresa", "Resolución", "Hora", "Ahora"], d.res.map((r, i) => `<tr><td class="c">${i + 1}</td><td class="g">${esc(r.g)}</td><td>${esc(r.p.emp || "")}</td><td>${esc(r.como === "asig" ? "Salió con " + repNombre(r.rid) : "En 0 · " + r.motivo)}</td><td>${esc(horaDe(r.at))}</td><td>${esc(r.ahora)}</td></tr>`).join(""))}
    <h3>Faltan sin resolver (${d.faltan.length})</h3>
    ${tb(["#", "Guía", "Empresa", "Proveedor · cargue", "Estaba"], d.faltan.map((p, i) => { const l = LOTES.get(p.recLote || p.espLote); return `<tr><td class="c">${i + 1}</td><td class="g">${esc(p.guia)}</td><td>${esc(p.emp || "")}</td><td>${esc([provDe(p), l && l.nombre].filter(Boolean).join(" · "))}</td><td>${esc(p.esDev ? "Devuelto" : sinEscanear(p) ? "Solo listado" : "Recibido")}</td></tr>`; }).join(""))}
    <h3>Sobran (${d.sobran.length})</h3>
    ${tb(["#", "Guía", "Qué es"], d.sobran.map((x, i) => `<tr><td class="c">${i + 1}</td><td class="g">${esc(x.g)}</td><td>${esc(x.txt)}</td></tr>`).join(""))}
    <section class="plFirmas">
      <div><span>Contó (bodega)</span><div class="plLinea"></div><small>Nombre: ${esc(d.por)}</small><small>Firma</small></div>
      <div><span>Revisó / autorizó</span><div class="plLinea"></div><small>Nombre: ______________________</small><small>Firma</small></div>
    </section>
    <p class="plPie">Conteo físico de la bodega comparado con la app. Lo puesto en 0 se puede deshacer en ☰ → Poner en 0 → Ajustes anteriores (${esc(d.num)}). Documento de control interno · generado ${esc(d.gen)} por ${esc(d.quien)}</p>
  </div>`;
}
const textoCierre = d => `${MARCA.nombre} · Cierre del día ${d.num} · ${d.fecha} · contó ${d.por}\n` +
  `Según la app ${d.app} · contados ${d.contados} · faltan ${d.faltan.length} · sobran ${d.sobran.length} · salieron sin escanear ${d.asig} · puestos en 0 ${d.cero}` +
  (d.cuadra ? "\n✓ Cuadró" : "") +
  (d.res.length ? "\nResueltos:\n" + d.res.map((r, i) => `${i + 1}. ${r.g} · ${r.como === "asig" ? "salió con " + repNombre(r.rid) : "en 0 (" + r.motivo + ")"}`).join("\n") : "") +
  (d.faltan.length ? "\nFaltan sin resolver:\n" + d.faltan.map((p, i) => `${i + 1}. ${p.guia}${provDe(p) ? " · " + provDe(p) : ""}`).join("\n") : "") +
  (d.sobran.length ? "\nSobran:\n" + d.sobran.map((x, i) => `${i + 1}. ${x.g} · ${x.txt}`).join("\n") : "");
function verActaCierre(){
  cdCargar();
  const d = datosCierre();
  mostrarListado("Acta de cierre " + d.num, htmlCierre(d),
    [["Imprimir / PDF", () => window.print(), "primary"],
     ["Compartir (WhatsApp)", async () => { const t = textoCierre(d); try{ if(navigator.share){ await navigator.share({title: "Cierre del día " + d.num, text: t}); return; } window.open("https://wa.me/?text=" + encodeURIComponent(t), "_blank", "noopener"); }catch(e){ if(!e || e.name !== "AbortError") toast("No se pudo compartir."); } }],
     ["Copiar texto", async () => { try{ await navigator.clipboard.writeText(textoCierre(d)); toast("Acta copiada."); }catch(e){ toast("No se pudo copiar."); } }],
     ["Volver al conteo", () => { $("dlgLista").classList.remove("conPlanilla"); abrirCierre(); }]]);
  $("dlgLista").classList.add("conPlanilla");
  $("dlgLista").addEventListener("close", () => $("dlgLista").classList.remove("conPlanilla"), {once: true});
}
$("cdAbrir").onclick = async () => { if(await asegurarNube("contar la bodega")){ pintarTodo(); abrirCierre(); } };
$("btnCierre").onclick = () => { $("hdrMenu").hidden = true; $("cdAbrir").click(); };
