/* Lector de tablas (Excel .xlsx, .ods, CSV, TXT) común a Ruta y Bodega (v3.12).
   Se movió sin cambios desde bodega/js/12-importar.js para que la Ruta pueda subir su ruta reorganizada en Excel.
   - .xlsx/.ods son ZIP: se leen con DecompressionStream («deflate-raw»), que ya trae el navegador (sin librerías).
   - .xls (Excel 97-2003) es binario: hay que guardarlo como .xlsx. Un .exe es un programa: nunca se abre.
   Resultado: lista de filas; cada fila, lista de textos. Scripts clásicos: estos nombres son globales en las dos pantallas. */
"use strict";
/* ============ Lectores de archivos → tabla (lista de filas, cada fila lista de textos) ============ */
// ZIP mínimo (xlsx/ods): directorio central → archivos; «stored» (0) o «deflate» (8).
async function leerZip(buf){
  const dv = new DataView(buf), u8 = new Uint8Array(buf), dec = new TextDecoder();
  let fin = -1;
  for(let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) if(dv.getUint32(i, true) === 0x06054b50){ fin = i; break; }
  if(fin < 0) throw new Error("no es un archivo .xlsx/.ods válido");
  const n = dv.getUint16(fin + 10, true); let p = dv.getUint32(fin + 16, true);
  const archivos = new Map();
  for(let k = 0; k < n; k++){
    if(dv.getUint32(p, true) !== 0x02014b50) break;
    const metodo = dv.getUint16(p + 10, true), tam = dv.getUint32(p + 20, true);
    const ln = dv.getUint16(p + 28, true), le = dv.getUint16(p + 30, true), lc = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const nombre = dec.decode(u8.subarray(p + 46, p + 46 + ln));
    archivos.set(nombre, {metodo, tam, off});
    p += 46 + ln + le + lc;
  }
  return async nombre => {
    const a = archivos.get(nombre); if(!a) return null;
    const ini = a.off + 30 + dv.getUint16(a.off + 26, true) + dv.getUint16(a.off + 28, true);
    const datos = u8.subarray(ini, ini + a.tam);
    if(a.metodo === 0) return dec.decode(datos);
    if(a.metodo !== 8) throw new Error("compresión no soportada");
    if(!("DecompressionStream" in window)) throw new Error("este navegador no abre Excel: guárdalo como CSV");
    const s = new Blob([datos]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return await new Response(s).text();
  };
}
const xmlDoc = t => new DOMParser().parseFromString(t, "application/xml");
const colNum = ref => { let n = 0; for(const ch of ref.replace(/\d+/g, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
async function tablaXlsx(buf){
  const leer = await leerZip(buf);
  const wb = xmlDoc(await leer("xl/workbook.xml") || ""), rels = xmlDoc(await leer("xl/_rels/workbook.xml.rels") || "<r/>");
  const hoja = wb.getElementsByTagName("sheet")[0]; if(!hoja) throw new Error("el Excel no tiene hojas");
  const rid = hoja.getAttribute("r:id") || hoja.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
  const rel = [...rels.getElementsByTagName("Relationship")].find(r => r.getAttribute("Id") === rid);
  let ruta = rel ? rel.getAttribute("Target") : "worksheets/sheet1.xml";
  ruta = ruta.startsWith("/") ? ruta.slice(1) : "xl/" + ruta.replace(/^\.\//, "");
  const ss = xmlDoc(await leer("xl/sharedStrings.xml") || "<sst/>");
  const compartidos = [...ss.getElementsByTagName("si")].map(si => [...si.getElementsByTagName("t")].map(t => t.textContent).join(""));
  const sh = xmlDoc(await leer(ruta) || await leer("xl/worksheets/sheet1.xml") || "");
  return [...sh.getElementsByTagName("row")].map(row => {
    const fila = [];
    for(const c of row.getElementsByTagName("c")){
      const t = c.getAttribute("t"), v = c.getElementsByTagName("v")[0];
      let val = "";
      if(t === "s") val = compartidos[+(v && v.textContent)] ?? "";
      else if(t === "inlineStr") val = [...c.getElementsByTagName("t")].map(x => x.textContent).join("");
      else val = v ? v.textContent : "";
      fila[colNum(c.getAttribute("r") || "")] = String(val).trim();
    }
    return Array.from(fila, x => x ?? "");
  });
}
async function tablaOds(buf){
  const leer = await leerZip(buf);
  const doc = xmlDoc(await leer("content.xml") || ""), NS = "urn:oasis:names:tc:opendocument:xmlns:table:1.0";
  const tabla = doc.getElementsByTagNameNS(NS, "table")[0]; if(!tabla) throw new Error("el archivo no tiene hojas");
  const filas = [];
  for(const row of tabla.getElementsByTagNameNS(NS, "table-row")){
    const fila = [];
    for(const c of row.getElementsByTagNameNS(NS, "table-cell")){
      const rep = Math.min(+(c.getAttributeNS(NS, "number-columns-repeated") || 1), 50);
      const txt = [...c.getElementsByTagNameNS("urn:oasis:names:tc:opendocument:xmlns:text:1.0", "p")].map(p => p.textContent).join(" ").trim();
      for(let i = 0; i < rep; i++) fila.push(txt);
    }
    while(fila.length && !fila[fila.length - 1]) fila.pop();
    const rep = Math.min(+(row.getAttributeNS(NS, "number-rows-repeated") || 1), 5);
    if(fila.length) for(let i = 0; i < rep; i++) filas.push(fila);
  }
  return filas;
}
// CSV / TXT: UTF-8 o, si trae caracteres inválidos, Windows-1252 (CSV de Excel en Windows en español).
function textoDe(buf){
  let t = new TextDecoder("utf-8").decode(buf);
  if(t.includes("�")) t = new TextDecoder("windows-1252").decode(buf);
  return t.replace(/^﻿/, "");
}
function tablaCsv(texto){
  const linea1 = texto.split(/\r?\n/).find(l => l.trim()) || "";
  const sep = [";", ",", "\t", "|"].map(s => [s, linea1.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const filas = []; let fila = [], campo = "", comillas = false;
  for(let i = 0; i < texto.length; i++){
    const ch = texto[i];
    if(comillas){ if(ch === '"'){ if(texto[i + 1] === '"'){ campo += '"'; i++; } else comillas = false; } else campo += ch; }
    else if(ch === '"') comillas = true;
    else if(ch === sep){ fila.push(campo.trim()); campo = ""; }
    else if(ch === "\n" || ch === "\r"){ if(ch === "\r" && texto[i + 1] === "\n") i++; fila.push(campo.trim()); campo = ""; if(fila.some(x => x)) filas.push(fila); fila = []; }
    else campo += ch;
  }
  fila.push(campo.trim()); if(fila.some(x => x)) filas.push(fila);
  return filas;
}
const TIPOS_ARCHIVO = "XLSX (Excel), ODS, CSV o TXT";
async function leerTabla(archivo){
  const nombre = (archivo.name || "").toLowerCase(), ext = nombre.split(".").pop();
  if(archivo.size > 15e6) throw new Error("el archivo pesa más de 15 MB");
  const buf = await archivo.arrayBuffer(), u8 = new Uint8Array(buf.slice(0, 8));
  const esZip = u8[0] === 0x50 && u8[1] === 0x4b, esOle = u8[0] === 0xd0 && u8[1] === 0xcf;
  if(u8[0] === 0x4d && u8[1] === 0x5a) throw new Error("es un programa (.exe), no un listado. Descarga el listado en Excel o CSV");
  if(esOle || ext === "xls") throw new Error("es un Excel antiguo (.xls). Ábrelo y guárdalo como «Libro de Excel (.xlsx)» o como CSV");
  if(ext === "pdf" || (u8[0] === 0x25 && u8[1] === 0x50)) throw new Error("es un PDF: no trae la tabla como datos. Descarga el listado en Excel o CSV");
  if(esZip){
    const leer = await leerZip(buf);
    if(await leer("xl/workbook.xml")) return tablaXlsx(buf);
    if(await leer("content.xml")) return tablaOds(buf);
    throw new Error("el archivo comprimido no es un Excel ni una hoja ODS");
  }
  return tablaCsv(textoDe(buf));
}
