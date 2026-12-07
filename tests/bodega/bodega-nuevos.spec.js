// v2.97: «en bodega (nuevos)» se toca como «devueltos en bodega»: lista de los nuevos (los de más días arriba) y al
// tocar uno abre su recorrido en Consultar.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

test("tocar «en bodega (nuevos)» muestra la lista y abre el recorrido", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await A.nuevoLote(page, "Xcargo", "Daniel");
  await page.click("#recScan"); for(const g of ["BN00000001", "BN00000002", "BN00000003"]) await A.leer(page, g); await page.click("#scClose");
  await page.evaluate(() => {
    // Uno de ayer (lleva días en bodega), uno despachado y uno devuelto: solo cuentan los nuevos en bodega.
    const ayer = new Date(Date.now() - 864e5).toISOString();
    aplicarRemotos([{id: crypto.randomUUID(), at: ayer, tipo: "RECIBIDO", guia: "BN00000000", d: {emp: "Xcargo"}, por: "Luis", dev: "x"}]);
    const j = repsActivos()[0].rid;
    registrar("ASIGNADO", "BN00000002", {rid: j}); registrar("ASIGNADO", "BN00000003", {rid: j}); registrar("DEVUELTO", "BN00000003", {rid: j, motivo: "No estaba"});
    pintarTodo();
  });
  await expect(page.locator("#stBodega")).toHaveText("2");
  await page.click("#stBodegaBox");
  await expect(page.locator("#ltTitle")).toHaveText("En bodega · nuevos (2)");
  const lis = page.locator("#ltBody li[data-guia]");
  await expect(lis).toHaveCount(2);
  await expect(lis.first()).toHaveAttribute("data-guia", "BN00000000");
  await expect(lis.first()).toContainText("por Luis");
  await expect(lis.first()).toContainText("1 día(s) en bodega");
  await expect(lis.nth(1)).toContainText("cargue");
  await expect(page.locator("#ltBody")).toContainText("1 de días anteriores");
  await lis.nth(1).click();
  await expect(page.locator("#dlgLista")).not.toBeVisible();
  await expect(page.locator("#conGuia")).toHaveValue("BN00000001");
  await expect(page.locator("#conRes")).toContainText("BN00000001");
  expect(errs).toEqual([]);
});
