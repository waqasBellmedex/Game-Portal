import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ScrewPhysicsEngine,
  sanitizeSave,
  EXTRA_HOLE_COST,
} from '../src/core/ScrewPhysicsEngine.js';

const levelsDoc = JSON.parse(
  fs.readFileSync(new URL('../data/levels.json', import.meta.url), 'utf8')
);
const levels = levelsDoc.levels;

test('All 15 levels are unique, have >= 1 unblocked empty hole at start, and valid pins', () => {
  assert.equal(levels.length, 15);
  const signatures = new Set();
  for (const lvl of levels) {
    assert.ok(lvl.holes.some((h) => h.screw === null), `Level ${lvl.id} has no empty hole`);
    for (const b of lvl.bars) {
      assert.equal(b.pins.length, 2);
      assert.ok(lvl.holes[b.pins[0]] && lvl.holes[b.pins[1]]);
    }
    const sig = JSON.stringify(lvl.bars.map((b) => b.pins));
    assert.equal(signatures.has(sig), false, `Level ${lvl.id} duplicates another level's bar layout`);
    signatures.add(sig);

    const eng = new ScrewPhysicsEngine([lvl]);
    assert.equal(eng.hasValidMove(), true, `Level ${lvl.id} starts deadlocked`);
  }
});

test('Removing 1 screw swings bar on hinge; removing 2nd screw drops bar and catches on lower screw', () => {
  const custom = {
    id: 1,
    holes: [
      { id: 0, x: 100, y: 100, screw: { color: 'gold' } },
      { id: 1, x: 200, y: 100, screw: { color: 'silver' } },
      { id: 2, x: 50, y: 300, screw: null },
      { id: 3, x: 250, y: 300, screw: null },
      { id: 4, x: 150, y: 220, screw: { color: 'silver' } }, // Catch screw directly below!
    ],
    bars: [{ id: 0, color: 'coral', halfWidth: 16, pins: [0, 1] }],
  };

  const engine = new ScrewPhysicsEngine([custom]);
  const initialAngle = engine.bars[0].angle;

  // Move screw 1 -> empty hole 2: bar should swing downward around screw 0!
  assert.equal(engine.tapHole(1).action, 'select');
  assert.equal(engine.tapHole(2).action, 'move');
  for (let i = 0; i < 30; i++) engine.step(1 / 60);
  assert.notEqual(engine.bars[0].angle, initialAngle, 'Bar should swing on remaining hinge');
  assert.equal(engine.bars[0].fallen, false);

  // Move screw 0 -> empty hole 3: bar falls and hits catch screw 4!
  engine.tapHole(0);
  engine.tapHole(3);
  let clinked = false;
  for (let i = 0; i < 90; i++) {
    const evs = engine.step(1 / 60);
    if (evs.some((e) => e.type === 'clink')) clinked = true;
  }
  assert.equal(clinked, true, 'Falling bar should collide with catch screw below');

  // Remove catch screw 4 -> empty hole 0: bar falls off bottom and wins!
  engine.tapHole(4);
  engine.tapHole(0);
  for (let i = 0; i < 120; i++) engine.step(1 / 60);
  assert.equal(engine.status, 'won');
});

test('Blocked empty hole under bar rejects placement; Undo restores state', () => {
  const custom = {
    id: 1,
    holes: [
      { id: 0, x: 100, y: 100, screw: { color: 'gold' } },
      { id: 1, x: 200, y: 100, screw: { color: 'silver' } },
      { id: 2, x: 150, y: 100, screw: null }, // Directly under the bar!
    ],
    bars: [{ id: 0, color: 'blue', halfWidth: 18, pins: [0, 1] }],
  };
  const engine = new ScrewPhysicsEngine([custom]);
  assert.equal(engine.isHoleBlocked(2), true);
  engine.tapHole(0);
  assert.equal(engine.tapHole(2).action, 'blocked');

  // Extra hole & undo check
  assert.equal(engine.addExtraHole(), true);
  assert.equal(engine.coins, 100 - EXTRA_HOLE_COST);
  const targetEmpty = engine.holes.length - 1;
  assert.equal(engine.tapHole(targetEmpty).action, 'move');
  assert.equal(engine.undo(), true);
  assert.equal(engine.holes[targetEmpty].screw, null);

  const s = sanitizeSave(null, 15);
  assert.equal(s.level, 1);

  // Deadlock detection: when settled and all empty holes are blocked -> status === 'lost'
  const deadEngine = new ScrewPhysicsEngine([custom]);
  let lost = false;
  for (let i = 0; i < 40; i++) {
    const evs = deadEngine.step(0.03);
    if (evs.some((e) => e.type === 'lose')) lost = true;
  }
  assert.equal(lost, true);
  assert.equal(deadEngine.status, 'lost');
});
