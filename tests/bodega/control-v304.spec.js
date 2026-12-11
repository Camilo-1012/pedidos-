// v3.04: control para que la bodega no quede descuadrada.
//  - Cierre del día: contar la bodega, ver faltan/sobran, resolver (salió con un repartidor / poner en 0) y acta.
//  - Etiqueta con otro número que el listado: se empareja con la guía del listado (no se crea otro paquete).
//  - No liquidar con el equipo atrasado frente a la nube; subir en lotes que se parten si el servidor tarda.
const { test, expect, devices } = require("@playwright/test");
const A = require("./ayuda");
const { crearSupabase } = require("../supabase-falso");
const { agregarBodega } = require("./supabase-bodega");

const ridDe = (page, nombre) => page.evaluate(n => [...REPS.values()].find(r => r.nombre === n).rid, nombre);
const estado = (page, g) => page.evaluate(x => { const p = paq(x); return p ? {estado: p.estado, rid: p.rid, fisico: p.fisico, aj: (ajusteDe(p) || {d: {}}).d.aj || "", mot: (ajusteDe(p) || {d: {}}).d.motivo || ""} : null; }, g);

test("cierre del día: cuenta la bodega, muestra faltan y sobran, los resuelve y saca el acta", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await page.evaluate(() => {
    const lid = "L-cd"; registrar("LOTE", null, {lid, nombre: "Daniel · prueba", emp: "Xcargo", esperado: 0, prov: "Daniel"});
    for(const g of ["CD000001", "CD000003"]){ registrar("ESPERADO", g, {lid}); registrar("RECIBIDO", g, {lid}); }        // escaneados
    for(const g of ["CD000002", "CD000004"]){ registrar("ESPERADO", g, {lid}); registrar("RECIBIDO", g, {lid, al_importar: true}); }   // solo listado
    registrar("ESPERADO", "CD000005", {lid});                                                                              // por recibir
  });
  await page.click('nav.tabs button[data-v="vRecibir"]');
  await expect(page.locator("#cdEstado")).toContainText("Pendiente: hay 4 en bodega");
  await page.click("#cdAbrir");
  await expect(page.locator("#dlgLista")).toContainText("Cierre del día");
  await expect(page.locator("#cdKpis")).toContainText("4");
  await page.click("#cdScan");
  await expect(page.locator("#dlgScan")).toBeVisible();
  expect((await A.leer(page, "CD000001")).txt).toBe("En bodega ✓");
  expect((await A.leer(page, "CD000001")).tipo).toBe("rep");
  expect((await A.leer(page, "CD000002")).txt).toContain("confirmada");
  expect((await A.leer(page, "CD000005")).txt).toContain("Llegó");
  expect((await A.leerConRespuesta(page, "CD999999", "no")).txt).toContain("Sobra");
  expect((await estado(page, "CD000002")).fisico).toBe(true);
  expect((await estado(page, "CD000005")).estado).toBe("BODEGA");
  await page.click("#scClose");
  // Vuelve solo al conteo: según la app 5 (llegó CD000005), contados 3, faltan 2 (CD000003 y CD000004), sobra 1.
  await expect(page.locator("#cdKpis")).toContainText("5");
  expect(await A.kpi(page, "cdKpis", 1)).toBe("3");
  expect(await A.kpi(page, "cdKpis", 2)).toBe("2");
  expect(await A.kpi(page, "cdKpis", 3)).toBe("1");
  await expect(page.locator("#ltBody")).toContainText("Solo en el listado (nunca se escanearon) · 1");
  await expect(page.locator("#ltBody")).toContainText("Se escanearon antes · 1");
  await expect(page.locator("#ltBody")).toContainText("CD999999");
  // CD000003 salió con Jairo sin escanear.
  await page.locator('input[data-cd="CD000004"]').uncheck();
  await page.click("#cdAsignar");
  await A.responder(page, { rid: await ridDe(page, "Jairo") });
  const e3 = await estado(page, "CD000003");
  expect(e3.estado).toBe("RUTA"); expect(e3.rid).toBe(await ridDe(page, "Jairo"));
  // CD000004 no llegó: en 0 con motivo y número de cierre (CD-…), como un ajuste que se puede deshacer.
  await expect(page.locator("#ltBody")).toContainText("Faltan · 1");
  await page.click("#cdCero");
  await A.responder(page, { mot: "No llegó (solo estaba en el listado)" });
  const e4 = await estado(page, "CD000004");
  expect(e4.estado).toBe("FALTANTE"); expect(e4.aj).toMatch(/^CD-/); expect(e4.mot).toBe("No llegó (solo estaba en el listado)");
  await expect(page.locator("#ltBody")).toContainText("No falta nada");
  // Acta: resueltos 2 y la guía que sobra.
  await page.click("#ltActs button.primary");
  await expect(page.locator("#planilla")).toContainText("Acta de cierre del día");
  await expect(page.locator("#planilla")).toContainText("Resueltos en el cierre (2)");
  await expect(page.locator("#planilla")).toContainText("Salió con Jairo");
  await expect(page.locator("#planilla")).toContainText("CD999999");
  await page.locator("#ltActs button", { hasText: "Volver al conteo" }).click();
  await page.locator("#ltActs button", { hasText: "Cerrar" }).click();
  await expect(page.locator("#cdEstado")).toContainText("sobran 1");
  // El ajuste del cierre sale en «Ajustes anteriores» (se puede deshacer allí).
  expect(await page.evaluate(() => ajustesHechos().map(o => o.aj)[0])).toMatch(/^CD-/);
  expect(errs).toEqual([]);
});

test("etiqueta con otro número que el listado: al despachar y al recibir se usa la guía del listado (sin duplicar)", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await page.evaluate(() => {
    const lid = "L-par"; registrar("LOTE", null, {lid, nombre: "Daniel · par", emp: "Xcargo", esperado: 0, prov: "Daniel"});
    registrar("ESPERADO", "2601000011112222", {lid}); registrar("RECIBIDO", "2601000011112222", {lid, al_importar: true});
    registrar("ESPERADO", "2601000033334444", {lid});
  });
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "Jairo");
  await page.click("#desScan");
  const r = await A.leerConRespuesta(page, "XC2601000011112222", "si");
  expect(r.txt).toContain("Es 2601000011112222 del listado");
  expect((await estado(page, "2601000011112222")).estado).toBe("RUTA");
  expect(await estado(page, "XC2601000011112222")).toBeNull();
  // La 2.ª lectura de la misma etiqueta ya no pregunta: es la del listado.
  const r2 = await A.leer(page, "XC2601000011112222");
  expect(r2.txt).toContain("Es 2601000011112222");
  expect(r2.tipo).toBe("rep");
  // Mismos 8 números finales, otro prefijo; si se responde «no», se trata como antes (paquete fuera de listado).
  const r3 = A.leer(page, "IM00000033334444");
  await expect(page.locator("#scAskTxt")).toContainText("se parece a 2601000033334444");
  await page.click("#scAskNo");
  await expect(page.locator("#scAskTxt")).toContainText("no está en ningún listado");   // la pregunta de siempre
  await page.click("#scAskNo");
  expect((await r3).tipo).toBe("mal");
  expect((await estado(page, "2601000033334444")).estado).toBe("ESPERADO");
  await page.click("#scClose");
  // En Recibir, la etiqueta parecida recibe la del listado.
  await A.nuevoLote(page, "Xcargo", "L2");
  await page.click("#recScan");
  const r4 = await A.leerConRespuesta(page, "XX2601000033334444", "si");
  expect(r4.txt).toContain("Es 2601000033334444 del listado");
  expect((await estado(page, "2601000033334444")).estado).toBe("BODEGA");
  expect(errs).toEqual([]);
});

async function contexto(browser, nube){
  const ctx = await browser.newContext({ ...devices["Pixel 7"], baseURL: "http://localhost:8790" });
  await nube.instalar(ctx);
  const page = await ctx.newPage();
  return { ctx, page, errs: A.vigilarErrores(page) };
}
async function conectar(page){
  await A.entrar(page, "Camilo", A.PIN, true);
  await A.menu(page, "btnTeam");
  await page.fill("#tmEmail", "camilo@equipo.co"); await page.fill("#tmPass", "Clave-Camilo-1"); await page.click("#tmConnect");
  await expect(page.locator("#tmOn")).toBeVisible();
  await page.locator("#dlgTeam .dlgHead button").click();
}

test("no liquida con el equipo sin sincronizar; un lote grande se parte si el servidor tarda", async ({ browser }) => {
  test.setTimeout(90000);
  const sb = crearSupabase(), nube = agregarBodega(sb);
  const { ctx, page, errs } = await contexto(browser, nube);
  await conectar(page);
  await A.agregarRep(page, "Jairo");
  // 150 lecturas sin señal; el servidor solo acepta lotes de hasta 40 filas (simula el «statement timeout»).
  sb.db.bod.maxFilas = 40;
  await ctx.setOffline(true);
  const rid = await ridDe(page, "Jairo");
  await page.evaluate(r => { for(let i = 0; i < 75; i++){ const g = "LQ" + String(i).padStart(6, "0"); registrar("RECIBIDO", g, {lid: ""}); registrar("ASIGNADO", g, {rid: r}); } }, rid);
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await A.elegirRep(page, "devReps", "Jairo");
  await page.click("#devCerrar");
  await expect(page.locator("#dlgPedir")).toContainText("Este equipo no está al día");
  await expect(page.locator("#dlgPedir")).toContainText("no hay internet");
  await page.click("#pdNo");
  await expect(page.locator("#dlgLista")).toBeHidden();
  // Vuelve la señal: sincroniza (partiendo los lotes) y abre la liquidación sin preguntar.
  await ctx.setOffline(false);
  await page.click("#devCerrar");
  await expect(page.locator("#dlgLista")).toContainText("Liquidar a Jairo");
  expect(await page.evaluate(() => pendientesSubir().length)).toBe(0);
  expect(sb.db.bod.eventos.filter(e => e.guia && e.guia.startsWith("LQ")).length).toBe(150);
  expect(sb.db.bod.cortados).toBeGreaterThan(0);
  expect(errs).toEqual([]);
  await ctx.close();
});
