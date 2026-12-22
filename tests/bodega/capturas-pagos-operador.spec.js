// Capturas de Pagos y Liquidación por operador (solo con CAPTURAS=1). Cifras del caso real de Camilo (22 dic).
const { test } = require("@playwright/test");
const A = require("./ayuda");
test.skip(!process.env.CAPTURAS, "solo capturas");
test.use({ timezoneId: "America/Bogota" });
const dir = process.env.CAPTURAS_DIR || "/tmp/cap", pref = process.env.CAPTURAS_PREF || "";
for (const [modo, ancho, alto] of [["dark", 412, 915], ["light", 412, 915], ["dark", 640, 900], ["light", 1366, 900]]) {
  test(`capturas pagos por operador ${modo} ${ancho}`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: alto });
    await page.emulateMedia({ colorScheme: modo });
    await page.clock.setFixedTime(new Date("2026-12-22T13:38:00-05:00"));
    await A.entrar(page);
    await A.agregarRep(page, "Javier Camacho"); await A.agregarRep(page, "Leydi Moral");
    await page.evaluate(() => {
      const j = repsActivos().find(r => r.nombre === "Javier Camacho").rid, h = repsActivos().find(r => r.nombre === "Leydi Moral").rid, L = [];
      const ev = (tipo, guia, d, at) => L.push({id: crypto.randomUUID(), at: new Date(at).toISOString(), tipo, guia, d, por: "Luis", dev: "x"});
      let k = 0;
      // n guías de un operador: fin = ENTREGADO | DEVUELTO | "" (en ruta)
      const tanda = (hacer, n, fin, dia, rid = j) => { for(let i = 0; i < n; i++){ const g = hacer(++k); ev("RECIBIDO", g, {emp: "Otra"}, dia + "T07:00:00-05:00"); ev("ASIGNADO", g, {rid, sal: 1}, dia + "T09:00:00-05:00"); if(fin) ev(fin, g, {rid, ...(fin === "DEVUELTO" ? {motivo: "No estaba"} : {})}, dia + "T20:00:00-05:00"); } };
      const xc = i => "26154446024" + String(10000 + i), im = i => "60123456" + String(10000 + i), az = i => "SKAMZUS0131" + String(8800000 + i);
      tanda(xc, 70, "ENTREGADO", "2026-12-16"); tanda(im, 30, "ENTREGADO", "2026-12-17"); tanda(xc, 90, "ENTREGADO", "2026-12-18"); tanda(im, 30, "ENTREGADO", "2026-12-19"); tanda(xc, 90, "ENTREGADO", "2026-12-21");
      tanda(az, 81, "ENTREGADO", "2026-12-21"); tanda(xc, 1, "DEVUELTO", "2026-12-18"); tanda(az, 1, "DEVUELTO", "2026-12-21");
      tanda(xc, 60, "", "2026-12-22"); tanda(im, 21, "", "2026-12-22"); tanda(az, 60, "", "2026-12-22");
      tanda(xc, 254, "ENTREGADO", "2026-12-10");
      tanda(xc, 40, "ENTREGADO", "2026-12-18", h);
      const g = xc(++k); ev("RECIBIDO", g, {emp: "Otra"}, "2026-12-18T07:00:00-05:00"); ev("ASIGNADO", g, {rid: j, sal: 1}, "2026-12-18T09:00:00-05:00"); ev("ASIGNADO", g, {rid: h, sal: 1}, "2026-12-18T09:10:00-05:00"); ev("ENTREGADO", g, {rid: h}, "2026-12-18T20:00:00-05:00");
      aplicarRemotos(L); registrar("TARIFA", null, {valor: 1600, valorEmp: {Amazon: 2800}}); pintarTodo();
      qSel = "2026-12-2"; pgRepSel = j; abrirPagos();
    });
    const f = n => `${dir}/${pref}${n}-${modo}-${ancho}.png`;
    await page.locator(".pgCard").scrollIntoViewIfNeeded(); await page.locator(".pgCard").screenshot({ path: f("tarjeta") });
    await page.screenshot({ path: f("pagos") });
    await page.locator(".pgCard button", { hasText: "Liquidación" }).click();
    await page.locator("#planilla").scrollIntoViewIfNeeded(); await page.screenshot({ path: f("liq") });
    const op = page.locator("#planilla .liqOps");
    if (await op.count()) { await op.scrollIntoViewIfNeeded(); await page.screenshot({ path: f("liq-op") }); }
    if (ancho === 640) { const b64 = await page.evaluate(async () => { const b = await imagenLiq(datosLiq(pgRepSel, qSel)); return await new Promise(r => { const x = new FileReader(); x.onload = () => r(x.result.split(",")[1]); x.readAsDataURL(b); }); });
      require("fs").writeFileSync(f("imagen"), Buffer.from(b64, "base64")); }
  });
}
