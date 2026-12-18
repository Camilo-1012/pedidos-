// Capturas de «Navegar con» (solo con CAPTURAS=1).
const { test } = require("@playwright/test");
const { entrar, cargar } = require("./ayuda");
test.skip(!process.env.CAPTURAS, "solo capturas");
test("capturas navegar con", async ({ page }) => {
  const dir = process.env.CAPTURAS_DIR || "/tmp/cap";
  await entrar(page);
  await cargar(page, [{ addr: "Calle 145 # 103B-90", guia: "1111222233334444" }, { addr: "Carrera 110 # 152-30" }]);
  await page.evaluate(() => { state.navApp = "maps"; state.optsOpen = true; save(); render(); });
  await page.locator("#navMaps").scrollIntoViewIfNeeded();
  await page.screenshot({ path: dir + "/nav-1-opciones.png" });
  await page.locator("#list li").first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: dir + "/nav-2-tarjeta.png" });
  await page.click("#btnDrive");
  await page.screenshot({ path: dir + "/nav-3-conduccion.png" });
});
