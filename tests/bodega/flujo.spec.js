// Flujo completo de un día: recepción con listado esperado, despacho, devoluciones, liquidación, consulta y Excel.
const { test, expect } = require("@playwright/test");
const fs = require("fs"), path = require("path");
const A = require("./ayuda");

// Una sola app, dos pantallas: el administrador y los despachadores eligen en el PIN si entran a Ruta o a Bodega;
// los repartidores no ven esa opción y siempre entran a Ruta.
test("roles: elegir Ruta o Bodega en el PIN solo para administrador y despachadores; el repartidor siempre a Ruta", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  const teclear = async pin => { for(const d of pin) await page.click(`#lkPad button[aria-label="${d}"]`); };
  const menuRuta = async id => { if(await page.locator("#hdrMenu").isHidden()) await page.click("#btnMenu"); await page.click("#" + id); };
  await A.entrar(page);                                              // primer usuario: administrador
  await A.menu(page, "btnOtraApp");                                   // de Bodega a Ruta sin PIN
  await page.waitForURL(/\/$/);
  await page.waitForFunction(() => window.RUTA_LISTA === true);
  await expect(page.locator("#lock")).toBeHidden();
  // El administrador agrega a Jairo desde Ruta: queda como repartidor.
  await menuRuta("btnUser");
  await page.click("#usAdd");
  await page.fill("#ak_n", "Jairo"); await page.fill("#ak_p", "1357"); await page.fill("#ak_p2", "1357");
  await page.click("#akYes");
  await expect(page.locator("#usList .urow", { hasText: "Jairo" })).toContainText("Repartidor (solo Ruta)");
  await expect(page.locator("#usList .urow", { hasText: "Camilo" })).toContainText("Administrador · Despachador");
  await page.click("#usSwitch");
  // Pantalla del PIN: con Camilo (admin) aparece «Entrar a»; con Jairo (repartidor), no.
  await page.locator("#lkUsers button", { hasText: "Camilo" }).click();
  await expect(page.locator("#lkApp")).toBeVisible();
  await page.locator("#lkUsers button", { hasText: "Jairo" }).click();
  await expect(page.locator("#lkApp")).toBeHidden();
  await teclear("1357");
  await expect(page.locator("#lock")).toBeHidden();
  // Jairo intenta abrir Bodega: vuelve a Ruta y no tiene «Ir a Bodega».
  await page.goto("/bodega.html");
  await page.waitForURL(/\/$/);
  await page.waitForFunction(() => window.RUTA_LISTA === true);
  await page.click("#btnMenu");
  await expect(page.locator("#btnOtraApp")).toBeHidden();
  await expect(page.locator("#mnApp")).toBeHidden();                              // menú: sin «Trabajar como»
  await expect(page.locator("#btnUserRol")).toHaveText("Repartidor");
  // Camilo elige «Bodega» en el PIN y entra directo a Bodega.
  await page.click("#btnLock");
  await page.locator("#lkUsers button", { hasText: "Camilo" }).click();
  await page.locator('#lkApp button[data-app="bodega"]').click();
  await expect(page.locator('#lkApp button[data-app="bodega"]')).toHaveAttribute("aria-pressed", "true");
  await teclear(A.PIN);
  await page.waitForURL(/bodega\.html$/);
  await page.waitForFunction(() => window.BODEGA_DATOS === true);
  await expect(page.locator("#lock")).toBeHidden();
  // Pasa a Jairo a despachador: ahora él también ve «Entrar a» (y recuerda su elección).
  await A.menu(page, "btnUser");
  await page.locator("#usList .urow", { hasText: "Jairo" }).locator("button", { hasText: "Cambiar rol" }).click();
  await expect(page.locator("#usList .urow", { hasText: "Jairo" })).toContainText("Despachador (Ruta y Bodega)");
  await page.click("#usSwitch");
  await page.locator("#lkUsers button", { hasText: "Jairo" }).click();
  await expect(page.locator("#lkApp")).toBeVisible();
  await page.locator('#lkApp button[data-app="ruta"]').click();
  await teclear("1357");
  await page.waitForURL(/\/$/);
  await page.waitForFunction(() => window.RUTA_LISTA === true);
  await page.click("#btnMenu");
  await expect(page.locator("#btnOtraApp")).toBeVisible();
  await expect(page.locator('#mnApp button[aria-pressed="true"]')).toContainText("Repartidor");   // está en Ruta
  await expect(page.locator("#btnOtraApp")).toContainText("Despachador");
  expect(errs).toEqual([]);
});

test("recepción con listado: recibidos, repetidos, fuera del listado, deshacer y faltantes", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.nuevoLote(page, "Xcargo", "Camión mañana");
  await page.click("#recManifiesto");
  await page.click("#ltBody summary");                        // «O pega las guías»
  await page.fill("#mfTxt", "GUIA100001\nGUIA100002, GUIA100003 ruido 12\n\"GUIA100004\"");
  await expect(page.locator("#mfInfo")).toHaveText("4 guía(s) encontradas.");
  await page.click("#ltActs button.primary");
  expect(await A.kpi(page, "recKpis", 0)).toBe("4");

  await page.click("#recScan");
  await expect(page.locator("#dlgScan")).toBeVisible();
  expect((await A.leer(page, "guia100001")).txt).toBe("Recibida · en el listado");
  expect((await A.leer(page, "GUIA100002")).tipo).toBe("ok");
  expect((await A.leer(page, "GUIA100002")).tipo).toBe("rep");               // repetida: no cuenta dos veces
  expect((await A.leer(page, "OTRA555555")).txt).toBe("Recibida · NO está en el listado");
  expect((await A.leer(page, "abc")).tipo).toBe("mal");                       // no parece guía
  await expect(page.locator("#scN")).toHaveText("3");
  await page.click("#scUndo");                                                // deshace OTRA555555
  await expect(page.locator("#scN")).toHaveText("2");
  await page.click("#scClose");

  expect(await A.kpi(page, "recKpis", 1)).toBe("2");   // recibidos
  expect(await A.kpi(page, "recKpis", 2)).toBe("2");   // faltan
  expect(await A.kpi(page, "recKpis", 3)).toBe("0");   // fuera del listado (se deshizo)
  await page.click("#recFaltan");
  await expect(page.locator("#ltBody")).toContainText("GUIA100003");
  await expect(page.locator("#ltBody")).toContainText("GUIA100004");
  await expect(page.locator("#ltBody")).not.toContainText("GUIA100001");
  await page.locator("#dlgLista .dlgHead button").click();
  await expect(page.locator("#stBodega")).toHaveText("2");
  // v2.51: exportar lo recibido en el lote (botón visible en Recibir).
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#recExcel")]);
  expect(dl.suggestedFilename()).toMatch(/^recepcion-Camion_manana-\d{4}-\d\d-\d\d\.xlsx$/);
  const x = A.leerXlsx(await dl.path());
  expect(Object.keys(x)).toEqual(["Resumen", "Recibidos", "Faltan", "Fuera del listado"]);
  const tabla = (f, primera) => f.slice(f.findIndex(r => r[0] === primera));
  expect(x.Resumen[0][0]).toMatch(/^Pineda Logística · Recepción · /);
  expect(tabla(x.Resumen, "Concepto").slice(1, 5)).toEqual([["Esperados (listado o cantidad escrita)", 4], ["Recibidos en bodega", 2], ["Faltan por llegar", 2], ["Recibidos fuera del listado", 0]]);
  const rec = tabla(x.Recibidos, "#");
  expect(rec[0].slice(0, 4)).toEqual(["#", "Recibido", "Guía", "Empresa"]);
  expect(rec.slice(1, -1).map(f => f[2]).sort()).toEqual(["GUIA100001", "GUIA100002"]);
  expect(rec[rec.length - 1].slice(0, 3)).toEqual(["TOTAL", "", "2 paquete(s)"]);
  expect(tabla(x.Faltan, "Guía").slice(1, -1).map(f => f[0])).toEqual(["GUIA100003", "GUIA100004"]);
  expect(errs).toEqual([]);
});

test("despacho, reasignación, devolución con motivo, liquidación y Excel", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await A.agregarRep(page, "Pedro");
  await A.nuevoLote(page, "iMile");
  await page.click("#recScan");
  for(const g of ["G0000001", "G0000002", "G0000003", "G0000004"]) expect((await A.leer(page, g)).tipo).toBe("ok");
  await page.click("#scClose");

  // Despachar a Jairo: 3 guías.
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "Jairo");
  await page.click("#desScan");
  for(const g of ["G0000001", "G0000002", "G0000003"]) expect((await A.leer(page, g)).txt).toBe("Para Jairo");
  expect((await A.leer(page, "G0000001")).txt).toBe("Ya la lleva Jairo");
  // Una guía que no llegó a la bodega: pregunta antes de recibirla y entregarla.
  expect((await A.leerConRespuesta(page, "G0000009", "no")).tipo).toBe("mal");
  await page.click("#scClose");
  expect(await A.kpi(page, "desKpis", 1)).toBe("3");

  // Pedro: una de Jairo pasa a Pedro solo si se confirma.
  await A.elegirRep(page, "desReps", "Pedro");
  await page.click("#desScan");
  expect((await A.leerConRespuesta(page, "G0000003", "si")).txt).toBe("Pasada de Jairo a Pedro");
  expect((await A.leer(page, "G0000004")).tipo).toBe("ok");
  await page.click("#scClose");
  await page.click("#desPlanilla");
  await expect(page.locator("#planilla .plBox.tot")).toHaveText("2paquetes en total");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#ltActs button", { hasText: "Excel" }).click()]);
  const xl = A.leerXlsx(await dl.path());
  const hoja = Object.values(xl)[0];
  expect(hoja.slice(1, 3).map(f => f[1]).sort()).toEqual(["G0000003", "G0000004"]);
  await page.locator("#dlgLista .dlgHead button").click();
  await expect(page.locator("#stRuta")).toHaveText("4");

  // Jairo vuelve: devuelve G0000002 («Dirección errada»); G0000001 queda entregada al liquidar.
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await A.elegirRep(page, "devReps", "Jairo");
  expect(await A.kpi(page, "devKpis", 0)).toBe("2");
  await page.selectOption("#devMotivo", "Dirección errada");
  await page.click("#devScan");
  expect((await A.leer(page, "G0000002")).txt).toBe("Devuelta · Dirección errada");
  expect((await A.leer(page, "G0000002")).tipo).toBe("rep");
  await page.click("#scClose");
  await page.click("#devCerrar");
  await expect(page.locator("#lqRes")).toContainText("Entregados 1 · Devoluciones 0 · Faltantes 0");
  await page.click("#ltActs button.primary");
  await expect(page.locator("#dlgLista")).toBeHidden();
  expect(await A.kpi(page, "devKpis", 0)).toBe("0");

  // Pedro: G0000004 faltante, G0000003 sigue con él.
  await A.elegirRep(page, "devReps", "Pedro");
  await page.click("#devCerrar");
  await page.selectOption('#ltBody select[data-guia="G0000004"]', "FALTANTE");
  await page.selectOption('#ltBody select[data-guia="G0000003"]', "SIGUE");
  await page.click("#ltActs button.primary");
  await A.responder(page, {});                                     // confirma faltantes
  expect(await A.kpi(page, "devKpis", 0)).toBe("1");

  // Resumen del día y recorrido de una guía (búsqueda por los últimos números).
  await page.click('nav.tabs button[data-v="vConsultar"]');
  const filas = await page.locator("#conResumen tbody tr").allTextContents();
  // v2.90: G0000003 se escaneó a Jairo y el mismo día pasó a Pedro sin reporte de Jairo: cuenta solo para Pedro.
  expect(filas).toEqual(["Jairo21100", "Pedro20011"]);
  await page.fill("#conGuia", "0002"); await page.click("#conForm button[type=submit]");
  await expect(page.locator("#conRes .linea li")).toHaveCount(3);
  await expect(page.locator("#conRes")).toContainText("Dirección errada");
  await expect(page.locator("#conRes")).toContainText("En bodega");
  await expect(page.locator("#stEntHoy")).toHaveText("1");

  // Excel del día.
  const [dl2] = await Promise.all([page.waitForEvent("download"), A.menu(page, "btnExcel")]);
  const x2 = A.leerXlsx(await dl2.path());
  const nombres = Object.keys(x2);
  // v2.50: cada hoja trae título y datos arriba; la tabla empieza en la fila de encabezados.
  const tabla = (f, primera) => f.slice(f.findIndex(x => x[0] === primera));
  expect(nombres).toEqual(["Resumen", "Paquetes del día", "Por zona", "En bodega", "Movimientos"]);
  expect(x2.Resumen[0][0]).toBe("Pineda Logística · Reporte diario de bodega");
  const res = tabla(x2.Resumen, "Repartidor");
  expect(res[0]).toEqual(["Repartidor", "Despachados hoy", "Entregados hoy", "Devueltos hoy", "Faltantes hoy", "En ruta ahora", "Efectividad"]);
  expect(res[1]).toEqual(["Jairo", 2, 1, 1, 0, 0, 0.5]);   // v2.90: G0000003 pasó a Pedro el mismo día
  const cuerpo = res.slice(1, -1), suma = k => cuerpo.reduce((a, f) => a + f[k], 0);
  expect(res[res.length - 1].slice(0, 6)).toEqual(["TOTAL", suma(1), suma(2), suma(3), suma(4), suma(5)]);
  const ph = tabla(x2["Paquetes del día"], "Guía");
  expect(ph.length).toBe(6);                          // encabezado + 4 paquetes + total
  expect(ph[5].slice(0, 2)).toEqual(["TOTAL", "4 paquete(s)"]);
  expect(errs).toEqual([]);
});

test("los datos quedan guardados al recargar y la app abre sin internet", async ({ page, context }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.nuevoLote(page);
  await page.click("#recEscribir");
  await A.responder(page, { g: "SINRED12345" });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(async () => (await caches.keys()).some(k => k.startsWith("bodega-v")));
  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => window.BODEGA_DATOS === true);
  await expect(page.locator("#net")).toBeVisible();
  await expect(page.locator("#stBodega")).toHaveText("1");
  await expect(page.locator("#recLista")).toContainText("SINRED12345");
  await context.setOffline(false);
  expect(errs).toEqual([]);
});
