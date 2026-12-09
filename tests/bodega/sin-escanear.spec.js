// v3.02: (1) «sin escanear»: lo que solo vino en el listado importado se cuenta aparte de lo escaneado (cabecera,
// lista, Control, zonas de Despachar) y se confirma al escanearlo en Recibir. (2) Devolución no descargada: una guía
// cerrada como entregada al liquidar que aparece en Recibir, Despachar o Devolver queda como devuelta por quien la
// tenía (d.nd), sale de sus entregados en Pagos, avisa si su quincena ya se pagó y se lista en Devolver; al importar
// un listado que la trae, se avisa.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");
test.use({ timezoneId: "America/Bogota" });

test("sin escanear: cabecera, lista, Control y zonas; escanear en Recibir lo confirma sin cambiar la recepción", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await A.nuevoLote(page, "Xcargo", "Daniel");
  await page.evaluate(() => {
    registrar("ZONA", null, {zid: "zb", nombre: "Berlin", color: "#2a6fdb", cl: [140, 149], kr: [null, null], activa: true});
    const lid = prefs.lote;
    for(const g of ["SE00000001", "SE00000002"]){ registrar("ESPERADO", g, {lid, emp: "Xcargo"}); registrar("RECIBIDO", g, {lid, emp: "Xcargo", al_importar: true}); }
    registrar("UBICACION", "SE00000002", {cl: 141, kr: 150});
    pintarTodo();
  });
  await page.click("#recScan"); await A.leer(page, "SE00000003"); await page.click("#scClose");   // escaneado de verdad
  await expect(page.locator("#stBodega")).toHaveText("3");
  await expect(page.locator("#stSinEsc")).toHaveText("2 sin escanear");
  await expect(page.locator("#stBodegaBox")).toHaveClass(/warn/);
  // Lista: primero los sin escanear, con su aviso.
  await page.click("#stBodegaBox");
  await expect(page.locator("#ltBody .avisoSinEsc")).toContainText("2 sin escanear");
  const lis = page.locator("#ltBody li[data-guia]");
  await expect(lis).toHaveCount(3);
  await expect(lis.nth(0)).toContainText("sin escanear");
  await expect(lis.nth(2)).toHaveAttribute("data-guia", "SE00000003");
  // v3.03: por defecto, por zona: resumen (zona, en bodega, sin escanear) y grupos por zona.
  await expect(page.locator("#boOrdZona")).toHaveAttribute("aria-pressed", "true");
  const filasZ = page.locator("#ltBody table.boZonas tbody tr");
  await expect(filasZ).toHaveCount(3);   // Berlin, Sin zona, Total
  expect(await filasZ.evaluateAll(trs => trs.map(tr => tr.innerText.replace(/\s+/g, " ").trim()))).toEqual(["Berlin 1 1", "Sin zona 2 1", "Total 3 2"]);
  await expect(page.locator("#ltBody li.boGrupo").first()).toContainText("Berlin · 1 · 1 sin escanear");
  // Por llegada (como antes): sin escanear primero; se recuerda.
  await page.click("#boOrdLleg");
  await expect(page.locator("#ltBody li.sepDia").first()).toContainText("Sin escanear (solo en el listado) · 2");
  expect(await page.evaluate(() => prefs.bodOrden)).toBe("llegada");
  await page.keyboard.press("Escape");
  // Control: columna «Sin escanear» y aviso.
  const ctrl = page.locator("#recControl");
  if(!(await ctrl.evaluate(d => d.open))) await ctrl.locator("summary").click();
  await expect(page.locator('#ctrlBody button[data-pv="Daniel"][data-k="se"]')).toHaveText("2");
  await expect(page.locator("#ctrlAviso")).toContainText("2 sin escanear");
  // Zonas de Despachar: el total sigue (para planear) y dice cuántos sin escanear.
  await page.evaluate(() => { prefs.desZonasAbierto = true; pintarZonasDespacho(""); });
  await expect(page.locator('#desZonas .zcell[data-zid="zb"] .zse')).toHaveText("1 sin escanear");
  await expect(page.locator("#desZonas .zseTot")).toHaveText("2 sin escanear");
  // Escanear en Recibir confirma: no cambia la hora de recepción ni cuenta otra llegada en el día.
  const antes = await page.evaluate(() => [paq("SE00000001").recibido, resumenDia().recibidos]);
  await page.click("#recScan");
  expect((await A.leer(page, "SE00000001")).txt).toBe("Confirmada en bodega (estaba solo en el listado)");
  expect((await A.leer(page, "SE00000001")).txt).toBe("Ya estaba en bodega");
  await page.click("#scClose");
  expect(await page.evaluate(() => [paq("SE00000001").recibido, resumenDia().recibidos])).toEqual(antes);
  await expect(page.locator("#stSinEsc")).toHaveText("1 sin escanear");
  // Despacharlo lo saca (como antes); sin pendientes la marca desaparece.
  await page.evaluate(() => { registrar("ASIGNADO", "SE00000002", {rid: repsActivos()[0].rid}); pintarTodo(); });
  await expect(page.locator("#stSinEsc")).toBeHidden();
  await expect(page.locator("#stBodegaBox")).not.toHaveClass(/warn/);
  expect(errs).toEqual([]);
});

test("devolución no descargada en Recibir, Despachar y Devolver; quincena pagada; lista en Devolver", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo"); await A.agregarRep(page, "Leydi");
  await A.nuevoLote(page, "Xcargo", "Daniel");
  const gs = ["ND00000001", "ND00000002", "ND00000003", "ND00000004", "ND00000005"];
  await page.evaluate(gs => {
    const lid = prefs.lote, j = repsActivos().find(r => r.nombre === "Jairo").rid;
    for(const g of gs){ registrar("RECIBIDO", g, {lid, emp: "Xcargo"}); registrar("ASIGNADO", g, {rid: j}); }
    // Cerradas como entregadas en la liquidación (la 4 la reportó él en su app: esa no es «no descargada»).
    for(const g of gs) registrar("ENTREGADO", g, g === "ND00000004" ? {rid: j, por_rep: true} : {rid: j});
    pintarTodo();
  }, gs);
  const entJairo = () => page.evaluate(() => entregadosDe(repsActivos().find(r => r.nombre === "Jairo").rid).length);
  expect(await entJairo()).toBe(5);

  // Recibir: pregunta, queda devuelta por Jairo y sale de sus entregados.
  await page.click("#recScan");
  let q = A.leer(page, "ND00000001");
  await expect(page.locator("#scAsk")).toContainText("ND00000001 figura entregada por Jairo");
  await expect(page.locator("#scAskYes")).toHaveText("Registrar devolución");
  await page.click("#scAskYes");
  expect((await q).txt).toBe("Devuelta por Jairo · no se había descargado");
  // Quincena ya pagada: avisa que hay que descontar (lo pagado no se toca).
  await page.evaluate(() => registrar("PAGO", null, {rid: repsActivos().find(r => r.nombre === "Jairo").rid, q: quincenaDe(salidaP(paq("ND00000003"))), n: 5, valor: 8000, tarifa: 1600}));
  q = A.leer(page, "ND00000003"); await page.click("#scAskYes");
  expect((await q).txt).toMatch(/^Devuelta por Jairo · no se había descargado · ⚠ la quincena .+ ya se le pagó: descuéntale \$\s?1\.600$/);
  // Pago deshecho (anulado): ya no avisa.
  await page.evaluate(() => { const x = PAGOS[PAGOS.length - 1]; registrar("PAGO", null, {rid: x.rid, q: x.q, n: -x.n, valor: -x.valor, tarifa: x.tarifa, anula: x.id}); });
  // Reportada por el repartidor en su app: como antes (volver a ingresarla).
  q = A.leer(page, "ND00000004");
  await expect(page.locator("#scAsk")).toContainText("ND00000004 figura como entregado. ¿Volver a ingresarla a la bodega?");
  await page.click("#scAskNo"); await q;
  await page.click("#scClose");
  expect(await page.evaluate(() => { const p = paq("ND00000001"), e = p.evs[p.evs.length - 1]; return [p.estado, p.esDev, repNombre(p.ultRid), e.tipo, e.d.nd, e.d.motivo]; }))
    .toEqual(["BODEGA", true, "Jairo", "DEVUELTO", true, "Devolución no descargada"]);
  expect(await entJairo()).toBe(3);

  // Despachar a Leydi: registra la devolución de Jairo y sale con Leydi.
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "Leydi");
  await page.click("#desScan");
  q = A.leer(page, "ND00000002");
  await expect(page.locator("#scAsk")).toContainText("Después sale con Leydi.");
  await expect(page.locator("#scAskYes")).toHaveText("Registrar y entregar");
  await page.click("#scAskYes");
  expect((await q).txt).toMatch(/^Devolución no descargada de Jairo · Para Leydi/);
  await page.click("#scClose");
  expect(await page.evaluate(() => { const p = paq("ND00000002"); return [p.estado, repNombre(p.rid), p.evs.filter(e => e.tipo === "DEVUELTO" && e.d.nd).map(e => repNombre(e.d.rid))]; }))
    .toEqual(["RUTA", "Leydi", ["Jairo"]]);
  expect(await entJairo()).toBe(2);

  // Devolver: la 5 se escanea aquí (con el motivo elegido) y Jairo tiene la lista de no descargadas.
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await A.elegirRep(page, "devReps", "Jairo");
  await page.selectOption("#devMotivo", "Dirección errada");
  await page.click("#devScan");
  q = A.leer(page, "ND00000005"); await page.click("#scAskYes");
  expect((await q).txt).toBe("Devuelta · Dirección errada · no se había descargado (era de Jairo)");
  await page.click("#scClose");
  await expect(page.locator("#devNdBox")).toBeVisible();
  await expect(page.locator("#devNdN")).toHaveText("4");
  await expect(page.locator("#devNd li[data-guia]")).toHaveCount(4);
  await expect(page.locator('#devNd li[data-guia="ND00000002"]')).toContainText("ahora: En ruta con Leydi");
  await expect(page.locator('#devNd li[data-guia="ND00000001"]')).toContainText("Liquidada como entregada");
  // Jairo: 5 cerradas como entregadas − 4 no descargadas = 1 (la que reportó en su app).
  expect(await entJairo()).toBe(1);
  // Leydi no tiene no descargadas.
  await A.elegirRep(page, "devReps", "Leydi");
  await expect(page.locator("#devNdBox")).toBeHidden();
  expect(errs).toEqual([]);
});

test("importar un listado que trae guías ya cerradas como entregadas avisa cuáles son", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await page.evaluate(() => {
    const j = repsActivos()[0].rid;
    registrar("LOTE", null, {lid: "l0", nombre: "Ayer", emp: "Xcargo", esperado: 0, prov: "Daniel"});
    registrar("ESPERADO", "2600000000000001", {lid: "l0", emp: "Xcargo"}); registrar("RECIBIDO", "2600000000000001", {lid: "l0", emp: "Xcargo"});
    registrar("ASIGNADO", "2600000000000001", {rid: j}); registrar("ENTREGADO", "2600000000000001", {rid: j});
  });
  await page.click("#recManifiesto");
  await page.setInputFiles("#imFile", {name: "listado.csv", mimeType: "text/csv",
    buffer: Buffer.from("Guia;Direccion\n2600000000000001;Calle 141 # 150-10\n2600000000000002;Calle 142 # 150-20\n2600000000000003;Calle 143 # 150-30\n")});
  await expect(page.locator("#imPaso2")).toBeVisible();
  await page.click("#imOk");
  await expect(page.locator("#ltBody .avisoNd")).toContainText("1 guía(s) del listado figuran entregadas");
  await expect(page.locator("#ltBody .avisoNd")).toContainText("entregada por Jairo");
  await page.click("#ltActs button");
  // No se corrige sola al importar (nadie la ha visto); las nuevas quedan «sin escanear».
  expect(await page.evaluate(() => paq("2600000000000001").estado)).toBe("ENTREGADO");
  await expect(page.locator("#stSinEsc")).toHaveText("2 sin escanear");
  expect(errs).toEqual([]);
});
