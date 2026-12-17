// Capturas de v3.06 (filtro por repartidor y planilla de pago del día). Solo con CAPTURAS=1; no corren en GitHub Actions.
const { test } = require("@playwright/test");
const A = require("./ayuda");
const DIR = process.env.CAPTURAS_DIR || "capturas-v306";
test.skip(!process.env.CAPTURAS, "solo con CAPTURAS=1");
test.use({ timezoneId: "America/Bogota" });

for(const [modo, vp] of [["cel", {width: 412, height: 915}], ["pc", {width: 1366, height: 800}]]) for(const esquema of ["dark", "light"]){
  test(`capturas pago del día ${modo} ${esquema}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: esquema });
    await page.setViewportSize(vp);
    await page.clock.setFixedTime(new Date("2026-12-17T10:00:00-05:00"));
    await A.entrar(page);
    for(const n of ["Alejandro Hortua", "Jairo Cárdenas", "Leydi Moral"]) await A.agregarRep(page, n);
    await page.evaluate(() => {
      const zs = [["Alcaparros", 132, 139], ["Berlin", 140, 149], ["Corinto", 150, 160]];
      zs.forEach(([n, a, b], i) => registrar("ZONA", null, {zid: "z" + i, nombre: n, color: COLORES_ZONA[i % COLORES_ZONA.length][0], cl: [a, b], kr: [100, 150], activa: true}));
      const reps = repsActivos(), evs = []; let n = 0, g = 0, rnd = 7;
      const azar = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
      const at = (dia, h, m) => new Date(`2026-12-${String(dia).padStart(2, "0")}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00-05:00`).toISOString();
      const ev = (tipo, guia, d, t) => evs.push({id: "c" + (n++), at: t, tipo, guia, d, por: "Luis", dev: "x"});
      for(let dia = 1; dia <= 15; dia++){ if(dia % 7 === 0) continue;
        reps.forEach((r, ri) => { const cant = 25 + Math.floor(azar() * 30);
          for(let k = 0; k < cant; k++){ const guia = "26" + String(1e13 + (g++)).slice(-14), sal = k < cant * 0.6 ? 1 : 2, m = k % 60;
            ev("RECIBIDO", guia, {emp: k % 4 ? "Xcargo" : "iMile"}, at(dia, 6, m)); ev("ASIGNADO", guia, {rid: r.rid, sal, zsal: "z" + ((ri + sal) % 3)}, at(dia, sal === 1 ? 8 : 12, m));
            const x = azar(); ev(x < 0.93 ? "ENTREGADO" : "DEVUELTO", guia, {rid: r.rid, ...(x < 0.93 ? {} : {motivo: "No estaba"})}, at(dia, 19, m)); } }); }
      aplicarRemotos(evs);
    });
    await A.menu(page, "btnPagos");
    await page.selectOption("#pgRep", { label: "Alejandro Hortua" });
    await page.screenshot({ path: `${DIR}/1-pagos-filtro-${modo}-${esquema}.png` });
    await page.locator(".pgCard button", { hasText: "Planilla por día" }).click();
    await page.selectOption("#pdDia", "2026-12-03");
    await page.screenshot({ path: `${DIR}/2-pago-dia-${modo}-${esquema}.png` });
    await page.locator("#ltBody .pdSal").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${DIR}/3-pago-dia-salidas-${modo}-${esquema}.png` });
  });
}
