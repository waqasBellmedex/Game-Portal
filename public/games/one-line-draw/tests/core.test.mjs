import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  OneLineEngine,
  sanitizeSave,
  DEFAULT_COINS,
  WIN_REWARD_FIRST,
  WIN_REWARD_REPLAY,
  HINT_COST,
  SKIP_COST,
} from '../src/core/OneLineEngine.js';

const levelsDoc = JSON.parse(
  fs.readFileSync(new URL('../data/levels.json', import.meta.url), 'utf8')
);
const levels = levelsDoc.levels;

test('EC-1: All 50 levels are connected, Eulerian (0 or 2 odd vertices), and have valid solutionPaths', () => {
  assert.equal(levels.length, 50);
  for (const lvl of levels) {
    assert.ok(lvl.vertices.length >= 3, `Level ${lvl.id} has < 3 vertices`);
    assert.ok(lvl.edges.length >= 3, `Level ${lvl.id} has < 3 edges`);
    for (const [x, y] of lvl.vertices) {
      assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1, `Level ${lvl.id} vertex out of [0,1] bounds`);
    }

    const deg = new Int32Array(lvl.vertices.length);
    const edgeSet = new Set();
    for (const [a, b] of lvl.edges) {
      assert.notEqual(a, b, `Level ${lvl.id} has self-loop`);
      const k = a < b ? `${a}:${b}` : `${b}:${a}`;
      assert.equal(edgeSet.has(k), false, `Level ${lvl.id} has duplicate edge ${k}`);
      edgeSet.add(k);
      deg[a]++;
      deg[b]++;
    }

    const oddCount = deg.filter((d) => d % 2 === 1).length;
    assert.ok(oddCount === 0 || oddCount === 2, `Level ${lvl.id} has ${oddCount} odd vertices`);

    // Verify solutionPath solves the level in OneLineEngine
    const engine = new OneLineEngine([lvl]);
    assert.equal(engine.startStroke(lvl.solutionPath[0]), true);
    for (let i = 1; i < lvl.solutionPath.length; i++) {
      const res = engine.stepToVertex(lvl.solutionPath[i]);
      assert.equal(res.moved, true, `Level ${lvl.id} failed at step ${i}`);
      if (i === lvl.solutionPath.length - 1) {
        assert.equal(res.won, true, `Level ${lvl.id} did not win on final step`);
      }
    }
  }
});

test('EC-2 & EC-4: Dead-end detection and retracing guard', () => {
  // Level 4 (Cozy Roof) has 2 odd vertices: 1 and 4. Starting at 0 (even) can hit a dead end or test retrace.
  const engine = new OneLineEngine(levels);
  engine.loadLevel(1);
  assert.equal(engine.startStroke(0), true);
  assert.equal(engine.stepToVertex(1).moved, true);
  // Retrace 1 -> 0 must be ignored
  assert.equal(engine.stepToVertex(0).moved, false);
  // Non-adjacent or already-used stays ignored
  assert.equal(engine.visitedEdges.size, 1);

  // Dead-end check on a custom 4-vertex path graph 0-1-2-3 + 1-4 (start at 1 -> 4 hits dead end!)
  const deadEndLevel = {
    id: 1,
    name: 'Dead End Test',
    vertices: [[0,0],[0.5,0],[1,0],[0.5,0.5]],
    edges: [[0,1],[1,2],[1,3]],
    solutionPath: [0,1,2], // not used here
  };
  const custom = new OneLineEngine([deadEndLevel]);
  custom.startStroke(1);
  const res = custom.stepToVertex(3);
  assert.equal(res.moved, true);
  assert.equal(res.won, false);
  assert.equal(res.deadEnd, true);
  custom.resetStroke();
  assert.equal(custom.activeVertex, null);
  assert.equal(custom.isDeadEnd, false);
});

test('EC-7: Corrupt or out-of-bounds localStorage save falls back safely', () => {
  const s1 = sanitizeSave(null, 50);
  assert.equal(s1.coins, DEFAULT_COINS);
  assert.equal(s1.highestUnlockedLevel, 1);

  const s2 = sanitizeSave({ coins: -999, highestUnlockedLevel: 999, currentLevel: 'bad', theme: 'neon' }, 50);
  assert.equal(s2.coins, DEFAULT_COINS);
  assert.equal(s2.highestUnlockedLevel, 50);
  assert.equal(s2.currentLevel, 50);
  assert.equal(s2.theme, 'light');
});

test('EC-8 & EC-9: Double-win lock, first/replay coin rewards, Hint & Skip guards', () => {
  const engine = new OneLineEngine(levels, { coins: 10, highestUnlockedLevel: 1, currentLevel: 1 });
  // Insufficient coins for Hint (25) and Skip (50)
  assert.equal(engine.useHint().ok, false);
  assert.equal(engine.skipLevel(), false);
  assert.equal(engine.coins, 10);

  // Win Level 1
  const path = levels[0].solutionPath;
  engine.startStroke(path[0]);
  for (let i = 1; i < path.length; i++) {
    engine.stepToVertex(path[i]);
  }
  assert.equal(engine.isWon, true);
  assert.equal(engine.coins, 10 + WIN_REWARD_FIRST);

  // Double-win guard: further moves/hints/resets do nothing while won
  assert.equal(engine.startStroke(0), false);
  assert.equal(engine.useHint().ok, false);

  // Advance to Level 2, then replay Level 1 -> replay reward
  engine.advanceAfterWin();
  assert.equal(engine.currentLevel.id, 2);
  engine.loadLevel(1);
  engine.startStroke(path[0]);
  for (let i = 1; i < path.length; i++) engine.stepToVertex(path[i]);
  assert.equal(engine.coins, 10 + WIN_REWARD_FIRST + WIN_REWARD_REPLAY);

  // Test Hint & Skip with sufficient coins
  const rich = new OneLineEngine(levels, { coins: 100, highestUnlockedLevel: 1, currentLevel: 1 });
  const h = rich.useHint();
  assert.equal(h.ok, true);
  assert.equal(rich.coins, 100 - HINT_COST);
  // Second hint on same level is free (already active)
  assert.equal(rich.useHint().ok, true);
  assert.equal(rich.coins, 100 - HINT_COST);

  assert.equal(rich.skipLevel(), true);
  assert.equal(rich.coins, 100 - HINT_COST - SKIP_COST);
  assert.equal(rich.currentLevel.id, 2);
});
