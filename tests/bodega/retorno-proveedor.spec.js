// v2.63: devolver al proveedor. Solo devueltos en bodega, escaneados uno por uno; pasan a «Devuelto al proveedor»
// (el contador de devueltos baja), con acta (número, lista, totales, firmas) para WhatsApp, PDF y Excel.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

test("devolver al proveedor: solo devueltos, pregunta si es de otro proveedor, deshacer, acta y actas anteriores", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  // Dos cargues: Daniel y Javier.
  await A.nuevoLote(page, "Xcargo", "Daniel");
  await page.click("#recScan"); for(const g of ["RT00000001", "RT00000002", "RT00000003", "RT00000009"]) await A.leer(page, g); await page.click("#scClose");
  await page.evaluate(() => { const l = [...LOTES.values()].find(x => x.nombre === "Daniel"); registrar("LOTE", null, {lid: l.lid, nombre: l.nombre, emp: l.emp, esperado: 0, prov: "Daniel"}); });
  await A.nuevoLote(page, "Xcargo", "Javier");
  await page.click("#recScan"); await A.leer(page, "RT00000004"); await page.click("#scClose");
  await page.evaluate(() => { const l = [...LOTES.values()].find(x => x.nombre === "Javier"); registrar("LOTE", null, {lid: l.lid, nombre: l.nombre, emp: l.emp, esperado: 0, prov: "Javier"}); pintarTodo(); });
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await page.locator("#desReps button", { hasText: "Jairo" }).click();
  await page.click("#desScan"); for(const g of ["RT00000001", "RT00000002", "RT00000003", "RT00000004"]) await A.leer(page, g); await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await page.selectOption("#devMotivo", "Dirección errada");
  await page.click("#devScan"); for(const g of ["RT00000001", "RT00000002", "RT00000003", "RT00000004"]) await A.leer(page, g); await page.click("#scClose");
  await expect(page.locator("#stDev")).toHaveText("4");
  await expect(page.locator("#devProvN")).toHaveText("4");

  // Devolver a Daniel.
  await page.click("#devProvBtn");
  await expect(page.locator("#pd_prov option")).toContainText(["Daniel · 3 devuelto(s)", "Javier · 1 devuelto(s)"]);
  await page.selectOption("#pd_prov", "Daniel");
  await page.click("#pdYes");
  await expect(page.locator("#dlgScan")).toBeVisible();
  await expect(page.locator("#scTarget")).toContainText("Para: Daniel · acta AD-");
  expect((await A.leer(page, "RT00000001")).txt).toBe("Entregada a Daniel · Xcargo · Dirección errada");
  expect((await A.leer(page, "RT00000002")).tipo).toBe("ok");
  expect((await A.leer(page, "RT00000001")).tipo).toBe("rep");                         // ya entregada
  expect((await A.leer(page, "RT00000009")).txt).toContain("No está en devueltos (en bodega)");   // nuevo, nunca salió
  // De otro proveedor: pregunta; «Omitir» no la entrega.
  const q = A.leer(page, "RT00000004");
  await expect(page.locator("#scAsk")).toContainText("RT00000004 es de Javier, no de Daniel");
  await page.click("#scAskNo");
  expect((await q).txt).toBe("Omitida: es de Javier");
  // RT00000003 se lee y se deshace.
  await A.leer(page, "RT00000003"); await page.click("#scUndo");
  await expect(page.locator("#scN")).toHaveText("2");
  await page.click("#scClose");

  // Al terminar sale el acta.
  await expect(page.locator("#ltTitle")).toHaveText("Acta · Daniel");
  await expect(page.locator("#planilla h1")).toHaveText("Acta de devolución al proveedor");
  await expect(page.locator("#planilla .plTb tbody tr")).toHaveCount(2);
  await expect(page.locator("#planilla .plTb tbody tr").first()).toContainText("RT00000001XcargoDirección erradaJairo");
  await expect(page.locator("#planilla .plFirmas")).toContainText("Recibí conforme (proveedor)");
  const acta = await page.locator("#planilla .plNum b").textContent();
  expect(acta).toMatch(/^AD-\d{6}-\d{4}-D$/);
  await page.keyboard.press("Escape");

  // Estados y contadores.
  expect(await page.evaluate(() => ["RT00000001", "RT00000002", "RT00000003", "RT00000004"].map(g => paq(g).estado))).toEqual(["RETORNADO", "RETORNADO", "BODEGA", "BODEGA"]);
  await expect(page.locator("#stDev")).toHaveText("2");
  await expect(page.locator("#devProvN")).toHaveText("2");
  // Recorrido de la guía.
  await page.click('nav.tabs button[data-v="vConsultar"]');
  await page.fill("#conGuia", "RT00000001"); await page.click("#conForm button[type=submit]");
  await expect(page.locator("#conRes")).toContainText("Devuelto al proveedor");
  await expect(page.locator("#conRes")).toContainText("Devuelta al proveedor");
  await expect(page.locator("#conRes")).toContainText("a Daniel · acta " + acta);
  // Actas anteriores.
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await page.click("#devActas");
  await expect(page.locator("#ltBody li[data-acta]")).toHaveCount(1);
  await expect(page.locator("#ltBody li[data-acta]")).toContainText(acta + " Daniel");
  await page.locator("#ltBody li[data-acta]").click();
  await expect(page.locator("#planilla .plTb tbody tr")).toHaveCount(2);
  await page.screenshot({ path: test.info().outputPath("acta.png") });
  expect(errs).toEqual([]);
});
