import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BoardEngine } from "../src/core/BoardEngine.mjs";
import { BOARD_SIZE, createPieceFromShape, SHAPES } from "../src/core/Shapes.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("Pure Core Decoupling: zero DOM/browser/Three refs in Core", () => {
  const coreRoot = path.resolve(__dirname, "../src/core");
  for (const name of fs.readdirSync(coreRoot)) {
    const clean = fs
      .readFileSync(path.join(coreRoot, name), "utf8")
      .replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
    assert.equal(/\b(window|document|three)\b/i.test(clean), false, `${name} must stay pure`);
  }
});

test("Row & Column Line Clear collects A/K/Q goals and triggers Victory at 0/0/0", () => {
  const eng = new BoardEngine({ rng: () => 0.25 });
  eng.startLevel(1);
  eng.grid = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(null));
  eng.goals = { A: 2, K: 1, Q: 0 };

  // Fill row 0 columns 0..6, leaving (0,7) empty
  for (let c = 0; c < 7; c++) {
    eng.grid[0][c] = { color: "gold", symbol: c === 0 ? "A" : c === 1 ? "K" : null, isBombTile: false };
  }
  const dot = createPieceFromShape(SHAPES[0], { rng: () => 0 });
  dot.tiles[0].symbol = "A";
  eng.tray[0] = dot;

  const res = eng.placePiece(0, 0, 7);
  assert.equal(res.ok, true);
  assert.deepEqual(res.clearedRows, [0]);
  assert.equal(eng.goals.A, 0);
  assert.equal(eng.goals.K, 0);
  assert.equal(eng.status, "victory");
});

test("3x3 Candy-Crush Bomb clears occupied blocks & collects trapped A/K/Q symbols", () => {
  const eng = new BoardEngine({ rng: () => 0.3 });
  eng.startLevel(1);
  eng.grid = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(null));
  eng.goals = { A: 5, K: 5, Q: 5 };
  eng.bombCharges = 1;

  for (let r = 2; r <= 4; r++) {
    for (let c = 2; c <= 4; c++) {
      eng.grid[r][c] = { color: "emerald", symbol: r === 3 && c === 3 ? "Q" : "K", isBombTile: false };
    }
  }

  const res = eng.placePiece(-1, 3, 3);
  assert.equal(res.ok, true);
  assert.equal(res.clearedCells.length, 9);
  assert.equal(res.collected.Q, 1);
  assert.equal(res.collected.K, 8);
  assert.equal(eng.goals.Q, 4);
  assert.equal(eng.goals.K, 0);

  // Embedded Bomb inside a normal bar piece detonates 3x3 when its line clears
  const bar = createPieceFromShape(SHAPES[1], { rng: () => 0.1, embedBomb: true });
  assert.equal(bar.tiles.some((t) => t.isBombTile), true);
  assert.equal(bar.tiles.some((t) => t.symbol === "A" || t.symbol === "K" || t.symbol === "Q"), true);
});

test("Game Over detected when no tray piece fits and 0 bombs remain", () => {
  const eng = new BoardEngine({ rng: () => 0.5 });
  eng.startLevel(1);
  eng.bombCharges = 0;
  // Fill entire board
  eng.grid = Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => ({ color: "crimson", symbol: null, isBombTile: false }))
  );
  eng.tray = [createPieceFromShape(SHAPES[1], { rng: () => 0 }), null, null];
  eng._updateStatus();
  assert.equal(eng.status, "gameover");

  // Regression: after clearing 3+ lines, remaining 3x3 piece with no 3x3 board space MUST trigger gameover
  const eng2 = new BoardEngine({ rng: () => 0.4 });
  eng2.startLevel(2);
  eng2.grid = Array.from({ length: BOARD_SIZE }, (_, r) =>
    Array.from({ length: BOARD_SIZE }, (__, c) =>
      (r % 2 === 0 && c % 2 === 0) ? { color: "gold", symbol: null, isBombTile: false } : null
    )
  );
  // Leave row 7 col 0..7 filled except (7,7) so placing 1x1 clears row 7, leaving only 3x3 in tray
  for (let c = 0; c < 7; c++) eng2.grid[7][c] = { color: "gold", symbol: null, isBombTile: false };
  eng2.grid[7][7] = null;
  eng2.bombChargeProgress = 2; // Previously triggered hidden bombCharges = 1!
  eng2.tray = [
    createPieceFromShape(SHAPES[0], { rng: () => 0 }),
    createPieceFromShape(SHAPES.find((s) => s.id === "sq3"), { rng: () => 0 }),
    null,
  ];
  const r2 = eng2.placePiece(0, 7, 7);
  assert.equal(r2.ok, true);
  assert.equal(eng2.status, "gameover");
});
