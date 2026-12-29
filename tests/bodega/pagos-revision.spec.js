// v3.26: Pagos: revisión antes de pagar, solo el administrador marca o deshace pagos, y lista corta con filtro por estado.
const { test, expect, devices } = require("@playwright/test");
const A = require("./ayuda");
const { crearSupabase } = require("../supabase-falso");
const { agregarBodega } = require("./supabase-bodega");
test.use({ timezoneId: "America/Bogota" });
const DIR = process.env.CAPTURAS_DIR;
const Q = "2026-12-2";

// 25 repartidores: 22 con entregas, 3 sin movimiento; al primero le quedan en ruta, una que volvió y una sin operador.
const datos = page => page.evaluate(() => {
  const L = []; let k = 0;
  const ev = (tipo, guia, d, at) => L.push({id: crypto.randomUUID(), at: new Date("2026-12-" + at + ":00-05:00").toISOString(), tipo, guia, d, por: "Luis", dev: "x"});
  const xc = () => "26154446024" + (10000 + ++k), rid = i => "rt" + String(i).padStart(2, "0");
  for(let i = 1; i <= 25; i++) ev("REP", null, {rid: rid(i), nombre: "Rep " + String(i).padStart(2, "0"), activo: true}, "01T06:00");
  const sale = (g, r, dia, h = "09:00") => { ev("RECIBIDO", g, {emp: "Otra"}, dia + "T07:00"); ev("ASIGNADO", g, {rid: r}, dia + "T" + h); };
  for(let i = 1; i <= 22; i++) for(let n = 0; n < 10 + i; n++){ const g = xc(); sale(g, rid(i), "18"); ev("ENTREGADO", g, {rid: rid(i)}, "18T20:00"); }
  sale(xc(), rid(1), "19"); sale(xc(), rid(1), "28"); sale(xc(), rid(2), "19");                               // en ruta
  const v = xc(); sale(v, rid(1), "20"); ev("ENTREGADO", v, {rid: rid(1)}, "20T20:00"); sale(v, rid(3), "22"); ev("ENTREGADO", v, {rid: rid(3)}, "22T20:00");   // se cerró y la llevó otro: NO es aviso, se le paga al último
  const w = xc(); sale(w, rid(1), "20"); ev("RECIBIDO", w, {emp: "Otra"}, "21T08:00");                        // volvió sin registrar la devolución
  sale("ZZ99", rid(1), "21"); ev("ENTREGADO", "ZZ99", {rid: rid(1)}, "21T20:00");                             // sin operador
  aplicarRemotos(L); pintarTodo(); qSel = "2026-12-2"; pgRepSel = "";
});

test("revisión antes de pagar, lista corta y filtros con 25 repartidores", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await page.clock.setFixedTime(new Date("2026-12-28T12:43:00-05:00"));
  await A.entrar(page); await datos(page);
  const antes = await page.evaluate(q => [...REPS.keys()].map(r => { const s = resumenQuincena(r, q); return [s.n, s.valor, s.pendV]; }), Q);
  await A.menu(page, "btnPagos"); await page.locator("#pgQ").selectOption(Q);
  // Lista corta: los 22 con movimiento, plegados.
  const cards = page.locator(".pgCard");
  await expect(cards).toHaveCount(22);
  await expect(page.locator(".pgCard[open]")).toHaveCount(0);
  await expect(page.locator("#pgEst button")).toHaveText(["Todos (22)", "Por pagar (22)", "Sin movimiento (3)"]);
  const uno = page.locator('.pgCard[data-rid="rt01"]');
  await expect(uno.locator("summary")).toHaveText(/Rep 01\s*\$19\.200\s*12 entregados · por pagar \$19\.200/);
  expect((await uno.boundingBox()).height).toBeLessThan(80);
  // Revisión: plegada, con el número de avisos; al abrirla, el detalle.
  const rev = page.locator("#pgRev");
  await expect(rev.locator("summary")).toHaveText("Revisar antes de pagar · 4 avisos");
  if (DIR) for (const [w, h, m] of [[360, 800, "dark"], [412, 915, "dark"], [412, 915, "light"], [880, 1360, "light"], [1366, 900, "dark"]]) {
    await page.setViewportSize({ width: w, height: h }); await page.emulateMedia({ colorScheme: m });
    await rev.locator("summary").click(); await rev.evaluate(e => e.scrollIntoView({ block: "start" })); await page.screenshot({ path: `${DIR}/rev-${m}-${w}.png` }); await rev.locator("summary").click();
    await uno.locator("summary").click(); await page.locator("#pgEst").evaluate(e => e.scrollIntoView({ block: "start" })); await page.screenshot({ path: `${DIR}/lista-${m}-${w}.png` }); await uno.locator("summary").click();
  }
  await rev.locator("summary").click();
  const li = k => rev.locator(`li[data-k=${k}]`);
  await expect(li("fin")).toContainText("va hasta el 31 dic");
  await expect(li("ruta")).toContainText("3 en ruta sin liquidar (1 de hoy)"); await expect(li("ruta")).toContainText("Rep 01: 2 · Rep 02: 1");
  await expect(li("volvio")).toContainText("1 volvió a la bodega sin registrar devolución"); await expect(li("sinOp")).toContainText("1 entregada sin operador");
  await expect(li("sinc")).toContainText("no está conectado a la nube");
  for (const w of [360, 412, 880]) { await page.setViewportSize({ width: w, height: 900 });
    expect(await page.evaluate(() => [...document.querySelectorAll("#pgRev *,.pgCard summary *,#pgEst button")].filter(e => { const r = e.getBoundingClientRect(), b = document.getElementById("ltBody").getBoundingClientRect(); return r.width && (r.right > b.right || r.left < b.left); }).length)).toBe(0); }
  // «Ver» agrupa por repartidor y al volver sigue abierta.
  await li("volvio").locator("button").click();
  await expect(page.locator("#ltBody")).toContainText("Rep 01 (1)"); await expect(page.locator("#ltBody .pgGuias li")).toContainText("Volvió a la bodega sin registrar devolución");
  await page.locator("#ltActs button", { hasText: "Volver a Pagos" }).click();
  await expect(rev).toHaveAttribute("open", "");
  // Pagar: la confirmación recuerda lo que falta por resolver; la fila sigue abierta y pasa a «Pagados».
  await uno.locator("summary").click();
  let msg = ""; page.once("dialog", d => { msg = d.message(); d.accept(); });
  await uno.locator("button", { hasText: "Marcar pagado $19.200" }).click();
  expect(msg).toContain("⚠ Sin resolver: 2 en ruta sin liquidar; 1 volvió"); expect(msg).toContain("1 sin operador reconocido");
  await expect(uno).toHaveAttribute("open", ""); await expect(uno.locator("summary")).toContainText("✓ pagado");
  await expect(page.locator("#pgEst button")).toHaveText(["Todos (22)", "Por pagar (21)", "Pagados (1)", "Sin movimiento (3)"]);
  await page.locator('#pgEst button[data-est=pag]').click(); await expect(cards).toHaveCount(1);
  // El filtro es de la lista: los totales siguen siendo de todos.
  await expect(page.locator("#pgTot .kpi").first()).toContainText(String(antes.reduce((a, x) => a + x[0], 0)));
  await page.locator('#pgEst button[data-est=sin]').click(); await expect(cards).toHaveCount(3);
  await page.locator('#pgEst button[data-est=""]').click();
  // Volver de la liquidación deja a la vista al mismo repartidor.
  const u = page.locator('.pgCard[data-rid="rt20"]');
  await u.locator("summary").click(); await u.locator("button", { hasText: "Liquidación" }).click();
  await page.locator("#ltActs button", { hasText: "Volver a Pagos" }).click();
  await expect(u.locator("summary")).toBeInViewport();
  // Un solo repartidor: abierto y sin filtro de estado.
  await page.locator("#pgRep").selectOption("rt25"); await expect(cards).toHaveCount(1); await expect(cards).toHaveAttribute("open", ""); await expect(page.locator("#pgEst")).toHaveCount(0);
  // Nada de esto cambia los conteos.
  expect((await page.evaluate(q => [...REPS.keys()].map(r => { const s = resumenQuincena(r, q); return [s.n, s.valor]; }), Q))).toEqual(antes.map(x => x.slice(0, 2)));
  expect(errs).toEqual([]);
});

test("solo el administrador marca y deshace pagos: usuario del celular y cuenta de la nube", async ({ browser }) => {
  const sb = crearSupabase(), nube = agregarBodega(sb), B = sb.db.bod;
  sb.db.users.push({ id: "u-luis", email: "luis@equipo.co", pass: "Clave-Luis-1" });
  sb.db.miembros.push({ user_id: "u-luis", nombre: "Luis", admin: false });
  B.miembros.push({ user_id: "u-luis", nombre: "Luis", rol: "bodega" });
  B.cel.set("d2", { cuenta: "Bodega", ver: "3.26", rech: 0, sinc_min: 0, err: "", dev: "d2", usuario: "Beto", equipo: "Celular", pend: 45, vieja_min: 20, visto: Date.now() });
  const abrir = async (nombre, email, pass) => {
    const ctx = await browser.newContext({ ...devices["Pixel 7"], baseURL: "http://localhost:8790", timezoneId: "America/Bogota" });
    await nube.instalar(ctx); const page = await ctx.newPage(), errs = A.vigilarErrores(page);
    await A.entrar(page, nombre, A.PIN, true); await A.menu(page, "btnTeam");
    await page.fill("#tmEmail", email); await page.fill("#tmPass", pass); await page.click("#tmConnect"); await expect(page.locator("#tmOn")).toBeVisible();
    await page.locator("#dlgTeam .dlgHead button[type=submit]").click();
    return { page, errs };
  };
  const ver = async p => { await A.menu(p, "btnPagos"); await p.locator("#pgQ").selectOption(await p.evaluate(() => quincenaDe(new Date().toISOString()))); };
  const c = await abrir("Camilo", "camilo@equipo.co", "Clave-Camilo-1");
  await A.agregarRep(c.page, "Jairo");
  await c.page.evaluate(async () => { const rid = repsActivos()[0].rid, g = "2615444602410001"; registrar("RECIBIDO", g, {emp: "Xcargo"}); registrar("ASIGNADO", g, {rid}); registrar("ENTREGADO", g, {rid}); await syncNow(false); });
  await ver(c.page);
  // El administrador ve los celulares con lecturas sin subir y puede pagar.
  await c.page.locator("#pgRev summary").click();
  await expect(c.page.locator("#pgRev li[data-k=cels]")).toContainText("Beto: 45 sin subir");
  c.page.once("dialog", d => d.accept()); await c.page.locator("button[data-a=pagar]").click();
  await expect(c.page.locator("button[data-a=deshacer]")).toBeVisible();
  await c.page.evaluate(() => syncNow(false));
  // Luis es el primer usuario de su celular (administrador local), pero su cuenta de la nube no lo es.
  const l = await abrir("Luis", "luis@equipo.co", "Clave-Luis-1");
  await l.page.evaluate(() => syncNow(false)); await ver(l.page);
  await expect(l.page.locator(".pgCard")).toContainText("Pagado: 1 = $1.600");
  await expect(l.page.locator("#pgNoPaga")).toContainText("conectado con la cuenta de Luis, que no es de administrador");
  await expect(l.page.locator("button[data-a=pagar],button[data-a=deshacer]")).toHaveCount(0);
  await expect(l.page.locator("button[data-a=liq]")).toBeVisible();
  const n = await l.page.evaluate(() => { const rid = [...REPS.keys()][0]; accionPago("deshacer", rid); accionPago("pagar", rid); return PAGOS.length; });
  expect(n).toBe(1);
  // Sin nube manda el usuario del celular.
  expect(await l.page.evaluate(() => { const s = sync; sync = {}; const a = motivoNoPaga(); USER.admin = false; const b = motivoNoPaga(); USER.admin = true; sync = s; return [a, b]; })).toEqual(["", "Solo el administrador marca o deshace pagos."]);
  expect(c.errs).toEqual([]); expect(l.errs).toEqual([]);
});
