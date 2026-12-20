import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PithooEngine, ARENA, sanitizeSave, upgradeCost } from '../src/core/PithooEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/levels.json'), 'utf8'));

function makeRng(seed = 42) {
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

test('Phase A Strike: Gold Rocket smashes 7-stone tower into Scramble with all 7 stones clamped in bounds', () => {
  const eng = new PithooEngine(config, null, makeRng(1));
  eng.startMatch(0);
  assert.equal(eng.phase, 'strike');
  assert.equal(eng.stackedCount, 7);

  assert.equal(eng.throwStrike(0.0, 0.65), true);
  advance(eng, 0.6);

  assert.equal(eng.phase, 'scramble');
  assert.equal(eng.stackedCount, 0);
  const inv = eng.getStoneInventoryCount();
  assert.equal(inv.ground, 7);
  assert.equal(inv.total, 7);
  for (const st of eng.stones) {
    assert.ok(st.x >= ARENA.minX && st.x <= ARENA.maxX, 'stone x in arena');
    assert.ok(st.z >= ARENA.minZ && st.z <= ARENA.maxZ, 'stone z in arena');
  }
  const evs = eng.drainEvents();
  assert.ok(evs.some((e) => e.type === 'tower_smashed' && e.gold === true));
});

test('Edge Case 1 & 3: Aunty Window Overthrow triggers panic + puddle, and 3 missed strikes cleanly Game Over', () => {
  const eng = new PithooEngine(config, null, makeRng(2));
  eng.startMatch(0);

  // Strike 1: Wild overthrow -> Aunty window!
  assert.equal(eng.throwStrike(0.92, 0.97), true);
  advance(eng, 0.7);
  assert.equal(eng.strikesLeft, 2);
  assert.equal(eng.aunty.mood, 'angry');
  assert.ok(eng.aunty.puddle !== null);
  assert.ok(eng.auntyPanicTimer > 0);
  // Wait out panic duck
  advance(eng, 2.6);

  // Strike 2: Miss
  assert.equal(eng.throwStrike(0.65, 0.1), true);
  advance(eng, 0.6);
  assert.equal(eng.strikesLeft, 1);

  // Strike 3: Miss -> clean gameover (no softlock)
  assert.equal(eng.throwStrike(-0.65, 0.1), true);
  advance(eng, 0.6);
  assert.equal(eng.strikesLeft, 0);
  assert.equal(eng.phase, 'gameover');
  assert.equal(eng.failReason, 'missed_strikes');
});

test('Phase B Core Loop: Auto-pickup, carry upgrade (1 -> 2 stones), auto-stack & PITHOO GOL GARAM victory', () => {
  const eng = new PithooEngine(config, { coins: 500 }, makeRng(3));
  assert.equal(eng.getCarryCapacity(), 1);
  assert.equal(eng.buyUpgrade('hands'), true);
  assert.equal(eng.buyUpgrade('hands'), true);
  assert.equal(eng.getCarryCapacity(), 2);

  eng.startMatch(0);
  eng.throwStrike(0, 0.65);
  advance(eng, 0.6);
  assert.equal(eng.phase, 'scramble');

  // Freeze rivals out of way so we cleanly verify pickup & stack
  for (const r of eng.rivals) r.knockdownTimer = 20;

  while (eng.stackedCount < 7 && eng.phase === 'scramble') {
    const nextStone = eng.stones.find((s) => s.state === 'ground');
    if (nextStone && eng.player.carrying.length < eng.getCarryCapacity()) {
      eng.player.x = nextStone.x;
      eng.player.z = nextStone.z;
      eng.step(0.04);
    } else {
      eng.player.x = 0;
      eng.player.z = 0;
      advance(eng, 0.35);
    }
  }

  assert.equal(eng.phase, 'victory');
  assert.equal(eng.stackedCount, 7);
  assert.ok(eng.starsEarned >= 2);
  assert.equal(eng.save.unlockedMatch, 1);
});

test('Edge Case 2 (Tie Race): 7th stone stacking takes victory priority over same-tick ball hit', () => {
  const eng = new PithooEngine(config, { upgrades: { hands: 3 } }, makeRng(4));
  eng.startMatch(0);
  eng.throwStrike(0, 0.65);
  advance(eng, 0.6);

  // Set 6 stones already stacked, player holding the 7th inside the circle with 1 heart left
  eng.hearts = 1;
  eng.stackedCount = 6;
  eng.stones.forEach((st, i) => {
    if (i < 6) { st.state = 'stacked'; st.x = 0; st.z = 0; }
    else { st.state = 'carried'; st.carrierId = 'player'; }
  });
  eng.player.carrying = [6];
  eng.player.x = 0;
  eng.player.z = 0;
  eng.player.stackHold = 0.2;

  // Ball flying straight into player on the exact same tick!
  eng.ball.state = 'flying';
  eng.ball.x = 0.05;
  eng.ball.z = 0.05;
  eng.ball.vx = -5;
  eng.ball.vz = 0;

  eng.step(0.04);
  assert.equal(eng.phase, 'victory');
  assert.equal(eng.hearts, 1);
});

test('Edge Case 5 & 6: Stylish Slow-Mo Dodge charges Garam Mode, respects cooldown, and hit drops stones conserving total=7', () => {
  const eng = new PithooEngine(config, null, makeRng(5));
  eng.startMatch(0);
  eng.throwStrike(0, 0.65);
  advance(eng, 0.6);

  // Incoming ball near player -> trigger Stylish Slow-Mo Dodge!
  eng.player.x = 0;
  eng.player.z = 1.0;
  eng.ball.state = 'flying';
  eng.ball.x = 1.2;
  eng.ball.z = 1.0;
  eng.ball.vx = -6;
  eng.ball.vz = 0;

  assert.equal(eng.triggerDodge(), true);
  assert.ok(eng.slowMoTimer > 0.3, 'Slow-mo activated');
  assert.equal(eng.garamCharge, 1);
  // Anti-spam cooldown prevents immediate second dodge
  assert.equal(eng.triggerDodge(), false);

  // Wait out invuln + dodge, pick up 1 stone, then get hit -> drops stone inside bounds, total stays 7!
  advance(eng, 2.0);
  const st = eng.stones.find((s) => s.state === 'ground');
  eng.player.x = st.x;
  eng.player.z = st.z;
  eng.step(0.04);
  assert.equal(eng.player.carrying.length, 1);

  eng.ball.state = 'flying';
  eng.ball.x = eng.player.x;
  eng.ball.z = eng.player.z;
  eng.ball.vx = 4;
  eng.ball.vz = 0;
  eng.step(0.04);

  assert.equal(eng.hearts, 2);
  assert.equal(eng.player.carrying.length, 0);
  const inv = eng.getStoneInventoryCount();
  assert.equal(inv.total, 7);
});

test('Edge Case 4 & Comedy Events: Rickshaw blocks ball, Sheru steals ball, and 3.5s Ball Watchdog recovers stray ball', () => {
  const eng = new PithooEngine(config, null, makeRng(6));
  eng.startMatch(1);
  eng.throwStrike(0, 0.65);
  advance(eng, 0.6);

  // Rickshaw moving cover blocks flying tape-ball
  assert.equal(eng.triggerStreetEvent('rickshaw'), true);
  eng.rickshaw.x = 0;
  eng.rickshaw.z = 1.65;
  eng.ball.state = 'flying';
  eng.ball.x = 0;
  eng.ball.z = 1.65;
  eng.ball.vx = 0;
  eng.ball.vz = 5;
  eng.drainEvents();
  eng.step(0.04);
  assert.equal(eng.ball.state, 'loose');
  assert.ok(eng.drainEvents().some((e) => e.type === 'rickshaw_block'));

  // Sheru steals ball for 4.5s then drops it cleanly
  assert.equal(eng.triggerStreetEvent('sheru'), true);
  assert.equal(eng.ball.state, 'dog');
  advance(eng, 4.7);
  assert.equal(eng.sheru.active, false);
  assert.notEqual(eng.ball.state, 'dog');

  // Ball Watchdog: freeze rivals so nobody grabs loose ball for 3.6s -> auto-recovers
  for (const r of eng.rivals) { r.hasBall = false; r.knockdownTimer = 10; }
  eng.ball.state = 'loose';
  eng.ball.ownerId = null;
  eng.ball.looseTimer = 0;
  eng.drainEvents();
  advance(eng, 3.6);
  assert.equal(eng.ball.state, 'held');
  assert.ok(eng.drainEvents().some((e) => e.type === 'ball_recover'));
});

test('Bonus Mode (Match 4 Fielding Showdown): Player tags out all rival runners to win', () => {
  const eng = new PithooEngine(config, null, makeRng(7));
  eng.startMatch(3); // Match 4 = fielding
  assert.equal(eng.phase, 'fielding');
  assert.equal(eng.rivals.length, 3);

  for (const r of eng.rivals) {
    eng.player.throwCd = 0;
    assert.equal(eng.throwFieldingBall(r.x, r.z), true);
    advance(eng, 0.9);
  }
  assert.equal(eng.phase, 'victory');
  assert.ok(eng.rivals.every((r) => r.out));
});

test('Edge Case 8: Corrupt / NaN / negative save data sanitizes safely without crashing', () => {
  const clean = sanitizeSave({
    coins: -500,
    unlockedMatch: 999,
    stars: { 0: 99, 1: -5 },
    upgrades: { joggers: 99, hands: 'bad' },
    outfitsOwned: ['fake'],
    outfit: 'nonexistent',
  }, config);
  assert.equal(clean.coins, 0);
  assert.equal(clean.unlockedMatch, 19);
  assert.equal(clean.stars[0], 3);
  assert.equal(clean.stars[1], 0);
  assert.equal(clean.upgrades.joggers, 3);
  assert.equal(clean.upgrades.hands, 0);
  assert.equal(clean.outfit, 'teal');
  assert.ok(upgradeCost(config.upgrades[0], 0) > 0);
});

test('Gameplay Feel Fix: Smart Dodge always sidesteps & saves from head-on ball, 360° move works, and distant click auto-runs to pick stone', () => {
  const eng = new PithooEngine(config, null, makeRng(9));
  eng.startMatch(0);
  eng.throwStrike(0, 0.65);
  advance(eng, 0.6);
  for (const r of eng.rivals) r.knockdownTimer = 20;

  // 1. Head-on ball flying straight at player along -Z while player is moving straight along +Z
  eng.player.x = 0;
  eng.player.z = 1.5;
  eng.setMoveInput(0, -1); // Moving straight INTO the ball!
  eng.ball.state = 'flying';
  eng.ball.x = 0;
  eng.ball.z = 0.2;
  eng.ball.vx = 0;
  eng.ball.vz = 7.5;

  assert.equal(eng.triggerDodge(), true);
  // Dodge auto-sidesteps perpendicularly (|dodgeDirX| > 0.9) instead of diving along Z into the ball!
  assert.ok(Math.abs(eng.player.dodgeDirX) > 0.9, 'dodge sidestepped perpendicularly out of ball path');
  advance(eng, 0.9);
  assert.equal(eng.hearts, 3, 'player survived head-on ball with 0 damage');
  assert.ok(eng.stylishDodges >= 1, 'awarded stylish slow-mo dodge');

  // 2. Smooth 360° arbitrary angle movement (37 degrees)
  eng.player.x = 0;
  eng.player.z = 0;
  eng.player.vx = 0;
  eng.player.vz = 0;
  const ang = (37 * Math.PI) / 180;
  eng.setMoveInput(Math.cos(ang), Math.sin(ang));
  advance(eng, 0.45);
  const actualAng = Math.atan2(eng.player.z, eng.player.x);
  assert.ok(Math.abs(actualAng - ang) < 0.08, '360° movement followed exact 37° heading');
  eng.setMoveInput(0, 0);

  // 3. Distant click near a stone locks on, auto-runs from far away, and auto-picks it up!
  const targetStone = eng.stones.find((s) => s.state === 'ground');
  for (const s of eng.stones) {
    if (s.id !== targetStone.id) { s.x = -4.2; s.z = -3.0; }
  }
  targetStone.x = 3.2;
  targetStone.z = -2.1;
  eng.player.x = -2.5;
  eng.player.z = 2.0;
  eng.player.carrying = [];
  // Click slightly offset (0.72u away) from the distant stone -> snaps onto stone & auto-runs!
  eng.setMoveTarget(targetStone.x - 0.6, targetStone.z + 0.4);
  assert.equal(eng.player.targetKind, 'stone');
  assert.equal(eng.player.targetStoneId, targetStone.id);

  advance(eng, 2.2);
  assert.equal(eng.player.carrying.includes(targetStone.id), true, 'auto-ran across gali and picked up clicked stone');
});

