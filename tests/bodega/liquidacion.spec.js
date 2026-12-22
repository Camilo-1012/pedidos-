// v2.89: liquidación de quincena por repartidor (llevados/entregados/devueltos, imprimir, compartir, Excel) y
// conteo desde movimientos (nube) igual al del celular.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");
// Días y horas como en los celulares (Bogotá); GitHub corre en UTC.
test.use({ timezoneId: "America/Bogota" });

test("liquidación: conteos claros, hoja imprimible, imagen, Excel y cálculo de la nube igual al local", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  const CAP = process.env.CAPTURAS ? (n) => page.screenshot({ path: (process.env.CAPTURAS_DIR || "/tmp") + "/" + n + ".png", fullPage: false }) : async () => {};
  await A.entrar(page);
  await A.agregarRep(page, "Jairo"); await A.agregarRep(page, "John");
  await A.nuevoLote(page, "Xcargo", "L1");
  await page.click("#recScan");
  for (let i = 1; i <= 6; i++) await A.leer(page, "LQ0000000" + i);
  await page.click("#scClose");
  // Jairo: lleva 5 → 3 entregados, 1 devuelto, 1 en ruta. John: 1 entregado. Un entregado anulado no cuenta.
  await page.evaluate(() => {
    const j = repsActivos().find(r => r.nombre === "Jairo").rid, h = repsActivos().find(r => r.nombre === "John").rid;
    ["LQ00000001", "LQ00000002", "LQ00000003", "LQ00000004", "LQ00000005"].forEach(g => registrar("ASIGNADO", g, {rid: j}));
    registrar("ASIGNADO", "LQ00000006", {rid: h});
    ["LQ00000001", "LQ00000002"].forEach(g => registrar("ENTREGADO", g, {rid: j, por_rep: true}));
    registrar("ENTREGADO", "LQ00000003", {rid: j});
    registrar("DEVUELTO", "LQ00000004", {rid: j, motivo: "No estaba"});
    registrar("ENTREGADO", "LQ00000006", {rid: h});
    pintarTodo();
  });
  await A.menu(page, "btnPagos");
  await page.locator("#pgQ").selectOption(await page.evaluate(() => quincenaDe(new Date().toISOString())));
  const jairo = page.locator(".pgCard", { hasText: "Jairo" });
  await expect(jairo.locator(".pgOps tbody tr")).toHaveText([/Xcargo\s*5\s*3\s*1\s*1\s*\$4\.800/]);   // v3.18: llevó, entregó, devolvió, en ruta
  await expect(page.locator("#pgNubeAviso")).toHaveCount(0);
  await jairo.scrollIntoViewIfNeeded(); await CAP("liq-1-pagos");

  // Liquidación de Jairo.
  await jairo.locator("button", { hasText: "Liquidación" }).click();
  await expect(page.locator("#ltTitle")).toHaveText("Liquidación · Jairo");
  await expect(page.locator("#dlgLista")).toHaveClass(/conPlanilla/);
  const pl = page.locator("#planilla");
  await expect(pl.locator(".plNum b")).toHaveText(/^LQ-\d{4}-Q[12]-J$/);
  await expect(pl.locator(".plRes").first()).toContainText("5llevados");
  await expect(pl.locator(".plRes").first()).toContainText("3entregados (se pagan)");
  await expect(pl.locator(".plRes").first()).toContainText("60 %efectividad");
  await expect(pl.locator(".plRes").nth(1)).toContainText("$4.800valor de la quincena");
  await expect(pl.locator(".liqGuias tbody tr")).toHaveCount(3);
  await expect(pl.locator(".liqGuias tbody tr").first()).toContainText("En su app");
  await expect(pl.locator(".liqDias tr.plTot")).toContainText("Total531$4.800");   // v2.92 (v3.08: + devueltos): llevados y entregados por día de salida
  await expect(pl.locator(".plFirmas")).toContainText("Recibí conforme (repartidor)");
  await CAP("liq-2-hoja");
  if(process.env.CAPTURAS){ const b64 = await page.evaluate(async () => { const b = await imagenLiq(datosLiq(repsActivos().find(r => r.nombre === "Jairo").rid, quincenaDe(new Date().toISOString()))); return await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result.split(",")[1]); f.readAsDataURL(b); }); });
    require("fs").writeFileSync((process.env.CAPTURAS_DIR || "/tmp") + "/liq-3-imagen.png", Buffer.from(b64, "base64")); }
  // Imagen para WhatsApp y texto.
  const img = await page.evaluate(async () => { const b = await imagenLiq(datosLiq(repsActivos().find(r => r.nombre === "Jairo").rid, quincenaDe(new Date().toISOString()))); return {tipo: b.type, tam: b.size}; });
  expect(img.tipo).toBe("image/png"); expect(img.tam).toBeGreaterThan(5000);
  expect(await page.evaluate(() => textoLiq(datosLiq(repsActivos().find(r => r.nombre === "Jairo").rid, quincenaDe(new Date().toISOString())))))
    .toContain("Llevados: 5 · Entregados: 3 · Devueltos: 1");
  // Excel.
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#ltActs button", { hasText: "Excel" }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^liquidacion-Jairo-\d{4}-\d{2}-[12]\.xlsx$/);
  // Volver a Pagos quita el modo planilla.
  await page.locator("#ltActs button", { hasText: "Volver a Pagos" }).click();
  await expect(page.locator("#ltTitle")).toHaveText("Pagos a repartidores");
  await expect(page.locator("#dlgLista")).not.toHaveClass(/conPlanilla/);

  // Mismo conteo desde movimientos (lo que se usa con la nube), con un entregado anulado.
  await page.evaluate(() => { const e = [...EV.values()].find(x => x.tipo === "ENTREGADO" && x.guia === "LQ00000003"); registrar("ANULAR", "LQ00000003", {ref: e.id}); });
  const cmp = await page.evaluate(() => {
    const q = quincenaDe(new Date().toISOString()), m = resumenEventosQ([...EV.values()].map(e => ({...e})), q);
    return repsActivos().map(r => { const x = m.get(r.rid) || {ent: [], llev: new Set(), dev: 0, fal: 0}, s = resumenQuincena(r.rid, q);
      return [r.nombre, x.ent.map(p => p.guia).join(","), s.ent.map(p => p.guia).join(","), x.llev.size, s.llev, x.dev, s.dev]; });
  });
  for (const [, nubeEnt, locEnt, nubeLl, locLl, nubeDev, locDev] of cmp){ expect(nubeEnt).toBe(locEnt); expect(nubeLl).toBe(locLl); expect(nubeDev).toBe(locDev); }
  expect(cmp.find(x => x[0] === "Jairo")[1]).toBe("LQ00000001,LQ00000002");

  // Quincena vieja: avisa que puede salir incompleta (sin nube conectada).
  const vieja = await page.evaluate(() => quincenasRecientes(6).pop());
  await page.locator("#pgQ").selectOption(vieja);
  await expect(page.locator("#pgNubeAviso")).toContainText("Conecta la nube");
  expect(errs).toEqual([]);
});

// v2.90: «llevados» reales. Caso de Camilo: la liquidación decía 87 y Jairo llevó 54 (guías escaneadas a su nombre por
// error que se pasaron a otro repartidor el mismo día seguían sumándole).
test("llevados: no cuenta lo escaneado por error y pasado a otro el mismo día; sí lo que él reportó; sin duplicar 2.ª salida", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo"); await A.agregarRep(page, "John");
  await A.nuevoLote(page, "Xcargo", "L1");
  await page.click("#recScan");
  for (let i = 1; i <= 6; i++) await A.leer(page, "LL0000000" + i);
  await page.click("#scClose");
  await page.evaluate(() => {
    const j = repsActivos().find(r => r.nombre === "Jairo").rid, h = repsActivos().find(r => r.nombre === "John").rid;
    ["LL00000001", "LL00000002", "LL00000003", "LL00000004", "LL00000005"].forEach(g => registrar("ASIGNADO", g, {rid: j}));
    // 4 y 5: por error a Jairo, pasados a John (escaneo y «Corregir asignación») el mismo día.
    registrar("ASIGNADO", "LL00000004", {rid: h, reasigna: true, de: j});
    registrar("ASIGNADO", "LL00000005", {rid: h, reasigna: true, de: j, motivo: "Corrección"});
    // 3: Jairo la reportó «no estaba» y luego pasó a John: los dos la llevaron.
    registrar("NO_ENTREGADO", "LL00000003", {rid: j, motivo: "No estaba"});
    registrar("ASIGNADO", "LL00000003", {rid: h, reasigna: true, de: j});
    // 1: otra salida del mismo Jairo (no duplica). 2: entregada.
    registrar("ASIGNADO", "LL00000001", {rid: j, reasigna: true, de: j, motivo: "Cambio de zona"});
    registrar("ENTREGADO", "LL00000002", {rid: j});
    registrar("ASIGNADO", "LL00000006", {rid: h});
    pintarTodo();
  });
  const r = await page.evaluate(() => {
    const q = quincenaDe(new Date().toISOString()), j = repsActivos().find(x => x.nombre === "Jairo").rid, h = repsActivos().find(x => x.nombre === "John").rid;
    const sj = resumenQuincena(j, q), sh = resumenQuincena(h, q), m = resumenEventosQ([...EV.values()].map(e => ({...e})), q);
    const dia = Object.fromEntries(resumenDia().filas.map(f => [f.nombre, f.asignados]));
    return {j: sj.llev, jDet: sj.llevDet.map(x => x.guia + ":" + x.fin), jNo: sj.llevNo.map(x => x.guia), h: sh.llev,
      nubeJ: m.get(j).llev.size, nubeH: m.get(h).llev.size, nubeNoJ: m.get(j).no.map(x => x.guia), dia};
  });
  expect(r.j).toBe(3);
  // v2.93: «cómo terminó» cada salida (cuadre): LL00000003 la reportó él y pasó a John → la terminó otro.
  expect(r.jDet).toEqual(["LL00000001:En ruta (sin liquidar)", "LL00000002:Entregada", expect.stringMatching(/^LL00000003:Pasó a John el /)]);
  expect(r.jNo).toEqual(["LL00000004", "LL00000005"]);
  expect(r.h).toBe(4);
  expect([r.nubeJ, r.nubeH]).toEqual([3, 4]);
  expect(r.nubeNoJ).toEqual(["LL00000004", "LL00000005"]);
  expect(r.dia).toEqual({Jairo: 3, John: 4});        // Excel del día con el mismo criterio
  // En Pagos y en la liquidación se ve y se puede revisar guía por guía.
  await A.menu(page, "btnPagos");
  await page.locator("#pgQ").selectOption(await page.evaluate(() => quincenaDe(new Date().toISOString())));
  const jairo = page.locator(".pgCard", { hasText: "Jairo" });
  await expect(jairo.locator(".pgOps tbody tr").last().locator("td").nth(1)).toHaveText("3");
  await expect(jairo).toContainText("2 guía(s) escaneadas a su nombre por error");
  await jairo.locator("button", { hasText: "Liquidación" }).click();
  await expect(page.locator("#planilla .liqLlev tbody tr")).toHaveCount(3);
  await expect(page.locator("#planilla .liqNo tbody tr")).toHaveCount(2);
  await expect(page.locator("#planilla .liqNo")).toContainText("Pasó a John el mismo día (no la llevó)");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#ltActs button", { hasText: "Excel" }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^liquidacion-Jairo-/);
  expect(errs).toEqual([]);
});

// v2.92: caso real de Jairo Cárdenas (1–3 dic): salió 37 / 23 / 27 y la liquidación del 1 se cerró el 2 a las 06:06,
// así que «Entregados por día» decía 2 dic: 60. Ahora cada entregado cuenta el día que salió (y en su quincena).
test("liquidación por día de salida: lo liquidado al otro día cuenta el día que salió; la quincena es la de la salida", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo"); await A.agregarRep(page, "John");
  const rid = await page.evaluate(() => {
    const j = repsActivos().find(r => r.nombre === "Jairo").rid, h = repsActivos().find(r => r.nombre === "John").rid;
    const ev = (tipo, guia, d, at) => ({id: crypto.randomUUID(), at: new Date(at).toISOString(), tipo, guia, d, por: "Luis", dev: "x"});
    const L = [];
    const salida = (gs, sal, ent) => gs.forEach(g => L.push(ev("RECIBIDO", g, {emp: "Xcargo"}, sal.replace(/:\d\d-/, ":00-")), ev("ASIGNADO", g, {rid: j, sal: 1}, sal), ev("ENTREGADO", g, {rid: j}, ent)));
    salida(["SD00000011", "SD00000012", "SD00000013"], "2026-12-01T09:46:00-05:00", "2026-12-02T06:06:00-05:00");   // liquidada al otro día
    salida(["SD00000021", "SD00000022"], "2026-12-02T10:33:00-05:00", "2026-12-02T21:30:00-05:00");
    salida(["SD00000031", "SD00000032"], "2026-12-03T10:38:00-05:00", "2026-12-03T19:31:00-05:00");
    // Salió el 1, «cambio de zona» (a él mismo) el 2 y entregada el 2: cuenta el 1.
    L.push(ev("RECIBIDO", "SD00000014", {emp: "Xcargo"}, "2026-12-01T09:00:00-05:00"), ev("ASIGNADO", "SD00000014", {rid: j}, "2026-12-01T09:50:00-05:00"),
      ev("ASIGNADO", "SD00000014", {rid: j, reasigna: true, de: j, motivo: "Cambio de zona"}, "2026-12-02T08:00:00-05:00"), ev("ENTREGADO", "SD00000014", {rid: j}, "2026-12-02T21:30:00-05:00"));
    // v2.93: salió con Jairo el 1, se cerró como «Entregado» el 2 a las 06:06, volvió a la bodega y la entregó John: es de John.
    L.push(ev("RECIBIDO", "SD00000015", {emp: "Xcargo"}, "2026-12-01T09:00:00-05:00"), ev("ASIGNADO", "SD00000015", {rid: j}, "2026-12-01T09:55:00-05:00"),
      ev("ENTREGADO", "SD00000015", {rid: j}, "2026-12-02T06:06:00-05:00"), ev("RECIBIDO", "SD00000015", {emp: "Xcargo"}, "2026-12-02T10:00:00-05:00"),
      ev("ASIGNADO", "SD00000015", {rid: h}, "2026-12-02T10:01:00-05:00"), ev("ENTREGADO", "SD00000015", {rid: h}, "2026-12-02T21:00:00-05:00"));
    // Salió el 30 nov y se liquidó el 1 dic: es de la quincena 16–30 nov.
    L.push(ev("RECIBIDO", "SD00000001", {emp: "Xcargo"}, "2026-11-30T08:00:00-05:00"), ev("ASIGNADO", "SD00000001", {rid: j}, "2026-11-30T18:00:00-05:00"), ev("ENTREGADO", "SD00000001", {rid: j}, "2026-12-01T06:00:00-05:00"));
    aplicarRemotos(L); pintarTodo();
    return j;
  });
  const r = await page.evaluate(rid => {
    const d = datosLiq(rid, "2026-12-1"), nov = resumenQuincena(rid, "2026-11-2");
    const m = resumenEventosQ([...EV.values()].map(e => ({...e})), "2026-12-1").get(rid);
    const c = d.s.cuadre, cn = cuadreDe(m.det, m.ent);
    return {dias: d.dias, n: d.s.n, llev: d.s.llev, nov: nov.ent.map(p => p.guia), nubeEnt: m.ent.map(x => x.guia + "@" + diaDe(x.salio)),
      cuadre: [c.llev, c.ent, c.dev, c.fal, c.ruta, c.otraSalida, c.otro, c.bodega, c.ok], nube: [cn.llev, cn.ent, cn.otraSalida, cn.otro, cn.ok],
      fin: Object.fromEntries(d.s.llevDet.filter(x => x.cat !== "ent").map(x => [x.guia + "@" + diaDe(x.at), x.cat]))};
  }, rid);
  // Llevados como el script de Supabase y las planillas: SD00000014 salió el 1 y se le volvió a registrar el 2 (cambio de
  // zona) → cuenta el 1 y el 2; la entrega cuenta en su última salida (el 2). SD00000015 salió con él el 1 pero la entregó John.
  expect(r.dias).toEqual([["2026-12-01", 5, 3, 0, 4800], ["2026-12-02", 3, 3, 0, 4800], ["2026-12-03", 2, 2, 0, 3200]]);   // v3.08: + devueltas · v3.11: + valor del día
  expect([r.n, r.llev]).toEqual([8, 10]);
  // Cuadre: llevados 10 = 8 entregadas + 1 volvió a salir con él + 1 la terminó otro. Igual desde la nube.
  expect(r.cuadre).toEqual([10, 8, 0, 0, 0, 1, 1, 0, true]);
  expect(r.nube).toEqual([10, 8, 1, 1, true]);
  expect(r.fin).toEqual({"SD00000014@2026-12-01": "otraSalida", "SD00000015@2026-12-01": "otro"});
  expect(r.nov).toEqual(["SD00000001"]);
  expect(r.nubeEnt).toEqual(["SD00000011@2026-12-01", "SD00000012@2026-12-01", "SD00000013@2026-12-01",
    "SD00000014@2026-12-02", "SD00000021@2026-12-02", "SD00000022@2026-12-02", "SD00000031@2026-12-03", "SD00000032@2026-12-03"]);
  // En la hoja: una fila por día de salida con llevados y entregados.
  await page.evaluate(rid => abrirLiq(rid, "2026-12-1"), rid);
  const filas = page.locator("#planilla .liqDias tbody tr");
  await expect(filas).toHaveCount(4);
  await expect(filas.nth(0)).toHaveText(/mar 1 dic\s*5\s*3\s*\d+\s*\$4\.800/);
  await expect(filas.nth(1)).toHaveText(/mié 2 dic\s*3\s*3\s*\d+\s*\$4\.800/);
  await expect(filas.nth(2)).toHaveText(/jue 3 dic\s*2\s*2\s*\d+\s*\$3\.200/);
  await expect(filas.nth(3)).toHaveText(/Total\s*10\s*8\s*\d+\s*\$12\.800/);
  await expect(page.locator("#planilla .liqCuadre")).toContainText("Llevados (suma)10");
  await expect(page.locator("#planilla .liqRevisar tbody tr")).toHaveCount(1);
  await expect(page.locator("#planilla .liqRevisar")).toContainText("la llevó John");
  await expect(page.locator("#planilla .liqGuias tbody tr").first()).toContainText("01/12 09:46");
  expect(errs).toEqual([]);
});
