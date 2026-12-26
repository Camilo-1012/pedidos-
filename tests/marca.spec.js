// v3.22: marca «Pineda Logística» en cabeceras, bloqueo, ícono, planillas, imagen y Excel. Un solo dibujo, sin internet.
const { test, expect } = require("@playwright/test");
const fs = require("fs"), path = require("path");
const B = require("./bodega/ayuda");
const raiz = path.join(__dirname, "..");

test("el logo de js/24-marca.js y el de icons/logo-pineda.svg son el mismo; el manifiesto lleva la empresa", async () => {
  const js = fs.readFileSync(path.join(raiz, "js/24-marca.js"), "utf8"), svg = fs.readFileSync(path.join(raiz, "icons/logo-pineda.svg"), "utf8");
  const deJs = [...js.matchAll(/\["#\w+", "([^"]+)"\]/g)].map(m => m[1]), deSvg = [...svg.matchAll(/ d="([^"]+)"/g)].map(m => m[1]);
  expect(deJs.length).toBe(4); expect(deJs).toEqual(deSvg);
  const m = JSON.parse(fs.readFileSync(path.join(raiz, "manifest.webmanifest"), "utf8"));
  expect(m.name).toBe("Pineda Logística"); expect(m.start_url).toBe("./");   // start_url no cambia: es la identidad de la app instalada
});

for(const pag of ["/", "/bodega.html"]) for(const tema of ["light", "dark"])
  test(`bloqueo y cabecera con el logo sobre fondo oscuro, sin desbordar en 360 px: ${pag} ${tema}`, async ({ page }) => {
    const errs = B.vigilarErrores(page);
    await page.emulateMedia({ colorScheme: tema }); await page.setViewportSize({ width: 360, height: 740 });
    await B.sinNube(page); await B.sinCamara(page); await page.context().route(/overpass|osrm|openstreetmap|openrouteservice|nominatim/, r => r.abort());
    await page.goto(pag);
    await expect(page.locator("#lock img.logo")).toBeVisible();
    const fondo = s => page.locator(s).evaluate(e => getComputedStyle(e).backgroundColor);
    expect(await fondo("#lock")).toBe("rgb(29, 42, 54)");
    await page.fill("#suName", "Camilo"); await page.fill("#suPin", "2580"); await page.fill("#suPin2", "2580");
    await page.click("#lkSetup button[type=submit]"); await expect(page.locator("#lock")).toBeHidden({ timeout: 15000 });
    const logo = page.locator('header.top img[alt="Pineda Logística"]');
    await expect(logo).toBeVisible();
    expect(await logo.evaluate(i => i.complete && i.naturalWidth > 0)).toBe(true);
    if(pag === "/") expect(await fondo("header.top")).toBe("rgb(29, 42, 54)");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const [a, b] = [await logo.boundingBox(), await page.locator("#btnMenu").boundingBox()];
    expect(a.x + a.width).toBeLessThanOrEqual(b.x);
    if(pag !== "/"){   // el aviso de sincronización no tapa el título «Bodega»
      await page.evaluate(() => { const c = document.getElementById("syncChip"); c.hidden = false; c.textContent = "Solo en este celular · 1.234 sin subir"; });
      const [h, c] = [await page.locator("header.top h1").boundingBox(), await page.locator("#syncChip").boundingBox()];
      expect(h.x + h.width).toBeLessThanOrEqual(c.x); expect(c.x + c.width).toBeLessThanOrEqual(b.x);
    }
    expect(errs).toEqual([]);
  });

test("planilla: logo en la hoja, en la imagen de WhatsApp y nombre en el texto y el Excel", async ({ page }) => {
  const errs = B.vigilarErrores(page);
  await B.entrar(page); await B.agregarRep(page, "Jairo");
  const r = await page.evaluate(async () => {
    const rid = [...REPS.values()][0].rid;
    for(let i = 0; i < 6; i++){ const g = "26000000000000" + (10 + i); registrar("RECIBIDO", g, {emp: "Xcargo"}); registrar("ASIGNADO", g, {rid, sal: 1}); }
    pintarTodo();
    const rep = REPS.get(rid); abrirPlanilla(rep);
    const d = datosPlanilla(rep, "todas"), [blob] = await imagenesPlanilla(d);
    const bm = await createImageBitmap(blob), c = document.createElement("canvas"); c.width = bm.width; c.height = bm.height;
    const g = c.getContext("2d"); g.drawImage(bm, 0, 0);
    const px = g.getImageData(40, 30, 120, 120).data; let ambar = 0, blanco = 0;
    for(let i = 0; i < px.length; i += 4){ if(px[i] === 242 && px[i + 1] === 183 && px[i + 2] === 5) ambar++; if(px[i] === 255 && px[i + 1] === 255 && px[i + 2] === 255) blanco++; }
    return { ambar, blanco, texto: textoDeDatos(d), xls: xlHojaPro("x", "Prueba", [], ["a"], [], null, []).filas[0][0].v };
  });
  expect(r.ambar).toBeGreaterThan(300); expect(r.blanco).toBeGreaterThan(300);
  expect(r.texto).toMatch(/^Pineda Logística · Planilla de salida · Jairo/);
  expect(r.xls).toBe("Pineda Logística · Prueba");
  await expect(page.locator(".plMarca svg.plLogo")).toBeVisible();
  expect(errs).toEqual([]);
});

test("v3.23: la pantalla del PIN queda centrada en tableta, celular y PC; si no cabe, se desliza sin recortarse", async ({ page }) => {
  await B.entrar(page); await B.menu(page, "btnLock"); await expect(page.locator("#lkPad")).toBeVisible();
  for(const pag of ["/bodega.html", "/"]){
    await page.goto(pag); await expect(page.locator("#lkPad")).toBeVisible();
    for(const [w, h] of [[880, 1360], [1360, 820], [412, 860], [1366, 768], [360, 640], [780, 360]]){
      await page.setViewportSize({ width: w, height: h });
      const m = await page.evaluate(() => { const l = document.getElementById("lock"), c = document.querySelector(".lockBox").getBoundingClientRect();
        return { arriba: c.top, abajo: innerHeight - c.bottom, izq: c.left, der: l.clientWidth - c.right, cabe: l.scrollHeight <= l.clientHeight }; });
      expect(Math.abs(m.izq - m.der)).toBeLessThan(2);
      if(m.cabe) expect(Math.abs(m.arriba - m.abajo)).toBeLessThan(26); else expect(m.arriba).toBeGreaterThanOrEqual(0);
      if(process.env.CAPTURAS_DIR && pag !== "/") await page.screenshot({ path: `${process.env.CAPTURAS_DIR}/pin-${w}x${h}.png` });
    }
  }
});
