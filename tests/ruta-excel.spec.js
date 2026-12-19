// v3.12: abrir la ruta en Excel, reorganizarla, subirla con vista previa e imprimirla.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const { entrar, cargar, vigilarErrores, leerXlsx } = require("./ayuda");

test.use({ timezoneId: "America/Bogota" });

const PARADAS = [
  { addr: "Calle 145 # 103B-90", guia: "1000000000000001", phone: "3112223344", name: "Laura Gomez", unit: "Torre 2 apto 301", notes: "Portería" },
  { addr: "Carrera 110 # 152-30", guia: "1000000000000002" },
  { addr: "Calle 139 # 112-15", guia: "1000000000000003" },
  { addr: "Calle 132 # 104-20", guia: "1000000000000004" },
  { addr: "Carrera 104 # 147-10", guia: "1000000000000005" }
];
// Ids fijos (p1…p5) para que el archivo de prueba al estilo Excel los reconozca.
async function preparar(page, lista = PARADAS){
  await entrar(page);
  await cargar(page, lista);
  await page.evaluate(() => { state.stops.forEach((s, i) => { s.id = "p" + (i + 1); }); save(); render(); });
}
const orden = page => page.evaluate(() => rxParadas().map(s => s.id + ":" + s.num).join(" "));
// Arma en la página el Excel exportado y deja que la prueba cambie sus filas como lo haría el repartidor.
async function excelEditado(page, cambiar){
  const b64 = await page.evaluate(src => {
    const h = rxHoja(rxParadas()), cuerpo = h.filas.slice(h.cab + 1);
    const nuevo = (0, eval)("(" + src + ")")(cuerpo);
    h.filas = [...h.filas.slice(0, h.cab + 1), ...nuevo];
    return new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result.split(",")[1]); fr.readAsDataURL(xlsxBlob([h])); });
  }, cambiar.toString());
  return { name: "ruta-editada.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from(b64, "base64") };
}
async function subir(page, archivo){
  await page.setInputFiles("#rxFile", archivo);
  await expect(page.locator("#dlgRutaXls")).toBeVisible();
}

test("Abrir ruta en Excel: mismo orden y números de la app, sin datos del cliente; subirlo sin cambios no mueve nada", async ({ page }) => {
  const errs = vigilarErrores(page);
  await preparar(page);
  await page.evaluate(() => { state.stops[4].status = "done"; state.stops[4].doneAt = Date.now() - 864e5 * 2; save(); render(); });   // entregada vieja: no va
  await page.evaluate(() => { navigator.canShare = () => false; });
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#btnRutaXls")]);
  expect(dl.suggestedFilename()).toMatch(/^ruta-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const ruta = await dl.path();
  const hoja = Object.values(leerXlsx(ruta))[0];
  const cabI = hoja.findIndex(f => f[0] === "Orden");
  expect(hoja[cabI]).toEqual(["Orden", "Parada", "Dirección", "Torre / apto", "Barrio", "Zona", "Guías", "Paq.", "Empresa", "Estado", "Clave (no tocar)"]);
  const filas = hoja.slice(cabI + 1);
  expect(filas.length).toBe(4);
  expect(filas.map(f => f[10])).toEqual(["1.p1", "2.p2", "3.p3", "4.p4"]);
  expect(filas[0][6]).toBe("1000000000000001");
  expect(filas[0][3]).toContain("301");
  const todo = JSON.stringify(hoja);
  expect(todo).not.toContain("Laura"); expect(todo).not.toContain("3112223344"); expect(todo).not.toContain("Portería");
  // Subir el mismo archivo: nada cambia
  const antes = await orden(page);
  await subir(page, ruta);
  await expect(page.locator("#rxBody")).toContainText("mismo orden");
  await expect(page.locator("#rxOk")).toBeDisabled();
  await page.click("#rxNo");
  expect(await orden(page)).toBe(antes);
  expect(errs).toEqual([]);
});

test("Mover filas en el Excel: vista previa con números nuevos y, al aplicar, la ruta queda en ese orden", async ({ page }) => {
  const errs = vigilarErrores(page);
  await preparar(page);
  const archivo = await excelEditado(page, c => [c[3], c[0], c[2], c[1]]);   // p4, p1, p3, p2
  await subir(page, archivo);
  await expect(page.locator("#rxBody")).toContainText("el orden de las filas");
  await expect(page.locator("#rxBody")).toContainText("cambian de puesto");
  await expect(page.locator(".rxLista li").first()).toContainText("Calle 132");
  await expect(page.locator(".rxLista li").first().locator(".rxAntes")).toHaveText("antes 4");
  // Cancelar no cambia nada
  await page.click("#rxNo");
  expect(await orden(page)).toBe("p1:1 p2:2 p3:3 p4:4 p5:5");
  await subir(page, archivo);
  await page.click("#rxOk");
  await expect(page.locator("#dlgRutaXls")).toBeHidden();
  expect(await orden(page)).toBe("p4:1 p1:2 p3:3 p2:4 p5:5");   // p5 no venía en el archivo: sigue después
  expect(await page.evaluate(() => state.ordenManual)).toBe(true);
  await expect(page.locator("#list li").first()).toContainText("Calle 132");
  // Se guarda: al recargar sigue igual (no se reordena sola)
  await page.reload(); await page.waitForFunction(() => window.RUTA_LISTA === true);
  expect(await orden(page)).toBe("p4:1 p1:2 p3:3 p2:4 p5:5");
  // «Ordenar ruta» avisa que hay orden manual
  await page.evaluate(() => $("btnSort").click());
  await expect(page.locator("#dlgConfirm")).toBeVisible();
  await expect(page.locator("#cfMsg")).toContainText("mano");
  expect(errs).toEqual([]);
});

test("Cambiar números de «Orden» (con decimales) manda sobre las filas; CSV con coma decimal", async ({ page }) => {
  const errs = vigilarErrores(page);
  await preparar(page);
  // Filas sin mover; p5 pasa a 2,5 (entre la 2 y la 3) y p1 al final (10)
  const archivo = await excelEditado(page, c => c.map(f => {
    const k = f[10]; const o = k.startsWith("5.") ? 2.5 : k.startsWith("1.") ? 10 : f[0].v;
    return [o, ...f.slice(1)];
  }));
  await subir(page, archivo);
  await expect(page.locator("#rxBody")).toContainText("la columna «Orden»");
  await page.click("#rxOk");
  expect(await orden(page)).toBe("p2:1 p5:2 p3:3 p4:4 p1:5");
  // CSV (Excel en español, separador «;», coma decimal), filas movidas Y números cambiados: manda «Orden»
  const csv = "Orden;Guías;Clave (no tocar)\r\n3;1000000000000003;3.p3\r\n1,5;1000000000000004;4.p4\r\n1;1000000000000002;1.p2\r\n";
  await subir(page, { name: "ruta.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.locator("#rxBody")).toContainText("También moviste filas");
  await expect(page.locator("#rxBody")).toContainText("no estaban en el archivo");   // p5 y p1
  await page.click("#rxOk");
  expect(await orden(page)).toBe("p2:1 p4:2 p3:3 p5:4 p1:5");
  expect(errs).toEqual([]);
});

test("Archivo guardado por Excel/LibreOffice (cadenas compartidas, comprimido) con filas movidas", async ({ page }) => {
  const errs = vigilarErrores(page);
  await preparar(page);
  await subir(page, path.join(__dirname, "fixtures", "ruta-excel-filas-movidas.xlsx"));
  await expect(page.locator("#rxBody")).toContainText("el orden de las filas");
  await page.click("#rxOk");
  expect(await orden(page)).toBe("p3:1 p1:2 p2:3 p5:4 p4:5");
  expect(errs).toEqual([]);
});

test("Ruta en curso, misma dirección, parada nueva, entregada y archivo ajeno", async ({ page }) => {
  const errs = vigilarErrores(page);
  await preparar(page, [...PARADAS, { addr: "Calle 145 # 103B-90", guia: "1000000000000006" }]);   // p6 = misma dirección de p1
  // Antes de exportar la app junta la misma dirección: p1, p6 seguidas
  await page.evaluate(() => { const l = state.stops; const p6 = l.pop(); l.splice(1, 0, p6); save(); render(); });
  const archivo = await excelEditado(page, c => {
    // p6 (misma dirección de p1) al final, p1 de primera, el resto al revés
    const por = k => c.find(f => f[10].endsWith("." + k));
    return [por("p1"), por("p5"), por("p4"), por("p3"), por("p2"), por("p6")];
  });
  // Después de exportar: se entrega p2 (hoy, número 1) y llega una parada nueva de la bodega
  await page.evaluate(() => {
    const p2 = state.stops.find(s => s.id === "p2"); p2.status = "done"; p2.doneAt = Date.now();
    state.stops.push(Object.assign(mkStop({ addr: "Calle 150 # 100-10", guia: "1000000000000007" }), { id: "p7" }));
    save(); render();
  });
  const numP2 = await page.evaluate(() => state.stops.find(s => s.id === "p2").num);
  await subir(page, archivo);
  await expect(page.locator("#rxBody")).toContainText("Ya entregadas");
  await expect(page.locator("#rxBody")).toContainText("misma dirección");
  await expect(page.locator("#rxBody")).toContainText("Calle 150");   // nueva: sigue después
  await page.click("#rxOk");
  const ids = await page.evaluate(() => rxParadas().map(s => s.id).join(" "));
  expect(ids).toBe("p1 p6 p5 p4 p3 p7");
  const nums = await page.evaluate(() => rxParadas().map(s => s.num));
  expect(nums).not.toContain(numP2);                                     // no repite el número de la entregada
  expect(new Set(nums).size).toBe(nums.length);
  expect(nums).toEqual([...nums].sort((a, b) => a - b));                 // seguidas en el orden nuevo
  expect(await page.evaluate(() => state.stops.find(s => s.id === "p2").num)).toBe(numP2);   // la entregada no cambia
  // Archivo que no es de la ruta
  await subir(page, { name: "otro.csv", mimeType: "text/csv", buffer: Buffer.from("Nombre;Valor\r\nA;1\r\n") });
  await expect(page.locator(".rxErr")).toContainText("columnas de la ruta");
  await expect(page.locator("#rxOk")).toBeHidden();
  await page.click("#rxNo");
  await subir(page, { name: "viejo.csv", mimeType: "text/csv", buffer: Buffer.from("Orden;Guías;Clave (no tocar)\r\n1;9999999999999999;1.zz\r\n") });
  await expect(page.locator(".rxErr")).toContainText("No reconocí ninguna parada");
  await page.click("#rxNo");
  expect(await page.evaluate(() => rxParadas().map(s => s.id).join(" "))).toBe("p1 p6 p5 p4 p3 p7");
  expect(errs).toEqual([]);
});

test("Sin haber tocado «Ordenar ruta»: el orden del Excel no se pierde cuando llega un pedido nuevo", async ({ page }) => {
  const errs = vigilarErrores(page);
  await preparar(page);
  expect(await page.evaluate(() => state.suggestedIds || null)).toBeNull();   // nunca se ordenó en la app
  const archivo = await excelEditado(page, c => [c[4], c[2], c[0], c[3], c[1]]);   // p5, p3, p1, p4, p2
  await subir(page, archivo);
  await page.click("#rxOk");
  expect(await orden(page)).toBe("p5:1 p3:2 p1:3 p4:4 p2:5");
  await expect(page.locator("#pasoTxt")).not.toContainText("sin ordenar");
  // Llega un pedido nuevo: lo automático solo lo inserta; las demás conservan el orden del Excel
  await page.evaluate(() => { state.stops.push(Object.assign(mkStop({ addr: "Calle 140 # 110-10", guia: "1000000000000009" }), { id: "p9" })); save(); render(); });
  await page.evaluate(() => optimize(true, { estable: true }));
  const ids = await page.evaluate(() => rxParadas().map(s => s.id).filter(id => id !== "p9").join(" "));
  expect(ids).toBe("p5 p3 p1 p4 p2");
  expect(errs).toEqual([]);
});

test("Imprimir ruta: hoja con casillas, en el orden de la app y sin datos del cliente", async ({ page }) => {
  const errs = vigilarErrores(page);
  await preparar(page);
  await page.evaluate(() => { window._impreso = 0; window.print = () => { window._impreso++; }; });
  await page.click("#btnRutaImp");
  expect(await page.evaluate(() => window._impreso)).toBe(1);
  expect(await page.evaluate(() => document.body.classList.contains("imprimiendoRuta"))).toBe(true);
  await expect(page.locator("#impRuta tbody tr")).toHaveCount(5);
  await expect(page.locator("#impRuta tbody tr").first()).toContainText("Calle 145");
  await expect(page.locator("#impRuta tbody tr").first()).toContainText("301");
  const html = await page.locator("#impRuta").innerHTML();
  expect(html).not.toContain("Laura"); expect(html).not.toContain("3112223344");
  // Vista de impresión: solo la hoja
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#impRuta")).toBeVisible();
  await expect(page.locator("#list")).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  expect(await page.evaluate(() => document.body.classList.contains("imprimiendoRuta"))).toBe(false);
  await expect(page.locator("#impRuta")).toBeHidden();
  expect(errs).toEqual([]);
});
