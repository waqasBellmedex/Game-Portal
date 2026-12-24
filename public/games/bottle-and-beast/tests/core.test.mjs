import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BeastEngine } from '../src/core/BeastEngine.js';
import { parseSafeSave, validateLevelsData } from '../src/core/SchemaValidator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const levelsJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'levels.json'), 'utf8'));

function seededRng(seed = 42) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('levels.json passes strict schema validation with 12 waves', () => {
  const validated = validateLevelsData(levelsJson);
  assert.equal(validated.waves.length, 12);
  assert.equal(validated.bottleSlots.length, 10);
  assert.equal(validated.waves[11].oni.isBoss, true);
});

test('EC-1: circular saw blocker takes precedence over bottle behind it (and on ties)', () => {
  const engine = new BeastEngine(levelsJson, seededRng(1));
  engine.loadWave(4, false);
  const bottle = engine.bottles[0];
  assert.ok(bottle);

  const res = engine.fire([
    { kind: 'bottle', id: bottle.id, distance: 7.0 },
    { kind: 'saw', distance: 4.1 },
  ]);
  assert.equal(res.fired, true);
  assert.equal(res.outcome, 'ricochet');
  assert.equal(engine.bottles.some((b) => b.id === bottle.id), true);
  assert.equal(engine.combo, 1);

  // Exact tie distance -> saw still wins
  const tie = engine.fire([
    { kind: 'bottle', id: bottle.id, distance: 4.1 },
    { kind: 'saw', distance: 4.1 },
  ]);
  assert.equal(tie.outcome, 'ricochet');
  assert.equal(engine.bottles.some((b) => b.id === bottle.id), true);
});

test('EC-2: unlimited reserve auto-reloads when magazine hits 0 (no ammo deadlock)', () => {
  const engine = new BeastEngine(levelsJson, seededRng(2));
  for (let i = 0; i < 12; i++) {
    const r = engine.fire([]);
    assert.equal(r.fired, true);
  }
  assert.equal(engine.ammo, 0);
  assert.equal(engine.reloading, true);

  // Step through reload duration (0.75s)
  for (let i = 0; i < 10; i++) engine.step(0.1);
  assert.equal(engine.reloading, false);
  assert.equal(engine.ammo, engine.config.magSize);
});

test('EC-3: fire input locked during reload, pause, and end states', () => {
  const engine = new BeastEngine(levelsJson, seededRng(3));
  engine.fire([]); // 11/12
  assert.equal(engine.requestReload(), true);
  assert.equal(engine.fire([]).fired, false);
  assert.equal(engine.fire([]).outcome, 'locked');

  // Complete reload, then verify pause blocks fire & step
  for (let i = 0; i < 10; i++) engine.step(0.1);
  const tBefore = engine.timeLeft;
  engine.step(0.5, true);
  assert.equal(engine.timeLeft, tBefore);
  assert.equal(engine.fire([], true).outcome, 'locked');

  // Force game_over via timeout and verify lock
  engine.timeLeft = 0.05;
  engine.step(0.1);
  assert.equal(engine.state, 'game_over');
  assert.equal(engine.failReason, 'timeout');
  assert.equal(engine.fire([]).outcome, 'locked');
});

test('EC-4: final-shot wave clear takes precedence over timeout & zero hearts', () => {
  const engine = new BeastEngine(levelsJson, seededRng(4));
  // Shatter all but last bottle
  while (engine.bottlesShattered < engine.bottlesQuota - 1) {
    if (engine.bottles.length === 0) engine.step(0.1);
    const b = engine.bottles[0];
    engine.fire([{ kind: 'bottle', id: b.id, distance: 5 }]);
    if (engine.reloading) for (let i = 0; i < 10; i++) engine.step(0.1);
  }
  if (engine.bottles.length === 0) engine.step(0.1);
  const lastBottle = engine.bottles[0];
  engine.timeLeft = 0.01;
  engine.hearts = 1;
  const scoreBefore = engine.score;
  const finalShot = engine.fire([{ kind: 'bottle', id: lastBottle.id, distance: 5 }]);
  assert.equal(finalShot.outcome, 'bottle');
  assert.equal(engine.state, 'wave_clear');
  assert.ok(engine.score > scoreBefore);
});

test('EC-6: invalid levels.json rejected and empty bottle queue recovers safely', () => {
  assert.throws(() => validateLevelsData(null));
  assert.throws(() => validateLevelsData({ ...levelsJson, waves: [] }));
  const badQuota = structuredClone(levelsJson);
  badQuota.waves[0].bottleQuota = 0;
  assert.throws(() => validateLevelsData(badQuota));

  const engine = new BeastEngine(levelsJson, seededRng(5));
  engine.bottles = [];
  engine.bottleRespawnQueue = [];
  engine.step(0.1);
  assert.ok(engine.bottles.length >= 1, 'EC-6 must replenish active bottles if empty');
});

test('EC-7: Flying Oni lunge, knockback, and Turtle prevent unfair double hits', () => {
  const engine = new BeastEngine(levelsJson, seededRng(6));
  engine.loadWave(6, false);
  // Spawn both Oni and Turtle
  for (let i = 0; i < 15; i++) engine.step(0.1);
  assert.ok(engine.oniActive);
  assert.ok(engine.turtleActive);

  // Confirm Oni flies forward along +Z toward the player
  const oniStartZ = engine.oniActive.z;
  engine.step(0.1);
  assert.ok(engine.oniActive.z > oniStartZ, 'Oni must fly forward toward player');

  // Shooting Oni knocks it back along -Z
  const oniBeforeHitZ = engine.oniActive.z;
  engine.fire([{ kind: 'oni', distance: 6 }]);
  assert.ok(engine.oniActive.z < oniBeforeHitZ, 'Shooting Oni must knock it back');

  // Trigger Oni lunge slam damage
  engine.oniActive.z = engine.oniActive.attackZ;
  engine.oniActive.knockbackTimer = 0;
  const ev = engine.step(0.1);
  assert.equal(ev.some((e) => e.type === 'player_hit' && e.source === 'oni'), true);
  assert.equal(engine.hearts, 2);
  assert.equal(engine.oniActive.z, engine.oniActive.startZ);

  // Turtle bites same frame while invulnerable -> no double heart loss!
  engine.turtleActive.z = engine.turtleActive.attackZ;
  engine.step(0.05);
  assert.equal(engine.hearts, 2);

  // Turtle shell = 0.5 dmg, face = 1 dmg + knockback
  const hpBefore = engine.turtleActive.hp;
  const zBefore = engine.turtleActive.z;
  engine.fire([{ kind: 'turtle_shell', distance: 6 }]);
  assert.equal(engine.turtleActive.hp, hpBefore - 0.5);
  engine.fire([{ kind: 'turtle_face', distance: 6 }]);
  assert.equal(engine.turtleActive.hp, hpBefore - 1.5);
  assert.ok(engine.turtleActive.z < zBefore);
});

test('Thrown cursed bottles spawn on Wave 5+, shatter for bonus mid-air, and hurt on miss', () => {
  const engine = new BeastEngine(levelsJson, seededRng(9));
  engine.loadWave(5, false);
  // Step until Oni spawns and throws a cursed bottle
  let thrown = false;
  for (let i = 0; i < 60; i++) {
    const evs = engine.step(0.1);
    if (evs.some((e) => e.type === 'oni_throw')) {
      thrown = true;
      break;
    }
  }
  assert.equal(thrown, true, 'Oni must throw a cursed bottle on Wave 5');
  assert.equal(engine.thrownBottles.length, 1);

  // Shooting the thrown bottle mid-air destroys it and gives bonus points
  const tb = engine.thrownBottles[0];
  const scoreBefore = engine.score;
  const shot = engine.fire([{ kind: 'thrown_bottle', id: tb.id, distance: 4 }]);
  assert.equal(shot.outcome, 'thrown_bottle');
  assert.equal(engine.thrownBottles.length, 0);
  assert.ok(engine.score >= scoreBefore + 150);

  // Letting another thrown bottle hit player reduces hearts by 1
  engine.invulnTimer = 0;
  engine.oniActive.throwTimer = 0.05;
  engine.step(0.1);
  assert.ok(engine.thrownBottles.length >= 1);
  let hitEv = false;
  for (let i = 0; i < 40; i++) {
    const evs = engine.step(0.1);
    if (evs.some((e) => e.type === 'player_hit' && e.source === 'thrown_bottle')) {
      hitEv = true;
      break;
    }
  }
  assert.equal(hitEv, true, 'Missed cursed bottle must hurt player');
  assert.equal(engine.hearts, 2);
});

test('3-bottle streak grants +2 bonus ammo capped at magazine max', () => {
  const engine = new BeastEngine(levelsJson, seededRng(7));
  // Spend 4 shots so ammo drops to 8
  for (let i = 0; i < 4; i++) engine.fire([]);
  assert.equal(engine.ammo, 8);
  for (let s = 0; s < 3; s++) {
    if (engine.bottles.length === 0) engine.step(0.1);
    const r = engine.fire([{ kind: 'bottle', id: engine.bottles[0].id, distance: 5 }]);
    if (s === 2) {
      assert.equal(r.ammoBonus, 2);
      // 8 - 3 + 2 = 7
      assert.equal(engine.ammo, 7);
    }
  }
});

test('Wave 12 victory triggers after clearing bottles, Oni Lord, and Dragon Turtles', () => {
  const engine = new BeastEngine(levelsJson, seededRng(8));
  engine.loadWave(12, true);
  // Clear bottle quota
  while (engine.bottlesShattered < engine.bottlesQuota) {
    if (engine.reloading) for (let i = 0; i < 10; i++) engine.step(0.1);
    if (engine.bottles.length === 0) engine.step(0.1);
    engine.fire([{ kind: 'bottle', id: engine.bottles[0].id, distance: 5 }]);
  }
  // Spawn and defeat Oni Lord
  for (let i = 0; i < 10; i++) engine.step(0.1);
  assert.ok(engine.oniActive?.isBoss);
  while (engine.oniActive) {
    if (engine.reloading) for (let i = 0; i < 10; i++) engine.step(0.1);
    engine.fire([{ kind: 'oni', distance: 8 }]);
  }
  // Spawn and defeat both Dragon Turtles
  let guard = 0;
  while ((engine.turtleRemaining > 0 || engine.turtleActive) && guard < 200) {
    guard++;
    engine.step(0.1);
    if (engine.turtleActive) {
      if (engine.reloading) for (let i = 0; i < 10; i++) engine.step(0.1);
      engine.fire([{ kind: 'turtle_face', distance: 6 }]);
    }
  }
  assert.equal(engine.state, 'victory');
});

test('EC-9: parseSafeSave handles corrupt JSON, NaN, negatives, and overflow safely', () => {
  assert.deepEqual(parseSafeSave('{broken'), { highestWave: 1, bestScore: 0, muted: false });
  assert.deepEqual(parseSafeSave(null), { highestWave: 1, bestScore: 0, muted: false });
  assert.deepEqual(
    parseSafeSave({ highestWave: 99, bestScore: -50, muted: 'yes' }, 12),
    { highestWave: 12, bestScore: 0, muted: false }
  );
  assert.deepEqual(
    parseSafeSave({ highestWave: 5.9, bestScore: 12345.7, muted: true }, 12),
    { highestWave: 5, bestScore: 12345, muted: true }
  );
});
