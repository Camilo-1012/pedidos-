// v3.05: «Deshacer salida…» en Despachar → Salida actual. El despachador cree que escaneó mal y quiere quitarle al
// repartidor todo lo de esa salida para escanearlo otra vez. Se anulan las asignaciones de HOY a él (también los
// cambios de zona); no se tocan lo reportado desde su app ni lo que salió con él otro día. Nada se borra.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");
test.use({ timezoneId: "America/Bogota" });

test("deshacer salida: quita lo de hoy, respeta reportes y días anteriores, y se vuelve a escanear en la misma salida", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo"); await A.agregarRep(page, "John");
  await page.evaluate(() => {
    registrar("ZONA", null, {zid: "zc", nombre: "Lombardia", color: "#2f6fdf", cl: [150, 160], kr: [null, null], activa: true});
    // AY00000001 salió ayer con John (como si llegara de la nube).
    const rid = [...REPS.values()].find(r => r.nombre === "John").rid;
    const ayer = new Date(Date.now() - 864e5); ayer.setHours(10, 0, 0, 0);
    const t = m => new Date(ayer.getTime() + m * 60000).toISOString();
    const ev = (tipo, guia, d, m) => ({id: crypto.randomUUID(), at: t(m), tipo, guia, d, por: "Camilo", dev: "x"});
    aplicarRemotos([ev("RECIBIDO", "AY00000001", {lid: "", emp: "Xcargo"}, 1), ev("ASIGNADO", "AY00000001", {rid, sal: 1}, 2)]);
    pintarTodo();
  });
  await A.nuevoLote(page, "Xcargo", "L1");
  const gs = ["PS00000001", "PS00000002", "PS00000003", "PS00000004"];
  await page.click("#recScan"); for(const g of [...gs, "PS00000005"]) await A.leer(page, g); await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "John");
  await page.locator('#desZonasRep button[data-zid="zc"]').click();
  await page.click("#desScan"); for(const g of gs) await A.leer(page, g); await page.click("#scClose");
  await page.evaluate(() => {
    const john = repActual().rid, jairo = [...REPS.values()].find(r => r.nombre === "Jairo").rid, ds = {sal: 1, zsal: "zc"};
    registrar("NO_ENTREGADO", "PS00000003", {rid: john, motivo: "No estaba"});                    // reportado: no se toca
    registrar("ASIGNADO", "PS00000002", {rid: john, reasigna: true, de: john, motivo: "Cambio de zona", ...ds});   // cadena de 2
    registrar("ASIGNADO", "PS00000005", {rid: jairo});                                            // venía de Jairo
    registrar("ASIGNADO", "PS00000005", {rid: john, reasigna: true, de: jairo, ...ds});
    registrar("ASIGNADO", "AY00000001", {rid: john, reasigna: true, de: john, motivo: "Cambio de zona", ...ds});  // salió ayer
    pintarTodo();
  });
  await page.click("#desDeshacerSal");
  await expect(page.locator("#ltTitle")).toHaveText("Deshacer 1ª salida de John");
  await expect(page.locator("#dsLista li")).toHaveCount(4);
  await expect(page.locator("#dsLista li", { hasText: "PS00000005" })).toContainText("vuelve a Jairo");
  await expect(page.locator("#dsLista li", { hasText: "PS00000001" })).toContainText("vuelve a bodega");
  await expect(page.locator("#dsNo li")).toHaveCount(2);
  await expect(page.locator("#dsNo li", { hasText: "PS00000003" })).toContainText("ya lo reportó");
  await expect(page.locator("#dsNo li", { hasText: "AY00000001" })).toContainText("día anterior");
  await expect(page.locator("#dsOk")).toHaveText("Quitar 4 de John");
  await page.locator('input[data-ds="PS00000004"]').uncheck();
  await expect(page.locator("#dsOk")).toHaveText("Quitar 3 de John");
  await page.click("#dsOk");
  await expect(page.locator("#dlgPedir")).toContainText("3 paquete(s) de la 1ª salida · Lombardia salen de la ruta de John");
  await page.click("#pdYes");
  await expect(page.locator("#dlgLista")).toBeHidden();
  const est = () => page.evaluate(() => ["PS00000001", "PS00000002", "PS00000003", "PS00000004", "PS00000005", "AY00000001"].map(g => { const p = paq(g); return [p.estado, p.estado === "RUTA" ? repNombre(p.rid) : ""]; }));
  expect(await est()).toEqual([["BODEGA", ""], ["BODEGA", ""], ["RUTA", "John"], ["RUTA", "John"], ["RUTA", "Jairo"], ["RUTA", "John"]]);
  // Nada se borra: quedan los ANULAR con su motivo.
  expect(await page.evaluate(() => POR_GUIA.get("PS00000002").filter(e => e.tipo === "ANULAR" && e.d.motivo === "Deshacer salida").length)).toBe(2);
  // Se vuelve a escanear: queda en la misma salida y zona.
  await expect(page.locator("#desSalida .salAct b")).toHaveText("1ª salida · Lombardia");
  await page.click("#desScan"); await A.leer(page, "PS00000001"); await A.leer(page, "PS00000002"); await page.click("#scClose");
  expect(await page.evaluate(() => ["PS00000001", "PS00000002"].map(g => { const p = paq(g); return [p.estado, repNombre(p.rid), p.sal, zonaDe(p).nombre]; })))
    .toEqual([["RUTA", "John", 1, "Lombardia"], ["RUTA", "John", 1, "Lombardia"]]);
  // Llevados: lo anulado no cuenta doble; el celular y la nube dan lo mismo.
  const ll = await page.evaluate(() => {
    const rid = repActual().rid, q = quincenaDe(new Date().toISOString());
    const det = conteosLocales(rid, q).det, loc = [...new Set(det.map(x => x.guia + "|" + diaDe(x.at)))].sort();
    const nube = resumenEventosQ([...EV.values()], q).get(rid);
    return {loc, nube: nube ? [...nube.llev].sort() : []};
  });
  expect(ll.loc.filter(k => k.startsWith("PS00000001|"))).toHaveLength(1);
  expect(ll.nube).toEqual(ll.loc);
  expect(errs).toEqual([]);
});
