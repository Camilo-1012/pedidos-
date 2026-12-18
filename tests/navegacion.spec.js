// v3.10: «Navegar con» Waze o Google Maps (por celular) y exportar la ruta para Routin (CSV sin datos del cliente).
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const { entrar, cargar, vigilarErrores } = require("./ayuda");

const PARADAS = [
  { addr: "Calle 145 # 103B-90", guia: "1111222233334444", qty: 2, phone: "3112223344", name: "Laura Gomez", unit: "Torre 2 apto 301", notes: "Portería, preguntar por Laura" },
  { addr: "Carrera 110 # 152-30", guia: "5555666677778888" },
  { addr: "Calle 139 # 112-15" }
];

test("Navegar con: Waze por defecto y Google Maps en tarjeta, barra, conducción, Entregado y Buscar", async ({ page }) => {
  const errs = vigilarErrores(page);
  await entrar(page);
  await cargar(page, PARADAS);
  await page.evaluate(() => { window._abiertos = []; window.openExternal = u => window._abiertos.push(u); });
  // Predeterminado: Waze (nada cambia para quien no toque la opción)
  await expect(page.locator("#btnNext")).toHaveText("Waze: siguiente");
  const primera = page.locator("#list li").first();
  await expect(primera.locator("a.waze")).toHaveAttribute("href", /waze\.com/);
  await expect(primera.locator("a[data-nav2]")).toHaveAttribute("href", /google\.com\/maps/);
  // Elegir Google Maps en Opciones de la ruta
  await page.evaluate(() => { $("routeOpts").open = true; });
  await page.click("label[for=navMaps]");
  expect(await page.evaluate(() => state.navApp)).toBe("maps");
  await expect(page.locator("#optsSum")).not.toContainText("Waze");
  await expect(page.locator("#autoNavNom")).toHaveText("Google Maps");
  await expect(page.locator("#btnNext")).toHaveText("Maps: siguiente");
  await expect(primera.locator("a.waze")).toHaveText("Maps");
  const href = await primera.locator("a.waze").getAttribute("href");
  expect(href).toContain("google.com/maps/dir/?api=1&destination=");
  expect(href).toContain("dir_action=navigate");
  expect(href).toContain("travelmode=driving");
  await expect(primera.locator("a[data-nav2]")).toHaveText("Waze");   // Waze sigue a la mano
  await expect(primera.locator("a[data-nav2]")).toHaveAttribute("href", /waze\.com/);
  // Barra «Maps: siguiente»
  await page.click("#btnNext");
  expect(await page.evaluate(() => window._abiertos.pop())).toContain("google.com/maps");
  // Coordenadas exactas → Maps va por coordenadas
  const conCoord = await page.evaluate(() => { const s = state.stops[0]; s.geo = "gps"; s.lat = 4.7351234; s.lng = -74.091231; return mapsUrl(s); });
  expect(conCoord).toContain("destination=4.735123,-74.091231");
  // A pie → walking
  expect(await page.evaluate(() => { state.vehiculo = "pie"; const u = mapsUrl(state.stops[1]); state.vehiculo = "carro"; return u; })).toContain("travelmode=walking");
  // Modo conducción
  await page.click("#btnDrive");
  await expect(page.locator("#dvWaze")).toHaveText("Maps");
  await expect(page.locator("#dvWaze")).toHaveAttribute("href", /google\.com\/maps/);
  // Entregado con apertura automática → abre Maps con la siguiente
  await page.evaluate(() => { state.autoWaze = true; save(); });
  await page.click("#dvDone");
  expect(await page.evaluate(() => window._abiertos.pop())).toContain("google.com/maps");
  await page.evaluate(() => closeDrive());
  // Buscar pedido → botón con la app elegida
  await page.evaluate(() => showStopFound(state.stops.find(s => s.status !== "done")));
  await expect(page.locator("#dlgFound button", { hasText: "Maps" })).toBeVisible();
  await page.locator("#dlgFound button", { hasText: "Maps" }).click();
  expect(await page.evaluate(() => window._abiertos.pop())).toContain("google.com/maps");
  // Se recuerda en el celular al recargar; volver a Waze
  await page.reload(); await page.waitForFunction(() => window.RUTA_LISTA === true).catch(() => {});
  expect(await page.evaluate(() => state.navApp)).toBe("maps");
  await page.evaluate(() => { $("routeOpts").open = true; });
  await page.click("label[for=navWaze]");
  await expect(page.locator("#btnNext")).toHaveText("Waze: siguiente");
  expect(errs).toEqual([]);
});

test("Exportar para Routin: CSV con las pendientes en orden y sin datos del cliente", async ({ page }) => {
  const errs = vigilarErrores(page);
  await entrar(page);
  await cargar(page, PARADAS);
  await page.evaluate(() => { state.stops[2].status = "done"; state.stops[1].geo = "osm"; state.stops[1].lat = 4.75; state.stops[1].lng = -74.1; save(); render(); });
  await page.evaluate(() => { navigator.canShare = () => false; });   // sin Compartir: se descarga
  const [dl] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => $("btnRoutin").click())]);
  expect(dl.suggestedFilename()).toMatch(/^ruta-routin-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = fs.readFileSync(await dl.path(), "utf8");
  const filas = csv.trim().split("\r\n");
  expect(filas[0]).toBe("Name,Address,Latitude,Longitude,Notes");
  expect(filas.length).toBe(3);                                   // la entregada no va
  expect(filas[1]).toContain("1111222233334444");
  expect(filas[1]).toContain("Calle 145 # 103B-90, Bogotá, Colombia");
  expect(filas[1]).toContain("2 paquetes");
  expect(filas[2]).toContain("4.750000,-74.100000");             // coordenadas exactas
  // Ley 1581: ni nombre, ni teléfono, ni notas del cliente
  expect(csv).not.toContain("Laura");
  expect(csv).not.toContain("3112223344");
  expect(csv).not.toContain("Portería");
  // Sin pendientes: aviso y no descarga
  await page.evaluate(() => { state.stops.forEach(s => s.status = "done"); save(); render(); $("btnRoutin").click(); });
  await expect(page.locator(".toast, #toast").first()).toContainText("No hay paradas pendientes");
  expect(errs).toEqual([]);
});
