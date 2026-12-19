// Capturas de «Ruta en Excel» e «Imprimir ruta» (solo con CAPTURAS=1). CAPTURAS_PREF distingue antes/después.
const { test } = require("@playwright/test");
const { entrar, cargar } = require("./ayuda");
test.skip(!process.env.CAPTURAS, "solo capturas");
const DIRS = ["Calle 145 # 103B-90", "Carrera 110 # 152-30", "Calle 139 # 112-15", "Calle 132 # 104-20", "Carrera 104 # 147-10",
  "Calle 147 # 100-21", "Carrera 103B # 145-12", "Calle 152 # 111-40"];
for(const esquema of ["light", "dark"]){
  test.describe(esquema, () => {
    test.use({ colorScheme: esquema, timezoneId: "America/Bogota" });
    test("capturas ruta excel " + esquema, async ({ page }) => {
      const dir = process.env.CAPTURAS_DIR || "/tmp/cap", pref = (process.env.CAPTURAS_PREF || "") + esquema + "-";
      await entrar(page);
      await cargar(page, DIRS.map((addr, i) => ({ addr, guia: String(2601229574703300 + i), unit: i % 3 === 0 ? "Torre " + (i + 1) + " apto 30" + i : "", barrio: "Suba" })));
      await page.evaluate(() => { state.stops.forEach((s, i) => { s.id = "p" + (i + 1); }); save(); render(); });
      await page.locator("#btnSort").scrollIntoViewIfNeeded();
      await page.screenshot({ path: dir + "/" + pref + "rx-1-botones.png" });
      if(!(await page.locator("#btnRutaXls").count())) return;   // antes: no existen
      // Vista previa: el repartidor movió filas en el Excel
      const b64 = await page.evaluate(() => {
        const h = rxHoja(rxParadas()), c = h.filas.slice(h.cab + 1);
        h.filas = [...h.filas.slice(0, h.cab + 1), c[3], c[0], c[1], c[2], ...c.slice(4).reverse()];
        return new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result.split(",")[1]); fr.readAsDataURL(xlsxBlob([h])); });
      });
      await page.evaluate(() => { const p = state.stops.find(s => s.id === "p8"); p.status = "done"; p.doneAt = Date.now(); save(); render(); });
      await page.setInputFiles("#rxFile", { name: "ruta.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from(b64, "base64") });
      await page.waitForSelector("#dlgRutaXls[open]");
      await page.screenshot({ path: dir + "/" + pref + "rx-2-vista-previa.png" });
      await page.click("#rxOk");
      await page.locator("#list li").first().scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await page.screenshot({ path: dir + "/" + pref + "rx-3-aplicada.png" });
      if(esquema === "light"){
        await page.evaluate(() => { window.print = () => {}; });
        await page.click("#btnRutaImp");
        await page.emulateMedia({ media: "print" });
        await page.pdf({ path: dir + "/rx-4-impresion.pdf", format: "Letter" }).catch(() => {});
      }
    });
  });
}
