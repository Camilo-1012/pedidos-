// Capturas de v3.02 («sin escanear» y devoluciones no descargadas) para revisar antes de publicar. Solo con CAPTURAS=1;
// no corren en GitHub Actions. CAPTURAS_BASE=http://localhost:8791 sirve otra versión (p. ej. main) para el «antes».
// CAPTURAS_PREF cambia el prefijo de los archivos y CAPTURAS_DIR la carpeta (fuera de test-results/).
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");
const DIR = process.env.CAPTURAS_DIR || "capturas-v302";
const PREF = process.env.CAPTURAS_PREF || "despues";
test.skip(!process.env.CAPTURAS, "solo con CAPTURAS=1");
test.use({ timezoneId: "America/Bogota" });

async function base(page){
  if(process.env.CAPTURAS_BASE) await page.context().route(/^http:\/\/localhost:8790\//, r => r.continue({ url: r.request().url().replace("http://localhost:8790", process.env.CAPTURAS_BASE) }));
}
async function preparar(page){
  await A.entrar(page);
  for(const n of ["Angie Orozco", "Jairo Cárdenas", "Leydi Moral", "John Silva"]) await A.agregarRep(page, n);
  await A.nuevoLote(page, "Xcargo", "Daniel");
  await page.evaluate(() => {
    const zs = [["Alcaparros", 132, 139], ["Berlin", 140, 149], ["Corinto", 150, 160]];
    zs.forEach(([n, a, b], i) => registrar("ZONA", null, {zid: "z" + i, nombre: n, color: COLORES_ZONA[i % COLORES_ZONA.length][0], cl: [a, b], kr: [100, 150], activa: true}));
    const lid = prefs.lote, rid = n => repsActivos().find(r => r.nombre === n).rid;
    // 24 del listado importado (nadie los escaneó) y 6 escaneados.
    for(let i = 0; i < 30; i++){
      const g = String(2690000000000000 + i * 7919);
      registrar("ESPERADO", g, {lid, emp: "Xcargo"});
      registrar("RECIBIDO", g, i < 24 ? {lid, emp: "Xcargo", al_importar: true} : {lid, emp: "Xcargo"});
      registrar("UBICACION", g, {cl: 132 + (i % 28), kr: 110 + (i % 30)});
    }
    // Devoluciones que no se descargaron: cerradas como entregadas y vuelven a aparecer.
    for(let i = 0; i < 3; i++){
      const g = String(2650000000000000 + i * 104729);
      registrar("RECIBIDO", g, {lid, emp: "Xcargo"}); registrar("ASIGNADO", g, {rid: rid("Angie Orozco")}); registrar("ENTREGADO", g, {rid: rid("Angie Orozco")});
      if(typeof registrarNoDescargada === "function") registrarNoDescargada(paq(g)); else registrar("RECIBIDO", g, {lid, emp: "Xcargo"});
    }
    prefs.ctrlAbierto = true; prefs.desZonasAbierto = true; savePrefs();
    pintarTodo();
  });
}
for(const [nombre, vp, oscuro] of [["celular", { width: 412, height: 915 }, false], ["celular-oscuro", { width: 412, height: 915 }, true], ["pc", { width: 1366, height: 900 }, false]]){
  test(`capturas ${nombre}`, async ({ page }) => {
    await page.setViewportSize(vp);
    if(oscuro) await page.emulateMedia({ colorScheme: "dark" });
    await base(page);
    await preparar(page);
    await page.click('nav.tabs button[data-v="vRecibir"]');
    await page.screenshot({ path: `${DIR}/${PREF}-${nombre}-1-recibir.png`, fullPage: true });
    await page.click("#stBodegaBox");
    await expect(page.locator("#dlgLista")).toBeVisible();
    await page.screenshot({ path: `${DIR}/${PREF}-${nombre}-2-lista-en-bodega.png` });
    await page.keyboard.press("Escape");
    await page.click('nav.tabs button[data-v="vDespachar"]');
    await A.elegirRep(page, "desReps", "Jairo Cárdenas");
    await page.screenshot({ path: `${DIR}/${PREF}-${nombre}-3-despachar.png`, fullPage: true });
    await page.click('nav.tabs button[data-v="vDevolver"]');
    await A.elegirRep(page, "devReps", "Angie Orozco");
    await page.screenshot({ path: `${DIR}/${PREF}-${nombre}-4-devolver.png`, fullPage: true });
  });
}
test("capturas pagos (pagado de más)", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-09T15:00:00-05:00"));
  await page.setViewportSize({ width: 412, height: 915 });
  await base(page);
  await A.entrar(page);
  for(const n of ["Angie Orozco", "Leydi Moral"]) await A.agregarRep(page, n);
  await page.evaluate(() => {
    const a = repsActivos().find(r => r.nombre === "Angie Orozco").rid, l = repsActivos().find(r => r.nombre === "Leydi Moral").rid;
    const t = k => new Date(Date.now() - 20 * 864e5 + k * 1000).toISOString(), evs = [];
    for(let i = 0; i < 40; i++){ const g = String(2640000000000000 + i * 31); evs.push({id: "r" + i, at: t(i * 3), tipo: "RECIBIDO", guia: g, d: {emp: "Xcargo"}, por: "Luis", dev: "x"}, {id: "a" + i, at: t(i * 3 + 1), tipo: "ASIGNADO", guia: g, d: {rid: a}, por: "Luis", dev: "x"}, {id: "e" + i, at: t(i * 3 + 2), tipo: "ENTREGADO", guia: g, d: {rid: a}, por: "Luis", dev: "x"}); }
    evs.push({id: "p", at: t(500), tipo: "PAGO", guia: null, d: {rid: a, q: quincenaDe(t(0)), n: 40, valor: 64000, tarifa: 1600}, por: "Camilo", dev: "x"});
    aplicarRemotos(evs);
    for(let i = 0; i < 3; i++){ const g = String(2640000000000000 + i * 31); if(typeof registrarNoDescargada === "function") registrarNoDescargada(paq(g)); registrar("ASIGNADO", g, {rid: l}); registrar("ENTREGADO", g, {rid: l}); }
    for(let i = 0; i < 10; i++){ const g = String(2641000000000000 + i * 31); registrar("RECIBIDO", g, {emp: "Xcargo"}); registrar("ASIGNADO", g, {rid: a}); registrar("ENTREGADO", g, {rid: a}); }
  });
  await A.menu(page, "btnPagos");
  const qAnt = await page.evaluate(() => quincenaDe(new Date(Date.now() - 20 * 864e5).toISOString()));
  await page.selectOption("#pgQ", qAnt);
  await page.locator("#dlgLista").screenshot({ path: `${DIR}/${PREF}-pagos-1-quincena-pagada.png` });
  await page.selectOption("#pgQ", await page.evaluate(() => quincenaDe(new Date().toISOString())));
  await page.locator("#dlgLista").screenshot({ path: `${DIR}/${PREF}-pagos-2-quincena-actual.png` });
});
