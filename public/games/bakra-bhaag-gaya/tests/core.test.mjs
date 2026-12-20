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

test('Core Loop: Lasso Bakra, Yank & pull into Khunta Pen, catch all 3 -> Level Victory & unlock Level 2', () => {
  const eng = new BakraEngine(config, null, makeRng(1));
  eng.startLevel(0);
  assert.equal(eng.phase, 'playing');
  assert.equal(eng.bakras.length, 3);

  for (const bk of eng.bakras) {
    eng.player.x = bk.x;
    eng.player.z = bk.z + 1.2;
    eng.lassoCd = 0;
    assert.equal(eng.throwLasso(bk.id), true);
    advance(eng, 0.35);
    assert.equal(eng.tetheredId, bk.id);
    assert.equal(bk.state, 'tethered');

    // Pull straight to Khunta Pen!
    eng.commandClickGround(ARENA.pen.x, ARENA.pen.z);
    assert.equal(eng.player.targetKind, 'pen');
    advance(eng, 2.6);
    if (bk.state === 'tethered') {
      eng.player.yankCd = 0;
      eng.yankRope();
    }
    assert.equal(bk.state, 'tied');
  }

  assert.equal(eng.phase, 'victory');
  assert.equal(eng.tiedCount, 3);
  assert.equal(eng.save.unlockedLevel, 1);
  assert.ok(eng.starsEarned >= 2);
});

test('Edge Case 2 (Tie-Race Priority): Tying Bakra in Khunta Pen wins over same-tick 100% rope tension', () => {
  const eng = new BakraEngine(config, null, makeRng(2));
  eng.startLevel(0);
  const bk = eng.bakras[0];
  bk.state = 'tethered';
  eng.tetheredId = bk.id;
  eng.ropeTension = 0.999; // About to snap on this exact tick!
  bk.x = ARENA.pen.x;
  bk.z = ARENA.pen.z;
  eng.player.x = ARENA.pen.x;
  eng.player.z = ARENA.pen.z + 0.5;

  eng.step(0.04);
  assert.equal(bk.state, 'tied');
  assert.equal(eng.tetheredId, null);
});

test('Edge Case 3: Rope Snap resets tether cleanly with zero ghost ropes', () => {
  const eng = new BakraEngine(config, null, makeRng(3));
  eng.startLevel(1); // Has VIP Dumba
  const vip = eng.bakras.find((b) => b.type === 'vip');
  vip.state = 'tethered';
  eng.tetheredId = vip.id;
  vip.x = -3.0;
  vip.z = 2.8;
  eng.player.x = 2.5;
  eng.player.z = 2.8;
  eng.ropeTension = 0.98;

  eng.drainEvents();
  advance(eng, 0.25);
  assert.equal(eng.tetheredId, null);
  assert.equal(eng.ropeTension, 0);
  assert.equal(vip.state, 'roam');
  assert.ok(eng.drainEvents().some((e) => e.type === 'rope_snapped'));
});

test('Edge Case 4 & 6: Turbo Bakra wall-bonk enters Dizzy state (+35 Stylish Catch), and headbutt grants 1.4s i-frames', () => {
  const eng = new BakraEngine(config, null, makeRng(4));
  eng.startLevel(2); // Level 3 has Turbo Bakra
  const turbo = eng.bakras.find((b) => b.type === 'turbo');
  assert.ok(turbo);

  // 1. Force charge into right wall -> cleanly becomes dizzy!
  turbo.state = 'charge';
  turbo.stateTimer = 1.0;
  turbo.x = ARENA.maxX - 0.35;
  turbo.z = 0.5;
  turbo.chargeDirX = 1;
  turbo.chargeDirZ = 0;
  eng.player.x = -2.0;
  eng.player.z = 2.0;
  eng.step(0.05);
  assert.equal(turbo.state, 'dizzy');

  // Lasso while dizzy -> +35 Stylish Catch!
  eng.player.x = turbo.x - 1.5;
  eng.player.z = turbo.z;
  eng.drainEvents();
  assert.equal(eng.throwLasso(turbo.id), true);
  advance(eng, 0.3);
  assert.equal(eng.stylishCatches, 1);
  assert.ok(eng.drainEvents().some((e) => e.type === 'stylish_catch'));

  // 2. Headbutt hit grants 1.4s invulnerability preventing instant multi-hit death
  eng.tetheredId = null;
  turbo.state = 'charge';
  turbo.stateTimer = 1.0;
  turbo.x = eng.player.x;
  turbo.z = eng.player.z;
  turbo.chargeDirX = 1;
  turbo.chargeDirZ = 0;
  eng.step(0.04);
  assert.equal(eng.hearts, 2);
  assert.ok(eng.player.invulnTimer > 1.2);
});

test('Edge Case 5: Chara Bait lures nearby Bakras & enforces strict cooldown', () => {
  const eng = new BakraEngine(config, null, makeRng(5));
  eng.startLevel(0);
  eng.player.x = 0;
  eng.player.z = 1.0;
  eng.player.facing = 0;

  assert.equal(eng.tossChara(), true);
  assert.ok(eng.chara !== null);
  assert.equal(eng.tossChara(), false, 'cooldown blocks spam');

  const bk = eng.bakras[0];
  bk.x = eng.chara.x + 1.5;
  bk.z = eng.chara.z;
  advance(eng, 0.4);
  assert.equal(bk.state, 'lured');
});

test('Click-from-distance on runaway Bakra auto-runs and auto-lassos on arrival + Eid Fever zero-snap', () => {
  const eng = new BakraEngine(config, null, makeRng(6));
  eng.startLevel(0);
  const bk = eng.bakras[0];
  bk.x = 3.5;
  bk.z = 0.2;
  bk.vx = 0;
  bk.vz = 0;
  eng.player.x = -3.0;
  eng.player.z = 2.0;

  eng.commandClickGround(bk.x - 0.3, bk.z + 0.2);
  assert.equal(eng.player.targetKind, 'bakra');
  assert.equal(eng.player.targetBakraId, bk.id);

  advance(eng, 1.5);
  assert.ok(eng.tetheredId === bk.id || eng.lassoFlight !== null, 'auto-ran into range and threw lasso');

  // Eid Fever guarantees 0 tension scale
  eng.feverTimer = 5.0;
  assert.equal(eng.getTensionScale(), 0);
});

test('Edge Case 7: Corrupt save data sanitizes safely & upgrades purchase cleanly', () => {
  const clean = sanitizeSave({
    coins: -99,
    unlockedLevel: 500,
    stars: { 0: 9, 1: -2 },
    upgrades: { rope: 99, chara: 'oops' },
    outfitsOwned: ['fake'],
    outfit: 'invalid',
  }, config);
  assert.equal(clean.coins, 0);
  assert.equal(clean.unlockedLevel, 19);
  assert.equal(clean.stars[0], 3);
  assert.equal(clean.stars[1], 0);
  assert.equal(clean.upgrades.rope, 3);
  assert.equal(clean.upgrades.chara, 0);
  assert.equal(clean.outfit, 'teal');

  const eng = new BakraEngine(config, { coins: 300 }, makeRng(7));
  assert.equal(eng.buyUpgrade('rope'), true);
  assert.equal(eng.save.upgrades.rope, 1);
  assert.ok(upgradeCost(config.upgrades[0], 1) > upgradeCost(config.upgrades[0], 0));
});
