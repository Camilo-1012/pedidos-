/* v3.17: «Celulares del equipo». Cada equipo reporta cómo va su sincronización y el administrador lo ve en ☰ → Equipo,
   con un aviso en la cabecera cuando uno tiene lecturas atascadas. Caso real (11 dic): un celular se quedó con 435
   lecturas sin subir y nadie lo supo hasta que los conteos no cuadraron.
   - Reporte: después de cada intento de sincronizar, TAMBIÉN si falló (el reporte es una fila pequeña y pasa aunque un
     lote grande de lecturas no pase). Máximo uno por minuto, o de inmediato si cambia el estado. Si no se puede
     reportar no pasa nada: la sincronización no depende de esto.
   - Un equipo sin internet o con la app cerrada no puede avisar: sale «sin reportar» con lo último que se supo.
   - Se mandan edades en minutos, no horas del celular: un celular con la hora mala no daña la lista.
   Supabase: supabase/celulares.sql (solo funciones; el permiso de administrador lo decide el servidor). Sin guías ni
   datos del cliente. */
"use strict";
const CEL_CADA = 60000, CEL_REINTENTO = 600000;   // cada cuánto reporta · cada cuánto reintenta si falta el script
const CEL_ATASCO = 10, CEL_CALLADO = 15;          // minutos: lectura esperando = atasco · sin reportar = callado
let celUlt = 0, celClave = "", celFaltaAt = 0, celModelo = "", celLista = null, celLeido = 0, celError = "", celLeyendo = null, celEnviando = null;

const celTipo = () => { const ua = navigator.userAgent;
  if(/iPad/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) return "Tableta";
  return /Android|iPhone/.test(ua) ? "Celular" : "Computador"; };
const celNombre = () => { const ua = navigator.userAgent, pc = /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  const extra = celModelo || (celTipo() === "Computador" ? pc : ""); return celTipo() + (extra ? " · " + extra : ""); };
try{ navigator.userAgentData && navigator.userAgentData.getHighEntropyValues(["model"]).then(x => { celModelo = String(x.model || "").slice(0, 30); }).catch(() => {}); }catch(e){}

const celFaltaScript = e => e.status === 404 || e.code === "PGRST202" || e.code === "42883";
const minDesde = t => Math.max(0, Math.floor((Date.now() - t) / 60000));
function miEstadoCel(){
  const pend = pendientesSubir(), lim = Date.now() - 3 * 864e5;
  const rech = [...EV.values()].filter(e => e.sub === 2 && new Date(e.at).getTime() > lim).length;
  return {dev: DEV_ID, usuario: USER.name, equipo: celNombre(), ver: APP_VERSION, pend: pend.length, rech,
    vieja_min: pend.length ? minDesde(new Date(pend[0].at).getTime()) : null, sinc_min: sync.last ? minDesde(sync.last) : null, err: (sync.err || "").slice(0, 200)};
}
// Se llama al terminar cada sincronización (09-sync.js). Nunca lanza error.
async function reportarCelular(forzar){
  if(!syncOn() || !navigator.onLine || (celFaltaAt && Date.now() - celFaltaAt < CEL_REINTENTO)) return;
  const x = miEstadoCel(), clave = [x.pend > 0, x.rech, !!x.err, x.ver, x.usuario, x.equipo].join("|");
  if(!forzar && clave === celClave && Date.now() - celUlt < CEL_CADA) return;
  celUlt = Date.now(); celClave = clave;
  celEnviando = sb("rpc/bodega_reportar_celular", {method:"POST", body:JSON.stringify({p: x})}).then(() => { celFaltaAt = 0; }, e => { celClave = ""; if(celFaltaScript(e)) celFaltaAt = Date.now(); });
  await celEnviando; celEnviando = null;
}
const esAdminNube = () => syncOn() && sync.rol === "admin";
function leerCelulares(forzar){
  if(!esAdminNube() || !navigator.onLine){ pintarCelulares(); return Promise.resolve(); }
  if(celLeyendo) return forzar ? celLeyendo.then(() => leerCelulares(true)) : celLeyendo;
  if(!forzar && Date.now() - celLeido < CEL_CADA) return Promise.resolve();
  celLeido = Date.now();
  celLeyendo = (async () => {
    if(celEnviando) await celEnviando;   // que la lista ya traiga el reporte de este equipo
    try{ celLista = {at: Date.now(), filas: await sb("rpc/bodega_celulares_estado", {method:"POST", body:"{}"}) || []}; celError = ""; }
    catch(e){ celError = celFaltaScript(e) ? "Falta activar esta función en la nube: correr supabase/celulares.sql en Supabase." : "No se pudo leer la lista (" + (e.message || e) + ")."; }
    finally{ celLeyendo = null; pintarCelulares(); }
  })();
  return celLeyendo;
}
// Si la lista se leyó antes del primer reporte de este equipo, se vuelve a leer de una vez (sin esperar el minuto).
const trasSincronizar = () => reportarCelular().then(() => leerCelulares(!!celLista && !celError && !celLista.filas.some(f => f.dev === DEV_ID && f.reporta)));

const txtMin = m => m < 1 ? "ahora" : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.floor(m / 60)} h` : `hace ${Math.floor(m / 1440)} día(s)`;
/* Estado de un equipo: mal = lecturas atascadas o rechazadas (hay que actuar) · pend = subiendo · calla = no reporta y
   lo último fue bien (app cerrada o sin internet) · viejo = versión que no reporta · ok. */
function estadoCel(x){
  if(!x.reporta) return {k: "viejo", t: "Sin actualizar", d: `Subió lecturas ${txtMin(x.hace_min)}, pero su versión no reporta el estado.`, q: "En ese equipo: ☰ → Más opciones → «Buscar actualización»."};
  const calla = x.hace_min >= CEL_CALLADO, espera = (x.vieja_min || 0) + x.hace_min, sinc = x.sinc_min == null ? null : x.sinc_min + x.hace_min;
  if(x.rech) return {k: "mal", t: "Lecturas rechazadas", d: `${x.rech} lectura(s) no las aceptó la nube${x.pend ? ` · ${x.pend} sin subir` : ""}.`, q: "Revisa el rol de esa cuenta en ☰ → Personas."};
  if(x.pend && espera >= CEL_ATASCO) return {k: "mal", t: "No está sincronizando", d: `${x.pend} lectura(s) sin subir, la más vieja ${txtMin(espera)}${calla ? " (último dato conocido)" : ""}.`,
    q: calla ? "Abre la app en ese equipo con internet y espera «✓ Sinc. ahora». No liquides con otro equipo antes." : "En ese equipo: ☰ → Equipo → «Sincronizar ahora»."};
  if(x.err && !calla && (sinc == null || sinc >= CEL_ATASCO)) return {k: "mal", t: "La nube le da error", d: sinc == null ? "Nunca ha sincronizado." : `Última sincronización buena ${txtMin(sinc)}.`, q: "En ese equipo: ☰ → Equipo → «Sincronizar ahora»; si sigue, desconectar y volver a conectar."};
  if(calla) return {k: "calla", t: "Sin reportar", d: "Tenía todo subido. App cerrada o sin internet: si está escaneando, sus lecturas aún no han llegado.", q: ""};
  if(x.pend) return {k: "pend", t: "Subiendo", d: `${x.pend} lectura(s) por subir.`, q: ""};
  return {k: "ok", t: "Al día", d: "Todo subido.", q: ""};
}
const CEL_ORDEN = {mal: 0, viejo: 1, pend: 2, calla: 3, ok: 4};
function pintarCelulares(){
  const box = $("tmCels"), av = $("celAviso"), on = esAdminNube();
  box.hidden = !on;
  const pas = celLista ? minDesde(celLista.at) : 0;
  const l = on && celLista ? celLista.filas.map(f => { const x = {...f, hace_min: f.hace_min + pas}; return {x, e: estadoCel(x)}; })
    .sort((a, b) => CEL_ORDEN[a.e.k] - CEL_ORDEN[b.e.k] || a.x.hace_min - b.x.hace_min) : [];
  // El aviso no incluye este equipo: su estado ya sale en el indicador de sincronización.
  const mal = l.filter(o => o.e.k === "mal" && o.x.dev !== DEV_ID);
  av.hidden = !mal.length;
  if(mal.length){ const o = mal[0]; av.textContent = `⚠ ${o.x.usuario || o.x.cuenta || "Un equipo"}: ${o.e.t.toLowerCase()}${o.x.pend ? ` · ${o.x.pend} sin subir` : ""}${mal.length > 1 ? ` · y ${mal.length - 1} equipo(s) más` : ""} · Ver`; }
  if(!on || !$("dlgTeam").open) return;
  $("celNota").textContent = celError || (!celLista ? "Leyendo…" : `${l.filter(o => o.e.k === "ok").length} de ${l.length} al día · actualizado a las ${horaDe(new Date(celLista.at).toISOString())}${navigator.onLine ? "" : " (sin internet)"}`);
  $("celLista").innerHTML = l.map(({x, e}) => `<li class="cel cel-${e.k}" data-dev="${esc(x.dev)}">
    <div class="celCab"><b>${esc(x.usuario || x.cuenta || "Sin nombre")}</b><span class="celEst">${esc(e.t)}</span></div>
    <div class="celDet">${esc(e.d)}</div>${e.q ? `<div class="celQue">${esc(e.q)}</div>` : ""}
    <div class="hint">${[x.equipo || "Equipo " + x.dev, x.dev === DEV_ID ? "este equipo" : "", x.ver ? "v" + x.ver + (x.ver !== APP_VERSION ? " (distinta a la de aquí)" : "") : "", x.reporta ? "reportó " + txtMin(x.hace_min) : ""].filter(Boolean).map(esc).join(" · ")}</div></li>`).join("");
}
$("celVer").onclick = async () => { $("celVer").disabled = true; await reportarCelular(true); await leerCelulares(true); $("celVer").disabled = false; };
$("celAviso").onclick = () => { abrirEquipo(); $("tmCels").scrollIntoView({block: "start"}); };
