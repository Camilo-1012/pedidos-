// v2.87: devolver al proveedor sin escanear otra vez los devueltos que ya se escanearon al volver a la bodega.
// Lista con todos marcados (se desmarca lo que no se entrega) → confirmar → RETORNO con una sola acta.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

test("devolver al proveedor sin escanear: todos marcados, desmarcar uno, acta, otro proveedor no se toca", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await A.nuevoLote(page, "Xcargo", "Daniel");
  await page.click("#recScan"); for(const g of ["RT00000001", "RT00000002", "RT00000003"]) await A.leer(page, g); await page.click("#scClose");
  await page.evaluate(() => { const l = [...LOTES.values()].find(x => x.nombre === "Daniel"); registrar("LOTE", null, {lid: l.lid, nombre: l.nombre, emp: l.emp, esperado: 0, prov: "Daniel"}); });
  await A.nuevoLote(page, "Xcargo", "Javier");
  await page.click("#recScan"); await A.leer(page, "RT00000004"); await page.click("#scClose");
  await page.evaluate(() => { const l = [...LOTES.values()].find(x => x.nombre === "Javier"); registrar("LOTE", null, {lid: l.lid, nombre: l.nombre, emp: l.emp, esperado: 0, prov: "Javier"}); pintarTodo(); });
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "Jairo");
  await page.click("#desScan"); for(const g of ["RT00000001", "RT00000002", "RT00000003", "RT00000004"]) await A.leer(page, g); await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await page.selectOption("#devMotivo", "Dirección errada");
  await page.click("#devScan"); for(const g of ["RT00000001", "RT00000002", "RT00000003", "RT00000004"]) await A.leer(page, g); await page.click("#scClose");
  await expect(page.locator("#devProvN")).toHaveText("4");

  await page.click("#devProvBtn");
  await page.selectOption("#pd_prov", "Daniel");
  await page.check("#pd_todos");
  await page.click("#pdYes");
  await expect(page.locator("#dlgScan")).toBeHidden();
  await expect(page.locator("#ltTitle")).toHaveText("Devolver a Daniel");
  await expect(page.locator("#ltBody input[data-rv]")).toHaveCount(3);
  await expect(page.locator("#rvOk")).toHaveText("Entregar 3 a Daniel");
  await page.uncheck('#ltBody input[data-rv="RT00000003"]');
  await expect(page.locator("#rvOk")).toHaveText("Entregar 2 a Daniel");
  if(process.env.CAPTURAS) await page.screenshot({ path: (process.env.CAPTURAS_DIR || "/tmp") + "/retorno-sin-escanear.png" });
  await page.click("#rvNinguno");
  await expect(page.locator("#rvOk")).toBeDisabled();
  await page.click("#rvTodos");
  await page.uncheck('#ltBody input[data-rv="RT00000003"]');
  await page.click("#rvOk");
  await expect(page.locator("#pdTitle")).toHaveText("Devolver al proveedor");
  await page.click("#pdYes");

  await expect(page.locator("#ltTitle")).toHaveText("Acta · Daniel");
  await expect(page.locator("#planilla .plTb tbody tr")).toHaveCount(2);
  await expect(page.locator("#planilla .plTb tbody tr").first()).toContainText("RT00000001XcargoDirección erradaJairo");
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => ["RT00000001", "RT00000002", "RT00000003", "RT00000004"].map(g => paq(g).estado))).toEqual(["RETORNADO", "RETORNADO", "BODEGA", "BODEGA"]);
  expect(await page.evaluate(() => new Set(["RT00000001", "RT00000002"].map(g => paq(g).retActa)).size)).toBe(1);
  await expect(page.locator("#devProvN")).toHaveText("2");

  // La opción se recuerda; quitarla vuelve al escáner como antes.
  await page.click("#devProvBtn");
  await expect(page.locator("#pd_todos")).toBeChecked();
  await page.uncheck("#pd_todos");
  await page.selectOption("#pd_prov", "Javier");
  await page.click("#pdYes");
  await expect(page.locator("#dlgScan")).toBeVisible();
  await page.click("#scClose");
  expect(errs).toEqual([]);
});

// v3.19: escanear para quitar de la lista (antes del acta) lo que no se le entrega al proveedor.
test("devolver al proveedor sin escanear: «Escanear para quitar» desmarca lo leído y el acta sale sin eso", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await page.evaluate(() => {
    const rid = [...REPS.values()].find(r => r.nombre === "Jairo").rid;
    for(const [lid, prov, gs] of [["l1", "Daniel", ["RQ00000001", "RQ00000002", "RQ00000003", "RQ00000005"]], ["l2", "Javier", ["RQ00000004"]]]){
      registrar("LOTE", null, {lid, nombre: prov, emp: "Xcargo", esperado: 0, prov});
      for(const g of gs){ registrar("RECIBIDO", g, {lid, emp: "Xcargo"}); registrar("ASIGNADO", g, {rid}); if(g !== "RQ00000005") registrar("DEVUELTO", g, {rid, motivo: "No estaba"}); }
    }
    pintarTodo();
  });
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await page.click("#devProvBtn");
  await page.selectOption("#pd_prov", "Daniel");
  await page.check("#pd_todos");
  await page.click("#pdYes");
  await expect(page.locator("#rvOk")).toHaveText("Entregar 3 a Daniel");
  const movs = () => page.evaluate(() => [...PAQ.values()].reduce((n, p) => n + p.evs.length, 0));
  const antes = await movs();

  const cap = async n => { if(process.env.CAPTURAS) await page.screenshot({ path: (process.env.CAPTURAS_DIR || "/tmp") + `/quitar-${n}.png` }); };
  await cap("1-lista");
  await page.click("#rvScan");
  await expect(page.locator("#scTitle")).toHaveText("Quitar de la devolución");
  await expect(page.locator("#scUndo")).toBeDisabled();
  expect((await A.leer(page, "RQ00000002")).tipo).toBe("ok");
  await expect(page.locator("#scTarget")).toContainText("quedan 2 de 3");
  await expect(page.locator("#scNov")).toBeDisabled();
  expect((await A.leer(page, "RQ00000002")).tipo).toBe("rep");               // otra vez la misma: no la vuelve a marcar
  expect((await A.leer(page, "RQ00000004")).txt).toContain("es de Javier");   // devuelto de otro proveedor
  expect((await A.leer(page, "RQ00000005")).txt).toContain("con Jairo");      // sigue en ruta
  expect((await A.leer(page, "RQ00000099")).tipo).toBe("mal");
  // Deshacer la última la vuelve a marcar; sin movimientos registrados.
  await A.leer(page, "RQ00000003");
  await cap("2-escaner");
  await page.click("#scUndo");
  await expect(page.locator('#ltBody input[data-rv="RQ00000003"]')).toBeChecked();
  await expect(page.locator("#scN")).toHaveText("1");
  // Guía escrita a mano (también es el camino del lector USB).
  await page.fill("#scIn", "rq00000001"); await page.click("#scInBtn");
  await expect(page.locator("#scTarget")).toContainText("quedan 1 de 3");
  await page.click("#scUndo");
  await page.click("#scClose");

  // Al terminar vuelve a la lista, con lo quitado a la vista y nada registrado todavía.
  await expect(page.locator("#ltTitle")).toHaveText("Devolver a Daniel");
  await expect(page.locator("#rvLista li.rvFuera")).toHaveCount(1);
  await expect(page.locator("#rvN")).toHaveText("2 de 3 marcado(s) · 1 se queda(n) en bodega");
  expect(await movs()).toBe(antes);
  await cap("3-quitado");
  await page.click("#rvOk");
  await expect(page.locator("#dlgPedir")).toContainText("1 se queda(n) en bodega");
  await page.click("#pdYes");
  await expect(page.locator("#ltTitle")).toHaveText("Acta · Daniel");
  await expect(page.locator("#planilla .plTb tbody tr")).toHaveCount(2);
  await expect(page.locator("#planilla")).not.toContainText("RQ00000002");
  expect(await page.evaluate(() => ["RQ00000001", "RQ00000002", "RQ00000003", "RQ00000004", "RQ00000005"].map(g => paq(g).estado))).toEqual(["RETORNADO", "BODEGA", "RETORNADO", "BODEGA", "RUTA"]);
  expect(errs).toEqual([]);
});
