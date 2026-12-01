// v2.80: el proveedor del cargue. Caso real: se eligió «Daniel» en la lista y se escribió «Primer lote» en «Si es otro
// proveedor»; el cargue quedó a nombre de «Primer lote». Ahora (A) el formulario no deja ambos y (B) se puede corregir.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

test("nuevo lote: si se elige un proveedor y además se escribe otro nombre, avisa y no crea el cargue", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.nuevoLote(page, "Xcargo");                                       // crea un cargue con el primer proveedor de la lista
  const prov1 = await page.evaluate(() => loteActual().prov);
  await page.click("#recNuevo");
  await page.locator("#pd_prov").selectOption(prov1);
  await page.fill("#pd_provN", "Primer lote");
  await page.click("#pdYes");
  await expect(page.locator("#pdErr")).toContainText(`Elegiste «${prov1}» en la lista y escribiste «Primer lote»`);
  await expect(page.locator("#dlgPedir")).toBeVisible();
  // Con «Otro…» sí vale el nombre escrito.
  await page.locator("#pd_prov").selectOption("");
  await page.click("#pdYes");
  await expect(page.locator("#dlgPedir")).toBeHidden();
  expect(await page.evaluate(() => loteActual().prov)).toBe("Primer lote");
  expect(errs).toEqual([]);
});

test("cambiar el proveedor de un cargue: sus paquetes pasan al nuevo sin tocar estados, repartidores ni cierre", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  // Cargue a nombre de «Primer lote» (el error real) y otro de «Daniel».
  await page.click('nav.tabs button[data-v="vRecibir"]');
  await page.click("#recNuevo"); await page.locator("#pd_prov").selectOption(""); await page.fill("#pd_provN", "Primer lote"); await page.click("#pdYes");
  const lid = await page.evaluate(() => loteActual().lid);
  await page.click("#recScan");
  for(const g of ["PL0000001", "PL0000002", "PL0000003"]) expect((await A.leer(page, g)).tipo).toBe("ok");
  await page.click("#scClose");
  await expect(page.locator("#recNota")).toContainText("Proveedor: Primer lote");
  // Uno sale con Jairo.
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "Jairo");
  await page.click("#desScan"); await A.leer(page, "PL0000001"); await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vRecibir"]');
  await page.evaluate(l => { prefs.lote = l; savePrefs(); pintarRecibir(); }, lid);
  const antes = await page.evaluate(() => [...PAQ.values()].map(p => [p.guia, p.estado, p.rid || ""]).sort().join("|"));
  // Corregir: «Cambiar proveedor del cargue» → Daniel.
  await page.click("#recProv");
  await expect(page.locator("#pd_prov")).toHaveValue("Primer lote");                       // viene con el actual
  await page.locator("#pd_prov").selectOption("Daniel");
  await page.click("#pdYes");
  await expect(page.locator("#toast")).toContainText("Cargue a nombre de «Daniel»: 3 paquete(s) cambiados.");
  expect(await page.evaluate(l => LOTES.get(l).prov, lid)).toBe("Daniel");
  expect(await page.evaluate(l => LOTES.get(l).nombre, lid)).toMatch(/^Daniel · Xcargo /);   // el nombre automático también
  expect(await page.evaluate(() => [...PAQ.values()].map(p => provDe(p)))).toEqual(["Daniel", "Daniel", "Daniel"]);
  expect(await page.evaluate(() => [...PAQ.values()].map(p => [p.guia, p.estado, p.rid || ""]).sort().join("|"))).toBe(antes);
  await expect(page.locator("#recAcum")).toContainText("Daniel");
  await expect(page.locator("#recAcum")).not.toContainText("Primer lote");
  await expect(page.locator("#recNota")).toContainText("Proveedor: Daniel");
  // Ya no aparece «Primer lote» como proveedor para elegir.
  expect(await page.evaluate(() => proveedores())).not.toContain("Primer lote");
  // Un cargue cerrado sigue cerrado al cambiarle el proveedor.
  await page.evaluate(l => registrar("LOTE_CERRADO", null, {lid: l}), lid);
  await page.evaluate(l => { prefs.lote = l; savePrefs(); pintarRecibir(); }, lid);
  await page.click("#recProv"); await page.locator("#pd_prov").selectOption(""); await page.fill("#pd_provN", "Mauricio"); await page.click("#pdYes");
  expect(await page.evaluate(l => [LOTES.get(l).prov, !!LOTES.get(l).cerrado], lid)).toEqual(["Mauricio", true]);
  expect(errs).toEqual([]);
});
