// Paquetes sin datos (v2.54) y salidas del día con su zona (v2.64).
// Sin datos: se reciben solo con la guía (sin pedir calle ni carrera). Al despachar, cada salida (1ª, 2ª…) tiene una
// zona y todo lo escaneado en ella queda en esa zona, aunque la dirección caiga en otra (la dirección no se borra).
// La planilla sale por salida o «Todas las del día». El repartidor completa la dirección en su Ruta (conexion.spec.js).
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

async function preparar(page){
  await A.entrar(page);
  await A.agregarRep(page, "Jairo"); await A.agregarRep(page, "John");
  await page.evaluate(() => {
    registrar("ZONA", null, {zid: "za", nombre: "Alcaparros", color: "#1f8a4c", cl: [130, 139], kr: [null, null], activa: true});
    registrar("ZONA", null, {zid: "zb", nombre: "Bilbao", color: "#d0421b", cl: [140, 149], kr: [null, null], activa: true});
    registrar("ZONA", null, {zid: "zc", nombre: "Lombardia", color: "#2f6fdf", cl: [150, 160], kr: [null, null], activa: true});
    pintarTodo();
  });
}
const zonaYUbic = (page, g) => page.evaluate(x => { const p = paq(x); const z = zonaDe(p); return {zona: z ? z.nombre : "", ubic: ubicTxt(p), estado: p.estado, sal: p.sal}; }, g);
const leerEn = async (page, g, cl) => { const p = A.leer(page, g); await expect(page.locator("#scUbic")).toBeVisible(); await page.fill("#ubCl", String(cl)); await page.fill("#ubKr", "100"); await page.click("#ubOk"); await p; };

test("recibir sin datos no pide calle ni carrera; la salida elegida pone la zona; Deshacer la quita", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await preparar(page);
  await A.nuevoLote(page, "Xcargo", "Sin listado");
  await expect(page.locator("#recUbicLbl")).toBeVisible();
  await expect(page.locator("#recUbic")).not.toBeChecked();
  await page.click("#recScan");
  for(const g of ["SD00000001", "SD00000002", "SD00000003"]){
    expect((await A.leer(page, g)).txt).toBe("Recibida → sin zona");
    await expect(page.locator("#scUbic")).toBeHidden();
  }
  await page.click("#scClose");
  await expect(page.locator("#recZonas .zcell", { hasText: "Sin zona" })).toHaveText("3Sin zonaXC 3");

  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "Jairo");
  await page.locator('#desZonasRep button[data-zid="za"]').click();
  await page.locator('#desZonasRep button[data-zid="zb"]').click();
  await expect(page.locator("#desSalida")).toContainText("Ninguna hoy");
  // Dos zonas: al escanear pide la zona de la 1ª salida.
  await page.click("#desScan");
  await expect(page.locator("#pdTitle")).toHaveText("1ª salida de Jairo");
  await expect(page.locator("#pd_zid option")).toHaveText(["Alcaparros", "Bilbao", "Lombardia (no es de sus zonas)"]);
  await A.responder(page, {zid: "zb"});
  expect((await A.leer(page, "SD00000001")).txt).toBe("Para Jairo · Bilbao");
  expect((await A.leer(page, "SD00000002")).txt).toBe("Para Jairo · Bilbao");
  expect(await zonaYUbic(page, "SD00000001")).toEqual({zona: "Bilbao", ubic: "Sin ubicación", estado: "RUTA", sal: 1});
  expect(await page.evaluate(() => (POR_GUIA.get("SD00000001") || []).filter(e => e.tipo === "ASIGNADO").pop().d)).toMatchObject({zona: "Bilbao", sal: 1, zsal: "zb"});
  await page.click("#scUndo");
  expect(await zonaYUbic(page, "SD00000002")).toEqual({zona: "", ubic: "Sin ubicación", estado: "BODEGA", sal: 0});
  await page.click("#scClose");
  await expect(page.locator("#desSalida .salAct b")).toHaveText("1ª salida · Bilbao");
  await expect(page.locator("#desZonaSin")).toHaveCount(0);        // con salida, el selector de «sin datos» sobra
  expect(errs).toEqual([]);
});

test("la zona de la salida manda sobre la dirección (con aviso); al corregir o devolver vuelve la de la dirección", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await preparar(page);
  await A.nuevoLote(page, "Xcargo", "Mixto");
  await page.check("#recUbic");
  await page.click("#recScan");
  await leerEn(page, "SD00000010", 155);                                                                   // dirección en Lombardia
  const q = A.leer(page, "SD00000011"); await expect(page.locator("#scUbic")).toBeVisible(); await page.click("#ubSaltar"); await q;   // sin datos
  await page.click("#scClose");
  await page.uncheck("#recUbic");
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "John");
  await page.locator('#desZonasRep button[data-zid="zc"]').click();
  await A.elegirRep(page, "desReps", "Jairo");
  await page.locator('#desZonasRep button[data-zid="za"]').click();
  await page.click("#desScan");                                        // una sola zona: la 1ª salida se crea sola
  const r = await A.leer(page, "SD00000010");
  expect(r.txt).toBe("Para Jairo · Alcaparros (dirección en Lombardia)"); expect(r.cls).toBe("aviso");
  expect((await A.leer(page, "SD00000011")).txt).toBe("Para Jairo · Alcaparros");
  await page.click("#scClose");
  // Corregir: pasar SD00000010 a John (sin salida hoy) → vuelve la zona de su dirección.
  await page.locator('#desLista li[data-guia="SD00000010"]').click();
  await page.locator("#ccReps button", { hasText: "John" }).click();
  expect(await zonaYUbic(page, "SD00000010")).toMatchObject({zona: "Lombardia", estado: "RUTA", sal: 0});
  // Devolver SD00000011: vuelve a bodega sin la zona de la salida.
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await A.elegirRep(page, "devReps", "Jairo");
  await page.click("#devScan"); await A.leer(page, "SD00000011"); await page.click("#scClose");
  expect(await zonaYUbic(page, "SD00000011")).toEqual({zona: "", ubic: "Sin ubicación", estado: "BODEGA", sal: 0});
  expect(errs).toEqual([]);
});

test("varias salidas en el día: cada una con su zona; planilla por salida y «Todas las del día» (subtotal por zona y empresa)", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await preparar(page);
  await A.nuevoLote(page, "Xcargo", "XC");
  await page.check("#recUbic");
  await page.click("#recScan");
  await leerEn(page, "2600000000000001", 132); await leerEn(page, "2600000000000002", 155); await leerEn(page, "2600000000000003", 145);
  await page.click("#scClose");
  await A.nuevoLote(page, "iMile", "IM");
  await page.click("#recScan"); await leerEn(page, "6111000000001", 135); await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "Jairo");
  for(const z of ["za", "zb", "zc"]) await page.locator(`#desZonasRep button[data-zid="${z}"]`).click();
  // 1ª salida: Alcaparros (2 XC + 1 iM; uno con dirección en Lombardia).
  await page.click("#desScan"); await A.responder(page, {zid: "za"});
  for(const g of ["2600000000000001", "2600000000000002", "6111000000001"]) await A.leer(page, g);
  await page.click("#scClose");
  // 2ª salida: Bilbao.
  await page.click("#desNuevaSal");
  await expect(page.locator("#pdTitle")).toHaveText("2ª salida de Jairo");
  await expect(page.locator("#pd_zid")).toHaveValue("zb");             // propone la zona que aún no salió
  await A.responder(page, {});
  await page.click("#desScan"); await A.leer(page, "2600000000000003"); await page.click("#scClose");
  await expect(page.locator("#desSalida .salLista .chip")).toHaveText(["1ª · Alcaparros · 3", "2ª · Bilbao · 1"]);

  // Planilla: abre en la salida actual (2ª).
  await page.click("#desPlanilla");
  await expect(page.locator("#ltBody .salSel button")).toHaveText(["1ª salida · Alcaparros · 3", "2ª salida · Bilbao · 1", "Todas las del día"]);
  await expect(page.locator("#ltBody .salSel button[aria-pressed='true']")).toHaveText("2ª salida · Bilbao · 1");
  await expect(page.locator("#planilla .plSal")).toHaveText("2ª salida · Bilbao");
  await expect(page.locator("#planilla .plNum b")).toHaveText(/-S2$/);
  await expect(page.locator("#planilla .plTb tbody tr:not(.plZona)")).toHaveCount(1);
  // 1ª salida: subtotal por zona y empresa.
  await page.locator("#ltBody .salSel button", { hasText: "1ª salida" }).click();
  await expect(page.locator("#planilla .plSal")).toHaveText("1ª salida · Alcaparros");
  await expect(page.locator("#planilla .plTbZ thead th")).toHaveText(["Zona", "Xcargo", "iMile", "Total"]);
  await expect(page.locator("#planilla .plTbZ tbody tr")).toHaveText(["Alcaparros213", "Total213"]);
  // v2.78: Todas = UNA planilla con lo del día sumado (antes salía una por salida, sin sumar).
  await page.locator("#ltBody .salSel button", { hasText: "Todas" }).click();
  await expect(page.locator("#ltBody .pl")).toHaveCount(1);
  await expect(page.locator("#planilla .plSal")).toHaveText("Todas las salidas del día (2)");
  await expect(page.locator("#planilla .plNum b")).toHaveText(/-T$/);
  await expect(page.locator("#planilla .plRes .plBox.tot b")).toHaveText("4");
  await expect(page.locator("#planilla .plPorSal .plBox")).toHaveText(["3 1ª salida · Alcaparros", "1 2ª salida · Bilbao"].map(t => t.replace(" ", "")));
  await expect(page.locator("#planilla .plTbZ tbody tr").last()).toHaveText(/^Total.*4$/);
  await expect(page.locator("#planilla .plTb thead th")).toHaveText(["#", "Guía", "Salida", "Empresa", "Proveedor", "Zona", "Ubicación", "✓"]);
  expect((await page.locator("#planilla .plTb tbody tr:not(.plZona) .plSalC").allTextContents()).sort()).toEqual(["1ª", "1ª", "1ª", "2ª"]);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#ltActs button", { hasText: "Excel" }).click()]);
  expect(dl.suggestedFilename()).toMatch(/-todas\.xlsx$/);
  const hx = A.leerXlsx(await dl.path());
  expect(Object.keys(hx)).toEqual(["Todas las salidas"]);
  expect(hx["Todas las salidas"][0].slice(0, 4)).toEqual(["#", "Guía", "Salida", "Zona"]);
  expect(hx["Todas las salidas"].some(f => f[0] === "1ª salida · Alcaparros" && f[1] === 3)).toBe(true);
  const rid0 = await page.evaluate(() => prefs.rep);
  const tx = await page.evaluate(r => textoDeDatos(datosPlanilla(REPS.get(r), "todas")), rid0);
  expect(tx).toContain("Total: 4"); expect(tx).toContain("Por salida: 1ª salida · Alcaparros 3 · 2ª salida · Bilbao 1");
  expect(await page.evaluate(async r => (await imagenPlanilla(datosPlanilla(REPS.get(r), "todas"))).size, rid0)).toBeGreaterThan(10000);
  const rid = await page.evaluate(() => prefs.rep);
  expect(await page.evaluate(r => textoPlanilla(REPS.get(r), delRepartidor(r), 1), rid)).toContain("Planilla de salida · Jairo · 1ª salida · Alcaparros");
  const img = await page.evaluate(async r => (await imagenPlanilla(datosPlanilla(REPS.get(r), 1))).size, rid);
  expect(img).toBeGreaterThan(10000);
  await page.screenshot({ path: test.info().outputPath("salidas.png") });
  expect(errs).toEqual([]);
});

test("v2.68: pasar una salida completa a otro repartidor (se despachó al que no era)", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await preparar(page);
  await A.nuevoLote(page, "Xcargo", "L1");
  const gs = ["PS00000001", "PS00000002", "PS00000003", "PS00000004"];
  await page.click("#recScan"); for(const g of gs) await A.leer(page, g); await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "John");
  await page.locator('#desZonasRep button[data-zid="zc"]').click();
  await page.click("#desScan"); for(const g of gs) await A.leer(page, g); await page.click("#scClose");
  // Uno ya devuelto: no se mueve.
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await A.elegirRep(page, "devReps", "John");
  await page.click("#devScan"); await A.leer(page, "PS00000004"); await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await page.click("#desPasarSal");
  await expect(page.locator("#pd_sal option")).toHaveText(["1ª salida · Lombardia · 3 en ruta"]);
  await page.selectOption("#pd_rid", { label: "Jairo" });
  await page.click("#pdYes");
  await expect(page.locator("#dlgPedir")).toContainText("3 paquete(s) de la 1ª salida · Lombardia pasan de John a Jairo");
  await page.click("#pdYes");
  await expect(page.locator("#dlgPedir")).toBeHidden();
  const est = await page.evaluate(() => ["PS00000001", "PS00000002", "PS00000003", "PS00000004"].map(g => { const p = paq(g); return [p.estado, repNombre(p.rid || p.ultRid), zonaDe(p) ? zonaDe(p).nombre : "", p.sal]; }));
  expect(est).toEqual([["RUTA", "Jairo", "Lombardia", 1], ["RUTA", "Jairo", "Lombardia", 1], ["RUTA", "Jairo", "Lombardia", 1], ["BODEGA", "John", "", 0]]);
  expect(await page.evaluate(() => POR_GUIA.get("PS00000001").filter(e => e.tipo === "ASIGNADO").pop().d)).toMatchObject({reasigna: true, motivo: "Salida pasada", zona: "Lombardia", sal: 1, zsal: "zc"});
  await expect(page.locator("#desReps button", { hasText: "John" })).toContainText("Hoy 0");
  await expect(page.locator("#desReps button", { hasText: "Jairo" })).toContainText("Hoy 3");
  // En la planilla de Jairo sale su 1ª salida · Lombardia con los 3.
  await A.elegirRep(page, "desReps", "Jairo");
  await expect(page.locator("#desSalida .salAct b")).toHaveText("1ª salida · Lombardia");
  await page.click("#desPlanilla");
  await expect(page.locator("#planilla .plSal")).toHaveText("1ª salida · Lombardia");
  await expect(page.locator("#planilla .plTb tbody tr:not(.plZona)")).toHaveCount(3);
  expect(errs).toEqual([]);
});
