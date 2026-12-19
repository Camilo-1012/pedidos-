// v3.14: el orden de la ruta queda igual en el computador y en el celular de la misma persona.
const { test, expect, devices } = require("@playwright/test");
const { entrar, vigilarErrores } = require("./ayuda");
const { crearSupabase } = require("./supabase-falso");
test.use({ timezoneId: "America/Bogota" });

async function equipo(browser, sb, tipo){
  const ctx = await browser.newContext(tipo === "pc"
    ? { viewport: { width: 1366, height: 768 }, userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36" }
    : { ...devices["Pixel 7"] });
  await sb.instalar(ctx);
  const page = await ctx.newPage(); const errs = vigilarErrores(page);
  await entrar(page, "Camilo");
  await page.evaluate(() => { state.stops = []; state.seeded = true; state.realRoads = false; save(); render(); });
  await page.evaluate(async () => { const r = await connectTeam("camilo@equipo.co", "Clave-Camilo-1"); if(r) throw new Error(r); });
  return { ctx, page, errs };
}
const sincronizar = page => page.evaluate(() => syncNow(true));
const orden = page => page.evaluate(() => state.stops.filter(s => s.status !== "done" && !s.example).map(s => s.guia + ":" + s.num).join(" "));
const DIRS = ["Calle 145 # 103B-90", "Carrera 110 # 152-30", "Calle 139 # 112-15", "Calle 132 # 104-20", "Carrera 104 # 147-10"];
async function cargarRuta(pc, cel){
  await pc.page.evaluate(l => { l.forEach((addr, i) => state.stops.push(mkStop({ addr, guia: "300000000000000" + (i + 1) }))); save(); render(); }, DIRS);
  await sincronizar(pc.page); await sincronizar(cel.page);
  await cel.page.waitForFunction(() => !optimizing);
  // Punto de partida igual en los dos (el celular ordena al recibir paradas nuevas; se iguala con un orden del PC)
  await pc.page.click("#list li.stop >> nth=0 >> button[data-act=down]");
  await sincronizar(pc.page); await sincronizar(cel.page);
  expect(await orden(cel.page)).toBe(await orden(pc.page));
}

test("ordenar en el computador queda igual en el celular (y al revés), con números, sin ida y vuelta", async ({ browser }) => {
  test.setTimeout(120000);
  const sb = crearSupabase();
  const pc = await equipo(browser, sb, "pc"), cel = await equipo(browser, sb, "cel");
  await cargarRuta(pc, cel);

  // 1) PC: ▲▼ → el celular queda igual y avisa
  await pc.page.click("#list li.stop >> nth=3 >> button[data-act=up]");
  const enPc = await orden(pc.page);
  expect(sb.db.ordenes.size).toBe(1);
  await sincronizar(pc.page);
  expect(sb.db.ordenes.get("u-camilo").data.donde).toBe("computador");
  expect(JSON.stringify(sb.db.ordenes.get("u-camilo").data)).not.toMatch(/Calle|Carrera/);   // solo ids y números
  await sincronizar(cel.page);
  expect(await orden(cel.page)).toBe(enPc);
  await expect(cel.page.locator("#toast")).toContainText("Ruta ordenada en tu computador");

  // 2) Celular: «Ordenar ruta» por direcciones → el PC queda igual
  await cel.page.evaluate(() => { state.ordenModo = "direcciones"; save(); });
  await cel.page.evaluate(() => optimize(true));
  await cel.page.waitForFunction(() => !optimizing);
  await sincronizar(cel.page);
  expect(sb.db.ordenes.get("u-camilo").data.donde).toBe("celular");
  await sincronizar(pc.page);
  expect(await orden(pc.page)).toBe(await orden(cel.page));

  // 3) Sin ida y vuelta: más sincronizaciones no cambian la fila ni el orden
  const at = sb.db.ordenes.get("u-camilo").updated_at, fijo = await orden(pc.page);
  for(let i = 0; i < 3; i++){ await sincronizar(pc.page); await sincronizar(cel.page); }
  expect(sb.db.ordenes.get("u-camilo").updated_at).toBe(at);
  expect(await orden(pc.page)).toBe(fijo); expect(await orden(cel.page)).toBe(fijo);

  // 4) Lo automático no se sube: llega un pedido nuevo al celular y se inserta solo
  await cel.page.evaluate(() => { state.stops.push(mkStop({ addr: "Calle 150 # 100-10", guia: "3000000000000009" })); save(); render(); optimize(true, { estable: true }); });
  await cel.page.waitForFunction(() => !optimizing);
  await sincronizar(cel.page);
  expect(sb.db.ordenes.get("u-camilo").updated_at).toBe(at);

  // 5) Ruta en curso: el PC entrega una, cambia un número; el celular queda con los mismos números
  await sincronizar(pc.page);
  await pc.page.click("#list li.stop >> nth=0 >> button[data-act=done]");
  await sincronizar(pc.page); await sincronizar(cel.page);
  await pc.page.evaluate(() => { const s = state.stops.filter(x => x.status !== "done")[3]; moverAPuesto(s, 2); ordenPropio(); save(); render(); });
  await sincronizar(pc.page); await sincronizar(cel.page);
  expect(await orden(cel.page)).toBe(await orden(pc.page));
  const nums = await cel.page.evaluate(() => state.stops.filter(s => s.status !== "done").map(s => s.num));
  expect(new Set(nums).size).toBe(nums.length);

  expect(pc.errs).toEqual([]); expect(cel.errs).toEqual([]);
  await pc.ctx.close(); await cel.ctx.close();
});

test("gana el último orden; no se mueve con «Orden manual» abierto; paradas que solo están aquí se quedan en su lugar", async ({ browser }) => {
  test.setTimeout(120000);
  const sb = crearSupabase();
  const pc = await equipo(browser, sb, "pc"), cel = await equipo(browser, sb, "cel");
  await cargarRuta(pc, cel);

  // Los dos ordenan sin sincronizar; el celular ordena después → gana el celular aunque el PC suba primero
  await pc.page.click("#list li.stop >> nth=4 >> button[data-act=up]");
  await cel.page.waitForTimeout(30);
  await cel.page.click("#list li.stop >> nth=1 >> button[data-act=down]");
  const enCel = await orden(cel.page);
  await sincronizar(pc.page);                 // sube el del PC
  await sincronizar(cel.page);                // el del celular es más nuevo: se sube
  expect(sb.db.ordenes.get("u-camilo").data.donde).toBe("celular");
  await sincronizar(pc.page);                 // el PC aplica el del celular
  expect(await orden(pc.page)).toBe(enCel);
  expect(await orden(cel.page)).toBe(enCel);

  // Con «Orden manual» abierto en el celular no se le mueve la lista; al terminar, se aplica
  await cel.page.click("#btnOrdMan");
  await pc.page.click("#list li.stop >> nth=2 >> button[data-act=up]");
  await sincronizar(pc.page); await sincronizar(cel.page);
  expect(await orden(cel.page)).toBe(enCel);
  await cel.page.evaluate(() => { tocando = null; renderOrdMan && renderOrdMan(); render(); });
  await sincronizar(cel.page);
  expect(await orden(cel.page)).toBe(await orden(pc.page));

  // Parada que solo está aquí: queda detrás de la que tenía antes
  const r = await cel.page.evaluate(() => {
    const pend = state.stops.filter(s => s.status !== "done"), y = mkStop({ addr: "Calle 160 # 100-10", guia: "3000000000000077" });
    state.stops.splice(state.stops.indexOf(pend[1]) + 1, 0, y);
    const ids = pend.map(s => s.id).reverse();   // llega un orden al revés, sin la parada nueva
    ordenAplicar({ ids, nums: {}, manual: true });
    const l = state.stops.filter(s => s.status !== "done").map(s => s.id);
    return { antes: pend[1].id, despues: l[l.indexOf(y.id) - 1], n: l.length };
  });
  expect(r.despues).toBe(r.antes); expect(r.n).toBe(6);
  expect(pc.errs).toEqual([]); expect(cel.errs).toEqual([]);
  await pc.ctx.close(); await cel.ctx.close();
});

test("sin la tabla ruta_orden todo sigue como antes y avisa; otra persona no ve el orden de Camilo", async ({ browser }) => {
  test.setTimeout(90000);
  const sb = crearSupabase(); sb.db.sinOrden = true;
  const pc = await equipo(browser, sb, "pc"), cel = await equipo(browser, sb, "cel");
  await pc.page.evaluate(l => { l.forEach((addr, i) => state.stops.push(mkStop({ addr, guia: "300000000000000" + (i + 1) }))); save(); render(); }, DIRS);
  await sincronizar(pc.page); await sincronizar(cel.page);
  expect(await cel.page.evaluate(() => state.stops.length)).toBe(5);   // las paradas sí se sincronizan
  await pc.page.click("#list li.stop >> nth=0 >> button[data-act=down]");
  await sincronizar(pc.page);
  expect(await pc.page.evaluate(() => sync.err || "")).toBe("");
  expect(await pc.page.evaluate(() => !!sync.ordFalta)).toBe(true);
  await pc.page.click("text=Más opciones"); await pc.page.click("#btnTeamCfg");
  await expect(pc.page.locator("#tmState")).toContainText("falta activar la tabla ruta_orden");
  await pc.page.keyboard.press("Escape");
  // Se corre el script: al reintentar, sube el orden pendiente
  sb.db.sinOrden = false;
  await pc.page.evaluate(() => { sync.ordFalta = 0; }); await cel.page.evaluate(() => { sync.ordFalta = 0; });   // pasó el minuto de espera
  await sincronizar(pc.page);
  expect(sb.db.ordenes.get("u-camilo")).toBeTruthy();
  await sincronizar(cel.page);
  expect(await orden(cel.page)).toBe(await orden(pc.page));
  // Andrea (otra persona) no recibe nada de Camilo
  const and = await browser.newContext({ ...devices["Pixel 7"] }); await sb.instalar(and);
  const ap = await and.newPage(); await entrar(ap, "Andrea");
  await ap.evaluate(() => { state.stops = []; state.seeded = true; save(); render(); });
  await ap.evaluate(async () => { const r = await connectTeam("andrea@equipo.co", "Clave-Andrea-1"); if(r) throw new Error(r); });
  await ap.evaluate(() => syncNow(true));
  expect(await ap.evaluate(() => state.stops.length)).toBe(0);
  expect(await ap.evaluate(async () => (await sb("ruta_orden?select=data")).length)).toBe(0);
  expect(pc.errs).toEqual([]); expect(cel.errs).toEqual([]);
  await pc.ctx.close(); await cel.ctx.close(); await and.close();
});

test("v3.15: «Enviar mi orden» y «Traer el orden» en Equipo, estado visible, tableta y espera del recálculo", async ({ browser }) => {
  test.setTimeout(120000);
  const sb = crearSupabase();
  const pc = await equipo(browser, sb, "pc"), cel = await equipo(browser, sb, "cel");
  await cargarRuta(pc, cel);
  expect(await pc.page.evaluate(() => ORD_DONDE)).toBe("computador");
  expect(await cel.page.evaluate(() => ORD_DONDE)).toBe("celular");
  expect(await pc.page.evaluate(() => { const ua = "Mozilla/5.0 (Linux; Android 14; SM-X210) AppleWebKit/537.36 Chrome/124 Safari/537.36"; return /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)); })).toBe(true);

  // El celular cambia su orden a mano SIN que se envíe (como si se hubiera desordenado); el PC envía el suyo a la fuerza
  await cel.page.evaluate(() => { const p = state.stops.filter(s => s.status !== "done"); recomponer(p.reverse()); numerar(); save(); render(); });
  await pc.page.click("text=Más opciones"); await pc.page.click("#btnTeamCfg");
  await pc.page.click("#tmOrdEnviar");
  await expect(pc.page.locator("#toast")).toContainText("Orden enviado");
  await expect(pc.page.locator("#tmState")).toContainText("enviado desde aquí");
  expect(sb.db.ordenes.get("u-camilo").data.donde).toBe("computador");
  // El celular lo trae ya con el botón, aunque esté recalculando (espera a que termine)
  await cel.page.evaluate(() => { let fin; optimizing = new Promise(r => { fin = r; }); setTimeout(() => { optimizing = null; fin(); }, 1500); });
  await cel.page.click("text=Más opciones"); await cel.page.click("#btnTeamCfg");
  await cel.page.click("#tmOrdTraer");
  await expect(cel.page.locator("#toast")).toContainText("Orden de tu computador aplicado");
  expect(await orden(cel.page)).toBe(await orden(pc.page));
  await expect(cel.page.locator("#tmState")).toContainText("recibido de tu computador");
  // Traer otra vez: ya es el mismo
  await cel.page.click("#tmOrdTraer");
  await expect(cel.page.locator("#toast")).toContainText("Ya tenías el mismo orden");
  // En el PC, «Traer» dice que el último es el suyo
  await pc.page.click("#tmOrdTraer");
  await expect(pc.page.locator("#toast")).toContainText("es el de este equipo");

  // Automático: mientras el celular recalcula, lo que llega se aplica al terminar (no se pierde)
  await pc.page.keyboard.press("Escape");
  await pc.page.click("#list li.stop >> nth=2 >> button[data-act=up]");
  await sincronizar(pc.page);
  await cel.page.evaluate(() => { let fin; optimizing = new Promise(r => { fin = r; }); setTimeout(() => { optimizing = null; fin(); }, 2000); });
  await sincronizar(cel.page);
  expect(await orden(cel.page)).toBe(await orden(pc.page));
  expect(pc.errs).toEqual([]); expect(cel.errs).toEqual([]);
  await pc.ctx.close(); await cel.ctx.close();
});
