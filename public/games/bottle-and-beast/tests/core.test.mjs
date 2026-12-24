import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BeastEngine } from '../src/core/BeastEngine.js';
import { getMagCapacityForLevel, getNextMagUpgradeCost, parseSafeSave, validateLevelsData } from '../src/core/SchemaValidator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const levelsJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'levels.json'), 'utf8'));

function seededRng(seed = 42) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('levels.json v2 passes schema validation with staged evil intros and rising speed', () => {
  const validated = validateLevelsData(levelsJson);
  assert.equal(validated.waves.length, 12);

  // Staged introductions: not all evils dumped at once!
  assert.equal(validated.waves[0].oni.enabled || validated.waves[0].turtle.enabled || validated.waves[0].saw.enabled, false);
  assert.equal(validated.waves[2].turtle.enabled, true);
  assert.equal(validated.waves[2].oni.enabled, false);
  assert.equal(validated.waves[2].saw.enabled, false);
  assert.equal(validated.waves[4].saw.enabled, true);
  assert.equal(validated.waves[4].oni.enabled, false);
  assert.equal(validated.waves[5].oni.enabled, true);
  assert.equal(validated.waves[5].turtle.enabled, false);
  assert.equal(validated.waves[11].oni.isBoss, true);

  // Flying bottle flight speed increases (duration shrinks) level by level
  assert.ok(validated.waves[0].flyingFlightSeconds > validated.waves[4].flyingFlightSeconds);
  assert.ok(validated.waves[4].flyingFlightSeconds > validated.waves[11].flyingFlightSeconds);
});

test('Level 1 splits quota into half courtyard + half incoming flying bottles', () => {
  const engine = new BeastEngine(levelsJson, seededRng(1));
  assert.equal(engine.courtyardQuota, 5);
  assert.equal(engine.flyingQuota, 5);

  let spawned = false;
  for (let i = 0; i < 30; i++) {
    const evs = engine.step(0.1);
    if (evs.some((e) => e.type === 'flying_bottle_spawn')) {
      spawned = true;
      break;
    }
  }
  assert.equal(spawned, true, 'Flying bottles must appear right from Level 1');
  assert.ok(engine.thrownBottles.length >= 1);

  // Shooting flying bottle mid-air counts toward flyingQuota & grants coins
  const tb = engine.thrownBottles[0];
  const r = engine.fire([{ kind: 'thrown_bottle', id: tb.id, distance: 4 }]);
  assert.equal(r.outcome, 'thrown_bottle');
  assert.equal(engine.flyingShattered, 1);
  assert.ok(r.coins >= 10);
});

test('Destructible incoming Circular Saw flies forward, knocks back, and crashes at 0 HP', () => {
  const engine = new BeastEngine(levelsJson, seededRng(2));
  engine.loadWave(5, false);
  for (let i = 0; i < 20; i++) engine.step(0.1);
  assert.ok(engine.sawActive);

  const zStart = engine.sawActive.z;
  engine.step(0.2);
  assert.ok(engine.sawActive.z > zStart, 'Saw must fly straight toward player');

  const zBeforeHit = engine.sawActive.z;
  const hit = engine.fire([{ kind: 'saw', distance: 5 }]);
  assert.equal(hit.outcome, 'saw_hit');
  assert.ok(engine.sawActive.z < zBeforeHit, 'Hitting saw must push it back');

  // Crash the saw!
  while (engine.sawActive) {
    if (engine.reloading) for (let i = 0; i < 10; i++) engine.step(0.1);
    engine.fire([{ kind: 'saw', distance: 5 }]);
  }
  assert.equal(engine.sawRemaining, 1);
  assert.ok(engine.waveCoins >= engine.config.coins.saw);
});

test('Dragon Turtle walks in open center lane, breathes fire when near, and face shot interrupts fire', () => {
  const engine = new BeastEngine(levelsJson, seededRng(3));
  engine.loadWave(3, false);
  for (let i = 0; i < 20; i++) engine.step(0.1);
  assert.ok(engine.turtleActive);
  assert.ok(Math.abs(engine.turtleActive.x) <= 0.65, 'Dragon must stay in open center lane (not behind pillars)');

  // Advance dragon into fire range
  engine.turtleActive.z = engine.turtleActive.fireStartZ + 0.1;
  engine.turtleActive.knockbackTimer = 0;
  engine.step(0.1);
  assert.equal(engine.turtleActive.breathingFire, true);

  // Face shot pushes back out of fire range & stops breath
  const f = engine.fire([{ kind: 'turtle_face', distance: 5 }]);
  assert.equal(f.outcome, 'turtle_face');
  assert.equal(engine.turtleActive.breathingFire, false);

  // Letting fire charge finish damages player
  engine.turtleActive.z = engine.turtleActive.fireStartZ + 0.2;
  engine.turtleActive.knockbackTimer = 0;
  engine.step(0.1);
  engine.turtleActive.fireChargeTimer = 0.02;
  const evs = engine.step(0.1);
  assert.equal(evs.some((e) => e.type === 'player_hit' && e.source === 'dragon_fire'), true);
  assert.equal(engine.hearts, 2);
});

test('EC-2 & EC-3: unlimited reserve auto-reloads and reload/pause/end states lock input', () => {
  const engine = new BeastEngine(levelsJson, seededRng(4));
  for (let i = 0; i < 12; i++) engine.fire([]);
  assert.equal(engine.ammo, 0);
  assert.equal(engine.reloading, true);
  assert.equal(engine.fire([]).outcome, 'locked');
  for (let i = 0; i < 10; i++) engine.step(0.1);
  assert.equal(engine.ammo, engine.magSize);

  const tBefore = engine.timeLeft;
  engine.step(0.5, true);
  assert.equal(engine.timeLeft, tBefore);
  assert.equal(engine.fire([], true).outcome, 'locked');
});

test('EC-4: final-shot wave clear takes precedence over timeout & zero hearts', () => {
  const engine = new BeastEngine(levelsJson, seededRng(5));
  while (engine.flyingShattered < engine.flyingQuota) {
    if (engine.reloading) for (let i = 0; i < 10; i++) engine.step(0.1);
    if (engine.thrownBottles.length === 0) engine.step(0.1);
    else engine.fire([{ kind: 'thrown_bottle', id: engine.thrownBottles[0].id, distance: 4 }]);
  }
  while (engine.courtyardShattered < engine.courtyardQuota - 1) {
    if (engine.reloading) for (let i = 0; i < 10; i++) engine.step(0.1);
    if (engine.bottles.length === 0) engine.step(0.1);
    engine.fire([{ kind: 'bottle', id: engine.bottles[0].id, distance: 5 }]);
  }
  if (engine.bottles.length === 0) engine.step(0.1);
  engine.timeLeft = 0.01;
  engine.hearts = 1;
  engine.fire([{ kind: 'bottle', id: engine.bottles[0].id, distance: 5 }]);
  assert.equal(engine.state, 'wave_clear');
});

test('Coins & magazine capacity upgrade economy matches ~Level 5 unlock target', () => {
  const cfg = validateLevelsData(levelsJson).config;
  const firstCost = getNextMagUpgradeCost(cfg, 0);
  assert.equal(firstCost, 1150);
  assert.equal(getMagCapacityForLevel(cfg, 0), 12);
  assert.equal(getMagCapacityForLevel(cfg, 1), 15);
  assert.equal(getMagCapacityForLevel(cfg, 5), 27);
  assert.equal(getNextMagUpgradeCost(cfg, 5), null);

  // Sum approximate coins earned clearing Levels 1..5
  let total = 0;
  for (let w = 1; w <= 5; w++) {
    const wave = levelsJson.waves[w - 1];
    const fly = Math.floor(wave.bottleQuota * wave.flyingBottleShare);
    const ground = wave.bottleQuota - fly;
    total += ground * cfg.coins.bottle + fly * cfg.coins.flyingBottle;
    total += (wave.turtle.enabled ? wave.turtle.count * cfg.coins.turtle : 0);
    total += (wave.saw.enabled ? wave.saw.count * cfg.coins.saw : 0);
    total += (wave.oni.enabled ? wave.oni.count * cfg.coins.oni : 0);
    total += cfg.coins.levelClearBase + w * cfg.coins.levelClearPerWave;
  }
  assert.ok(total >= firstCost && total <= firstCost * 1.25, `Expected L1-5 coins (${total}) near ${firstCost}`);
});

test('EC-9: parseSafeSave validates coins, magLevel, highestWave, bestScore safely', () => {
  assert.deepEqual(parseSafeSave('{broken'), { highestWave: 1, bestScore: 0, coins: 0, magLevel: 0, muted: false });
  assert.deepEqual(
    parseSafeSave({ highestWave: 99, bestScore: -10, coins: -5, magLevel: 99, muted: 'nope' }, 12, 5),
    { highestWave: 12, bestScore: 0, coins: 0, magLevel: 5, muted: false }
  );
  assert.deepEqual(
    parseSafeSave({ highestWave: 4, bestScore: 5500, coins: 1200, magLevel: 1, muted: true }, 12, 5),
    { highestWave: 4, bestScore: 5500, coins: 1200, magLevel: 1, muted: true }
  );
});
