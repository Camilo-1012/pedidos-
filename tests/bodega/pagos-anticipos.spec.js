// v3.26: anticipos, descuentos y bonificaciones. No cambian entregados ni valor de la quincena: solo lo que se entrega.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");
test.use({ timezoneId: "America/Bogota" });
const DIR = process.env.CAPTURAS_DIR;
const Q1 = "2026-12-1", Q2 = "2026-12-2";
// Jairo: 10 entregadas en 1–15 dic ($16.000) y 20 en 16–31 dic ($32.000).
const datos = page => page.evaluate(() => {
  const L = []; let k = 0; const ev = (tipo, guia, d, at) => L.push({id: crypto.randomUUID(), at: new Date("2026-12-" + at + ":00-05:00").toISOString(), tipo, guia, d, por: "Luis", dev: "x"});
  ev("REP", null, {rid: "rj", nombre: "Jairo Prueba", activo: true}, "01T06:00");
  [[10, "05"], [20, "18"]].forEach(([n, dia]) => { for(let i = 0; i < n; i++){ const g = "26154446024" + (10000 + ++k); ev("RECIBIDO", g, {emp: "Xcargo"}, dia + "T07:00"); ev("ASIGNADO", g, {rid: "rj", sal: 1}, dia + "T09:00"); ev("ENTREGADO", g, {rid: "rj"}, dia + "T20:00"); } });
  aplicarRemotos(L); pintarTodo();
});
const cuenta = (page, q) => page.evaluate(q => { const s = resumenQuincena("rj", q), c = cuentaPago("rj", q, s); return { n: s.n, valor: s.valor, pagN: s.pagN, pagV: s.pagV, pendN: s.pendN, total: c.total, mov: c.mov, resto: c.resto, demas: demasDe(s), t: tarifaPagada(s) }; }, q);
const mov = (page, q, t, v, m = "x") => page.evaluate(([q, t, v, m]) => registrar("PAGO", null, {rid: "rj", q, n: 0, valor: 0, mov: {t, v, m}}), [q, t, v, m]);
const accion = async (page, q, a) => { let msg = ""; page.once("dialog", d => { msg = d.message(); d.accept(); }); await page.evaluate(([q, a]) => { qSel = q; accionPago(a, "rj"); }, [q, a]); return msg; };

test("registrar desde Pagos, pagar con el cruce, deshacer, quitar y mostrarlo en liquidación, Excel y «Mis pagos»", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await page.clock.setFixedTime(new Date("2026-12-29T11:00:00-05:00"));
  await A.entrar(page); await datos(page);
  await A.menu(page, "btnPagos"); await page.locator("#pgQ").selectOption(Q2);
  const card = page.locator(".pgCard"), boton = t => card.locator("button", { hasText: t });
  // Validación y registro.
  await boton("Anticipo o descuento").click();
  await page.fill("#pd_v", "-500"); await page.fill("#pd_m", "Gasolina"); await page.click("#pdYes"); await expect(page.locator("#pdErr")).toContainText("sin signos");
  await page.fill("#pd_v", "10.000"); await page.fill("#pd_m", ""); await page.click("#pdYes"); await expect(page.locator("#pdErr")).toContainText("motivo");
  if (DIR) await page.screenshot({ path: `${DIR}/ant-form.png` });
  await A.responder(page, { t: "anticipo", v: "10.000", m: "Gasolina" });
  await boton("Anticipo o descuento").click(); await A.responder(page, { t: "descuento", v: "5000", m: "Paquete perdido" });
  await boton("Anticipo o descuento").click(); await A.responder(page, { t: "bono", v: "3000", m: "Domingo" });
  await expect(card.locator(".pgMovs li")).toHaveText([/Anticipo: Gasolina.*−\$10\.000/, /Descuento: Paquete perdido.*−\$5\.000/, /Bonificación: Domingo.*\+\$3\.000/]);
  await expect(card.locator(".pgCuentaP")).toHaveText("A pagar: $32.000 − $12.000 = $20.000");
  await expect(card.locator(".pgValor")).toHaveText("$32.000");
  await expect(page.locator("#pgTot .kpi").nth(3)).toContainText("$20.000"); await expect(page.locator("#pgTotMov")).toContainText("−$12.000");
  expect(await cuenta(page, Q2)).toEqual({ n: 20, valor: 32000, pagN: 0, pagV: 0, pendN: 20, total: 20000, mov: -12000, resto: 0, demas: 0, t: 1600 });
  expect((await cuenta(page, Q1)).total).toBe(16000);                                    // la otra quincena no se toca
  if (DIR) for (const [w, h, m] of [[360, 800, "dark"], [412, 915, "light"], [1366, 900, "dark"]]) { await page.setViewportSize({ width: w, height: h }); await page.emulateMedia({ colorScheme: m }); await card.locator(".pgMovs").evaluate(e => e.scrollIntoView({ block: "center" })); await page.screenshot({ path: `${DIR}/ant-${m}-${w}.png` }); }
  for (const w of [360, 412]) { await page.setViewportSize({ width: w, height: 800 }); expect(await card.locator(".pgMovs").evaluate(e => [...e.querySelectorAll("*")].every(x => x.getBoundingClientRect().right <= e.getBoundingClientRect().right + 1))).toBe(true); }
  // Lo que ve el repartidor, la liquidación, el texto y el Excel.
  const snap = await page.evaluate(q => snapLiq("rj", q), Q2);
  expect([snap.valor, snap.pendV, snap.movs.map(x => [x[1], x[2], x[3]])]).toEqual([32000, 20000, [["Anticipo", -10000, "Gasolina"], ["Descuento", -5000, "Paquete perdido"], ["Bonificación", 3000, "Domingo"]]]);
  await boton("Liquidación").click();
  await expect(page.locator("#planilla .liqMovs tbody tr")).toHaveCount(3); await expect(page.locator("#planilla")).toContainText("A pagar: $32.000 − $12.000 = $20.000");
  const txt = await page.evaluate(q => textoLiq(datosLiq("rj", q)), Q2); expect(txt).toContain("Por pagar: $20.000"); expect(txt).toContain("• Anticipo (Gasolina): −$10.000");
  if (DIR) { const b64 = await page.evaluate(async q => { const b = await imagenLiq(datosLiq("rj", q)); return await new Promise(r => { const x = new FileReader(); x.onload = () => r(x.result.split(",")[1]); x.readAsDataURL(b); }); }, Q2); require("fs").writeFileSync(`${DIR}/ant-imagen.png`, Buffer.from(b64, "base64")); }
  const [liq] = await Promise.all([page.waitForEvent("download"), page.locator("#ltActs button", { hasText: "Excel" }).click()]);
  expect(A.leerXlsx(await liq.path())["Liquidación"].find(f => f[0] === "Por pagar")[1]).toBe(20000);
  await page.locator("#ltActs button", { hasText: "Volver a Pagos" }).click();
  const [xl] = await Promise.all([page.waitForEvent("download"), page.locator("#ltActs button", { hasText: "Excel de la quincena" }).click()]);
  expect(A.leerXlsx(await xl.path()).Resumen.find(f => f[0] === "Jairo Prueba")).toEqual(["Jairo Prueba", 20, 0, 32000, 0, 0, 20, 32000, -12000, 20000]);
  // Pagar.
  let msg = ""; page.once("dialog", d => { msg = d.message(); d.accept(); });
  await boton("Marcar pagado $20.000").click();
  expect(msg).toContain("Anticipos, descuentos y bonificaciones: −$12.000\nA pagar: $20.000");
  expect(await cuenta(page, Q2)).toEqual({ n: 20, valor: 32000, pagN: 20, pagV: 20000, pendN: 0, total: 0, mov: 0, resto: 0, demas: 0, t: 1600 });
  await expect(card.locator("summary")).toContainText("✓ pagado");
  // Deshacer: vuelve todo; quitar el descuento: solo sube lo que se paga.
  expect(await accion(page, Q2, "deshacer")).toContain("vuelven a quedar pendientes");
  expect((await cuenta(page, Q2)).total).toBe(20000);
  page.once("dialog", d => d.accept()); await card.locator(".pgMovs li", { hasText: "Paquete perdido" }).locator("button").click();
  expect((await cuenta(page, Q2)).total).toBe(25000);
  expect(errs).toEqual([]);
});

test("restan más de lo que gana, quincena ya pagada, bonificación sola, dos celulares y celular sin actualizar", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await page.clock.setFixedTime(new Date("2026-12-29T11:00:00-05:00"));
  await A.entrar(page); await datos(page);
  // Anticipo de $20.000 en una quincena de $16.000: paga $0 y pasan $4.000 a la siguiente.
  await mov(page, Q1, "anticipo", -20000);
  expect(await cuenta(page, Q1)).toMatchObject({ total: 0, mov: -16000, resto: -4000 }); expect((await cuenta(page, Q2)).total).toBe(32000);
  expect(await accion(page, Q1, "pagar")).toContain("$4.000 no alcanzan a descontarse");
  expect(await cuenta(page, Q1)).toMatchObject({ pagN: 10, pagV: 0, total: 0, resto: 0, demas: 0, t: 1600 });
  expect(await cuenta(page, Q2)).toMatchObject({ total: 28000, mov: -4000, resto: 0 });
  expect(await page.evaluate(q => txtCuentaPago(q, cuentaPago("rj", q, resumenQuincena("rj", q))), Q2)).toBe("$32.000 − $4.000 (de 1–15 dic 2026) = $28.000");
  await accion(page, Q2, "pagar");
  expect(await cuenta(page, Q2)).toMatchObject({ pagV: 28000, total: 0, t: 1600 });
  // Todo lo entregado = valor de las dos quincenas − anticipo.
  expect(await page.evaluate(() => PAGOS.reduce((a, p) => a + p.valor, 0))).toBe(16000 + 32000 - 20000);
  // Con todo pagado: un descuento espera; una bonificación mayor deja un saldo que se paga solo y se puede deshacer.
  await mov(page, Q2, "descuento", -1000); expect(await cuenta(page, Q2)).toMatchObject({ total: 0, resto: -1000 });
  await mov(page, Q2, "bono", 6000); expect(await cuenta(page, Q2)).toMatchObject({ pendN: 0, total: 5000, resto: 0 });
  await accion(page, Q2, "pagar"); expect(await cuenta(page, Q2)).toMatchObject({ pagN: 20, pagV: 33000, total: 0, demas: 0, t: 1600 });
  await accion(page, Q2, "deshacer"); expect(await cuenta(page, Q2)).toMatchObject({ pagV: 28000, total: 5000 });
  // Quitar el mismo desde dos celulares no lo descuenta dos veces.
  await page.evaluate(() => { const b = PAGOS.find(p => p.mov && p.mov.t === "bono"); [1, 2].forEach(() => registrar("PAGO", null, {rid: "rj", q: b.q, n: 0, valor: 0, anula: b.id})); });
  expect(await cuenta(page, Q2)).toMatchObject({ total: 0, resto: -1000 });
  // Un celular sin actualizar deshace el pago como antes (anula, sin movQ): los $4.000 vuelven a quedar pendientes.
  await page.evaluate(() => { const u = PAGOS.find(p => p.valor === 28000); registrar("PAGO", null, {rid: "rj", q: u.q, n: -20, valor: -28000, anula: u.id, porT: {"": -20}}); });
  expect(await cuenta(page, Q2)).toMatchObject({ pendN: 20, pagV: 0, total: 27000, mov: -5000 });
  // Quitar un anticipo que ya se cruzó: la diferencia se devuelve en el siguiente pago.
  page.once("dialog", d => d.accept()); await page.evaluate(() => quitarMov(PAGOS.find(p => p.mov && p.mov.v === -20000).id));
  expect(await cuenta(page, Q2)).toMatchObject({ total: 32000 - 1000 + 16000 });
  // El orden de llegada no importa: mismos eventos al revés, misma cuenta.
  const antes = await cuenta(page, Q2);
  expect(await page.evaluate(() => { PAGOS.reverse(); const c = cuentaPago("rj", "2026-12-2", resumenQuincena("rj", "2026-12-2")).total; PAGOS.reverse(); return c; })).toBe(antes.total);
  // Solo el administrador.
  expect(await page.evaluate(async () => { USER.admin = false; const n = PAGOS.length; await registrarMov("rj"); quitarMov(PAGOS.find(p => p.mov).id); USER.admin = true; return PAGOS.length - n; })).toBe(0);
  expect(errs).toEqual([]);
});
