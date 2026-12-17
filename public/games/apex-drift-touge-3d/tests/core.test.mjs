import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DriftEngine } from '../src/core/DriftEngine.js';
import { TrackSpline } from '../src/core/TrackSpline.js';
import {
  validateLevelsData,
  validateUpgradesData,
  sanitizeSaveData,
} from '../src/core/SchemaValidator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const levelsData = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../data/levels.json'), 'utf8')
);
const upgradesData = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../data/upgrades.json'), 'utf8')
);

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(k, String(v));
    },
  };
}

test('SchemaValidator accepts levels.json and upgrades.json', () => {
  assert.equal(validateLevelsData(levelsData), true);
  assert.equal(validateUpgradesData(upgradesData), true);
  assert.equal(levelsData.levels.length, 20);
});

test('SchemaValidator rejects malformed level configs', () => {
  const bad = structuredClone(levelsData);
  bad.levels[0].targetScore = 999999; // exceeds silverScore
  assert.throws(() => validateLevelsData(bad), /invalid score thresholds/i);

  const emptySegs = structuredClone(levelsData);
  emptySegs.levels[0].segments = [];
  assert.throws(() => validateLevelsData(emptySegs), /at least one segment/i);
});

test('TrackSpline maintains continuous monotonic arc-length, post-finish runoff, and road clearance', () => {
  const lvl = levelsData.levels[3]; // Level 4 Ridge Sweepers
  const spline = new TrackSpline(lvl.segments);
  assert.ok(spline.totalLength > 800);
  assert.equal(spline.renderLength, spline.totalLength + 180);

  const start = spline.sampleAt(0);
  const finish = spline.sampleAt(spline.totalLength);
  const runoffEnd = spline.sampleAt(spline.renderLength);

  assert.equal(start.progress, 0);
  assert.equal(finish.progress, 1);
  assert.equal(runoffEnd.progress, 1, 'post-finish runoff extends road smoothly past gantry');
  assert.ok(finish.y < start.y, 'mountain touge should gently descend');

  // Point right on the road must fail road-clearance check; distant point must pass
  const mid = spline.sampleAt(spline.totalLength * 0.5);
  assert.equal(spline.isClearOfRoad(mid.x, mid.z, 8), false);
  assert.equal(spline.isClearOfRoad(mid.x + 500, mid.z + 500, 8), true);
});

test('Edge Case 1 & 2: Track bounds clamp lateral offset & slip/speed prevent spin-out stall', () => {
  const engine = new DriftEngine(levelsData, upgradesData);
  engine.loadLevel(1);
  engine.startRun();

  // Hold hard right + handbrake for 10 seconds to slam into right guardrail
  engine.setInput({ right: true, handbrake: true });
  const maxLat = engine.level.roadWidth * 0.5 - 1.05;
  let hitWall = false;

  for (let i = 0; i < 400; i++) {
    const { events, snapshot } = engine.step(0.025);
    assert.ok(snapshot.lateral <= maxLat + 1e-6, 'car must never escape right guardrail');
    assert.ok(snapshot.lateral >= -maxLat - 1e-6, 'car must never escape left guardrail');
    assert.ok(snapshot.slipDeg <= 62.5, 'slip angle strictly clamped to prevent 180 spin-out');
    assert.ok(snapshot.speed >= 14.0, 'car speed strictly above stall floor');
    if (events.some((e) => e.type === 'wall_hit')) hitWall = true;
    if (snapshot.status !== 'running') break;
  }
  assert.equal(hitWall, true, 'expected at least one wall_hit event');
});

test('Edge Case 3: Unbanked pending drift points bank BEFORE win evaluation at finish line', () => {
  const engine = new DriftEngine(levelsData, upgradesData);
  engine.loadLevel(1);
  engine.startRun();

  // Place car right before finish with 0 banked points but enough pending drift points to win
  engine.run.distance = engine.track.totalLength - 0.2;
  engine.run.totalScore = 0;
  engine.run.pendingDriftScore = engine.level.goldScore + 500;
  engine.run.wallHits = 0;

  const { events, snapshot } = engine.step(0.03);
  assert.equal(snapshot.status, 'won', 'pending drift should bank before checking targetScore');
  assert.equal(snapshot.starsEarned, 3);
  assert.ok(events.some((e) => e.type === 'drift_banked'));
  assert.ok(events.some((e) => e.type === 'level_complete'));
});

test('Edge Case 4: Simultaneous Finish + Timer Zero resolves in player favor (Win)', () => {
  const engine = new DriftEngine(levelsData, upgradesData);
  engine.loadLevel(1);
  engine.startRun();

  engine.run.distance = engine.track.totalLength - 0.2;
  engine.run.timeRemaining = 0.01;
  engine.run.totalScore = engine.level.targetScore + 100;

  const { snapshot } = engine.step(0.04);
  assert.equal(snapshot.timeRemaining, 0);
  assert.equal(snapshot.status, 'won', 'finish must beat simultaneous timeout');
});

test('Edge Case 5: Apex zone triggers once max & wall-kiss respects 1s cooldown', () => {
  const engine = new DriftEngine(levelsData, upgradesData);
  engine.loadLevel(1);
  engine.startRun();

  const az = engine.level.apexZones[0];
  let apexCount = 0;
  let kissCount = 0;

  // Position car inside apex zone 1 on inner right side with strong drift slip
  engine.run.distance = ((az.progressStart + az.progressEnd) * 0.5) * engine.track.totalLength;
  engine.run.lateral = engine.level.roadWidth * 0.5 - 1.05 - 0.3; // inside wall-kiss & apex zone
  engine.run.slipAngle = 0.55;
  engine.setInput({ right: true });

  for (let i = 0; i < 15; i++) {
    engine.run.distance = ((az.progressStart + az.progressEnd) * 0.5) * engine.track.totalLength;
    engine.run.lateral = engine.level.roadWidth * 0.5 - 1.05 - 0.3;
    engine.run.slipAngle = 0.55;
    const { events } = engine.step(0.02); // 0.3s total (< 1s cooldown)
    for (const e of events) {
      if (e.type === 'apex_clip') apexCount++;
      if (e.type === 'wall_kiss') kissCount++;
    }
  }

  assert.equal(apexCount, 1, 'same apex zone must trigger at most once per run');
  assert.equal(kissCount, 1, 'wall-kiss must respect 1.0s cooldown');
});

test('Edge Case 6: Large dt spike is clamped safely and pause halts simulation', () => {
  const engine = new DriftEngine(levelsData, upgradesData);
  engine.loadLevel(1);
  engine.startRun();

  const beforeDist = engine.run.distance;
  const beforeTime = engine.run.timeRemaining;
  engine.step(12.5); // Simulate 12.5s background tab freeze

  assert.ok(beforeTime - engine.run.timeRemaining <= 0.051, 'dt must clamp to <= 0.05s');
  assert.ok(engine.run.distance - beforeDist < 5.0, 'car must not teleport on huge dt');

  engine.pauseRun();
  const pausedDist = engine.run.distance;
  engine.step(0.05);
  assert.equal(engine.run.distance, pausedDist, 'paused state must freeze simulation');
});

test('Edge Case 7: Conflicting Left+Right inputs cancel cleanly to 0 steer', () => {
  const engine = new DriftEngine(levelsData, upgradesData);
  engine.loadLevel(1);
  engine.startRun();

  engine.setInput({ left: true, right: true });
  const { snapshot } = engine.step(0.02);
  assert.equal(Number.isFinite(snapshot.steerSmoothed), true);
  assert.equal(snapshot.steerSmoothed, 0);
});

test('Edge Case 8: Corrupt JSON & throwing storage fall back safely', () => {
  const corruptStorage = createMemoryStorage({
    apex_drift_touge_3d_save_v1: '{BROKEN_JSON:::',
  });
  const engine1 = new DriftEngine(levelsData, upgradesData, corruptStorage);
  assert.equal(engine1.save.unlockedLevel, 1);
  assert.equal(engine1.save.coins, 0);

  const sanitized = sanitizeSaveData(
    {
      unlockedLevel: 999,
      coins: -500,
      upgrades: { driftAngle: 99, unknownTrack: 3 },
      selectedPaint: 'nonexistent',
      ownedPaints: ['gold', 'fake_paint'],
    },
    20,
    upgradesData
  );
  assert.equal(sanitized.unlockedLevel, 20);
  assert.equal(sanitized.coins, 0);
  assert.equal(sanitized.upgrades.driftAngle, 0);
  assert.equal(sanitized.selectedPaint, 'crimson');
  assert.deepEqual(sanitized.ownedPaints.sort(), ['crimson', 'gold']);

  const throwingStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
  const engine2 = new DriftEngine(levelsData, upgradesData, throwingStorage);
  assert.equal(engine2.save.unlockedLevel, 1);
  assert.doesNotThrow(() => engine2._persistSave());
});

test('Edge Case 9 & 10: Out-of-bounds level clamps safely & finish emits once', () => {
  const engine = new DriftEngine(levelsData, upgradesData);
  engine.loadLevel(-5);
  assert.equal(engine.level.id, 1);
  engine.loadLevel(999);
  assert.equal(engine.level.id, 20);

  engine.loadLevel(1);
  engine.startRun();
  engine.run.timeRemaining = 0.01;
  engine.run.distance = 20;

  const r1 = engine.step(0.05);
  assert.equal(r1.snapshot.status, 'lost');
  assert.equal(r1.snapshot.failReason, 'timeout');
  assert.equal(r1.events.filter((e) => e.type === 'level_failed').length, 1);

  // Subsequent ticks must not re-emit level_failed
  const r2 = engine.step(0.05);
  assert.equal(r2.events.length, 0);
});

test('Garage upgrades, wheels, underglow, paint & Nitro boost work and persist cleanly', () => {
  const mem = createMemoryStorage();
  const engine = new DriftEngine(levelsData, upgradesData, mem);
  engine.save.coins = 1500;

  const up1 = engine.buyUpgrade('engineSpeed');
  assert.equal(up1.ok, true);
  assert.equal(up1.tier, 1);

  const up2 = engine.buyUpgrade('wheelsGrip');
  assert.equal(up2.ok, true);

  const wheelOk = engine.buyOrSelectWheel('chrome_mesh');
  assert.equal(wheelOk.ok, true);
  assert.equal(engine.save.selectedWheel, 'chrome_mesh');

  const glowOk = engine.buyOrSelectUnderglow('cyan');
  assert.equal(glowOk.ok, true);
  assert.equal(engine.save.selectedUnderglow, 'cyan');

  const paintOk = engine.buyOrSelectPaint('cobalt');
  assert.equal(paintOk.ok, true);
  assert.equal(engine.save.selectedPaint, 'cobalt');

  // Verify One-Click Nitro Boost: blocked below 50%, latches >= 50%, burns to 0% without holding, then refills
  engine.loadLevel(1);
  engine.startRun();
  engine.run.nitro = 0.45;
  assert.equal(engine.triggerNitro(), false, 'NOS must not activate below 50%');
  assert.equal(engine.run.isBoosting, false);

  engine.run.nitro = 0.60;
  const speedBefore = engine.run.speed;
  assert.equal(engine.triggerNitro(), true, 'NOS must activate with one click at >= 50%');
  assert.equal(engine.run.isBoosting, true);

  // Release all inputs — NOS must keep burning all the way to 0%
  engine.clearInputs();
  let peakSpeed = speedBefore;
  let reachedZero = false;
  for (let i = 0; i < 120; i++) {
    const res = engine.step(0.03);
    if (res.snapshot.speed > peakSpeed) peakSpeed = res.snapshot.speed;
    if (res.events.some((e) => e.type === 'nitro_end')) {
      reachedZero = true;
      break;
    }
  }
  assert.ok(peakSpeed > speedBefore + 8, 'One-click NOS must surge speed noticeably');
  assert.equal(reachedZero, true, 'One-click NOS must burn continuously down to 0%');
  assert.equal(engine.run.isBoosting, false);
  assert.equal(engine.run.nitro, 0);

  // Subsequent ticks must start refilling from 0%
  engine.step(0.05);
  assert.ok(engine.run.nitro > 0, 'NOS must begin refilling after reaching 0%');

  // Reload from storage and verify persistence
  const reloaded = new DriftEngine(levelsData, upgradesData, mem);
  assert.equal(reloaded.save.upgrades.engineSpeed, 1);
  assert.equal(reloaded.save.upgrades.wheelsGrip, 1);
  assert.equal(reloaded.save.selectedWheel, 'chrome_mesh');
  assert.equal(reloaded.save.selectedUnderglow, 'cyan');
  assert.equal(reloaded.save.selectedPaint, 'cobalt');
});

test('Heading-driven steering moves smoothly in exact travel direction without over-cutting or under-cutting', () => {
  const engine = new DriftEngine(levelsData, upgradesData);
  engine.loadLevel(1);
  engine.startRun();

  // Hold right steer smoothly for 0.55s on straight opening section
  engine.setInput({ right: true });
  let snap;
  for (let i = 0; i < 66; i++) {
    snap = engine.step(1 / 120).snapshot;
  }
  assert.ok(snap.carHeading > 0.12 && snap.carHeading < 0.36, `expected smooth right carve heading, got ${snap.carHeading}`);
  assert.ok(snap.lateral > 1.8 && snap.lateral < 5.5, `expected balanced lane shift (1.8-5.5m), got ${snap.lateral}`);
  assert.ok(snap.speedKmh >= 120, `expected brisk realistic cruise speed, got ${snap.speedKmh}`);
});
