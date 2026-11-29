// v2.68 (opción B): en el automático, las paradas seguidas sobre la misma vía quedan en orden de letras y placa, en el
// sentido de avance. Antes, sin internet: 130D-80 > 131-10 > 130E-30 > 130F-04 > 130G-02 > 130-90 > 130B-01 > 130A-10.
const { test, expect } = require("@playwright/test");
const { entrar, cargar, vigilarErrores, sinInternetExterno } = require("./ayuda");

const KR = ["130D-80", "130F-04", "130-90", "131-10", "130A-10", "130E-30", "130G-02", "130B-01"].map(x => ({ addr: "Carrera 124 Bis # " + x }));
const BAJANDO = ["131-10", "130G-02", "130F-04", "130E-30", "130D-80", "130B-01", "130A-10", "130-90"];
const placas = page => page.evaluate(() => state.stops.filter(s => s.status === "pend").map(s => (s.label || s.addr).split("# ")[1]));
const ordenar = (page, start) => page.evaluate(st => { state.ordenModo = "auto"; state.realRoads = false; state.start = st; state.startAt = Date.now(); state.suggestedIds = null; save(); return optimize(true); }, start);

test("automático sin internet: una sola pasada por la carrera, bajando si se viene del norte y subiendo si del sur", async ({ page }) => {
  const errs = vigilarErrores(page);
  await sinInternetExterno(page);
  await entrar(page);
  await cargar(page, KR);
  await ordenar(page, "Carrera 124 Bis # 135-10");          // salida al norte
  expect(await placas(page)).toEqual(BAJANDO);
  await ordenar(page, "Carrera 124 Bis # 126-10");          // salida al sur
  expect(await placas(page)).toEqual(BAJANDO.slice().reverse());
  expect(errs).toEqual([]);
});

test("no junta tramos separados por otra vía, no reordena una ruta ya ordenada y conserva la misma dirección junta", async ({ page }) => {
  await sinInternetExterno(page);
  await entrar(page);
  await cargar(page, [...KR, { addr: "Carrera 124 Bis # 130D-80", name: "Otro pedido" }]);
  await ordenar(page, "Carrera 124 Bis # 135-10");
  const p = await placas(page);
  const i = p.indexOf("130D-80");
  expect(p[i + 1]).toBe("130D-80");                         // misma dirección seguida
  const sinRepetido = p.slice(); sinRepetido.splice(i + 1, 1);
  expect(sinRepetido).toEqual(BAJANDO);
  // Ruta ya ordenada: un pedido nuevo entra sin reordenar las demás (lo automático usa «estable»)
  const antes = await page.evaluate(() => state.stops.filter(s => s.status === "pend").map(s => s.id));
  await page.evaluate(() => { state.stops.push(mkStop({ addr: "Carrera 124 Bis # 130C-20" })); save(); return optimize(true, { estable: true }); });
  const despues = await page.evaluate(() => state.stops.filter(s => s.status === "pend").map(s => s.id));
  expect(despues.filter(id => antes.includes(id))).toEqual(antes);
  // viaDeParada: vías distintas (124 vs 124 Bis) son tramos distintos; «No estaba» va en su propio tramo
  const k = await page.evaluate(() => [viaDeParada({ addr: "Carrera 124 # 130-10", status: "pend" }).k, viaDeParada({ addr: "Carrera 124 Bis # 130-10", status: "pend" }).k, viaDeParada({ addr: "Carrera 124 Bis # 130-10", status: "fail" }).k]);
  expect(new Set(k).size).toBe(3);
});

test("protección: con tiempos reales (sentidos de las vías), si ordenar por letras alarga el tramo, se deja como estaba", async ({ page }) => {
  await sinInternetExterno(page);
  await entrar(page);
  const r = await page.evaluate(() => {
    const a = mkStop({ addr: "Carrera 124 Bis # 130A-10" }), b = mkStop({ addr: "Carrera 124 Bis # 130B-10" }), c = mkStop({ addr: "Carrera 124 Bis # 130C-10" });
    const o = { x: 124.08, y: 131 }, pts = [o, a, b, c];
    const correr = M => { MATRIX = M; IDX.clear(); pts.forEach((p, i) => IDX.set(p, i)); try { return letrasEnOrden(o, [c, a, b], false).map(s => s.addr.split("# ")[1]); } finally { MATRIX = null; IDX.clear(); } };
    // Vía de un solo sentido: c→a→b es barato; cualquier orden por letras (a,b,c o c,b,a) es carísimo.
    const unSentido = [[0, 900, 900, 60], [900, 0, 60, 900], [900, 900, 0, 900], [900, 60, 900, 0]];
    // Tiempos parejos: el orden por letras gana.
    const parejo = [[0, 300, 200, 100], [300, 0, 100, 200], [200, 100, 0, 100], [100, 200, 100, 0]];
    return { unSentido: correr(unSentido), parejo: correr(parejo) };
  });
  expect(r.unSentido).toEqual(["130C-10", "130A-10", "130B-10"]);   // se respeta el del optimizador
  expect(r.parejo).toEqual(["130C-10", "130B-10", "130A-10"]);      // bajando, una sola pasada
});

test("con «Terminar una zona antes de pasar a otra», no mezcla zonas al ordenar por letras", async ({ page }) => {
  await sinInternetExterno(page);
  await entrar(page);
  const r = await page.evaluate(() => {
    const st = (addr, zone) => Object.assign(mkStop({ addr }), { zone });
    const l = [st("Carrera 124 Bis # 130F-04", "18"), st("Carrera 124 Bis # 130B-10", "18"), st("Carrera 124 Bis # 130D-80", "49"), st("Carrera 124 Bis # 130E-10", "49")];
    state.byZone = true; const con = letrasEnOrden(null, l, false).map(s => s.zone);
    state.byZone = false; const sin = letrasEnOrden(null, l, false).map(s => s.zone);
    return { con, sin };
  });
  expect(r.con).toEqual(["18", "18", "49", "49"]);
  expect(r.sin).not.toEqual(["18", "18", "49", "49"]);   // sin la opción, sí ordena todo el tramo por letras
});
