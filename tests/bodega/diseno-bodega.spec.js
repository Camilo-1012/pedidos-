// v2.76: tema empresarial de Bodega. Solo presentación: se verifica que la ayuda se vea y que los colores no se inviertan.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

const fondo = (page, sel) => page.locator(sel).first().evaluate(e => getComputedStyle(e).backgroundColor);
const oscuro = rgb => { const [r, g, b] = rgb.match(/\d+/g).map(Number); return (r * 299 + g * 587 + b * 114) / 1000 < 90; };

for(const esquema of ["dark", "light"]){
  test.describe("modo " + esquema, () => {
    test.use({ colorScheme: esquema });
    test(`cabecera y pestañas oscuras, guía en las 4 pestañas y pasos en Despachar (${esquema})`, async ({ page }) => {
      const errs = A.vigilarErrores(page);
      await A.entrar(page);
      // Antes, en modo oscuro la cabecera se volvía clara (usaba --ink). Ahora siempre es oscura.
      expect(oscuro(await fondo(page, "header.top"))).toBe(true);
      expect(oscuro(await fondo(page, "nav.tabs"))).toBe(true);
      for(const v of ["vRecibir", "vDespachar", "vDevolver", "vConsultar"]){
        await page.click(`nav.tabs button[data-v="${v}"]`);
        await expect(page.locator(`#${v} .hint.intro`)).toBeVisible();
      }
      await A.agregarRep(page, "Jairo");
      await page.evaluate(() => { registrar("ZONA", null, {zid: "za", nombre: "Alcaparros", color: "#1f8a4c", cl: [130, 139], kr: [null, null], activa: true}); pintarTodo(); });
      await page.click('nav.tabs button[data-v="vDespachar"]');
      await expect(page.locator("#vDespachar .paso").first()).toContainText("Elige el repartidor");
      await page.locator("#desReps button", { hasText: "Jairo" }).click();
      // El elegido no se invierte a blanco/negro: queda con fondo suave y borde amarillo.
      const sel = page.locator('#desReps button[aria-pressed="true"]');
      expect(await sel.evaluate(e => getComputedStyle(e).borderTopWidth)).toBe("2px");
      // Sin zona: el aviso es guía en ámbar (sigue siendo .uerr con «Obligatorio») y el botón dice qué falta.
      await expect(page.locator("#desZonasRep .uerr.pideZona")).toContainText("Obligatorio");
      expect(await page.locator("#desScan").evaluate(e => getComputedStyle(e, "::after").content)).toContain("Primero marca la zona");
      expect(await page.locator("#desZonasRep h3").evaluate(e => getComputedStyle(e, "::before").content)).toBe('"2"');
      await expect(page.locator("#vDespachar .paso", { hasText: "Escanea las guías" })).toBeVisible();
      // Con zona: el aviso desaparece y escanear queda como botón principal.
      await page.locator("#desZonasRep button", { hasText: "Alcaparros" }).click();
      await expect(page.locator("#desScan")).not.toHaveClass(/bloq/);
      await expect(page.locator("#desZonasRep .pideZona")).toHaveCount(0);
      expect(errs).toEqual([]);
    });
  });
}

test("la pantalla de Ruta no toma el tema de Bodega", async ({ page }) => {
  await page.context().route(/supabase\.co|overpass|osrm|openstreetmap|waze/, r => r.abort());
  await page.goto("/bodega.html");
  const bodega = await page.evaluate(() => getComputedStyle(document.body).getPropertyValue("--soft").trim());
  expect(bodega).not.toBe("");
  await page.goto("/");
  const ruta = await page.evaluate(() => getComputedStyle(document.body).getPropertyValue("--soft").trim());
  expect(ruta).toBe("");
});
