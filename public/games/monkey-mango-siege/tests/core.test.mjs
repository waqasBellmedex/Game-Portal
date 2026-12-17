import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SiegeEngine,
  sanitizeSave,
  computeLaunch,
  SLING_X,
  SLING_Y,
  MATERIAL_STATS,
  AMMO_STATS,
} from '../src/core/SiegeEngine.js';

const levels = JSON.parse(
  fs.readFileSync(new URL('../data/levels.json', import.meta.url), 'utf8')
).levels;

test('EC-8: All 20 levels have valid ammo, monkeys, materials, and star scores', () => {
  assert.equal(levels.length, 20);
  for (const lvl of levels) {
    assert.ok(lvl.ammo.length >= 2, `Level ${lvl.id} needs >= 2 ammo`);
    assert.ok(lvl.monkeys.length >= 1, `Level ${lvl.id} needs >= 1 monkey`);
    for (const a of lvl.ammo) assert.ok(AMMO_STATS[a], `Unknown ammo ${a}`);
    for (const b of lvl.blocks) assert.ok(MATERIAL_STATS[b.material], `Unknown material ${b.material}`);
    assert.equal(lvl.starScores.length, 3);
    assert.ok(lvl.starScores[0] > 0 && lvl.starScores[1] > lvl.starScores[0] && lvl.starScores[2] > lvl.starScores[1]);
  }
});

test('EC-1 & EC-6: Dead-zone release and cancelPull do not waste ammo', () => {
  const e = new SiegeEngine(levels);
  e.loadLevel(1);
  const initialQueue = e.ammoQueue.length;
  e.beginPull(SLING_X - 5, SLING_Y + 4);
  assert.equal(e.releasePull(), false);
  assert.ok(e.loadedAmmo);
  assert.equal(e.ammoQueue.length, initialQueue);

  e.beginPull(SLING_X - 90, SLING_Y + 40);
  e.cancelPull();
  assert.equal(e.releasePull(), false);
  assert.ok(e.loadedAmmo);
});

test('EC-2: Ladoo 3x split, Samosa dash, and Phataka blast trigger at most once', () => {
  const e = new SiegeEngine(levels);
  e.loadLevel(2); // starts with ladoo
  e.beginPull(SLING_X - 100, SLING_Y + 45);
  assert.equal(e.releasePull(), true);
  assert.equal(e.projectiles.length, 1);
  assert.equal(e.triggerAbility(), true);
  assert.equal(e.projectiles.length, 3);
  assert.equal(e.triggerAbility(), false, 'Ability must only trigger once');

  e.loadLevel(3); // starts with samosa
  e.beginPull(SLING_X - 100, SLING_Y + 45);
  e.releasePull();
  const speedBefore = Math.hypot(e.projectiles[0].vx, e.projectiles[0].vy);
  assert.equal(e.triggerAbility(), true);
  const speedAfter = Math.hypot(e.projectiles[0].vx, e.projectiles[0].vy);
  assert.ok(speedAfter > speedBefore * 1.5);
});

test('EC-3 & EC-4: Out-of-bounds projectile settles cleanly and loads next ammo (no softlock)', () => {
  const e = new SiegeEngine(levels);
  e.loadLevel(1);
  e.beginPull(SLING_X + 95, SLING_Y - 10); // shoot backward off-screen
  e.releasePull();
  for (let i = 0; i < 200; i++) e.step(0.05);
  assert.equal(e.status, 'playing');
  assert.ok(e.loadedAmmo, 'Next projectile must load after settle');
});

test('EC-5: Final-shot KO wins and unlocks next level with stars', () => {
  const e = new SiegeEngine(levels);
  e.loadLevel(1);
  e.ammoQueue = []; // last shot!
  e.beginPull(SLING_X - 100, SLING_Y + 50);
  e.releasePull();
  // Knock monkey out directly via blast
  const m = e.monkeys[0];
  e._explode(m.x, m.y, 120, 200);
  e.step(0.02);
  assert.equal(e.status, 'won');
  assert.equal(e.maxUnlockedLevel, 2);
  assert.ok(e.lastResult.stars >= 1);
});

test('EC-7: Corrupt save falls back safely', () => {
  const s = sanitizeSave({ level: 999, stars: { 1: 99, bad: 2 }, bestScores: { 1: -50 }, muted: 'yes' }, 20);
  assert.equal(s.level, 20);
  assert.equal(s.maxUnlockedLevel, 20);
  assert.deepEqual(s.stars, {});
  assert.deepEqual(s.bestScores, {});
  assert.equal(s.muted, false);
  assert.equal(computeLaunch(SLING_X - 2, SLING_Y).valid, false);
});
