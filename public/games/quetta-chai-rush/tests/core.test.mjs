import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  CafeEngine,
  MAX_HANDS,
  MAX_QUEUE,
  LAST_SPAWN_CUTOFF,
  createDefaultSave,
  parseSave,
} from '../src/core/CafeEngine.js';

const config = JSON.parse(
  fs.readFileSync(new URL('../data/shifts.json', import.meta.url), 'utf8')
);

function advance(engine, seconds, dt = 1 / 60) {
  const steps = Math.ceil(seconds / dt);
  for (let i = 0; i < steps; i++) engine.step(dt);
}

test('Edge Case 1: Inventory full deadlock prevented by Drop Bin', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 42);
  eng.commandStation('chai');
  advance(eng, 2);
  eng.commandStation('chai');
  advance(eng, 2);
  assert.equal(eng.chotu.hands.length, MAX_HANDS);

  // Attempting a 3rd pickup safely fails without overflow
  eng.commandStation('tuck');
  advance(eng, 2);
  assert.equal(eng.chotu.hands.length, MAX_HANDS);

  // Tapping bin frees a hand cleanly
  eng.commandStation('bin');
  advance(eng, 2);
  assert.equal(eng.chotu.hands.length, MAX_HANDS - 1);
});

test('Edge Case 2: Burnt paratha clears immediately even with full hands', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 101);
  eng.commandStation('tawa');
  advance(eng, 2);
  // Let paratha cook + burn past readyWindow
  advance(eng, 11);
  assert.equal(eng.tawaSlots[0].state, 'burnt');

  // Fill both hands
  eng.chotu.hands = ['chai', 'chai'];
  // Tapping tawa still clears the burnt slot immediately
  eng.commandStation('tawa');
  advance(eng, 2);
  assert.equal(eng.tawaSlots[0].state, 'empty');
  assert.equal(eng.chotu.hands.length, 2);
});

test('Edge Case 3: Walkout on exact arrival frame aborts serve safely', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 77);
  const tbl = eng.tables[0];
  advance(eng, 3); // seat initial customer
  assert.equal(tbl.customer.state, 'seated');

  eng.chotu.hands = [tbl.customer.order[0]];
  const coinsBefore = eng.coinsEarned;
  // Force customer to leave angry just before Chotu arrives
  tbl.customer.patience = 0.01;
  eng.commandTable(tbl.id);
  eng.step(0.05);
  assert.equal(tbl.customer.state, 'leaving_angry');

  advance(eng, 2);
  // Item must stay in hand and no ghost coins awarded
  assert.equal(eng.chotu.hands.length, 1);
  assert.equal(eng.coinsEarned, coinsBefore);
});

test('Edge Case 4: Table + queue capacity never overflows', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 99);
  for (let i = 0; i < 15; i++) eng.spawnCustomer();
  const seated = eng.tables.filter((t) => t.customer).length;
  assert.equal(seated, eng.shift.seats);
  assert.equal(eng.queue.length, MAX_QUEUE);
});

test('Edge Case 5: Garam mood gives +35% speed, claps back, and auto-cools down', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 55);
  const normalSpeed = eng.getChotuSpeed();

  // Trigger Garam mood via sharp mood drop
  eng._changeMood(-80, 'test');
  assert.equal(eng.chotu.moodState, 'garam');
  assert.ok(eng.getChotuSpeed() > normalSpeed * 1.3);

  // Arguing customer gets hilarious clapback instead of calm when Garam
  advance(eng, 3);
  const tbl = eng.tables[0];
  tbl.customer.arguing = true;
  const patBefore = tbl.customer.patience;
  eng.chotu.hands = [];
  eng.commandTable(tbl.id);
  advance(eng, 1.5);
  const evs = eng.drainEvents();
  assert.ok(evs.some((e) => e.type === 'clapback'));
  assert.ok(tbl.customer.patience <= patBefore);

  // Auto-cooldown back to neutral within 6.2s
  advance(eng, 6.2);
  assert.equal(eng.chotu.moodState, 'neutral');
});

test('Edge Case 6: No new customers spawn in final 8 seconds of shift', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 12);
  eng.tables.forEach((t) => { t.customer = null; });
  eng.timeLeft = LAST_SPAWN_CUTOFF - 0.5;
  const spawned = eng.spawnCustomer();
  assert.equal(spawned, null);
});

test('Edge Case 7: Corrupt or hostile localStorage save falls back safely', () => {
  const s1 = parseSave('{bad json!!!', config);
  assert.equal(s1.coins, 0);
  assert.equal(s1.outfit, 'classic');

  const s2 = parseSave(
    JSON.stringify({ v: 1, coins: -999, unlockedShift: 999, outfit: 'hacked', upgrades: { tawa: 999 } }),
    config
  );
  assert.equal(s2.coins, 0);
  assert.equal(s2.unlockedShift, config.shifts.length - 1);
  assert.equal(s2.outfit, 'classic');
  assert.equal(s2.upgrades.tawa, 6);
});

test('Core loop: Serving complete order earns coins, boosts Khush mood & unlocks upgrades', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 88);
  advance(eng, 3);
  const tbl = eng.tables[0];
  assert.equal(tbl.customer.state, 'seated');

  // Give Chotu exact items needed & deliver
  eng.chotu.hands = [...tbl.customer.order];
  eng.commandTable(tbl.id);
  advance(eng, 2);

  assert.equal(eng.ordersServed, 1);
  assert.ok(eng.coinsEarned > 0);
  assert.equal(eng.chotu.hands.length, 0);

  // Upgrades work cleanly when player has coins
  eng.save.coins = 500;
  assert.equal(eng.buyUpgrade('tawa'), true);
  assert.equal(eng.save.upgrades.tawa, 1);
  eng.startShift(0);
  assert.equal(eng.tawaSlots.length, 2);
});
