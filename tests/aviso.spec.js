// Aviso al cliente por WhatsApp/SMS con hora de llegada, y «Parquea una vez» (entregas a pie agrupadas).
const { test, expect } = require("@playwright/test");
const { entrar, cargar, vigilarErrores } = require("./ayuda");

const PARADAS = [
  { addr: "Calle 145 # 106-20", name: "laura gomez", phone: "311 222 3344" },
  { addr: "Calle 145 # 106-60", name: "Pedro Ruiz", phone: "3205556677" },
  { addr: "Calle 146 # 106-30", name: "Ana Torres" },
  { addr: "Calle 139 # 112-15", phone: "3001112233" }
];

test("avisar: 3 próximos, WhatsApp directo sin guardar contacto, mensaje con hora y marca de avisado", async ({ page }) => {
  const errs = vigilarErrores(page);
  await entrar(page);
  await cargar(page, PARADAS);
  await page.click("#btnAviso");
  await expect(page.locator("#dlgAviso")).toBeVisible();
  const filas = page.locator("#avList .found");
  await expect(filas).toHaveCount(3);
  await expect(filas.nth(0)).toContainText("1. Calle 145 # 106-20");
  // Sin teléfono: ofrece agregarlo en vez de WhatsApp
  await expect(filas.nth(2).getByRole("button", { name: "Agregar teléfono" })).toBeVisible();
  await expect(filas.nth(2).getByRole("link", { name: "WhatsApp" })).toHaveCount(0);
  // Enlace wa.me con indicativo 57 y el mensaje escrito
  const wa = filas.nth(0).getByRole("link", { name: "WhatsApp" });
  const href = await wa.getAttribute("href");
  expect(href).toMatch(/^https:\/\/wa\.me\/573112223344\?text=/);
  const msg = decodeURIComponent(href.split("?text=")[1]);
  expect(msg).toMatch(/^Hola Laura, le escribe el domiciliario de Temu o Exchange\. Voy en camino con su pedido para Calle 145 # 106-20\./);
  expect(msg).toMatch(/Llego aproximadamente entre las \d{1,2}:\d{2} [ap]\. m\. y las \d{1,2}:\d{2} [ap]\. m\. ¿Hay alguien para recibir\?$/);
  expect(msg).not.toContain("..");
  await expect(filas.nth(0).getByRole("link", { name: "SMS" })).toHaveAttribute("href", /^sms:\+573112223344\?body=/);
  // Al tocar WhatsApp queda marcado como avisado (la pestaña externa se bloquea en las pruebas)
  await page.evaluate(() => { const a = document.querySelector("#avList .found a"); a.removeAttribute("target"); a.addEventListener("click", e => e.preventDefault()); a.click(); });
  await expect(filas.nth(0)).toContainText("avisado");
  expect(await page.evaluate(() => !!state.stops[0].avisadoAt)).toBe(true);
  await expect(page.locator("#avInfo")).toContainText("no existe en WhatsApp");
  // La empresa se puede cambiar y queda guardada
  await page.fill("#avEmpresa", "Otra Tienda"); await page.locator("#avEmpresa").dispatchEvent("change");
  const msg2 = decodeURIComponent((await filas.nth(1).getByRole("link", { name: "WhatsApp" }).getAttribute("href")).split("?text=")[1]);
  expect(msg2).toContain("le escribe el domiciliario de Otra Tienda.");
  expect(await page.evaluate(() => state.empresa)).toBe("Otra Tienda");
  await page.click("#dlgAviso button:has-text('Cerrar')");
  await expect(page.locator("#list .chip", { hasText: "Avisado" })).toHaveCount(1);
  // También desde el modo conducción
  await page.click("#btnDrive");
  await page.click("#dvAviso");
  await expect(page.locator("#dlgAviso")).toBeVisible();
  expect(errs).toEqual([]);
});

test("parquea una vez: agrupa las cercanas, avisa en conducción y sigue a pie tras entregar", async ({ page }) => {
  const errs = vigilarErrores(page);
  await entrar(page);
  await cargar(page, PARADAS);
  const grupos = await page.evaluate(() => gruposParqueo().map(g => g.miembros.map(m => m.addr)));
  expect(grupos).toEqual([["Calle 145 # 106-20", "Calle 145 # 106-60", "Calle 146 # 106-30"]]);
  // En la lista: encabezado P y paradas agrupadas
  await expect(page.locator("#list .parkHead")).toHaveCount(1);
  await expect(page.locator("#list .parkHead")).toContainText("Parquea una vez: 3 entregas a pie");
  await expect(page.locator("#list .stop.inPark")).toHaveCount(3);
  // Conducción: aviso de parqueo en la primera; la lejana no lo tiene
  await page.click("#btnDrive");
  await expect(page.locator("#dvPark")).toBeVisible();
  await expect(page.locator("#dvPark")).toContainText("Después, a pie: Calle 145 # 106-60");
  await page.click("#dvNextBtn"); await page.click("#dvNextBtn"); await page.click("#dvNextBtn");
  await expect(page.locator("#dvAddr")).toHaveText("Calle 139 # 112-15");
  await expect(page.locator("#dvPark")).toBeHidden();
  // Entrega la primera: la siguiente dice «A pie… no muevas el vehículo»
  await page.click("#dvPrev"); await page.click("#dvPrev"); await page.click("#dvPrev");
  await page.click("#dvDone");
  await expect(page.locator("#dvAddr")).toHaveText("Calle 145 # 106-60");
  await expect(page.locator("#dvPark")).toContainText("A pie");
  await expect(page.locator("#dvPark")).toContainText("no muevas el vehículo");
  // El número del paquete no se corre al entregar la anterior
  await expect(page.locator("#dvGuia .orden")).toHaveText("2");
  await expect(page.locator("#dvPos")).toHaveText("Faltan 3 entregas");
  expect(errs).toEqual([]);
});

test("parquea una vez: el mismo conjunto se agrupa aunque estén a más de 130 m", async ({ page }) => {
  await entrar(page);
  await cargar(page, [
    { addr: "Carrera 110 # 150-20", type: "conjunto", unit: "Los Pinos, Torre 1, Apto 302" },
    { addr: "Carrera 110 # 152-80", type: "conjunto", unit: "Los Pinos, Torre 6, Apto 101" },
    { addr: "Calle 139 # 112-15" }
  ]);
  const g = await page.evaluate(() => gruposParqueo().map(x => ({ n: x.miembros.length, txt: textoParqueo(x) })));
  expect(g).toEqual([{ n: 2, txt: "Parquea una vez en Los Pinos: 2 entregas (2 pedidos)" }]);
});

// v2.68: la franja del mensaje sigue el reloj y se amplía con lo que falta para llegar.
test.describe("aviso con la hora real", () => {
  test.use({ timezoneId: "America/Bogota" });
  const T0 = new Date("2026-11-29T15:48:00-05:00").getTime();

  test("la franja es proporcional a lo que falta y nunca empieza antes de ahora", async ({ page }) => {
    await page.clock.install({ time: T0 });
    await entrar(page);
    const r = await page.evaluate(t0 => {
      const m = 60000, w = f => { const v = ventanaAviso(t0 + f*m, t0); return [(v.desde - t0)/m, (v.hasta - t0)/m]; };
      return { cerca: w(12), media: w(60), lejos: w(180), ya: w(2) };
    }, T0);
    // 12 min: −5/+10 → 15:55–16:10 (desde 15:48)
    expect(r.cerca).toEqual([7, 22]);
    // 60 min: −9/+18 → redondeado a 5 min
    expect(r.media).toEqual([52, 77]);
    // 180 min: topes −15/+30
    expect(r.lejos).toEqual([167, 212]);
    // Llegada inminente: empieza en el próximo múltiplo de 5 desde ahora (15:50) y dura al menos 10 min
    expect(r.ya[0]).toBe(2);
    expect(r.ya[1] - r.ya[0]).toBeGreaterThanOrEqual(10);
    // Más lejos = franja más ancha
    const ancho = v => v[1] - v[0];
    expect(ancho(r.cerca)).toBeLessThan(ancho(r.media));
    expect(ancho(r.media)).toBeLessThan(ancho(r.lejos));
  });

  test("el ritmo no cuenta las pausas largas", async ({ page }) => {
    await page.clock.install({ time: T0 });
    await entrar(page);
    const ritmo = await page.evaluate(t0 => {
      const m = 60000;
      state.stops = [0, 8, 16, 106, 114].map((d, i) => Object.assign(mkStop({ addr: "Calle 14" + i + " # 106-20" }), { status: "done", doneAt: t0 - 200*m + d*m }));
      return ritmoAviso();
    }, T0);
    expect(ritmo).toBe(8);   // la pausa de 90 min (almuerzo) no infla las horas
  });

  test("las horas siguen el reloj con la ventana abierta y se recalculan al tocar WhatsApp", async ({ page }) => {
    const errs = vigilarErrores(page);
    await page.clock.install({ time: T0 });
    await entrar(page);
    await cargar(page, PARADAS);
    await page.click("#btnAviso");
    const fila = page.locator("#avList .found").first();
    await expect(page.locator("#avInfo")).toContainText("Calculado a las 3:48 p. m.");
    const antes = await page.evaluate(() => etaProximos(3).map(x => x.desde));
    const txt0 = await fila.locator(".hint").textContent();
    // Pasan 20 minutos sin cerrar la ventana
    await page.clock.fastForward("20:00");
    await expect(page.locator("#avInfo")).toContainText("Calculado a las 4:08 p. m.");
    const despues = await page.evaluate(() => etaProximos(3).map(x => x.desde));
    expect(despues.map((d, i) => (d - antes[i]) / 60000)).toEqual([20, 20, 20]);
    await expect(fila.locator(".hint")).not.toHaveText(txt0);
    // Pasan 7 min más (puede que no se haya redibujado): el enlace se arma con la hora del toque
    await page.clock.fastForward("07:00");
    const href = await page.evaluate(() => { const a = document.querySelector("#avList .found a"); a.removeAttribute("target"); a.addEventListener("click", e => e.preventDefault()); a.click(); return a.href; });
    const msg = decodeURIComponent(href.split("?text=")[1]);
    const x = await page.evaluate(() => { const y = etaProximos(1)[0]; return [horaCorta(y.desde), horaCorta(y.hasta)]; });
    expect(msg).toContain(`entre las ${x[0]} y las ${x[1]} ¿Hay alguien para recibir?`);
    expect(errs).toEqual([]);
  });
});

// v2.68: los dos mensajes (Avisar y el WhatsApp de la tarjeta) dicen la tienda («Temu o Exchange»), no la transportadora.
test("mensajes con la tienda (Temu o Exchange) y sin la transportadora", async ({ page }) => {
  const errs = vigilarErrores(page);
  await entrar(page);
  await cargar(page, [
    { addr: "Calle 130A # 124-09", name: "maria lopez", phone: "3112223344", guia: "1234567890123456" },   // guía de Xcargo
    { addr: "Calle 130A # 124-30", phone: "3205556677", guia: "1234567890123" }                            // guía de iMile
  ]);
  await page.evaluate(() => { state.stops[1].bodega = { emp: "iMile" }; render(); });
  const txt = await page.evaluate(() => state.stops.map(s => waText(s)));
  expect(txt[0]).toBe("Hola Maria, le escribe el domiciliario de Temu o Exchange. Voy en camino con su paquete a Calle 130A # 124-09. ¿Me confirma si hay alguien para recibir?");
  expect(txt[1]).toContain("le escribe el domiciliario de Temu o Exchange. Voy");
  for(const t of txt) expect(t).not.toMatch(/Xcargo|iMile/);
  // Botón WhatsApp de la tarjeta
  const href = await page.locator("#list li.stop").first().getByRole("link", { name: "WhatsApp" }).getAttribute("href");
  expect(decodeURIComponent(href.split("?text=")[1])).toContain("domiciliario de Temu o Exchange. Voy");
  // Avisar usa lo mismo
  await page.click("#btnAviso");
  await expect(page.locator("#avEmpresa")).toHaveValue("Temu o Exchange");
  const wa = decodeURIComponent((await page.locator("#avList .found").first().getByRole("link", { name: "WhatsApp" }).getAttribute("href")).split("?text=")[1]);
  expect(wa).toMatch(/^Hola Maria, le escribe el domiciliario de Temu o Exchange\. Voy en camino con su pedido para Calle 130A # 124-09\./);
  // Se cambia en Avisar y aplica a los dos; vacío = «el domiciliario»
  await page.fill("#avEmpresa", "Temu"); await page.locator("#avEmpresa").dispatchEvent("change");
  expect(await page.evaluate(() => waText(state.stops[0]))).toContain("le escribe el domiciliario de Temu. Voy");
  await page.fill("#avEmpresa", ""); await page.locator("#avEmpresa").dispatchEvent("change");
  expect(await page.evaluate(() => waText(state.stops[0]))).toContain("le escribe el domiciliario. Voy");
  expect(errs).toEqual([]);
});
