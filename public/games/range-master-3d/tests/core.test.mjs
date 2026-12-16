import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { RangeEngine, sanitizeSave, RELOAD_DURATION } from '../src/core/RangeEngine.js';

const levelsDoc = JSON.parse(
  fs.readFileSync(new URL('../data/levels.json', import.meta.url), 'utf8')
);
const levels = levelsDoc.levels;

test('All 20 rounds have valid targets and sufficient total ammo', () => {
  assert.equal(levels.length, 20);
  for (const lvl of levels) {
    const requiredShots = lvl.targets
      .filter((t) => t.kind !== 'danger')
      .reduce((acc, t) => acc + t.hp, 0);
    assert.ok(requiredShots >= 4, `Round ${lvl.id} has too few targets`);
    assert.ok(
      lvl.magSize + lvl.reserveAmmo >= requiredShots,
      `Round ${lvl.id} has insufficient ammo`
    );
  }
});

test('EC-2 & EC-3: Final-bullet win beats out-of-ammo; reload locks firing', () => {
  const custom = {
    id: 1,
    magSize: 1,
    reserveAmmo: 1,
    wheel: null,
    targets: [
      { id: 0, kind: 'green', hp: 1, motion: 'static', x: 0, y: 1.5, z: -8 },
      { id: 1, kind: 'green', hp: 1, motion: 'static', x: 1, y: 1.5, z: -8 },
    ],
  };

  const engine = new RangeEngine([custom]);
  const r1 = engine.fireShot(0);
  assert.equal(r1.fired, true);
  assert.equal(r1.won, false);
  assert.ok(engine.reloadTimer > 0);

  // Blocked while reloading (EC-3)
  assert.equal(engine.fireShot(1).fired, false);

  // Finish reload (dt is clamped to 0.05s per step)
  for (let i = 0; i < 20; i++) engine.step(0.05);
  assert.equal(engine.magAmmo, 1);
  assert.equal(engine.reserveAmmo, 0);

  // Last bullet hits last target -> WIN (EC-2)
  const r2 = engine.fireShot(1);
  assert.equal(r2.won, true);
  assert.equal(engine.status, 'won');
});

test('EC-1 & EC-4: Spinning wheel updates coordinates and danger bottle triggers immediate loss', () => {
  const engine = new RangeEngine(levels);
  engine.loadRound(8); // Wheel round
  const t0 = engine.targets[0];
  const initX = t0.x;
  engine.step(0.5);
  assert.notEqual(t0.x, initX, 'Wheel target must move on step');

  const dangerTarget = engine.targets.find((t) => t.kind === 'danger');
  assert.ok(dangerTarget);
  const res = engine.fireShot(dangerTarget.id);
  assert.equal(res.result, 'danger');
  assert.equal(engine.status, 'lost');
  assert.equal(engine.loseReason, 'danger_hit');
});

test('EC-7: Corrupt save falls back safely', () => {
  const s = sanitizeSave({ round: 999, bestScore: -50, muted: 'nope' }, 20);
  assert.equal(s.round, 20);
  assert.equal(s.maxUnlockedRound, 20);
  assert.equal(s.bestScore, 0);
  assert.equal(s.muted, false);
});

test('Level progression unlocks next round only on win', () => {
  const engine = new RangeEngine(levels);
  assert.equal(engine.maxUnlockedRound, 1);
  // Winning Round 1 unlocks Round 2
  const required = engine.targets.filter((t) => t.kind !== 'danger');
  for (const t of required) {
    engine.fireShot(t.id);
  }
  assert.equal(engine.status, 'won');
  assert.equal(engine.maxUnlockedRound, 2);
  assert.equal(engine.lastRoundStars, 3);
  assert.equal(engine.lastPerfectClear, true);
});

test('Streak rewards: 3-hit hat trick grants 15s laser + 150 pts (no ammo); 4-hit grants 5s slow-mo', () => {
  const custom = {
    id: 1,
    magSize: 6,
    reserveAmmo: 0,
    wheel: { x: 0, y: 2.5, z: -9, spinSpeed: 2.0, reverseEverySec: 0 },
    targets: [0, 1, 2, 3, 4].map((id) => ({
      id,
      kind: 'green',
      hp: 1,
      motion: 'wheel',
      wheelAngle: id * 0.5,
      wheelRadius: 1.5,
      x: 0,
      y: 2.5,
      z: -9,
    })),
  };

  const engine = new RangeEngine([custom]);
  engine.fireShot(0);
  engine.fireShot(1);
  assert.equal(engine.laserTimer, 0);

  const ammoBefore = engine.magAmmo + engine.reserveAmmo;
  const r3 = engine.fireShot(2);
  assert.equal(r3.laserActivated, true);
  assert.equal(r3.hatTrickBonus, 150);
  assert.equal(engine.laserTimer, 15);
  assert.equal(engine.magAmmo + engine.reserveAmmo, ammoBefore - 1, 'Hat trick must not add ammo');

  const r4 = engine.fireShot(3);
  assert.equal(r4.slowMoActivated, true);
  assert.equal(engine.slowMoTimer, 5);

  // Verify slow-mo halves wheel speed during step
  const prevAngle = engine.wheelSpinAngle;
  engine.step(0.05);
  assert.ok(Math.abs(engine.wheelSpinAngle - prevAngle - 0.05) < 1e-6);
});
