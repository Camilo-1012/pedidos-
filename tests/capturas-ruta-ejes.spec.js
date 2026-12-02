// Capturas de la v2.86 (números en la 2.ª salida y sentido por eje en «Por direcciones»). Solo con CAPTURAS=1; no
// corren en GitHub Actions. Para el «antes»: servir otra versión en otro puerto y pasar CAPTURAS_BASE=http://localhost:PUERTO.
const { test } = require("@playwright/test");
const { entrar, cargar } = require("./ayuda");
const DIR = process.env.CAPTURAS_DIR || "test-results/capturas-ruta-ejes";
const PREF = process.env.CAPTURAS_PREF || "despues";
test.skip(!process.env.CAPTURAS, "solo con CAPTURAS=1");
if (process.env.CAPTURAS_BASE) test.use({ baseURL: process.env.CAPTURAS_BASE });

const listo = page => page.waitForFunction(() => !optimizing);
const confirmar = async page => { if (await page.locator("#dlgConfirm").isVisible()) await page.click("#frmConfirm button[type=submit]"); };

test("capturas: 2.ª salida y «Ordenar ruta»", async ({ page }) => {
  await entrar(page);
  await cargar(page, [{ addr: "Calle 139 # 112-15" }, { addr: "Calle 145 # 106-20" }, { addr: "Carrera 110 # 150-20" }]);
  await page.click("#btnSort"); await listo(page);
  for (let i = 0; i < 3; i++) await page.click("#list li.stop >> nth=0 >> button[data-act=done]");
  for (const a of ["Calle 153 # 115-40", "Calle 132 # 105-10", "Calle 146 # 106-60", "Calle 133 # 105-40", "Calle 150 # 112-10", "Carrera 104 # 140-20"])
    await page.evaluate(x => { state.stops.unshift(mkStop({ addr: x })); save(); render(); return optimize(true, { estable: true }); }, a);
  await listo(page);
  await page.click("#btnSort"); await page.waitForTimeout(300); await confirmar(page); await listo(page);
  await page.evaluate(() => { const t = document.getElementById("toast"); if (t) t.style.display = "none"; }); await page.waitForTimeout(300);
  await page.locator("#list").screenshot({ path: `${DIR}/${PREF}-1-segunda-salida.png` });
});

test("capturas: opciones «Por direcciones»", async ({ page }) => {
  await entrar(page);
  await cargar(page, [{ addr: "Carrera 91 # 147-20" }, { addr: "Carrera 104 # 132-40" }, { addr: "Carrera 100 # 140-15" }, { addr: "Carrera 91 # 138-10" }]);
  await page.click("label[for=ordDir]"); await listo(page);
  const caja = page.locator("#ordDirBox").locator("xpath=..");
  if (await page.locator("label[for=ordKrAsc]").count()) {
    await page.click("label[for=ordPrimCl]"); await listo(page);
    await page.click("label[for=ordKrAsc]"); await listo(page);
  } else {
    await page.click("label[for=ordPrimCl]"); await listo(page);
  }
  await caja.screenshot({ path: `${DIR}/${PREF}-2-por-direcciones.png` });
  await page.locator("#list").screenshot({ path: `${DIR}/${PREF}-3-lista-por-direcciones.png` });
});
