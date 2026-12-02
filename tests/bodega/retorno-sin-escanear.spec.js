// v2.87: devolver al proveedor sin escanear otra vez los devueltos que ya se escanearon al volver a la bodega.
// Lista con todos marcados (se desmarca lo que no se entrega) → confirmar → RETORNO con una sola acta.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

test("devolver al proveedor sin escanear: todos marcados, desmarcar uno, acta, otro proveedor no se toca", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await A.nuevoLote(page, "Xcargo", "Daniel");
  await page.click("#recScan"); for(const g of ["RT00000001", "RT00000002", "RT00000003"]) await A.leer(page, g); await page.click("#scClose");
  await page.evaluate(() => { const l = [...LOTES.values()].find(x => x.nombre === "Daniel"); registrar("LOTE", null, {lid: l.lid, nombre: l.nombre, emp: l.emp, esperado: 0, prov: "Daniel"}); });
  await A.nuevoLote(page, "Xcargo", "Javier");
  await page.click("#recScan"); await A.leer(page, "RT00000004"); await page.click("#scClose");
  await page.evaluate(() => { const l = [...LOTES.values()].find(x => x.nombre === "Javier"); registrar("LOTE", null, {lid: l.lid, nombre: l.nombre, emp: l.emp, esperado: 0, prov: "Javier"}); pintarTodo(); });
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "Jairo");
  await page.click("#desScan"); for(const g of ["RT00000001", "RT00000002", "RT00000003", "RT00000004"]) await A.leer(page, g); await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await page.selectOption("#devMotivo", "Dirección errada");
  await page.click("#devScan"); for(const g of ["RT00000001", "RT00000002", "RT00000003", "RT00000004"]) await A.leer(page, g); await page.click("#scClose");
  await expect(page.locator("#devProvN")).toHaveText("4");

  await page.click("#devProvBtn");
  await page.selectOption("#pd_prov", "Daniel");
  await page.check("#pd_todos");
  await page.click("#pdYes");
  await expect(page.locator("#dlgScan")).toBeHidden();
  await expect(page.locator("#ltTitle")).toHaveText("Devolver a Daniel");
  await expect(page.locator("#ltBody input[data-rv]")).toHaveCount(3);
  await expect(page.locator("#rvOk")).toHaveText("Entregar 3 a Daniel");
  await page.uncheck('#ltBody input[data-rv="RT00000003"]');
  await expect(page.locator("#rvOk")).toHaveText("Entregar 2 a Daniel");
  if(process.env.CAPTURAS) await page.screenshot({ path: (process.env.CAPTURAS_DIR || "/tmp") + "/retorno-sin-escanear.png" });
  await page.click("#rvNinguno");
  await expect(page.locator("#rvOk")).toBeDisabled();
  await page.click("#rvTodos");
  await page.uncheck('#ltBody input[data-rv="RT00000003"]');
  await page.click("#rvOk");
  await expect(page.locator("#pdTitle")).toHaveText("Devolver al proveedor");
  await page.click("#pdYes");

  await expect(page.locator("#ltTitle")).toHaveText("Acta · Daniel");
  await expect(page.locator("#planilla .plTb tbody tr")).toHaveCount(2);
  await expect(page.locator("#planilla .plTb tbody tr").first()).toContainText("RT00000001XcargoDirección erradaJairo");
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => ["RT00000001", "RT00000002", "RT00000003", "RT00000004"].map(g => paq(g).estado))).toEqual(["RETORNADO", "RETORNADO", "BODEGA", "BODEGA"]);
  expect(await page.evaluate(() => new Set(["RT00000001", "RT00000002"].map(g => paq(g).retActa)).size)).toBe(1);
  await expect(page.locator("#devProvN")).toHaveText("2");

  // La opción se recuerda; quitarla vuelve al escáner como antes.
  await page.click("#devProvBtn");
  await expect(page.locator("#pd_todos")).toBeChecked();
  await page.uncheck("#pd_todos");
  await page.selectOption("#pd_prov", "Javier");
  await page.click("#pdYes");
  await expect(page.locator("#dlgScan")).toBeVisible();
  await page.click("#scClose");
  expect(errs).toEqual([]);
});
