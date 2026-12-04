// v2.95: devolver al proveedor los paquetes fuera de zona: en bodega, nunca despachados y con calle/carrera que no cae
// en ninguna zona activa. Lista con todos marcados → confirmar → RETORNO con acta aparte (AF-…), motivo con la dirección.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

test("fuera de zona: solo los de dirección fuera de las zonas y sin despachar; acta aparte; salen de bodega", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await page.evaluate(() => {
    registrar("ZONA", null, {zid: "zb", nombre: "Berlin", color: "#2a6fdb", cl: [140, 149], kr: [null, null], activa: true});
    registrar("LOTE", null, {lid: "ld", nombre: "Daniel", emp: "Xcargo", esperado: 0, prov: "Daniel"});
    registrar("LOTE", null, {lid: "lj", nombre: "Javier", emp: "Xcargo", esperado: 0, prov: "Javier"});
    const rec = (g, lid, cl, kr) => { registrar("RECIBIDO", g, {lid, emp: "Xcargo"}); if(cl != null || kr != null) registrar("UBICACION", g, {cl, kr}); };
    rec("FZ00000001", "ld", 170, 50);     // fuera de zona (Daniel)
    rec("FZ00000002", "ld", 175, 60);     // fuera de zona (Daniel)
    rec("FZ00000003", "ld", 141, 150);    // en Berlin: no
    rec("FZ00000004", "ld", null, null);  // sin datos: no
    rec("FZ00000005", "ld", 180, 70);     // fuera de zona pero ya se despachó: no
    registrar("ASIGNADO", "FZ00000005", {rid: [...REPS.values()][0].rid});
    rec("FZ00000006", "lj", 190, 80);     // fuera de zona (Javier)
    pintarTodo();
  });
  await page.click('nav.tabs button[data-v="vDevolver"]');
  await expect(page.locator("#devFueraN")).toHaveText("3");
  await page.click("#devFueraBtn");
  await expect(page.locator("#pd_prov option")).toHaveCount(2);
  await page.selectOption("#pd_prov", "Daniel");
  await page.click("#pdYes");
  await expect(page.locator("#ltTitle")).toHaveText("Fuera de zona · Daniel");
  await expect(page.locator("#ltBody input[data-fz]")).toHaveCount(2);
  await expect(page.locator("#ltBody")).toContainText("Calle 170 · Carrera 50");
  await expect(page.locator("#fzOk")).toHaveText("Entregar 2 a Daniel");
  await page.locator("#dlgLista").screenshot({ path: test.info().outputPath("lista-fuera-de-zona.png") });
  await page.click("#fzOk");
  await expect(page.locator("#pdTitle")).toHaveText("Devolver fuera de zona");
  await page.click("#pdYes");
  await expect(page.locator("#ltTitle")).toHaveText("Acta · Daniel");
  await expect(page.locator("#planilla h1")).toHaveText("Acta de devolución · fuera de zona");
  await expect(page.locator("#planilla .plNum b")).toHaveText(/^AF-/);
  await expect(page.locator("#planilla .plTb tbody tr")).toHaveCount(2);
  await expect(page.locator("#planilla .plTb tbody tr").first()).toContainText("Fuera de zona (Calle 170 · Carrera 50)");
  await page.locator("#planilla").screenshot({ path: test.info().outputPath("acta-fuera-de-zona.png") });
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => ["FZ00000001", "FZ00000002", "FZ00000003", "FZ00000004", "FZ00000005", "FZ00000006"].map(g => paq(g).estado)))
    .toEqual(["RETORNADO", "RETORNADO", "BODEGA", "BODEGA", "RUTA", "BODEGA"]);
  await expect(page.locator("#devFueraN")).toHaveText("1");
  // Los devueltos de repartidores no se mezclan: «Devolver al proveedor» no cuenta estos.
  await expect(page.locator("#devProvN")).toBeHidden();
  expect(errs).toEqual([]);
});
