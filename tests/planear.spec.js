// v3.20: «Planear en el mapa» (computador): mapa + tabla, mover paradas, deshacer, tiempos por calles reales y sincronización.
const { test, expect, devices } = require("@playwright/test");
const { entrar, cargar, vigilarErrores } = require("./ayuda");
const { crearSupabase } = require("./supabase-falso");
test.use({ timezoneId: "America/Bogota", viewport: { width: 1366, height: 768 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1,
  userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36" });

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+P+/HgAFhAJ/wlseKgAAAABJRU5ErkJggg==", "base64");
const DIRS = [["Calle 131 # 45-51", 4.7173, -74.0529], ["Calle 128C # 47-70", 4.7150, -74.0560], ["Calle 128C # 47-70", 4.7150, -74.0560],
  ["Carrera 46 # 127-75", 4.7080, -74.0556], ["Carrera 52 # 128B-55", 4.7150, -74.0587], ["Calle 129 # 54-75", 4.7166, -74.0627]];
// Servidor de calles simulado: 10 s y 100 m por tramo en /route; anota lo que se le pide.
async function calles(page, pedidas = [], falla = () => false){
  await page.context().route(/tile\.openstreetmap\.org/, r => r.fulfill({ contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: PNG }));
  await page.context().route(/routing\.openstreetmap\.de|router\.project-osrm\.org/, r => {
    const u = r.request().url(); pedidas.push(u);
    if(falla()) return r.abort();
    const c = u.split("/").pop().split("?")[0].split(";").map(p => p.split(",").map(Number));
    if(u.includes("/table/")){ const m = f => c.map(a => c.map(b => Math.round((Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])) * f)));
      return r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ code: "Ok", durations: m(2e4), distances: m(1e5) }) }); }
    r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ code: "Ok",
      routes: [{ geometry: { coordinates: c }, legs: c.slice(1).map(() => ({ duration: 60, distance: 500 })) }] }) });
  });
}
async function preparar(page, opts = {}){
  await entrar(page);
  await cargar(page, DIRS.map(([addr], i) => ({ addr, guia: "400000000000000" + (i + 1), name: "Laura Gomez", phone: "3112223344", notes: "Portería" })));
  await page.evaluate(([d, o]) => { state.stops.forEach((s, i) => { s.id = "p" + (i + 1); s.lat = d[i][1]; s.lng = d[i][2]; s.geo = "osm"; });
    state.zone = { ...zone(), on: false }; state.vehiculo = "carro"; state.realRoads = !!o.real; state.suggestedIds = null; save(); render(); }, [DIRS, opts]);
}
const orden = page => page.evaluate(() => pmParadas().map(s => s.id + ":" + s.num).join(" "));
const abrir = async page => { await page.click("#btnMenu"); await page.click("#btnPlan"); await expect(page.locator("#hdrMenu")).toBeHidden(); await expect(page.locator("#plan")).toBeVisible(); };

test("mapa y tabla con el mismo orden y números; pin y fila se señalan entre sí; sin datos del cliente", async ({ page }) => {
  const errs = vigilarErrores(page); await calles(page); await preparar(page); await abrir(page);
  expect(await page.$$eval("#pmTb tr", f => f.map(t => t.dataset.id + ":" + t.querySelector(".pmNum").value).join(" "))).toBe(await orden(page));
  await expect(page.locator("#pmKpi")).toContainText("5direcciones");
  await expect(page.locator("#pmKpi")).toContainText("6pedidos");
  // Dos pedidos en la misma dirección: un solo pin con los dos números
  await expect(page.locator(".pmPin")).toHaveText(["1", "2, 3", "4", "5", "6"]);
  await page.locator(".pmPin", { hasText: "4" }).click();
  await expect(page.locator("#pmTb tr.foco")).toHaveAttribute("data-id", "p4");
  await page.click('#pmTb tr[data-id="p6"] .pmVer');
  await expect(page.locator(".pmPin.foco")).toHaveText("6");
  const txt = await page.locator("#plan").innerText();
  for(const d of ["Laura", "3112223344", "Portería"]) expect(txt).not.toContain(d);
  await page.keyboard.press("Escape"); await expect(page.locator("#plan")).toBeHidden();
  await page.click("#btnMenu"); await expect(page.locator("#hdrMenu")).toBeVisible();   // la pantalla de atrás vuelve a responder
  expect(errs).toEqual([]);
});

test("mover con el número, ▲▼ y arrastrando; la misma dirección va junta; deshacer; un pedido nuevo no pierde el orden", async ({ page }) => {
  const errs = vigilarErrores(page); await calles(page); await preparar(page); await abrir(page);
  const ids = () => page.evaluate(() => pmParadas().map(s => s.id).join(" "));
  await page.fill('#pmTb tr[data-id="p6"] .pmNum', "1"); await page.keyboard.press("Enter");
  expect(await ids()).toBe("p6 p1 p2 p3 p4 p5");
  await page.click('#pmTb tr[data-id="p3"] [data-mv="-1"]');            // p2 y p3 (misma dirección) suben juntas
  expect(await ids()).toBe("p6 p2 p3 p1 p4 p5");
  await expect(page.locator('#pmTb tr[data-id="p3"] [data-mv="-1"]')).toBeFocused();   // se puede seguir con el teclado
  await page.locator('#pmTb tr[data-id="p5"] .pmC').dragTo(page.locator('#pmTb tr[data-id="p6"] .pmC'), { targetPosition: { x: 10, y: 3 } });
  expect(await ids()).toBe("p5 p6 p2 p3 p1 p4");
  expect(await orden(page)).toBe("p5:1 p6:2 p2:3 p3:4 p1:5 p4:6");
  await page.click("#pmDeshacer"); expect(await ids()).toBe("p6 p2 p3 p1 p4 p5");
  await page.click("#pmDeshacer"); await page.click("#pmDeshacer"); expect(await ids()).toBe("p1 p2 p3 p4 p5 p6");
  await expect(page.locator("#pmDeshacer")).toBeDisabled();
  await page.fill('#pmTb tr[data-id="p6"] .pmNum', "50"); await page.keyboard.press("Tab");
  await expect(page.locator("#toast")).toContainText("del 1 al 6");
  await expect(page.locator('#pmTb tr[data-id="p6"] .pmNum')).toHaveValue("6");
  // Orden a mano y luego llega un pedido: lo automático solo inserta el nuevo
  await page.fill('#pmTb tr[data-id="p6"] .pmNum', "1"); await page.keyboard.press("Enter");
  await page.evaluate(async () => { const s = mkStop({ addr: "Carrera 49 # 128B-50" }); s.id = "p7"; state.stops.push(s); await optimize(true, { estable: true }); });
  expect((await ids()).replace(/ ?p7/, "").trim()).toBe("p6 p1 p2 p3 p4 p5");
  await expect(page.locator('#pmTb tr[data-id="p7"]')).toBeVisible();
  // «Ordenar ruta» pregunta antes de perder el orden a mano
  await page.click("#pmOrdenar"); await expect(page.locator("#dlgConfirm")).toContainText("Moviste paradas a mano");
  await page.click("#dlgConfirm button:has-text('Cancelar'), #cfNo"); expect((await ids()).startsWith("p6 ") || (await ids()).startsWith("p7 ")).toBe(true);
  expect(errs).toEqual([]);
});

test("punto de partida desde el mapa: es el mismo de la Ruta, no cambia el orden y avisa si no se entiende", async ({ page }) => {
  const errs = vigilarErrores(page); await calles(page); await preparar(page); await abrir(page);
  await page.fill('#pmTb tr[data-id="p6"] .pmNum', "1"); await page.keyboard.press("Enter"); const antes = await orden(page);
  await page.fill("#pmStart", "Calle 134 # 45-10"); await page.keyboard.press("Tab");
  await page.waitForFunction(() => !optimizing);
  expect(await page.evaluate(() => [state.start, currentOrigin().label])).toEqual(["Calle 134 # 45-10", "Calle 134 # 45-10"]);
  expect(await orden(page)).toBe(antes);
  await expect(page.locator("#pmNota")).toContainText("aproximado: puede quedar a varias cuadras");   // sin internet no se confirma en el mapa
  await expect(page.locator("#pmMap .pin.start.est")).toHaveCount(1);
  await page.fill("#pmStart", "por el parque"); await page.keyboard.press("Tab");
  await expect(page.locator("#pmNota")).toContainText("No se reconoce el punto de partida");
  expect(errs).toEqual([]);
});

test("ruta en curso: pregunta una vez, las entregadas no cambian y las pendientes quedan seguidas", async ({ page }) => {
  const errs = vigilarErrores(page); await calles(page); await preparar(page);
  await page.evaluate(() => { toggleDone(state.stops[0]); }); await page.waitForTimeout(100);
  await abrir(page);
  await expect(page.locator("#pmTb tr")).toHaveCount(5);
  await page.click('#pmTb tr[data-id="p6"] [data-mv="-1"]');
  await expect(page.locator("#dlgConfirm")).toContainText("La ruta ya empezó"); await page.click("#cfYes");
  expect(await orden(page)).toBe("p2:2 p3:3 p4:4 p6:5 p5:6");
  await page.click('#pmTb tr[data-id="p6"] [data-mv="-1"]');
  expect(await orden(page)).toBe("p2:2 p3:3 p6:4 p4:5 p5:6");
  expect(await page.evaluate(() => { const s = state.stops.find(x => x.id === "p1"); return [s.status, s.num]; })).toEqual(["done", 1]);
  expect(errs).toEqual([]);
});

test("tiempos: calles reales, minutos por entrega, moto y carro; sin repetir pedidos; si el servidor falla, aproximado", async ({ page }) => {
  const errs = vigilarErrores(page), pedidas = []; let caido = false;
  await preparar(page, { real: true }); await calles(page, pedidas, () => caido);
  await abrir(page); await page.fill("#pmSale", "08:00"); await page.keyboard.press("Tab");
  await expect(page.locator("#pmNota")).toContainText("calles reales");
  // 6 puntos (sin punto de partida ni zona) = 5 tramos de 60 s y 500 m; 5 direcciones × 4 min + 1,5 min del 2.º pedido
  await expect(page.locator("#pmKpi")).toContainText("2,5km"); await expect(page.locator("#pmKpi")).toContainText("5 minmanejando");
  await expect(page.locator("#pmKpi")).toContainText("8:27 a. m.terminas");   // 26,5 min
  await expect(page.locator('#pmTb tr[data-id="p1"]')).toContainText("8:00 a. m.");
  await expect(page.locator('#pmTb tr[data-id="p3"]')).toContainText("misma dirección");
  const n = pedidas.length; expect(n).toBe(1);
  expect(pedidas[0]).not.toMatch(/Calle|4000000/);
  for(let i = 0; i < 3; i++) await page.evaluate(() => render());
  await page.waitForTimeout(1300); expect(pedidas.length).toBe(n);
  await page.fill("#pmMin", "6"); await page.keyboard.press("Tab"); await expect(page.locator("#pmKpi")).toContainText("8:37 a. m.");
  await page.selectOption("#pmVeh", "moto"); await expect(page.locator("#pmKpi")).toContainText("4 minmanejando");   // 5 × 0,85
  expect(await page.evaluate(() => state.vehiculo)).toBe("moto");
  caido = true; await page.click('#pmTb tr[data-id="p6"] [data-mv="-1"]');
  await expect(page.locator("#pmNota")).toContainText("línea recta", { timeout: 15000 });
  await expect(page.locator("#pmKpi")).toContainText("≈");
  caido = false; await page.click("#pmDeshacer"); await expect(page.locator("#pmKpi")).toContainText("2,5km");   // el orden ya pedido sale de la caché
  await page.click("#pmCerrar"); await abrir(page); await expect(page.locator("#pmMin")).toHaveValue("6");
  expect(errs).toEqual([]);
});

test("«Ordenar ruta» desde el mapa: aunque el cálculo sea muy rápido, al terminar quedan los tiempos por calles reales", async ({ page }) => {
  const errs = vigilarErrores(page); await preparar(page, { real: true }); await calles(page); await abrir(page);
  for(let i = 0; i < 2; i++){
    await page.click("#pmOrdenar"); await page.waitForFunction(() => !optimizing);
    await expect(page.locator("#pmNota")).toContainText("Recorrido por calles reales", { timeout: 8000 });
    await expect(page.locator("#pmKpi")).not.toContainText("≈");
  }
  expect(await page.evaluate(() => state.route.mode)).toBe("real");
  expect(errs).toEqual([]);
});

test("sin internet se puede abrir, ver y mover; lo que no tiene ubicación sale aproximado o por revisar", async ({ page }) => {
  const errs = vigilarErrores(page); await calles(page); await preparar(page);
  await page.evaluate(() => { const s = state.stops[4]; s.lat = s.lng = null; s.geo = null; state.stops.push(mkStop({ addr: "junto al parque" })); state.realRoads = true; save(); render(); });
  await page.context().setOffline(true); await abrir(page);
  await expect(page.locator(".pmPin.est")).toHaveCount(1);
  await expect(page.locator("#pmNota")).toContainText("no se entienden"); await expect(page.locator("#pmNota")).toContainText("línea recta");
  await page.click('#pmTb tr[data-id="p5"] [data-mv="-1"]');
  expect((await orden(page)).startsWith("p1:1 p2:2 p3:3 p5:4 p4:5 p6:6")).toBe(true);
  expect(await page.evaluate(() => state.stops.find(s => s.id === "p5").lat)).toBe(null);   // la estimación no se guarda
  await page.context().setOffline(false);
  expect(errs.filter(e => !/importScripts/.test(e))).toEqual([]);   // el lector de etiquetas puede estar cargándose al cortar la señal
});

test("el orden hecho en el computador llega al celular", async ({ browser }) => {
  test.setTimeout(120000); const sb = crearSupabase(), eq = [];
  for(const pc of [true, false]){
    const ctx = await browser.newContext(pc ? { viewport: { width: 1366, height: 768 }, userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124" } : { ...devices["Pixel 7"] });
    await sb.instalar(ctx); const page = await ctx.newPage(); const errs = vigilarErrores(page); await entrar(page);
    await page.evaluate(async () => { state.stops = []; state.seeded = true; state.realRoads = false; save(); render(); const r = await connectTeam("camilo@equipo.co", "Clave-Camilo-1"); if(r) throw new Error(r); });
    eq.push({ page, errs });
  }
  const [pc, cel] = eq, sinc = e => e.page.evaluate(() => syncNow(true)), guias = e => e.page.evaluate(() => state.stops.filter(s => s.status !== "done" && !s.example).map(s => s.guia + ":" + s.num).join(" "));
  await cel.page.click("#btnMenu"); await expect(cel.page.locator("#btnUser")).toBeVisible(); await expect(cel.page.locator("#btnPlan")).toBeVisible(); await cel.page.click("#btnMenu");
  await pc.page.evaluate(d => { d.forEach(([addr], i) => state.stops.push(mkStop({ addr, guia: "400000000000000" + (i + 1) }))); save(); render(); }, DIRS);
  await sinc(pc); await sinc(cel); await cel.page.waitForFunction(() => !optimizing);
  await abrir(pc.page);
  await pc.page.fill("#pmTb tr:last-child .pmNum", "1"); await pc.page.keyboard.press("Enter");
  await sinc(pc); await sinc(cel); expect(await guias(cel)).toBe(await guias(pc));
  // Mientras se escribe un puesto, la sincronización no borra lo escrito
  await pc.page.fill("#pmTb tr:first-child .pmNum", "3"); await sinc(pc); await pc.page.evaluate(() => render());
  await expect(pc.page.locator("#pmTb tr:first-child .pmNum")).toHaveValue("3");
  await pc.page.keyboard.press("Escape");
  // Ordenado en el celular con la pantalla abierta en el computador: se ve sin cerrarla
  await abrir(pc.page); await cel.page.click("#list li.stop >> nth=2 >> button[data-act=down]"); await sinc(cel); await sinc(pc);
  expect(await guias(pc)).toBe(await guias(cel));
  expect(await pc.page.$$eval("#pmTb tr", f => f.map(t => t.querySelector(".pmSub").textContent + ":" + t.querySelector(".pmNum").value).join(" "))).toBe(await guias(cel));
  for(const e of eq) expect(e.errs).toEqual([]);
});

test.describe("en el celular (v3.21)", () => {
  const P7 = { ...devices["Pixel 7"] }; delete P7.defaultBrowserType; test.use(P7);
  test("mapa arriba y lista abajo sin desbordar; mover con toques; opciones recogidas; mapa grande; cerrar", async ({ page }) => {
    const errs = vigilarErrores(page); await calles(page); await preparar(page); await abrir(page);
    const caja = s => page.locator(s).boundingBox(), W = page.viewportSize();
    for(const w of [W.width, 360]){
      await page.setViewportSize({ width: w, height: w === 360 ? 640 : W.height });
      const m = await caja("#pmMap"), l = await caja(".pmTabla");
      expect(m.y + m.height).toBeLessThanOrEqual(l.y); expect(m.height).toBeGreaterThan(130); expect(l.height).toBeGreaterThan(130);
      const fuera = await page.$$eval("#plan button, #plan input, #plan select, #plan td, #pmKpi div", (els, w) => els.filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > w + 1 || r.left < -1); }).map(e => e.id || e.className), w);
      expect(fuera).toEqual([]);
      const b = await caja('#pmTb tr >> nth=0 >> [data-mv="1"]'); expect(b.width).toBeGreaterThanOrEqual(44); expect(b.height).toBeGreaterThanOrEqual(44);
    }
    await page.setViewportSize(W);
    expect(await page.getAttribute("#pmTb tr", "draggable")).toBe("false");
    await page.locator('#pmTb tr[data-id="p1"] [data-mv="1"]').tap();
    expect(await orden(page)).toBe("p2:1 p3:2 p1:3 p4:4 p5:5 p6:6");
    await page.fill('#pmTb tr[data-id="p6"] .pmNum', "1"); await page.keyboard.press("Enter");
    expect((await orden(page)).startsWith("p6:1 p2:2")).toBe(true);
    await page.locator("#pmDeshacer").tap(); expect(await orden(page)).toBe("p2:1 p3:2 p1:3 p4:4 p5:5 p6:6");
    await page.locator(".pmPin", { hasText: "6" }).tap();
    await expect(page.locator("#pmTb tr.foco")).toHaveAttribute("data-id", "p6"); await expect(page.locator("#pmTb tr.foco")).toBeInViewport();
    await expect(page.locator("#pmStart")).toBeHidden(); await page.locator("#pmOpc").tap(); await expect(page.locator("#pmStart")).toBeVisible();
    await page.locator("#pmOpc").tap(); const antes = (await caja("#pmMap")).height; await page.locator("#pmGrande").tap();
    expect((await caja("#pmMap")).height).toBeGreaterThan(antes * 1.4);
    // Acostado: lado a lado
    await page.setViewportSize({ width: 860, height: 390 }); const m = await caja("#pmMap"), l = await caja(".pmLado"); expect(m.x + m.width).toBeLessThanOrEqual(l.x + 1);
    await page.setViewportSize(W); await page.locator("#pmCerrar").tap(); await expect(page.locator("#plan")).toBeHidden();
    await expect(page.locator("#list li.stop")).toHaveCount(6);
    // «Atrás» del celular cierra la pantalla sin salir de la app
    await abrir(page); await page.goBack(); await expect(page.locator("#plan")).toBeHidden(); await expect(page.locator("#list li.stop")).toHaveCount(6);
    expect(errs).toEqual([]);
  });
});
