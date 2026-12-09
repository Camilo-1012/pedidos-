// v3.01: el «Acumulado de hoy» suma siempre el Total (caso de Camilo: Total 493 = 472 en bodega + 10 entregados y no
// se veían 11) y cada número se toca para ver las guías; el Control aclara que Sin zona/Fuera de zona son de «En bodega».
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

test("acumulado de hoy: todas las columnas suman el total y se pueden ver", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await page.evaluate(() => {
    const j = repsActivos()[0].rid, ayer = Date.now() - 864e5, ev = (t, g, d, ms) => ({id: crypto.randomUUID(), at: new Date(ms).toISOString(), tipo: t, guia: g, d, por: "Luis", dev: "x"});
    // AC9 se entregó ayer y el proveedor la vuelve a listar hoy.
    aplicarRemotos([ev("RECIBIDO", "AC00000009", {emp: "Xcargo"}, ayer), ev("ASIGNADO", "AC00000009", {rid: j}, ayer + 1000), ev("ENTREGADO", "AC00000009", {rid: j}, ayer + 2000)]);
    const lid = "Lhoy";
    registrar("LOTE", null, {lid, nombre: "Daniel", emp: "Xcargo", esperado: 0, prov: "Daniel"});
    for(let i = 1; i <= 9; i++) registrar("ESPERADO", "AC0000000" + i, {lid, emp: "Xcargo"});
    for(let i = 1; i <= 7; i++) registrar("RECIBIDO", "AC0000000" + i, {lid, emp: "Xcargo"});   // AC8 por recibir
    registrar("ASIGNADO", "AC00000002", {rid: j});                                                  // en ruta
    registrar("RETORNO", "AC00000003", {prov: "Daniel", acta: "AF-261209-0900-C", motivo: "Fuera de zona", fz: true});
    registrar("FALTANTE", "AC00000004", {aj: "AJ-261209-0905-C", motivo: "Mal cargue"});
    prefs.lote = lid; savePrefs(); pintarTodo();
  });
  await page.click('nav.tabs button[data-v="vRecibir"]');
  const tb = page.locator("#recAcum table.acumTb");
  await expect(tb.locator("thead th")).toHaveText(["Proveedor", "Total", "En bodega", "En ruta", "Entregados", "Por recibir", "Devueltos al proveedor", "Puestos en 0"]);
  await expect(tb.locator("tbody tr").first().locator("td")).toHaveText(["9", "4", "1", "1", "1", "1", "1"]);
  await expect(page.locator("#recAcum .acumSuma")).toContainText("9 = 4 en bodega + 1 en ruta + 1 entregados + 1 por recibir + 1 devueltos al proveedor + 1 puestos en 0");
  // Tocar «Entregados»: la que ya estaba entregada antes del listado de hoy.
  await tb.locator('button[data-k="ent"]').first().click();
  await expect(page.locator("#ltTitle")).toHaveText("Entregados · Daniel (1)");
  await expect(page.locator("#ltBody li[data-guia]")).toContainText("ya estaba entregada antes del listado de hoy");
  await expect(page.locator("#ltBody .alerta")).toContainText("1 de 1 ya estaban entregadas antes del listado de hoy");
  await page.keyboard.press("Escape");
  await tb.locator('button[data-k="aj"]').first().click();
  await expect(page.locator("#ltBody li[data-guia]")).toContainText("ajuste AJ-261209-0905-C");
  await page.keyboard.press("Escape");
  await tb.locator('button[data-k="ret"]').first().click();
  await expect(page.locator("#ltBody li[data-guia]")).toContainText("acta AF-261209-0900-C");
  await page.keyboard.press("Escape");
  await tb.locator('button[data-k="tot"]').first().click();
  await expect(page.locator("#ltBody li[data-guia]")).toHaveCount(9);
  await page.keyboard.press("Escape");
  // Control: Sin zona / Fuera de zona dicen que son parte de «En bodega».
  await expect(page.locator("#ctrlBody thead")).toContainText("Sin zonade «En bodega»");
  await expect(page.locator("#ctrlBody")).toContainText("son parte de «En bodega» (no se suman)");
  expect(errs).toEqual([]);
});
