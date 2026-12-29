// v2.65: devolución olvidada después de liquidar (pasa de entregado a devuelto y sale de pagos) e historial de
// devoluciones con filtros (fechas, repartidor, motivo, proveedor, guía), dónde está hoy el paquete y Excel.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

test("devolución después de liquidar e historial de devoluciones para reclamos", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo"); await A.agregarRep(page, "Leydi");
  await A.nuevoLote(page, "Xcargo", "L1");
  const gs = ["HD00000001", "HD00000002", "HD00000003", "HD00000004"];
  await page.click("#recScan"); for(const g of gs) await A.leer(page, g); await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "Jairo");
  await page.click("#desScan"); for(const g of gs.slice(0, 3)) await A.leer(page, g); await page.click("#scClose");
  await A.elegirRep(page, "desReps", "Leydi");
  await page.click("#desScan"); await A.leer(page, "HD00000004"); await page.click("#scClose");

  // Jairo: devuelve HD1 (Dirección errada) y se liquida (HD2 y HD3 entregados).
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await A.elegirRep(page, "devReps", "Jairo");
  await page.selectOption("#devMotivo", "Dirección errada");
  await page.click("#devScan"); await A.leer(page, "HD00000001"); await page.click("#scClose");
  await page.click("#devCerrar"); await page.click("#ltActs button.primary");
  await expect(page.locator("#dlgLista")).toBeHidden();
  expect(await page.evaluate(() => paq("HD00000002").estado)).toBe("ENTREGADO");
  const entJairo = () => page.evaluate(() => entregadosDe(repsActivos().find(r => r.nombre === "Jairo").rid).length);
  expect(await entJairo()).toBe(2);
  // Se olvidó HD2: después de liquidar se escanea en Devolver → pregunta y queda devuelto; sale de pagos.
  await page.selectOption("#devMotivo", "Rechazado por el cliente");
  await page.click("#devScan");
  const q = A.leer(page, "HD00000002");
  // v3.02: es una devolución no descargada (se cerró como entregada al liquidar): lo dice y la marca (d.nd).
  await expect(page.locator("#scAsk")).toContainText("HD00000002 figura entregada por Jairo");
  await expect(page.locator("#scAsk")).toContainText("es una devolución que no se descargó. ¿Registrarla como devuelta por Jairo?");
  await page.click("#scAskYes");
  expect((await q).txt).toBe("Devuelta · Rechazado por el cliente · no se había descargado (era de Jairo)");
  await page.click("#scClose");
  expect(await page.evaluate(() => [paq("HD00000002").estado, paq("HD00000002").esDev, repNombre(paq("HD00000002").ultRid)])).toEqual(["BODEGA", true, "Jairo"]);
  expect(await entJairo()).toBe(1);
  // Leydi: HD4 marcada Devolución en la liquidación (motivo por defecto: el elegido en Devolver).
  await A.elegirRep(page, "devReps", "Leydi");
  await page.click("#devCerrar");
  await page.selectOption('#ltBody select[data-guia="HD00000004"]', "DEVUELTO");
  await page.click("#ltActs button.primary"); await A.responder(page, {});

  // Historial.
  await page.click("#devHist");
  await expect(page.locator("#ltTitle")).toHaveText("Historial de devoluciones");
  await expect(page.locator("#hdN")).toHaveText("3 devolución(es) · 3 Xcargo");
  const filas = page.locator("#hdLista li.paq");
  await expect(filas).toHaveCount(3);
  await expect(filas.nth(0)).toContainText("HD00000004");
  await expect(filas.nth(0)).toContainText(/Rechazado por el cliente · repartidor Leydi · registró Camilo \(en la liquidación\)/);
  await expect(filas.nth(1)).toContainText(/HD00000002.*Rechazado por el cliente · repartidor Jairo/s);
  await expect(filas.nth(2)).toContainText("Hoy: En bodega (devuelto)");
  // Filtros.
  await page.selectOption("#hdRep", { label: "Jairo" });
  await expect(page.locator("#hdN")).toHaveText("2 devolución(es) · 2 Xcargo");
  await page.selectOption("#hdMot", "Dirección errada");
  await expect(filas).toHaveCount(1);
  await page.selectOption("#hdMot", ""); await page.selectOption("#hdRep", "");
  await page.fill("#hdGuia", "0004");
  await expect(filas).toHaveCount(1);
  await page.fill("#hdGuia", "");
  await page.fill("#hdDe", "2020-01-01"); await page.fill("#hdA", "2020-01-31"); await page.locator("#hdA").dispatchEvent("change");
  await expect(page.locator("#hdLista")).toContainText("No hay devoluciones con esos filtros.");
  await page.fill("#hdA", await page.evaluate(() => hoy())); await page.locator("#hdA").dispatchEvent("change");
  await expect(filas).toHaveCount(3);
  // Excel.
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#ltActs button", { hasText: "Excel" }).click()]);
  const hoja = A.leerXlsx(await dl.path())["Devoluciones"];
  expect(hoja[0]).toEqual(["Fecha y hora", "Guía", "Empresa", "Proveedor", "Repartidor", "Motivo", "Registró", "En liquidación", "Dónde está hoy"]);
  expect(hoja.slice(1, 4).map(f => [f[1], f[4], f[5], f[7] || ""])).toEqual([["HD00000004", "Leydi", "Rechazado por el cliente", "Sí"], ["HD00000002", "Jairo", "Rechazado por el cliente", ""], ["HD00000001", "Jairo", "Dirección errada", ""]]);
  await page.screenshot({ path: test.info().outputPath("historial.png") });

  // v3.27: imprimir / PDF con los filtros puestos; al volver se conservan.
  await page.selectOption("#hdRep", { label: "Jairo" });
  await page.click("#hdImprimir");
  await expect(page.locator("#planilla h1")).toHaveText("Historial de devoluciones");
  await expect(page.locator("#planilla .plInfo")).toContainText("Jairo");
  await expect(page.locator("#planilla .hdTabla tbody tr")).toHaveCount(2);
  await expect(page.locator("#planilla .hdTabla tbody tr").first()).toContainText(/HD00000002.*Rechazado por el cliente.*Jairo.*En bodega \(devuelto\)/s);
  await page.evaluate(() => { window.__imp = 0; window.print = () => { window.__imp++; }; });
  await page.locator("#ltActs button", { hasText: "Imprimir / PDF" }).click();
  expect(await page.evaluate(() => window.__imp)).toBe(1);
  await page.screenshot({ path: test.info().outputPath("historial-imprimir.png") });
  await page.pdf({ path: test.info().outputPath("historial.pdf"), preferCSSPageSize: true });
  await page.locator("#ltActs button", { hasText: "Volver a los filtros" }).click();
  await expect(page.locator("#hdN")).toHaveText("2 devolución(es) · 2 Xcargo");
  await expect(page.locator("#dlgLista")).not.toHaveClass(/conPlanilla/);
  // Más de 50 (tope de la lista en pantalla): al imprimir salen todas.
  await page.evaluate(() => {
    const rid = repsActivos().find(r => r.nombre === "Jairo").rid, lid = paq("HD00000001").recLote;
    for(let i = 0; i < 60; i++){ const g = "HE" + String(i).padStart(8, "0"); registrar("RECIBIDO", g, {lid, emp: "Xcargo"}); registrar("ASIGNADO", g, {rid}); registrar("DEVUELTO", g, {rid, motivo: "No estaba"}); }
    pintarHist();
  });
  await page.click("#hdImprimir");
  await expect(page.locator("#planilla .hdTabla tbody tr")).toHaveCount(62);
  await page.pdf({ path: test.info().outputPath("historial-62.pdf"), preferCSSPageSize: true });
  await page.locator("#ltActs button", { hasText: "Volver a los filtros" }).click();
  // Anexar guías puntuales: una sin devolución (puesta en 0), una repetida y una que no existe.
  await page.fill("#hdGuia", "HD0000000");
  const movs = await page.evaluate(() => {
    registrar("RECIBIDO", "SKAMZUS0136004941", {lid: paq("HD00000001").recLote, emp: "Amazon"});
    registrar("FALTANTE", "SKAMZUS0136004941", {aj: "AJ-261226-1047-C", motivo: "Conteo físico"}); return EV.size; });
  await page.click("#hdImprimir");
  const trs = page.locator("#planilla .hdTabla tbody tr");
  await expect(trs).toHaveCount(2);
  await page.fill("#hdAnexTxt", "NOEXISTE12345"); await page.click("#hdAnexBtn");
  await expect(page.locator("#hdAnexInfo")).toHaveText("Sin registro en la bodega: NOEXISTE12345");
  await page.fill("#hdAnexTxt", "skamzus0136004941 HD00000001 HD00000004"); await page.press("#hdAnexTxt", "Enter");
  await expect(page.locator("#hdAnexInfo")).toHaveText("Anexada(s): SKAMZUS0136004941, HD00000004 · Ya estaba(n): HD00000001");
  await expect(trs).toHaveCount(4);
  await expect(trs.nth(2)).toContainText(/SKAMZUS0136004941.*Anexada.*Sin devolución registrada.*Puesta en 0 \(ajuste AJ-261226-1047-C\)/s);
  await expect(trs.nth(3)).toContainText(/HD00000004.*Rechazado por el cliente.*Leydi/s);
  await expect(page.locator("#planilla .plRes")).toContainText(/4\s*guías/);
  // La marca «Anexada» es solo de pantalla: impresa no sale ninguna referencia a que se anexó.
  await expect(page.locator("#planilla .hdMarca").first()).toBeVisible();
  await page.emulateMedia({ media: "print" });
  expect(await page.locator("#planilla").innerText()).not.toMatch(/anexad|quitar|corregir/i);
  await page.emulateMedia({ media: null });
  await expect(page.locator("#planilla .plInfo")).toContainText("Varios");   // HD00000004 es de Leydi, no de Jairo
  expect(await page.evaluate(() => EV.size)).toBe(movs);   // anexar no registra movimientos
  await page.pdf({ path: test.info().outputPath("historial-anexas.pdf"), preferCSSPageSize: true });
  await page.screenshot({ path: test.info().outputPath("historial-anexas.png") });
  const [dl2] = await Promise.all([page.waitForEvent("download"), page.locator("#ltActs button", { hasText: "Excel" }).click()]);
  const xl2 = JSON.stringify(A.leerXlsx(await dl2.path())["Devoluciones"]);
  expect(xl2).toContain("SKAMZUS0136004941"); expect(xl2).not.toMatch(/anexad/i);
  await page.click('[data-quitar="HD00000004"]');
  await expect(trs).toHaveCount(3);
  // v3.28: quitar de la hoja una guía de los filtros. No borra la devolución, el total baja y la hoja lo dice.
  await trs.nth(0).locator("[data-fuera]").click();
  await expect(trs).toHaveCount(2);
  await expect(page.locator("#planilla")).not.toContainText("HD00000002");
  await expect(page.locator("#planilla .plRes")).toContainText(/2\s*guías/);
  await expect(page.locator("#planilla .plPie")).toContainText("Relación de guías seleccionadas; puede no incluir todas las del periodo.");
  expect(await page.evaluate(() => [EV.size, paq("HD00000002").estado, paq("HD00000002").esDev])).toEqual([movs, "BODEGA", true]);
  await page.pdf({ path: test.info().outputPath("historial-quitada.pdf"), preferCSSPageSize: true });
  await page.screenshot({ path: test.info().outputPath("historial-quitada.png") });
  const [dl3] = await Promise.all([page.waitForEvent("download"), page.locator("#ltActs button", { hasText: "Excel" }).click()]);
  expect(JSON.stringify(A.leerXlsx(await dl3.path())["Devoluciones"])).not.toContain("HD00000002");
  // Vuelve anexándola (a su sitio, no como anexada) o con «Restaurar quitadas».
  await page.fill("#hdAnexTxt", "HD00000002"); await page.click("#hdAnexBtn");
  await expect(trs).toHaveCount(3);
  await expect(trs.nth(0)).toContainText("HD00000002"); await expect(trs.nth(0)).not.toContainText("Anexada");
  await trs.nth(0).locator("[data-fuera]").click(); await trs.nth(0).locator("[data-fuera]").click();
  await expect(page.locator("#hdRestaurar")).toHaveText("Restaurar quitadas (2)");
  await page.click("#hdRestaurar");
  await expect(trs).toHaveCount(3); await expect(page.locator("#hdRestaurar")).toHaveCount(0);
  // Corregir el motivo: queda registrado, no cambia el estado y se ve en todas partes.
  const fila1 = trs.filter({ hasText: "HD00000001" });
  const antes = await page.evaluate(() => { const p = paq("HD00000001"); return [p.estado, p.esDev, p.ultRid, p.devAt, p.devs]; });
  await fila1.locator("[data-corr]").click();
  await expect(page.locator("#dlgPedir")).toContainText("hoy dice «Dirección errada»");
  await page.click("#pdYes"); await expect(page.locator("#pdErr")).toHaveText("Es el mismo motivo que ya tiene.");
  await page.fill("#pd_otro", "Mojado"); await page.click("#pdYes"); await expect(page.locator("#pdErr")).toContainText("elige «Otro»");
  await page.fill("#pd_otro", ""); await page.selectOption("#pd_mot", "Dañado"); await page.click("#pdYes");
  await expect(page.locator("#hdAnexInfo")).toHaveText("HD00000001: motivo corregido a «Dañado».");
  await expect(fila1).toContainText("Dañado"); await expect(fila1).not.toContainText("Dirección errada");
  const c = await page.evaluate(() => { const p = paq("HD00000001"), o = p.evs.find(e => e.tipo === "DEVUELTO"), n = p.evs[p.evs.length - 1];
    return { est: [p.estado, p.esDev, p.ultRid, p.devAt, p.devs], mot: p.motivo, orig: EV.get(o.id).d.motivo, n: [n.tipo, n.d.ref === o.id, n.d.nota], nov: p.nov.length }; });
  expect(c).toEqual({ est: antes, mot: "Dañado", orig: "Dirección errada", n: ["NOVEDAD", true, "Motivo de la devolución corregido: «Dirección errada» → «Dañado»"], nov: 0 });
  // Segunda corrección (gana la última), llega igual a otro equipo y al volver a calcular; si luego se despacha, sigue en ruta.
  await fila1.locator("[data-corr]").click();
  await page.selectOption("#pd_mot", "Otro"); await page.fill("#pd_otro", "Caja mojada"); await page.click("#pdYes");
  await expect(fila1).toContainText("Caja mojada");
  expect(await page.evaluate(() => {
    const p = paq("HD00000001"), id = p.evs.find(e => e.tipo === "DEVUELTO").id;
    registrar("ASIGNADO", "HD00000001", {rid: p.ultRid});
    aplicarRemotos([{ id: crypto.randomUUID(), at: new Date(Date.now() + 5000).toISOString(), tipo: "NOVEDAD", guia: "HD00000001", d: { ref: id, mot: "Reprogramado", nota: "x" }, por: "Luis", dev: "d2" }]);
    const q = paq("HD00000001"); return [q.estado, q.evs.find(e => e.id === id).d.motivo]; })).toEqual(["RUTA", "Reprogramado"]);
  // Al volver a los filtros se conserva; sin resultados y sin anexadas no se puede imprimir.
  await page.locator("#ltActs button", { hasText: "Volver a los filtros" }).click();
  await page.fill("#hdGuia", "NOEXISTE");
  await page.click("#hdImprimir");
  await expect(trs).toHaveCount(1);
  await page.click('[data-quitar="SKAMZUS0136004941"]');
  await expect(page.locator("#ltActs button", { hasText: "Imprimir / PDF" })).toBeDisabled();
  expect(errs).toEqual([]);
});
