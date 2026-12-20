// Juegos del buscador: tipo de producto en Shopify y colección que da el orden de «más vendidos».
export const JUEGOS = [
  { id: 'yugioh', nombre: 'Yu-Gi-Oh!', tipo: 'YuGiOh Single', coleccion: 'yu-gi-oh-singles', extras: true },
  { id: 'onepiece', nombre: 'One Piece', tipo: 'One Piece Card Game Single', coleccion: 'one-piece-card-game' },
  { id: 'dragonball', nombre: 'Dragon Ball FW', tipo: 'Dragon Ball Super: Fusion World Single', coleccion: 'dragon-ball-super-fusion-world' },
  { id: 'riftbound', nombre: 'Riftbound', tipo: 'Riftbound: League of Legends Trading Card Game Single', coleccion: 'league-of-legends-singles-riftbound' },
  { id: 'lorcana', nombre: 'Lorcana', tipo: 'Disney Lorcana Single', coleccion: 'disney-lorcana-singles' },
];

export const juegoPorTipo = new Map(JUEGOS.map((j) => [j.tipo, j]));

// Yu-Gi-Oh: agrupa los valores de custom.tipo_de_carta en las 8 opciones del boceto, más Skill y Token.
const GRUPOS_YGO = [
  [/pendulum/i, 'Péndulo'],
  [/\blink\b/i, 'Link'],
  [/\bxyz\b/i, 'Xyz'],
  [/synchro/i, 'Sincro'],
  [/fusion/i, 'Fusión'],
  [/spell/i, 'Mágica'],
  [/trap/i, 'Trampa'],
  [/monster/i, 'Monstruo'],
  [/^skill$/i, 'Skill'],
  [/^token$/i, 'Token'],
];

export function tipoYugioh(valor) {
  if (!valor) return null;
  for (const [rx, grupo] of GRUPOS_YGO) if (rx.test(valor)) return grupo;
  return null; // desconocido: se informa y la carta queda sin tipo
}
