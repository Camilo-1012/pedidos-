// v2.72: «eran 554 y solo cuenta 550». Las guías de un listado que ya estaban en otro cargue se quedan allá: ahora se
// muestran cuáles son (antes de importar y al terminar), con su estado. Y la lista «Nuevos al despachar» de Consultar
// (paquetes creados en Despachar, sin listado ni recepción). Guías inventadas: nada de clientes reales.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");
const csv = (nombre, guias) => ({ name: nombre, mimeType: "text/csv", buffer: Buffer.from("Guia;Direccion\n" + guias.map(g => g + ";Calle 140 # 150-10").join("\n")) });

test("listado con guías que ya estaban en otro cargue: dice cuáles son y dónde están", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Pedro");
  // Ayer: un cargue con dos guías; una salió con Pedro y no se liquidó.
  await A.nuevoLote(page, "Xcargo", "Ayer");
  await page.click("#recManifiesto"); await page.setInputFiles("#imFile", csv("ayer.csv", ["1111222233334441", "1111222233334442"]));
  await page.click("#imOk");
  await page.evaluate(() => { registrar("ASIGNADO", "1111222233334441", {rid: [...REPS.values()][0].rid}); pintarTodo(); });

  // Hoy: el listado trae 5, dos de ellas ya estaban.
  const hoy = ["1111222233334441", "1111222233334442", "5555666677778881", "5555666677778882", "IM10000000852603"];
  await A.nuevoLote(page, "Xcargo", "Hoy");
  await page.click("#recManifiesto"); await page.setInputFiles("#imFile", csv("hoy.csv", hoy));
  await expect(page.locator("#imPaso2 .kpi b").first()).toHaveText("5");
  await expect(page.locator("#imPaso2 .yaEst")).toContainText("2 en «Ayer");
  await expect(page.locator("#imPaso2 .yaEst")).toContainText("1111222233334441");
  await expect(page.locator("#imPaso2 .yaEst")).toContainText("En ruta con Pedro");
  await page.click("#imOk");
  await expect(page.locator("#ltTitle")).toHaveText("2 guía(s) también venían en otro cargue");
  await expect(page.locator("#ltBody")).toContainText("traía 5 guías y las 5 quedaron en este cargue");
  await page.locator("#ltBody").screenshot({ path: test.info().outputPath("ya-estaban.png") });
  await page.locator("#ltActs button", { hasText: "Entendido" }).click();
  expect(await A.kpi(page, "recKpis", 0)).toBe("5");                              // v2.74: el archivo carga completo
  expect(await A.kpi(page, "recKpis", 2)).toBe("0");                              // ninguna falta
  expect(await page.evaluate(() => [paq("1111222233334441").estado, paq("1111222233334441").rid === [...REPS.values()][0].rid])).toEqual(["RUTA", true]);
  expect(await page.evaluate(() => paq("IM10000000852603").emp)).toBe("iMile");   // iMile con «IM» + 14 números
  expect(errs).toEqual([]);
});

test("Consultar → «Nuevos al despachar»: los paquetes creados en Despachar sin listado", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Javier");
  await A.nuevoLote(page, "Xcargo", "L1");
  await page.click("#recManifiesto"); await page.setInputFiles("#imFile", csv("l1.csv", ["1111222233334441"])); await page.click("#imOk");
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await page.locator("#desReps button", { hasText: "Javier" }).click();
  await page.click("#desScan");
  expect((await A.leer(page, "1111222233334441")).tipo).toBe("ok");               // del listado: no es «nuevo»
  for(const g of ["BG-26111482CLAM7TF4", "9999888877776666"]) await A.leerConRespuesta(page, g, "si");
  await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vConsultar"]');
  await page.click("#conNuevos");
  await expect(page.locator("#conListaBox h3")).toHaveText("Nuevos al despachar (2)");
  await expect(page.locator("#conLista")).toContainText("BG-26111482CLAM7TF4");
  await expect(page.locator("#conLista")).toContainText("número raro");
  await expect(page.locator("#conLista")).not.toContainText("1111222233334441");
  await page.addStyleTag({ content: ".toast{display:none!important}" });
  await page.locator("#conListaBox").screenshot({ path: test.info().outputPath("nuevos.png") });
  // Tocar uno abre su ficha con «Quitar: guía mal leída».
  await page.locator('#conLista li[data-guia="BG-26111482CLAM7TF4"]').click();
  await expect(page.locator("#conQuitar")).toHaveText("Quitar: guía mal leída");
  expect(errs).toEqual([]);
});
