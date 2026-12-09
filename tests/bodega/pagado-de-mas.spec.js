// v3.02: «pagado de más». Una guía cerrada como entregada al liquidar, pagada en su quincena, que vuelve a la bodega y
// sale con otro: a quien se le pagó le queda «pagado de más» (con la lista de guías) y se descuenta solo al marcar su
// próximo pago (PAGO con descN/descV + ajuste en la quincena pagada de más). «Deshacer» deshace los dos.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");
test.use({ timezoneId: "America/Bogota" });
// Fecha fija: «hace 20 días» cae en la quincena anterior y esa quincena sigue completa en el celular (qLocal).
test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date("2026-12-09T15:00:00-05:00")); });

test("pagado de más: se ve, se lista y se descuenta en el próximo pago; deshacer lo revierte", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo"); await A.agregarRep(page, "Leydi");
  // Quincena anterior (hace 20 días): Jairo lleva 3, se liquidan como entregadas y se le pagan.
  const qAnt = await page.evaluate(() => {
    const j = repsActivos().find(r => r.nombre === "Jairo").rid, at = k => new Date(Date.now() - 20 * 864e5 + k * 1000).toISOString();
    const evs = [];
    ["PM00000001", "PM00000002", "PM00000003"].forEach((g, i) => {
      evs.push({id: "r" + i, at: at(i * 10), tipo: "RECIBIDO", guia: g, d: {emp: "Xcargo"}, por: "Luis", dev: "x"});
      evs.push({id: "a" + i, at: at(i * 10 + 1), tipo: "ASIGNADO", guia: g, d: {rid: j}, por: "Luis", dev: "x"});
      evs.push({id: "e" + i, at: at(i * 10 + 2), tipo: "ENTREGADO", guia: g, d: {rid: j}, por: "Luis", dev: "x"});
    });
    const q = quincenaDe(at(0));
    evs.push({id: "p0", at: at(100), tipo: "PAGO", guia: null, d: {rid: j, q, n: 3, valor: 4800, tarifa: 1600}, por: "Camilo", dev: "x"});
    aplicarRemotos(evs);
    return q;
  });
  // PM1 no se había entregado: hoy vuelve a cargarse a Leydi (devolución no descargada) y ella la entrega.
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "Leydi");
  await page.click("#desScan");
  const q = A.leer(page, "PM00000001"); await page.click("#scAskYes"); await q;
  await page.click("#scClose");
  // Hoy Jairo entrega 2 nuevas (quincena actual).
  await page.evaluate(() => {
    const j = repsActivos().find(r => r.nombre === "Jairo").rid, l = repsActivos().find(r => r.nombre === "Leydi").rid;
    registrar("ENTREGADO", "PM00000001", {rid: l});
    for(const g of ["PM00000004", "PM00000005"]){ registrar("RECIBIDO", g, {emp: "Xcargo"}); registrar("ASIGNADO", g, {rid: j}); registrar("ENTREGADO", g, {rid: j}); }
  });

  // Quincena anterior: Jairo tiene 1 pagada de más, con la guía y dónde está.
  await A.menu(page, "btnPagos");
  await page.selectOption("#pgQ", qAnt);
  const jairo = () => page.locator(".pgCard", { hasText: "Jairo" });
  await expect(jairo()).toContainText("Pagado de más en esta quincena: 1 = $1.600");
  await expect(page.locator(".pgDemasTot")).toContainText("Jairo 1 = $1.600");
  await jairo().locator("button", { hasText: "Ver pagadas de más" }).click();
  await expect(page.locator("#ltBody li[data-guia]")).toHaveCount(1);
  await expect(page.locator('#ltBody li[data-guia="PM00000001"]')).toContainText("ahora: Entregado por Leydi");
  await page.locator("#ltActs button", { hasText: "Volver" }).click();
  // Liquidación de esa quincena también lo dice.
  await jairo().locator("button", { hasText: "Liquidación" }).click();
  await expect(page.locator("#planilla")).toContainText("Pagado de más: 1 guía(s) = $1.600");
  await expect(page.locator("#planilla")).toContainText("PM00000001");
  await page.evaluate(() => abrirPagos());

  // Quincena actual: 2 entregadas, se descuenta 1 → a pagar $1.600.
  const qHoy = await page.evaluate(() => quincenaDe(new Date().toISOString()));
  await page.selectOption("#pgQ", qHoy);
  await expect(jairo()).toContainText("Al marcar pagado se descuentan 1 = $1.600");
  await expect(jairo().locator("button", { hasText: "Marcar pagado" })).toHaveText("Marcar pagado $1.600");
  let msg = "";
  page.once("dialog", d => { msg = d.message(); d.accept(); });
  await jairo().locator("button", { hasText: "Marcar pagado" }).click();
  expect(msg).toContain("Descuento: 1 pagada(s) de más");
  expect(msg).toContain("A pagar: $1.600");
  await expect(jairo()).toContainText("Pagado: 2 = $1.600");
  expect(await page.evaluate(q => { const j = repsActivos().find(r => r.nombre === "Jairo").rid; return [demasDe(resumenQuincena(j, q)), saldoPagos(j).demasN]; }, qAnt)).toEqual([0, 0]);
  await expect(page.locator(".pgDemasTot")).toHaveCount(0);
  // Leydi: su entrega de hoy se le paga normal.
  await expect(page.locator(".pgCard", { hasText: "Leydi" })).toContainText("Pendiente: 1 = $1.600");

  // Deshacer el pago deshace también el descuento.
  page.once("dialog", d => d.accept());
  await jairo().locator("button", { hasText: "Deshacer último pago" }).click();
  await expect(jairo()).toContainText("Pendiente: 2 = $3.200");
  expect(await page.evaluate(q => demasDe(resumenQuincena(repsActivos().find(r => r.nombre === "Jairo").rid, q)), qAnt)).toBe(1);
  expect(errs).toEqual([]);
});

test("entregas que solo cambiaron de quincena se compensan sin listarse como devueltas", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  // Se le pagaron 2 en la quincena anterior, pero hoy solo 1 cuenta allá (la otra ya no está en el celular: purgada o
  // movida). Sin guía que haya vuelto: la diferencia se explica como cambio de quincena.
  const qAnt = await page.evaluate(() => {
    const j = repsActivos()[0].rid, t = k => new Date(Date.now() - 20 * 864e5 + k * 1000).toISOString(), at = t(0);
    aplicarRemotos([{id: "r1", at: t(0), tipo: "RECIBIDO", guia: "PQ00000001", d: {}, por: "L", dev: "x"}, {id: "a1", at: t(1), tipo: "ASIGNADO", guia: "PQ00000001", d: {rid: j}, por: "L", dev: "x"},
      {id: "e1", at: t(2), tipo: "ENTREGADO", guia: "PQ00000001", d: {rid: j}, por: "L", dev: "x"}, {id: "p1", at: t(3), tipo: "PAGO", guia: null, d: {rid: j, q: quincenaDe(at), n: 2, valor: 3200, tarifa: 1600}, por: "C", dev: "x"}]);
    return quincenaDe(at);
  });
  await A.menu(page, "btnPagos");
  await page.selectOption("#pgQ", qAnt);
  await page.locator(".pgCard", { hasText: "Jairo" }).locator("button", { hasText: "Ver pagadas de más" }).click();
  await expect(page.locator("#ltBody li[data-guia]")).toHaveCount(0);
  await expect(page.locator("#ltBody")).toContainText("1 de la diferencia no son guías que volvieron");
  expect(errs).toEqual([]);
});
