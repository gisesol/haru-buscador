import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transformar, armarResumen, revisarCaidas, armarColumnas, desarmarColumnas, PREFIJO_IMAGEN } from '../src/transformar.js';
import { tipoYugioh } from '../src/juegos.js';

const prod = (n, extra = {}) => ({
  id: `gid://shopify/Product/${n}`, handle: `carta-${n}`, title: `Carta ${n}`,
  productType: 'YuGiOh Single', createdAt: '2025-01-02T00:00:00Z',
  onlineStoreUrl: `https://harutcg.com/products/carta-${n}`,
  featuredMedia: { preview: { image: { url: `${PREFIJO_IMAGEN}${n}.jpg?v=1` } } },
  expansion: { value: 'Legendary Duelists' }, rareza: { value: 'Rare' },
  tipo: { value: 'Monster Card' }, arquetipo: { value: 'Cyberdark' }, goat: { value: 'false' },
  ...extra,
});
const vari = (n, extra = {}) => ({ id: `gid://shopify/ProductVariant/${n}0`, price: '1199.00', availableForSale: true, __parentId: `gid://shopify/Product/${n}`, ...extra });

test('carta de Yu-Gi-Oh con todos sus datos', () => {
  const { juegos } = transformar([prod(1), vari(1)], { vendidos: new Map([['yugioh', new Map([[1, 7]])]]) });
  const g = juegos.yugioh;
  assert.equal(g.cartas.length, 1);
  const [id, handle, titulo, img, precio, disp, exp, rar, tipo, arq, goat, , vend, variante] = g.cartas[0];
  assert.deepEqual([id, handle, titulo, img, precio, disp, vend, variante], [1, 'carta-1', 'Carta 1', '1.jpg', 1199, 1, 7, 10]);
  assert.equal(g.tablas.expansion[exp], 'Legendary Duelists');
  assert.equal(g.tablas.rareza[rar], 'Rare');
  assert.equal(g.tablas.tipo[tipo], 'Monstruo');
  assert.equal(g.tablas.arquetipo[arq], 'Cyberdark');
  assert.equal(goat, 0);
});

test('carta sin arquetipo igual aparece', () => {
  const { juegos } = transformar([prod(2, { arquetipo: null }), vari(2)]);
  assert.equal(juegos.yugioh.cartas[0][9], -1);
});

test('One Piece usa el tipo tal cual y no lleva arquetipo ni GOAT', () => {
  const p = prod(3, { productType: 'One Piece Card Game Single', tipo: { value: 'Leader' }, arquetipo: { value: 'X' }, goat: { value: 'true' } });
  const { juegos } = transformar([p, vari(3)]);
  const c = juegos.onepiece.cartas[0];
  assert.equal(juegos.onepiece.tablas.tipo[c[8]], 'Leader');
  assert.equal(c[9], -1);
  assert.equal(c[10], 0);
});

test('sellados, no publicadas y sin variante quedan afuera', () => {
  const { juegos, avisos } = transformar([
    prod(4, { productType: 'YuGiOh Sealed' }), vari(4),
    prod(5, { onlineStoreUrl: null }), vari(5),
    prod(6),
  ]);
  assert.equal(juegos.yugioh.cartas.length, 0);
  assert.equal(avisos.length, 1);
});

test('agotada y sin posición en más vendidos', () => {
  const { juegos } = transformar([prod(7), vari(7, { availableForSale: false })]);
  assert.equal(juegos.yugioh.cartas[0][5], 0);
  assert.equal(juegos.yugioh.cartas[0][12], 999999);
});

test('grupos de tipo de Yu-Gi-Oh', () => {
  assert.equal(tipoYugioh('Spell Card'), 'Mágica');
  assert.equal(tipoYugioh('Trap Card'), 'Trampa');
  assert.equal(tipoYugioh('Synchro Monster'), 'Sincro');
  assert.equal(tipoYugioh('XYZ Monster'), 'Xyz');
  assert.equal(tipoYugioh('Link Monster'), 'Link');
  assert.equal(tipoYugioh('Pendulum Effect Monster'), 'Péndulo');
  assert.equal(tipoYugioh('Fusion Monster'), 'Fusión');
  assert.equal(tipoYugioh('Ritual Monster'), 'Monstruo');
  assert.equal(tipoYugioh('Skill'), 'Skill');
  assert.equal(tipoYugioh('Token'), 'Token');
  assert.equal(tipoYugioh(null), null);
});

test('protección contra caídas bruscas', () => {
  const r = (n) => ({ juegos: [{ id: 'yugioh', nombre: 'Yu-Gi-Oh!', cartas: n }] });
  assert.deepEqual(revisarCaidas(r(13000), r(13741)), []);
  assert.equal(revisarCaidas(r(6000), r(13741)).length, 1);
  assert.deepEqual(revisarCaidas(r(10), null), []);
});

test('resumen cuenta cartas y disponibles', () => {
  const { juegos } = transformar([prod(8), vari(8), prod(9), vari(9, { availableForSale: false })]);
  const y = armarResumen(juegos, 'x').juegos.find((g) => g.id === 'yugioh');
  assert.deepEqual([y.cartas, y.disponibles], [2, 1]);
});

test('el formato por columnas vuelve a dar las mismas cartas, ordenadas por id', () => {
  const { juegos } = transformar([prod(30), vari(30), prod(12), vari(12), prod(21), vari(21, { availableForSale: false })]);
  const a = armarColumnas(juegos.yugioh);
  assert.deepEqual(a.columnas.id, [12, 9, 9]);
  assert.deepEqual(desarmarColumnas(JSON.parse(JSON.stringify(a))), juegos.yugioh.cartas);
});
