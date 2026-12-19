/* v3.14: el orden de la ruta queda igual en todos los equipos de la misma persona (computador ↔ celular).
   Cuando el repartidor ORDENA (Ordenar ruta o cambiar cómo se ordena, Orden manual, cambiar el número, ▲▼, subir el
   Excel), el orden completo de las pendientes y sus números se sube a una sola fila (tabla ruta_orden, una por persona,
   supabase/ruta-orden.sql). Los demás equipos la leen en su ciclo de 10 s (doSync, js/11-equipo.js) y la aplican tal cual.
   Reglas:
   - Gana el último orden (hora del servidor). Si este equipo tenía un orden sin subir y llega uno MÁS NUEVO, se aplica el
     que llegó; si el de aquí es más nuevo, se sube el de aquí.
   - Solo se sube lo que ordenó el repartidor: lo automático (pedido nuevo, señal, GPS) no se sube; así un equipo atrasado
     no pisa el orden nuevo del otro.
   - Paradas que solo existen aquí (aún no llegan al otro equipo) se quedan junto a la que tenían antes.
   - No se aplica mientras se está ordenando, en «Orden manual» o con un diálogo de orden abierto: se reintenta en el
     siguiente ciclo.
   - Si la tabla no existe (falta correr el script), todo sigue como antes (cada equipo con su orden) y se avisa en Equipo.
   Ley 1581: solo viajan ids y números de parada. */
"use strict";
const ORD_DEV_KEY = "rutaEntregas.dev.v1";
const ORD_DEV = (()=>{ let d = store.get(ORD_DEV_KEY); if(!d){ d = "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); store.set(ORD_DEV_KEY, d); } return d; })();
const ORD_DONDE = /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent) ? "celular" : "computador";
const ORD_REINTENTO = 60000;   // sin la tabla: volver a probar cada minuto (una consulta pequeña)

// Lo llaman las acciones con las que el repartidor ordena (02-ruta optimize, 05-pantalla, 21-ruta-excel).
function ordenPropio(){
  if(typeof syncOn !== "function" || !syncOn()) return;
  sync.ordPend = Date.now(); saveSync();
  if(typeof onStateSaved === "function") onStateSaved();   // sube en ~4 s (agrupa varios toques)
}
function ordenPendientes(){ return state.stops.filter(s=>s.status !== "done" && !s.example); }
function ordenDatos(at){
  const pend = ordenPendientes(), nums = {};
  for(const s of pend) if(s.num) nums[s.id] = s.num;
  return {v: 1, ids: pend.map(s=>s.id), nums, manual: !!state.ordenManual, sug: state.suggestedIds || null,
    at: new Date(at || Date.now()).toISOString(), dev: ORD_DEV, donde: ORD_DONDE, por: (sync && sync.nombre) || ""};
}
// Hay algo en curso que no se debe mover bajo los dedos del repartidor.
function ordenOcupado(){
  return !!(typeof optimizing !== "undefined" && optimizing) || !!(typeof tocando !== "undefined" && tocando) ||
    ["dlgPuesto", "dlgRutaXls"].some(id=>{ const d = document.getElementById(id); return d && d.open; });
}
// Aplica el orden que llegó. Devuelve true si algo cambió.
function ordenAplicar(data){
  if(!data || !Array.isArray(data.ids)) return false;
  const pend = ordenPendientes(), pos = new Map(data.ids.map((id, i)=>[id, i]));
  const antes = pend.map(s=>s.id + ":" + s.num).join();
  const conocidas = pend.filter(s=>pos.has(s.id)).sort((a, b)=>pos.get(a.id) - pos.get(b.id));
  if(!conocidas.length) return false;
  // Las que solo están aquí: detrás de la conocida que tenían antes (o al principio si no había ninguna antes).
  const tras = new Map(); let prev = "";
  for(const s of pend){ if(pos.has(s.id)) prev = s.id; else { const l = tras.get(prev); l ? l.push(s) : tras.set(prev, [s]); } }
  const nuevo = [...(tras.get("") || [])];
  for(const s of conocidas){ nuevo.push(s); nuevo.push(...(tras.get(s.id) || [])); }
  const ejemplos = state.stops.filter(s=>s.example && s.status !== "done");
  recomponer([...nuevo, ...ejemplos]);
  const nums = data.nums || {};
  for(const s of nuevo) if(nums[s.id]) s.num = nums[s.id];
  numerar();   // sin la ruta en curso: 1, 2, 3… en el orden nuevo; con la ruta en curso: completa faltantes o repetidos
  state.ordenManual = !!data.manual;
  const vivas = new Set(state.stops.map(s=>s.id));
  state.suggestedIds = [...new Set([...(data.sug || []), ...data.ids])].filter(id=>vivas.has(id));
  return antes !== ordenPendientes().map(s=>s.id + ":" + s.num).join();
}
const ordenFaltaTabla = e=>/ruta_orden|schema cache|does not exist|HTTP 404/i.test((e && e.message) || "");
// Se llama en cada sincronización del equipo (doSync). No frena el resto de la sincronización si falla.
async function ordenSync(){
  if(!syncOn()) return;
  if(sync.ordFalta && Date.now() - sync.ordFalta < ORD_REINTENTO) return;
  try{
    const filas = await sb(`ruta_orden?select=data,updated_at&owner=eq.${sync.uid}`);
    if(sync.ordFalta){ sync.ordFalta = 0; renderSync(); }
    const f = filas && filas[0], nueva = f && f.updated_at > (sync.ordAt || "");
    const deOtro = nueva && f.data && f.data.dev !== ORD_DEV;
    if(nueva && !deOtro) sync.ordAt = f.updated_at;
    // 1) Orden hecho aquí sin subir: se sube, salvo que el que llegó sea más nuevo (gana el último).
    if(sync.ordPend && !(deOtro && Date.parse(f.data.at) > sync.ordPend)){
      const r = await sb("ruta_orden?on_conflict=owner", {method: "POST",
        headers: {Prefer: "resolution=merge-duplicates,return=representation"},
        body: JSON.stringify({owner: sync.uid, data: ordenDatos(sync.ordPend)})});
      sync.ordPend = 0;
      if(r && r[0] && r[0].updated_at) sync.ordAt = r[0].updated_at;
      return;
    }
    // 2) Orden nuevo de otro equipo: se aplica (si no hay nada en curso; si no, en el siguiente ciclo).
    if(deOtro){
      if(ordenOcupado()) return;
      sync.ordPend = 0; sync.ordAt = f.updated_at;
      if(ordenAplicar(f.data)){
        saveSilently(); render();
        const ns = ordenPendientes().map(s=>s.num).filter(Boolean);
        toast(`Ruta ordenada en tu ${f.data.donde || "otro equipo"}: aplicada aquí` + (ns.length ? ` (paradas ${Math.min(...ns)} a ${Math.max(...ns)}).` : "."));
      }
    }
  }catch(e){
    if(ordenFaltaTabla(e)){ sync.ordFalta = Date.now(); renderSync(); return; }
    console.warn("Orden de la ruta: no se pudo sincronizar", e);   // se reintenta en el siguiente ciclo
  }
}
function ordenEstadoTxt(){
  if(!syncOn()) return "";
  return sync.ordFalta ? " Orden de la ruta: cada equipo tiene el suyo (falta activar la tabla ruta_orden en Supabase)."
    : " El orden de la ruta se comparte con tus otros equipos.";
}
