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
