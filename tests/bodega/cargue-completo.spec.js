// v2.74: el 2.º listado del día repetía 154 guías del 1.º y el cargue mostraba 301 de 457. Ahora el archivo carga
// completo: cada guía cuenta en cada cargue cuyo listado la trae; en bodega y en el acumulado del día es un solo
// paquete y no cambia de estado ni de repartidor. El acumulado de hoy incluye los cargues cerrados.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");
const csv = (nombre, guias) => ({ name: nombre, mimeType: "text/csv", buffer: Buffer.from("Guia;Direccion\n" + guias.map(g => g + ";Calle 140 # 150-10").join("\n")) });
const G = n => "77770000000000" + String(n).padStart(2, "0");

test("segundo listado con guías del primero: carga completo, no duplica, no mueve lo despachado; acumulado con cargues cerrados", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Leydi");
  await A.nuevoLote(page, "Xcargo", "Mañana");
  await page.click("#recManifiesto"); await page.setInputFiles("#imFile", csv("m.csv", [1, 2, 3, 4, 5].map(G))); await page.click("#imOk");
  const lote1 = await page.evaluate(() => loteActual().lid);
  await page.evaluate(g => { const rid = [...REPS.values()][0].rid; registrar("ASIGNADO", g[0], {rid}); registrar("ASIGNADO", g[1], {rid}); pintarTodo(); }, [G(1), G(2)]);
  // Cerrar el cargue de la mañana: el acumulado sigue contándolo.
  await page.click("#recCerrar"); if(await page.locator("#dlgPedir").isVisible()) await A.responder(page, {});
  // Tarde: 6 guías, 3 repetidas de la mañana (2 ya en ruta).
  await page.click("#recManifiesto"); await page.setInputFiles("#imFile", csv("t.csv", [1, 2, 3, 6, 7, 8].map(G)));
  await expect(page.locator("#imPaso2 .kpi b").first()).toHaveText("6");
  await expect(page.locator("#imPaso2")).toContainText("cuentan en este también");
  if(await page.locator("#imDest option[value=nuevo]").count()) await page.selectOption("#imDest", "nuevo");
  await page.click("#imOk");
  await expect(page.locator("#ltTitle")).toHaveText("3 guía(s) también venían en otro cargue");
  await page.locator("#ltActs button", { hasText: "Entendido" }).click();
  const lote2 = await page.evaluate(() => loteActual().lid);
  expect(lote2).not.toBe(lote1);
  expect(await page.evaluate(l => statsLote(l), lote2)).toEqual(expect.objectContaining({ esp: 6, rec: 6, faltan: 0 }));
  expect(await page.evaluate(l => statsLote(l), lote1)).toEqual(expect.objectContaining({ esp: 5, rec: 5, faltan: 0 }));
  // Lo despachado no cambia.
  expect(await page.evaluate(g => g.map(x => paq(x).estado + "|" + repNombre(paq(x).rid)), [G(1), G(2), G(3)])).toEqual(["RUTA|Leydi", "RUTA|Leydi", "BODEGA|—"]);
  // Acumulado de hoy: 2 cargues (uno cerrado), 8 paquetes distintos.
  await expect(page.locator("#recAcum h3")).toContainText("2 cargue(s) (1 abierto(s))");
  await expect(page.locator("#recAcum .acumTb")).toContainText("8");
  await page.locator("#recAcum").screenshot({ path: test.info().outputPath("acumulado.png") });
  // Anular el cargue de la tarde: se puede (las de la mañana que están en ruta no lo bloquean) y la mañana queda igual.
  await page.evaluate(() => { anularCargue(); });
  await A.responder(page, { c: "ANULAR" });
  expect(await page.evaluate(l => statsLote(l), lote1)).toEqual(expect.objectContaining({ esp: 5, rec: 5 }));
  expect(await page.evaluate(g => g.map(x => paq(x) ? paq(x).estado : null), [G(1), G(2), G(3), G(6)])).toEqual(["RUTA", "RUTA", "BODEGA", null]);
  expect(errs).toEqual([]);
});
