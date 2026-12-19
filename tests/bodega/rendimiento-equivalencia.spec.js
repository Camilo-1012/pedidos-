// v3.13: las funciones aceleradas dan EXACTAMENTE lo mismo que las originales (copiadas aquí tal como estaban en v3.12).
// Datos: 6 días de operación con reasignaciones, devoluciones, anulados, dos celulares y entregas de hoy; luego se
// cambian datos (anular, llegar lecturas, renombrar repartidor, purgar) para probar que las cachés se renuevan.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");
test.use({ timezoneId: "America/Bogota" });

// Implementaciones de referencia (v3.12, sin índices ni cachés).
const REF = () => {
  window.REF = {};
  const dia0 = iso => { const d = new Date(iso); return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`; };
  const q0 = iso => { const d = new Date(iso); return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${d.getDate() <= 15 ? 1 : 2}`; };
  REF.diaDe = dia0; REF.quincenaDe = q0;
  REF.zonasActivas = () => [...ZONAS.values()].filter(z => z.activa).sort((a, b) => a.nombre.localeCompare(b.nombre, "es", {numeric:true}));
  REF.delRepartidor = (rid, dia) => {
    dia = dia || dia0(new Date().toISOString());
    const r = {enRuta:[], asignadosDia:[], devueltosDia:[], entregadosDia:[], faltantesDia:[]};
    for(const p of PAQ.values()){
      if(p.estado === "RUTA" && p.rid === rid) r.enRuta.push(p);
      let asig = false, dev = false;
      for(const e of p.evs){
        if(dia0(e.at) !== dia || (e.d || {}).rid !== rid) continue;
        if(e.tipo === "ASIGNADO") asig = true;
        if(e.tipo === "DEVUELTO") dev = true;
        if(e.tipo === "ENTREGADO") r.entregadosDia.push(p);
        if(e.tipo === "FALTANTE") r.faltantesDia.push(p);
      }
      if(asig) r.asignadosDia.push(p);
      if(dev) r.devueltosDia.push(p);
    }
    const porHora = k => (a, b) => (b[k] || "").localeCompare(a[k] || "");
    r.enRuta.sort(porHora("asignado")); r.asignadosDia.sort(porHora("asignado"));
    const h = dia0(new Date().toISOString());
    r.enRutaHoy = r.enRuta.filter(p => dia0(p.asignado) === h);
    r.enRutaAntes = r.enRuta.filter(p => dia0(p.asignado) !== h);
    return r;
  };
  REF.gruposReps = modo => {
    const d = dia0(new Date().toISOString()), conAsig = new Set(), conRuta = new Set();
    for(const p of PAQ.values()){
      if(p.estado === "RUTA") conRuta.add(p.rid);
      if(modo === "des") for(const e of p.evs) if(e.tipo === "ASIGNADO" && dia0(e.at) === d && (e.d || {}).rid) conAsig.add(e.d.rid);
    }
    return modo === "dev" ? rid => conRuta.has(rid) : rid => !conAsig.has(rid);
  };
  REF.salidasDe = (rid, dia) => {
    dia = dia || dia0(new Date().toISOString());
    const m = new Map();
    for(const p of PAQ.values()) for(const e of p.evs){
      const d = e.d || {};
      if(e.tipo !== "ASIGNADO" || d.rid !== rid || !d.sal || dia0(e.at) !== dia) continue;
      const o = m.get(d.sal) || {n: +d.sal, zid: d.zsal || "", at: e.at, ult: e.at}; if(e.at < o.at) o.at = e.at;
      if(e.at >= o.ult){ o.ult = e.at; o.zid = d.zsal || ""; } m.set(d.sal, o);
    }
    return [...m.values()].map(({ult, ...o}) => o).sort((a, b) => a.n - b.n);
  };
  REF.cargandoAhora = () => {
    const lim = Date.now() - AHORA_MIN * 60000, m = new Map();
    for(const e of EV.values()){
      if(e.tipo !== "ASIGNADO" || !e.dev || e.dev === DEV_ID || !e.d || !e.d.rid) continue;
      const t = new Date(e.at).getTime(); if(t < lim || t > Date.now() + 120000) continue;
      const k = e.dev + "|" + e.d.rid, x = m.get(k) || {rid: e.d.rid, por: e.por || "Otro celular", n: 0, ult: 0};
      x.n++; if(t > x.ult){ x.ult = t; x.por = e.por || x.por; } m.set(k, x);
    }
    return [...m.values()].sort((a, b) => b.ult - a.ult);
  };
  REF.salidaP = p => { let i = p.evs.length - 1; while(i >= 0 && p.evs[i].tipo !== "ENTREGADO") i--; return i < 0 ? p.cerrado : salidaDe(p.evs, i); };
  REF.entregadosDe = (rid, q) => [...PAQ.values()].filter(p => p.estado === "ENTREGADO" && (p.ultRid || p.rid) === rid && (!q || q0(REF.salidaP(p)) === q))
    .sort((a, b) => REF.salidaP(a).localeCompare(REF.salidaP(b)) || a.cerrado.localeCompare(b.cerrado));
  REF.conteosLocales = (rid, q) => {
    const det = [], no = [];
    for(const p of PAQ.values()){
      if(!p.evs.some(e => e.tipo === "ASIGNADO" && e.d && e.d.rid === rid)) continue;
      for(const x of llevadasPorDia(p.evs, q)) if(x.rid === rid) (x.cuenta ? det : no).push(x);
    }
    det.sort((a, b) => a.at.localeCompare(b.at)); no.sort((a, b) => a.at.localeCompare(b.at));
    return {llev: det.length, det, no};
  };
  REF.enRuta = rid => [...PAQ.values()].filter(p => p.estado === "RUTA" && p.rid === rid).length;
};

// Compara todo y devuelve las diferencias (lista vacía = iguales).
const COMPARAR = () => {
  const dif = [], g = l => l.map(p => p.guia).join(","), J = JSON.stringify;
  const igual = (que, a, b) => { if(a !== b) dif.push(que + ": " + String(a).slice(0, 200) + " ≠ " + String(b).slice(0, 200)); };
  const dias = [...new Set([...EV.values()].filter(e => e.guia).map(e => REF.diaDe(e.at)))].sort();
  const reps = [...REPS.keys()], qs = [...new Set(dias.map(d => REF.quincenaDe(d + "T12:00:00")))];
  for(const e of [...EV.values()].slice(0, 400)){ igual("diaDe " + e.at, diaDe(e.at), REF.diaDe(e.at)); igual("quincenaDe " + e.at, quincenaDe(e.at), REF.quincenaDe(e.at)); }
  const ahora = new Date(); igual("diaDe(Date)", diaDe(ahora), REF.diaDe(ahora)); igual("hoy", hoy(), REF.diaDe(new Date().toISOString()));
  igual("zonasActivas", J(zonasActivas().map(z => z.zid)), J(REF.zonasActivas().map(z => z.zid)));
  for(const rid of reps){
    for(const dia of [...dias, undefined]){
      const a = delRepartidor(rid, dia), b = REF.delRepartidor(rid, dia);
      for(const k of ["enRuta", "asignadosDia", "devueltosDia", "entregadosDia", "faltantesDia", "enRutaHoy", "enRutaAntes"]) igual(`delRepartidor ${rid} ${dia} ${k}`, g(a[k]), g(b[k]));
      igual(`salidasDe ${rid} ${dia}`, J(salidasDe(rid, dia)), J(REF.salidasDe(rid, dia)));
    }
    for(const modo of ["des", "dev"]) igual(`gruposReps ${modo} ${rid}`, gruposReps(modo)(rid), REF.gruposReps(modo)(rid));
    for(const q of [...qs, undefined]){
      igual(`entregadosDe ${rid} ${q}`, g(entregadosDe(rid, q)), g(REF.entregadosDe(rid, q)));
      if(q){ const a = conteosLocales(rid, q), b = REF.conteosLocales(rid, q); igual(`conteosLocales ${rid} ${q}`, J(a), J(b)); }
    }
    igual(`enRuta ${rid}`, resumenQuincena(rid, quincenaDe(new Date().toISOString())).enRuta, REF.enRuta(rid));
  }
  for(const p of PAQ.values()) igual("salidaP " + p.guia, salidaP(p), REF.salidaP(p));
  igual("cargandoAhora", J(cargandoAhora()), J(REF.cargandoAhora()));
  return {dif: dif.slice(0, 20), nDif: dif.length, reps: reps.length, dias: dias.length, paquetes: PAQ.size, eventos: EV.size};
};

test("v3.13: las funciones aceleradas dan lo mismo que las de v3.12 (y se renuevan al cambiar los datos)", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await page.evaluate(REF);
  // 6 días con 4 repartidores, 3 zonas, 2 salidas por día, reasignaciones, devoluciones, faltantes, anulados y otro celular.
  await page.evaluate(() => {
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const lista = []; let k = 0;
    const ev = (t, tipo, guia, d, dev = "cel-B") => { const id = "eq-" + (k++); lista.push({ id, at: new Date(t).toISOString(), tipo, guia, d, por: dev === "cel-B" ? "Luis" : "Camilo", dev }); return id; };
    const t0 = Date.now() - 6 * 864e5, reps = ["ra", "rb", "rc", "rd"], zonas = ["z1", "z2", "z10"];
    reps.forEach((rid, i) => ev(t0 - 1e4, "REP", null, { rid, nombre: "Rep " + i, activo: true }));
    zonas.forEach((zid, i) => ev(t0 - 1e4, "ZONA", null, { zid, nombre: ["Zona 2", "zona 1", "Zona 10"][i], cl: [100 + i * 10, 109 + i * 10], kr: [90, 160], activa: true }));
    ev(t0 - 1e4, "ZONA", null, { zid: "z9", nombre: "Ábaco", cl: [1, 2], kr: [1, 2], activa: false });
    let g = 4000000000000000;
    for(let dia = 0; dia <= 6; dia++){
      const base = t0 + dia * 864e5 + (dia === 6 ? -2 * 36e5 : 0);   // hoy: dos horas antes de ahora
      ev(base, "LOTE", null, { lid: "L" + dia, nombre: "Cargue " + dia, emp: "Xcargo", esperado: 40, prov: "Daniel" });
      for(let i = 0; i < 40; i++){
        const guia = String(g++), rid = reps[i % 4], t = base + i * 6e4;
        ev(t, "ESPERADO", guia, { lid: "L" + dia, emp: "Xcargo" });
        ev(t + 1000, "RECIBIDO", guia, { lid: "L" + dia, emp: "Xcargo" });
        const a1 = ev(t + 3e5, "ASIGNADO", guia, { rid, sal: 1 + (i % 2), zsal: zonas[i % 3] });
        const r = rnd();
        if(r < 0.1){ ev(t + 3e5 + 500, "ANULAR", guia, { ref: a1 }); continue; }                                  // asignación anulada
        if(r < 0.2) ev(t + 4e5, "ASIGNADO", guia, { rid: reps[(i + 1) % 4], reasigna: true, de: rid, sal: 1, zsal: zonas[0] });   // pasó a otro el mismo día
        if(r > 0.2 && r < 0.3){ ev(t + 6 * 36e5, "DEVUELTO", guia, { rid, motivo: "No estaba", liq: true });          // devuelta y otro día sale con otro
          if(dia < 6) { ev(t + 864e5 + 3e5, "ASIGNADO", guia, { rid: reps[(i + 2) % 4], sal: 1, zsal: zonas[1] }); ev(t + 864e5 + 9 * 36e5, "ENTREGADO", guia, { rid: reps[(i + 2) % 4] }); }
          continue; }
        if(r > 0.3 && r < 0.33){ ev(t + 8 * 36e5, "FALTANTE", guia, { rid }); continue; }
        if(dia === 6 && r > 0.5) continue;                                                                      // hoy: en ruta
        if(dia < 6 || r < 0.4) ev(t + 9 * 36e5 - (dia === 6 ? 9 * 36e5 - 6e5 : 0), "ENTREGADO", guia, { rid });
      }
    }
    // Otro celular está cargando ahora mismo (últimos 5 min) y uno de hace 7 min (no cuenta)
    const ahora = Date.now();
    for(let i = 0; i < 3; i++){ const guia = String(g++); ev(ahora - 9e5, "RECIBIDO", guia, { lid: "L6", emp: "Xcargo" }); ev(ahora - 6e4 * (i + 1), "ASIGNADO", guia, { rid: "rc", sal: 2, zsal: "z2" }); }
    const viejo = String(g++); ev(ahora - 9e5, "RECIBIDO", viejo, { lid: "L6", emp: "Xcargo" }); ev(ahora - 7 * 6e4, "ASIGNADO", viejo, { rid: "rd", sal: 1, zsal: "z1" });
    aplicarRemotos(lista);
  });
  let r = await page.evaluate(COMPARAR);
  expect(r.dias).toBeGreaterThanOrEqual(7);
  expect(r.nDif, r.dif.join("\n")).toBe(0);
  expect(await page.evaluate(() => cargandoAhora().length)).toBe(1);

  // Cambios locales: despacho, anulación del despacho, entrega de hoy; las cachés deben renovarse
  await page.evaluate(() => {
    const enB = paquetes(p => p.estado === "BODEGA" || p.estado === "ESPERADO").map(p => p.guia);
    const e1 = registrar("ASIGNADO", enB[0], { rid: "ra", sal: 3, zsal: "z10" });
    registrar("ASIGNADO", enB[1], { rid: "ra", sal: 3, zsal: "z10" });
    registrar("ANULAR", enB[0], { ref: e1.id });
    const enR = paquetes(p => p.estado === "RUTA" && p.rid === "rb").map(p => p.guia);
    registrar("ENTREGADO", enR[0], { rid: "rb" });
    registrar("REP", null, { rid: "rb", nombre: "Rep B renombrado", activo: true });
    registrar("ZONA", null, { zid: "z9", nombre: "Ábaco", cl: [1, 2], kr: [1, 2], activa: true });
  });
  r = await page.evaluate(COMPARAR);
  expect(r.nDif, r.dif.join("\n")).toBe(0);
  expect(await page.evaluate(() => zonasActivas().map(z => z.nombre).join(","))).toBe("Ábaco,zona 1,Zona 2,Zona 10");

  // Purga: lo cerrado hace más de 30 días sale (se simula con RETENER_DIAS = 0 vía fecha); el índice por día también
  const quitadas = await page.evaluate(async () => {
    const lim = Date.now() + 864e5 * 31; const real = Date.now; Date.now = () => lim;
    try{ return await purgar(); } finally { Date.now = real; }
  });
  expect(quitadas).toBeGreaterThan(0);
  r = await page.evaluate(COMPARAR);
  expect(r.nDif, r.dif.join("\n")).toBe(0);
  expect(await page.evaluate(() => [...DIA_EV.values()].flat().every(e => EV.has(e.id)))).toBe(true);

  // Al recargar (arranque desde IndexedDB) todo sigue igual
  await page.reload(); await page.waitForFunction(() => window.BODEGA_DATOS === true);
  await page.evaluate(REF);
  r = await page.evaluate(COMPARAR);
  expect(r.nDif, r.dif.join("\n")).toBe(0);
  expect(errs).toEqual([]);
});
