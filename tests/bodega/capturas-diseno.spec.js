// Capturas de las 4 pestañas de Bodega para revisar el diseño (v2.76). Solo con CAPTURAS=1; no corren en GitHub Actions.
// Se toman en computador (oscuro y claro) y en celular, con datos parecidos a los reales: repartidores, zonas y paquetes.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");
const DIR = process.env.CAPTURAS_DIR || "test-results/capturas-diseno";
test.skip(!process.env.CAPTURAS, "solo con CAPTURAS=1");

async function preparar(page){
  await A.entrar(page);
  for(const n of ["Alejandro Hortua", "Angel Bernal", "Cristian", "Jairo Cárdenas", "Javier Camacho", "Leydi Moral"]) await A.agregarRep(page, n);
  const zonas = [["Alcaparros", 132, 145, 104, 130], ["Berlin", 140, 160, 131, 150], ["Bilbao", 125, 135, 90, 103], ["Corinto", 146, 160, 104, 130], ["Lisboa 1", 161, 170, 104, 130], ["Toscana", 120, 124, 104, 130]];
  await page.evaluate(zs => { zs.forEach(([n, a, b, c, d], i) => registrar("ZONA", null, {zid: "z" + i, nombre: n, color: COLORES_ZONA[i % COLORES_ZONA.length][0], cl: [a, b], kr: [c, d], activa: true})); pintarTodo(); }, zonas);
  await A.nuevoLote(page, "Xcargo", "Camión 7 a. m.");
  await page.click("#recManifiesto");
  await page.click("#ltBody summary");
  await page.fill("#mfTxt", Array.from({length: 12}, (_, i) => "XC" + (88120400 + i)).join("\n"));
  await page.click("#ltActs button.primary");
  await page.evaluate(() => { prefs.pedirUbicSin = true; savePrefs(); });
  await page.click("#recScan");
  const ubic = [["140","110"],["150","140"],["130","95"],["155","120"],["138","125"],["142","135"]];
  for(let i = 0; i < ubic.length; i++){
    const p = A.leer(page, "XC" + (88120400 + i));
    await expect(page.locator("#scUbic")).toBeVisible();
    await page.fill("#ubCl", ubic[i][0]); await page.fill("#ubKr", ubic[i][1]); await page.click("#ubOk");
    await p;
  }
  await page.click("#scClose");
}

async function cuatro(page, pref){
  await page.click('nav.tabs button[data-v="vRecibir"]');
  await page.screenshot({ path: `${DIR}/${pref}-1-recibir.png`, fullPage: true });
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await page.locator("#desReps button", { hasText: "Javier Camacho" }).click();
  await page.screenshot({ path: `${DIR}/${pref}-2-despachar-sin-zona.png`, fullPage: true });
  await page.locator("#desZonasRep button", { hasText: "Bilbao" }).click();
  await page.screenshot({ path: `${DIR}/${pref}-3-despachar-con-zona.png`, fullPage: true });
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await page.screenshot({ path: `${DIR}/${pref}-4-devolver.png`, fullPage: true });
  await page.click('nav.tabs button[data-v="vConsultar"]');
  await page.screenshot({ path: `${DIR}/${pref}-5-consultar.png`, fullPage: true });
}

test.describe("computador oscuro", () => {
  test.use({ viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false, colorScheme: "dark" });
  test("pc-oscuro", async ({ page }) => { await preparar(page); await cuatro(page, "pc-oscuro"); });
});
test.describe("computador claro", () => {
  test.use({ viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false, colorScheme: "light" });
  test("pc-claro", async ({ page }) => { await preparar(page); await cuatro(page, "pc-claro"); });
});
test.describe("celular", () => {
  test.use({ colorScheme: "dark" });
  test("cel-oscuro", async ({ page }) => { await preparar(page); await cuatro(page, "cel-oscuro"); });
});
