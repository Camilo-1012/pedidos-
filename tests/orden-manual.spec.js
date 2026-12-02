// v2.69: orden manual. A) tocar el número de una parada y escribir el nuevo; B) «Orden manual»: tocar en orden.
const { test, expect } = require("@playwright/test");
const { entrar, cargar, vigilarErrores, sinInternetExterno } = require("./ayuda");

const P = ["Calle 140 # 110-10", "Calle 141 # 110-10", "Calle 142 # 110-10", "Calle 143 # 110-10", "Calle 144 # 110-10"].map(addr => ({ addr }));
const pend = page => page.evaluate(() => state.stops.filter(s => s.status !== "done").map(s => [s.num, s.label.split(" # ")[0].replace("Calle ", "")]));
const card = (page, calle) => page.locator(`#list li.stop:has-text("Calle ${calle} #")`);
async function cambiarNumero(page, calle, n){
  await card(page, calle).locator("button.numBtn").click();
  await expect(page.locator("#dlgPuesto")).toBeVisible();
  await page.fill("#puIn", String(n));
  await page.click("#puOk");
}

test("A antes de salir: el número es el puesto; los demás se corren y se numeran 1, 2, 3…", async ({ page }) => {
  const errs = vigilarErrores(page);
  await sinInternetExterno(page); await entrar(page); await cargar(page, P);
  await cambiarNumero(page, 143, 1);
  await expect(page.locator("#dlgPuesto")).toBeHidden();
  expect(await pend(page)).toEqual([[1, "143"], [2, "140"], [3, "141"], [4, "142"], [5, "144"]]);
  expect(await page.evaluate(() => state.ordenManual)).toBe(true);
  // Fuera de rango: avisa dentro del diálogo y no cierra
  await card(page, 140).locator("button.numBtn").click();
  await page.fill("#puIn", "9"); await page.click("#puOk");
  await expect(page.locator("#puErr")).toBeVisible();
  await expect(page.locator("#puErr")).toContainText("del 1 al 5");
  await expect(page.locator("#dlgPuesto")).toBeVisible();
  await page.click("#puNo");
  expect(await pend(page)).toEqual([[1, "143"], [2, "140"], [3, "141"], [4, "142"], [5, "144"]]);
  // Al final
  await cambiarNumero(page, 143, 5);
  expect((await pend(page)).map(x => x[1])).toEqual(["140", "141", "142", "144", "143"]);
  expect(errs).toEqual([]);
});

test("A con la ruta en curso: el número escrito queda como número de la parada y los que chocan se corren", async ({ page }) => {
  const errs = vigilarErrores(page);
  await sinInternetExterno(page); await entrar(page); await cargar(page, P);
  await card(page, 140).locator("button[data-act=done]").click();          // parada 1 entregada: números fijos
  expect(await pend(page)).toEqual([[2, "141"], [3, "142"], [4, "143"], [5, "144"]]);
  await cambiarNumero(page, 144, 2);
  expect(await pend(page)).toEqual([[2, "144"], [3, "141"], [4, "142"], [5, "143"]]);
  // Número libre (que nadie tiene): no corre a nadie
  await cambiarNumero(page, 142, 9);
  expect(await pend(page)).toEqual([[2, "144"], [3, "141"], [5, "143"], [9, "142"]]);
  // Sin números repetidos (también con la entregada)
  const nums = await page.evaluate(() => state.stops.map(s => s.num));
  expect(new Set(nums).size).toBe(nums.length);
  await expect(page.locator("#dlgPuesto")).toBeHidden();
  expect(errs).toEqual([]);
});

test("A: los pedidos de la misma dirección se mueven juntos", async ({ page }) => {
  await sinInternetExterno(page); await entrar(page);
  await cargar(page, [...P, { addr: "Calle 144 # 110-10", name: "Gemelo" }]);
  await page.evaluate(() => { const st = state.stops; st.splice(1, 0, st.pop()); save(); render(); });   // gemelo en el puesto 2
  await page.locator(`#list li.stop:has-text("Calle 144 #")`).last().locator("button.numBtn").click();
  await expect(page.locator("#puMsg")).toContainText("Los 2 pedidos de esta dirección se mueven juntos");
  await page.fill("#puIn", "1"); await page.click("#puOk");
  expect((await pend(page)).map(x => x[1])).toEqual(["144", "144", "140", "141", "142", "143"]);
});

test("B: «Orden manual» — se tocan en orden; las demás quedan después; deshacer y cancelar", async ({ page }) => {
  const errs = vigilarErrores(page);
  await sinInternetExterno(page); await entrar(page);
  await cargar(page, P.map((p, i) => ({ ...p, phone: "31122233" + (40 + i) })));
  await expect(page.locator("#ordMan")).toBeVisible();
  // Cancelar no cambia nada
  await page.click("#btnOrdMan"); await card(page, 144).click(); await page.click("#omCancel");
  expect((await pend(page)).map(x => x[1])).toEqual(["140", "141", "142", "143", "144"]);
  // En el modo tocar no se ven los botones de la tarjeta (no se marca Entregado por error)
  await page.click("#btnOrdMan");
  await expect(page.locator("#ordMan")).toHaveClass(/activo/);
  await expect(card(page, 140).locator("button[data-act=done]")).toBeHidden();
  await expect(page.locator("#omOk")).toBeDisabled();
  await card(page, 143).click();
  await card(page, 141).click();
  await card(page, 144).click();
  await expect(card(page, 141).locator(".toque")).toHaveText("2");
  await expect(page.locator("#omTxt")).toContainText("3 de 5");
  await page.click("#omUndo");                                    // quita la 144
  await card(page, 141).click();                                  // tocar otra vez la quita
  await card(page, 142).click();
  await page.click("#omOk");
  expect(await pend(page)).toEqual([[1, "143"], [2, "142"], [3, "140"], [4, "141"], [5, "144"]]);
  await expect(page.locator("#ordMan")).not.toHaveClass(/activo/);
  expect(await page.evaluate(() => state.stops.every(s => s.status === "pend"))).toBe(true);   // ningún toque marcó nada
  expect(errs).toEqual([]);
});

test("B con la ruta en curso: las pendientes se numeran de nuevo desde la más baja", async ({ page }) => {
  await sinInternetExterno(page); await entrar(page); await cargar(page, P);
  await card(page, 140).locator("button[data-act=done]").click();
  await page.click("#btnOrdMan");
  await card(page, 144).click(); await card(page, 142).click();
  await page.click("#omOk");
  expect(await pend(page)).toEqual([[2, "144"], [3, "142"], [4, "141"], [5, "143"]]);
});

test("▲▼ con la ruta en curso intercambian también los números; «Ordenar ruta» pregunta antes de perder el orden manual", async ({ page }) => {
  await sinInternetExterno(page); await entrar(page); await cargar(page, P);
  await page.evaluate(() => { state.tarjetasCompletas = true; save(); render(); });
  await card(page, 140).locator("button[data-act=done]").click();
  await card(page, 143).locator("button[data-act=up]").click();
  expect(await pend(page)).toEqual([[2, "141"], [3, "143"], [4, "142"], [5, "144"]]);
  // «Ordenar ruta»: pregunta; «No» deja el orden manual
  await page.click("#btnSort");
  await expect(page.locator("#dlgConfirm")).toBeVisible();
  await expect(page.locator("#cfMsg")).toContainText("se pierde ese orden");
  await page.click("#cfNo");
  expect(await pend(page)).toEqual([[2, "141"], [3, "143"], [4, "142"], [5, "144"]]);
  // «Sí»: reordena; ya no habla del orden manual, pero (ruta en curso, v2.86) sí avisa que se renumeran las pendientes
  await page.click("#btnSort"); await page.click("#frmConfirm button[type=submit]");
  await page.waitForFunction(() => !optimizing);
  expect(await page.evaluate(() => state.ordenManual)).toBe(false);
  expect((await pend(page)).map(x => x[0])).toEqual([2, 3, 4, 5]);
  await page.click("#btnSort");
  await expect(page.locator("#dlgConfirm")).toBeVisible();
  await expect(page.locator("#cfMsg")).not.toContainText("se pierde ese orden");
  await expect(page.locator("#cfMsg")).toContainText("numeradas en el orden nuevo");
  await page.click("#cfNo");
});

test("un pedido nuevo no deshace el orden manual (entra en su hueco)", async ({ page }) => {
  await sinInternetExterno(page); await entrar(page); await cargar(page, P);
  await page.evaluate(() => optimize(true));
  await page.waitForFunction(() => !optimizing);
  await cambiarNumero(page, 140, 5);
  const antes = (await pend(page)).map(x => x[1]);
  await page.evaluate(() => { state.stops.push(mkStop({ addr: "Calle 142 # 111-10" })); save(); render(); return optimize(true, { estable: true }); });
  const despues = (await pend(page)).map(x => x[1]);
  expect(despues.filter((x, i) => despues.indexOf(x) === i || x !== "142")).toEqual(expect.arrayContaining(antes));
  const sinNueva = await page.evaluate(() => state.stops.filter(s => s.status !== "done" && s.addr !== "Calle 142 # 111-10").map(s => s.label.split(" # ")[0].replace("Calle ", "")));
  expect(sinNueva).toEqual(antes);
  expect(await page.evaluate(() => state.ordenManual)).toBe(true);
});
