// v2.81: Consultar dice arriba, sin leer el recorrido, quién tiene la guía (repartidor, bodega, sin llegar, entregada,
// faltante, proveedor). Las lecturas corregidas quedan ocultas tras un botón; siguen en el recorrido.
// v2.82: el recorrido es plegable (cerrado en el celular por defecto) y se recuerda.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

async function consultar(page, g){
  await page.click('nav.tabs button[data-v="vConsultar"]');
  await page.fill("#conGuia", g); await page.click("#conForm button[type=submit]");
  await expect(page.locator("#conRes .guiaG")).toHaveText(g);
}

test("Consultar responde quién tiene la guía en cada estado", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await A.agregarRep(page, "Leydi");
  await A.nuevoLote(page, "Xcargo", "L1");
  await page.evaluate(() => {
    const lid = loteActual().lid, rid = n => [...REPS.values()].find(r => r.nombre === n).rid;
    for(const g of ["QW00000001", "QW00000002", "QW00000003", "QW00000004", "QW00000005"]) registrar("RECIBIDO", g, {lid, emp: "Xcargo"});
    registrar("ESPERADO", "QW00000006", {lid});
    registrar("ASIGNADO", "QW00000002", {rid: rid("Jairo"), sal: 1});
    registrar("ASIGNADO", "QW00000003", {rid: rid("Leydi"), sal: 1});
    registrar("ENTREGADO", "QW00000003", {rid: rid("Leydi"), por_rep: true});
    registrar("ASIGNADO", "QW00000004", {rid: rid("Jairo"), sal: 1});
    registrar("DEVUELTO", "QW00000004", {rid: rid("Jairo"), motivo: "Dirección errada"});
    registrar("ASIGNADO", "QW00000005", {rid: rid("Leydi"), sal: 2});
    registrar("NO_ENTREGADO", "QW00000005", {rid: rid("Leydi"), motivo: "No estaba"});
    pintarTodo();
  });

  const donde = page.locator("#conRes .donde");
  await consultar(page, "QW00000001");
  await expect(donde.locator(".dondeEtq")).toHaveText("Está en la bodega");
  await expect(donde.locator(".dondeQuien")).toHaveText("En bodega");
  await expect(donde).toContainText("Cargue «");
  await expect(page.locator("#conCorregir")).toHaveCount(0);

  await consultar(page, "QW00000002");
  await expect(donde.locator(".dondeEtq")).toHaveText("La tiene el repartidor");
  await expect(donde.locator(".dondeQuien")).toHaveText("Jairo");
  await expect(donde).toContainText("1ª salida");
  await expect(donde.locator("#conCorregir")).toBeVisible();

  await consultar(page, "QW00000003");
  await expect(donde.locator(".dondeEtq")).toHaveText("Entregada al cliente");
  await expect(donde.locator(".dondeQuien")).toHaveText("Leydi");
  await expect(donde).toContainText("desde su app");

  await consultar(page, "QW00000004");
  await expect(donde.locator(".dondeQuien")).toHaveText("En bodega (devuelta)");
  await expect(donde).toContainText("por Jairo · Dirección errada");

  await consultar(page, "QW00000005");
  await expect(donde.locator(".dondeQuien")).toHaveText("Leydi");
  await expect(donde).toContainText("Reportó «No estaba»");
  await expect(donde).toContainText("2ª salida");

  await consultar(page, "QW00000006");
  await expect(donde.locator(".dondeEtq")).toHaveText("Aún no llega a la bodega");
  await expect(donde.locator(".dondeQuien")).toHaveText("Sin recibir");

  await page.locator("#conRes").screenshot({ path: test.info().outputPath("quien-la-tiene.png") });
  expect(errs).toEqual([]);
});

test("recorrido plegable; las lecturas corregidas se ocultan y se pueden ver", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await A.nuevoLote(page, "Xcargo", "L1");
  await page.evaluate(() => {
    const lid = loteActual().lid, rid = [...REPS.values()].find(r => r.nombre === "Jairo").rid;
    const e = registrar("RECIBIDO", "QW00000010", {lid, emp: "Xcargo"});
    registrar("ANULAR", "QW00000010", {ref: e.id, motivo: "Prueba"});
    registrar("RECIBIDO", "QW00000010", {lid, emp: "Xcargo"});
    registrar("ASIGNADO", "QW00000010", {rid, sal: 1});
    pintarTodo();
  });
  await consultar(page, "QW00000010");
  // v2.82: en el celular el recorrido empieza recogido; se abre con un toque y se recuerda.
  const rec = page.locator("#conRecorrido");
  await expect(rec).not.toHaveAttribute("open", "");
  await expect(rec.locator("summary")).toContainText("Recorrido de la guía2 movimiento(s)");
  await expect(page.locator("#conLinea")).toBeHidden();
  await rec.locator("summary").click();
  await expect(page.locator("#conLinea")).toBeVisible();
  await consultar(page, "QW00000010");
  await expect(page.locator("#conRecorrido")).toHaveAttribute("open", "");
  const anul = page.locator("#conLinea li.anulado");
  await expect(anul).toHaveCount(1);
  await expect(anul).toBeHidden();
  await expect(page.locator("#conLinea li:not(.anulado)")).toHaveCount(2);
  await page.click("#conVerAnul");
  await expect(anul).toBeVisible();
  await expect(page.locator("#conVerAnul")).toHaveText("Ocultar lecturas corregidas (1)");
  await page.click("#conVerAnul");
  await expect(anul).toBeHidden();
  expect(errs).toEqual([]);
});
