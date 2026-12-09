// Importar listados (v2.33): Excel .xlsx, ODS y CSV con detección de columnas, resumen antes de importar y zona
// a partir de la dirección. Los archivos de tests/bodega/archivos son EJEMPLOS INVENTADOS (no el formato real de Xcargo).
const { test, expect } = require("@playwright/test");
const path = require("path");
const A = require("./ayuda");
const ARCH = n => path.join(__dirname, "archivos", n);
async function abrir(page){ await page.click("#recManifiesto"); await expect(page.locator("#imFile")).toBeVisible(); }
const kpiImp = (page, i) => page.locator("#imPaso2 .kpi b").nth(i);

test("Excel .xlsx: encuentra la fila de encabezados, detecta columnas, avisa repetidas y sin guía, y guarda solo guía y zona", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await page.evaluate(() => registrar("ZONA", null, {zid: "z1", nombre: "Z1 Tibabuyes", color: "#2f6fdf", cl: [132, 160], kr: [100, 140], activa: true}));
  await abrir(page);                                          // sin lote abierto: se puede importar igual
  await page.setInputFiles("#imFile", ARCH("listado-ejemplo.xlsx"));
  await expect(page.locator("#imPaso2")).toBeVisible();
  await expect(page.locator('#imPaso2 select[data-campo="guia"] option:checked')).toContainText("No. Guía");
  await expect(page.locator('#imPaso2 select[data-campo="dir"] option:checked')).toContainText("Dirección de entrega");
  await expect(page.locator('#imPaso2 select[data-campo="emp"] option:checked')).toContainText("Operador");
  await expect(kpiImp(page, 0)).toHaveText("4");             // 4 guías distintas (una numérica)
  await expect(kpiImp(page, 1)).toHaveText("1");             // repetida
  await expect(kpiImp(page, 2)).toHaveText("1");             // fila sin guía
  await expect(kpiImp(page, 3)).toHaveText("3");             // con dirección reconocible
  await page.uncheck("#imRecibir");                          // modo «solo esperados»
  await page.click("#imOk");
  await expect(page.locator("#dlgLista")).toBeHidden();
  expect(await A.kpi(page, "recKpis", 0)).toBe("4");          // esperados en el lote nuevo (un lote por archivo y proveedor)
  const r = await page.evaluate(() => ["XC1000000001", "XC1000000002", "XC1000000003", "12345678901234"].map(g => { const p = paq(g); return [p.estado, p.emp, p.cl, p.kr, (zonaDe(p) || {}).nombre || ""]; }));
  expect(r).toEqual([["ESPERADO", "Xcargo", 145, 103, "Z1 Tibabuyes"], ["ESPERADO", "Xcargo", 152, 104, "Z1 Tibabuyes"], ["ESPERADO", "Xcargo", null, null, ""], ["ESPERADO", "iMile", 146, 135, "Z1 Tibabuyes"]]);
  // Ley 1581: nada del cliente queda guardado (ni nombre, ni teléfono, ni la dirección completa).
  const guardado = await page.evaluate(() => JSON.stringify([...EV.values()]));
  for(const dato of ["Cliente Uno", "3001112233", "103B-90", "Lisboa", "apto 301"]) expect(guardado).not.toContain(dato);
  // Al recibir, ya tienen zona: no pide calle y carrera.
  await page.click("#recScan");
  expect((await A.leer(page, "XC1000000001")).txt).toBe("Recibida · en el listado → Z1 Tibabuyes");
  await page.click("#scClose");
  expect(errs).toEqual([]);
});

test("CSV de Excel en Windows (; y tildes) al lote abierto, ODS, y archivo sin encabezado", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.nuevoLote(page, "iMile", "Camión tarde");
  await abrir(page);
  await page.setInputFiles("#imFile", ARCH("listado-ejemplo.csv"));
  await expect(page.locator('#imPaso2 select[data-campo="guia"] option:checked')).toContainText("Número de guía");   // tilde leída bien
  await expect(kpiImp(page, 3)).toHaveText("2");
  await expect(page.locator("#imDest")).toHaveValue("actual");
  await page.click("#imOk");
  expect(await A.kpi(page, "recKpis", 0)).toBe("2");
  expect(await page.evaluate(() => [paq("IM2000000001").cl, paq("IM2000000001").kr, paq("IM2000000001").emp])).toEqual([138, 100, "iMile"]);

  await abrir(page);
  await page.setInputFiles("#imFile", ARCH("listado-ejemplo.ods"));
  await expect(page.locator('#imPaso2 select[data-campo="guia"] option:checked')).toContainText("Tracking");
  await expect(kpiImp(page, 0)).toHaveText("1");
  await page.click("#imOk");
  expect(await A.kpi(page, "recKpis", 0)).toBe("3");

  await abrir(page);
  await page.setInputFiles("#imFile", ARCH("sin-encabezado.csv"));
  await expect(kpiImp(page, 0)).toHaveText("3");             // reconoce la columna de guías por su contenido
  await page.click("#imOk");
  expect(await A.kpi(page, "recKpis", 0)).toBe("6");
  expect(errs).toEqual([]);
});

test("columna elegida a mano se recuerda; archivos que no son listados se explican (.xls, .exe)", async ({ page }) => {
  await A.entrar(page);
  await abrir(page);
  await page.setInputFiles("#imFile", ARCH("listado-ejemplo.xlsx"));
  await page.selectOption('#imPaso2 select[data-campo="dir"]', "");          // «no usar» la dirección
  await expect(kpiImp(page, 3)).toHaveText("—");
  await page.click("#imOk");
  expect(await page.evaluate(() => paq("XC1000000001").cl)).toBeNull();
  await abrir(page);
  await page.setInputFiles("#imFile", ARCH("listado-ejemplo.xlsx"));
  await expect(page.locator('#imPaso2 select[data-campo="dir"]')).toHaveValue("");   // recordó la elección
  await page.setInputFiles("#imFile", ARCH("excel-antiguo.xls"));
  await expect(page.locator("#imErr")).toContainText("Excel antiguo (.xls)");
  await page.setInputFiles("#imFile", ARCH("programa.exe"));
  await expect(page.locator("#imErr")).toContainText("es un programa (.exe)");
  await expect(page.locator("#imPaso2")).toBeHidden();
});

test("Despachar un paquete del listado importado lo cuenta como recibido en su lote, sin preguntar; uno fuera de listado sí pregunta", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await A.nuevoLote(page, "Xcargo", "Camión");
  await abrir(page);
  await page.setInputFiles("#imFile", ARCH("listado-ejemplo.xlsx"));
  await page.uncheck("#imRecibir");                          // modo «solo esperados»
  await page.click("#imOk");
  expect(await A.kpi(page, "recKpis", 0)).toBe("4");          // esperados
  expect(await A.kpi(page, "recKpis", 1)).toBe("0");          // recibidos
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "Jairo");
  await page.click("#desScan");
  expect((await A.leer(page, "XC1000000001")).txt).toBe("Recibida y para Jairo");
  expect((await A.leer(page, "XC1000000002")).txt).toBe("Recibida y para Jairo");
  // Fuera de todo listado: pregunta antes (puede ser un error de lectura).
  const p = A.leer(page, "ZZ99999999");
  await expect(page.locator("#scAsk")).toContainText("no está en ningún listado");
  await page.click("#scAskYes"); await p;
  await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vRecibir"]');
  expect(await A.kpi(page, "recKpis", 1)).toBe("3");          // recibidos: los 2 del listado + el de fuera (entró al lote abierto)
  expect(await A.kpi(page, "recKpis", 2)).toBe("2");          // faltan
  expect(await A.kpi(page, "recKpis", 3)).toBe("1");          // fuera del listado
  const h = await page.evaluate(() => paq("XC1000000001"));
  expect([h.estado, h.recLote === h.espLote]).toEqual(["RUTA", true]);
  expect(await page.evaluate(() => detalleEv([...EV.values()].find(e => e.tipo === "RECIBIDO" && e.guia === "XC1000000001")))).toContain("al despacharla");
  expect(errs).toEqual([]);
});

test("Listado de 100 (Xcargo + iMile): despachar sin recibir antes descuenta de faltantes y separa por empresa según el código", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo"); await A.agregarRep(page, "Pedro");
  await A.nuevoLote(page, "Otra", "Mixto");                   // lote sin empresa definida: la da el código
  await abrir(page);
  await page.setInputFiles("#imFile", ARCH("prueba-100-paquetes.xlsx"));
  await expect(kpiImp(page, 0)).toHaveText("100");
  await page.uncheck("#imRecibir");                          // modo «solo esperados»
  await page.click("#imOk");
  const [xc, im] = await page.evaluate(() => { const ps = paquetes(() => true); return [ps.filter(p => p.emp === "Xcargo").map(p => p.guia), ps.filter(p => p.emp === "iMile").map(p => p.guia)]; });
  expect([xc.length, im.length]).toEqual([60, 40]);
  expect(xc.every(g => g.length === 16) && im.every(g => g.length === 13)).toBe(true);
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "Jairo");
  await page.click("#desScan");
  for(const g of [...xc.slice(0, 3), ...im.slice(0, 2)]) expect((await A.leer(page, g)).txt).toBe("Recibida y para Jairo");
  await expect(page.locator("#scTarget")).toContainText("lleva 5 (3 Xcargo · 2 iMile)");
  await page.click("#scClose");
  await expect(page.locator("#desReps button", { hasText: "Jairo" })).toContainText("Hoy 5 (3 Xcargo · 2 iMile)");
  await expect(page.locator("#desEmp .kpi")).toHaveText(["3lleva de Xcargo", "2lleva de iMile", "5de Daniel"]);
  await page.click("#desPlanilla");
  await expect(page.locator("#planilla .plRes")).toContainText("3Xcargo2iMile");
  await page.locator("#dlgLista .dlgHead button").click();
  // Un código suelto (fuera del listado) también se clasifica por su formato.
  await A.elegirRep(page, "desReps", "Pedro");
  await expect(page.locator("#desEmp")).toBeHidden();
  await page.click("#desScan");
  const p = A.leer(page, "6110599999999"); await page.click("#scAskYes"); await p;
  await page.click("#scClose");
  expect(await page.evaluate(() => paq("6110599999999").emp)).toBe("iMile");
  // Recibir: los despachados cuentan como recibidos del lote, sin escanear dos veces.
  await page.click('nav.tabs button[data-v="vRecibir"]');
  expect(await A.kpi(page, "recKpis", 0)).toBe("100");
  expect(await A.kpi(page, "recKpis", 1)).toBe("6");          // 5 del listado + el suelto (entró al lote abierto)
  expect(await A.kpi(page, "recKpis", 2)).toBe("95");         // faltan: solo descuentan los del listado
  expect(await A.kpi(page, "recKpis", 3)).toBe("1");          // fuera del listado
  expect(errs).toEqual([]);
});

test("v2.40: por defecto, importar = ya llegaron: quedan «en bodega» y el control es la asignación", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  await abrir(page);
  await page.setInputFiles("#imFile", ARCH("prueba-100-paquetes.xlsx"));
  await expect(page.locator("#imRecibir")).toBeChecked();
  await page.click("#imOk");
  await expect(page.locator("#toast")).toContainText("100 en bodega");
  expect(await A.kpi(page, "recKpis", 0)).toBe("100");          // esperados
  expect(await A.kpi(page, "recKpis", 1)).toBe("100");          // recibidos
  expect(await A.kpi(page, "recKpis", 2)).toBe("0");            // faltan
  expect(await page.evaluate(() => paquetes(p => p.estado === "BODEGA").length)).toBe(100);
  const g = await page.evaluate(() => paquetes(() => true)[0].guia);
  // Despachar baja «en bodega»; escanear en Recibir dice que ya estaba.
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "Jairo");
  await page.click("#desScan");
  expect((await A.leer(page, g)).txt).toBe("Para Jairo");
  await page.click("#scClose");
  expect(await page.evaluate(() => paquetes(p => p.estado === "BODEGA").length)).toBe(99);
  await page.click('nav.tabs button[data-v="vConsultar"]');
  await page.evaluate(g => verPaquete(g), g);
  await expect(page.locator("#conRes")).toContainText("al importar el listado");
  // Volver a importar el mismo archivo no duplica nada.
  await page.click('nav.tabs button[data-v="vRecibir"]');
  await abrir(page);
  await page.setInputFiles("#imFile", ARCH("prueba-100-paquetes.xlsx"));
  await page.click("#imOk");
  expect(await page.evaluate(() => [...EV.values()].filter(e => e.tipo === "RECIBIDO").length)).toBe(100);
  expect(errs).toEqual([]);
});

test("v2.42: formato real de Xcargo (cargue_pedidos.xlsx): columna «Calle[*]» y direcciones mal escritas", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await abrir(page);
  await page.setInputFiles("#imFile", ARCH("formato-xcargo-real.xlsx"));
  for (const [k, txt] of [["guia", "Tracking number"], ["dir", "Calle[*]"], ["tel", "Celular"], ["nom", "Nombre(s) del cliente"]])
    await expect(page.locator(`#imPaso2 select[data-campo="${k}"] option:checked`)).toContainText(txt);
  await expect(kpiImp(page, 0)).toHaveText("8");
  await expect(kpiImp(page, 3)).toHaveText("7");                 // con dirección (zona): todas menos el centro comercial
  await page.click("#imOk");
  const r = await page.evaluate(() => ["2690000000000002", "2690000000000003", "2690000000000004", "2690000000000005", "2690000000000006", "6110000000008"].map(g => [paq(g).cl, paq(g).kr, paq(g).emp]));
  expect(r).toEqual([[133, 152, "Xcargo"], [131, 123, "Xcargo"], [143, 140, "Xcargo"], [130, 126, "Xcargo"], [133, 124, "Xcargo"], [141, 109, "iMile"]]);
  // Al repartidor le llega la dirección ya legible (la original si se entendía; si no, la arreglada).
  expect(await page.evaluate(() => ["calle150b#120c64", "crr 123#131c-56", "Centro comercial de prueba"].map(direccionLegible))).toEqual(["calle150b#120c64", "CARRERA 123#131C-56", "Centro comercial de prueba"]);
  expect(errs).toEqual([]);
});

test("v2.43: una elección vieja guardada (v1, sin la dirección) no impide reconocer «Calle[*]»", async ({ page }) => {
  await A.entrar(page);
  // Como quedó en el celular tras importar con v2.41: dirección «no usar» porque no se reconocía.
  await page.evaluate(() => { const enc = ["Nombre(s) del cliente", "Celular", "Calle[*]", "Tracking number"]; localStorage.setItem("bodega.importar.mapas.v1", JSON.stringify({ [firmaEnc(enc)]: { guia: 3, dir: null, emp: null, tel: 1, nom: 0, bar: null, uni: null } })); });
  await abrir(page);
  await page.setInputFiles("#imFile", ARCH("formato-xcargo-real.xlsx"));
  await expect(page.locator('#imPaso2 select[data-campo="dir"] option:checked')).toContainText("Calle[*]");
  await expect(kpiImp(page, 3)).toHaveText("7");
});

test("v2.44: cargue por PROVEEDOR (Daniel, Javier): cada archivo en su lote, acumulado general unificado y se sabe de quién es cada paquete", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  // Daniel trae el listado de 100 (Xcargo e iMile).
  await abrir(page);
  await page.setInputFiles("#imFile", ARCH("prueba-100-paquetes.xlsx"));
  await page.selectOption("#imProv", "Daniel");
  await page.click("#imOk");
  // Javier trae otro archivo (un proveedor nuevo también se puede escribir).
  await page.click('nav.tabs button[data-v="vRecibir"]');
  await abrir(page);
  await page.setInputFiles("#imFile", ARCH("formato-xcargo-real.xlsx"));
  await page.selectOption("#imProv", "Javier");
  await page.click("#imOk");
  expect(await page.evaluate(() => [...LOTES.values()].map(l => [l.prov, statsLote(l.lid).esp]).sort())).toEqual([["Daniel", 100], ["Javier", 8]]);
  // Acumulado general: una fila por proveedor y el total; debajo, por empresa.
  // v3.01: tabla (como el Control); cada fila suma el Total.
  expect(await page.locator("#recAcum table.acumTb thead th").allTextContents()).toEqual(["Proveedor", "Total", "En bodega", "En ruta", "Entregados", "Por recibir"]);
  expect(await page.locator("#recAcum table.acumTb tbody tr").evaluateAll(trs => trs.map(tr => [...tr.children].map(c => c.textContent.trim())))).toEqual([
    ["Daniel", "100", "100", "0", "0", "0"], ["Javier", "8", "8", "0", "0", "0"], ["Total", "108", "108", "0", "0", "0"]]);
  await expect(page.locator("#recAcum .acumSuma")).toContainText("108 = 108 en bodega");
  await expect(page.locator("#recAcum")).toContainText("67 Xcargo · 41 iMile");
  // Despachar: de quién es lo que lleva cada repartidor.
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "Jairo");
  await page.click("#desScan");
  const [d1, d2] = await page.evaluate(() => paquetes(p => provDe(p) === "Daniel").slice(0, 2).map(p => p.guia));
  await A.leer(page, d1); await A.leer(page, d2); await A.leer(page, "2690000000000002");
  await page.click("#scClose");
  await expect(page.locator("#desEmp")).toContainText("2de Daniel");
  await expect(page.locator("#desEmp")).toContainText("1de Javier");
  await expect(page.locator("#desLista li", { hasText: "2690000000000002" }).locator(".chip.prov")).toHaveText("Javier");
  await page.click("#desPlanilla");
  await expect(page.locator("#planilla .plRes")).toContainText("2de Daniel1de Javier");
  expect(errs).toEqual([]);
});

test("v2.45: anular un cargue equivocado (sin borrar nada); bloquea si ya salió algo de la bodega", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await A.agregarRep(page, "Jairo");
  // Cargue bueno de Javier y cargue equivocado de Daniel (comparten una guía).
  await abrir(page);
  await page.setInputFiles("#imFile", ARCH("formato-xcargo-real.xlsx"));
  await page.selectOption("#imProv", "Javier");
  await page.click("#imOk");
  await page.click('nav.tabs button[data-v="vRecibir"]');
  await abrir(page);
  await page.setInputFiles("#imFile", ARCH("prueba-100-paquetes.xlsx"));
  await page.selectOption("#imProv", "Daniel");
  await page.click("#imOk");
  expect(await page.evaluate(() => paquetes(p => p.estado === "BODEGA").length)).toBe(108);
  const malo = await page.evaluate(() => loteActual().nombre);
  expect(malo).toContain("Daniel");
  // Si un paquete ya salió, no deja anular.
  const g = await page.evaluate(() => paquetes(p => provDe(p) === "Daniel")[0].guia);
  await page.evaluate(([g]) => registrar("ASIGNADO", g, {rid: repsActivos()[0].rid}), [g]);
  await page.click("#recAnular");
  await expect(page.locator("#ltTitle")).toContainText("No se puede anular");
  await page.locator("#dlgLista .dlgHead button").click();
  // Se corrige la asignación y ahora sí.
  await page.evaluate(([g]) => { const a = [...POR_GUIA.get(g)].find(e => e.tipo === "ASIGNADO"); registrar("ANULAR", g, {ref: a.id, motivo: "Asignación equivocada"}); pintarTodo(); }, [g]);
  await page.click("#recAnular");
  await A.responder(page, { c: "otra" }).catch(() => {});
  await expect(page.locator("#pdErr")).toHaveText("Escribe ANULAR.");
  await A.responder(page, { c: "anular" });
  // Quedan solo los 8 de Javier; el lote anulado ya no se ofrece; el histórico conserva todo.
  expect(await page.evaluate(() => paquetes(p => p.estado === "BODEGA").length)).toBe(8);
  expect(await page.evaluate(() => paquetes(() => true).every(p => provDe(p) === "Javier"))).toBe(true);
  await expect(page.locator("#recLote option")).toHaveCount(1);
  await expect(page.locator("#recLote option")).toContainText("Javier");
  expect(await page.evaluate(() => [...EV.values()].filter(e => e.tipo === "ANULAR" && e.d.motivo === "Cargue anulado").length)).toBeGreaterThanOrEqual(200);
  expect(await page.evaluate(m => [...LOTES.values()].find(l => l.nombre === m).anulado !== "", malo)).toBe(true);
  // Se puede volver a importar el archivo correcto (las guías vuelven).
  await abrir(page);
  await page.setInputFiles("#imFile", ARCH("prueba-100-paquetes.xlsx"));
  await page.selectOption("#imProv", "Daniel");
  await page.selectOption("#imDest", "nuevo");
  await page.click("#imOk");
  expect(await page.evaluate(() => paquetes(p => p.estado === "BODEGA").length)).toBe(108);
  expect(errs).toEqual([]);
});

test("v2.47: un cargue ya cerrado se puede elegir en «Cerrados» y anular (o reabrir)", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  await abrir(page);
  await page.setInputFiles("#imFile", ARCH("prueba-100-paquetes.xlsx"));
  await page.selectOption("#imProv", "Daniel");
  await page.click("#imOk");
  await page.click('nav.tabs button[data-v="vRecibir"]');
  const lid = await page.evaluate(() => loteActual().lid);
  // Se cierra y se sale del lote (como queda en el celular: «No hay lotes abiertos»).
  await page.evaluate(() => { registrar("LOTE_CERRADO", null, {lid: loteActual().lid}); prefs.lote = null; savePrefs(); pintarTodo(); });
  await expect(page.locator("#recLote")).toHaveValue("");
  await expect(page.locator("#recLote option").first()).toHaveText("No hay lotes abiertos");
  await expect(page.locator('#recLote optgroup[label^="Cerrados"] option')).toHaveCount(1);
  await expect(page.locator('#recLote optgroup[label^="Cerrados"] option')).toContainText("Daniel");
  await page.selectOption("#recLote", lid);
  await expect(page.locator("#recCerrar")).toHaveText("Reabrir lote");
  await expect(page.locator("#recScan")).toBeDisabled();
  await page.click("#recAnular");
  await A.responder(page, { c: "anular" });
  expect(await page.evaluate(() => paquetes(p => p.estado === "BODEGA").length)).toBe(0);
  await expect(page.locator("#recLote option")).toHaveCount(1);
  await expect(page.locator("#recLote optgroup")).toHaveCount(0);
  expect(errs).toEqual([]);
});
