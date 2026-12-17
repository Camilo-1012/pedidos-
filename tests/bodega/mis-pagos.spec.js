// v3.07: «Mis pagos». La bodega publica la liquidación de cada repartidor (bodega_liquidaciones) y el repartidor la ve
// en su app de Ruta: la misma cifra que ve quien paga, por quincena y por día de salida con sus guías. Solo ve la suya
// (RLS por vínculo), sin señal ve la última copia, y si falta correr liquidaciones.sql la bodega lo dice y la cola espera.
const { test, expect, devices } = require("@playwright/test");
const A = require("./ayuda"), R = require("../ayuda");
const { crearSupabase } = require("../supabase-falso");
const { agregarBodega } = require("./supabase-bodega");
const HORA = new Date("2026-12-17T10:00:00-05:00");

async function contexto(browser, nube){
  const ctx = await browser.newContext({ ...devices["Pixel 7"], baseURL: "http://localhost:8790", timezoneId: "America/Bogota" });
  await nube.instalar(ctx);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(HORA);
  return { ctx, page, errs: A.vigilarErrores(page) };
}
async function conectarRuta(page, nombre, email, pass){
  await R.entrar(page, nombre);
  await page.evaluate(() => { state.stops = []; state.seeded = true; save(); render(); });
  await page.click("text=Más opciones"); await page.click("#btnTeamCfg");
  await page.fill("#tmEmail", email); await page.fill("#tmPass", pass); await page.click("#tmGo");
  await expect(page.locator("#tmState")).toContainText("Conectado como " + nombre);
  await page.keyboard.press("Escape");
}

async function misPagos(page){
  if(await page.locator("#btnMisPagos").isHidden()) await page.click("text=Más opciones");
  await page.click("#btnMisPagos");
}

test("la bodega publica la liquidación y la repartidora la ve en «Mis pagos» (por quincena y por día)", async ({ browser }) => {
  test.setTimeout(120000);
  const sb = crearSupabase(), nube = agregarBodega(sb);
  sb.db.users.push({ id: "u-pedro", email: "pedro@equipo.co", pass: "Clave-Pedro-1" });
  sb.db.miembros.push({ user_id: "u-pedro", nombre: "Pedro", admin: false });

  // ---- Bodega ----
  const bo = await contexto(browser, nube);
  await A.entrar(bo.page, "Camilo", A.PIN, true);
  await A.menu(bo.page, "btnTeam");
  await bo.page.fill("#tmEmail", "camilo@equipo.co"); await bo.page.fill("#tmPass", "Clave-Camilo-1"); await bo.page.click("#tmConnect");
  await expect(bo.page.locator("#tmOn")).toBeVisible();
  await bo.page.locator("#dlgTeam .dlgHead button").click();
  await A.agregarRep(bo.page, "Andrea"); await A.agregarRep(bo.page, "Pedro");
  await A.menu(bo.page, "btnReps");
  await bo.page.locator("#rpList .urow", { hasText: "Andrea" }).locator("button", { hasText: "Vincular app" }).click();
  await A.responder(bo.page, { u: "u-andrea" });
  await expect(bo.page.locator("#rpList .urow", { hasText: "Andrea" })).toContainText("App de Ruta: Andrea");
  await bo.page.locator("#dlgReps .dlgHead button").click();
  await bo.page.evaluate(() => {
    const a = repsActivos().find(r => r.nombre === "Andrea").rid;
    const at = (dia, h, m = 0) => new Date(`2026-12-${dia}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00-05:00`).toISOString();
    const evs = []; let n = 0;
    const ev = (tipo, guia, d, t) => evs.push({id: "mp" + (n++), at: t, tipo, guia, d, por: "Luis", dev: "x"});
    ["MP00000001", "MP00000002"].forEach((g, i) => { ev("RECIBIDO", g, {emp: "Xcargo"}, at("03", 7, i)); ev("ASIGNADO", g, {rid: a, sal: 1}, at("03", 8, i)); ev("ENTREGADO", g, {rid: a}, at("03", 18, i)); });
    ev("RECIBIDO", "MP00000003", {emp: "iMile"}, at("03", 7, 5)); ev("ASIGNADO", "MP00000003", {rid: a, sal: 2}, at("03", 12)); ev("DEVUELTO", "MP00000003", {rid: a, motivo: "No estaba"}, at("03", 19));
    ev("RECIBIDO", "MP00000004", {emp: "Xcargo"}, at("05", 7)); ev("ASIGNADO", "MP00000004", {rid: a, sal: 1}, at("05", 8)); ev("ENTREGADO", "MP00000004", {rid: a}, at("05", 18));
    aplicarRemotos(evs);
  });

  // Sin la tabla en la nube: lo dice y la publicación queda en la cola.
  sb.db.bod.sinLiq = true;
  await A.menu(bo.page, "btnPagos");
  await bo.page.selectOption("#pgRep", { label: "Andrea" });
  await bo.page.locator(".pgCard button", { hasText: "Liquidación" }).click();
  await expect(bo.page.locator("#liqPub")).toContainText("Aún no se ha publicado al repartidor");
  await bo.page.locator("#ltActs button", { hasText: "Publicar al repartidor" }).click();
  await expect(bo.page.locator("#liqPub")).toContainText("falta correr supabase/liquidaciones.sql");
  expect(await bo.page.evaluate(() => Object.keys(store.get(LIQ_KEY) || {}).length)).toBe(1);
  // Con la tabla: se publica.
  sb.db.bod.sinLiq = false;
  await bo.page.locator("#ltActs button", { hasText: "Publicar al repartidor" }).click();
  await expect(bo.page.locator("#liqPub")).toContainText("Publicada al repartidor");
  expect(await bo.page.evaluate(() => Object.keys(store.get(LIQ_KEY) || {}).length)).toBe(0);
  const pub = [...sb.db.bod.liq.values()][0];
  expect([pub.q, pub.datos.n, pub.datos.valor, pub.datos.llev, pub.datos.dev, pub.datos.g.length]).toEqual(["2026-12-1", 3, 4800, 4, 1, 4]);
  expect(JSON.stringify(pub.datos)).not.toMatch(/direcci|telefono|tel[eé]fono/i);   // sin datos del cliente

  // ---- Ruta: Andrea ve su liquidación ----
  const ru = await contexto(browser, nube);
  await conectarRuta(ru.page, "Andrea", "andrea@equipo.co", "Clave-Andrea-1");
  await misPagos(ru.page);
  const mp = ru.page.locator("#mpBody");
  await expect(mp.locator(".mpKpis")).toContainText("3entregadas (se pagan)");
  await expect(mp.locator(".mpKpis")).toContainText("$ 4.800valor quincena");
  await expect(mp.locator(".mpKpis")).toContainText("$ 4.800por pagar");
  await expect(mp.locator("#mpQ option")).toHaveText(["1–15 dic 2026 · se paga el jue 17 dic"]);
  await expect(mp.locator(".mpDias button[data-dia]")).toHaveCount(2);
  await expect(mp.locator(".mpDias .mpR.tot")).toContainText("Total431$ 4.800");   // v3.08: llevó, entregó, devolvió
  await expect(mp.locator('.mpDias button[data-dia="2026-12-03"]')).toContainText("jue 3 dic ›321$ 3.200");
  await mp.locator('.mpDias button[data-dia="2026-12-03"]').click();
  // v3.08: el día es una planilla con el diseño de la de despacho.
  const pl = mp.locator("#mpPlanilla");
  await expect(pl.locator(".plHead")).toContainText("Planilla del día");
  await expect(pl.locator(".plSal")).toHaveText("jue 3 dic");
  await expect(pl.locator(".plRes")).toContainText("3llevó");
  await expect(pl.locator(".plRes")).toContainText("2entregó (se pagan)");
  await expect(pl.locator(".plRes")).toContainText("1devolvió");
  await expect(pl.locator(".plRes")).toContainText("$ 3.200valor del día");
  await expect(pl.locator(".plTbZ tbody tr")).toHaveCount(3);
  await expect(pl.locator(".plTbZ tbody tr").first()).toContainText("1ª salida");
  await expect(pl.locator(".mpPlTb tr.plZona")).toHaveCount(2);
  await expect(pl.locator(".mpPlTb tr.mpOk")).toHaveCount(2);
  await expect(pl.locator(".mpPlTb tr.mpNoDev")).toContainText("Devuelta · No estaba");
  await ru.page.click("#mpSig");
  await expect(pl.locator(".plSal")).toHaveText("sáb 5 dic");
  await ru.page.click("#mpVolver");
  await expect(mp.locator(".mpDias")).toBeVisible();
  await ru.page.locator("#dlgMisPagos .dlgHead button").click();

  // La bodega marca el pago: al publicarse, Andrea lo ve pagado.
  await bo.page.locator("#ltActs button", { hasText: "Volver a Pagos" }).click();
  bo.page.once("dialog", d => d.accept());
  await bo.page.locator(".pgCard button", { hasText: "Marcar pagado" }).click();
  await expect(bo.page.locator(".pgCard")).toContainText("Pagado: 3 = $4.800");
  await bo.page.evaluate(() => subirLiquidaciones());
  await misPagos(ru.page);
  await expect(mp.locator(".mpKpis")).toContainText("$ 4.800pagado");
  await expect(mp.locator(".mpKpis")).toContainText("$ 0por pagar");
  await expect(mp.locator(".mpPagos")).toContainText("$ 4.800");
  await ru.page.locator("#dlgMisPagos .dlgHead button").click();

  // Sin señal: ve la última copia y el aviso.
  await ru.ctx.setOffline(true);
  await misPagos(ru.page);
  await expect(mp).toContainText("Sin conexión");
  await expect(mp.locator(".mpKpis")).toContainText("$ 4.800pagado");
  await ru.ctx.setOffline(false);
  await ru.page.locator("#dlgMisPagos .dlgHead button").click();

  // ---- Pedro (sin vínculo) no ve la de Andrea ----
  const pe = await contexto(browser, nube);
  await conectarRuta(pe.page, "Pedro", "pedro@equipo.co", "Clave-Pedro-1");
  await misPagos(pe.page);
  await expect(pe.page.locator("#mpBody")).toContainText("no está vinculada a un repartidor");
  await expect(pe.page.locator("#mpBody .mpKpis")).toHaveCount(0);

  expect(bo.errs).toEqual([]); expect(ru.errs).toEqual([]); expect(pe.errs).toEqual([]);
});

test("cerrar la liquidación de un repartidor deja su publicación en la cola", async ({ page }) => {
  await page.clock.setFixedTime(HORA);
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await page.evaluate(() => {
    const j = repsActivos().find(r => r.nombre === "Jairo").rid;
    registrar("RECIBIDO", "MP00000009", {emp: "Xcargo"}); registrar("ASIGNADO", "MP00000009", {rid: j, sal: 1}); pintarTodo();
  });
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await A.elegirRep(page, "devReps", "Jairo");
  await page.click("#devCerrar");
  await page.click("#ltActs button.primary");
  await expect(page.locator(".toast")).toContainText("Liquidación de Jairo");
  await expect.poll(() => page.evaluate(() => Object.keys(store.get(LIQ_KEY) || {}).map(k => k.split("|")[1]).sort())).toEqual(["2026-12-1", "2026-12-2"]);
  await expect.poll(() => page.evaluate(() => liqPendiente(repsActivos().find(r => r.nombre === "Jairo").rid, "2026-12-1"))).toBe(true);
  expect(errs).toEqual([]);
});
