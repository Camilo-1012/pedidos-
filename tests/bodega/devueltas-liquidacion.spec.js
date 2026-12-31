// v3.30: devoluciones de la quincena guía por guía: operador, motivo, si era fuera de zona y dónde está hoy.
const { test, expect } = require("@playwright/test");
const A = require("./ayuda");
test.use({ timezoneId: "America/Bogota" });
const Q = "2026-12-2", DIR = process.env.CAPTURAS_DIR;

test("devueltas con guía, operador, motivo y zona: cuadran con «Devolvió», se corrige el motivo y nube = celular", async ({ page }) => {
  const errs = A.vigilarErrores(page);
  await page.clock.setFixedTime(new Date("2026-12-31T10:00:00-05:00"));
  await A.entrar(page); await A.agregarRep(page, "Javier"); await A.agregarRep(page, "Leydi");
  const j = await page.evaluate(() => {
    const [j, h] = ["Javier", "Leydi"].map(n => repsActivos().find(r => r.nombre === n).rid), L = [];
    const ev = (tipo, guia, d, at) => L.push({id: crypto.randomUUID(), at: new Date("2026-12-" + at + ":00-05:00").toISOString(), tipo, guia, d, por: "Luis", dev: "x"});
    ev("ZONA", null, {zid: "z1", nombre: "Toscana", cl: [130, 140], kr: [90, 100], activa: true}, "01T06:00");
    ev("ZONA", null, {zid: "z2", nombre: "Bilbao", cl: [141, 150], kr: [130, 150], activa: true}, "01T06:00");
    const sale = (g, dia, ub) => { ev("RECIBIDO", g, {emp: "Otra"}, dia + "T07:00"); if(ub) ev("UBICACION", g, ub, dia + "T07:01"); ev("ASIGNADO", g, {rid: j, sal: 1, zsal: "z1"}, dia + "T09:00"); };
    const X = i => "261544460241000" + i, Z = i => "SKAMZUS013188000" + i;
    const dev = (g, motivo, dia, mas) => ev("DEVUELTO", g, {rid: j, motivo, ...mas}, dia + "T20:00");
    sale(X(1), "18", {cl: 135, kr: 95}); ev("ENTREGADO", X(1), {rid: j}, "18T20:00");
    sale(X(2), "18", {cl: 80, kr: 20}); dev(X(2), "No estaba", "18");                                  // en ninguna zona
    sale(X(3), "18", {cl: 145, kr: 140}); dev(X(3), "Dirección errada", "18");                         // de otra zona nuestra
    sale(X(4), "19", {cl: 135, kr: 95}); dev(X(4), "Rechazado por el cliente", "19", {liq: true}); ev("RETORNO", X(4), {prov: "Daniel", acta: "AD-1", rid: j}, "20T10:00");   // de su zona; ya donde el proveedor
    sale(X(5), "19", {cl: 135, kr: 95}); dev(X(5), "Fuera de zona", "19");                             // el motivo contradice la dirección
    sale(Z(1), "21", {zid: "z1", auto: true}); dev(Z(1), "No estaba", "21");                           // Amazon sin dirección
    sale(Z(2), "21", {zid: "z1", auto: true}); dev(Z(2), "Fuera de zona", "21");
    sale(X(6), "21", {cl: 135, kr: 95}); dev(X(6), "Dañado", "21"); ev("ASIGNADO", X(6), {rid: h, zsal: "z1"}, "22T09:00"); ev("DEVUELTO", X(6), {rid: h, motivo: "Reprogramado"}, "22T20:00");   // cada quien con su motivo
    aplicarRemotos(L); pintarTodo(); qSel = "2026-12-2"; pgRepSel = j; abrirPagos(); return j;
  });
  const lee = () => page.evaluate(([j, q]) => { const s = resumenQuincena(j, q), h = [...REPS.values()].find(r => r.nombre === "Leydi").rid, f = x => [x.guia.slice(-5), x.emp, x.motivo, x.val.k, x.zona];
    const nq = resumenEventosQ([...EV.values()].map(e => ({...e})), q);
    return {dev: s.dev, l: devueltasDe(j, s).map(f), nube: devueltasDe(j, {llevDet: nq.get(j).det}).map(f), h: devueltasDe(h, resumenQuincena(h, q)).map(f), liq: datosLiq(j, q).devs.map(x => x.val.txt), fin: s.llevDet.find(x => x.guia.endsWith("0004")).fin, txt: textoLiq(datosLiq(j, q))}; }, [j, Q]);
  const r = await lee(), ORDEN = ["10002", "10003", "10004", "10005", "80001", "80002", "10006"];
  expect(r.l.slice().sort((a, b) => a[4].localeCompare(b[4]) || ORDEN.indexOf(a[0]) - ORDEN.indexOf(b[0]))).toEqual([["10002", "Xcargo", "No estaba", "si", "Toscana"], ["10003", "Xcargo", "Dirección errada", "otra", "Toscana"], ["10004", "Xcargo", "Rechazado por el cliente", "no", "Toscana"],
    ["10005", "Xcargo", "Fuera de zona", "duda", "Toscana"], ["80001", "Amazon", "No estaba", "sin", "Toscana"], ["80002", "Amazon", "Fuera de zona", "si", "Toscana"], ["10006", "Xcargo", "Dañado", "no", "Toscana"]]
    );
  expect(r.l.length).toBe(r.dev); expect(r.nube).toEqual(r.l);
  expect(r.h).toEqual([["10006", "Xcargo", "Reprogramado", "no", "Toscana"]]);
  expect(r.liq).toContain("Sí: Calle 80 · Carrera 20 no está en ninguna zona");
  expect(r.fin).toBe("Devuelta · Rechazado por el cliente (y entregada al proveedor)");
  expect(r.txt).toContain("Devueltas (7):"); expect(r.txt).toContain("• SKAMZUS0131880002 · Amazon · Fuera de zona"); expect(r.txt).not.toContain("Calle 80");
  // Pagos → «Ver devoluciones»: filtro por operador y corregir el motivo sin salir.
  await page.locator(".pgCard button", { hasText: "Ver devoluciones (7)" }).click();
  await expect(page.locator(".dvLista li")).toHaveCount(7);
  await expect(page.locator("#dvOps")).toBeInViewport();   // abre arriba aunque Pagos estuviera desplazado
  const foto = async n => { if (DIR) for (const m of ["dark", "light"]) { await page.emulateMedia({ colorScheme: m }); await page.screenshot({ path: `${DIR}/${n}-${m}.png` }); } };
  await foto("lista");
  await page.locator("#dvOps button", { hasText: "Amazon (2)" }).click();
  await expect(page.locator(".dvLista li")).toHaveCount(2);
  const a1 = page.locator(".dvLista li", { hasText: "SKAMZUS0131880001" });
  await expect(a1).toContainText("Sin dirección registrada: no se puede saber");
  for (const w of [360, 412]) { await page.setViewportSize({ width: w, height: 800 }); expect(await page.evaluate(() => [...document.querySelectorAll(".dvLista li *")].every(e => e.getBoundingClientRect().right <= innerWidth)), `ancho ${w}`).toBe(true); }
  await a1.locator("button").click(); await A.responder(page, { mot: "Fuera de zona" });
  await expect(page.locator("#dvOps button[aria-pressed=true]")).toHaveText("Amazon (2)");
  await expect(a1).toContainText("Sí, según el motivo");
  const r2 = await lee(); expect(r2.l.find(x => x[0] === "80001")).toEqual(["80001", "Amazon", "Fuera de zona", "si", "Toscana"]); expect(r2.nube).toEqual(r2.l); expect(r2.dev).toBe(7);
  // Liquidación: la tabla y el Excel.
  await page.locator("#ltActs button", { hasText: "Liquidación" }).click();
  await expect(page.locator("#planilla .dvTabla tbody tr")).toHaveCount(7);
  await expect(page.locator("#planilla .dvTabla tbody tr").first()).toContainText(/2615444602410002.*Xcargo.*No estaba.*Calle 80/s);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#ltActs button", { hasText: "Excel" }).click()]);
  if (DIR) { await dl.saveAs(DIR + "/liq.xlsx"); await page.setViewportSize({ width: 1366, height: 900 }); await page.locator("#liqDevs").scrollIntoViewIfNeeded(); await foto("hoja-pc");
    await page.setViewportSize({ width: 412, height: 915 }); await page.locator("#liqDevs").evaluate(e => e.scrollIntoView()); await foto("hoja-cel");
    await page.pdf({ path: DIR + "/liq.pdf", format: "A4", printBackground: true });
    const b64 = await page.evaluate(async ([j, q]) => { const b = await imagenLiq(datosLiq(j, q)); return await new Promise(r => { const x = new FileReader(); x.onload = () => r(x.result.split(",")[1]); x.readAsDataURL(b); }); }, [j, Q]);
    require("fs").writeFileSync(DIR + "/imagen.png", Buffer.from(b64, "base64")); }
  const [dq] = await Promise.all([page.waitForEvent("download"), page.evaluate(q => excelQuincena(q), Q)]);
  if (DIR) await dq.saveAs(DIR + "/quincena.xlsx");
  expect(errs).toEqual([]);
});
