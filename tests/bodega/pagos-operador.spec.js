// v3.18: Pagos y Liquidación por operador (Xcargo, iMile, Amazon…): llevó, entregó, devolvió, en ruta, otros y valor.
// Las columnas suman siempre los totales de la quincena; igual desde el celular que con los movimientos de la nube.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");
test.use({ timezoneId: "America/Bogota" });

test("por operador: cada columna suma el total, con «Otros», guía sin formato conocido y nube = celular", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await page.clock.setFixedTime(new Date("2026-12-22T13:00:00-05:00"));
  await A.entrar(page);
  await A.agregarRep(page, "Javier"); await A.agregarRep(page, "Leydi");
  const j = await page.evaluate(() => {
    const j = repsActivos().find(r => r.nombre === "Javier").rid, h = repsActivos().find(r => r.nombre === "Leydi").rid, L = [];
    const ev = (tipo, guia, d, at) => L.push({id: crypto.randomUUID(), at: new Date("2026-12-" + at + ":00-05:00").toISOString(), tipo, guia, d, por: "Luis", dev: "x"});
    const sale = (g, dia, emp = "Otra") => { ev("RECIBIDO", g, {emp}, dia + "T07:00"); ev("ASIGNADO", g, {rid: j}, dia + "T09:00"); };
    const X = i => "261544460241000" + i, M = i => "601234561000" + i, Z = i => "SKAMZUS013188000" + i;
    [1, 2, 3].forEach(i => { sale(X(i), "18"); ev("ENTREGADO", X(i), {rid: j}, "18T20:00"); });
    sale(X(4), "18"); ev("DEVUELTO", X(4), {rid: j, motivo: "No estaba"}, "18T20:00");
    sale(X(5), "18"); ev("FALTANTE", X(5), {rid: j}, "18T20:00");                                                   // otros: faltante
    sale(X(6), "18"); ev("RECIBIDO", X(6), {emp: "Otra"}, "19T07:00"); ev("ASIGNADO", X(6), {rid: h}, "19T09:00");      // otros: la llevó Leydi otro día
    sale(M(1), "19"); ev("ENTREGADO", M(1), {rid: j}, "19T20:00"); sale(M(2), "22");
    [1, 2].forEach(i => { sale(Z(i), "21"); ev("ENTREGADO", Z(i), {rid: j}, "21T20:00"); }); sale(Z(3), "22");
    sale("PG00000001", "21", "iMile"); ev("ENTREGADO", "PG00000001", {rid: j}, "21T20:00");                             // sin formato: operador del cargue
    sale("261544460241009" + 9, "22"); ev("ASIGNADO", "2615444602410099", {rid: h}, "22T09:10");                       // por error: no cuenta
    aplicarRemotos(L); registrar("TARIFA", null, {valor: 1600, valorEmp: {Amazon: 2800}}); pintarTodo();
    qSel = "2026-12-2"; pgRepSel = j; abrirPagos(); return j;
  });
  const r = await page.evaluate(j => {
    const q = "2026-12-2", s = resumenQuincena(j, q), n = resumenEventosQ([...EV.values()].map(e => ({...e})), q).get(j);
    const fila = o => [o.emp, o.llev, o.ent, o.dev, o.ruta, o.otros, o.valor], t = totOperador(porOperador(s));
    return {loc: porOperador(s).map(fila), nube: porOperador({llevDet: n.det, ent: n.ent}).map(fila), t, s: [s.llev, s.n, s.dev, s.cuadre.ruta, s.valor], txt: textoLiq(datosLiq(j, q))};
  }, j);
  expect(r.loc).toEqual([["Xcargo", 6, 3, 1, 0, 2, 4800], ["iMile", 3, 2, 0, 1, 0, 3200], ["Amazon", 3, 2, 0, 1, 0, 5600]]);
  expect(r.nube).toEqual(r.loc);
  expect([r.t.llev, r.t.ent, r.t.dev, r.t.ruta, r.t.valor]).toEqual(r.s);
  expect(r.t.ent + r.t.dev + r.t.ruta + r.t.otros).toBe(r.t.llev);
  expect(r.txt).toContain("• Amazon: llevó 3, entregó 2, devolvió 0, en ruta 1 → 2 × $2.800 = $5.600");
  // Tarjeta de Pagos: «Otros» explicado y la tabla cabe en el celular (con todas las columnas).
  const card = page.locator(".pgCard");
  await expect(card.locator(".pgOps th")).toHaveText(["Operador", "Llevó", "Entregó", "Devolvió", "En ruta", "Otros", "Se paga"]);
  await expect(card.locator(".pgOps tr.plTot")).toHaveText(/Total\s*12\s*7\s*1\s*2\s*2\s*\$13\.600/);
  await expect(card.locator(".opNota")).toHaveText("Otros (no se pagan aquí): faltantes 1 · las terminó otro repartidor 1.");
  const cabe = sel => page.evaluate(s => { const t = document.querySelector(s), c = t.parentElement; return [t, ...t.querySelectorAll("th,td")].every(e => e.getBoundingClientRect().right <= c.getBoundingClientRect().right + 1 && e.scrollWidth <= e.clientWidth + 1); }, sel);
  for (const w of [360, 412]) { await page.setViewportSize({ width: w, height: 800 }); expect(await cabe(".pgCard .pgOps")).toBe(true); }
  if (process.env.CAPTURAS_DIR) await card.screenshot({ path: process.env.CAPTURAS_DIR + "/otros-tarjeta.png" });
  // Liquidación: la misma tabla.
  await card.locator("button", { hasText: "Liquidación" }).click();
  await expect(page.locator("#planilla .liqOps tr.plTot")).toHaveText(/Total\s*12\s*7\s*1\s*2\s*2\s*\$13\.600/);
  await expect(page.locator("#planilla .liqOps tbody tr")).toHaveCount(4);
  expect(await cabe("#planilla .liqOps")).toBe(true);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#ltActs button", { hasText: "Excel" }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^liquidacion-Javier-/);
  if (process.env.CAPTURAS_DIR) await dl.saveAs(process.env.CAPTURAS_DIR + "/liq-operador.xlsx");
  if (process.env.CAPTURAS_DIR) { const b64 = await page.evaluate(async j => { const b = await imagenLiq(datosLiq(j, "2026-12-2")); return await new Promise(r => { const x = new FileReader(); x.onload = () => r(x.result.split(",")[1]); x.readAsDataURL(b); }); }, j);
    require("fs").writeFileSync(process.env.CAPTURAS_DIR + "/otros-imagen.png", Buffer.from(b64, "base64")); }
  expect(errs).toEqual([]);
});
