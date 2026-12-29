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
  // (v3.09: la sincronización ya intentó publicar a todos una vez hoy; sin la tabla, avisa y deja la cola.)
  await expect(bo.page.locator("#liqPub")).toContainText(/Aún no se ha publicado al repartidor|falta correr supabase\/liquidaciones\.sql/);
  await bo.page.locator("#ltActs button", { hasText: "Publicar al repartidor" }).click();
  await expect(bo.page.locator("#liqPub")).toContainText("falta correr supabase/liquidaciones.sql");
  expect(await bo.page.evaluate(() => Object.keys(store.get(LIQ_KEY) || {}).length)).toBeGreaterThanOrEqual(1);
  // Con la tabla: se publica.
  sb.db.bod.sinLiq = false;
  await bo.page.locator("#ltActs button", { hasText: "Publicar al repartidor" }).click();
  await expect(bo.page.locator("#liqPub")).toContainText("Publicada al repartidor");
  await bo.page.evaluate(() => subirLiquidaciones());
  expect(await bo.page.evaluate(() => Object.keys(store.get(LIQ_KEY) || {}).length)).toBe(0);
  const pub = sb.db.bod.liq.get([...sb.db.bod.liq.keys()].find(k => k.endsWith("|2026-12-1")));
  expect([pub.q, pub.datos.n, pub.datos.valor, pub.datos.llev, pub.datos.dev, pub.datos.g.length]).toEqual(["2026-12-1", 3, 4800, 4, 1, 4]);
  expect(JSON.stringify(pub.datos)).not.toMatch(/direcci|telefono|tel[eé]fono/i);   // sin datos del cliente

  // ---- Ruta: Andrea ve su liquidación ----
  const ru = await contexto(browser, nube);
  await conectarRuta(ru.page, "Andrea", "andrea@equipo.co", "Clave-Andrea-1");
  await misPagos(ru.page);
  const mp = ru.page.locator("#mpBody");
  // v3.09: la quincena es una planilla, día por día (llevó, entregó, devolvió, valor) con «Planilla» en cada día.
  await ru.page.selectOption("#mpQ", "2026-12-1");
  const q = mp.locator("#mpQuincena");
  await expect(q.locator(".plHead")).toContainText("Mis pagos");
  await expect(q.locator(".plSal")).toHaveText("1–15 dic 2026");
  await expect(q.locator(".plRes").first()).toContainText("4llevó");
  await expect(q.locator(".plRes").first()).toContainText("3entregó (se pagan)");
  await expect(q.locator(".plRes").first()).toContainText("1devolvió");
  await expect(q.locator(".mpCobro")).toContainText("$ 4.800valor quincena");
  await expect(q.locator(".mpCobro")).toContainText("$ 4.800por pagar");
  await expect(mp.locator("#mpQ option", { hasText: "1–15 dic 2026" })).toHaveText("1–15 dic 2026 · se paga el jue 17 dic");
  await expect(q.locator(".mpQTb tbody tr")).toHaveCount(3);
  await expect(q.locator(".mpQTb tbody tr").nth(0)).toContainText(/jue 3 dic\s*3\s*2\s*1\s*\$ 3\.200\s*Ver ›/);
  await expect(q.locator(".mpQTb tbody tr").nth(1)).toContainText(/sáb 5 dic\s*1\s*1\s*0\s*\$ 1\.600/);
  await expect(q.locator(".mpQTb tr.plTot")).toContainText(/Total\s*4\s*3\s*1\s*\$ 4\.800/);
  await q.locator('.mpVerDia[data-dia="2026-12-03"]').click();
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
  await expect(mp.locator("#mpQuincena .mpQTb")).toBeVisible();
  await ru.page.locator("#dlgMisPagos .dlgHead button").click();

  // La bodega marca el pago: al publicarse, Andrea lo ve pagado.
  await bo.page.locator("#ltActs button", { hasText: "Volver a Pagos" }).click();
  bo.page.once("dialog", d => d.accept());
  await bo.page.locator(".pgCard button", { hasText: "Marcar pagado" }).click();
  await expect(bo.page.locator(".pgCard")).toContainText("Pagado: 3 = $4.800");
  await bo.page.evaluate(() => subirLiquidaciones());
  await misPagos(ru.page);
  await ru.page.selectOption("#mpQ", "2026-12-1");
  await expect(mp.locator(".mpCobro")).toContainText("$ 4.800pagado");
  await expect(mp.locator(".mpCobro")).toContainText("$ 0por pagar");
  await expect(mp.locator(".mpPagosTb")).toContainText("$ 4.800");
  await ru.page.locator("#dlgMisPagos .dlgHead button").click();

  // v3.26: una bonificación registrada en la bodega le llega con su motivo y ya sumada en «por pagar».
  await bo.page.locator(".pgCard button", { hasText: "Anticipo o descuento" }).click();
  await A.responder(bo.page, { t: "bono", v: "3000", m: "Domingo" });
  await bo.page.evaluate(() => subirLiquidaciones());
  await misPagos(ru.page); await ru.page.selectOption("#mpQ", "2026-12-1");
  await expect(mp.locator(".mpMovsTb tbody tr")).toHaveText(/Bonificación.*Domingo\s*\+\$ 3\.000/);
  await expect(mp.locator(".mpCobro")).toContainText("$ 3.000por pagar");
  await ru.page.locator("#dlgMisPagos .dlgHead button").click();

  // Sin señal: ve la última copia y el aviso.
  await ru.ctx.setOffline(true);
  await misPagos(ru.page);
  await expect(mp).toContainText("Sin conexión");
  await expect(mp.locator(".mpCobro")).toContainText("$ 4.800pagado");
  await ru.ctx.setOffline(false);
  await ru.page.locator("#dlgMisPagos .dlgHead button").click();

  // ---- Pedro (sin vínculo) no ve la de Andrea ----
  const pe = await contexto(browser, nube);
  await conectarRuta(pe.page, "Pedro", "pedro@equipo.co", "Clave-Pedro-1");
  await misPagos(pe.page);
  await expect(pe.page.locator("#mpBody")).toContainText("no está vinculada a un repartidor");
  await expect(pe.page.locator("#mpBody .mpQTb")).toHaveCount(0);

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

test("v3.09: la bodega publica sola a todos los repartidores con movimiento, una vez al día, y con «Publicar a todos»", async ({ browser }) => {
  const sb = crearSupabase(), nube = agregarBodega(sb);
  const bo = await contexto(browser, nube);
  await A.entrar(bo.page, "Camilo", A.PIN, true);
  await A.agregarRep(bo.page, "Andrea"); await A.agregarRep(bo.page, "Pedro"); await A.agregarRep(bo.page, "Sin Salidas");
  await bo.page.evaluate(() => {
    const at = (h) => new Date(`2026-12-04T${String(h).padStart(2, "0")}:00:00-05:00`).toISOString(), evs = []; let n = 0;
    ["Andrea", "Pedro"].forEach((nom, k) => { const rid = repsActivos().find(r => r.nombre === nom).rid, g = "PT0000000" + k;
      evs.push({id: "t" + (n++), at: at(7), tipo: "RECIBIDO", guia: g, d: {emp: "Xcargo"}, por: "Luis", dev: "x"});
      evs.push({id: "t" + (n++), at: at(8), tipo: "ASIGNADO", guia: g, d: {rid, sal: 1}, por: "Luis", dev: "x"});
      evs.push({id: "t" + (n++), at: at(18), tipo: "ENTREGADO", guia: g, d: {rid}, por: "Luis", dev: "x"}); });
    aplicarRemotos(evs);
  });
  // Al conectar la nube, la primera sincronización del día publica a todos los que tienen movimiento.
  await A.menu(bo.page, "btnTeam");
  await bo.page.fill("#tmEmail", "camilo@equipo.co"); await bo.page.fill("#tmPass", "Clave-Camilo-1"); await bo.page.click("#tmConnect");
  await expect(bo.page.locator("#tmOn")).toBeVisible();
  await bo.page.locator("#dlgTeam .dlgHead button").click();
  await expect.poll(() => [...sb.db.bod.liq.values()].map(l => l.datos.nombre + "|" + l.q).sort(), {timeout: 20000})
    .toEqual(["Andrea|2026-12-1", "Pedro|2026-12-1"]);   // sin quincenas vacías (16–31 dic sin movimiento)
  expect(await bo.page.evaluate(() => store.get(LIQ_DIA_KEY))).toBe("2026-12-17");
  // «Publicar a todos» en Pagos vuelve a publicar (reemplaza; no duplica).
  sb.db.bod.liq.clear();
  await A.menu(bo.page, "btnPagos");
  await bo.page.click("#pgPub");
  await expect(bo.page.locator(".toast")).toContainText("Publicada la liquidación de 2 repartidor(es)");
  expect(sb.db.bod.liq.size).toBe(2);
  expect(bo.errs).toEqual([]);
});
