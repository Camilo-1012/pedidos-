// v2.96: al cerrar la liquidación de un repartidor se le desmarcan todas sus zonas (las de los demás no cambian) y lo
// que «sigue con él» conserva su zona y su salida.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

test("cerrar liquidación desmarca las zonas del repartidor", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo"); await A.agregarRep(page, "John");
  await page.evaluate(() => {
    registrar("ZONA", null, {zid: "za", nombre: "Alcaparros", color: "#1f8a4c", cl: [130, 139], kr: [null, null], activa: true});
    registrar("ZONA", null, {zid: "zb", nombre: "Bilbao", color: "#d0421b", cl: [140, 149], kr: [null, null], activa: true});
    const j = repsActivos().find(r => r.nombre === "Jairo").rid, h = repsActivos().find(r => r.nombre === "John").rid;
    registrar("REP_ZONAS", null, {rid: j, zids: ["za", "zb"]});
    registrar("REP_ZONAS", null, {rid: h, zids: ["zb"]});
    ["LZ00000001", "LZ00000002", "LZ00000003"].forEach(g => { registrar("RECIBIDO", g, {emp: "Xcargo"}); registrar("ASIGNADO", g, {rid: j, sal: 1, zsal: "za", zona: "Alcaparros"}); });
    pintarTodo();
  });
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await A.elegirRep(page, "devReps", "Jairo");
  await page.click("#devCerrar");
  await page.locator('select[data-guia="LZ00000003"]').selectOption("SIGUE");
  await page.click("#ltActs button.primary");
  await expect(page.locator(".toast")).toContainText("Zonas desmarcadas (Alcaparros, Bilbao)");
  const r = await page.evaluate(() => {
    const j = repsActivos().find(x => x.nombre === "Jairo").rid, h = repsActivos().find(x => x.nombre === "John").rid;
    const p3 = paq("LZ00000003");
    return {j: zonasDeRep(j).map(z => z.nombre), h: zonasDeRep(h).map(z => z.nombre), p3: [p3.estado, p3.rid === j, zonaDe(p3) && zonaDe(p3).nombre, p3.sal],
      ult: [...EV.values()].filter(e => e.tipo === "REP_ZONAS" && e.d.rid === j).pop().d};
  });
  expect(r.j).toEqual([]);
  expect(r.h).toEqual(["Bilbao"]);
  expect(r.p3).toEqual(["RUTA", true, "Alcaparros", 1]);
  expect(r.ult).toMatchObject({zids: [], motivo: "Cierre de liquidación"});
  // En Despachar, Jairo vuelve a pedir zona (obligatoria).
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "Jairo");
  await expect(page.locator('#desZonasRep button[data-zid][aria-pressed="true"]')).toHaveCount(0);
  await expect(page.locator("#desZonasRep .pideZona")).toContainText("Obligatorio");
  expect(errs).toEqual([]);
});
