import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  RickshawEngine,
  sanitizeSave,
  UPGRADE_COSTS,
  MAX_UPGRADE_LVL,
  PX_PER_METER,
} from '../src/core/RickshawEngine.js';

const tracks = JSON.parse(
  fs.readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')
).tracks;

test('All 4 tracks load with valid terrain and guaranteed fuel spacing (EC-3)', () => {
  assert.equal(tracks.length, 4);
  for (const tr of tracks) {
    assert.ok(tr.fuelSpacingMeters <= 195, `Track ${tr.id} fuel spacing too wide`);
  }
  const e = new RickshawEngine(tracks);
  const fuelPickups = e.pickups.filter((p) => p.kind === 'fuel');
  assert.ok(fuelPickups.length >= 1, 'Initial track segment must spawn a fuel can');
});

test('EC-1, EC-2, EC-4 & EC-5: Driving forward advances distance, stays above terrain, and left bumper holds', () => {
  const e = new RickshawEngine(tracks);
  // Reverse into bumper (EC-5)
  e.setInput(false, true);
  for (let i = 0; i < 60; i++) e.step(0.05);
  assert.ok(e.car.x >= 40, 'Car must not reverse past x=40');

  // Simultaneous pedals -> brake wins, no NaN (EC-1)
  e.setInput(true, true);
  e.step(0.05);
  assert.ok(Number.isFinite(e.car.vx));

  // Release all inputs (EC-2) & drive forward
  e.releaseAllInputs();
  assert.equal(e.input.gas, false);
  assert.equal(e.input.brake, false);

  e.setInput(true, false);
  for (let i = 0; i < 90; i++) {
    e.step(0.05);
    assert.ok(e.car.y <= e.terrainY(e.car.x), 'Car must never tunnel below terrain');
  }
  assert.ok(e.distanceMeters > 20, 'Rickshaw should climb forward cleanly');
});

test('EC-6: Garage upgrades scale cost, respect coin floor, and cap at Lv 10', () => {
  const e = new RickshawEngine(tracks, { coins: 50 });
  assert.equal(e.buyUpgrade('engine'), false);
  assert.equal(e.coins, 50);

  e.coins = 50000;
  for (let i = 1; i < MAX_UPGRADE_LVL; i++) {
    const cost = e.getUpgradeCost('engine');
    assert.equal(cost, UPGRADE_COSTS[i - 1]);
    assert.equal(e.buyUpgrade('engine'), true);
  }
  assert.equal(e.upgrades.engine, MAX_UPGRADE_LVL);
  assert.equal(e.getUpgradeCost('engine'), null);
  assert.equal(e.buyUpgrade('engine'), false);
});

test('Roof flip crash and out-of-fuel end run cleanly while preserving coins', () => {
  const e = new RickshawEngine(tracks, { coins: 120 });
  e.coins += 50;
  e.car.angle = Math.PI; // upside down
  e.car.y = e.terrainY(e.car.x) - 25;
  e.step(0.05);
  assert.equal(e.status, 'gameover');
  assert.equal(e.endReason, 'flipped');
  assert.equal(e.coins, 170);

  e.startRun();
  e.fuel = 0;
  e.car.vx = 0;
  for (let i = 0; i < 40; i++) e.step(0.05);
  assert.equal(e.status, 'gameover');
  assert.equal(e.endReason, 'out_of_fuel');
});

test('Crossing 1,000m finish banner awards stars and unlocks next track', () => {
  const e = new RickshawEngine(tracks);
  e.car.x = 160 + 1005 * PX_PER_METER;
  e.nextCheckpoint = 1000;
  e.step(0.02);
  assert.equal(e.finishedGoal, true);
  assert.ok(e.stars.mango_hills >= 1);
  assert.ok(e.unlockedTracks.includes('karakoram_pass'));
});

test('Pressing BRAKE recovers a backward-tilted rickshaw; holding GAS recklessly flips and crashes', () => {
  // 1. Pressing BRAKE reliably brings nose down
  const e = new RickshawEngine(tracks);
  e.car.x = 950;
  e.car.y = e.terrainY(950) - 52;
  e.car.angle = -0.95; // nose tilted way up backward
  e.car.vAngle = -1.2;
  e.setInput(false, true);
  for (let i = 0; i < 35; i++) e.step(0.05);
  assert.equal(e.status, 'playing', 'Brake recovery must prevent roof flip');
  assert.ok(e.car.angle > -0.45, `Expected nose to come back down, got angle=${e.car.angle}`);

  // 2. Holding GAS recklessly when nose is already high MUST flip & crash (no fake auto-balance)
  const e2 = new RickshawEngine(tracks);
  e2.car.x = 950;
  e2.car.y = e2.terrainY(950) - 52;
  e2.car.angle = -1.15;
  e2.car.vAngle = -1.4;
  e2.setInput(true, false);
  for (let i = 0; i < 40; i++) e2.step(0.05);
  assert.equal(e2.status, 'gameover', 'Over-throttling a steep wheelie must crash');
  assert.equal(e2.endReason, 'flipped');
});

test('EC-7: Corrupt save falls back safely', () => {
  const s = sanitizeSave({ coins: -10, upgrades: { engine: 99, tires: -2 }, unlockedTracks: ['bad'], muted: 'no' }, tracks);
  assert.equal(s.coins, 120);
  assert.equal(s.upgrades.engine, MAX_UPGRADE_LVL);
  assert.equal(s.upgrades.tires, 1);
  assert.deepEqual(s.unlockedTracks, ['mango_hills']);
  assert.equal(s.muted, false);
});
