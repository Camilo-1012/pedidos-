// Capturas de la marca (v3.22). Solo con CAPTURAS=1 y CAPTURAS_DIR fuera de test-results/; no corren en GitHub Actions.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const B = require("./bodega/ayuda");
const DIR = process.env.CAPTURAS_DIR || "test-results/capturas-marca";
test.skip(!process.env.CAPTURAS, "solo con CAPTURAS=1");
const guardar = async (page, fn, f) => { const b = await page.evaluate(fn); fs.writeFileSync(`${DIR}/${f}`, Buffer.from(b.split(",")[1], "base64")); };

test("capturas", async ({ page }) => {
  fs.mkdirSync(DIR, { recursive: true });
  await B.sinNube(page); await B.sinCamara(page);
  await page.goto("/bodega.html"); await expect(page.locator("#lock img.logo")).toBeVisible(); await page.screenshot({ path: DIR + "/bloqueo.png" });
  await B.entrar(page); await B.agregarRep(page, "Jairo Cárdenas");
  await page.evaluate(() => { const rid = [...REPS.values()][0].rid;
    registrar("ZONA", null, {zid: "z1", nombre: "Toscana", color: COLORES_ZONA[0][0], cl: [120, 135], kr: [104, 130], activa: true});
    for(let i = 0; i < 24; i++){ const g = "26000000000000" + (10 + i); registrar("RECIBIDO", g, {emp: "Xcargo"}); registrar("UBICACION", g, {cl: "128", kr: "110"}); registrar("ASIGNADO", g, {rid, sal: 1, zsal: "Toscana"}); if(i < 15) registrar("ENTREGADO", g, {rid}); }
    pintarTodo(); });
  await page.waitForTimeout(400); await page.screenshot({ path: DIR + "/bodega.png" });
  await guardar(page, async () => { const r = [...REPS.values()][0], [b] = await imagenesPlanilla(datosPlanilla(r, 1)); return new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b); }); }, "whatsapp.png");
  await guardar(page, async () => { const r = [...REPS.values()][0], b = await imagenLiq(datosLiq(r.rid, quincenaDe(Date.now()))); return new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b); }); }, "liquidacion.png");
  await page.evaluate(() => abrirPlanilla([...REPS.values()][0], 1)); await page.waitForTimeout(300); await page.screenshot({ path: DIR + "/planilla.png" });
  await page.pdf({ path: DIR + "/planilla.pdf", format: "Letter" });
  await page.setViewportSize({ width: 1366, height: 800 }); await page.reload(); await page.evaluate(() => 0);
  await page.goto("/"); await page.waitForTimeout(500);
  for(const t of ["light", "dark"]){ await page.setViewportSize({ width: 412, height: 860 }); await page.emulateMedia({ colorScheme: t });
    if(await page.locator("#lock").isVisible()){ for(const n of B.PIN || "2580") await page.locator(".keypad button", { hasText: new RegExp("^" + n + "$") }).click(); const ok = page.locator(".keypad .k-ok"); if(await page.locator("#lock").isVisible() && await ok.count()) await ok.click(); await expect(page.locator("#lock")).toBeHidden(); }
    await page.waitForTimeout(400); await page.screenshot({ path: `${DIR}/ruta-${t}.png` }); }
});
