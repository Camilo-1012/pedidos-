// Capturas de Amazon con tarifa propia (solo con CAPTURAS=1).
const { test } = require("@playwright/test");
const A = require("./ayuda");
test.skip(!process.env.CAPTURAS, "solo capturas");
test("capturas amazon", async ({ page }) => {
  const dir = process.env.CAPTURAS_DIR || "/tmp/cap";
  await A.entrar(page);
  await A.agregarRep(page, "Jairo Cárdenas");
  await page.evaluate(() => {
    const j = repsActivos()[0].rid;
    for(let i = 0; i < 40; i++){ const g = "26154446024" + String(85000 + i); registrar("RECIBIDO", g, {emp: "Xcargo"}); registrar("ASIGNADO", g, {rid: j}); if(i < 37) registrar("ENTREGADO", g, {rid: j}); else registrar("DEVUELTO", g, {rid: j, motivo: "No estaba"}); }
    for(let i = 0; i < 35; i++){ const g = "SKAMZUS0131" + String(8800000 + i); registrar("RECIBIDO", g, {emp: "Otra"}); registrar("ASIGNADO", g, {rid: j}); if(i < 33) registrar("ENTREGADO", g, {rid: j}); }
    registrar("TARIFA", null, {valor: 1600, valorEmp: {Amazon: 2500}});
    pintarTodo();
  });
  await A.menu(page, "btnPagos");
  await page.locator("#pgQ").selectOption(await page.evaluate(() => quincenaDe(new Date().toISOString())));
  await page.screenshot({ path: dir + "/amz-1-pagos.png", fullPage: false });
  await page.locator(".pgCard button", { hasText: "Liquidación" }).click();
  await page.screenshot({ path: dir + "/amz-2-liq.png" });
});
