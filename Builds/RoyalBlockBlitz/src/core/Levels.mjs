/**
 * Level definitions (`LVL 1..12` + endless loop) with starter patterns & A/K/Q targets.
 */
import { BOARD_SIZE, SYMBOLS, TILE_COLORS } from "./Shapes.mjs";

const LEVEL_TEMPLATES = [
  { id: 1, name: "Royal Gate", goals: { A: 8, K: 8, Q: 8 }, starterBombs: 1, pattern: "cross" },
  { id: 2, name: "Emerald Vault", goals: { A: 12, K: 10, Q: 10 }, starterBombs: 1, pattern: "corners" },
  { id: 3, name: "Crown Bastion", goals: { A: 14, K: 14, Q: 12 }, starterBombs: 1, pattern: "checker" },
  { id: 4, name: "Crimson Court", goals: { A: 16, K: 15, Q: 15 }, starterBombs: 1, pattern: "pillars" },
  { id: 5, name: "Obsidian Keep", goals: { A: 18, K: 18, Q: 18 }, starterBombs: 2, pattern: "diamond" },
  { id: 6, name: "Imperial Siege", goals: { A: 22, K: 20, Q: 20 }, starterBombs: 2, pattern: "zig" },
];

export function getLevelDef(levelNum) {
  const idx = ((Math.max(1, levelNum) - 1) % LEVEL_TEMPLATES.length);
  const loopBonus = Math.floor((Math.max(1, levelNum) - 1) / LEVEL_TEMPLATES.length) * 6;
  const t = LEVEL_TEMPLATES[idx];
  return {
    level: Math.max(1, levelNum),
    name: loopBonus > 0 ? `${t.name} +${loopBonus}` : t.name,
    goals: {
      A: t.goals.A + loopBonus,
      K: t.goals.K + loopBonus,
      Q: t.goals.Q + loopBonus,
    },
    starterBombs: t.starterBombs,
    pattern: t.pattern,
  };
}

export function buildStarterBoard(pattern) {
  const grid = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(null));
  const coords = [];

  if (pattern === "cross") {
    for (let i = 1; i <= 6; i++) {
      coords.push([i, 3], [i, 4]);
    }
    coords.push([4, 1], [4, 2], [4, 5], [4, 6]);
  } else if (pattern === "corners") {
    for (const [r, c] of [[1,1],[1,2],[2,1],[1,5],[1,6],[2,6],[5,1],[6,1],[6,2],[5,6],[6,5],[6,6]]) {
      coords.push([r, c]);
    }
  } else if (pattern === "checker") {
    for (let r = 2; r <= 5; r++) {
      for (let c = 2; c <= 5; c++) {
        if ((r + c) % 2 === 0) coords.push([r, c]);
      }
    }
  } else if (pattern === "pillars") {
    for (let r = 1; r <= 6; r++) {
      if (r !== 3) coords.push([r, 1], [r, 6]);
    }
    coords.push([3, 3], [3, 4], [4, 3], [4, 4]);
  } else if (pattern === "diamond") {
    for (const [r, c] of [[1,3],[1,4],[2,2],[2,5],[3,1],[3,6],[4,1],[4,6],[5,2],[5,5],[6,3],[6,4]]) {
      coords.push([r, c]);
    }
  } else {
    for (let i = 1; i <= 6; i++) {
      coords.push([i, i], [i, 7 - i]);
    }
  }

  coords.forEach(([r, c], idx) => {
    const color = TILE_COLORS[idx % TILE_COLORS.length];
    const symbol = idx % 2 === 0 ? SYMBOLS[(idx / 2) % SYMBOLS.length] : null;
    grid[r][c] = { color, symbol, isBombTile: false };
  });

  // Place 1 pre-seeded Bomb tile on the board for exciting early combos
  grid[4][4] = { color: "obsidian", symbol: "BOMB", isBombTile: true };
  return grid;
}
