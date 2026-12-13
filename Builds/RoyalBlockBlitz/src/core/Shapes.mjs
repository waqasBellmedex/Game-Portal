/**
 * Polyomino block shapes & deterministic weighted tray generator (`RoyalBlockBlitz.Core`).
 */

export const BOARD_SIZE = 8;

export const SYMBOLS = ["A", "K", "Q"];

export const TILE_COLORS = ["gold", "emerald", "crimson"];

export const SHAPES = [
  { id: "dot1", cells: [[0, 0]], weight: 4 },
  { id: "h2", cells: [[0, 0], [0, 1]], weight: 8 },
  { id: "v2", cells: [[0, 0], [1, 0]], weight: 8 },
  { id: "h3", cells: [[0, 0], [0, 1], [0, 2]], weight: 8 },
  { id: "v3", cells: [[0, 0], [1, 0], [2, 0]], weight: 8 },
  { id: "h4", cells: [[0, 0], [0, 1], [0, 2], [0, 3]], weight: 6 },
  { id: "v4", cells: [[0, 0], [1, 0], [2, 0], [3, 0]], weight: 6 },
  { id: "sq2", cells: [[0, 0], [0, 1], [1, 0], [1, 1]], weight: 9 },
  { id: "sq3", cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]], weight: 3 },
  { id: "l3_a", cells: [[0, 0], [1, 0], [1, 1]], weight: 7 },
  { id: "l3_b", cells: [[0, 0], [0, 1], [1, 0]], weight: 7 },
  { id: "l4_a", cells: [[0, 0], [1, 0], [2, 0], [2, 1]], weight: 6 },
  { id: "l4_b", cells: [[0, 0], [0, 1], [0, 2], [1, 0]], weight: 6 },
  { id: "t4", cells: [[0, 0], [0, 1], [0, 2], [1, 1]], weight: 6 },
  { id: "z4", cells: [[0, 0], [0, 1], [1, 1], [1, 2]], weight: 5 },
  { id: "rect23", cells: [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1]], weight: 4 },
];

export const BOMB_SHAPE = {
  id: "bomb_3x3",
  isBomb: true,
  cells: [[0, 0]],
};

export function createPieceFromShape(shape, { goalsLeft, rng = Math.random, forceBomb = false, embedBomb = false } = {}) {
  if (forceBomb || shape.isBomb) {
    return {
      uid: `p_${Math.floor(rng() * 1e9)}`,
      shapeId: BOMB_SHAPE.id,
      isBomb: true,
      cells: [[0, 0]],
      tiles: [{ r: 0, c: 0, color: "obsidian", symbol: "BOMB", isBombTile: true }],
      width: 1,
      height: 1,
    };
  }

  const needed = SYMBOLS.filter((s) => (goalsLeft?.[s] ?? 1) > 0);
  const symbolPool = needed.length > 0 ? needed : SYMBOLS;
  const color = TILE_COLORS[Math.floor(rng() * TILE_COLORS.length)];
  const symIdx = Math.floor(rng() * shape.cells.length);
  const hasSymbol = rng() < 0.85;
  const bombIdx =
    embedBomb && shape.cells.length >= 2
      ? (symIdx + 1) % shape.cells.length
      : -1;

  let maxR = 0;
  let maxC = 0;
  const tiles = shape.cells.map(([r, c], i) => {
    if (r > maxR) maxR = r;
    if (c > maxC) maxC = c;
    if (i === bombIdx) {
      return { r, c, color: "obsidian", symbol: "BOMB", isBombTile: true };
    }
    const sym =
      hasSymbol && i === symIdx
        ? symbolPool[Math.floor(rng() * symbolPool.length)]
        : null;
    return { r, c, color, symbol: sym, isBombTile: false };
  });

  return {
    uid: `p_${Math.floor(rng() * 1e9)}`,
    shapeId: shape.id,
    isBomb: false,
    cells: shape.cells,
    tiles,
    width: maxC + 1,
    height: maxR + 1,
  };
}

export function pickWeightedShape(rng = Math.random) {
  const total = SHAPES.reduce((acc, s) => acc + s.weight, 0);
  let roll = rng() * total;
  for (const s of SHAPES) {
    roll -= s.weight;
    if (roll <= 0) return s;
  }
  return SHAPES[0];
}
