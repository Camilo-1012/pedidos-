/* Aviso al cliente con hora de llegada y «Parquea una vez» (entregas a pie agrupadas). */
"use strict";

/* ============ Aviso al cliente ============
   WhatsApp: se abre el chat directo con el número (wa.me), sin guardar el contacto; el mensaje va escrito y solo se
   toca Enviar. SMS como alternativa. La hora sale del ritmo real del día o, al inicio, del tiempo de manejo + 4 min. */
const AVISO_N = 3, SERVICIO_MIN = 4;
const r5 = t => { const d = new Date(t); d.setSeconds(0,0); d.setMinutes(Math.round(d.getMinutes()/5)*5); return d.getTime(); };
const sube5 = t => { const d = new Date(t); if(d.getSeconds() || d.getMilliseconds()){ d.setSeconds(0,0); d.setMinutes(d.getMinutes()+1); } d.setMinutes(Math.ceil(d.getMinutes()/5)*5); return d.getTime(); };
/* Ritmo para el aviso: mediana de los últimos tiempos entre entregas seguidas, sin contar las pausas largas
   (almuerzo, volver a la bodega). dayPace() promedia desde la primera entrega y una pausa infla todas las horas. */
const AV_PAUSA_MIN = 40, AV_RITMO_N = 8;
function ritmoAviso(){
  const done = state.stops.filter(s=>s.status==="done" && s.doneAt).sort((a,b)=>a.doneAt-b.doneAt);
  const gaps = [];
  for(let i=1; i<done.length; i++){ const m = (done[i].doneAt - done[i-1].doneAt)/60000; if(m > 0.5 && m <= AV_PAUSA_MIN) gaps.push(m); }
  if(!gaps.length) return null;
  const g = gaps.slice(-AV_RITMO_N).sort((a,b)=>a-b), k = g.length >> 1;
  return g.length % 2 ? g[k] : (g[k-1] + g[k]) / 2;
}
/* Franja que se le da al cliente, proporcional a lo que falta para llegar: cerca = franja corta; lejos = más margen,
   porque el error del cálculo crece con cada parada intermedia. Antes: 15 % (5 a 15 min); después: 30 % (10 a 30 min).
   Nunca empieza antes de la hora actual y siempre deja al menos 10 min. */
function ventanaAviso(eta, ahora){
  const falta = Math.max(0, (eta - ahora)/60000);
  const antes = Math.min(15, Math.max(5, falta*0.15)), despues = Math.min(30, Math.max(10, falta*0.30));
  let desde = r5(eta - antes*60000), hasta = r5(eta + despues*60000);
  if(desde < ahora) desde = sube5(ahora);
  if(hasta - desde < 10*60000) hasta = desde + 10*60000;
  return {desde, hasta};
}
function etaProximos(n, ahora = Date.now()){
  const ritmo = ritmoAviso();
  const list = state.stops.filter(s=>s.status==="pend" && !s.example).slice(0, n);
  const out = []; let t = ahora, prev = currentOrigin();
  for(const s of list){
    let min;
    if(out.length && ritmo != null) min = ritmo;                                // ritmo real reciente (manejo + entrega)
    else {
      const lc = prev ? legCost(prev, s) : null;
      const manejo = lc && lc.sec != null ? lc.sec/60 : (prev && prev.x != null && s.x != null ? gridDist(prev, s)*segCuadra()/60 : 6);   // LASTM.D ya trae el ajuste de moto
      min = manejo + (out.length ? SERVICIO_MIN : 0);
    }
    t += min*60000;
    out.push({s, eta: t, ...ventanaAviso(t, ahora)});
    prev = s;
  }
  return out;
}
const horaCorta = t => new Date(t).toLocaleTimeString("es-CO", {hour:"numeric", minute:"2-digit"}).replace(/\s?a\.?\s?m\.?/i," a. m.").replace(/\s?p\.?\s?m\.?/i," p. m.");
// Empresa que aparece en el mensaje («el domiciliario de Temu»). Se puede cambiar en la ventana de Avisar.
const empresa = ()=> (state.empresa == null ? "Temu" : state.empresa).trim();
function avisoTexto(x){
  const s = x.s, nombre = s.name ? " " + titleCase(s.name.split(" ")[0]) : "", emp = empresa();
  return `Hola${nombre}, le escribe el domiciliario${emp ? " de " + emp : ""}. Voy en camino con su pedido para ${s.label || s.addr}${s.unit ? " (" + s.unit + ")" : ""}. ` +
    `Llego aproximadamente entre las ${horaCorta(x.desde)} y las ${horaCorta(x.hasta)}`.replace(/\.?$/, ".") + " ¿Hay alguien para recibir?";
}
let avisoTimer = null, avisoFirma = "";
const firmaDe = l => l.map(x=>x.s.id + ":" + x.desde + "-" + x.hasta + ":" + (x.s.avisadoAt||0)).join("|");
function renderAviso(){
  const box = $("avList"), ahora = Date.now(), lista = etaProximos(AVISO_N, ahora);
  avisoFirma = firmaDe(lista);
  box.innerHTML = "";
  if(!lista.length){ box.innerHTML = '<p class="hint">No hay entregas pendientes.</p>'; return; }
  for(const x of lista){
    const s = x.s, tel = cleanPhone(s.phone), r = document.createElement("div");
    r.className = "found" + (s.avisadoAt ? " done" : "");
    r.innerHTML = `<div class="addr"></div><div class="hint" style="margin:0"></div><div class="row" style="gap:6px"></div>`;
    r.querySelector(".addr").textContent = `${stopNum(s)}. ${s.label || s.addr}`;
    r.querySelector(".hint").textContent = [s.name, `llega entre ${horaCorta(x.desde)} y ${horaCorta(x.hasta)}`, s.avisadoAt ? `✓ avisado ${horaCorta(s.avisadoAt)}` : "", !tel ? "sin teléfono" : ""].filter(Boolean).join(" · ");
    const acts = r.querySelector(".row");
    if(tel){
      // La hora se calcula otra vez en el momento de tocar: el enlace no queda con la hora en que se abrió la ventana.
      const fresco = ()=> etaProximos(AVISO_N).find(y=>y.s===s) || x;
      const marcar = ()=>{ s.avisadoAt = Date.now(); save(); setTimeout(renderAviso, 300); render(); };
      const wa = document.createElement("a"); wa.className = "btn small dark"; wa.textContent = "WhatsApp";
      wa.href = "https://wa.me/57" + tel + "?text=" + encodeURIComponent(avisoTexto(x)); wa.target = "_blank"; wa.rel = "noopener";
      wa.onclick = ()=>{ wa.href = "https://wa.me/57" + tel + "?text=" + encodeURIComponent(avisoTexto(fresco())); marcar(); };
      const sms = document.createElement("a"); sms.className = "btn small"; sms.textContent = "SMS";
      sms.href = "sms:+57" + tel + "?body=" + encodeURIComponent(avisoTexto(x));
      sms.onclick = ()=>{ sms.href = "sms:+57" + tel + "?body=" + encodeURIComponent(avisoTexto(fresco())); marcar(); };
      acts.append(wa, sms);
    } else {
      const ed = document.createElement("button"); ed.type = "button"; ed.className = "small"; ed.textContent = "Agregar teléfono";
      ed.onclick = ()=>{ $("dlgAviso").close(); openEdit(s); };
      acts.append(ed);
    }
    box.appendChild(r);
  }
  const ritmo = ritmoAviso(), desde = currentOrigin();
  $("avInfo").textContent =
    `Calculado a las ${horaCorta(ahora)} (se actualiza solo). Hora = la hora de ahora + el tiempo de manejo desde ${desde && desde.gps ? "tu ubicación GPS" : desde && desde.id ? "tu última entrega" : "el punto de salida"}` +
    (ritmo != null ? ` y tu ritmo reciente (${Math.round(ritmo)} min por parada, sin contar pausas de más de ${AV_PAUSA_MIN} min).` : ` + ${SERVICIO_MIN} min por cada entrega antes (desde la 2.ª entrega del día se usa tu ritmo real).`) +
    " La franja es más amplia cuanto más lejos está la llegada." +
    " Úsalo cuando ya vas en ruta: si avisas antes de salir, las horas quedan muy temprano." +
    " WhatsApp abre el chat sin guardar el contacto. Si dice que el número «no existe en WhatsApp», ese cliente no tiene WhatsApp con ese número: usa SMS.";
}
function abrirAviso(){
  $("avEmpresa").value = empresa(); renderAviso(); $("dlgAviso").showModal();
  // Mientras la ventana está abierta, las horas siguen el reloj (solo se redibuja si cambia alguna franja).
  clearInterval(avisoTimer);
  avisoTimer = setInterval(()=>{ if(!$("dlgAviso").open){ clearInterval(avisoTimer); return; } if(firmaDe(etaProximos(AVISO_N)) !== avisoFirma) renderAviso(); }, 20000);
}
document.getElementById("dlgAviso").addEventListener("close", ()=>{ clearInterval(avisoTimer); avisoTimer = null; });
document.getElementById("avEmpresa").addEventListener("change", e=>{ state.empresa = e.target.value.trim(); save(); renderAviso(); });
document.getElementById("btnAviso").onclick = abrirAviso;
document.getElementById("dvAviso").onclick = abrirAviso;

/* ============ Parquea una vez ============
   Paradas seguidas en la ruta que quedan a pie (≤ 130 m de la primera y de la anterior), o en el mismo conjunto:
   se parquea una sola vez y se entregan caminando. No cambia el orden (el optimizador ya las deja juntas). */
const PARQUEO_M = 130;
function metrosEntre(a, b){
  if(a.lat != null && b.lat != null && a.lng != null && b.lng != null) return meters(a, b);
  if(a.x != null && b.x != null) return (Math.abs(a.x-b.x) + Math.abs(a.y-b.y)) * 100;   // ≈ 100 m por cuadra
  return Infinity;
}
const conjuntoDe = s => { const m = (s.unit||"").match(/^([^,]+)/); return s.type === "conjunto" && m ? norm(m[1]) : ""; };
function gruposParqueo(){
  const pend = state.stops.filter(s=>s.status==="pend" && !s.example && s.x != null);
  const grupos = []; let g = null;
  for(const s of pend){
    const mismoConj = g && conjuntoDe(s) && conjuntoDe(s) === conjuntoDe(g.miembros[0]);
    if(g && (mismoConj || (metrosEntre(g.miembros[0], s) <= PARQUEO_M && metrosEntre(g.miembros[g.miembros.length-1], s) <= PARQUEO_M))){ g.miembros.push(s); continue; }
    if(g && g.miembros.length > 1) grupos.push(g);
    g = {miembros:[s]};
  }
  if(g && g.miembros.length > 1) grupos.push(g);
  for(const gr of grupos){
    gr.radio = Math.round(Math.max(...gr.miembros.map(m=>metrosEntre(gr.miembros[0], m))) / 10) * 10;
    gr.pedidos = gr.miembros.reduce((a,m)=>a+(m.qty||1), 0);
    gr.conjunto = conjuntoDe(gr.miembros[0]) && gr.miembros.every(m=>conjuntoDe(m)===conjuntoDe(gr.miembros[0])) ? gr.miembros[0].unit.split(",")[0].trim() : "";
  }
  return grupos;
}
function textoParqueo(gr){
  return gr.conjunto
    ? `Parquea una vez en ${gr.conjunto}: ${gr.miembros.length} entregas (${gr.pedidos} pedidos)`
    : `Parquea una vez: ${gr.miembros.length} entregas a pie (${gr.pedidos} pedidos, en ≈ ${Math.max(gr.radio, 50)} m)`;
}
