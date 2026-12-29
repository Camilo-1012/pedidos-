// v3.29: ingresos por proveedor (semana, quincena, mes, fechas): cada guía una vez, reingresos aparte, sin escanear,
// cargues repetidos, un solo proveedor, periodos viejos incompletos hasta traerlos de la nube, y nube = celular.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda"), N = require("./nube");
test.use({ timezoneId: "America/Bogota" });
const HOY = new Date("2026-12-29T17:00:00-05:00");
const foto = async (page, n) => { if(process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS_DIR || "/tmp"}/${n}.png` }); };
let k = 0;
const ev = (dia, hora, tipo, guia, d, id) => ({ id: id || `00000000-0000-4000-8000-${String(++k).padStart(12, "0")}`, at: new Date(`2026-${dia}T${hora}:00-05:00`).toISOString(), tipo, guia, d: d || {}, por: "Luis", dev: "otro" });
const xc = n => "26012295747" + String(n).padStart(5, "0"), im = n => "48210000" + String(n).padStart(5, "0"), az = n => "SKAMZUS0134" + String(n).padStart(6, "0");
function datos(){
  k = 0; const L = [];
  const lote = (dia, lid, prov) => L.push(ev(dia, "06:00", "LOTE", null, { lid, nombre: `${prov} ${dia}`, emp: "Xcargo", prov, esperado: 0 }));
  lote("12-14", "l1", "Daniel"); lote("12-16", "l2", "Daniel"); lote("12-22", "l3", "Javier"); lote("12-28", "l4", "Daniel"); lote("12-29", "l5", "Javier");
  const imp = (dia, lid, g) => { L.push(ev(dia, "07:00", "ESPERADO", g, { lid })); L.push(ev(dia, "07:01", "RECIBIDO", g, { lid, al_importar: true })); };
  imp("12-14", "l1", xc(1)); imp("12-14", "l1", xc(2));                       // quincena 1–15
  imp("12-16", "l2", xc(3)); imp("12-16", "l2", xc(4)); imp("12-16", "l2", im(1));
  L.push(ev("12-22", "08:00", "RECIBIDO", az(1), { lid: "l3" }));             // escaneada sin listado
  L.push(ev("12-22", "23:30", "RECIBIDO", az(2), { lid: "l3" }));             // 23:30 en Bogotá = otro día en UTC
  imp("12-28", "l4", xc(5)); L.push(ev("12-28", "07:00", "ESPERADO", xc(6), { lid: "l4" }));   // xc6 no llegó
  L.push(ev("12-28", "07:00", "ESPERADO", xc(3), { lid: "l4" }));             // repetida: ya ingresó el 16
  // xc3: despachada, devuelta y confirmada: NO suma otra vez. xc4: entregada y vuelta a recibir = reingreso.
  L.push(ev("12-17", "09:00", "ASIGNADO", xc(3), { rid: "r1" }), ev("12-17", "18:00", "DEVUELTO", xc(3), { rid: "r1" }), ev("12-18", "08:00", "RECIBIDO", xc(3), { lid: "l2", confirma: true }));
  L.push(ev("12-17", "09:00", "ASIGNADO", xc(4), { rid: "r1" }), ev("12-17", "18:00", "ENTREGADO", xc(4), { rid: "r1" }), ev("12-29", "08:00", "RECIBIDO", xc(4), { lid: "l5" }));
  // Mal cargada y anulada: no cuenta.
  L.push(ev("12-29", "08:00", "RECIBIDO", xc(9), { lid: "l5" }, "00000000-0000-4000-9000-000000000009"), ev("12-29", "08:05", "ANULAR", xc(9), { ref: "00000000-0000-4000-9000-000000000009" }));
  L.push(ev("12-29", "09:00", "RECIBIDO", im(2), { lid: "l5" }));
  return L;
}
const tabla = (page, c) => page.locator(`#planilla ${c} tbody tr`).evaluateAll(l => l.map(tr => [...tr.children].map(x => (x.querySelector("b") || x).textContent.trim()).join("|")));

test("quincena, semana, mes y proveedor: cada guía una vez y los totales cuadran", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await page.clock.setFixedTime(HOY);
  await A.entrar(page);
  await page.evaluate(l => { aplicarRemotos(l); pintarTodo(); }, datos());
  const antes = await page.evaluate(() => EV.size);
  await foto(page, "ing-0-recibir");
  await A.menu(page, "btnIngresos");
  await expect(page.locator("#ltTitle")).toHaveText("Ingresos por proveedor");
  await expect(page.locator("#ingPer")).toHaveText("16–31 dic 2026");
  await expect(page.locator("#ingSig")).toBeDisabled();
  // Proveedor | Xcargo | iMile | Amazon | Total | Sin escanear
  expect(await tabla(page, ".ingProv")).toEqual(["Daniel|3|1|0|4|2", "Javier|0|1|2|3|0", "Total|3|2|2|7|2"]);
  expect(await tabla(page, ".ingDias")).toEqual(["mié 16 dic|3|0|3", "mar 22 dic|0|2|2", "lun 28 dic|1|0|1", "mar 29 dic|0|1|1", "Total|4|3|7"]);
  // Cargue | Listado | Ingresó | Ya estaban | No llegó
  expect(await tabla(page, ".ingCarg")).toEqual(["Daniel 12-16|3|3|—|—", "Javier 12-22|—|2|—|—", "Daniel 12-28|3|1|1|1", "Javier 12-29|—|1|—|—", "Total||7||"]);
  await expect(page.locator("#planilla .plRes")).toContainText("1volvieron a ingresar (no se suman)");
  await expect(page.locator("#ingFalta")).toHaveCount(0);
  await foto(page, "ing-1-quincena");
  // No desborda el celular.
  expect(await page.locator("#dlgLista").evaluate(d => d.scrollWidth <= d.clientWidth + 1)).toBe(true);

  // Tocar un número → guías → volver.
  await page.locator('.ingProv button.ingN[data-pv="Javier"][data-emp="Amazon"]').click();
  await expect(page.locator("#ltTitle")).toHaveText("Ingresos (2)");
  await expect(page.locator("#dlgLista")).not.toHaveClass(/conPlanilla/);
  await expect(page.locator("#ingLista li")).toHaveCount(2);
  await page.locator("#ltActs button", { hasText: "Volver a Ingresos" }).click();

  // Semana (lunes a domingo) y la anterior.
  await page.click('button[data-ing="sem"]');
  await expect(page.locator("#ingPer")).toHaveText("Semana 28 dic 2026 – 3 ene 2027");
  expect((await tabla(page, ".ingProv")).pop()).toBe("Total|1|1|2|1");
  await page.click("#ingAnt");
  await expect(page.locator("#ingPer")).toHaveText("Semana 21 dic 2026 – 27 dic 2026");
  expect(await tabla(page, ".ingProv")).toEqual(["Javier|2|2|0"]);
  await page.click("#ingSig");
  // Mes = suma de las dos quincenas (2 + 7).
  await page.click('button[data-ing="mes"]');
  await expect(page.locator("#ingPer")).toHaveText("Diciembre 2026");
  expect((await tabla(page, ".ingProv")).pop()).toBe("Total|5|2|2|9|4");
  await foto(page, "ing-2-mes");
  // Un solo proveedor.
  await page.selectOption("#ingProv", "Javier");
  expect(await tabla(page, ".ingProv")).toEqual(["Javier|1|2|3|0"]);
  expect((await tabla(page, ".ingCarg")).map(x => x.split("|")[0])).toEqual(["Javier 12-22", "Javier 12-29", "Total"]);
  await page.selectOption("#ingProv", "*");
  // Excel.
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#ltActs button", { hasText: "Excel" }).click()]);
  expect(dl.suggestedFilename()).toBe("ingresos-2026-12-01-a-2026-12-31.xlsx");
  if(process.env.CAPTURAS) await dl.saveAs((process.env.CAPTURAS_DIR || "/tmp") + "/ingresos.xlsx");
  const x = A.leerXlsx(await dl.path());
  expect(Object.keys(x)).toEqual(["Por proveedor", "Por día", "Por cargue", "Guías"]);
  expect(x["Por proveedor"].pop()).toEqual(["TOTAL", 5, 2, 2, 9, 4]);
  expect(x["Guías"].filter(f => /^(\d{13,16}|SKAMZUS)/.test(String(f[0]))).length).toBe(9);
  // Fechas libres.
  await page.click('button[data-ing="fec"]');
  await page.fill("#ingDesde", "2026-12-22"); await page.fill("#ingHasta", "2026-12-22"); await page.locator("#ingHasta").blur();
  expect(await tabla(page, ".ingProv")).toEqual(["Javier|2|2|0"]);
  // Solo lectura: no registró nada.
  expect(await page.evaluate(() => EV.size)).toBe(antes);
  await page.keyboard.press("Escape");
  await page.click('nav.tabs button[data-v="vRecibir"]'); await page.click("#recIngresos");
  await expect(page.locator("#ltTitle")).toHaveText("Ingresos por proveedor");
  if(process.env.CAPTURAS){ await page.click('button[data-ing="qui"]'); await page.setViewportSize({ width: 1366, height: 900 }); await foto(page, "ing-3-pc"); }
  expect(errs).toEqual([]);
});

test("cambio de proveedor del cargue y cambio de año en la semana y la quincena", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await page.clock.setFixedTime(HOY);
  await A.entrar(page);
  await page.evaluate(l => { aplicarRemotos(l); pintarTodo(); }, [...datos(), ev("12-29", "10:00", "LOTE", null, { lid: "l3", nombre: "Corregido", emp: "Xcargo", prov: "Daniel" })]);
  expect(await page.evaluate(() => datosIng({ t: "qui", desde: "2026-12-16", hasta: "2026-12-31", prov: null }).provs.map(p => [p.pv, p.n]))).toEqual([["Daniel", 6], ["Javier", 1]]);
  expect(await page.evaluate(() => [rangoIng("sem", "2027-01-03"), rangoIng("sem", "2027-01-04"), rangoIng("qui", "2027-02-20"), rangoIng("mes", "2028-02-10"), moverIng({ t: "qui", desde: "2027-01-01", hasta: "2027-01-15" }, -1), moverIng({ t: "mes", desde: "2026-12-01", hasta: "2026-12-31" }, 1)]))
    .toEqual([["2026-12-28", "2027-01-03"], ["2027-01-04", "2027-01-10"], ["2027-02-16", "2027-02-28"], ["2028-02-01", "2028-02-29"], ["2026-12-16", "2026-12-31"], ["2027-01-01", "2027-01-31"]]);
  expect(errs).toEqual([]);
});

test("periodo viejo: avisa que está incompleto y «Traer de la nube» da lo mismo que daba el celular completo", async ({ page }) => {
  const errs = A.vigilarErrores(page), nube = N.crearNube();
  await page.clock.setFixedTime(new Date("2027-02-05T10:00:00-05:00"));
  // Movimientos que ya estaban en la nube; el servidor los guardó hace más de 30 días (este celular no los baja).
  datos().forEach(e => nube.eventos.push({ ...e, seq: ++nube.seq, srv_at: e.at }));
  await N.conectarNube(page.context(), nube);
  await A.entrar(page, "Camilo", A.PIN, true);
  await A.menu(page, "btnTeam");
  await page.fill("#tmEmail", "admin@b.co"); await page.fill("#tmPass", "clave1"); await page.click("#tmConnect");
  await expect(page.locator("#tmOn")).toBeVisible();
  await page.locator("#dlgTeam .dlgHead button").click();
  await A.menu(page, "btnIngresos");
  await page.click('button[data-ing="mes"]');
  await page.click("#ingAnt"); await page.click("#ingAnt");
  await expect(page.locator("#ingPer")).toHaveText("Diciembre 2026");
  await expect(page.locator("#ingFalta")).toContainText("INCOMPLETO");
  await expect(page.locator("#planilla .ingMal")).toBeVisible();
  await foto(page, "ing-4-incompleto");
  await page.click("#ingNube");
  await expect(page.locator("#ingFalta")).toHaveCount(0);
  await expect(page.locator("#planilla .plPie")).toContainText("Incluye datos de la nube");
  expect(await tabla(page, ".ingProv")).toEqual(["Daniel|5|1|0|6|4", "Javier|0|1|2|3|0", "Total|5|2|2|9|4"]);
  // Las guías que el celular no tiene se listan igual.
  await page.locator('.ingProv tr.plTot button.ingN[data-emp="*"]').click();
  await expect(page.locator("#ingLista li")).toHaveCount(9);
  await expect(page.locator("#ingLista")).toContainText("solo en la nube");
  // Enero no arrastra lo de diciembre: xc1 vuelta a recibir en enero sin haber salido no es un ingreso nuevo.
  nube.eventos.push({ ...ev("12-14", "07:00", "RECIBIDO", xc(1), { lid: "l1" }), at: "2027-01-04T15:00:00.000Z", seq: ++nube.seq, srv_at: "2027-01-04T15:00:00.000Z" });
  await page.locator("#ltActs button", { hasText: "Volver a Ingresos" }).click();
  await page.click("#ingSig"); await expect(page.locator("#ingPer")).toHaveText("Enero 2027");
  await page.click("#ingNube");
  await expect(page.locator("#planilla .plPie")).toContainText("Incluye datos de la nube");
  await expect(page.locator("#planilla .plRes .tot b")).toHaveText("0");
  // Sin señal: avisa y no se daña.
  nube.caida = true; await page.click("#ingNube");
  await expect(page.locator("#ingNube")).toBeEnabled();
  expect(errs).toEqual([]);
});
