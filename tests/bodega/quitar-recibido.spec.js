// v2.58: quitar de la bodega un paquete cargado por error (desde Consultar o la lista «Sin zona»). Nada se borra:
// se anulan sus lecturas y queda en el histórico; no se puede si ya salió de la bodega.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

test("quitar un paquete recibido por error: sale de la bodega y de la lista Sin zona; si ya salió no se ofrece", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await page.evaluate(() => { registrar("ZONA", null, {zid: "za", nombre: "Alcaparros", color: "#1f8a4c", cl: [130, 139], kr: [null, null], activa: true}); pintarTodo(); });
  await A.nuevoLote(page, "Xcargo", "L1");
  await page.click("#recScan");
  for(const g of ["QT00000001", "QT00000002", "QT00000003"]) await A.leer(page, g);
  await page.click("#scClose");
  await expect(page.locator("#recZonas .zcell", { hasText: "Sin zona" })).toHaveText("3Sin zonaXC 3");

  // Desde la lista «Sin zona»: tocar el paquete → Consultar → Quitar.
  await page.locator("#recZonas .zcell", { hasText: "Sin zona" }).click();
  await expect(page.locator("#dlgLista .hint").first()).toContainText("quitarlo si se cargó por error");
  await page.locator('#dlgLista li[data-guia="QT00000002"]').click();
  await expect(page.locator("#conQuitar")).toBeVisible();
  await page.click("#conQuitar");
  await A.responder(page, {});
  await expect(page.locator("#conRes")).toContainText("Quitado de la bodega");
  expect(await page.evaluate(() => [paq("QT00000002") || null, [...new Set((POR_GUIA.get("QT00000002") || []).filter(e => e.tipo === "ANULAR").map(e => e.d.motivo))]])).toEqual([null, ["Cargado por error"]]);
  await page.click('nav.tabs button[data-v="vRecibir"]');
  await expect(page.locator("#recZonas .zcell", { hasText: "Sin zona" })).toHaveText("2Sin zonaXC 2");

  // Si vuelve a llegar, se recibe de nuevo.
  await page.click("#recScan");
  expect((await A.leer(page, "QT00000002")).txt).toBe("Recibida → sin zona");
  await page.click("#scClose");

  // Uno que ya se entregó no ofrece «Quitar».
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await page.locator("#desReps button", { hasText: "Jairo" }).click();
  await page.locator('#desZonasRep button[data-zid="za"]').click();
  await page.click("#desScan"); await A.leer(page, "QT00000003"); await page.click("#scClose");
  await page.evaluate(() => { registrar("ENTREGADO", "QT00000003", {rid: paq("QT00000003").rid}); pintarTodo(); });
  await page.click('nav.tabs button[data-v="vConsultar"]');
  await page.fill("#conGuia", "QT00000003"); await page.click("#conForm button[type=submit]");
  await expect(page.locator("#conRes .guiaG")).toHaveText("QT00000003");
  await expect(page.locator("#conQuitar")).toHaveCount(0);
  // Cancelar no quita nada.
  await page.fill("#conGuia", "QT00000001"); await page.click("#conForm button[type=submit]");
  await page.click("#conQuitar"); await A.responder(page, {}, "no");
  expect(await page.evaluate(() => paq("QT00000001").estado)).toBe("BODEGA");
  await page.screenshot({ path: test.info().outputPath("quitar.png") });
  expect(errs).toEqual([]);
});

// v2.71: guía mal leída al despacharla (el paquete se recibe solo al despacharlo): se quita en un paso desde Consultar
// o desde «Corregir asignación»; sale de la ruta del repartidor y de la bodega. Si el repartidor ya lo reportó, no.
test("quitar una guía mal leída que ya se despachó (un paso)", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Javier");
  await page.evaluate(() => { registrar("ZONA", null, {zid: "zb", nombre: "Berlin", color: "#2a6fdb", cl: [140, 149], kr: [null, null], activa: true}); pintarTodo(); });
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await page.locator("#desReps button", { hasText: "Javier" }).click();
  await page.locator('#desZonasRep button[data-zid="zb"]').click();
  await page.click("#desScan");
  for(const g of ["BG-26111482CLAM7TF4", "QT00000009", "QT00000010"]) await A.leerConRespuesta(page, g, "si");
  await page.click("#scClose");
  expect(await page.evaluate(() => paq("BG-26111482CLAM7TF4").estado)).toBe("RUTA");

  // Desde Consultar: botón «Quitar: guía mal leída».
  await page.click('nav.tabs button[data-v="vConsultar"]');
  await page.fill("#conGuia", "BG-26111482CLAM7TF4"); await page.click("#conForm button[type=submit]");
  await expect(page.locator("#conQuitar")).toHaveText("Quitar: guía mal leída");
  await page.locator("#conRes").screenshot({ path: test.info().outputPath("boton-guia-mal-leida.png") });
  await page.click("#conQuitar");
  await expect(page.locator("#dlgPedir")).toContainText("Se le quita a Javier");
  await page.locator("#dlgPedir").screenshot({ path: test.info().outputPath("confirmar.png") });
  await A.responder(page, {});
  await expect(page.locator("#conRes")).toContainText("Quitado de la bodega");
  expect(await page.evaluate(() => paq("BG-26111482CLAM7TF4") || null)).toBeNull();
  expect(await page.evaluate(() => delRepartidor([...REPS.values()].find(r => r.nombre === "Javier").rid).enRuta.length)).toBe(2);

  // Desde «Corregir asignación» (lista de Despachar).
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await page.locator("#desReps button", { hasText: "Javier" }).click();
  await page.locator('#desLista li[data-guia="QT00000009"]').click();
  await page.locator("#ltActs button", { hasText: "Guía mal leída: quitar" }).click();
  await A.responder(page, {});
  expect(await page.evaluate(() => paq("QT00000009") || null)).toBeNull();

  // Si el repartidor ya lo reportó (No estaba), no se ofrece.
  await page.evaluate(() => { registrar("NO_ENTREGADO", "QT00000010", {rid: paq("QT00000010").rid, motivo: "No estaba"}); pintarTodo(); });
  await page.click('nav.tabs button[data-v="vConsultar"]');
  await page.fill("#conGuia", "QT00000010"); await page.click("#conForm button[type=submit]");
  await expect(page.locator("#conRes .guiaG")).toHaveText("QT00000010");
  await expect(page.locator("#conQuitar")).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("quitar-despachado.png") });
  expect(errs).toEqual([]);
});

// v2.71 (B): número que no tiene forma de guía (Xcargo 16 números, iMile 13) → se pregunta antes de guardarlo, en
// Recibir y en Despachar. Las guías normales y las de un listado importado pasan sin preguntar.
test("aviso de número raro al recibir y al despachar", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await page.evaluate(() => { prefs.avisoRaras = true; savePrefs(); });
  await A.agregarRep(page, "Javier");
  await A.nuevoLote(page, "Xcargo", "L1");
  await page.click("#recScan");
  expect((await A.leer(page, "1234567890123456")).tipo).toBe("ok");        // Xcargo: sin pregunta
  expect((await A.leer(page, "1234567890123")).tipo).toBe("ok");           // iMile: sin pregunta
  const p = A.leer(page, "BG-26111482CLAM7TF4");
  await expect(page.locator("#scAskTxt")).toContainText("no parece una guía");
  await page.locator("#scAsk").screenshot({ path: test.info().outputPath("aviso-raro.png") });
  await page.click("#scAskNo");
  expect(await p).toEqual(expect.objectContaining({ tipo: "mal", txt: "Omitida: número raro, revisa la etiqueta" }));
  expect(await page.evaluate(() => paq("BG-26111482CLAM7TF4") || null)).toBeNull();
  expect((await A.leerConRespuesta(page, "QT00000001", "si")).tipo).toBe("ok"); // si es la guía, se guarda
  await page.click("#scClose");

  // Despachar: el aviso reemplaza la pregunta de «no está en ningún listado».
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await page.locator("#desReps button", { hasText: "Javier" }).click();
  await page.click("#desScan");
  const q = A.leer(page, "PO-211-0099887766");
  await page.locator("#dlgPedir:visible, #scAsk:visible").first().waitFor();
  if(await page.locator("#dlgPedir").isVisible()) await A.responder(page, {});
  await expect(page.locator("#scAskTxt")).toContainText("no parece una guía");
  await expect(page.locator("#scAskYes")).toHaveText("Sí, es la guía");
  await page.click("#scAskNo");
  expect((await q).tipo).toBe("mal");
  expect((await A.leer(page, "1234567890123456")).tipo).toBe("ok");        // ya recibida: sin pregunta
  await page.click("#scClose");
  expect(errs).toEqual([]);
});
