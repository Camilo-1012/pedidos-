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
  // v3.31: Xcargo e iMile con su suma debajo (texto de WhatsApp y tarjeta).
  expect(r.txt).toContain("• Xcargo: llevó 6, entregó 3"); expect(r.txt).toContain("  = Suma Xcargo + iMile: llevó 9, entregó 5, devolvió 1, en ruta 1, otros 2 → 5 × $1.600 = $8.000\n• Amazon");
  await expect(page.locator(".pgCard .pgOps tr.opSuma")).toHaveText(/^Xcargo \+ iMile\s*9\s*5\s*1\s*1\s*2\s*\$8\.000/);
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
  await expect(page.locator("#planilla .liqOps tbody tr")).toHaveCount(5);   // v3.31: Xcargo, iMile, la suma de los dos, Amazon y Total
  expect(await cabe("#planilla .liqOps")).toBe(true);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#ltActs button", { hasText: "Excel" }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^liquidacion-Javier-/);
  if (process.env.CAPTURAS_DIR) await dl.saveAs(process.env.CAPTURAS_DIR + "/liq-operador.xlsx");
  if (process.env.CAPTURAS_DIR) { const b64 = await page.evaluate(async j => { const b = await imagenLiq(datosLiq(j, "2026-12-2")); return await new Promise(r => { const x = new FileReader(); x.onload = () => r(x.result.split(",")[1]); x.readAsDataURL(b); }); }, j);
    require("fs").writeFileSync(process.env.CAPTURAS_DIR + "/otros-imagen.png", Buffer.from(b64, "base64")); }
  expect(errs).toEqual([]);
});

// v3.25: total por operador de todos los repartidores, debajo de los totales de Pagos.
test("total por operador: suma todos los repartidores, cuadra con los totales y cabe en el celular", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await page.clock.setFixedTime(new Date("2026-12-28T12:43:00-05:00"));
  await A.entrar(page);
  await A.agregarRep(page, "Javier"); await A.agregarRep(page, "Leydi");
  await page.evaluate(() => {
    const [j, h] = ["Javier", "Leydi"].map(n => repsActivos().find(r => r.nombre === n).rid), L = []; let k = 0;
    const ev = (tipo, guia, d, hora) => L.push({id: crypto.randomUUID(), at: new Date("2026-12-18T" + hora + ":00-05:00").toISOString(), tipo, guia, d, por: "Luis", dev: "x"});
    const tanda = (hacer, n, fin, rid) => { for(let i = 0; i < n; i++){ const g = hacer(10000 + ++k); ev("RECIBIDO", g, {emp: "Otra"}, "07:00"); ev("ASIGNADO", g, {rid}, "09:00"); if(fin) ev(fin, g, {rid}, "20:00"); } };
    const xc = i => "26154446024" + i, im = i => "60123456" + i, az = i => "SKAMZUS01318" + i;
    tanda(xc, 1500, "ENTREGADO", j); tanda(xc, 1200, "ENTREGADO", h); tanda(im, 900, "ENTREGADO", h); tanda(az, 1700, "ENTREGADO", j);
    tanda(xc, 30, "DEVUELTO", j); tanda(im, 20, "DEVUELTO", h); tanda(az, 12, "", h); tanda(im, 5, "FALTANTE", j);
    aplicarRemotos(L); registrar("TARIFA", null, {valor: 1600, valorEmp: {Amazon: 2800}}); pintarTodo();
    qSel = "2026-12-2"; pgRepSel = ""; abrirPagos();
  });
  const tot = page.locator("#pgTotOp");
  await expect(tot.locator("tbody tr")).toHaveText([
    /^Xcargo\s*2730\s*2700\s*30\s*0\s*0\s*\$4\.320\.000/, /^iMile\s*925\s*900\s*20\s*0\s*5\s*\$1\.440\.000/, /^Xcargo \+ iMile\s*3655\s*3600\s*50\s*0\s*5\s*\$5\.760\.000\s*3600 × \$1\.600/,
    /Amazon\s*1712\s*1700\s*0\s*12\s*0\s*\$4\.760\.000/, /Total\s*5367\s*5300\s*50\s*12\s*5\s*\$10\.520\.000/]);
  await expect(page.locator("#pgTot .kpi").nth(0)).toContainText("5300");
  await expect(page.locator("#pgTot .kpi").nth(1)).toContainText("$10.520.000");
  // Va entre los totales y las tarjetas; nada se sale (tampoco los valores de más de $10 millones).
  for (const [w, h] of [[360, 800], [412, 915], [880, 1360], [1366, 900]]) {
    await page.setViewportSize({ width: w, height: h });
    const fuera = await page.evaluate(() => [...document.querySelectorAll("#pgTotOp th,#pgTotOp td,#pgTot .kpi b")].filter(e => {
      const c = e.closest("#pgTotOp,.kpi").getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect();
      return b.width && (b.right > c.right - 3 || b.left < c.left + 3 || e.scrollWidth > e.clientWidth + 1); }).map(e => e.textContent));
    expect(fuera, `ancho ${w}`).toEqual([]);
    if (process.env.CAPTURAS_DIR) for (const m of ["dark", "light"]) { await page.emulateMedia({ colorScheme: m }); await page.locator("#pgTot").evaluate(e => e.scrollIntoView({block: "start"})); await page.screenshot({ path: `${process.env.CAPTURAS_DIR}/total-${m}-${w}.png` }); }
  }
  // Con un repartidor elegido sobra: su tarjeta ya lo dice.
  await page.locator("#pgRep").selectOption({ label: "Javier" });
  await expect(page.locator("#pgTotOp")).toHaveCount(0);
  await expect(page.locator(".pgCard")).toHaveCount(1);
  expect(errs).toEqual([]);
});

// v3.31: las cifras de la captura de Camilo (Angel Bernal, 16–31 dic): Xcargo, iMile, la suma de los dos y el total de llevados con Amazon.
test("Xcargo e iMile por separado, debajo su suma, y el total incluye Amazon; con uno solo sale con su nombre", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await page.clock.setFixedTime(new Date("2026-12-31T10:38:00-05:00"));
  await A.entrar(page); await A.agregarRep(page, "Angel"); await A.agregarRep(page, "Solo");
  const a = await page.evaluate(() => {
    const [a, b] = ["Angel", "Solo"].map(n => repsActivos().find(r => r.nombre === n).rid), L = []; let k = 0;
    const ev = (tipo, guia, d, h) => L.push({id: crypto.randomUUID(), at: new Date("2026-12-18T" + h + ":00-05:00").toISOString(), tipo, guia, d, por: "Luis", dev: "x"});
    const tanda = (hacer, n, fin, rid = a) => { for(let i = 0; i < n; i++){ const g = hacer(10000 + ++k); ev("RECIBIDO", g, {}, "07:00"); ev("ASIGNADO", g, {rid}, "09:00"); ev(fin, g, {rid}, "20:00"); } };
    const xc = i => "26154446024" + i, im = i => "60123456" + i, az = i => "SKAMZUS01318" + i, sin = i => "ZZ" + i;
    tanda(xc, 439, "ENTREGADO"); tanda(xc, 10, "DEVUELTO"); tanda(xc, 2, "FALTANTE"); tanda(im, 156, "ENTREGADO"); tanda(im, 4, "DEVUELTO");
    tanda(az, 243, "ENTREGADO"); tanda(az, 3, "DEVUELTO"); tanda(sin, 2, "ENTREGADO"); tanda(im, 3, "ENTREGADO", b);
    aplicarRemotos(L); registrar("TARIFA", null, {valor: 1600, valorEmp: {Amazon: 2800}}); pintarTodo();
    qSel = "2026-12-2"; pgRepSel = a; abrirPagos(); return a;
  });
  const filas = page.locator(".pgCard .pgOps tbody tr");
  await expect(filas).toHaveText([/^Xcargo\s*451\s*439\s*10\s*0\s*2\s*\$702\.400/, /^iMile\s*160\s*156\s*4\s*0\s*0\s*\$249\.600/, /^Xcargo \+ iMile\s*611\s*595\s*14\s*0\s*2\s*\$952\.000\s*595 × \$1\.600/, /Amazon\s*246\s*243\s*3\s*0\s*0\s*\$680\.400/, /Sin operador\s*2\s*2\s*0\s*0\s*0\s*\$3\.200/, /Total\s*859\s*840\s*17\s*0\s*2\s*\$1\.635\.600/]);
  const DIR = process.env.CAPTURAS_DIR;
  for (const [w, h] of [[360, 800], [412, 915], [880, 1360], [1366, 900]]) { await page.setViewportSize({ width: w, height: h });
    expect(await page.evaluate(() => { const t = document.querySelector(".pgCard .pgOps"), c = t.parentElement.getBoundingClientRect(); return [...t.querySelectorAll("th,td,small")].every(e => e.getBoundingClientRect().right <= c.right + 1); }), `ancho ${w}`).toBe(true);
    if (DIR && w < 1366) await page.locator(".pgCard").screenshot({ path: `${DIR}/angel-${w}.png` }); }
  if (DIR) { const b64 = await page.evaluate(async a => { const b = await imagenLiq(datosLiq(a, "2026-12-2")); return await new Promise(r => { const x = new FileReader(); x.onload = () => r(x.result.split(",")[1]); x.readAsDataURL(b); }); }, a); require("fs").writeFileSync(DIR + "/angel-img.png", Buffer.from(b64, "base64")); }
  await page.locator("#pgRep").selectOption({ label: "Solo" });
  await expect(filas).toHaveText([/^iMile\s*3\s*3/]);
  expect(errs).toEqual([]);
});
