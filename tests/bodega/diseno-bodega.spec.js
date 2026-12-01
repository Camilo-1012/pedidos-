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
      // v2.76: cada zona dice cuántos paquetes hay en bodega, y los indicadores explican qué significan.
      await expect(page.locator("#desZonasRep button", { hasText: "Alcaparros" }).locator(".zcnt")).toHaveText("0 en bodega");
      await expect(page.locator("#desKpis .kpi").first()).toHaveAttribute("title", /entregaron hoy/);
      // Contraste WCAG AA (≥ 4,5:1) de los textos de ayuda y etiquetas, contra el fondo real.
      const ratios = await page.evaluate(() => {
        const rgb = c => c.match(/[\d.]+/g).slice(0, 4).map(Number);
        const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
        const fondo = e => { for(let x = e; x; x = x.parentElement){ const c = rgb(getComputedStyle(x).backgroundColor); if(c.length < 4 || c[3] > .9) if(!(c.length === 4 && c[3] === 0)) return c; } return [255, 255, 255]; };
        return ["#vDespachar .hint.intro", "#desKpis .kpi span", ".reps button small", "#vDespachar .paso", "header.top .stat span", ".zsel button .zcnt"].map(sel => {
          const e = document.querySelector(sel), a = lum(rgb(getComputedStyle(e).color)), b = lum(fondo(e));
          return [sel, (Math.max(a, b) + .05) / (Math.min(a, b) + .05)];
        });
      });
      for(const [sel, r] of ratios) expect(r, sel).toBeGreaterThanOrEqual(4.5);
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

test("el tema de Bodega queda guardado para usar sin señal", async ({ page }) => {
  await page.context().route(/supabase\.co/, r => r.abort());
  await page.goto("/bodega.html");
  const core = await (await page.request.get("/sw.js")).text();
  expect(core).toContain('"bodega/tema.css"');
  expect(await page.locator('link[href="bodega/tema.css"]').count()).toBe(1);
});
