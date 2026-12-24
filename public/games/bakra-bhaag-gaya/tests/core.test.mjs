import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { BakraEngine, ARENA, sanitizeSave, upgradeCost } from '../src/core/BakraEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/levels.json'), 'utf8'));

function makeRng(seed = 17) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function advance(eng, seconds, stepDt = 0.04) {
  let rem = seconds;
  while (rem > 0) {
    const dt = Math.min(stepDt, rem);
    eng.step(dt);
    rem -= dt;
  }
}

test('Limited Ropes: Starts at bakras + 2, consumes on throw, rewards +1 on 2x streak & Rope Pickup', () => {
  const eng = new BakraEngine(config, null, makeRng(1));
  eng.startLevel(0); // 3 bakras -> 5 starting ropes!
  assert.equal(eng.ropes, 5);

  for (const bk of eng.bakras) {
    // Move close (<2.2u) so Bakra cannot juke
    eng.player.x = bk.x;
    eng.player.z = bk.z + 1.1;
    eng.lassoCd = 0;
    const before = eng.ropes;
    assert.equal(eng.throwLasso(bk.id), true);
    assert.equal(eng.ropes, before - 1);
    advance(eng, 0.35);
    assert.equal(eng.tetheredId, bk.id);

    eng.commandClickGround(ARENA.pen.x, ARENA.pen.z);
    for (let step = 0; step < 5 && bk.state === 'tethered'; step++) {
      advance(eng, 0.7);
      if (bk.state === 'tethered') {
        eng.player.yankCd = 0;
        eng.yankRope();
      }
    }
    assert.equal(bk.state, 'tied');
  }

  assert.equal(eng.phase, 'victory');
  assert.equal(eng.tiedCount, 3);
  assert.ok(eng.ropes >= 3, 'earned at least +1 bonus rope from 2x clean streak');

  // Verify Rope Pickup bundle awards +1 rope when walked over
  eng.startLevel(0);
  const startRopes = eng.ropes;
  eng.ropePickup = { x: 0, z: 1.0, timer: 10 };
  eng.player.x = 0;
  eng.player.z = 1.0;
  eng.step(0.04);
  assert.equal(eng.ropes, startRopes + 1);
  assert.equal(eng.ropePickup, null);
});

test('Naughty Juke & Pack Bodyguard: Distant throw can juke unless Chara-lured; free Bakra charges while player tethers another', () => {
  // Deterministic rng returning 0.05 (< jukeChance) to test juke cleanly
  const lowRng = () => 0.05;
  const eng = new BakraEngine(config, null, lowRng);
  eng.startLevel(0);
  const bk0 = eng.bakras[0];
  bk0.x = 0;
  bk0.z = -0.6;
  eng.player.x = 0;
  eng.player.z = 2.4; // 3.0u away (>2.2u juke threshold)

  eng.drainEvents();
  assert.equal(eng.throwLasso(bk0.id), true);
  advance(eng, 0.3);
  assert.equal(eng.tetheredId, null, 'naughty bakra juked distant throw!');
  assert.ok(eng.drainEvents().some((e) => e.type === 'bakra_juked'));

  // Now tether bk0 from close range and verify bk1 launches a pack bodyguard attack ("BHAI KO CHHOR!")
  eng.player.x = bk0.x;
  eng.player.z = bk0.z + 1.0;
  eng.lassoCd = 0;
  eng.throwLasso(bk0.id);
  advance(eng, 0.3);
  assert.equal(eng.tetheredId, bk0.id);

  const bk1 = eng.bakras[1];
  bk1.x = eng.player.x + 2.2;
  bk1.z = eng.player.z;
  eng.backupCd = 0;
  eng.drainEvents();
  eng.step(0.04);
  assert.equal(bk1.state, 'windup');
  assert.ok(eng.drainEvents().some((e) => e.type === 'turbo_windup' && e.backup === true));
});

test('Bakra Poo Hazard: Stepping on dropped poo pile hurts player (-1 Heart) and clears pile', () => {
  const eng = new BakraEngine(config, null, makeRng(3));
  eng.startLevel(0);
  const bk = eng.bakras[0];
  bk.x = -1.5;
  bk.z = 1.0;
  bk.pooCd = 0.01;
  eng.player.x = 2.0;
  eng.player.z = 2.0;

  eng.step(0.05);
  assert.equal(eng.poos.length, 1);

  // Step onto poo!
  const po = eng.poos[0];
  eng.player.x = po.x;
  eng.player.z = po.z;
  eng.step(0.04);
  assert.equal(eng.hearts, 2);
  assert.equal(eng.poos.length, 0);
});

test('Smelly Susu Bakra + Mask Pickup + BOO BAKRA Rapid Breath Drain!', () => {
  const eng = new BakraEngine(config, null, makeRng(4));
  eng.startLevel(2); // Level 3 has BOO BAKRA!
  const boo = eng.bakras.find((b) => b.type === 'boo');
  assert.ok(boo);
  assert.equal(boo.smelly, true);
  assert.ok(eng.maskPickup !== null, 'Mask pickup spawned automatically for Boo Bakra');

  // 1. Tether Boo Bakra WITHOUT Mask -> breath drains rapidly & costs 1 Heart!
  eng.maskPickup = null;
  eng.player.maskTimer = 0;
  boo.state = 'tethered';
  eng.tetheredId = boo.id;
  boo.x = 0;
  boo.z = 2.0;
  eng.player.x = 0;
  eng.player.z = 2.6;
  advance(eng, 3.0);
  assert.equal(eng.hearts, 2, 'Boo Bakra stink drained breath and damaged unmasked player');

  // 2. Equip Mask -> 100% immune to Boo Bakra stink!
  eng.player.invulnTimer = 0;
  eng.player.maskTimer = 12.0;
  eng.player.breath = 1.0;
  const hBefore = eng.hearts;
  advance(eng, 3.0);
  assert.equal(eng.hearts, hBefore);
  assert.equal(eng.player.breath, 1.0);

  // 3. Normal Desi Bakra staying free >= 18s does Susu & turns smelly!
  const desi = eng.bakras.find((b) => b.type === 'desi');
  desi.state = 'roam';
  desi.smelly = false;
  desi.freeTime = 17.98;
  eng.step(0.05);
  assert.equal(desi.smelly, true);
  assert.ok(eng.susus.length >= 1);
});

test('Edge Case 2 & 3: Pen Tie beats 100% tension, Rope Snap resets tether cleanly, Turbo Wall-Bonk Dizzy refunds +1 rope', () => {
  const eng = new BakraEngine(config, null, makeRng(5));
  eng.startLevel(3); // Has Turbo Bakra
  const bk = eng.bakras[0];
  bk.state = 'tethered';
  eng.tetheredId = bk.id;
  eng.ropeTension = 0.999;
  bk.x = ARENA.pen.x;
  bk.z = ARENA.pen.z;
  eng.player.x = ARENA.pen.x;
  eng.player.z = ARENA.pen.z + 0.5;
  eng.step(0.04);
  assert.equal(bk.state, 'tied');

  // Turbo wall-bonk dizzy -> catch refunds +1 rope!
  const turbo = eng.bakras.find((b) => b.type === 'turbo');
  turbo.state = 'charge';
  turbo.stateTimer = 1.0;
  turbo.x = ARENA.maxX - 0.35;
  turbo.z = 0.5;
  turbo.chargeDirX = 1;
  turbo.chargeDirZ = 0;
  eng.step(0.05);
  assert.equal(turbo.state, 'dizzy');

  const ropesBefore = eng.ropes;
  eng.player.x = turbo.x - 1.2;
  eng.player.z = turbo.z;
  eng.lassoCd = 0;
  eng.throwLasso(turbo.id);
  advance(eng, 0.3);
  assert.equal(eng.ropes, ropesBefore, 'dizzy catch refunded the thrown rope (+1)');
});

test('Edge Case 7: Corrupt save data sanitizes safely & Mazboot Rassi Lv2 adds extra starting rope', () => {
  const clean = sanitizeSave({ coins: -50, unlockedLevel: 999, upgrades: { rope: 99 } }, config);
  assert.equal(clean.coins, 0);
  assert.equal(clean.unlockedLevel, 19);
  assert.equal(clean.upgrades.rope, 3);
  const eng = new BakraEngine(config, { upgrades: { rope: 2 } }, makeRng(6));
  eng.startLevel(0);
  assert.equal(eng.ropes, 6, '3 bakras + 2 default + 1 Lv2 upgrade = 6 ropes');
  assert.ok(upgradeCost(config.upgrades[0], 1) > upgradeCost(config.upgrades[0], 0));
});
