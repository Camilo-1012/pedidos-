/* Estado de la jornada y optimización del orden de entrega. */
"use strict";
/* ============ Estado ============ */
let state = store.get(KEY) || {stops:[], start:"", byZone:false, seeded:false};
if(!state.seeded && state.stops.length===0){
  // Ejemplos visibles al abrir por primera vez (se pueden borrar)
  const ex = [
    ["Calle 145 # 103B-90","Zona 49"],["Carrera 91 # 147-20","Zona 49"],["Calle 138 # 100-15","Zona 18"],
    ["Calle 143 # 151B-23","Zona 18"],["Carrera 104 # 152-30","Zona 49"],["Calle 132 # 111A-40","Zona 18"]
  ];
  state.stops = ex.map(([a,z],i)=>mkStop({addr:a,zone:z.replace("Zona ",""),name:"Ejemplo "+(i+1),example:true}));
  state.seeded = true;
}
function mkStop(d){
  const p = parseAddress(d.addr);
  return {id:Date.now().toString(36)+Math.random().toString(36).slice(2,7), addr:d.addr||"", name:d.name||"", phone:d.phone||"",
    zone:d.zone||"", barrio:d.barrio||"", guia:d.guia||"", qty:Math.max(1,Math.min(99,parseInt(d.qty,10)||1)), type:d.type||"casa", unit:d.unit||"", notes:d.notes||"", raw:d.raw||"", example:!!d.example,
    x:p?p.x:null, y:p?p.y:null, label:p?p.label:"", status:"pend", created: Date.now() + (mkStop.seq = (mkStop.seq||0)+1)/1000};
}
function save(){
  numerar();
  store.set(KEY,state);
  // Equipo en la nube: programa la subida de los cambios (ver js/11-equipo.js).
  if(typeof onStateSaved === "function") onStateSaved();
}

/* ============ Optimización de ruta ============ */
// Distancia en "cuadras": la ciudad es una cuadrícula, así que se suma lo recorrido en calles y en carreras
// (distancia Manhattan), que se parece más a lo que anda un carro o una moto que la línea recta.
// Sin calles reales, cruzar una avenida principal de la zona (Calle 132, 139, 145, 153) se penaliza con ≈ 2 cuadras:
// hay que buscar el semáforo o el puente, no se cruza por cualquier cuadra.
// (Se probó una penalidad menor para moto y daba rutas peores en el banco de pruebas: se usa la misma para ambos.)
const CROSS_PENALTY = 2;
const esMoto = ()=>typeof state !== "undefined" && state && state.vehiculo === "moto";
// A pie: el orden se calcula con caminos peatonales (sin sentidos de las vías) y tiempos de caminar.
const esPie = ()=>typeof state !== "undefined" && state && state.vehiculo === "pie";
const vehTxt = ()=>esPie() ? "a pie" : esMoto() ? "en moto" : "en carro";
// Segundos por cuadra cuando no hay dato del mapa: ≈ 25 s manejando; ≈ 72 s caminando (100 m a 5 km/h).
const segCuadra = ()=>esPie() ? 72 : 25;
function gridDist(a,b){
  let d = Math.abs(a.x-b.x) + Math.abs(a.y-b.y);
  const st = typeof state !== "undefined" ? state : null;
  if(!st || !st.zone || st.zone.on !== false){
    const cuts = (st && st.zone && st.zone.cuts) || [132,139,145,153];
    const lo = Math.min(a.y,b.y), hi = Math.max(a.y,b.y);
    for(const c of cuts) if(lo < c && hi >= c) d += CROSS_PENALTY;
  }
  return d;
}
// Cuando hay internet se usa una matriz de tiempos reales en carro (segundos); IDX dice qué fila corresponde a cada punto.
let MATRIX = null; const IDX = new Map();
const dist = (a,b) => (MATRIX && IDX.has(a) && IDX.has(b)) ? MATRIX[IDX.get(a)][IDX.get(b)] : gridDist(a,b);
const KM_PER_UNIT = 0.1; // ~100 m por número de calle/carrera (aproximado)

// Costo total de un recorrido: desde el inicio (si hay), por todas las paradas y, si se pide, de vuelta al inicio.
function pathLen(start, path, back){
  if(!path.length) return 0;
  let L = 0, prev = start || path[0];
  for(const p of path){ L += dist(prev,p); prev = p; }
  if(back && start) L += dist(prev,start);
  return L;
}

/* ---- Núcleo del optimizador (por índices, con cálculo incremental) ----
   Se arma una sola vez la tabla de costos entre todos los puntos (C[i*N+j]); el inicio, si hay, es el índice 0.
   Los movimientos de mejora (2-opt, or-opt) calculan solo lo que cambia: cada intento cuesta O(1) en vez de recorrer
   toda la ruta. Así 99 paradas se ordenan en una fracción de segundo también en un celular. */
function tabla(start, pts){
  const all = start ? [start, ...pts] : pts.slice(), N = all.length, C = new Float64Array(N*N);
  for(let i=0;i<N;i++) for(let j=0;j<N;j++) C[i*N+j] = i===j ? 0 : dist(all[i], all[j]);
  return {all, N, C, s: start ? 0 : -1};
}
// Costo de un camino de índices P (sin el inicio), saliendo de s y, si back, volviendo a s.
function largo(T, P, back){
  const {C, N, s} = T; if(!P.length) return 0;
  let L = 0, prev = s >= 0 ? s : P[0];
  for(const i of P){ L += C[prev*N+i]; prev = i; }
  if(back && s >= 0) L += C[prev*N+s];
  return L;
}
function vecinoI(T, P0, first){
  const {C, N, s} = T, rest = new Set(P0), path = [];
  let cur = s;
  if(first != null){ path.push(first); rest.delete(first); cur = first; }
  else if(cur < 0){ cur = P0[0]; path.push(cur); rest.delete(cur); }
  while(rest.size){
    let bi = -1, bd = Infinity;
    for(const i of rest){ const d = C[cur*N+i]; if(d < bd){ bd = d; bi = i; } }
    path.push(bi); rest.delete(bi); cur = bi;
  }
  return path;
}
// 2-opt (para costos simétricos): invierte tramos cuando eso elimina un cruce o una vuelta innecesaria.
function twoOptI(T, P, back){
  const {C, N, s} = T, A = s >= 0 ? [s, ...P] : P.slice(), n = A.length;
  if(n < 4) return P;
  const end = back && s >= 0 ? s : -1;
  let improved = true, guard = 0;
  while(improved && guard++ < 500){
    improved = false;
    for(let i=1;i<n-1;i++){
      for(let k=i+1;k<n;k++){
        const a = A[i-1], b = A[i], c = A[k], d = k+1<n ? A[k+1] : end;
        const before = C[a*N+b] + (d>=0 ? C[c*N+d] : 0), after = C[a*N+c] + (d>=0 ? C[b*N+d] : 0);
        if(after < before - 1e-9){ for(let l=i,r=k;l<r;l++,r--){ const t=A[l]; A[l]=A[r]; A[r]=t; } improved = true; }
      }
    }
  }
  return s >= 0 ? A.slice(1) : A;
}
// 2-opt para costos asimétricos (ida ≠ vuelta): al invertir un tramo se recalcula su costo interno con sumas acumuladas.
function twoOptAsymI(T, P, back){
  const {C, N, s} = T, A = s >= 0 ? [s, ...P] : P.slice(), n = A.length;
  if(n < 4) return P;
  const end = back && s >= 0 ? s : -1;
  let improved = true, guard = 0;
  while(improved && guard++ < 200){
    improved = false;
    const fw = new Float64Array(n), bw = new Float64Array(n);   // fw[t] = Σ C[A[u],A[u+1]] u<t ; bw igual en reversa
    for(let t=1;t<n;t++){ fw[t] = fw[t-1] + C[A[t-1]*N+A[t]]; bw[t] = bw[t-1] + C[A[t]*N+A[t-1]]; }
    for(let i=1;i<n-1 && !improved;i++){
      for(let k=i+1;k<n;k++){
        const a = A[i-1], b = A[i], c = A[k], d = k+1<n ? A[k+1] : end;
        const before = C[a*N+b] + (fw[k]-fw[i]) + (d>=0 ? C[c*N+d] : 0);
        const after  = C[a*N+c] + (bw[k]-bw[i]) + (d>=0 ? C[b*N+d] : 0);
        if(after < before - 1e-9){ for(let l=i,r=k;l<r;l++,r--){ const t=A[l]; A[l]=A[r]; A[r]=t; } improved = true; break; }
      }
    }
  }
  return s >= 0 ? A.slice(1) : A;
}
// Or-opt: saca tramos de 1 a 3 paradas y los reubica donde menos desvío causen (también al revés). Vale con costos asimétricos.
function orOptI(T, P0, back){
  const {C, N, s} = T, P = P0.slice(), n = P.length;
  if(n < 2) return P;
  const end = back && s >= 0 ? s : -1;
  const c = (a,b)=> (a < 0 || b < 0) ? 0 : C[a*N+b];
  let improved = true, guard = 0;
  while(improved && guard++ < 2000){
    improved = false;
    for(let len=1; len<=3 && !improved; len++){
      for(let i=0; i+len<=n && !improved; i++){
        const f = P[i], l = P[i+len-1];
        const prev = i>0 ? P[i-1] : s, next = i+len<n ? P[i+len] : end;
        let inF = 0, inR = 0; for(let t=i;t<i+len-1;t++){ inF += C[P[t]*N+P[t+1]]; inR += C[P[t+1]*N+P[t]]; }
        const quitar = c(prev,f) + inF + c(l,next) - c(prev,next);   // lo que se ahorra al sacar el tramo
        // Posiciones de inserción: entre R[j-1] y R[j] del camino sin el tramo (R virtual: P sin i..i+len-1).
        const m = n - len;
        for(let j=0; j<=m && !improved; j++){
          if(j === i) continue;   // misma posición
          const ra = j===0 ? s : (j-1 < i ? P[j-1] : P[j-1+len]);
          const rb = j===m ? end : (j < i ? P[j] : P[j+len]);
          const base = c(ra,rb);
          const poner = c(ra,f) + inF + c(l,rb) - base;
          if(poner - quitar < -1e-9){
            const seg = P.splice(i, len); P.splice(j, 0, ...seg); improved = true; break;
          }
          if(len > 1){
            const ponerR = c(ra,l) + inR + c(f,rb) - base;
            if(ponerR - quitar < -1e-9){
              const seg = P.splice(i, len).reverse(); P.splice(j, 0, ...seg); improved = true; break;
            }
          }
        }
      }
    }
  }
  return P;
}
function polishI(T, P, back){
  let Q = twoOptI(T, P, back);
  for(let r=0;r<4;r++){
    const before = largo(T, Q, back);
    Q = twoOptI(T, orOptI(T, Q, back), back);
    if(largo(T, Q, back) >= before - 1e-9) break;
  }
  return Q;
}
// Barrido por franjas: recorre la zona en franjas de calles (o de carreras) yendo y viniendo, como se reparte a mano.
function sweepsI(T, idx){
  const out = [], all = T.all;
  for(const axis of ["y","x"]){
    const other = axis==="y" ? "x" : "y";
    for(const w of [2,3,4,6,8,12]){
      for(const dir of [1,-1]){
        const bands = new Map();
        for(const i of idx){ const k = Math.floor(all[i][axis]/w); if(!bands.has(k)) bands.set(k,[]); bands.get(k).push(i); }
        const keys = [...bands.keys()].sort((a,b)=>(a-b)*dir);
        for(const firstAsc of [true,false]){
          const path = []; let asc = firstAsc;
          for(const k of keys){ path.push(...bands.get(k).slice().sort((a,b)=> asc ? all[a][other]-all[b][other] : all[b][other]-all[a][other])); asc = !asc; }
          out.push(path);
        }
      }
    }
  }
  return out;
}
function solve(start, pts, back){
  if(pts.length===0) return [];
  if(pts.length===1) return pts.slice();
  const T = tabla(start, pts), idx = pts.map((_,i)=>i + (start ? 1 : 0));
  const cands = [];
  // Vecino más cercano desde el inicio o, sin inicio, desde varias paradas posibles.
  if(start) cands.push(vecinoI(T, idx));
  else { const tries = idx.length > 60 ? idx.filter((_,i)=>i % Math.ceil(idx.length/60)===0) : idx; for(const i0 of tries) cands.push(vecinoI(T, idx, i0)); }
  cands.push(...sweepsI(T, idx));
  // Se pulen los mejores candidatos y se queda el más corto.
  cands.sort((a,b)=>largo(T,a,back)-largo(T,b,back));
  let best = null, bl = Infinity;
  for(const c of cands.slice(0, 10)){
    const P = polishI(T, c, back), L = largo(T, P, back);
    if(L < bl){ bl = L; best = P; }
  }
  return best.map(i=>T.all[i]);
}
// Ajuste con los costos reales (ida ≠ vuelta): or-opt y 2-opt asimétrico hasta que ya no mejore.
function orOpt(start, path, back){
  if(path.length < 2) return path.slice();
  const T = tabla(start, path), off = start ? 1 : 0;
  let P = path.map((_,i)=>i+off), L = largo(T, P, back);
  for(let r=0;r<20;r++){
    P = twoOptAsymI(T, orOptI(T, P, back), back);
    const L2 = largo(T, P, back); if(L2 >= L - 1e-9) break; L = L2;
  }
  return P.map(i=>T.all[i]);
}
// Punto desde donde se calcula: si ya hay entregas hechas, la última entregada (ahí está el repartidor); si no, el punto de partida.
function currentOrigin(){
  const g = state.startGPS && state.startGPS.x!=null ? state.startGPS : null;
  const gpsOrigin = g ? {x:g.x, y:g.y, lat:g.lat, lng:g.lng, label:"Mi ubicación", gps:true, t:g.t} : null;
  const sp = parseAddress(state.start);
  const done = state.stops.filter(s=>s.status==="done" && s.x!==null);
  if(done.length && state.lastDoneId){
    const ld = done.find(s=>s.id===state.lastDoneId);
    // La ubicación GPS o la dirección escrita mandan si se pusieron después de la última entrega
    // (p. ej. el repartidor se desvió o empieza otra vuelta desde otro lado).
    const t = ld ? (ld.doneAt||0) : 0;
    if(ld && !(gpsOrigin && g.t > t) && !(sp && (state.startAt||0) > t)) return {x:ld.x,y:ld.y,label:ld.label,lat:ld.lat,lng:ld.lng,id:ld.id};
  }
  if(gpsOrigin) return gpsOrigin;
  if(!sp){
    // Sin punto de partida: se arranca por la entrada a la zona de trabajo (si está activa).
    const z = zone();
    if(z.on && z.entry){
      const e = {x:z.minCra, y:z.entry, label:ZONE_ENTRIES[z.entry] || ("Av. Cali con Calle "+z.entry), entry:true};
      const g = state.entryGeo && state.entryGeo.calle===z.entry ? state.entryGeo : null;
      return g ? {...e, lat:g.lat, lng:g.lng} : e;
    }
    return null;
  }
  const c = geoCache[geoKey(sp)] || (state.startGeo && state.startGeo.label===sp.label ? state.startGeo : null);
  return c ? {...sp, lat:c.lat, lng:c.lng} : sp;
}
// Sector de la zona según las avenidas que la cortan (calles 132, 139, 145, 153 por defecto).
function sectorOf(s){ const cuts = zone().cuts||[]; let k = 0; for(const c of cuts) if(s.y >= c) k++; return k; }
// lastBlocks: tamaños de los tramos que deben quedar juntos y en ese orden (zona ST, sector, fuera de zona, reintentos).
// El ajuste final con calles reales mejora dentro de cada tramo sin mezclarlos.
let lastBlocks = null;
function groupedOrder(origin, geo, back, keyFn){
  const groups = {};
  geo.forEach(s=>{ (groups[keyFn(s)] ||= []).push(s); });
  const zs = Object.entries(groups).map(([z,arr])=>({z,arr,x:arr.reduce((a,s)=>a+s.x,0)/arr.length,y:arr.reduce((a,s)=>a+s.y,0)/arr.length}));
  const zOrder = solve(origin, zs, false);
  const ordered = [], blocks = []; let cur = origin;
  zOrder.forEach((zg,i)=>{ const last = i===zOrder.length-1; const part = solve(cur, zg.arr, last && back); ordered.push(...part); blocks.push(part.length); cur = part[part.length-1]; });
  lastBlocks = blocks;
  return ordered;
}
let lastStrategy = "";
function orderStops(origin, geo, back){
  // «No estaba» (intento fallido) va al final: se reintenta después de las pendientes, no vuelve a ser la siguiente.
  const reint = geo.filter(s=>s.status==="fail"), prim = geo.filter(s=>s.status!=="fail");
  if(reint.length && prim.length){
    const a = orderMain(origin, prim, false), bA = lastBlocks;
    const b = solve(a[a.length-1], reint, back);
    lastBlocks = bA.concat([b.length]);
    return a.concat(b);
  }
  return orderMain(origin, geo, back);
}
function orderMain(origin, geo, back){
  const z = zone();
  // Las paradas fuera de la zona (casi siempre errores o paquetes de otra ruta) van al final para no desviar el recorrido.
  if(z.on && z.outLast){
    const inZ = geo.filter(s=>!zoneIssue(s)), outZ = geo.filter(s=>zoneIssue(s));
    if(outZ.length && inZ.length){
      const a = orderCore(origin, inZ, false), bA = lastBlocks;
      const b = solve(a[a.length-1], outZ, back);
      lastBlocks = bA.concat([b.length]);
      return a.concat(b);
    }
  }
  return orderCore(origin, geo, back);
}
function orderCore(origin, geo, back){
  if(state.byZone){ lastStrategy = "por zona ST"; return groupedOrder(origin, geo, back, s=>s.zone||"—"); }
  const z = zone();
  const free = solve(origin, geo, back);
  if(z.on && z.sectors && geo.length >= 4){
    const sect = groupedOrder(origin, geo, back, sectorOf);
    const cf = pathLen(origin, free, back), cs = pathLen(origin, sect, back);
    // Por sectores es más fácil de seguir en la calle: se prefiere si cuesta como máximo 3 % más que el orden libre.
    // El ajuste final con calles reales puede mover paradas entre sectores si ahorra tiempo (un solo tramo):
    // en el banco de pruebas, mantener los sectores separados costaba ≈ 0,25 % más de tiempo.
    if(cs <= cf * 1.03){ lastStrategy = "por sectores entre avenidas"; lastBlocks = [sect.length]; return sect; }
  }
  lastStrategy = "libre (el más corto)";
  lastBlocks = [free.length];
  return free;
}
// Ajuste final por tramos (con la matriz que esté activa): mejora dentro de cada tramo sin mezclar tramos.
function refinarPorTramos(origin, ordered, back, blocks){
  const out = []; let k = 0, prev = origin;
  (blocks && blocks.reduce((a,b)=>a+b,0)===ordered.length ? blocks : [ordered.length]).forEach((len, bi, arr)=>{
    const seg = ordered.slice(k, k+len); k += len;
    const r = orOpt(prev, seg, bi===arr.length-1 && back);
    out.push(...r); if(r.length) prev = r[r.length-1];
  });
  return out;
}
/* Ruta en curso: desde la primera entrega (un «No estaba» solo no cuenta: la ruta se sigue ordenando y numerando completa).
   - Una vez ordenada la ruta, nada la reordena solo (ni antes ni después de salir): las paradas nuevas se insertan en
     el mejor hueco del orden actual (el de la lista, incluidos los cambios a mano). Si reordenar todo ahorra 5 % o más,
     se avisa y el repartidor decide con «Ordenar ruta».
   - Antes de la primera entrega los números siguen la lista (1, 2, 3…). Desde la primera entrega cada paquete conserva
     su número; las paradas nuevas toman el siguiente número libre. */
const MEJORA_AVISO = 0.05;
/* v2.86: solo cuentan las entregas de HOY. Si quedaron entregados de otro día (no se tocó «Jornada nueva»), la jornada
   de hoy arranca en 1, 2, 3… Una entrega sin hora (versiones viejas) cuenta como de hoy, para no mover números. */
const hoyTxt = ()=>new Date().toDateString();
const entregaVieja = s=>s.status==="done" && !!s.doneAt && new Date(s.doneAt).toDateString() !== hoyTxt();
function rutaEnCurso(){ return state.stops.some(s=>s.status==="done" && !entregaVieja(s)); }
function estabilizar(origin, ordered, back){
  const conocidas = new Set(baseConocidas || state.suggestedIds || []);
  if(!conocidas.size || ordered.length < 2) return ordered;
  const enOrden = new Set(ordered.map(s=>s.id));
  const actual = state.stops.filter(s=>enOrden.has(s.id) && conocidas.has(s.id));
  if(!actual.length) return ordered;
  // Orden actual de la lista, con los «No estaba» al final (en el orden en que se marcaron).
  const P = [...actual.filter(s=>s.status!=="fail"), ...actual.filter(s=>s.status==="fail")];
  const nuevos = ordered.filter(s=>!conocidas.has(s.id));
  // Inserción más barata de cada nueva, antes de los reintentos.
  for(const s of nuevos){
    const lim = s.status==="fail" ? P.length : (P.findIndex(q=>q.status==="fail")+1 || P.length+1) - 1;
    let bj = lim, bc = Infinity;
    for(let j=0;j<=lim;j++){ const c = pathLen(origin, [...P.slice(0,j), s, ...P.slice(j)], back); if(c < bc){ bc = c; bj = j; } }
    P.splice(bj, 0, s);
  }
  if(P.length !== enOrden.size) return ordered;
  const cP = pathLen(origin, P, back), cN = pathLen(origin, ordered, back);
  state.mejoraRuta = cP > 0 && cN < cP * (1 - MEJORA_AVISO)
    ? {pct: Math.round((1 - cN/cP) * 100), min: MATRIX ? Math.round((cP - cN) / 60) : null} : null;
  return P;
}
// Números de las paradas. Hasta la primera entrega siguen el orden de la lista (1, 2, 3…), que es el orden de entrega.
// Después quedan fijos: entregar una no corre los números de las demás, y las nuevas toman el siguiente libre.
function numerar(){
  if(!state || !state.stops) return;
  const fijos = rutaEnCurso();
  if(!fijos){ let n = 0; for(const s of state.stops) if(s.status!=="done") s.num = ++n; return; }
  // v2.86: «Ordenar ruta» (o cambiar cómo se ordena) con la ruta en curso: las pendientes quedan seguidas en el orden
  // nuevo. Lo que se reordena solo (pedido nuevo, señal, GPS) no entra aquí: los números siguen fijos.
  if(renumerarAlOrdenar){ renumerarPendientes(); return; }
  const actuales = state.stops.filter(s=>!entregaVieja(s));   // los números de otro día no cuentan
  let max = 0; for(const s of actuales) if(s.num > max) max = s.num;
  const vistos = new Set();
  for(const s of actuales){
    if(!s.num || vistos.has(s.num)) s.num = ++max;   // sin número o repetido (p. ej. llegó de otro celular)
    vistos.add(s.num);
  }
}
/* v2.86: numera las pendientes en el orden de la lista, desde el número pendiente más bajo y saltando los de las
   entregadas de hoy. Ej.: entregadas 1…30 y llegaron 60 de la 2.ª salida con 50, 60, 40… → quedan 31, 32, 33…
   Devuelve [primero, último] si algún número cambió (para avisar), o null. */
let renumerarAlOrdenar = false;
function renumerarPendientes(){
  const pend = state.stops.filter(x=>x.status!=="done");
  if(!pend.length) return null;
  const tomados = new Set(state.stops.filter(x=>x.status==="done" && !entregaVieja(x)).map(x=>x.num));
  let n = Math.min(...pend.map(x=>x.num || Infinity));
  if(!isFinite(n)) n = 1;
  let cambio = false; const ini = (()=>{ let m = n; while(tomados.has(m)) m++; return m; })();
  for(const x of pend){ while(tomados.has(n)) n++; if(x.num !== n) cambio = true; x.num = n++; }
  return cambio ? [ini, n - 1] : null;
}
/* ============ Orden manual (v2.69) ============
   A) moverAPuesto: el repartidor escribe el número de una parada.
      - Antes de la primera entrega: es el puesto en la lista (1 = la primera) y los números se recalculan 1, 2, 3…
      - Con la ruta en curso: es el NÚMERO nuevo de la parada (p. ej. el que escribió en el paquete). Si ya lo tiene
        otra, esa y las siguientes que choquen se corren +1; la parada queda en la lista antes de la siguiente en número.
   B) aplicarOrdenManual: las tocadas, en ese orden, van primero; las demás siguen en el orden que tenían. Con la ruta en
      curso, las pendientes se numeran de nuevo desde el número pendiente más bajo.
   En los dos, los pedidos de la misma dirección se mueven juntos. Lo entregado no se toca. El orden y los números son de
   cada celular (no se sincronizan). state.ordenManual avisa a «Ordenar ruta» que se perdería este orden. */
function grupoMover(s){
  const k = stopKey(s);
  return state.stops.filter(x=>x===s || (x.status!=="done" && !x.example && !s.example && stopKey(x)===k));
}
function recomponer(pend){
  state.stops = [...pend, ...state.stops.filter(x=>x.status==="done")];
}
function moverAPuesto(s, n){
  if(!s || s.status==="done") return false;
  n = Math.floor(Number(n)); if(!(n >= 1)) return false;
  const grupo = grupoMover(s), enG = new Set(grupo);
  const resto = state.stops.filter(x=>x.status!=="done" && !enG.has(x));
  if(!rutaEnCurso()){
    const i = Math.min(n - 1, resto.length);
    resto.splice(i, 0, ...grupo);
    recomponer(resto);
  } else {
    // Números del grupo: n, n+1… Los demás (también entregados) que choquen se corren hacia arriba en cascada.
    const usados = new Set();
    grupo.forEach((g, j)=>{ g.num = n + j; usados.add(g.num); });
    const otros = state.stops.filter(x=>!enG.has(x)).sort((a, b)=>(a.num||0) - (b.num||0));
    for(const o of otros){
      if(!o.num) continue;
      if(usados.has(o.num)){ let m = o.num; while(usados.has(m)) m++; o.num = m; }
      usados.add(o.num);
    }
    const ult = n + grupo.length - 1;
    let i = resto.findIndex(x=>(x.num||0) > ult);
    if(i < 0) i = resto.length;
    resto.splice(i, 0, ...grupo);
    recomponer(resto);
  }
  state.ordenManual = true;
  return true;
}
function aplicarOrdenManual(ids){
  const porId = new Map(state.stops.map(x=>[x.id, x]));
  const elegidas = [], vistos = new Set();
  for(const id of ids){
    const s = porId.get(id); if(!s || s.status==="done" || vistos.has(s)) continue;
    for(const g of grupoMover(s)) if(!vistos.has(g)){ vistos.add(g); elegidas.push(g); }
  }
  if(!elegidas.length) return false;
  const pend = [...elegidas, ...state.stops.filter(x=>x.status!=="done" && !vistos.has(x))];
  if(rutaEnCurso()){
    recomponer(pend);
    renumerarPendientes();
  } else recomponer(pend);
  state.ordenManual = true;
  return true;
}
/* v2.48: los pedidos de la misma dirección van seguidos en la lista (siguen siendo paradas aparte, cada una con su guía).
   El cálculo con la cuadrícula (calle + carrera) da costo 0 a meter una parada en cualquier punto «de paso», así que
   un pedido repetido podía quedar lejos de su gemelo (p. ej. 17 arriba y 25, 26 abajo). Se juntan en el lugar del
   primero de la dirección; como es el mismo punto, el recorrido no se alarga. Los «No estaba» no se mezclan con las
   pendientes (cada grupo se junta dentro de su tramo). */
// Agrupa por clave en el lugar del primero de cada grupo, sin cambiar el orden de lo demás.
function juntarPor(lista, clave){
  const grupos = new Map();
  for(const s of lista){ const k = clave(s); if(!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(s); }
  if(grupos.size === lista.length) return lista;
  const out = [], hechos = new Set();
  for(const s of lista){ const k = clave(s); if(hechos.has(k)) continue; hechos.add(k); out.push(...grupos.get(k)); }
  return out;
}
/* v2.52: además, los de la misma cuadra (misma calle y misma carrera, aunque cambie la placa: «Calle 145 # 103B-90» y
   «Calle 145 # 103B-20») quedan seguidos. Primero se junta la cuadra y, dentro de ella, la misma dirección.
   Pendientes y «No estaba» se juntan cada uno en su tramo. Sin calle/carrera entendible: solo la misma dirección. */
function juntarMismaDireccion(lista){
  if(typeof stopKey !== "function" || lista.length < 2) return lista;
  const tramo = s=>(s.status === "fail" ? "F|" : "P|");
  const porCuadra = juntarPor(lista, s=>tramo(s) + (cuadraKey(s) || stopKey(s)));
  return juntarPor(porCuadra, s=>tramo(s) + stopKey(s));
}
/* v2.68 (opción B): en el automático, las paradas SEGUIDAS sobre la misma vía (p. ej. 5 en la Carrera 124 Bis) quedan
   en orden de letras y placa (ejesOrden: 131 > 130F > 130E > 130D-80 > 130D-10 > 130A), en el sentido de avance.
   La cuadrícula (x/y) pone 130D-80 «después» de 130F-04 porque la placa pisa las letras, y el optimizador hacía ir y
   volver. No cambia el orden entre tramos ni toca otras vías. Solo en un orden completo (no con «estable»: la ruta ya
   ordenada no se reordena sola). Protección: si el tramo reacomodado cuesta más de LETRAS_MARGEN sobre el original, se
   deja como estaba. Costo: con la matriz real (si está puesta) o con la cuadrícula corregida por ejesOrden. */
const LETRAS_MARGEN = 0.03;
function viaDeParada(s){
  const pa = parseAddress(s.label || s.addr || ""); if(!pa) return null;
  const {axis, p, sur, este} = pa.parts, e = ejesOrden(s.label || s.addr);
  // Con «Terminar una zona antes de pasar a otra» la zona también separa tramos (no se mezclan zonas).
  return {k: (s.status === "fail" ? "F|" : "P|") + (state.byZone ? (s.zone || "—") + "|" : "") + axis + "|" + p.n + p.l1 + (p.bis ? "BIS" : "") + p.l2 + (sur ? "S" : "") + (este ? "E" : ""),
          pos: axis === "calle" ? e.x : e.y};
}
function letrasEnOrden(origin, lista, back){
  if(lista.length < 2 || typeof ejesOrden !== "function") return lista;
  const vias = lista.map(viaDeParada);
  const pt = s => { const e = s && (s.label || s.addr) ? ejesOrden(s.label || s.addr) : null; return e || s; };
  const d = (a, b) => (MATRIX && IDX.has(a) && IDX.has(b)) ? MATRIX[IDX.get(a)][IDX.get(b)]
    : (a && b ? (()=>{ const p = pt(a), q = pt(b); return p.x == null || q.x == null ? 0 : Math.abs(p.x-q.x) + Math.abs(p.y-q.y); })() : 0);
  const costo = (ant, tramo, sig) => { let c = 0, prev = ant; for(const s of tramo){ if(prev) c += d(prev, s); prev = s; } if(sig) c += d(prev, sig); return c; };
  const out = lista.slice();
  for(let i = 0; i < out.length;){
    let j = i + 1;
    while(vias[i] && j < out.length && vias[j] && vias[j].k === vias[i].k) j++;
    if(j - i >= 2){
      const tramo = out.slice(i, j), pos = new Map(tramo.map((s, t)=>[s, vias[i + t].pos]));
      const asc = tramo.slice().sort((a, b)=>pos.get(a) - pos.get(b)), desc = asc.slice().reverse();
      const ant = i > 0 ? out[i-1] : origin, sig = j < out.length ? out[j] : (back ? origin : null);
      const c0 = costo(ant, tramo, sig), ca = costo(ant, asc, sig), cd = costo(ant, desc, sig);
      const mejor = ca <= cd ? asc : desc, cm = Math.min(ca, cd);
      if(mejor.some((s, t)=>s !== tramo[t]) && cm <= c0 * (1 + LETRAS_MARGEN) + 1e-9) out.splice(i, j - i, ...mejor);
    }
    i = j;
  }
  return out;
}
// Aplica un orden calculado sobre el estado actual (por si el repartidor marcó entregas mientras se calculaba).
function applyOrder(orderIds){
  const byId = new Map(state.stops.map(s=>[s.id,s]));
  const seen = new Set(), out = [];
  for(const id of orderIds){ const s = byId.get(id); if(s && s.status!=="done" && s.x!==null){ out.push(s); seen.add(id); } }
  const restGeo = state.stops.filter(s=>s.status!=="done" && s.x!==null && !seen.has(s.id));
  const unk = state.stops.filter(s=>s.status!=="done" && s.x===null);
  const done = state.stops.filter(s=>s.status==="done");
  state.stops = [...out, ...restGeo, ...unk, ...done];
}
/* Orden «Por direcciones» (en vez del automático con el mapa):
   - Carreras primero: carreras de mayor a menor y, en cada carrera, las calles de mayor a menor.
   - Calles primero: al revés.
   - Ambas (zigzag): carreras de mayor a menor y, en cada carrera, las calles en el sentido que empiece más cerca de
     donde terminó la carrera anterior (bajando por una y subiendo por la siguiente), para no devolverse.
   v2.86: el sentido se elige por separado para carreras y para calles (state.ordenAscKr / state.ordenAscCl; si no
   están, se usa el anterior state.ordenAsc para los dos). Ej.: carreras de menor a mayor y, en cada carrera, las
   calles de mayor a menor, siempre en ese sentido (sin alternar como el zigzag). Una carrera agrupa sus letras y bis (141, 141A, 141 Bis B) y las direcciones sobre
   calles que caen en esa franja (Calle 144 # 141-20 va con la carrera 141). Los «No estaba» van al final. */
const modoDirecciones = ()=>state.ordenModo === "direcciones";
const franja = v=>Math.floor(v + 1e-9);
// Clave de orden por dirección (ejesOrden en 01-direcciones.js); cache por parada, sin guardarla en la parada
// (no se sincroniza ni se guarda). Si la dirección no se entiende, se usan x/y.
const ejesCache = new WeakMap();
function ejes(st){
  const t = st.label || st.addr || ""; let c = ejesCache.get(st);
  if(!c || c.t !== t || c.x0 !== st.x || c.y0 !== st.y){ const e = ejesOrden(t); c = {t, x0: st.x, y0: st.y, x: e ? e.x : st.x, y: e ? e.y : st.y}; ejesCache.set(st, c); }
  return c;
}
// Sentido de cada eje: "x" = carreras, "y" = calles. true = de menor a mayor.
function ascEje(e){
  const v = state[e === "x" ? "ordenAscKr" : "ordenAscCl"];
  return typeof v === "boolean" ? v : !!state.ordenAsc;
}
function cmpDirecciones(a0, b0){
  const a = ejes(a0), b = ejes(b0);
  const [p, q] = state.ordenPrimero === "calles" ? ["y", "x"] : ["x", "y"];
  const sp = ascEje(p) ? 1 : -1, sq = ascEje(q) ? 1 : -1;
  const ka = franja(a[p]), kb = franja(b[p]);
  if(ka !== kb) return sp * (ka - kb);
  return sq * (a[q] - b[q]) || sp * (a[p] - b[p]);
}
function zigzag(lista){
  const s = ascEje("x") ? 1 : -1;
  const grupos = new Map();
  for(const st of lista){ const k = franja(ejes(st).x); if(!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(st); }
  const out = []; let y = null;
  for(const k of [...grupos.keys()].sort((a, b)=>s * (a - b))){
    const g = grupos.get(k).sort((a, b)=>(ejes(b).y - ejes(a).y) || (s * (ejes(a).x - ejes(b).x)));   // calles de mayor a menor
    // La primera carrera va en el sentido elegido para las calles; las demás, empezando por el extremo más cercano.
    const bajar = y === null ? !ascEje("y") : Math.abs(y - ejes(g[0]).y) <= Math.abs(y - ejes(g[g.length-1]).y);
    if(!bajar) g.reverse();
    out.push(...g); y = ejes(g[g.length-1]).y;
  }
  return out;
}
function ordenDirecciones(lista, estable){
  const falla = s=>s.status === "fail";
  const ordenar = l=>state.ordenPrimero === "ambas" ? zigzag(l) : l.slice().sort(cmpDirecciones);
  const ordenada = [...ordenar(lista.filter(s=>!falla(s))), ...ordenar(lista.filter(falla))];
  const conocidas = new Set(estable ? (baseConocidas || state.suggestedIds || []) : []);
  const ids = new Set(lista.map(s=>s.id));
  const actual = state.stops.filter(s=>ids.has(s.id) && conocidas.has(s.id));
  if(!actual.length) return ordenada;
  // Ya estaba ordenada: se respeta (incluidos los cambios a mano) y cada nueva entra justo después de la que la
  // precede en el orden por direcciones.
  const P = [...actual.filter(s=>!falla(s)), ...actual.filter(falla)];
  ordenada.forEach((s, i)=>{
    if(conocidas.has(s.id)) return;
    let j = -1;
    for(let k = i - 1; k >= 0 && j < 0; k--) j = P.indexOf(ordenada[k]);
    if(j < 0 && !falla(s)) P.splice(0, 0, s);
    else P.splice(j < 0 ? P.length : j + 1, 0, s);
  });
  return P;
}
function textoOrdenDirecciones(){
  const dir = e=>ascEje(e) ? "de menor a mayor" : "de mayor a menor";
  if(state.ordenPrimero === "ambas") return `Por direcciones (zigzag): carreras ${dir("x")} y, en cada una, las calles bajando o subiendo según dónde terminó la anterior, para no devolverse (la primera, ${dir("y")}).`;
  return state.ordenPrimero === "calles" ? `Por direcciones: calles ${dir("y")} y, en cada calle, las carreras ${dir("x")}.` : `Por direcciones: carreras ${dir("x")} y, en cada carrera, las calles ${dir("y")}.`;
}
let optimizing = null, pendingOpt = false, optEstable = false, baseConocidas = null;
// optimize(silent, {estable:true}): lo que pasa solo (pedido nuevo, editar, GPS, volver la señal, llegó algo del otro
// celular). Si la ruta ya estaba ordenada, se respeta ese orden y lo nuevo se inserta (ver estabilizar).
// Sin «estable» («Ordenar ruta», cambiar opciones de la ruta) se reordena todo.
function optimize(silent, opts){
  const estable = !!(opts && opts.estable);
  if(!estable) state.ordenManual = false;   // v2.69: reordenar todo reemplaza el orden manual
  if(optimizing){ pendingOpt = true; optEstable = optEstable && estable; return optimizing; }
  optEstable = estable;
  // v2.86: con la ruta en curso, un orden completo pedido por el repartidor vuelve a numerar las pendientes.
  const numsAntes = !estable && rutaEnCurso() ? state.stops.filter(s=>s.status!=="done").map(s=>s.id + ":" + s.num).join() : null;
  if(numsAntes !== null) renumerarAlOrdenar = true;
  optimizing = optimizeNow(silent).catch(err=>console.error(err)).finally(()=>{
    optimizing = null;
    if(numsAntes !== null){
      renumerarAlOrdenar = false;
      const pend = state.stops.filter(s=>s.status!=="done");
      if(pend.length && numsAntes !== pend.map(s=>s.id + ":" + s.num).join()){
        const ns = pend.map(s=>s.num);
        toast(`Ruta ordenada. Paradas pendientes numeradas en el orden nuevo: ${Math.min(...ns)} a ${Math.max(...ns)}. Si ya los escribiste en los paquetes, corrígelos.`);
      }
    }
    // v3.14: un orden completo pedido por el repartidor se comparte con sus otros equipos (js/22-orden-sync.js).
    if(!estable && typeof ordenPropio === "function") ordenPropio();
    if(pendingOpt){ pendingOpt = false; optimize(true, {estable: optEstable}); }
  });
  return optimizing;
}
// Orden inmediato con la cuadrícula (funciona sin internet). Se puede llamar aunque haya un cálculo con calles reales en curso.
function quickOrder(){
  const origin = currentOrigin();
  const back = !!state.roundTrip && !!parseAddress(state.start);
  const geo = state.stops.filter(s=>s.status!=="done" && s.x!==null);
  if(MATRIX) return;   // no interferir si justo se está usando la matriz real
  if(modoDirecciones()){
    const ord = juntarMismaDireccion(ordenDirecciones(geo, optEstable));
    applyOrder(ord.map(s=>s.id));
    state.suggestedIds = ord.map(s=>s.id);
    state.mejoraRuta = null; LASTM = null; ROUTE_GEOM = null;
    state.route = {mode:"direcciones", km: pathLen(origin, ord, back)*KM_PER_UNIT};
    save(); render();
    return;
  }
  let quick = orderStops(origin, geo, back);
  if(optEstable) quick = estabilizar(origin, quick, back); else { state.mejoraRuta = null; quick = letrasEnOrden(origin, quick, back); }
  quick = juntarMismaDireccion(quick);
  applyOrder(quick.map(s=>s.id));
  state.suggestedIds = quick.map(s=>s.id);
  LASTM = null;
  state.route = {mode:"aprox", km: pathLen(origin, quick, back)*KM_PER_UNIT};
  ROUTE_GEOM = null;
  save(); render();
}
async function optimizeNow(silent){
  // Paradas que ya estaban ordenadas antes de este cálculo: las demás son nuevas y se insertan.
  baseConocidas = state.suggestedIds ? [...state.suggestedIds] : null;
  const pend = state.stops.filter(s=>s.status!=="done");
  const geo = pend.filter(s=>s.x!==null), unk = pend.filter(s=>s.x===null);
  // 1) Orden inmediato con la cuadrícula.
  quickOrder();
  if(modoDirecciones()){
    setRouteInfo(geo.length ? textoOrdenDirecciones() : "");
    if(!silent) toast(unk.length ? `Ruta ordenada por direcciones. ${unk.length} dirección(es) para revisar al final.` : "Ruta ordenada por direcciones.");
    return;
  }
  // 2) Con internet: ubicar en el mapa y ordenar con tiempos reales en carro.
  if(state.realRoads !== false && navigator.onLine && geo.length >= 1){
    try{
      await realOrder(silent);
      if(!silent) toast(unk.length ? `Ruta ordenada con calles reales. ${unk.length} dirección(es) para revisar al final.` : "Ruta ordenada con calles reales.");
      return;
    }catch(err){
      console.warn("Calles reales no disponibles:", err);
      setRouteInfo("No se pudo calcular con calles reales (" + (err && err.message || "sin respuesta") + "). Se usó el orden aproximado.");
      if(!silent) toast("Sin conexión con el servicio de mapas: se usó el orden aproximado.");
      return;
    }
  }
  setRouteInfo(!geo.length ? "" : state.realRoads === false ? "Orden aproximado por números de calle y carrera." : "Sin internet: orden aproximado por números de calle y carrera.");
  if(!silent) toast(unk.length ? `Ruta ordenada. ${unk.length} dirección(es) para revisar al final.` : "Ruta ordenada.");
}
function setRouteInfo(t){ state.routeNote = t; const el = $("routeInfo"); if(el) el.textContent = t; }
