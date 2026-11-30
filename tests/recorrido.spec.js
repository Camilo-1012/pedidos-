// v2.73: Historial → «Ver recorrido»: orden real (por hora de entrega) contra el orden de la app, con esperas largas,
// cuadras visitadas aparte y vueltas. Caso real: jornada del domingo 29/11 (solo direcciones y horas; guías inventadas).
const { test, expect } = require("@playwright/test");
const { entrar, vigilarErrores, sinInternetExterno } = require("./ayuda");
const J = [["15:49","Carrera 124 # 130D-43"],["15:59","Carrera 124 Bis # 130F-41"],["16:02","Calle 130F # 124-30"],["16:06","Calle 130D Bis # 124-39"],["16:06","Calle 130D Bis # 124-16"],["16:14","Calle 130B Bis # 124-78"],["16:18","Calle 130A # 124-09"],["16:24","Calle 128B # 122C-95"],["16:25","Calle 128B Bis # 124-23"],["16:34","Calle 128B # 124-34"],["16:39","Calle 128A # 124-15"],["16:53","Carrera 123 # 128-53"],["16:59","Carrera 123 # 130C-70"],["17:13","Calle 132B # 123B-09"],["17:16","Carrera 122D # 129B-60"],["17:26","Calle 128B # 122-40"],["17:27","Carrera 122C Bis # 128A-21"],["17:36","Calle 128B # 122C-57","dev"],["17:37","Calle 128 # 121B-04"],["17:42","Carrera 121C # 128A-03"],["17:46","Carrera 121A # 128-43"],["17:54","Carrera 121 # 128B-52"],["17:55","Carrera 121 # 128B-52"],["18:14","Transversal 120A # 129D-39"]];

test("recorrido de la jornada del 29/11: marca la vuelta a la 130C/132B, la cuadra repetida y las esperas largas", async ({ page }) => {
  const errs = vigilarErrores(page);
  await sinInternetExterno(page);
  await entrar(page);
  await page.evaluate(J => {
    const base = new Date(2026, 10, 29), h = t => { const [a, b] = t.split(":"); const d = new Date(base); d.setHours(+a, +b, 0, 0); return d.getTime(); };
    const pedidos = J.map(([t, d, dev], i) => ({ i: "s" + i, g: "TEST" + String(i).padStart(6, "0"), d, u: "Casa", e: dev ? "No entregado" : "Entregado", h: h(t), q: 1, ...(dev ? { m: "Devolución: Cliente pidió otra fecha" } : {}) }));
    const x = armarJornada({ id: "2026-11-29-prueba", salida: null }, pedidos, null);
    store.set(HIST_KEY, [x]);
  }, J);
  await page.evaluate(() => { recordDay(); renderHist(); document.getElementById("dlgHist").showModal(); });
  await page.locator('#histList button[data-rec]').first().click();
  await expect(page.locator("#dlgRec")).toBeVisible();
  await expect(page.locator("#recTitle")).toContainText("Recorrido del");
  const body = page.locator("#recBody");
  await expect(body.locator(".recRes")).toContainText("24pedidos en 23 paradas");
  await expect(body.locator(".recRes")).toContainText("2:25");
  // Cuadra repetida: la 18 (Calle 128B # 122C-57) es la misma cuadra que la 8.
  await expect(body.locator(".recLista li").nth(17)).toContainText("misma cuadra que la #8");
  // Vuelta: subir a la 130C y a la 132B en medio de las de la 128.
  const conVuelta = await body.locator(".recLista li").evaluateAll(ls => ls.filter(l => /vuelta de/.test(l.textContent)).map(l => l.querySelector(".recNr").textContent));
  expect(conVuelta).toEqual(["13", "14"]);
  await expect(body.locator(".recLista li").nth(12)).toContainText("quedaban mejor al final");
  // Esperas de 10 min o más: #2 (+10), #12 (+14), #14 (+14), #16 (+10), #23 (+19; los pedidos 22 y 23 son una parada).
  const esperas = await body.locator(".recLista li").evaluateAll(ls => ls.filter(l => /⏱/.test(l.textContent)).map(l => l.querySelector(".recNr").textContent));
  expect(esperas).toEqual(["2", "12", "14", "16", "23"]);
  // El recorrido real es más largo que el de la app.
  const pct = await body.locator(".recRes > div").nth(3).locator("b").textContent();
  expect(parseInt(pct.replace("+", ""))).toBeGreaterThan(5);
  await page.check("#recSugChk");
  await expect(body.locator(".recSug")).toHaveCount(1);
  await page.locator("#dlgRec").screenshot({ path: test.info().outputPath("recorrido.png") });
  // No cambia el historial.
  expect(await page.evaluate(() => histLoad()[0].pedidos.length)).toBe(24);
  expect(errs).toEqual([]);
});
