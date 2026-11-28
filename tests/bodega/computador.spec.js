// v2.59: Bodega en el computador (≥ 1024 px): pestañas arriba, dos columnas (controles | listas), planilla ancha.
// En el celular todo sigue en una columna con las pestañas abajo.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

async function preparar(page){
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await A.nuevoLote(page, "Xcargo", "L1");
  await page.click("#recScan");
  for(let i = 1; i <= 4; i++) await A.leer(page, "PC0000000" + i);
  await page.click("#scClose");
}
const caja = (page, sel) => page.locator(sel).boundingBox();

test.describe("computador", () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });
  test("pestañas arriba y dos columnas en Recibir, Despachar, Devolver y Consultar", async ({ page }) => {
    const errs = A.vigilarErrores(page);
    await preparar(page);
    const nav = await caja(page, "nav.tabs"), main = await caja(page, "main");
    expect(nav.y + nav.height).toBeLessThanOrEqual(main.y + 1);            // pestañas encima del contenido
    expect(main.width).toBeLessThanOrEqual(1280);
    for(const [tab, a, b, prep] of [
      ["vRecibir", "#recInfo .colA", "#recInfo .colB"],
      ["vDespachar", "#desInfo .colA", "#desInfo .colB", async () => page.locator("#desReps button", { hasText: "Jairo" }).click()],
      ["vDevolver", "#devInfo .colA", "#devInfo .colB", async () => page.locator("#devReps button", { hasText: "Jairo" }).click()],
      ["vConsultar", "#vConsultar .colA", "#vConsultar .colB"]]){
      await page.click(`nav.tabs button[data-v="${tab}"]`);
      if(prep) await prep();
      const ca = await caja(page, a), cb = await caja(page, b);
      expect(cb.x).toBeGreaterThan(ca.x + ca.width);                         // lado a lado
      expect(Math.abs(cb.y - ca.y)).toBeLessThan(40);
    }
    // Al bajar, las pestañas siguen visibles.
    await page.click('nav.tabs button[data-v="vRecibir"]');
    await page.mouse.wheel(0, 2000);
    await expect(page.locator("nav.tabs")).toBeInViewport();
    // Planilla más ancha que en el celular.
    await page.click('nav.tabs button[data-v="vDespachar"]');
    await page.locator("#desReps button", { hasText: "Jairo" }).click();
    await page.click("#desScan"); await A.leer(page, "PC00000001"); await page.click("#scClose");
    await page.click("#desPlanilla");
    expect((await caja(page, "#dlgLista")).width).toBeGreaterThan(900);
    expect(errs).toEqual([]);
  });
});

test("celular: sigue en una columna y con las pestañas abajo", async ({ page }) => {
  await preparar(page);
  const ca = await caja(page, "#recInfo .colA"), cb = await caja(page, "#recInfo .colB");
  expect(cb.y).toBeGreaterThanOrEqual(ca.y + ca.height);
  const nav = await caja(page, "nav.tabs"), vp = page.viewportSize();
  expect(Math.round(nav.y + nav.height)).toBeGreaterThanOrEqual(vp.height - 1);
});
