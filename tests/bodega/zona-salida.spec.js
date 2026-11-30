// v2.75: al cambiarle la zona al repartidor, la salida actual y sus paquetes en ruta pasan a la zona nueva
// (caso real 30/11: John Cardenas tenía la 1ª salida · Toscana, se le cambió a Lombardía y lo cargado quedó en Toscana).
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

async function preparar(page){
  await A.entrar(page);
  await A.agregarRep(page, "John");
  await page.evaluate(() => {
    registrar("ZONA", null, {zid: "zt", nombre: "Toscana", color: "#6d4c41", cl: [130, 139], kr: [null, null], activa: true});
    registrar("ZONA", null, {zid: "zl", nombre: "Lombardia", color: "#2f6fdf", cl: [150, 160], kr: [null, null], activa: true});
    pintarTodo();
  });
  await A.nuevoLote(page, "Xcargo", "L1");
}
const gs = ["PS00000001", "PS00000002", "PS00000003"];
const estado = page => page.evaluate(l => l.map(g => { const p = paq(g); return [p.estado, repNombre(p.rid), zonaDe(p) ? zonaDe(p).nombre : "", p.sal]; }), gs);

test("v2.75: quitar la zona de la salida y poner otra cambia la salida y sus paquetes en ruta", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await preparar(page);
  await page.click("#recScan"); for(const g of gs) await A.leer(page, g); await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await page.locator("#desReps button", { hasText: "John" }).click();
  await page.locator('#desZonasRep button[data-zid="zt"]').click();
  await page.click("#desScan"); for(const g of gs) await A.leer(page, g); await page.click("#scClose");
  await expect(page.locator("#desSalida .salAct b")).toHaveText("1ª salida · Toscana");
  // Uno reportado «No estaba» desde su app: no se toca.
  await page.evaluate(() => { registrar("NO_ENTREGADO", "PS00000003", {rid: paq("PS00000003").rid, motivo: "No estaba"}); pintarTodo(); });
  // Quitar Toscana (queda sin zonas: no pasa nada) y poner Lombardía: pregunta y cambia.
  await page.locator('#desZonasRep button[data-zid="zt"]').click();
  await expect(page.locator("#dlgPedir")).toBeHidden();
  await page.locator('#desZonasRep button[data-zid="zl"]').click();
  await expect(page.locator("#dlgPedir")).toContainText("La 1ª salida de John era de Toscana. 2 paquete(s) en ruta pasan a Lombardia y siguen con John. 1 ya reportado(s)");
  await page.click("#pdYes");
  await expect(page.locator("#dlgPedir")).toBeHidden();
  await expect(page.locator("#desSalida .salAct b")).toHaveText("1ª salida · Lombardia");
  expect(await estado(page)).toEqual([["RUTA", "John", "Lombardia", 1], ["RUTA", "John", "Lombardia", 1], ["RUTA", "John", "Toscana", 1]]);
  expect(await page.evaluate(() => POR_GUIA.get("PS00000001").filter(e => e.tipo === "ASIGNADO").pop().d)).toMatchObject({reasigna: true, motivo: "Cambio de zona", zona: "Lombardia", sal: 1, zsal: "zl"});
  expect(await page.evaluate(() => !!paq("PS00000003").noEstaba)).toBe(true);
  // Otro celular (sin la salida elegida guardada) también ve la salida en Lombardía.
  expect(await page.evaluate(() => { prefs.salAct = {}; return salidaActual(repActual().rid).zid; })).toBe("zl");
  await expect(page.locator("#desReps button", { hasText: "John" })).toContainText("Hoy 3");
  expect(errs).toEqual([]);
});

test("v2.75: con la zona ya cambiada antes, el botón «Cambiar a…» arregla la salida (caso John)", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await preparar(page);
  await page.click("#recScan"); for(const g of gs) await A.leer(page, g); await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await page.locator("#desReps button", { hasText: "John" }).click();
  await page.locator('#desZonasRep button[data-zid="zt"]').click();
  await page.click("#desScan"); for(const g of gs) await A.leer(page, g); await page.click("#scClose");
  // Como pasó con la v2.74: las zonas se cambian «por debajo» y la salida sigue en Toscana.
  await page.evaluate(() => { const r = repActual(); registrar("REP_ZONAS", null, {rid: r.rid, zids: ["zl"]}); pintarTodo(); });
  await expect(page.locator("#desSalida .salAct b")).toHaveText("1ª salida · Toscana");
  await page.click("#desZonaSal");
  await expect(page.locator("#dlgPedir")).toContainText("3 paquete(s) en ruta pasan a Lombardia");
  await page.click("#pdYes");
  await expect(page.locator("#desSalida .salAct b")).toHaveText("1ª salida · Lombardia");
  await expect(page.locator("#desZonaSal")).toHaveCount(0);
  expect(await estado(page)).toEqual([["RUTA", "John", "Lombardia", 1], ["RUTA", "John", "Lombardia", 1], ["RUTA", "John", "Lombardia", 1]]);
  // Lo que se escanee después queda en Lombardía; la planilla sale en Lombardía.
  await page.click("#desPlanilla");
  await expect(page.locator("#planilla .plSal")).toHaveText("1ª salida · Lombardia");
  expect(errs).toEqual([]);
});
