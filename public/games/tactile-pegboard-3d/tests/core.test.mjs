import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  PegEngine,
  sanitizeSave,
  applyMoveToBands,
  atomicEdges,
  bandsMatchGoal,
  sameEdgeSets,
  dedupeEdges,
  COSTS,
  START_COINS,
} from '../src/core/PegEngine.js';

const levels = JSON.parse(
  fs.readFileSync(new URL('../data/levels.json', import.meta.url), 'utf8')
).levels;

test('24 levels exist with valid structure and solutions reach the goal', () => {
  assert.equal(levels.length, 24);
  for (const lvl of levels) {
    const e = new PegEngine(levels);
    e.loadLevel(lvl.id);
    for (const m of lvl.solution) {
      const r = e.applyMove(m);
      assert.equal(r.ok, true, `Level ${lvl.id}: move rejected`);
    }
    assert.equal(e.status, 'won', `Level ${lvl.id} not won by its solution`);
    assert.ok(lvl.solution.length <= lvl.parMoves);
    for (const b of lvl.bands) {
      for (const [a, c] of [...b.start, ...b.goal]) {
        assert.ok(!lvl.blocked.includes(a) && !lvl.blocked.includes(c), `Level ${lvl.id}: edge on blocked peg`);
      }
    }
  }
});

test('Difficulty curve: grid and blocked pegs grow with level', () => {
  assert.ok(levels.slice(0, 6).every((l) => l.grid === 4 && l.bands.length === 1 && l.blocked.length === 0));
  assert.ok(levels.slice(12, 18).every((l) => l.grid === 5 && l.blocked.length >= 2));
  assert.ok(levels.slice(18).every((l) => l.grid === 6 && l.blocked.length >= 3));
});

test('EC-1: dropping on own endpoint is rejected without consuming a move', () => {
  const e = new PegEngine(levels);
  e.loadLevel(1);
  const [a, b] = e.bands[0].edges[0];
  const r = e.applyMove({ type: 'split', band: 0, a, b, peg: a });
  assert.equal(r.ok, false);
  assert.equal(e.moves, 0);
  assert.equal(e.history.length, 0);
});

test('EC-2: blocked pegs cannot be hooked', () => {
  const e = new PegEngine(levels);
  e.loadLevel(13);
  const blocked = e.level.blocked[0];
  const [a, b] = e.bands[0].edges[0];
  assert.equal(e.applyMove({ type: 'split', band: 0, a, b, peg: blocked }).reason, 'blocked');
  assert.equal(e.applyMove({ type: 'move', band: 0, from: a, to: blocked }).reason, 'anchor');
});

test('Anchors stay locked; bend pegs can move or turn back onto a neighbor peg', () => {
  const ctx = { grid: 4, blocked: new Set() };
  const bands = [{ color: 'coral', anchors: [0, 3], edges: [[0, 3]] }];
  // Cannot detach anchor peg 0
  assert.equal(applyMoveToBands(bands, { type: 'move', band: 0, from: 0, to: 5 }, ctx).reason, 'anchor');
  // Stretch [0, 3] onto peg 5 -> [0, 5], [3, 5]
  const r1 = applyMoveToBands(bands, { type: 'split', band: 0, a: 0, b: 3, peg: 5 }, ctx);
  assert.equal(r1.ok, true);
  assert.deepEqual(r1.bands[0].edges, [[0, 5], [3, 5]]);
  // Turn back: drag bend peg 5 back onto neighbor peg 0 -> collapses cleanly to [0, 3]
  const r2 = applyMoveToBands(r1.bands, { type: 'move', band: 0, from: 5, to: 0 }, ctx);
  assert.equal(r2.ok, true);
  assert.deepEqual(r2.bands[0].edges, [[0, 3]]);
});

test('EC-3: duplicate / zero-length edges collapse', () => {
  assert.deepEqual(dedupeEdges([[1, 2], [2, 1], [3, 3]]), [[1, 2]]);
  const ctx = { grid: 4, blocked: new Set() };
  const bands = [{ color: 'coral', edges: [[0, 5], [5, 10]] }];
  const r = applyMoveToBands(bands, { type: 'move', band: 0, from: 0, to: 10 }, ctx);
  assert.equal(r.ok, true);
  assert.deepEqual(r.bands[0].edges, [[5, 10]]);
  const single = [{ color: 'coral', edges: [[0, 5]] }];
  assert.equal(applyMoveToBands(single, { type: 'move', band: 0, from: 0, to: 5 }, ctx).reason, 'degenerate');
});

test('EC-3b: splitting onto a peg collinear with the segment is rejected', () => {
  const ctx = { grid: 4, blocked: new Set() };
  const bands = [{ color: 'coral', edges: [[0, 3]] }];
  assert.equal(applyMoveToBands(bands, { type: 'split', band: 0, a: 0, b: 3, peg: 1 }, ctx).reason, 'collinear');
});

test('EC-5: undo and hint respect the coin floor', () => {
  const e = new PegEngine(levels, { coins: 3 });
  e.loadLevel(1);
  assert.equal(e.canUndo(), false);
  assert.equal(e.canHint(), false);
  assert.equal(e.hint(), null);
  assert.equal(e.coins, 3);
});

test('Undo restores the previous board and charges coins', () => {
  const e = new PegEngine(levels);
  e.loadLevel(3);
  const before = JSON.stringify(e.bands);
  e.applyMove(e.level.solution[0]);
  assert.notEqual(JSON.stringify(e.bands), before);
  assert.equal(e.undo(), true);
  assert.equal(JSON.stringify(e.bands), before);
  assert.equal(e.coins, START_COINS - COSTS.undo);
  assert.equal(e.moves, 0);
});

test('Hint returns a winning-path move and charges only when found', () => {
  const e = new PegEngine(levels);
  e.loadLevel(2);
  const h = e.hint();
  assert.ok(h);
  assert.equal(e.coins, START_COINS - COSTS.hint);
  const r = e.applyMove(h);
  assert.equal(r.ok, true);
});

test('EC-6: timer expiry locks input and reports time_up', () => {
  const e = new PegEngine(levels);
  e.loadLevel(1);
  for (let i = 0; i < 2000; i++) e.tick(0.25);
  assert.equal(e.status, 'lost');
  assert.equal(e.loseReason, 'time_up');
  assert.equal(e.applyMove(e.level.solution[0]).ok, false);
});

test('Win awards time-based stars, coins, par bonus, and unlocks the next level', () => {
  const e = new PegEngine(levels);
  e.loadLevel(1);
  for (const m of e.level.solution) e.applyMove(m);
  assert.equal(e.status, 'won');
  assert.equal(e.lastResult.stars, 3);
  assert.equal(e.lastResult.parBonus, true);
  assert.equal(e.coins, START_COINS + 30 + 15);
  assert.equal(e.maxUnlockedLevel, 2);
  assert.equal(e.stars['1'], 3);

  const slow = new PegEngine(levels);
  slow.loadLevel(1);
  slow.timeLeft = slow.level.timeLimit * 0.1;
  for (const m of slow.level.solution) slow.applyMove(m);
  assert.equal(slow.lastResult.stars, 1);
});

test('EC-7: corrupt saves fall back safely', () => {
  const s = sanitizeSave({ level: 999, coins: -5, stars: { 1: 9, x: 2 }, muted: 'no' }, 24);
  assert.equal(s.level, 24);
  assert.equal(s.coins, START_COINS);
  assert.deepEqual(s.stars, {});
  assert.equal(s.muted, false);
  assert.equal(sanitizeSave(null, 24).level, 1);
});

test('EC-8: goal matching ignores edge order, direction, and collinear splits', () => {
  assert.equal(sameEdgeSets([[1, 2], [3, 4]], [[4, 3], [2, 1]]), true);
  assert.equal(sameEdgeSets([[1, 2]], [[1, 3]]), false);
  // Collinear split: [2, 14] visually equals [2, 6] + [6, 14] on a 4x4 grid
  assert.deepEqual(atomicEdges([[2, 14]], 4), atomicEdges([[2, 6], [6, 14]], 4));
  const lvl = { grid: 4, bands: [{ color: 'coral', goal: [[0, 14], [2, 6], [6, 14]] }] };
  assert.equal(bandsMatchGoal([{ color: 'coral', edges: [[0, 14], [2, 14]] }], lvl), true);
});
