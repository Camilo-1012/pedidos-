// v2.98: control de bodega por proveedor en Recibir: todo lo que está en bodega de cualquier día, por proveedor, con
// sin zona, fuera de zona, días anteriores, devueltos y por recibir; franja de aviso; lista al tocar; Excel; y en
// Despachar, cuando ya salieron todos, «Quedan N en bodega…».
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");
test.use({ timezoneId: "America/Bogota" });

async function datos(page){
  await page.evaluate(() => {
    registrar("ZONA", null, {zid: "zb", nombre: "Berlin", color: "#2a6fdb", cl: [140, 149], kr: [null, null], activa: true});
    registrar("LOTE", null, {lid: "ld", nombre: "Daniel 7 dic", emp: "Xcargo", esperado: 0, prov: "Daniel"});
    registrar("LOTE", null, {lid: "lj", nombre: "Javier 7 dic", emp: "Xcargo", esperado: 0, prov: "Javier"});
    const rec = (g, lid, cl, kr) => { registrar("ESPERADO", g, {lid, emp: "Xcargo"}); registrar("RECIBIDO", g, {lid, emp: "Xcargo"}); if(cl != null || kr != null) registrar("UBICACION", g, {cl, kr}); };
    rec("CP00000001", "ld", 141, 150);    // Daniel, en zona
    rec("CP00000002", "ld", null, null);  // Daniel, sin zona
    rec("CP00000003", "ld", 170, 50);     // Daniel, fuera de zona
    rec("CP00000004", "lj", 142, 150);    // Javier, en zona
    registrar("ESPERADO", "CP00000005", {lid: "lj", emp: "Xcargo"});   // Javier, por recibir
  });
  // Uno de Daniel que llegó ayer y sigue en bodega.
  await page.evaluate(() => {
    const ayer = new Date(Date.now() - 86400000).toISOString();
    aplicarRemotos([{id: "ay1", tipo: "ESPERADO", guia: "CP00000006", d: {lid: "ld", emp: "Xcargo"}, at: ayer, por: "Luis", dev: "otro"},
                    {id: "ay2", tipo: "RECIBIDO", guia: "CP00000006", d: {lid: "ld", emp: "Xcargo"}, at: ayer, por: "Luis", dev: "otro"},
                    {id: "ay3", tipo: "UBICACION", guia: "CP00000006", d: {cl: 143, kr: 150}, at: ayer, por: "Luis", dev: "otro"}]);
    pintarTodo();
  });
}

test("control por proveedor: conteos, aviso, lista, Excel; en Despachar «Quedan N en bodega»", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await datos(page);
  await page.click('nav.tabs button[data-v="vRecibir"]');
  const ctrl = page.locator("#recControl");
  if(!(await ctrl.evaluate(d => d.open))) await ctrl.locator("summary").click();
  await expect(page.locator("#ctrlTot")).toHaveText("5 en bodega");
  const fila = n => page.locator("#ctrlBody tbody tr").nth(n);
  // Daniel: 4 en bodega (1 en zona, 1 sin zona, 1 fuera, 1 de ayer), Javier: 1 en bodega + 1 por recibir.
  const nums = n => fila(n).locator("td").evaluateAll(ts => ts.map(t => (t.querySelector("button, .cero") || t).textContent.trim()));
  await expect(fila(0).locator("th")).toHaveText("Daniel");
  expect(await nums(0)).toEqual(["4", "0", "1", "1", "1", "0", "0"]);   // en bodega, sin escanear (v3.02), sin zona, fuera, días anteriores, devueltos, por recibir
  await expect(fila(1).locator("th")).toHaveText("Javier");
  expect(await nums(1)).toEqual(["1", "0", "0", "0", "0", "0", "1"]);
  expect(await nums(2)).toEqual(["5", "0", "1", "1", "1", "0", "1"]);
  await expect(page.locator("#ctrlAviso")).toBeVisible();
  await expect(page.locator("#ctrlAviso")).toContainText("Daniel: 1 de días anteriores, 1 sin zona, 1 fuera de zona");
  await page.locator("#vRecibir").screenshot({ path: test.info().outputPath("control-celular.png"), clip: undefined });
  // Tocar «Sin zona» de Daniel.
  await page.locator('#ctrlBody button[data-pv="Daniel"][data-k="sz"]').click();
  await expect(page.locator("#ltTitle")).toHaveText("Sin zona · Daniel (1)");
  await expect(page.locator("#ltBody")).toContainText("CP00000002");
  await expect(page.locator("#ltBody")).toContainText("sin calle ni carrera");
  await page.keyboard.press("Escape");
  await page.locator('#ctrlBody button[data-pv="Daniel"][data-k="ant"]').click();
  await expect(page.locator("#ltBody")).toContainText("CP00000006");
  await expect(page.locator("#ltBody")).toContainText("1 día(s) en bodega");
  await page.keyboard.press("Escape");
  // Excel.
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#ctrlExcel")]);
  expect(dl.suggestedFilename()).toMatch(/^control-bodega-\d{4}-\d{2}-\d{2}\.xlsx$/);
  // Se recuerda abierto o recogido.
  await ctrl.locator("summary").click();
  // El evento «toggle» de <details> llega después del clic (tarea aparte): esperar a que se guarde.
  await expect.poll(() => page.evaluate(() => prefs.ctrlAbierto)).toBe(false);
  // Sin alertas no sale la franja: despachar los de Daniel con problemas no aplica; quitamos alertas despachando todo.
  await page.evaluate(() => { const rid = [...REPS.values()][0].rid; registrar("ASIGNADO", "CP00000001", {rid}); pintarTodo(); });
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await expect(page.locator("#desReps .repsTodos")).toContainText("Quedan 4 en bodega");
  await expect(page.locator("#desReps .repsTodos")).toContainText("Daniel: 3 en bodega");
  expect(errs).toEqual([]);
});

test("sin nada raro no sale la franja de aviso", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await page.evaluate(() => {
    registrar("ZONA", null, {zid: "zb", nombre: "Berlin", color: "#2a6fdb", cl: [140, 149], kr: [null, null], activa: true});
    registrar("LOTE", null, {lid: "ld", nombre: "Daniel", emp: "Xcargo", esperado: 0, prov: "Daniel"});
    registrar("RECIBIDO", "CP00000011", {lid: "ld", emp: "Xcargo"}); registrar("UBICACION", "CP00000011", {cl: 141, kr: 150});
    pintarTodo();
  });
  await page.click('nav.tabs button[data-v="vRecibir"]');
  await expect(page.locator("#ctrlTot")).toHaveText("1 en bodega");
  await expect(page.locator("#ctrlAviso")).toBeHidden();
  expect(errs).toEqual([]);
});
