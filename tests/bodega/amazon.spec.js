// v3.11: guías de Amazon (SKAMZUS + números) como empresa propia y con su propia tarifa en Pagos, liquidación,
// planilla de pago del día y «Mis pagos». Sin paquetes Amazon todo queda igual que antes.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");
const R = require("../ayuda");

const AMZ = ["SKAMZUS01318800001", "SKAMZUS01347325002", "SKAMZUS01333274003"];

test("Amazon: se reconoce por la guía aunque el cargue sea «Otra»", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  expect(await page.evaluate(() => [empresaPorGuia("SKAMZUS01318800123"), empresaPorGuia("SKAMZUS0131"), empresaPorGuia("2615444602485191"), guiaRara("SKAMZUS01318800123"), EMPRESAS.includes("Amazon")]))
    .toEqual(["Amazon", "", "Xcargo", false, true]);
  await A.nuevoLote(page, "Otra", "Amazon 18 dic");
  await page.click("#recScan");
  await A.leer(page, AMZ[0]);
  await page.click("#scClose");
  expect(await page.evaluate(g => paq(g).emp, AMZ[0])).toBe("Amazon");
  expect(errs).toEqual([]);
});

test("Amazon: también CO + números + CA o PD (listado real del 21/12), al importar y lo que ya estaba como «Otra»", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  const casos = {CO2681925CA: "Amazon", CO02708217PD: "Amazon", SKAMZUS0136305934: "Amazon", CO2681925: "", CO268192CA: "", CO2681925XX: "", CO2707589CASKAMZUS0135595407: "", ML273991151MH: "Prochip"};
  expect(await page.evaluate(gs => Object.fromEntries(gs.map(g => [g, empresaPorGuia(g)])), Object.keys(casos))).toEqual(casos);
  expect(await page.evaluate(() => { prefs.avisoRaras = true; const r = [guiaRara("CO2681925CA"), guiaRara("CO02708217PD"), guiaRara("CO2707589CASKAMZUS0135595407")]; prefs.avisoRaras = false; return r; })).toEqual([false, false, true]);
  // Archivo sin encabezado (como el real): la primera fila también es una guía y no se pierde.
  await page.click("#recManifiesto");
  await page.setInputFiles("#imFile", {name: "21-12-2026 Amazon.csv", mimeType: "text/csv", buffer: Buffer.from("CO2681925CA\nSKAMZUS0136305934\nCO02708217PD\nCO2675714CA\nFVD\nCO2675714CA\n")});
  await expect(page.locator("#imPaso2 .kpi").first()).toContainText("4");
  await page.selectOption("#imProv", ""); await page.fill("#imProvN", "Amazon prov");
  await page.selectOption("#imEmp", "Otra");
  await page.click("#imOk");
  expect(await page.evaluate(() => [...PAQ.values()].map(p => p.guia + " " + p.emp + " " + claseTarifa(p)).sort()))
    .toEqual(["CO02708217PD Amazon Amazon", "CO2675714CA Amazon Amazon", "CO2681925CA Amazon Amazon", "SKAMZUS0136305934 Amazon Amazon"]);
  // Guardada antes como «Otra» (versión anterior): pasa sola a Amazon.
  expect(await page.evaluate(() => { registrar("RECIBIDO", "CO2685901CA", {emp: "Otra"}); return paq("CO2685901CA").emp; })).toBe("Amazon");
  expect(errs).toEqual([]);
});

test("Amazon con tarifa propia: Pagos, pagar por clase, pendiente, deshacer, liquidación, día y «Mis pagos»", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await A.nuevoLote(page, "Xcargo", "L1");
  await page.click("#recScan");
  for (let i = 1; i <= 3; i++) await A.leer(page, "PG0000000" + i);
  await page.click("#scClose");
  await A.nuevoLote(page, "Otra", "Amazon");
  await page.click("#recScan");
  for (const g of AMZ) await A.leer(page, g);
  await page.click("#scClose");
  // Jairo: 3 Xcargo + 2 Amazon entregados; la 3.ª Amazon sigue en ruta.
  await page.evaluate(amz => {
    const j = repsActivos().find(r => r.nombre === "Jairo").rid;
    ["PG00000001", "PG00000002", "PG00000003", ...amz].forEach(g => registrar("ASIGNADO", g, {rid: j}));
    ["PG00000001", "PG00000002", "PG00000003", amz[0], amz[1]].forEach(g => registrar("ENTREGADO", g, {rid: j}));
    pintarTodo();
  }, AMZ);
  await A.menu(page, "btnPagos");
  await page.locator("#pgQ").selectOption(await page.evaluate(() => quincenaDe(new Date().toISOString())));
  const card = () => page.locator(".pgCard", { hasText: "Jairo" });
  // Sin tarifa de Amazon: paga la general (mismo valor que antes) y se ve el desglose.
  await expect(page.locator("#pgTarifaAmazon")).toHaveText("$1.600");
  await expect(card().locator(".pgValor")).toHaveText("$8.000");
  await expect(card()).toContainText("2 × $1.600");
  // Tarifa de Amazon: $2.500; la general no cambia.
  page.once("dialog", d => d.accept("2500"));
  await page.locator("button[data-tarifa=Amazon]").click();
  await expect(page.locator("#pgTarifa")).toHaveText("$1.600");
  await expect(page.locator("#pgTarifaAmazon")).toHaveText("$2.500");
  await expect(card().locator(".pgValor")).toHaveText("$9.800");
  await expect(card()).toContainText("2 × $2.500");
  await expect(card().locator(".pgOps tbody tr")).toHaveText([/Xcargo\s*3\s*3\s*0\s*0\s*\$4\.800/, /Amazon\s*3\s*2\s*0\s*1\s*\$5\.000/, /Total\s*6\s*5\s*0\s*1\s*\$9\.800/]);
  // El evento lleva también la general vigente (un celular con versión anterior no la cambia).
  expect(await page.evaluate(() => [...EV.values()].filter(e => e.tipo === "TARIFA").map(e => e.d))).toEqual([{valor: 1600, valorEmp: {Amazon: 2500}}]);
  // Marcar pagado: guarda cuántos de cada tarifa.
  page.once("dialog", d => d.accept());
  await card().locator("button", { hasText: "Marcar pagado $9.800" }).click();
  await expect(card()).toContainText("Pagado: 5 = $9.800 · ✓ al día");
  expect(await page.evaluate(() => PAGOS[0].porT)).toEqual({"": 3, Amazon: 2});
  // Llega la 3.ª Amazon: pendiente 1 a la tarifa de Amazon.
  await page.evaluate(g => { registrar("ENTREGADO", g, {rid: repsActivos().find(r => r.nombre === "Jairo").rid}); abrirPagos(); }, AMZ[2]);
  await expect(card()).toContainText("Pendiente: 1 = $2.500");
  // Subir la general no cambia lo ya pagado ni lo pendiente de Amazon.
  page.once("dialog", d => d.accept("2000"));
  await page.click("#pgCambiar");
  await expect(card()).toContainText("Pendiente: 1 = $2.500");
  await expect(card().locator(".pgValor")).toHaveText("$13.500");   // 3 × 2.000 + 3 × 2.500
  // Deshacer el pago: todo vuelve a quedar pendiente.
  page.once("dialog", d => d.accept());
  await card().locator("button", { hasText: "Deshacer último pago" }).click();
  await expect(card()).toContainText("Pendiente: 6 = $13.500");
  // Liquidación: tarifas, desglose y valor por día = total.
  const q = await page.evaluate(() => quincenaDe(new Date().toISOString()));
  const liq = await page.evaluate(q => { const d = datosLiq(repsActivos().find(r => r.nombre === "Jairo").rid, q); return {tar: d.tarTxt, dias: d.dias.reduce((a, x) => a + x[4], 0), valor: d.s.valor, txt: textoLiq(d)}; }, q);
  expect(liq.tar).toBe("$2.000 · Amazon $2.500");
  expect(liq.dias).toBe(13500); expect(liq.valor).toBe(13500);
  expect(liq.txt).toContain("3 × $2.000 + 3 Amazon × $2.500 = $13.500");
  await card().locator("button", { hasText: "Liquidación" }).click();
  await expect(page.locator("#planilla")).toContainText("$2.000 · Amazon $2.500");
  await expect(page.locator("#planilla .plPie")).toContainText("3 × $2.000 + 3 Amazon × $2.500 = $13.500");
  // Planilla de pago del día y lo que se publica en «Mis pagos».
  const dia = await page.evaluate(q => { const rid = repsActivos().find(r => r.nombre === "Jairo").rid, d = datosDiaPago(rid, q, diaDe(new Date().toISOString()));
    const sn = snapLiq(rid, q); return {valor: d.valor, amz: d.filas.filter(x => x.emp === "Amazon").map(x => x.valor), snapDia: sn.dias[0][5], tar: sn.tarTxt}; }, q);
  expect(dia).toEqual({valor: 13500, amz: [2500, 2500, 2500], snapDia: 13500, tar: "$2.000 · Amazon $2.500"});
  expect(errs).toEqual([]);
});

test("sin Amazon todo queda igual: misma tarifa, mismo texto y pago sin clases nuevas", async ({ page }) => {
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await A.nuevoLote(page, "Xcargo", "L1");
  await page.click("#recScan"); await A.leer(page, "PG00000001"); await A.leer(page, "PG00000002"); await page.click("#scClose");
  await page.evaluate(() => { const j = repsActivos().find(r => r.nombre === "Jairo").rid; ["PG00000001", "PG00000002"].forEach(g => { registrar("ASIGNADO", g, {rid: j}); registrar("ENTREGADO", g, {rid: j}); }); });
  const r = await page.evaluate(() => { const s = resumenQuincena(repsActivos()[0].rid, quincenaDe(new Date().toISOString())); return {v: s.valor, p: s.pendV, t: txtEntregados(s.tar, s.n), tar: txtTarifas(s.tar)}; });
  expect(r).toEqual({v: 3200, p: 3200, t: "2 entregado(s) × $1.600", tar: "$1.600"});
});

test("Ruta: SKAMZUS + números es Amazon y «Mis pagos» muestra el valor del día publicado", async ({ page }) => {
  await R.entrar(page);
  expect(await page.evaluate(() => [empDeGuia("skamzus01318800123"), empDeGuia("SKAMZUS01318800123"), empDeGuia("2615444602485191"), empDeGuia("co2681925ca"), empDeGuia("CO02708217PD"), empDeGuia("CO2681925")])).toEqual(["Amazon", "Amazon", "Xcargo", "Amazon", "Amazon", ""]);
  expect(await page.evaluate(() => [mpTarifa({tarifa: 1600}), mpTarifa({tarifa: 1600, tarTxt: "$1.600 · Amazon $2.500"})])).toEqual(["$ 1.600", "$1.600 · Amazon $2.500"]);
});
