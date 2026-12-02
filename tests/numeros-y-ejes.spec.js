// v2.86
// A) Con la ruta en curso (2.ª salida), «Ordenar ruta» deja las pendientes numeradas seguidas en el orden nuevo
//    (antes quedaban con el número de llegada: 50, 60, 40…). Lo automático no toca números.
// B) Los entregados de otro día no cuentan como ruta en curso: la jornada de hoy arranca en 1, 2, 3…
// C) «Por direcciones»: qué va primero y el sentido de cada eje por separado (sin alternar como el zigzag).
const { test, expect } = require("@playwright/test");
const { entrar, cargar, vigilarErrores, sinInternetExterno } = require("./ayuda");

const listo = page => expect.poll(() => page.evaluate(() => !optimizing)).toBe(true);
const numsLista = page => page.$$eval("#list li.stop .num", e => e.map(x => x.firstChild.textContent));
const orden = page => page.evaluate(() => state.stops.filter(s => s.status !== "done").map(s => s.label));

test("2.ª salida: los paquetes nuevos quedan 4, 5, 6… en el orden de la ruta al tocar «Ordenar ruta»", async ({ page }) => {
  const errs = vigilarErrores(page);
  await sinInternetExterno(page);
  await entrar(page);
  await cargar(page, [{ addr: "Calle 139 # 112-15" }, { addr: "Calle 145 # 106-20" }, { addr: "Carrera 110 # 150-20" }]);
  await page.evaluate(() => { state.autoWaze = false; save(); });
  await page.click("#btnSort"); await listo(page);
  for (let i = 0; i < 3; i++) await page.click("#list li.stop >> nth=0 >> button[data-act=done]");
  expect(await numsLista(page)).toEqual([]);
  // Llega la 2.ª salida, en desorden (como la manda la bodega): cada una toma el número siguiente al llegar
  const segunda = ["Calle 153 # 115-40", "Calle 132 # 105-10", "Calle 146 # 106-60", "Calle 133 # 105-40", "Calle 150 # 112-10"];
  for (const a of segunda) await page.evaluate(x => { state.stops.unshift(mkStop({ addr: x })); save(); render(); return optimize(true, { estable: true }); }, a);
  await listo(page);
  const llegada = await numsLista(page);
  expect(llegada.slice().sort()).toEqual(["4", "5", "6", "7", "8"]);
  expect(llegada).not.toEqual(["4", "5", "6", "7", "8"]);   // el problema: números en orden de llegada, no de ruta
  // «Ordenar ruta»: avisa y numera seguido; los entregados no cambian
  await page.click("#btnSort");
  await expect(page.locator("#dlgConfirm")).toBeVisible();
  await expect(page.locator("#cfMsg")).toContainText("los entregados no cambian");
  await page.click("#frmConfirm button[type=submit]");
  await listo(page);
  expect(await numsLista(page)).toEqual(["4", "5", "6", "7", "8"]);
  expect(await page.evaluate(() => state.stops.filter(s => s.status === "done").map(s => s.num).sort())).toEqual([1, 2, 3]);
  await expect(page.locator("#toast")).toContainText("numeradas en el orden nuevo: 4 a 8");
  // Lo automático (otro pedido) no renumera: el nuevo toma el 9 y las demás quedan igual
  const antes = await page.evaluate(() => state.stops.filter(s => s.status !== "done").map(s => s.addr + "=" + s.num));
  await page.evaluate(() => { state.stops.push(mkStop({ addr: "Calle 140 # 110-20" })); save(); render(); return optimize(true, { estable: true }); });
  const despues = await page.evaluate(() => state.stops.filter(s => s.status !== "done").map(s => s.addr + "=" + s.num));
  expect(despues.filter(x => !x.startsWith("Calle 140"))).toEqual(antes);
  expect(despues.find(x => x.startsWith("Calle 140"))).toBe("Calle 140 # 110-20=9");
  // Cambiar cómo se ordena (por direcciones) también deja los números seguidos
  await page.click("label[for=ordDir]"); await listo(page);
  expect(await numsLista(page)).toEqual(["4", "5", "6", "7", "8", "9"]);
  expect(errs).toEqual([]);
});

test("entregados de otro día: la jornada de hoy arranca en 1, 2, 3 y sus números viejos no estorban", async ({ page }) => {
  await sinInternetExterno(page);
  await entrar(page);
  await page.evaluate(() => {
    const ayer = Date.now() - 26 * 3600 * 1000;
    const viejos = ["Calle 141 # 104-10", "Calle 142 # 104-20"].map((a, i) => Object.assign(mkStop({ addr: a }), { status: "done", doneAt: ayer + i, num: 40 + i }));
    const hoy = ["Calle 153 # 115-40", "Calle 132 # 105-10", "Calle 146 # 106-60"].map((a, i) => Object.assign(mkStop({ addr: a }), { num: [50, 60, 45][i] }));
    state.stops = [...hoy, ...viejos]; state.autoWaze = false; save(); render();
  });
  expect(await page.evaluate(() => rutaEnCurso())).toBe(false);
  expect(await numsLista(page)).toEqual(["1", "2", "3"]);
  // Primera entrega de hoy: desde ahí los números quedan fijos y el siguiente pedido es el 4 (no el 42)
  await page.click("#list li.stop >> nth=0 >> button[data-act=done]");
  expect(await page.evaluate(() => rutaEnCurso())).toBe(true);
  await page.evaluate(() => { state.stops.push(mkStop({ addr: "Calle 140 # 110-20" })); save(); render(); return optimize(true, { estable: true }); });
  expect((await numsLista(page)).slice().sort()).toEqual(["2", "3", "4"]);
  expect(await page.evaluate(() => state.stops.filter(s => s.status === "done").map(s => s.num).sort())).toEqual([1, 40, 41]);
});

const EJES = [
  { addr: "Carrera 91 # 147-20" }, { addr: "Carrera 104 # 132-40" }, { addr: "Carrera 100 # 140-15" },
  { addr: "Carrera 91 # 138-10" }, { addr: "Carrera 104 # 152-10" }, { addr: "Carrera 100 # 152-30" }
];

test("por direcciones: qué va primero y sentido de cada eje por separado", async ({ page }) => {
  const errs = vigilarErrores(page);
  await sinInternetExterno(page);
  await entrar(page); await cargar(page, EJES);
  await page.evaluate(() => { state.autoWaze = false; save(); render(); });
  await page.click("label[for=ordDir]"); await listo(page);
  // Por defecto (sin haber elegido nada): carreras y calles de mayor a menor, como antes
  await expect(page.locator("#ordKrDesc")).toBeChecked();
  await expect(page.locator("#ordClDesc")).toBeChecked();
  await expect(page.locator("#ordKrTit")).toHaveText("1.º Carreras");
  // 1.º carreras de menor a mayor; en cada carrera, las calles de mayor a menor
  await page.click("label[for=ordKrAsc]"); await listo(page);
  expect(await orden(page)).toEqual([
    "Carrera 91 # 147-20", "Carrera 91 # 138-10",
    "Carrera 100 # 152-30", "Carrera 100 # 140-15",
    "Carrera 104 # 152-10", "Carrera 104 # 132-40"
  ]);
  await expect(page.locator("#routeInfo")).toContainText("carreras de menor a mayor y, en cada carrera, las calles de mayor a menor");
  expect(await numsLista(page)).toEqual(["1", "2", "3", "4", "5", "6"]);
  // 1.º calles de mayor a menor; en cada calle, las carreras de menor a mayor (el sentido de cada eje se conserva)
  await page.click("label[for=ordPrimCl]"); await listo(page);
  expect(await orden(page)).toEqual([
    "Carrera 100 # 152-30", "Carrera 104 # 152-10", "Carrera 91 # 147-20",
    "Carrera 100 # 140-15", "Carrera 91 # 138-10", "Carrera 104 # 132-40"
  ]);
  await expect(page.locator("#routeInfo")).toContainText("calles de mayor a menor y, en cada calle, las carreras de menor a mayor");
  await expect(page.locator("#ordClTit")).toHaveText("1.º Calles");
  await expect(page.locator("#ordKrTit")).toHaveText("2.º En cada calle, las carreras");
  const arriba = await page.evaluate(() => document.getElementById("ordEjeCl").getBoundingClientRect().top < document.getElementById("ordEjeKr").getBoundingClientRect().top);
  expect(arriba).toBe(true);   // el eje que va primero se ve arriba
  // Calles de menor a mayor (carreras siguen de menor a mayor)
  await page.click("label[for=ordClAsc]"); await listo(page);
  expect((await orden(page))[0]).toBe("Carrera 104 # 132-40");
  expect(await page.evaluate(() => [state.ordenAscKr, state.ordenAscCl])).toEqual([true, true]);
  // Las opciones son de este celular y quedan guardadas al volver a abrir
  await page.reload(); await page.waitForFunction(() => typeof state !== "undefined" && !!document.getElementById("ordKrAsc"));
  expect(await page.evaluate(() => [state.ordenPrimero, state.ordenAscKr, state.ordenAscCl])).toEqual(["calles", true, true]);
  expect(errs).toEqual([]);
});

test("por direcciones: la casilla anterior «De menor a mayor» se pasa sola a los dos ejes", async ({ page }) => {
  await sinInternetExterno(page);
  await entrar(page); await cargar(page, EJES);
  await page.evaluate(() => { state.ordenModo = "direcciones"; state.ordenAsc = true; delete state.ordenAscKr; delete state.ordenAscCl; save(); render(); return optimize(true); });
  await listo(page);
  await expect(page.locator("#ordKrAsc")).toBeChecked();
  await expect(page.locator("#ordClAsc")).toBeChecked();
  expect((await orden(page))[0]).toBe("Carrera 91 # 138-10");
  // Cambiar solo las calles no cambia las carreras
  await page.click("label[for=ordClDesc]"); await listo(page);
  expect(await page.evaluate(() => [state.ordenAscKr, state.ordenAscCl])).toEqual([true, false]);
  expect((await orden(page)).slice(0, 2)).toEqual(["Carrera 91 # 147-20", "Carrera 91 # 138-10"]);
});
