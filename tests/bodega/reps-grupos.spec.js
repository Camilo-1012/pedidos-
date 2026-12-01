// v2.77: repartidores por grupo. Despachar: arriba los que aún no salen hoy, plegados «Ya despachados hoy».
// Devolver: arriba los que tienen paquetes por liquidar, plegados «Sin paquetes por liquidar». Nada se esconde del todo.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

const arriba = (page, caja) => page.locator(`#${caja} .repsPend > button[data-rid]`).allTextContents().then(l => l.map(t => t.split("Hoy")[0].trim()));
const resumen = (page, caja) => page.locator(`#${caja} details.repsListos > summary`);

async function preparar(page){
  await A.entrar(page);
  for(const n of ["Ana", "Jairo", "Pedro"]) await A.agregarRep(page, n);
  await A.nuevoLote(page, "Xcargo");
  await page.click("#recScan");
  for(const g of ["RG0000001", "RG0000002", "RG0000003"]) expect((await A.leer(page, g)).tipo).toBe("ok");
  await page.click("#scClose");
  await page.click('nav.tabs button[data-v="vDespachar"]');
}
async function despachar(page, nombre, guia){
  await A.elegirRep(page, "desReps", nombre);
  await page.click("#desScan");
  expect((await A.leer(page, guia)).txt).toBe("Para " + nombre);
  await page.click("#scClose");
}

test("Despachar: los que ya salieron hoy se recogen abajo; el elegido no salta mientras se trabaja con él", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await preparar(page);
  // Al empezar el día nadie ha salido: todos arriba y sin grupo plegado.
  expect(await arriba(page, "desReps")).toEqual(["Ana", "Jairo", "Pedro"]);
  await expect(resumen(page, "desReps")).toHaveCount(0);
  // Se despacha a Jairo: mientras sigue elegido, no se mueve.
  await despachar(page, "Jairo", "RG0000001");
  expect(await arriba(page, "desReps")).toEqual(["Ana", "Jairo", "Pedro"]);
  // Al elegir a otro, Jairo pasa a «Ya despachados hoy (1)», plegado.
  await A.elegirRep(page, "desReps", "Pedro");
  expect(await arriba(page, "desReps")).toEqual(["Ana", "Pedro"]);
  await expect(resumen(page, "desReps")).toHaveText("Ya despachados hoy (1)");
  await expect(page.locator("#desReps details.repsListos")).not.toHaveAttribute("open", "");
  await expect(page.locator("#desReps button[data-rid]", { hasText: "Jairo" })).toBeHidden();
  // Sigue a un toque (2.ª salida o corrección): se abre, queda abierto al refrescar y se puede elegir.
  await resumen(page, "desReps").click();
  await A.elegirRep(page, "desReps", "Ana");
  await expect(page.locator("#desReps details.repsListos")).toHaveAttribute("open", "");
  await A.elegirRep(page, "desReps", "Jairo");
  await expect(page.locator('#desReps button[aria-pressed="true"]')).toContainText("Jairo");
  await expect(page.locator('#desReps button[aria-pressed="true"]')).toBeVisible();
  // Abierto solo por hoy: al día siguiente vuelve plegado (si el elegido no está en él).
  await A.elegirRep(page, "desReps", "Ana");
  await page.evaluate(() => { prefs.repsAbierto = {des: "2000-01-01"}; savePrefs(); pintarDespachar(); });
  await expect(page.locator("#desReps details.repsListos")).not.toHaveAttribute("open", "");
  // Si el elegido está en el grupo plegado, el grupo se abre solo.
  await page.evaluate(() => { prefs.rep = [...REPS.values()].find(r => r.nombre === "Jairo").rid; savePrefs(); pintarDespachar(); });
  await expect(page.locator("#desReps details.repsListos")).toHaveAttribute("open", "");
  await expect(page.locator('#desReps button[aria-pressed="true"]')).toBeVisible();
  expect(errs).toEqual([]);
});

test("Despachar: cuando todos salieron lo dice; Devolver muestra arriba a quien tiene paquetes por liquidar", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await preparar(page);
  await despachar(page, "Ana", "RG0000001");
  await despachar(page, "Pedro", "RG0000002");
  await despachar(page, "Jairo", "RG0000003");
  await A.elegirRep(page, "desReps", "Ana");                 // Ana ya salió: al elegirla queda en su grupo (abierto)
  await expect(page.locator("#desReps .repsTodos")).toContainText("Ya salieron todos hoy");
  await expect(resumen(page, "desReps")).toHaveText("Ya despachados hoy (3)");
  // Devolver: se liquida a Ana; arriba quedan los que aún tienen paquetes.
  await page.click('nav.tabs button[data-v="vDevolver"]');
  expect(await arriba(page, "devReps")).toEqual(["Ana", "Jairo", "Pedro"]);
  await page.click("#devCerrar");
  await page.click("#ltActs button.primary");
  await expect(page.locator("#dlgLista")).toBeHidden();
  expect(await arriba(page, "devReps")).toEqual(["Ana", "Jairo", "Pedro"]);   // la elegida no salta
  await A.elegirRep(page, "devReps", "Pedro");
  expect(await arriba(page, "devReps")).toEqual(["Jairo", "Pedro"]);
  await expect(resumen(page, "devReps")).toHaveText("Sin paquetes por liquidar (1)");
  expect(errs).toEqual([]);
});

test("celular: pendientes en cuadrícula vertical y despachados en una sección pequeña debajo, como en el computador", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await preparar(page);
  await despachar(page, "Jairo", "RG0000001");
  await A.elegirRep(page, "desReps", "Pedro");
  const caja = s => page.locator(s).first().evaluate(e => { const r = e.getBoundingClientRect(); return {h: r.height, top: r.top, bottom: r.bottom, left: r.left, w: r.width}; });
  // v2.79: pendientes en cuadrícula vertical de 2 (Ana y Pedro lado a lado), igual que los despachados.
  const fila = await caja("#desReps .repsPend");
  expect(await page.locator("#desReps .repsPend").evaluate(e => getComputedStyle(e).display)).toBe("grid");
  expect(await page.locator("#desReps .repsPend").evaluate(e => getComputedStyle(e).gridTemplateColumns.split(" ").length)).toBe(2);
  expect(await page.locator("#desReps .repsPend").evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);   // sin desplazamiento horizontal
  // Despachados: sección aparte, debajo de la fila, a lo ancho y a la vista (no al final de la fila).
  const sum = await caja("#desReps details.repsListos > summary");
  expect(sum.top).toBeGreaterThanOrEqual(fila.bottom - 1);
  expect(sum.left).toBeGreaterThanOrEqual(0);
  expect(sum.w).toBeGreaterThan(page.viewportSize().width * 0.7);
  await expect(page.locator("#desReps details.repsListos > summary")).toBeInViewport();
  // Al abrirla, Jairo aparece debajo (no en la fila de arriba).
  await page.locator("#desReps details.repsListos > summary").click();
  const jairo = page.locator("#desReps button[data-rid]", { hasText: "Jairo" });
  await expect(jairo).toBeVisible();
  expect((await caja("#desReps .repsListosG button")).top).toBeGreaterThan(sum.top);
  // v2.79: con la lista abierta (más larga), «Escanear» sigue a la vista, encima de las pestañas, sin bajar.
  await page.evaluate(() => scrollTo(0, 0));
  const sc = await caja("#desScan"), tabs = await caja("nav.tabs");
  expect(sc.bottom).toBeLessThanOrEqual(tabs.top + 1); expect(sc.top).toBeGreaterThan(0);
  // Y al final de la página nada queda tapado por la barra: lo último de la tarjeta queda por encima de ella.
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  const finCard = await caja("#vDespachar"), barra = await caja("#desScan");
  expect(finCard.bottom).toBeLessThanOrEqual(barra.top + 12);
  expect(errs).toEqual([]);
});
