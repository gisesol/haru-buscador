// Genera la lista de singles: un archivo por juego + resumen.json en la carpeta de salida.
// Uso: SHOPIFY_CLIENT_ID=... SHOPIFY_CLIENT_SECRET=... node src/generar.js [carpeta] [resumen-anterior.json o URL]
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { JUEGOS } from './juegos.js';
import { pedirToken, leerProductos, ordenMasVendidos } from './shopify.js';
import { transformar, armarResumen, revisarCaidas, armarColumnas } from './transformar.js';

const tipos = JUEGOS.map((j) => `product_type:'${j.tipo}'`).join(' OR ');
export const FILTRO = `status:active AND (${tipos})`;
export const CAMPOS_PRODUCTO = `id handle title productType createdAt onlineStoreUrl
  featuredMedia { preview { image { url } } }
  expansion: metafield(namespace: "tcg", key: "expansion") { value }
  rareza: metafield(namespace: "tcg", key: "rarity") { value }
  tipo: metafield(namespace: "custom", key: "tipo_de_carta") { value }
  arquetipo: metafield(namespace: "custom", key: "arquetipo") { value }
  goat: metafield(namespace: "custom", key: "formato_goat") { value }`;

async function leerAnterior(origen) {
  if (!origen) return null;
  try {
    if (/^https?:/.test(origen)) {
      const r = await fetch(origen);
      return r.ok ? await r.json() : null;
    }
    return JSON.parse(await readFile(origen, 'utf8'));
  } catch { return null; }
}

async function main() {
  const carpeta = process.argv[2] || 'salida';
  const anterior = await leerAnterior(process.argv[3]);
  const log = (m) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`);

  const token = await pedirToken(process.env.SHOPIFY_CLIENT_ID, process.env.SHOPIFY_CLIENT_SECRET);
  log('token pedido (solo lectura)');
  const lineas = await leerProductos(token, FILTRO, CAMPOS_PRODUCTO, { avisar: log });
  log(`productos leídos: ${lineas.length} líneas`);

  const vendidos = new Map();
  for (const j of JUEGOS) {
    vendidos.set(j.id, await ordenMasVendidos(token, j.coleccion));
    log(`más vendidos ${j.nombre}: ${vendidos.get(j.id).size}`);
  }

  const generado = new Date().toISOString();
  const { juegos, avisos } = transformar(lineas, { vendidos, generado });
  const resumen = armarResumen(juegos, generado);
  for (const a of avisos.slice(0, 20)) log(`aviso: ${a}`);
  if (avisos.length > 20) log(`aviso: y ${avisos.length - 20} más`);

  const problemas = revisarCaidas(resumen, anterior);
  if (problemas.length && process.env.FORZAR === 'true') {
    log(`se publica igual (forzado): ${problemas.join('; ')}`);
  } else if (problemas.length) {
    console.error(`NO SE PUBLICA: bajaron mucho las cartas → ${problemas.join('; ')}. Si fue a propósito, correr la tarea a mano con «forzar».`);
    process.exit(2);
  }

  await mkdir(carpeta, { recursive: true });
  for (const g of Object.values(juegos)) {
    const texto = JSON.stringify(armarColumnas(g));
    await writeFile(join(carpeta, `${g.juego}.json`), texto);
    log(`${g.nombre}: ${g.cartas.length} cartas, ${(texto.length / 1024).toFixed(0)} KB, comprimido ${(gzipSync(texto).length / 1024).toFixed(0)} KB`);
  }
  await writeFile(join(carpeta, 'resumen.json'), JSON.stringify(resumen, null, 1));
  log('listo');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
