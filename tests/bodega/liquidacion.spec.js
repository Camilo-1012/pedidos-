// v2.89: liquidación de quincena por repartidor (llevados/entregados/devueltos, imprimir, compartir, Excel) y
// conteo desde movimientos (nube) igual al del celular.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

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
  await expect(jairo.locator(".pgCuenta")).toHaveText(/5\s*llevados\s*3\s*entregados\s*1\s*devueltos/);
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
  await expect(pl.locator(".liqDias tr.plTot")).toContainText("Total3$4.800");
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
  expect(r.jDet).toEqual(["LL00000001:En ruta", "LL00000002:Entregada", "LL00000003:Después la llevó John"]);
  expect(r.jNo).toEqual(["LL00000004", "LL00000005"]);
  expect(r.h).toBe(4);
  expect([r.nubeJ, r.nubeH]).toEqual([3, 4]);
  expect(r.nubeNoJ).toEqual(["LL00000004", "LL00000005"]);
  expect(r.dia).toEqual({Jairo: 3, John: 4});        // Excel del día con el mismo criterio
  // En Pagos y en la liquidación se ve y se puede revisar guía por guía.
  await A.menu(page, "btnPagos");
  await page.locator("#pgQ").selectOption(await page.evaluate(() => quincenaDe(new Date().toISOString())));
  const jairo = page.locator(".pgCard", { hasText: "Jairo" });
  await expect(jairo.locator(".pgCuenta")).toContainText("3 llevados");
  await expect(jairo).toContainText("2 guía(s) escaneadas a su nombre por error");
  await jairo.locator("button", { hasText: "Liquidación" }).click();
  await expect(page.locator("#planilla .liqLlev tbody tr")).toHaveCount(3);
  await expect(page.locator("#planilla .liqNo tbody tr")).toHaveCount(2);
  await expect(page.locator("#planilla .liqNo")).toContainText("Pasó a John el mismo día (no la llevó)");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#ltActs button", { hasText: "Excel" }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^liquidacion-Jairo-/);
  expect(errs).toEqual([]);
});
