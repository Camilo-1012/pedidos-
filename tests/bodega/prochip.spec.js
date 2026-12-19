// v2.85: las guías «ML» + 9 números + «MH» (ej. ML273991151MH) son de Prochip (no de Xcargo ni de iMile), en Bodega y en la Ruta.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");
const R = require("../ayuda");

test("Bodega: guías ML + 9 números + MH salen como Prochip aunque el cargue sea de Xcargo", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  expect(await page.evaluate(() => [empresaPorGuia("ML273991151MH"), empresaPorGuia("ML627663455MH"), empresaPorGuia("ML627663455MH0001"), empresaPorGuia("ML627663455XX0001"), empresaPorGuia("ML27399115MH"),
    empresaPorGuia("2615444602485191"), empresaPorGuia("6111726235551"), guiaRara("ML273991151MH"), EMPRESAS])).toEqual(
    ["Prochip", "Prochip", "Prochip", "", "", "Xcargo", "iMile", false, ["Xcargo", "iMile", "Prochip", "Amazon", "Otra"]]);
  await A.nuevoLote(page, "Xcargo", "L1");
  await page.click("#recScan");
  await A.leer(page, "ML273991151MH");
  await A.leer(page, "2615444602485191");
  await page.click("#scClose");
  expect(await page.evaluate(() => [paq("ML273991151MH").emp, paq("2615444602485191").emp])).toEqual(["Prochip", "Xcargo"]);
  await page.click('nav.tabs button[data-v="vConsultar"]');
  await page.fill("#conGuia", "ML273991151MH"); await page.click("#conForm button[type=submit]");
  await expect(page.locator("#conRes .chip", { hasText: "Prochip" })).toBeVisible();
  expect(errs).toEqual([]);
});

test("Ruta: la guía ML + 9 números + MH se reconoce como Prochip", async ({ page }) => {
  await R.entrar(page);
  expect(await page.evaluate(() => [empDeGuia("ml273991151mh"), empDeGuia("ML627663455MH"), empDeGuia("2615444602485191"), empDeGuia("IM12345678901234")])).toEqual(["Prochip", "Prochip", "Xcargo", "iMile"]);
});
