import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  BoltPuzzleEngine,
  sanitizeSave,
  EXTRA_HOLE_COST,
  BASE_HOLD_HOLES,
} from '../src/core/BoltPuzzleEngine.js';

const levelsDoc = JSON.parse(
  fs.readFileSync(new URL('../data/levels.json', import.meta.url), 'utf8')
);
const levels = levelsDoc.levels;

test('EC-1: All 25 3D Cube levels have >=12 bolts, multiple-of-3 colors, and matching queue', () => {
  assert.equal(levels.length, 25);
  for (const lvl of levels) {
    assert.ok(lvl.bolts.length >= 12, `Level ${lvl.id} has < 12 bolts`);
    const counts = {};
    for (const b of lvl.bolts) {
      counts[b.color] = (counts[b.color] || 0) + 1;
    }
    for (const [c, n] of Object.entries(counts)) {
      assert.equal(n % 3, 0, `Level ${lvl.id} color ${c} count ${n} not divisible by 3`);
    }
    assert.equal(lvl.toolboxQueue.length * 3, lvl.bolts.length);
  }
});

test('EC-2 & Frozen: Same-face upper plate blocks lower bolt; frozen bolt melts when adjacent bolt unscrews', () => {
  const custom = {
    id: 1,
    plates: [
      { id: 0, face: 'front', layer: 0, u1: 0, v1: 0, u2: 1, v2: 0, halfWidth: 0.22, tint: 'frost', boltIds: [0, 1] },
      { id: 1, face: 'front', layer: 1, u1: 0, v1: -0.5, u2: 0, v2: 0.5, halfWidth: 0.22, tint: 'cyan', boltIds: [2] },
    ],
    bolts: [
      { id: 0, plateId: 0, face: 'front', u: 0, v: 0, color: 'red', frozen: false },
      { id: 1, plateId: 0, face: 'front', u: 1, v: 0, color: 'red', frozen: true },
      { id: 2, plateId: 1, face: 'front', u: 0, v: 0.5, color: 'red', frozen: false },
    ],
    toolboxQueue: ['red'],
  };

  const engine = new BoltPuzzleEngine([custom]);
  assert.equal(engine.isBoltBlocked(0), true);
  assert.equal(engine.tapBolt(0).reason, 'blocked');
  assert.equal(engine.tapBolt(1).reason, 'frozen');

  // Unscrewing bolt 2 drops plate 1 AND melts frozen bolt 1!
  const r2 = engine.tapBolt(2);
  assert.equal(r2.ok, true);
  assert.deepEqual(r2.droppedPlates, [1]);
  assert.deepEqual(r2.meltedBoltIds, [1]);
  assert.equal(engine.bolts[1].frozen, false);

  engine.tapBolt(0);
  const winRes = engine.tapBolt(1);
  assert.equal(winRes.won, true);
});

test('EC-3: Filling all 5 holding holes with no playable match triggers lost', () => {
  const fullHoldLevel = {
    id: 1,
    plates: [
      { id: 0, face: 'front', layer: 0, u1: -1, v1: 0, u2: 1, v2: 0, halfWidth: 0.2, tint: 'frost', boltIds: [0,1,2,3,4,5] },
    ],
    bolts: [
      { id: 0, plateId: 0, face: 'front', u: -1, v: 0, color: 'blue', frozen: false },
      { id: 1, plateId: 0, face: 'front', u: -0.6, v: 0, color: 'blue', frozen: false },
      { id: 2, plateId: 0, face: 'front', u: -0.2, v: 0, color: 'blue', frozen: false },
      { id: 3, plateId: 0, face: 'front', u: 0.2, v: 0, color: 'gold', frozen: false },
      { id: 4, plateId: 0, face: 'front', u: 0.6, v: 0, color: 'gold', frozen: false },
      { id: 5, plateId: 0, face: 'front', u: 1.0, v: 0, color: 'gold', frozen: false },
    ],
    toolboxQueue: ['red', 'blue', 'gold'],
  };
  const engine = new BoltPuzzleEngine([fullHoldLevel]);
  for (let i = 0; i < BASE_HOLD_HOLES; i++) {
    const res = engine.tapBolt(i);
    assert.equal(res.ok, true);
    if (i < BASE_HOLD_HOLES - 1) assert.equal(res.lost, false);
    else assert.equal(res.lost, true);
  }
  assert.equal(engine.status, 'lost');
});

test('EC-6: Extra hole helper and corrupt save fallback', () => {
  const engine = new BoltPuzzleEngine(levels, { level: 99, coins: 100, muted: 'bad' });
  assert.equal(engine.currentLevel.id, 25);
  assert.equal(engine.addExtraHole(), true);
  assert.equal(engine.maxHoldHoles, BASE_HOLD_HOLES + 1);
  assert.equal(engine.coins, 100 - EXTRA_HOLE_COST);
  const s = sanitizeSave(null, 25);
  assert.equal(s.level, 1);
});
