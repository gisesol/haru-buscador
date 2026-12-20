// Convierte las líneas JSONL de la consulta masiva en un archivo compacto por juego.
import { JUEGOS, juegoPorTipo, tipoYugioh } from './juegos.js';

export const PREFIJO_IMAGEN = 'https://cdn.shopify.com/s/files/1/0797/1219/0699/files/';
export const CAMPOS = ['id', 'handle', 'titulo', 'imagen', 'precio', 'disponible', 'expansion', 'rareza', 'tipo', 'arquetipo', 'goat', 'alta', 'vendidos', 'variante'];

const numId = (gid) => Number(String(gid).split('/').pop());
const DIA = 86400000;

function imagenCorta(url) {
  if (!url) return '';
  const sinVersion = url.split('?')[0];
  return sinVersion.startsWith(PREFIJO_IMAGEN) ? sinVersion.slice(PREFIJO_IMAGEN.length) : sinVersion;
}

class Tabla {
  constructor() { this.valores = []; this.indice = new Map(); }
  id(valor) {
    if (valor == null || valor === '') return -1;
    if (!this.indice.has(valor)) { this.indice.set(valor, this.valores.length); this.valores.push(valor); }
    return this.indice.get(valor);
  }
}

// lineas: objetos ya parseados (productos y variantes con __parentId).
// vendidos: Map juegoId -> Map productoId(num) -> posición.
export function transformar(lineas, { vendidos = new Map(), generado = new Date().toISOString() } = {}) {
  const productos = new Map();
  const avisos = [];
  for (const l of lineas) {
    if (l.__parentId) {
      const p = productos.get(l.__parentId);
      if (p && !p.variante) p.variante = l;
    } else if (l.id) {
      productos.set(l.id, { ...l, variante: null });
    }
  }

  const salida = {};
  for (const j of JUEGOS) {
    salida[j.id] = {
      juego: j.id, nombre: j.nombre, generado, campos: CAMPOS,
      tablas: { expansion: new Tabla(), rareza: new Tabla(), tipo: new Tabla(), arquetipo: new Tabla() },
      cartas: [],
    };
  }

  for (const p of productos.values()) {
    const j = juegoPorTipo.get(p.productType);
    if (!j) continue;
    if (!p.onlineStoreUrl) continue; // no publicada en la tienda online
    if (!p.variante) { avisos.push(`sin variante: ${p.title}`); continue; }
    const out = salida[j.id];
    const t = out.tablas;
    const tipoBruto = p.tipo?.value ?? null;
    let tipo = tipoBruto;
    if (j.id === 'yugioh') {
      tipo = tipoYugioh(tipoBruto);
      if (tipoBruto && !tipo) avisos.push(`tipo Yu-Gi-Oh desconocido «${tipoBruto}»: ${p.title}`);
    }
    const id = numId(p.id);
    const pos = vendidos.get(j.id)?.get(id);
    out.cartas.push([
      id,
      p.handle,
      p.title,
      imagenCorta(p.featuredMedia?.preview?.image?.url),
      Number(p.variante.price),
      p.variante.availableForSale ? 1 : 0,
      t.expansion.id(p.expansion?.value),
      t.rareza.id(p.rareza?.value),
      t.tipo.id(tipo),
      j.extras ? t.arquetipo.id(p.arquetipo?.value) : -1,
      j.extras ? (p.goat?.value === 'true' ? 1 : 0) : 0,
      Math.floor(Date.parse(p.createdAt) / DIA),
      pos ?? 999999,
      numId(p.variante.id),
    ]);
  }

  for (const out of Object.values(salida)) {
    out.tablas = Object.fromEntries(Object.entries(out.tablas).map(([k, v]) => [k, v.valores]));
    out.cartas.sort((a, b) => a[0] - b[0]);
  }
  return { juegos: salida, avisos };
}

// Formato de publicación: una lista por campo (comprime mucho mejor) y los ids como diferencias
// con el anterior. desarmarColumnas() hace el camino inverso y lo usa también el buscador.
export const CAMPOS_DELTA = ['id', 'variante'];

export function armarColumnas(g) {
  const columnas = {};
  CAMPOS.forEach((campo, k) => {
    const valores = g.cartas.map((c) => c[k]);
    columnas[campo] = CAMPOS_DELTA.includes(campo) ? valores.map((v, i) => (i ? v - valores[i - 1] : v)) : valores;
  });
  return { version: 1, juego: g.juego, nombre: g.nombre, generado: g.generado, tablas: g.tablas, delta: CAMPOS_DELTA, total: g.cartas.length, columnas };
}

export function desarmarColumnas(a) {
  const cols = { ...a.columnas };
  for (const campo of a.delta) {
    let acc = 0;
    cols[campo] = cols[campo].map((d) => (acc += d));
  }
  return Array.from({ length: a.total }, (_, i) => CAMPOS.map((c) => cols[c][i]));
}

export function armarResumen(juegos, generado) {
  return {
    generado,
    prefijoImagen: PREFIJO_IMAGEN,
    juegos: Object.values(juegos).map((g) => ({
      id: g.juego, nombre: g.nombre, archivo: `${g.juego}.json`,
      cartas: g.cartas.length,
      disponibles: g.cartas.filter((c) => c[5] === 1).length,
    })),
  };
}

// No publicar si algún juego bajó a menos de la mitad de cartas que la vez anterior.
export function revisarCaidas(resumenNuevo, resumenAnterior) {
  if (!resumenAnterior?.juegos) return [];
  const antes = new Map(resumenAnterior.juegos.map((g) => [g.id, g.cartas]));
  const problemas = [];
  for (const g of resumenNuevo.juegos) {
    const a = antes.get(g.id);
    if (a && g.cartas < a / 2) problemas.push(`${g.nombre}: ${a} → ${g.cartas} cartas`);
  }
  return problemas;
}
