// Ordenar «Por direcciones»: carreras de mayor a menor y, en cada carrera, las calles de mayor a menor (o al revés).
const { test, expect } = require("@playwright/test");
const { entrar, cargar, vigilarErrores, sinInternetExterno } = require("./ayuda");

const PARADAS = [
  { addr: "Calle 144 # 136A-45" }, { addr: "Carrera 141A # 144-58" }, { addr: "Carrera 141 Bis B # 143B-66" },
  { addr: "Carrera 141A Bis C # 143B-14" }, { addr: "Calle 139 # 112-15" }, { addr: "Carrera 145 # 139-10" },
  { addr: "Calle 145 # 106-20" }
];
const orden = page => page.evaluate(() => state.stops.filter(s => s.status !== "done").map(s => s.label));
const listo = page => expect.poll(() => page.evaluate(() => !optimizing)).toBe(true);

test("por direcciones: carreras y calles de mayor a menor, al revés, y calles primero", async ({ page }) => {
  const errs = vigilarErrores(page);
  await sinInternetExterno(page);
  await entrar(page); await cargar(page, PARADAS);
  await page.evaluate(() => { state.autoWaze = false; save(); render(); });
  await expect(page.locator("#ordAuto")).toBeChecked();
  await expect(page.locator("#ordDirBox")).toBeHidden();
  await page.click("label[for=ordDir]"); await listo(page);
  await expect(page.locator("#ordDirBox")).toBeVisible();
  // Carreras de mayor a menor; en la misma carrera (141, 141A, 141 Bis…), las calles de mayor a menor
  expect(await orden(page)).toEqual([
    "Carrera 145 # 139-10",
    "Carrera 141A # 144-58", "Carrera 141 Bis B # 143B-66", "Carrera 141A Bis C # 143B-14",
    "Calle 144 # 136A-45", "Calle 139 # 112-15", "Calle 145 # 106-20"
  ]);
  await expect(page.locator("#routeInfo")).toContainText("Por direcciones: carreras de mayor a menor");
  expect(await page.$$eval("#list li.stop .num", e => e.map(x => x.firstChild.textContent))).toEqual(["1", "2", "3", "4", "5", "6", "7"]);
  // De menor a mayor
  await page.click("label[for=ordKrAsc]"); await page.click("label[for=ordClAsc]"); await listo(page);
  expect((await orden(page))[0]).toBe("Calle 145 # 106-20");
  // Calles primero (de menor a mayor): Calle 139 … Calle 145
  await page.click("label[for=ordPrimCl]"); await listo(page);
  const o = await orden(page);
  expect(o[0]).toBe("Calle 139 # 112-15");
  expect(o.slice(-2)).toEqual(["Carrera 141A # 144-58", "Calle 145 # 106-20"]);   // la 144-58 está a la altura de la calle 144
  // Un pedido nuevo entra en su lugar sin mover las demás; un «No estaba» va al final
  await page.click("label[for=ordKrDesc]"); await page.click("label[for=ordClDesc]"); await page.click("label[for=ordPrimKr]"); await listo(page);
  await page.evaluate(() => { state.stops.push(mkStop({ addr: "Carrera 143 # 140-20" })); save(); render(); return optimize(true, { estable: true }); });
  expect((await orden(page)).slice(0, 3)).toEqual(["Carrera 145 # 139-10", "Carrera 143 # 140-20", "Carrera 141A # 144-58"]);
  await page.evaluate(() => toggleFail(state.stops[0]));
  await listo(page);
  expect((await orden(page)).pop()).toBe("Carrera 145 # 139-10");
  // Volver al automático (mapa)
  await page.click("label[for=ordAuto]"); await listo(page);
  await expect(page.locator("#ordDirBox")).toBeHidden();
  expect(await page.evaluate(() => state.ordenModo)).toBe("auto");
  expect(errs).toEqual([]);
});

test("por direcciones, ambas (zigzag): carreras de mayor a menor y calles bajando y subiendo sin devolverse", async ({ page }) => {
  await sinInternetExterno(page);
  await entrar(page);
  await cargar(page, [
    { addr: "Carrera 141 # 152-10" }, { addr: "Calle 138 # 136-50" }, { addr: "Carrera 145 # 139-10" },
    { addr: "Calle 146 # 136-20" }, { addr: "Carrera 141 # 140-30" }, { addr: "Carrera 145 # 150-20" }
  ]);
  await page.click("label[for=ordDir]"); await listo(page);
  await page.click("label[for=ordPrimAm]"); await listo(page);
  expect(await orden(page)).toEqual([
    "Carrera 145 # 150-20", "Carrera 145 # 139-10",      // baja por la 145
    "Carrera 141 # 140-30", "Carrera 141 # 152-10",      // sube por la 141 (empieza cerca de donde quedó)
    "Calle 146 # 136-20", "Calle 138 # 136-50"           // baja por la 136
  ]);
  await expect(page.locator("#routeInfo")).toContainText("zigzag");
  // Es más corto que ordenar todas las carreras siempre de mayor a menor
  const km = () => page.evaluate(() => pathLen(currentOrigin(), state.stops.filter(s => s.status !== "done"), false));
  const zig = await km();
  await page.click("label[for=ordPrimKr]"); await listo(page);
  expect(zig).toBeLessThan(await km());
  // Un pedido nuevo entra junto a su carrera
  await page.click("label[for=ordPrimAm]"); await listo(page);
  await page.evaluate(() => { state.stops.push(mkStop({ addr: "Carrera 141 # 146-15" })); save(); render(); return optimize(true, { estable: true }); });
  expect((await orden(page)).slice(2, 5)).toEqual(["Carrera 141 # 140-30", "Carrera 141 # 146-15", "Carrera 141 # 152-10"]);
});

// v2.68: las letras van en orden de abecedario aunque la placa sea grande (antes 130D-80 quedaba después de 130F-04,
// porque la placa sumaba hasta +0,99 y cada letra solo +0,15).
test("por direcciones: letras en orden (130 < 130 Bis < 130A … < 130F < 130G < 131) sin importar la placa", async ({ page }) => {
  const errs = vigilarErrores(page);
  await sinInternetExterno(page);
  await entrar(page);
  const DIRS = ["Carrera 124 Bis # 130D-80", "Carrera 124 Bis # 130F-04", "Carrera 124 Bis # 130-90", "Carrera 124 Bis # 131-10",
    "Carrera 124 Bis # 130A-10", "Carrera 124 Bis # 130E-30", "Carrera 124 Bis # 130 Bis-95", "Carrera 124 Bis # 130G-02",
    "Carrera 124 Bis # 130A Bis B-05", "Carrera 124 Bis # 130B-01"];
  await cargar(page, DIRS.map(addr => ({ addr })));
  await page.click("label[for=ordDir]"); await listo(page);
  const esperado = ["Carrera 124 Bis # 131-10", "Carrera 124 Bis # 130G-02", "Carrera 124 Bis # 130F-04", "Carrera 124 Bis # 130E-30",
    "Carrera 124 Bis # 130D-80", "Carrera 124 Bis # 130B-01", "Carrera 124 Bis # 130A Bis B-05", "Carrera 124 Bis # 130A-10",
    "Carrera 124 Bis # 130 Bis-95", "Carrera 124 Bis # 130-90"];
  expect(await orden(page)).toEqual(esperado);                 // de mayor a menor
  await page.click("label[for=ordKrAsc]"); await page.click("label[for=ordClAsc]"); await listo(page);
  expect(await orden(page)).toEqual(esperado.slice().reverse()); // de menor a mayor
  // Zigzag: misma regla dentro de la carrera
  await page.click("label[for=ordPrimAm]"); await listo(page);
  const z = await orden(page);
  expect([esperado, esperado.slice().reverse()]).toContainEqual(z);
  // Calles primero: Calle 130F # 124-90 va después de Calle 130D # 124-10 (de mayor a menor: F antes que D) y la
  // carrera con letra y placa grande no pasa a la carrera siguiente.
  await cargar(page, [{ addr: "Calle 130D # 124-10" }, { addr: "Calle 130F # 124-90" }, { addr: "Calle 130F # 124F-80" }, { addr: "Calle 130F # 125-05" }]);
  await page.click("label[for=ordKrDesc]"); await page.click("label[for=ordClDesc]"); await page.click("label[for=ordPrimCl]"); await listo(page);
  expect(await orden(page)).toEqual(["Calle 130F # 125-05", "Calle 130F # 124F-80", "Calle 130F # 124-90", "Calle 130D # 124-10"]);
  expect(errs).toEqual([]);
});
