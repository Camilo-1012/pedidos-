// v2.83: en Despachar siempre se ve a quién se le está despachando (recuadro arriba en el computador, barra fija en
// el celular y la tableta, y en el escáner).
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

test("Despachar muestra a quién se despacha: recuadro, barra fija y escáner", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await A.agregarRep(page, "Leydi");
  await page.evaluate(() => { registrar("ZONA", null, {zid: "za", nombre: "Alcaparros", color: "#1f8a4c", cl: [130, 139], kr: [null, null], activa: true}); pintarTodo(); });
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "Jairo");
  await expect(page.locator("#desPara .paraEtq")).toHaveText("Estás despachando a");
  await expect(page.locator("#desPara .paraNom")).toHaveText("Jairo");
  await expect(page.locator("#desPara .paraDet")).toHaveText("Sin zona marcada");
  await page.locator('#desZonasRep button[data-zid="za"]').click();
  await expect(page.locator("#desPara .paraDet")).toHaveText("Alcaparros");
  // Celular: en la barra fija de «Escanear» (el recuadro grande solo en el computador).
  await expect(page.locator("#desPara")).toBeHidden();
  await expect(page.locator("#desParaFija")).toBeVisible();
  await expect(page.locator("#desParaFija")).toHaveText("Para: Jairo");
  await page.click("#desScan");
  await expect(page.locator("#scPara")).toBeVisible();
  await expect(page.locator("#scPara")).toHaveText("Para: Jairo");
  await expect(page.locator("#desPara .paraDet")).toHaveText("1ª salida · Alcaparros");
  await page.click("#scClose");
  await expect(page.locator("#desParaFija")).toHaveText("Para: Jairo · Alcaparros");
  // Cambiar de repartidor cambia todo.
  await A.elegirRep(page, "desReps", "Leydi");
  await expect(page.locator("#desPara .paraNom")).toHaveText("Leydi");
  await expect(page.locator("#desParaFija")).toHaveText("Para: Leydi");
  await page.screenshot({ path: test.info().outputPath("para-quien.png") });
  // Otros escáneres (Recibir) no muestran «Para».
  await page.click('nav.tabs button[data-v="vRecibir"]');
  await A.nuevoLote(page, "Xcargo", "L1");
  await page.click("#recScan");
  await expect(page.locator("#scPara")).toBeHidden();
  await page.click("#scClose");
  expect(errs).toEqual([]);
});

test("en el computador el nombre va en el recuadro (sin barra fija)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "Jairo");
  await expect(page.locator("#desPara .paraNom")).toBeVisible();
  await expect(page.locator("#desParaFija")).toBeHidden();
  const [a, b] = await Promise.all(["#desPara", "#desInfo"].map(s => page.locator(s).boundingBox()));
  expect(Math.abs(a.width - b.width)).toBeLessThan(2);   // a lo ancho de las dos columnas
});
