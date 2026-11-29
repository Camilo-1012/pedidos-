// v2.60: cada día empieza en cero sin perder nada: lo despachado otro día que sigue en ruta y los cargues abiertos de
// días anteriores se muestran aparte (control); la planilla es la salida de hoy. Nada cambia de estado solo.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

async function conAyer(page){
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  // Movimientos de AYER (como si llegaran de la nube): cargue «Ayer», 3 recibidos y despachados a Jairo.
  await page.evaluate(() => {
    const rid = [...REPS.values()].find(r => r.nombre === "Jairo").rid;
    const ayer = new Date(Date.now() - 864e5); ayer.setHours(10, 0, 0, 0);
    const t = m => new Date(ayer.getTime() + m * 60000).toISOString();
    const ev = (tipo, guia, d, m) => ({id: crypto.randomUUID(), at: t(m), tipo, guia, d, por: "Camilo", dev: "x"});
    const l = "lote-ayer";
    aplicarRemotos([ev("LOTE", null, {lid: l, nombre: "Ayer", emp: "Xcargo", esperado: 0, prov: ""}, 0),
      ...["AY00000001", "AY00000002", "AY00000003"].flatMap((g, i) => [ev("RECIBIDO", g, {lid: l, emp: "Xcargo"}, 1 + i), ev("ASIGNADO", g, {rid}, 10 + i)])]);
    pintarTodo();
  });
}

test("los contadores empiezan en cero; lo de ayer queda aparte y se puede revisar y cerrar sin borrar", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await conAyer(page);
  await expect(page.locator("#stRuta")).toHaveText("0");
  await expect(page.locator("#stAntes")).toHaveText("3");
  await expect(page.locator("#stAntesBox")).toHaveClass(/warn/);

  // Recibir: el cargue de ayer no entra al acumulado de hoy; se avisa y se puede cerrar (reabrible).
  await expect(page.locator("#recAcum .avisoDia")).toContainText("1 cargue(s) abierto(s) de días anteriores (Ayer)");
  await expect(page.locator("#recLote optgroup[label='Abiertos de días anteriores'] option")).toHaveCount(1);
  await A.nuevoLote(page, "Xcargo", "Hoy");
  await page.click("#recScan"); await A.leer(page, "HY00000001"); await A.leer(page, "HY00000002"); await page.click("#scClose");
  await expect(page.locator("#recAcum h3")).toHaveText("Acumulado de hoy · 1 carga(s) abierta(s)");
  await page.click("#recCerrarViejos");
  await A.responder(page, {});
  await expect(page.locator("#recAcum .avisoDia")).toHaveCount(0);
  await expect(page.locator("#recLote optgroup[label^='Cerrados'] option", { hasText: "Ayer" })).toHaveCount(1);
  expect(await page.evaluate(() => ["AY00000001", "AY00000002", "AY00000003"].map(g => paq(g).estado))).toEqual(["RUTA", "RUTA", "RUTA"]);   // no cambió nada

  // Despachar hoy: la tarjeta, los indicadores y la lista separan hoy / días anteriores; la planilla es solo de hoy.
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await page.locator("#desReps button", { hasText: "Jairo" }).click();
  await expect(page.locator("#desReps button", { hasText: "Jairo" })).toContainText("Hoy 0 · días anteriores 3");
  await page.click("#desScan"); await A.leer(page, "HY00000001"); await page.click("#scClose");
  await expect(page.locator("#desReps button", { hasText: "Jairo" })).toContainText("Hoy 1 (1 Xcargo) · días anteriores 3");
  await expect(page.locator("#desKpis .kpi")).toHaveText(["1asignados hoy", "1en ruta de hoy", "3en ruta de días anteriores", "0devueltos hoy", "0entregados hoy"]);
  await expect(page.locator("#desLista li.sepDia")).toHaveText(["Hoy · 1", "De días anteriores (por liquidar) · 3"]);
  await expect(page.locator("#stRuta")).toHaveText("1");
  await page.click("#desPlanilla");
  await expect(page.locator("#planilla .plTb tbody tr:not(.plZona)")).toHaveCount(1);
  await expect(page.locator("#planilla .plAntes")).toContainText("No incluye 3 paquete(s) en ruta de días anteriores");
  expect(await page.evaluate(() => textoPlanilla(REPS.get(prefs.rep), delRepartidor(prefs.rep)))).toContain("Total: 1 (Xcargo 1)");
  await page.keyboard.press("Escape");

  // Devolver: por liquidar «1 + 3» y lista separada.
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await expect(page.locator("#devKpis .kpi").first()).toHaveText("1 + 3por liquidar (hoy + días anteriores)");
  await expect(page.locator("#devLista li.sepDia")).toHaveText(["Hoy · 1", "De días anteriores · 3"]);

  // Tocar «en ruta de días anteriores» muestra quién los tiene y lleva a Devolver.
  await page.click('nav.tabs button[data-v="vRecibir"]');
  await page.click("#stAntesBox");
  await expect(page.locator("#ltBody li[data-rid]")).toContainText("Jairo 33 Xcargo · desde");
  await page.locator("#ltBody li[data-rid]").click();
  await expect(page.locator("#vDevolver")).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("por-dia.png") });
  expect(errs).toEqual([]);
});

test("v2.66: reimprimir la planilla de un día anterior, con la salida y la zona con que salió (aunque ya se entregó)", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Luis");
  const ayer = await page.evaluate(() => {
    registrar("ZONA", null, {zid: "zv", nombre: "Villa Maria", color: "#2f6fdf", cl: [130, 139], kr: [null, null], activa: true});
    registrar("ZONA", null, {zid: "zg", nombre: "Gaitana", color: "#c2185b", cl: [140, 149], kr: [null, null], activa: true});
    const rid = [...REPS.values()].find(r => r.nombre === "Luis").rid;
    const d0 = new Date(Date.now() - 864e5); d0.setHours(10, 0, 0, 0);
    const t = m => new Date(d0.getTime() + m * 60000).toISOString();
    const ev = (tipo, guia, d, m) => ({id: crypto.randomUUID(), at: t(m), tipo, guia, d, por: "Camilo", dev: "x"});
    aplicarRemotos([ev("LOTE", null, {lid: "la", nombre: "Ayer", emp: "Xcargo", esperado: 0, prov: "Daniel"}, 0),
      // 1ª salida Villa Maria: uno con dirección en Gaitana (calle 145) → salió como Villa Maria.
      ...[["RP00000001", 132], ["RP00000002", 145]].flatMap(([g, cl], i) => [ev("RECIBIDO", g, {lid: "la", emp: "Xcargo"}, 1 + i), ev("UBICACION", g, {cl, kr: 100}, 2 + i), ev("ASIGNADO", g, {rid, sal: 1, zsal: "zv", zona: "Villa Maria"}, 10 + i)]),
      // 2ª salida Gaitana.
      ev("RECIBIDO", "RP00000003", {lid: "la", emp: "Xcargo"}, 5), ev("ASIGNADO", "RP00000003", {rid, sal: 2, zsal: "zg", zona: "Gaitana"}, 60),
      ev("ENTREGADO", "RP00000001", {rid}, 200)]);   // ya entregado: igual sale en la reimpresión
    pintarTodo();
    return diaDe(d0.toISOString());
  });
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await page.locator("#desReps button", { hasText: "Luis" }).click();
  await page.click("#desPlanilla");
  await expect(page.locator("#plDia")).toHaveValue(await page.evaluate(() => hoy()));
  await expect(page.locator("#planilla .plTb tbody")).toContainText("Sin paquetes");
  // Cambiar al día de ayer.
  await page.fill("#plDia", ayer); await page.locator("#plDia").dispatchEvent("change");
  await expect(page.locator("#ltBody .salSel button")).toHaveText(["1ª salida · Villa Maria · 2", "2ª salida · Gaitana · 1", "Todas las del día"]);
  await expect(page.locator("#planilla .plSal")).toHaveText("2ª salida · Gaitana");
  await expect(page.locator("#planilla .plReimp")).toContainText("Reimpresión");
  await page.locator("#ltBody .salSel button", { hasText: "1ª salida" }).click();
  await expect(page.locator("#plDia")).toHaveValue(ayer);
  await expect(page.locator("#planilla .plSal")).toHaveText("1ª salida · Villa Maria");
  // Los dos en Villa Maria (la zona con que salieron), aunque uno tenga dirección en Gaitana y otro ya esté entregado.
  expect(await page.locator("#planilla tbody tr:not(.plZona) td:nth-child(5)").allTextContents()).toEqual(["Villa Maria", "Villa Maria"]);
  await expect(page.locator("#planilla .plTbZ tbody tr")).toHaveText(["Villa Maria22", "Total22"]);
  await expect(page.locator("#planilla .plNum b")).toHaveText(new RegExp("^PS-" + ayer.slice(2).replace(/-/g, "") + "-1010-L-S1$"));
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#ltActs button", { hasText: "Excel" }).click()]);
  const h = Object.values(A.leerXlsx(await dl.path()))[0];
  expect(h.slice(1, 3).map(f => [f[1], f[2]])).toEqual([["RP00000001", "Villa Maria"], ["RP00000002", "Villa Maria"]]);
  // Hoy, en la app, el de la 2ª salida sigue en Gaitana; el entregado conserva su zona de salida.
  expect(await page.evaluate(() => [zonaDe(paq("RP00000003")).nombre, zonaDe(paq("RP00000002")).nombre])).toEqual(["Gaitana", "Villa Maria"]);
  expect(errs).toEqual([]);
});

test("v2.67: la imagen para WhatsApp es UNA sola hoja horizontal con la lista en columnas (48 paquetes → 3 columnas)", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "John");
  await page.evaluate(() => {
    registrar("LOTE", null, {lid: "l1", nombre: "L1", emp: "Xcargo", esperado: 0, prov: "Daniel"});
    for(let i = 0; i < 48; i++) registrar("RECIBIDO", "WA" + String(10000000 + i), {lid: "l1", emp: "Xcargo"});
  });
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await page.locator("#desReps button", { hasText: "John" }).click();
  await page.click("#desScan");
  for(let i = 0; i < 48; i++) await A.leer(page, "WA" + String(10000000 + i));
  await page.click("#scClose");
  const tam = async () => page.evaluate(async () => Promise.all((await imagenesPlanilla(datosPlanilla(REPS.get(prefs.rep), 1))).map(async b => { const im = await createImageBitmap(b); return [im.width, im.height]; })));
  // Una sola imagen horizontal: 48 filas en 3 columnas de 16.
  const [[w, h], ...resto] = await tam();
  expect(resto).toEqual([]);
  expect(w).toBeGreaterThan(h);
  expect(w).toBe(40 + 560 + 28 + 3 * 760 + 2 * 28 + 40);
  // Pocos paquetes: una columna, igual horizontal.
  const corto = await page.evaluate(async () => { const d = datosPlanilla(REPS.get(prefs.rep), 1); d.ps = d.ps.slice(0, 3); const b = await imagenesPlanilla(d); const im = await createImageBitmap(b[0]); return [b.length, im.width > im.height]; });
  expect(corto).toEqual([1, true]);
  expect(errs).toEqual([]);
});
