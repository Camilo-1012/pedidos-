// v2.57: en Devolver se ve CUÁLES paquetes devolvió hoy el repartidor (guía, hora, motivo, dónde está ahora),
// no solo la cantidad; tocar «devueltos hoy» lleva a la lista. Deshacer quita la devolución de la lista.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

test("Devolver: lista de devueltos hoy con motivo; deshacer la quita; reasignado muestra dónde está", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo"); await A.agregarRep(page, "John");
  await A.nuevoLote(page, "Xcargo", "L1");
  await page.click("#recScan");
  for(const g of ["DV00000001", "DV00000002", "DV00000003", "DV00000004"]) await A.leer(page, g);
  await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await page.locator("#desReps button", { hasText: "Jairo" }).click();
  await page.click("#desScan");
  for(const g of ["DV00000001", "DV00000002", "DV00000003", "DV00000004"]) await A.leer(page, g);
  await page.click("#scClose");

  await page.click('nav.tabs button[data-v="vDevolver"]');
  await expect(page.locator("#devHoy li")).toHaveText(["Hoy no ha devuelto paquetes."]);
  await page.selectOption("#devMotivo", "Dirección errada");
  await page.click("#devScan");
  await A.leer(page, "DV00000001");
  await page.click("#scClose");
  await page.selectOption("#devMotivo", "Rechazado por el cliente");
  await page.click("#devScan");
  await A.leer(page, "DV00000002");
  await A.leer(page, "DV00000003");
  await page.click("#scUndo");                       // DV00000003 no se devolvió
  await page.click("#scClose");

  await expect(page.locator("#devKpis .kpi").nth(2)).toHaveText("2devueltos hoy");
  await expect(page.locator("#hDevHoy")).toHaveText("Devueltos hoy · 2");
  const filas = page.locator("#devHoy li");
  await expect(filas).toHaveCount(2);
  await expect(filas.nth(0)).toContainText("DV00000002");
  await expect(filas.nth(0)).toContainText(/Devuelto \d{1,2}:\d{2}.* · Rechazado por el cliente · recibió /);
  await expect(filas.nth(1)).toContainText("DV00000001");
  await expect(filas.nth(1)).toContainText("Dirección errada");
  await expect(page.locator("#devLista")).toContainText("DV00000003");    // sigue por liquidar

  // Se vuelve a despachar a John: sigue en la lista de hoy de Jairo, con dónde está ahora.
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await page.locator("#desReps button", { hasText: "John" }).click();
  await page.click("#desScan"); await A.leer(page, "DV00000001"); await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await page.locator("#devReps button", { hasText: "Jairo" }).click();
  await expect(page.locator("#devHoy li", { hasText: "DV00000001" })).toContainText("ahora: En ruta con John");

  // Tocar el indicador lleva a la lista.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator("#devKpis .kpi").nth(2).click();
  await expect(page.locator("#hDevHoy")).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath("devueltos-hoy.png") });
  expect(errs).toEqual([]);
});

test("v2.61: la cabecera separa «en bodega (nuevos)» de «devueltos en bodega»; al volver a despacharlos salen de la lista", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await A.nuevoLote(page, "Xcargo", "L1");
  await page.click("#recScan");
  for(const g of ["DA00000001", "DA00000002", "DA00000003"]) await A.leer(page, g);
  await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await page.locator("#desReps button", { hasText: "Jairo" }).click();
  await page.click("#desScan"); await A.leer(page, "DA00000001"); await A.leer(page, "DA00000002"); await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await page.selectOption("#devMotivo", "Dirección errada");
  await page.click("#devScan"); await A.leer(page, "DA00000001"); await page.click("#scClose");
  await expect(page.locator("#stBodega")).toHaveText("1");          // DA00000003: nuevo, nunca salió
  await expect(page.locator("#stDev")).toHaveText("1");             // DA00000001: devuelto
  await expect(page.locator("#stDevBox")).toHaveClass(/warn/);
  await page.click("#stDevBox");
  await expect(page.locator("#ltBody li.paq")).toHaveCount(1);
  await expect(page.locator("#ltBody li.paq")).toContainText(/DA00000001.*Devuelto .* por Jairo · Dirección errada/s);
  await page.keyboard.press("Escape");
  // Consultar: «En bodega» son los nuevos; «Devueltos» aparte.
  await page.click('nav.tabs button[data-v="vConsultar"]');
  await page.click("#conBodega");
  await expect(page.locator("#conListaBox h3")).toHaveText("En bodega (nuevos) (1)");
  await page.click("#conDevueltos");
  await expect(page.locator("#conListaBox h3")).toHaveText("Devueltos en bodega (1)");
  // Se vuelve a despachar: sale de «devueltos».
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await page.click("#desScan"); await A.leer(page, "DA00000001"); await page.click("#scClose");
  await expect(page.locator("#stDev")).toHaveText("0");
  await expect(page.locator("#stDevBox")).not.toHaveClass(/warn/);
  expect(errs).toEqual([]);
});

test("v2.62: en «Cerrar liquidación» se puede marcar Devolución con su motivo (repartidor sin app)", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Leydi");
  await A.nuevoLote(page, "Xcargo", "L1");
  await page.click("#recScan"); for(const g of ["LQ00000001", "LQ00000002", "LQ00000003", "LQ00000004"]) await A.leer(page, g); await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await page.locator("#desReps button", { hasText: "Leydi" }).click();
  await page.click("#desScan"); for(const g of ["LQ00000001", "LQ00000002", "LQ00000003", "LQ00000004"]) await A.leer(page, g); await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await expect(page.locator("#devNota")).toContainText("devolución o faltantes");
  await page.click("#devCerrar");
  await expect(page.locator('#ltBody select[data-guia="LQ00000001"] option')).toHaveText(["Entregado", "Devolución", "Faltante", "Sigue con él"]);
  await expect(page.locator('#ltBody select[data-mot="LQ00000001"]')).toBeHidden();
  await page.selectOption('#ltBody select[data-guia="LQ00000001"]', "DEVUELTO");
  await expect(page.locator('#ltBody select[data-mot="LQ00000001"]')).toBeVisible();
  await page.selectOption('#ltBody select[data-mot="LQ00000001"]', "Dirección errada");
  await page.selectOption('#ltBody select[data-guia="LQ00000002"]', "DEVUELTO");     // motivo por defecto: «No estaba»
  await page.selectOption('#ltBody select[data-guia="LQ00000003"]', "FALTANTE");
  await expect(page.locator("#lqRes")).toContainText("Entregados 1 · Devoluciones 2 · Faltantes 1 · Siguen con él 0");
  await page.screenshot({ path: test.info().outputPath("liquidar-devolucion.png") });
  await page.click("#ltActs button.primary");
  await expect(page.locator("#dlgPedir")).toContainText("como faltantes de Leydi");
  await page.click("#pdYes");                      // faltantes
  await expect(page.locator("#dlgPedir")).toContainText("quedan como devueltos por Leydi");
  await page.click("#pdYes");                      // devoluciones: están en bodega
  await expect(page.locator("#dlgPedir")).toBeHidden();
  await expect(page.locator("#dlgLista")).toBeHidden();
  expect(await page.evaluate(() => ["LQ00000001", "LQ00000002", "LQ00000003", "LQ00000004"].map(g => [paq(g).estado, paq(g).motivo || "", !!paq(g).esDev])))
    .toEqual([["BODEGA", "Dirección errada", true], ["BODEGA", "No estaba", true], ["FALTANTE", "", false], ["ENTREGADO", "", false]]);
  await expect(page.locator("#stDev")).toHaveText("2");
  await expect(page.locator("#hDevHoy")).toHaveText("Devueltos hoy · 2");
  expect(errs).toEqual([]);
});

test("v2.63: en la liquidación se marca rápido por escáner o escribiendo la guía (o sus últimos números)", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Leydi");
  await A.nuevoLote(page, "Xcargo", "L1");
  const gs = ["MK00001001", "MK00001002", "MK00002003", "MK00002013"];
  await page.click("#recScan"); for(const g of gs) await A.leer(page, g); await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await page.locator("#desReps button", { hasText: "Leydi" }).click();
  await page.click("#desScan"); for(const g of gs) await A.leer(page, g); await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await page.click("#devCerrar");
  // Escribiendo: últimos 4 números → Devolución con el motivo elegido.
  await page.selectOption("#lqComoMot", "Rechazado por el cliente");
  await page.fill("#lqGuia", "1001"); await page.press("#lqGuia", "Enter");
  await expect(page.locator("#lqMsg")).toHaveText("MK00001001: Devolución · Rechazado por el cliente.");
  await expect(page.locator('#ltBody select[data-guia="MK00001001"]')).toHaveValue("DEVUELTO");
  await expect(page.locator('#ltBody select[data-mot="MK00001001"]')).toHaveValue("Rechazado por el cliente");
  await expect(page.locator("#lqGuia")).toHaveValue("");
  // Ambiguo y que no está.
  await page.fill("#lqGuia", "013"); await page.click("#lqMarcar");
  await expect(page.locator("#lqMsg")).toContainText("al menos sus últimos 4");
  await page.fill("#lqGuia", "9999"); await page.click("#lqMarcar");
  await expect(page.locator("#lqMsg")).toHaveText("9999 no está en la liquidación de Leydi.");
  // Con el escáner: Faltante.
  await page.selectOption("#lqComo", "FALTANTE");
  await expect(page.locator("#lqComoMotL")).toBeHidden();
  await page.click("#lqScan");
  await expect(page.locator("#scTarget")).toHaveText("Leydi · marcar como Faltante");
  expect((await A.leer(page, "MK00002013")).txt).toBe("Faltante");
  expect((await A.leer(page, "MK00009999")).tipo).toBe("mal");
  await page.click("#scClose");
  await expect(page.locator("#dlgLista")).toBeVisible();
  await expect(page.locator('#ltBody select[data-guia="MK00002013"]')).toHaveValue("FALTANTE");
  await expect(page.locator("#lqRes")).toContainText("Entregados 2 · Devoluciones 1 · Faltantes 1 · Siguen con él 0");
  await page.screenshot({ path: test.info().outputPath("liquidar-buscar.png") });
  expect(errs).toEqual([]);
});
