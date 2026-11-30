// v2.69: «Agregar paquete» se despliega y se recoge como «Ruta»; abierta por defecto y se recuerda en el celular.
const { test, expect } = require("@playwright/test");
const { entrar, teclear, vigilarErrores } = require("./ayuda");

test("Agregar paquete: abierta por defecto, se recoge, se recuerda al recargar y se vuelve a abrir", async ({ page }) => {
  const errs = vigilarErrores(page);
  await entrar(page);
  await expect(page.locator("#addCard")).toHaveAttribute("open", "");
  await expect(page.locator("#btnScan")).toBeVisible();
  await expect(page.locator("#addSum")).toBeHidden();
  // Recoger
  await page.click("#addCard > summary");
  await expect(page.locator("#btnScan")).toBeHidden();
  await expect(page.locator("#addSum")).toBeVisible();
  expect(await page.evaluate(() => state.addOpen)).toBe(false);
  // Se recuerda al recargar
  await page.reload();
  if (await page.locator("#lkPad").isVisible()) await teclear(page, "2580");
  await page.waitForFunction(() => window.RUTA_LISTA === true);
  await expect(page.locator("#addCard")).not.toHaveAttribute("open", "");
  await expect(page.locator("#btnScan")).toBeHidden();
  // Abrir de nuevo
  await page.click("#addCard > summary");
  await expect(page.locator("#btnScan")).toBeVisible();
  expect(await page.evaluate(() => state.addOpen)).toBe(true);
  expect(errs).toEqual([]);
});
