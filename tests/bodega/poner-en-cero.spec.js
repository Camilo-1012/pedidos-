// v2.88: «Poner en 0» la bodega (ajuste): filtros, desmarcar, confirmar con CERO, consultar, volver a recibir y deshacer.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

test("poner en 0: solo lo de la bodega, filtros, CERO, consulta, deshacer y recibir otra vez", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await A.nuevoLote(page, "Xcargo", "Daniel");
  await page.click("#recScan"); for(const g of ["AJ00000001", "AJ00000002", "AJ00000003", "AJ00000004", "AJ00000005"]) await A.leer(page, g); await page.click("#scClose");
  // 4 y 5 salen con Jairo; 5 vuelve como devuelto.
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "Jairo");
  await page.click("#desScan"); for(const g of ["AJ00000004", "AJ00000005"]) await A.leer(page, g); await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await page.click("#devScan"); await A.leer(page, "AJ00000005"); await page.click("#scClose");
  await expect(page.locator("#stBodega")).toHaveText("3");
  await expect(page.locator("#stDev")).toHaveText("1");

  await page.click("#btnMenu");
  await expect(page.locator("#btnAjuste")).toBeVisible();
  await page.click("#btnAjuste");
  await expect(page.locator("#ltTitle")).toHaveText("Poner en 0 la bodega");
  await expect(page.locator("#ltBody input[data-aj]")).toHaveCount(4);              // 3 nuevos + 1 devuelto; el de ruta no
  await expect(page.locator('#ltBody input[data-aj="AJ00000004"]')).toHaveCount(0);
  await page.selectOption("#ajQue", "dev");
  await expect(page.locator("#ltBody input[data-aj]")).toHaveCount(1);
  await page.selectOption("#ajQue", "nue");
  await expect(page.locator("#ltBody input[data-aj]")).toHaveCount(3);
  await page.uncheck('#ltBody input[data-aj="AJ00000003"]');
  await expect(page.locator("#ajOk")).toHaveText("Poner en 0 (2)");
  if(process.env.CAPTURAS) await page.screenshot({ path: (process.env.CAPTURAS_DIR || "/tmp") + "/poner-en-cero.png" });
  await page.click("#ajNinguno");
  await expect(page.locator("#ajOk")).toBeDisabled();
  await page.click("#ajTodos");
  await page.uncheck('#ltBody input[data-aj="AJ00000003"]');
  await page.selectOption("#ajMot", "Mal cargue");
  await page.click("#ajOk");
  // Pide escribir CERO.
  await page.fill("#pd_c", "si");
  await page.click("#pdYes");
  await expect(page.locator("#pdErr")).toHaveText("Escribe CERO.");
  await page.fill("#pd_c", "cero");
  await page.click("#pdYes");
  await expect(page.locator("#ltTitle")).toContainText("Ajuste AJ-");
  // v2.99: acta imprimible del ajuste.
  await expect(page.locator("#dlgLista")).toHaveClass(/conPlanilla/);
  await expect(page.locator("#planilla h1")).toHaveText("Acta de ajuste · bodega en 0");
  await expect(page.locator("#planilla .plTb tbody tr")).toHaveCount(2);
  await expect(page.locator("#planilla .plInfo")).toContainText("Mal cargue");
  await expect(page.locator("#planilla .plTb tbody tr").first()).toContainText("AJ00000001XcargoDaniel");   // el cargue «Daniel» = proveedor: una sola vez
  await expect(page.locator("#planilla .plTb tbody tr").first()).toContainText("Nuevo");
  await expect(page.locator("#planilla .plTb tbody tr").first()).toContainText("En 0");
  await expect(page.locator("#planilla .plFirmas")).toContainText("Revisó / autorizó");
  const [dlAj] = await Promise.all([page.waitForEvent("download"), page.locator("#ltActs button", { hasText: "Excel" }).click()]);
  expect(dlAj.suggestedFilename()).toMatch(/^acta-ajuste-AJ-\d{6}-\d{4}-[A-Z]+\.xlsx$/);
  const aj = (await page.locator("#ltTitle").textContent()).replace("Ajuste ", "");
  await page.keyboard.press("Escape");

  expect(await page.evaluate(() => ["AJ00000001", "AJ00000002", "AJ00000003", "AJ00000004", "AJ00000005"].map(g => paq(g).estado)))
    .toEqual(["FALTANTE", "FALTANTE", "BODEGA", "RUTA", "BODEGA"]);
  await expect(page.locator("#stBodega")).toHaveText("1");
  await expect(page.locator("#stDev")).toHaveText("1");
  // El resumen del día no inventa un repartidor para el ajuste.
  expect(await page.evaluate(() => resumenDia().filas.map(f => f.nombre))).toEqual(["Jairo"]);

  // Consultar dice que está puesta en 0.
  await page.click('nav.tabs button[data-v="vConsultar"]');
  await page.fill("#conGuia", "AJ00000001"); await page.click("#conForm button[type=submit]");
  await expect(page.locator("#conRes .donde")).toContainText("Puesta en 0 (ajuste de bodega)");
  await expect(page.locator("#conRes .donde")).toContainText(aj + " · Mal cargue");

  // Se vuelve a recibir una (pregunta y entra).
  await page.click('nav.tabs button[data-v="vRecibir"]');
  await page.click("#recScan");
  const q = A.leer(page, "AJ00000002");
  await expect(page.locator("#scAsk")).toContainText("figura como faltante");
  await page.click("#scAskYes");
  expect((await q).tipo).toBe("ok");
  await page.click("#scClose");

  // Deshacer: solo la que sigue puesta en 0.
  await page.click("#btnMenu"); await page.click("#btnAjuste");
  await page.locator("#ltActs button", { hasText: "Ajustes anteriores" }).click();
  await expect(page.locator("#ltBody li[data-ajn]")).toHaveCount(1);
  await page.locator("#ltBody li[data-ajn]").click();
  await expect(page.locator("#ltBody")).toContainText("1 ya se volvieron a recibir o cambiaron");
  await expect(page.locator("#planilla .plTb tbody tr", { hasText: "AJ00000002" })).toContainText("En bodega");
  await page.click("#ajDeshacer");
  await page.click("#pdYes");
  await expect(page.locator("#ltTitle")).toHaveText("Ajustes de bodega");
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => ["AJ00000001", "AJ00000002"].map(g => paq(g).estado))).toEqual(["BODEGA", "BODEGA"]);
  await expect(page.locator("#stBodega")).toHaveText("3");

  // v3.00: historial consolidado de todo lo puesto en 0 (imprimible), con los deshechos marcados.
  await page.click("#btnMenu"); await page.click("#btnAjuste");
  await page.locator("#ltActs button", { hasText: "Ajustes anteriores" }).click();
  await page.locator("#ltActs button", { hasText: "Historial para imprimir" }).click();
  await expect(page.locator("#ltTitle")).toHaveText("Historial de puestos en 0");
  await expect(page.locator("#dlgLista")).toHaveClass(/conPlanilla/);
  await expect(page.locator("#planilla h1")).toHaveText("Historial de puestos en 0");
  await expect(page.locator("#planilla .haAj tbody tr")).toHaveCount(1);
  await expect(page.locator("#planilla .haAj tbody tr")).toContainText(aj);
  await expect(page.locator("#planilla .haGuias tbody tr")).toHaveCount(2);
  await expect(page.locator("#planilla .haGuias tr.haDesh")).toHaveCount(1);
  await expect(page.locator("#planilla .haGuias tr.haDesh")).toContainText("AJ00000001");
  await expect(page.locator("#planilla .haGuias tr", { hasText: "AJ00000002" })).toContainText("En bodega");
  await expect(page.locator("#planilla .plRes")).toContainText("1paquetes puestos en 0");
  await expect(page.locator("#planilla .plRes")).toContainText("1deshechos (no cuentan)");
  await page.uncheck("#haDesh");
  await expect(page.locator("#planilla .haGuias tbody tr")).toHaveCount(1);
  const [dlH] = await Promise.all([page.waitForEvent("download"), page.locator("#ltActs button", { hasText: "Excel" }).click()]);
  expect(dlH.suggestedFilename()).toMatch(/^historial-puestos-en-0-\d{4}-\d{2}-\d{2}-a-\d{4}-\d{2}-\d{2}\.xlsx$/);
  expect(errs).toEqual([]);
});
