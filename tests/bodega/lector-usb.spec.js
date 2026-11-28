// v2.59: lector de códigos USB/Bluetooth (se comporta como teclado: escribe la guía y Enter).
// En el computador la casilla queda lista sola; lo tecleado con el foco en un botón va a la casilla; con una pregunta
// abierta, el Enter de otra lectura no la aprueba. «Usar lector» no abre la cámara y queda guardado.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");
const lector = async (page, g) => { await page.keyboard.type(g, { delay: 5 }); await page.keyboard.press("Enter"); };

test.describe("computador con lector", () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });
  test("recibir y despachar con el lector sin hacer clic; con pregunta abierta no se aprueba sola", async ({ page }) => {
    const errs = A.vigilarErrores(page);
    await A.entrar(page);
    await A.agregarRep(page, "Jairo");
    await A.nuevoLote(page, "Xcargo", "L1");
    await page.click("#recScan");
    await expect(page.locator("#scIn")).toBeFocused();                 // lista sin hacer clic
    await lector(page, "LU00000001");
    await expect(page.locator("#scLista li").first()).toContainText("LU00000001");
    await expect(page.locator("#scN")).toHaveText("1");
    await expect(page.locator("#scIn")).toBeFocused();
    await expect(page.locator("#scIn")).toHaveValue("");
    // El foco en un botón (p. ej. tras hacer clic en «Deshacer»): lo tecleado igual va a la casilla.
    await page.click("#scUndo");
    await page.locator("#scClose").focus();
    await lector(page, "LU00000002");
    await expect(page.locator("#scLista li").first()).toContainText("LU00000002");
    await expect(page.locator("#scN")).toHaveText("1");
    await page.click("#scClose");

    // Despachar una guía no recibida → pregunta. La siguiente lectura (con su Enter) NO la aprueba.
    await page.click('nav.tabs button[data-v="vDespachar"]');
    await page.locator("#desReps button", { hasText: "Jairo" }).click();
    await page.click("#desScan");
    await expect(page.locator("#scIn")).toBeFocused();
    await lector(page, "LU00000009");
    await expect(page.locator("#scAsk")).toBeVisible();
    await expect(page.locator("#scAskYes")).not.toBeFocused();
    await lector(page, "LU00000002");
    await expect(page.locator("#scAsk")).toBeVisible();
    await expect(page.locator("#scMsg")).toContainText("Responde la pregunta");
    expect(await page.evaluate(() => [paq("LU00000009") ? paq("LU00000009").estado : null, paq("LU00000002").estado])).toEqual([null, "BODEGA"]);
    await page.click("#scAskNo");
    await expect(page.locator("#scIn")).toBeFocused();
    await lector(page, "LU00000002");
    await expect(page.locator("#scLista li").first()).toContainText("Para Jairo");
    await page.click("#scClose");
    expect(errs).toEqual([]);
  });

  test("«Usar lector» no abre la cámara y queda guardado para la próxima vez", async ({ page }) => {
    const errs = A.vigilarErrores(page);
    await A.entrar(page);
    await A.nuevoLote(page, "Xcargo", "L1");
    await page.evaluate(() => { window.__gum = 0; const o = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = c => { window.__gum++; return o(c); }; });
    await page.click("#recScan");
    await page.check("#scLector");
    await expect(page.locator("#dlgScan .scVideo")).toBeHidden();
    await expect(page.locator("#scMsg")).toHaveText("Lector listo: lee las guías una tras otra, sin hacer clic.");
    await expect(page.locator("#scIn")).toBeFocused();
    await page.click("#scClose");
    const antes = await page.evaluate(() => window.__gum);
    await page.click("#recScan");
    await expect(page.locator("#scLector")).toBeChecked();
    await expect(page.locator("#dlgScan .scVideo")).toBeHidden();
    await lector(page, "LU00000003");
    await expect(page.locator("#scN")).toHaveText("1");
    expect(await page.evaluate(() => window.__gum)).toBe(antes);     // no pidió la cámara
    expect(errs).toEqual([]);
  });
});

test("celular: la casilla no se enfoca sola (no abre el teclado) y «Usar lector» viene apagado", async ({ page }) => {
  await A.entrar(page);
  await A.nuevoLote(page, "Xcargo", "L1");
  await page.click("#recScan");
  await expect(page.locator("#scLector")).not.toBeChecked();
  await page.waitForTimeout(100);
  await expect(page.locator("#scIn")).not.toBeFocused();
});
