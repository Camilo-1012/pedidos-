// Medición de rendimiento de Bodega con volumen real (solo con PERF=1; no corre en CI).
// Simula 30 días de operación (lo que el celular guarda: RETENER_DIAS) y mide arranque, pintado de cada pestaña,
// un escaneo en Despachar, la llegada de lecturas de otro celular y abrir Pagos, con la CPU frenada como un celular
// de gama media (PERF_CPU, por defecto 4×). Resultado en consola y en PERF_OUT (JSON).
const { test } = require("@playwright/test");
const fs = require("fs");
const A = require("../bodega/ayuda");
test.skip(!process.env.PERF, "solo con PERF=1");
test.use({ timezoneId: "America/Bogota" });
test.setTimeout(30 * 60000);

const DIAS = +(process.env.PERF_DIAS || 30), POR_DIA = +(process.env.PERF_PAQ || 600), NREPS = 13, NZONAS = 12;

test("Bodega con " + DIAS + " días × " + POR_DIA + " paquetes", async ({ page }) => {
  await A.entrar(page);
  // Catálogo (repartidores, zonas) y 30 días de eventos como si vinieran de la nube.
  const n = await page.evaluate(async ({ DIAS, POR_DIA, NREPS, NZONAS }) => {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const lista = []; let k = 0;
    const ev = (at, tipo, guia, d) => lista.push({ id: "perf-" + (k++), at: new Date(at).toISOString(), tipo, guia, d, por: "Luis", dev: "otro" });
    const t0 = Date.now() - DIAS * 864e5;
    const reps = [...Array(NREPS)].map((_, i) => "rp" + i), zonas = [...Array(NZONAS)].map((_, i) => "z" + i);
    reps.forEach((rid, i) => ev(t0 - 1000, "REP", null, { rid, nombre: "Repartidor " + i, activo: true }));
    zonas.forEach((zid, i) => ev(t0 - 1000, "ZONA", null, { zid, nombre: "Zona " + i, color: "", cl: [100 + i * 5, 104 + i * 5], kr: [90, 160], activa: true }));
    reps.forEach((rid, i) => ev(t0 - 900, "REP_ZONAS", null, { rid, zids: [zonas[i % NZONAS]] }));
    ev(t0 - 800, "TARIFA", null, { valor: 1600 });
    let g = 2601229500000000;
    const devueltas = [];
    for(let dia = 0; dia < DIAS; dia++){
      const base = t0 + dia * 864e5 + 6 * 36e5;   // 6 a. m.
      for(let c = 0; c < 2; c++) ev(base + c * 4 * 36e5, "LOTE", null, { lid: `L${dia}-${c}`, nombre: `Cargue ${dia}-${c}`, emp: "Xcargo", esperado: POR_DIA / 2, prov: c ? "Javier" : "Daniel" });
      const hoyPaq = [];
      for(let i = 0; i < POR_DIA; i++){ const guia = String(g++); hoyPaq.push(guia); const lid = `L${dia}-${i % 2}`;
        ev(base + i * 1000, "ESPERADO", guia, { lid, emp: "Xcargo" });
        ev(base + 36e5 + i * 1500, "RECIBIDO", guia, { lid, emp: "Xcargo" }); }
      // las devueltas de ayer vuelven a salir hoy
      const salen = [...devueltas.splice(0), ...(dia === DIAS - 1 ? hoyPaq.slice(0, Math.round(POR_DIA * 0.4)) : hoyPaq)];   // hoy: el 60 % sigue en bodega
      salen.forEach((guia, i) => {
        const r = i % NREPS, rid = reps[r], at = base + 3 * 36e5 + i * 1200;
        ev(at, "ASIGNADO", guia, { rid, sal: 1, zsal: zonas[r % NZONAS], zona: "Zona " + (r % NZONAS) });
        if(dia === DIAS - 1 && rnd() < 0.5) return;   // hoy: la mitad sigue en ruta
        if(rnd() < 0.08){ ev(at + 8 * 36e5, "DEVUELTO", guia, { rid, motivo: "No estaba", liq: true }); devueltas.push(guia); }
        else ev(at + 9 * 36e5, "ENTREGADO", guia, { rid });
      });
    }
    for(let i = 0; i < lista.length; i += 5000) aplicarRemotos(lista.slice(i, i + 5000));
    // IndexedDB termina de guardar (las escrituras son asíncronas)
    for(let i = 0; i < 600; i++){ const c = await idbTx("ev", "readonly", st => st.count()); if(c >= EV.size) break; await new Promise(r => setTimeout(r, 200)); }
    return { eventos: EV.size, paquetes: PAQ.size };
  }, { DIAS, POR_DIA, NREPS, NZONAS });
  console.log("Datos:", JSON.stringify(n));

  const cdp = await page.context().newCDPSession(page);
  const CPU = +(process.env.PERF_CPU || 4);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
  const res = { datos: n, cpu: CPU };

  // Arranque (desde la navegación hasta que los datos están listos y pintados)
  await page.reload();
  await page.waitForFunction(() => window.BODEGA_DATOS === true, null, { timeout: 600000 });
  res.arranque = await page.evaluate(() => Math.round(performance.now()));
  res.arranquePartes = await page.evaluate(async () => {
    let t = performance.now(); const todos = await idbTx("ev", "readonly", st => st.getAll()); const idbMs = performance.now() - t;
    t = performance.now(); POR_GUIA.forEach((_, g) => calcPaq(g)); const calcMs = performance.now() - t;
    return { leerIndexedDB: Math.round(idbMs), calcularPaquetes: Math.round(calcMs), eventos: todos.length };
  });

  // Pintar cada pestaña y la cabecera
  res.pestanas = await page.evaluate(() => {
    const o = {}; let t = performance.now(); pintarCabecera(); o.cabecera = Math.round(performance.now() - t);
    for(const v of VISTAS){ t = performance.now(); mostrarVista(v); o[v] = Math.round(performance.now() - t); }
    return o;
  });

  // Escaneo en Despachar: registrar + el repintado que dispara (cabecera + vista)
  await page.evaluate(() => { prefs.rep = "rp0"; savePrefs(); mostrarVista("vDespachar"); });
  res.escaneo = await page.evaluate(async () => {
    const enB = paquetes(p => p.estado === "BODEGA").map(p => p.guia).slice(0, 5), ms = [];
    for(const g of enB){
      const t = performance.now();
      registrar("ASIGNADO", g, { rid: "rp0", sal: 2, zsal: "z0" });
      await new Promise(r => setTimeout(r, 0)); await new Promise(r => requestAnimationFrame(() => r()));
      ms.push(Math.round(performance.now() - t));
    }
    return ms;
  });

  // Desglose de un escaneo: registrar (cálculo + guardar), cabecera, vista (JS) y diseño de la página (layout)
  res.escaneoPartes = await page.evaluate(async () => {
    const enB = paquetes(p => p.estado === "BODEGA").map(p => p.guia).slice(0, 5), o = { registrar: [], cabecera: [], vista: [], layout: [], nodosDOM: 0 };
    for(const g of enB){
      let t = performance.now(); oyentes.length; const guard = oyentes.slice(); oyentes.length = 0;
      registrar("ASIGNADO", g, { rid: "rp0", sal: 2, zsal: "z0" }); o.registrar.push(Math.round(performance.now() - t));
      oyentes.push(...guard);
      t = performance.now(); pintarCabecera(); o.cabecera.push(Math.round(performance.now() - t));
      t = performance.now(); pintarVista(); o.vista.push(Math.round(performance.now() - t));
      t = performance.now(); document.body.offsetHeight; o.layout.push(Math.round(performance.now() - t));
      await new Promise(r => setTimeout(r, 50));
    }
    o.nodosDOM = document.getElementsByTagName("*").length;
    return o;
  });

  // Llegan 40 lecturas de otro celular (sincronización)
  res.remotos = await page.evaluate(async () => {
    const enB = paquetes(p => p.estado === "BODEGA").map(p => p.guia).slice(0, 40), now = Date.now();
    const lista = enB.map((g, i) => ({ id: "perf-r-" + i, at: new Date(now + i).toISOString(), tipo: "ASIGNADO", guia: g, d: { rid: "rp1", sal: 1, zsal: "z1" }, por: "Luis", dev: "otro" }));
    const t = performance.now(); aplicarRemotos(lista);
    await new Promise(r => setTimeout(r, 200)); await new Promise(r => requestAnimationFrame(() => r()));
    return Math.round(performance.now() - t - 150);   // sin contar la espera de 150 ms a propósito
  });

  // Abrir Pagos y Consultar el historial
  res.pagos = await page.evaluate(() => { const t = performance.now(); abrirPagos(); return Math.round(performance.now() - t); });
  res.pagos2 = await page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach(d => d.close()); const t = performance.now(); abrirPagos(); return Math.round(performance.now() - t); });
  await page.keyboard.press("Escape");

  // Perfiles de CPU (funciones con más tiempo propio): 10 escaneos en Despachar y abrir Pagos
  await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 100 });
  async function perfil(fn, arg){
    await cdp.send("Profiler.start");
    await page.evaluate(fn, arg);
    const { profile } = await cdp.send("Profiler.stop");
    const self = new Map(), dt = profile.timeDeltas, byId = new Map(profile.nodes.map(x => [x.id, x]));
    profile.samples.forEach((id, i) => { const cf = byId.get(id).callFrame; if(!cf.url.includes("/js/")) return;
      const key = `${cf.functionName || "(anónima)"} ${cf.url.replace(/^.*?\/(bodega\/)?js\//, "$1")}:${cf.lineNumber + 1}`; self.set(key, (self.get(key) || 0) + (dt[i] || 0)); });
    return [...self].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, us]) => [k, Math.round(us / 1000)]);
  }
  await page.evaluate(() => { prefs.rep = "rp0"; savePrefs(); document.querySelectorAll("dialog[open]").forEach(d => d.close()); mostrarVista("vDespachar"); });
  res.perfilEscaneo = await perfil(async () => {
    const enB = paquetes(p => p.estado === "BODEGA").map(p => p.guia).slice(10, 20);
    for(const g of enB){ registrar("ASIGNADO", g, { rid: "rp0", sal: 2, zsal: "z0" }); await new Promise(r => setTimeout(r, 0)); await new Promise(r => requestAnimationFrame(() => r())); }
  });
  res.perfilPagos = await perfil(() => { abrirPagos(); });
  res.perfilArranque = await perfil(async () => { const todos = await idbTx("ev", "readonly", st => st.getAll()); return todos.length; });
  console.log(JSON.stringify(res, null, 1));
  if(process.env.PERF_OUT) fs.writeFileSync(process.env.PERF_OUT, JSON.stringify(res, null, 1));
});
