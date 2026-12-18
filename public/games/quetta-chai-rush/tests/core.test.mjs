import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  CafeEngine,
  BASE_TRAY_CAPACITY,
  MAX_TRAY_CAPACITY,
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

test('Tray Progression: starts at 1 item and upgrades 1 -> 2 -> 3 -> 4 via coins', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 42);
  assert.equal(eng.getTrayCapacity(), BASE_TRAY_CAPACITY);
  assert.equal(eng.getTrayCapacity(), 1);

  // Pick up 1 chai — second chai blocked until Tray upgraded
  eng.commandStation('chai');
  advance(eng, 2);
  assert.equal(eng.chotu.hands.length, 1);

  eng.commandStation('chai');
  advance(eng, 2);
  assert.equal(eng.chotu.hands.length, 1);

  // Buy Big Dhaba Tray up to level 3 -> 4 slots!
  eng.save.coins = 500;
  assert.equal(eng.buyUpgrade('tray'), true);
  assert.equal(eng.getTrayCapacity(), 2);
  assert.equal(eng.buyUpgrade('tray'), true);
  assert.equal(eng.getTrayCapacity(), 3);
  assert.equal(eng.buyUpgrade('tray'), true);
  assert.equal(eng.getTrayCapacity(), MAX_TRAY_CAPACITY);
  assert.equal(eng.buyUpgrade('tray'), false); // capped at maxLevel 3

  // Now Chotu can carry multiple chais & tuck items at once!
  eng.chaiStation.cups = 4;
  eng.commandStation('chai');
  advance(eng, 2);
  eng.commandStation('chai');
  advance(eng, 2);
  eng.commandStation('tuck');
  advance(eng, 2);
  assert.equal(eng.chotu.hands.length, 4);
});

test('Edge Case 1: Full tray deadlock prevented by Drop Bin', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 42);
  eng.commandStation('chai');
  advance(eng, 2);
  assert.equal(eng.chotu.hands.length, 1);

  eng.commandStation('bin');
  advance(eng, 2);
  assert.equal(eng.chotu.hands.length, 0);
});

test('Edge Case 2: Burnt paratha clears immediately even with full tray', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 101);
  eng.commandStation('tawa');
  advance(eng, 2);
  advance(eng, 11);
  assert.equal(eng.tawaSlots[0].state, 'burnt');

  eng.chotu.hands = [{ id: 'chai', special: null }]; // tray full at capacity 1
  eng.commandStation('tawa');
  advance(eng, 2);
  assert.equal(eng.tawaSlots[0].state, 'empty');
  assert.equal(eng.chotu.hands.length, 1);
});

test('Edge Case 3: Walkout on exact arrival frame aborts serve & storms off street', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 77);
  const tbl = eng.tables[0];
  advance(eng, 3);
  assert.equal(tbl.customer.state, 'seated');

  eng.chotu.hands = [{ id: tbl.customer.order[0], special: null }];
  const coinsBefore = eng.coinsEarned;
  tbl.customer.patience = 0.01;
  eng.commandTable(tbl.id);
  eng.step(0.05);

  // Customer knocked chair & joined stormingOut list
  assert.ok(tbl.chairKnocked > 0);
  assert.equal(eng.stormingOut.length, 1);

  advance(eng, 2);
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

test('Crisp Feature: 3-Stage customer frustration triggers impatient & table_slam', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 33);
  advance(eng, 3);
  const tbl = eng.tables[0];
  const cust = tbl.customer;
  assert.equal(cust.frustrationStage, 0);

  cust.patience = cust.maxPatience * 0.45;
  eng.step(0.05);
  assert.equal(cust.frustrationStage, 1);

  cust.patience = cust.maxPatience * 0.2;
  eng.step(0.05);
  assert.equal(cust.frustrationStage, 2);
  assert.equal(cust.arguing, true);
  assert.ok(eng.drainEvents().some((e) => e.type === 'table_slam'));
});

test('Crisp Feature: Active Crispy Flip & Golden Karak Pour create special items', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 66);
  // 1. Special Karak Chai while Samovar goldTimer > 0
  eng.chaiStation.goldTimer = 2.0;
  eng.commandStation('chai');
  advance(eng, 2);
  assert.equal(eng.chotu.hands[0].id, 'chai');
  assert.equal(eng.chotu.hands[0].special, 'karak');

  // Drop chai to test Crispy Paratha Flip
  eng.chotu.hands = [];
  eng.commandStation('tawa');
  advance(eng, 1.8); // reaches tawa & starts cooking
  // Advance into the 36%-74% flip window
  while (!eng.tawaSlots[0].flipWindow && eng.tawaSlots[0].state === 'cooking') {
    eng.step(1 / 60);
  }
  assert.equal(eng.tawaSlots[0].flipWindow, true);
  eng.commandStation('tawa');
  advance(eng, 0.4);
  assert.equal(eng.tawaSlots[0].crispy, true);
  advance(eng, 2.5);
  assert.equal(eng.tawaSlots[0].state, 'ready');
  eng.commandStation('tawa');
  advance(eng, 0.4);
  assert.equal(eng.chotu.hands[0].special, 'crispy');
});

test('Crisp Feature: Clutch Save (<18%), Garam Plate-Slide, Load-Shedding 2x & Chacha Lucky Paan', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 55);
  advance(eng, 3);
  const tbl = eng.tables[0];
  const cust = tbl.customer;

  // Test Load-Shedding 2x multiplier
  const baseMult = eng.getTipMultiplier();
  eng.triggerStreetEvent('loadShedding');
  assert.ok(eng.loadShedding > 0);
  assert.equal(eng.getTipMultiplier(), baseMult * 2);

  // Test Garam Plate-Slide + Clutch Save together!
  eng._changeMood(-80, 'test');
  assert.equal(eng.chotu.moodState, 'garam');
  eng.chotu.hands = cust.order.map((id) => ({ id, special: null }));
  cust.patience = cust.maxPatience * 0.12;
  // Place Chotu within Garam slide range (1.6m from stand point)
  eng.chotu.x = tbl.standX + 1.4;
  eng.chotu.z = tbl.standZ;
  eng.commandTable(tbl.id);
  eng.step(0.05);
  const evs = eng.drainEvents();
  assert.ok(evs.some((e) => e.type === 'plate_slide'));
  assert.ok(evs.some((e) => e.type === 'clutch_save'));
  assert.ok(eng.slowMo > 0);
  assert.ok(tbl.tipCoins > 0);

  // Test Chacha Lucky Paan global calm & Garam cooldown
  eng._changeMood(-80, 'test');
  eng.triggerStreetEvent('chachaLucky');
  eng.commandStation('tuck');
  advance(eng, 3);
  assert.equal(eng.chotu.moodState, 'neutral');
  assert.ok(eng.drainEvents().some((e) => e.type === 'lucky_paan_claimed'));
});

test('Edge Cases 6 & 7: Last-8s spawn cutoff & corrupt save fallback', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 12);
  eng.tables.forEach((t) => { t.customer = null; });
  eng.timeLeft = LAST_SPAWN_CUTOFF - 0.5;
  assert.equal(eng.spawnCustomer(), null);

  const s1 = parseSave('{bad json!!!', config);
  assert.equal(s1.coins, 0);
  assert.equal(s1.upgrades.tray, 0);

  const s2 = parseSave(
    JSON.stringify({ v: 1, coins: -999, unlockedShift: 999, outfit: 'hacked', upgrades: { tray: 99, tawa: 99 } }),
    config
  );
  assert.equal(s2.coins, 0);
  assert.equal(s2.upgrades.tray, 3);
  assert.equal(s2.upgrades.tawa, 6);
});
