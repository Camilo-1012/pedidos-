// v3.17: «Celulares del equipo»: cada equipo reporta su sincronización (también cuando falla) y el administrador ve
// quién no está al día, con aviso en la cabecera. Quien no es administrador no ve la lista.
const { test, expect, devices } = require("@playwright/test");
const A = require("./ayuda");
const { crearSupabase } = require("../supabase-falso");
const { agregarBodega } = require("./supabase-bodega");
const DIR = process.env.CAPTURAS_DIR, FOTOS = !!(process.env.CAPTURAS && DIR);

function nubeConLuis(){
  const sb = crearSupabase(), nube = agregarBodega(sb), B = sb.db.bod;
  sb.db.users.push({ id: "u-luis", email: "luis@equipo.co", pass: "Clave-Luis-1" });
  sb.db.miembros.push({ user_id: "u-luis", nombre: "Luis", admin: false });
  B.miembros.push({ user_id: "u-luis", nombre: "Luis", rol: "bodega" });
  return { nube, B };
}
async function abrir(browser, nube, nombre, email, pass, extra = {}){
  const ctx = await browser.newContext({ ...devices["Pixel 7"], baseURL: "http://localhost:8790", timezoneId: "America/Bogota", ...extra });
  await nube.instalar(ctx);
  const page = await ctx.newPage(), errs = A.vigilarErrores(page);
  await A.entrar(page, nombre, A.PIN, true);
  await A.menu(page, "btnTeam");
  await page.fill("#tmEmail", email); await page.fill("#tmPass", pass); await page.click("#tmConnect");
  await expect(page.locator("#tmOn")).toBeVisible();
  return { ctx, page, errs };
}
const cerrar = p => p.locator("#dlgTeam .dlgHead button[type=submit]").click();
const camilo = (b, n, x) => abrir(b, n, "Camilo", "camilo@equipo.co", "Clave-Camilo-1", x);
const luis = (b, n, x) => abrir(b, n, "Luis", "luis@equipo.co", "Clave-Luis-1", x);

test("el administrador ve al celular atascado, aunque sus lecturas no suban, y cuando se pone al día", async ({ browser }) => {
  test.setTimeout(120000);
  const { nube, B } = nubeConLuis();
  const l = await luis(browser, nube);
  await expect(l.page.locator("#tmCels")).toBeHidden();                 // no es administrador
  await expect.poll(() => B.cel.size).toBe(1);
  await cerrar(l.page);
  // Las lecturas de Luis no pasan (error del servidor), pero su reporte sí.
  await l.ctx.route("**/rest/v1/bodega_eventos?on_conflict=id", r => r.fulfill({ status: 500, contentType: "application/json", body: '{"message":"falla"}' }));
  await l.page.evaluate(async () => { const at = new Date(Date.now() - 25 * 60000).toISOString();
    for(let i = 0; i < 3; i++){ const e = registrar("RECIBIDO", "261544460248519" + i, {emp: "Xcargo"}); e.at = at; } await syncNow(false); });
  await expect.poll(() => [...B.cel.values()][0].pend).toBe(3);

  const c = await camilo(browser, nube);
  await c.page.evaluate(() => leerCelulares(true));
  const fila = c.page.locator("#celLista li", { hasText: "Luis" });
  await expect(fila).toHaveClass(/cel-mal/);
  await expect(fila).toContainText("No está sincronizando");
  await expect(fila).toContainText("3 lectura(s) sin subir, la más vieja hace 25 min");
  await expect(fila).toContainText("Sincronizar ahora");
  await expect(c.page.locator("#celLista li", { hasText: "este equipo" })).toHaveClass(/cel-ok/);
  await cerrar(c.page);
  await expect(c.page.locator("#celAviso")).toHaveText("⚠ Luis: no está sincronizando · 3 sin subir · Ver");
  // Se arregla: sube todo, el aviso se quita.
  await l.ctx.unroute("**/rest/v1/bodega_eventos?on_conflict=id");
  await l.page.evaluate(() => syncNow(false));
  await expect.poll(() => [...B.cel.values()].find(x => x.usuario === "Luis").pend).toBe(0);
  await c.page.click("#celAviso"); await expect(c.page.locator("#dlgTeam")).toBeVisible();
  await c.page.click("#celVer");
  await expect(fila).toHaveClass(/cel-ok/);
  await expect(c.page.locator("#celAviso")).toBeHidden();
  // Sin guías en lo reportado y sin reportar de más (máximo uno por minuto si nada cambia).
  expect(JSON.stringify([...B.cel.values()])).not.toContain("2615444602");
  const n = B.reportes; await l.page.evaluate(async () => { await syncNow(false); await syncNow(false); await syncNow(false); }); await l.page.waitForTimeout(300);
  expect(B.reportes).toBe(n);
  expect(l.errs).toEqual([]); expect(c.errs).toEqual([]);
});

test("estados: callado, callado con pendientes, versión anterior, rechazadas, otra versión", async ({ browser }) => {
  const { nube, B } = nubeConLuis();
  const hace = m => Date.now() - m * 60000, base = { cuenta: "Bodega", ver: "3.17", pend: 0, rech: 0, vieja_min: null, sinc_min: 0, err: "" };
  B.cel.set("d1", { ...base, dev: "d1", usuario: "Ana", equipo: "Celular · SM-A155M", visto: hace(40) });
  B.cel.set("d2", { ...base, dev: "d2", usuario: "Beto", equipo: "Celular · moto g54", pend: 45, vieja_min: 2, visto: hace(95) });
  B.cel.set("d3", { ...base, dev: "d3", usuario: "Caro", equipo: "Tableta", rech: 4, visto: hace(1) });
  B.cel.set("d4", { ...base, dev: "d4", usuario: "Dani", equipo: "Computador · Windows", ver: "3.16", pend: 2, vieja_min: 0, visto: hace(0) });
  B.eventos.push({ id: "00000000-0000-4000-8000-000000000001", seq: ++B.seq, tipo: "RECIBIDO", guia: "2615444602485191", d: { emp: "Xcargo" }, at: new Date(hace(30)).toISOString(), srv_at: new Date(hace(30)).toISOString(), por: "Eli", dev: "d5" },
    { id: "00000000-0000-4000-8000-000000000002", seq: ++B.seq, tipo: "RECIBIDO", guia: "2615444602485192", d: { emp: "Xcargo" }, at: new Date(hace(30)).toISOString(), srv_at: new Date(hace(30)).toISOString(), por: "Repartidor", dev: "ruta-abc" });
  const c = await camilo(browser, nube), li = d => c.page.locator(`#celLista li[data-dev=${d}]`);
  await expect(li("d1")).toContainText("Sin reportar"); await expect(li("d1")).toHaveClass(/cel-calla/);
  await expect(li("d2")).toContainText("45 lectura(s) sin subir, la más vieja hace 1 h (último dato conocido)");
  await expect(li("d2")).toContainText("No liquides con otro equipo antes");
  await expect(li("d3")).toContainText("Lecturas rechazadas");
  await expect(li("d4")).toHaveClass(/cel-pend/); await expect(li("d4")).toContainText("v3.16 (distinta a la de aquí)");
  await expect(li("d5")).toContainText("Sin actualizar");
  await expect(li("ruta-abc")).toHaveCount(0);
  await expect(c.page.locator("#celLista li").first()).toHaveClass(/cel-mal/);
  await cerrar(c.page);
  await expect(c.page.locator("#celAviso")).toContainText("y 1 equipo(s) más");
  expect(await c.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if(FOTOS) for(const [n, w, h, o] of [["cel", 412, 915, "light"], ["cel-oscuro", 412, 915, "dark"], ["pc", 1366, 768, "light"]]){
    await c.page.setViewportSize({ width: w, height: h }); await c.page.emulateMedia({ colorScheme: o });
    await c.page.evaluate(() => scrollTo(0, 0)); await c.page.screenshot({ path: `${DIR}/${n}-aviso.png` });
    await c.page.click("#celAviso"); await expect(li("d2")).toBeVisible(); await c.page.waitForTimeout(300); await c.page.screenshot({ path: `${DIR}/${n}-equipo.png` }); await cerrar(c.page);
  }
  expect(c.errs).toEqual([]);
});

test("sin correr celulares.sql: la sincronización sigue igual y lo dice solo al administrador", async ({ browser }) => {
  const { nube, B } = nubeConLuis(); B.sinCel = true;
  const c = await camilo(browser, nube);
  await expect(c.page.locator("#celNota")).toContainText("correr supabase/celulares.sql");
  await c.page.evaluate(async () => { registrar("RECIBIDO", "2615444602485191", {emp: "Xcargo"}); await syncNow(false); });
  await expect.poll(() => B.eventos.filter(e => e.tipo === "RECIBIDO").length).toBe(1);
  expect(await c.page.evaluate(() => sync.err)).toBe("");
  await expect(c.page.locator("#celAviso")).toBeHidden();
  expect(c.errs).toEqual([]);
});
