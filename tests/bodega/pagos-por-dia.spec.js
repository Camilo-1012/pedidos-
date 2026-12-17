// v3.06: Pagos → filtro por repartidor y «Planilla de pago del día» (desde la tarjeta y desde la liquidación).
// La suma de los días debe dar exactamente la liquidación; la planilla original del día se compara con lo que cuenta
// (las escaneadas por error que pasaron a otro el mismo día no cuentan).
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");
test.use({ timezoneId: "America/Bogota" });
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date("2026-12-17T10:00:00-05:00")); });

test("pagos: filtrar un repartidor y ver por fecha la planilla de pago de cada día", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo"); await A.agregarRep(page, "Leydi");
  await page.evaluate(() => {
    const j = repsActivos().find(r => r.nombre === "Jairo").rid, l = repsActivos().find(r => r.nombre === "Leydi").rid;
    const at = (dia, h, m = 0) => new Date(`2026-12-${dia}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00-05:00`).toISOString();
    const evs = []; let n = 0;
    const ev = (tipo, guia, d, t) => evs.push({id: "pd" + (n++), at: t, tipo, guia, d, por: "Luis", dev: "x"});
    // 3 dic: G1 y G2 en la 1.ª salida (entregadas), G3 en la 2.ª (devuelta); G4 escaneada a Jairo por error y pasada a Leydi.
    ["PD00000001", "PD00000002"].forEach((g, i) => { ev("RECIBIDO", g, {emp: "Xcargo"}, at("03", 7, i)); ev("ASIGNADO", g, {rid: j, sal: 1}, at("03", 8, i)); ev("ENTREGADO", g, {rid: j}, at("03", 18, i)); });
    ev("RECIBIDO", "PD00000003", {emp: "iMile"}, at("03", 7, 5)); ev("ASIGNADO", "PD00000003", {rid: j, sal: 2}, at("03", 12)); ev("DEVUELTO", "PD00000003", {rid: j, motivo: "No estaba"}, at("03", 19));
    ev("RECIBIDO", "PD00000004", {emp: "Xcargo"}, at("03", 7, 6)); ev("ASIGNADO", "PD00000004", {rid: j, sal: 1}, at("03", 8, 10)); ev("ASIGNADO", "PD00000004", {rid: l, sal: 1}, at("03", 8, 20)); ev("ENTREGADO", "PD00000004", {rid: l}, at("03", 17));
    // 5 dic: G5 (liquidada el 6) y G6, entregadas.
    ["PD00000005", "PD00000006"].forEach((g, i) => { ev("RECIBIDO", g, {emp: "Xcargo"}, at("05", 7, i)); ev("ASIGNADO", g, {rid: j, sal: 1}, at("05", 8, i)); ev("ENTREGADO", g, {rid: j}, at(i ? "05" : "06", i ? 18 : 6, i)); });
    aplicarRemotos(evs);
  });

  await A.menu(page, "btnPagos");
  await expect(page.locator("#pgQ")).toHaveValue("2026-12-1");
  await expect(page.locator(".pgCard")).toHaveCount(2);
  // Filtro: solo Jairo, con sus totales.
  await page.selectOption("#pgRep", { label: "Jairo" });
  await expect(page.locator(".pgCard")).toHaveCount(1);
  await expect(page.locator(".pgCard")).toContainText("Jairo");
  await expect(page.locator(".pgFiltro")).toContainText("Totales solo de Jairo");
  await expect(page.locator("#pgTot .kpi").first()).toContainText("4");
  await expect(page.locator("#pgTot")).toContainText("$6.400");

  // Planilla por día: abre el último día con salidas (5 dic).
  await page.locator(".pgCard button", { hasText: "Planilla por día" }).click();
  await expect(page.locator("#ltTitle")).toHaveText("Pago del día · Jairo");
  await expect(page.locator("#planilla")).toContainText("sáb 5 dic");
  await expect(page.locator(".pdRes")).toContainText("2llevadas");
  await expect(page.locator(".pdRes")).toContainText("$3.200");
  await expect(page.locator("#pdSig")).toBeDisabled();

  // Por fecha: 3 dic, con la planilla original comparada y las que no cuentan.
  await page.selectOption("#pdDia", "2026-12-03");
  await expect(page.locator("#planilla")).toContainText("jue 3 dic");
  const res = page.locator(".pdRes");
  await expect(res).toContainText("3llevadas"); await expect(res).toContainText("2entregadas (se pagan)"); await expect(res).toContainText("1devueltas"); await expect(res).toContainText("$3.200");
  await expect(page.locator(".pdPlan")).toContainText("Planilla original del día: 4 guía(s) = 3 llevadas + 1 escaneada(s) por error");
  await expect(page.locator(".pdSal tbody tr")).toHaveCount(3);
  await expect(page.locator(".pdSal tbody tr").nth(0)).toContainText("1ª salida");
  await expect(page.locator(".pdSal tbody tr").nth(1)).toContainText("2ª salida");
  await expect(page.locator(".pdGuias tbody tr.pdPaga")).toHaveCount(2);
  await expect(page.locator(".pdGuias tbody tr.pdNo")).toContainText("PD00000003");
  await expect(page.locator(".pdNoCuentan")).toContainText("PD00000004");
  // Siguiente día con los botones.
  await page.click("#pdSig");
  await expect(page.locator("#planilla")).toContainText("sáb 5 dic");
  await page.click("#pdAnt");
  await expect(page.locator("#planilla")).toContainText("jue 3 dic");

  // La suma de los días es la liquidación (sin diferencias).
  expect(await page.evaluate(() => {
    const j = repsActivos().find(r => r.nombre === "Jairo").rid, q = "2026-12-1", s = resumenQuincena(j, q);
    const ds = diasDeQuincena(s).map(([k]) => datosDiaPago(j, q, k));
    return [ds.reduce((a, d) => a + d.ent, 0), s.n, ds.reduce((a, d) => a + d.llev, 0), s.llev, ds.reduce((a, d) => a + d.valor, 0), s.valor];
  })).toEqual([4, 4, 5, 5, 6400, 6400]);

  // Planilla original del día (reimpresión) y volver.
  await page.locator("#ltActs button", { hasText: "Planilla original del día" }).click();
  await expect(page.locator("#ltTitle")).toHaveText("Planilla · Jairo");
  await expect(page.locator("#planilla")).toContainText("PD00000001");
  await page.locator("#ltActs button", { hasText: "Volver al pago del día" }).click();
  await expect(page.locator("#ltTitle")).toHaveText("Pago del día · Jairo");

  // Desde la liquidación: tocar un día abre su planilla de pago.
  await page.locator("#ltActs button", { hasText: "Liquidación de la quincena" }).click();
  await page.locator('.liqDiaBtn[data-dia="2026-12-05"]').click();
  await expect(page.locator("#planilla")).toContainText("sáb 5 dic");
  await page.locator("#ltActs button", { hasText: "Liquidación de la quincena" }).click();
  await page.selectOption("#liqDiaSel", "2026-12-03");
  await expect(page.locator("#planilla")).toContainText("jue 3 dic");

  // Volver a Pagos conserva el filtro; «Todos» muestra a los dos.
  await page.locator("#ltActs button", { hasText: "Volver a Pagos" }).click();
  await expect(page.locator(".pgCard")).toHaveCount(1);
  await page.selectOption("#pgRep", "");
  await expect(page.locator(".pgCard")).toHaveCount(2);
  expect(errs).toEqual([]);
});
