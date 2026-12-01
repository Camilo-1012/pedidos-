// v2.84: Despachar avisa a quién le están cargando paquetes desde OTRO celular (aunque aquí esté elegido otro).
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");

test("muestra a quién le cargan en otro celular y avisa si es el mismo repartidor elegido", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await A.entrar(page);
  for(const n of ["Javier", "Camilo C"]) await A.agregarRep(page, n);
  await page.click('nav.tabs button[data-v="vDespachar"]');
  await A.elegirRep(page, "desReps", "Javier");
  await expect(page.locator("#desAhora")).toBeHidden();
  // Llegan de la nube asignaciones hechas por Luis en otro celular: 3 a «Camilo C» (ahora) y 1 vieja (hace 10 min).
  const llegar = (rep, guias, minAtras) => page.evaluate(([rep, guias, minAtras]) => {
    const rid = [...REPS.values()].find(r => r.nombre === rep).rid, at = new Date(Date.now() - minAtras * 60000).toISOString();
    aplicarRemotos(guias.map(g => ({id: crypto.randomUUID(), at, tipo: "ASIGNADO", guia: g, d: {rid, sal: 1}, por: "Luis", dev: "dOtroCel"})));
    pintarTodo();
  }, [rep, guias, minAtras]);
  await llegar("Javier", ["CA00000009"], 10);
  await expect(page.locator("#desAhora")).toBeHidden();
  await llegar("Camilo C", ["CA00000001", "CA00000002", "CA00000003"], 0);
  await expect(page.locator("#desAhora")).toBeVisible();
  await expect(page.locator("#desAhora .ahoraT")).toHaveText("Cargando ahora en otro celular");
  await expect(page.locator("#desAhora li")).toHaveCount(1);
  await expect(page.locator("#desAhora li")).toContainText("Luis le está cargando a Camilo C");
  await expect(page.locator("#desAhora li")).toContainText("3 guía(s)");
  await expect(page.locator("#desAhora .ahoraOjo")).toHaveCount(0);
  await expect(page.locator('#desReps button.cargandoOtro')).toHaveCount(1);
  expect(await page.locator("#desReps button.cargandoOtro").getAttribute("data-cargando")).toBe("Cargando: Luis");
  // Si le cargan al mismo que tengo elegido, se avisa.
  await llegar("Javier", ["CA00000004"], 0);
  await expect(page.locator("#desAhora li")).toHaveCount(2);
  await expect(page.locator("#desAhora li.mismo")).toContainText("Luis le está cargando a Javier");
  await expect(page.locator("#desAhora .ahoraOjo")).toHaveText("Ojo: es el mismo repartidor que tienes elegido aquí");
  // Lo que se despacha en ESTE celular no sale como «otro celular».
  await page.evaluate(() => { registrar("ASIGNADO", "CA00000005", {rid: [...REPS.values()].find(r => r.nombre === "Javier").rid, sal: 1}); pintarTodo(); });
  await expect(page.locator("#desAhora li")).toHaveCount(2);
  await page.screenshot({ path: test.info().outputPath("cargando-ahora.png") });
  // A los 5 minutos sin lecturas se quita solo.
  await page.evaluate(() => { const ahora = Date.now; Date.now = () => ahora() + 6 * 60000; pintarAhora(repActual()); });
  await expect(page.locator("#desAhora")).toBeHidden();
  await expect(page.locator("#desReps button.cargandoOtro")).toHaveCount(0);
  expect(errs).toEqual([]);
});
