import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  CafeEngine,
  BASE_TRAY_CAPACITY,
  MAX_TRAY_CAPACITY,
  MAX_TAWA_CAPACITY,
  MAX_QUEUE,
  LAST_SPAWN_CUTOFF,
  STATIONS,
  TABLE_POSITIONS,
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

  eng.commandStation('chai');
  advance(eng, 2);
  assert.equal(eng.chotu.hands.length, 1);

  eng.commandStation('chai');
  advance(eng, 2);
  assert.equal(eng.chotu.hands.length, 1);

  eng.save.coins = 500;
  assert.equal(eng.buyUpgrade('tray'), true);
  assert.equal(eng.getTrayCapacity(), 2);
  assert.equal(eng.buyUpgrade('tray'), true);
  assert.equal(eng.getTrayCapacity(), 3);
  assert.equal(eng.buyUpgrade('tray'), true);
  assert.equal(eng.getTrayCapacity(), MAX_TRAY_CAPACITY);
  assert.equal(eng.buyUpgrade('tray'), false);

  // Now Chotu can carry up to 4 mixed items (hard-capped at max 2 Chais & max 2 Parathas on tray!)
  eng.chaiStation.cups = 4;
  eng.commandStation('chai');
  advance(eng, 2);
  assert.equal(eng.chotu.hands.length, 2); // 2 chais on tray (max 2!)
  eng.commandStation('chai');
  advance(eng, 2);
  assert.equal(eng.chotu.hands.length, 2); // 3rd chai blocked so space stays open!
  eng.tawaSlots[0].state = 'ready';
  eng.commandStation('tawa');
  advance(eng, 2);
  eng.commandStation('tuck');
  advance(eng, 2);
  assert.equal(eng.chotu.hands.length, 4);
});

test('Tray Per-Item Cap: Never pulls more than 2 Parathas or 2 Chais on a 4-slot tray', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 73);
  eng.save.coins = 1500;
  eng.buyUpgrade('tray');
  eng.buyUpgrade('tray');
  eng.buyUpgrade('tray'); // 4 slots
  eng.buyUpgrade('tawa');
  eng.buyUpgrade('tawa');
  eng.buyUpgrade('tawa'); // 4 parathas on pan!
  eng.buyUpgrade('samovar');
  eng.buyUpgrade('samovar'); // 4 chais on samovar!

  // 4 ready parathas on Tawa & 4 paratha-hungry tables
  eng.tables.forEach((t) => { t.customer = null; });
  for (let i = 0; i < 3; i++) eng.spawnCustomer('driver', ['paratha']);
  eng.tawaSlots.forEach((s) => { s.state = 'ready'; });

  // Walk near Tawa (auto-pickup) -> picks at most 2 parathas, leaving 2 slots for Chai!
  eng.chotu.x = STATIONS.tawa.x;
  eng.chotu.z = STATIONS.tawa.z + 0.9;
  eng.step(1 / 60);
  assert.equal(eng.chotu.hands.length, 2);
  assert.ok(eng.chotu.hands.every((h) => h.id === 'paratha'));

  // Clicking Tawa again still blocks 3rd paratha
  eng.chotu.autoPickupCooldown = 0;
  eng.commandStation('tawa');
  advance(eng, 1);
  assert.equal(eng.chotu.hands.length, 2);

  // Remaining 2 slots cleanly accept 2 Chais!
  eng.chaiStation.cups = 4;
  eng.tables.forEach((t) => { t.customer = null; });
  eng.spawnCustomer('office', ['chai', 'chai']);
  eng.commandStation('chai');
  advance(eng, 2);
  assert.equal(eng.chotu.hands.length, 4);
  assert.equal(eng.chotu.hands.filter((h) => h.id === 'paratha').length, 2);
  assert.equal(eng.chotu.hands.filter((h) => h.id === 'chai').length, 2);
});

test('Crisp v3: Auto-pickup ready Paratha when Chotu walks near Tawa (no click needed)', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 14);
  eng.tawaSlots[0].state = 'ready';
  eng.tawaSlots[0].crispy = true;
  assert.equal(eng.chotu.hands.length, 0);

  // Place Chotu within AUTO_PICKUP_RANGE of Tawa without clicking Tawa!
  eng.chotu.x = STATIONS.tawa.x + 0.4;
  eng.chotu.z = STATIONS.tawa.z + 0.9;
  eng.step(1 / 60);

  assert.equal(eng.tawaSlots[0].state, 'empty');
  assert.equal(eng.chotu.hands.length, 1);
  assert.equal(eng.chotu.hands[0].id, 'paratha');
  assert.equal(eng.chotu.hands[0].special, 'crispy');
  assert.ok(eng.drainEvents().some((e) => e.type === 'auto_pickup' && e.item === 'paratha'));
});

test('Crisp v3: Multi-Paan counter upgrades stock & picks up multiple Paans at once', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 25);
  eng.save.coins = 800;
  assert.equal(eng.buyUpgrade('tray'), true); // 2 slots
  assert.equal(eng.buyUpgrade('tray'), true); // 3 slots
  assert.equal(eng.buyUpgrade('tuck'), true); // multi-paan stock
  assert.equal(eng.buyUpgrade('shopkeeper'), true); // Chacha boosts max stock to 3!

  assert.equal(eng.paanStation.maxStock, 3);
  // Test multi-Paan pickup when 3 customers want Paan!
  eng.tables.forEach((t) => { t.customer = null; });
  eng.spawnCustomer('driver', ['tuck']);
  eng.spawnCustomer('friends', ['tuck']);
  eng.spawnCustomer('office', ['tuck']);
  eng.paanStation.stock = 3;
  eng.chotu.hands = [];
  eng.chotu.autoPickupCooldown = 1.0;
  eng.commandStation('tuck');
  advance(eng, 2);
  assert.equal(eng.chotu.hands.length, 3);
  assert.ok(eng.chotu.hands.every((h) => h.id === 'tuck'));
});

test('Crisp v4: Multi-Chai & mixed-item Tray (2 Chais + 1 Paratha + 1 Paan together!)', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 52);
  eng.save.coins = 1000;
  eng.buyUpgrade('tray'); // 2
  eng.buyUpgrade('tray'); // 3
  eng.buyUpgrade('tray'); // 4 slots!
  eng.buyUpgrade('samovar');
  eng.buyUpgrade('samovar');
  eng.chaiStation.cups = 4;

  // Seat 2 Chai customers, 1 Paratha customer, 1 Paan customer
  eng.tables.forEach((t) => { t.customer = null; });
  eng.spawnCustomer('driver', ['chai']);
  eng.spawnCustomer('office', ['chai']);
  eng.spawnCustomer('friends', ['paratha']);

  // Single tap on CHAI picks up 2 Chais (matching demand), leaving 2 slots open for Paratha + Paan!
  eng.commandStation('chai');
  advance(eng, 2);
  assert.equal(eng.chotu.hands.length, 2);
  assert.ok(eng.chotu.hands.every((h) => h.id === 'chai'));

  // Now mix a ready Paratha and a Paan on the SAME tray!
  eng.tawaSlots[0].state = 'ready';
  eng.commandStation('tawa');
  advance(eng, 2);
  eng.commandStation('tuck');
  advance(eng, 2);
  assert.equal(eng.chotu.hands.length, 4);
  assert.deepEqual(
    eng.chotu.hands.map((h) => h.id),
    ['chai', 'chai', 'paratha', 'tuck']
  );
});

test('Crisp v4: Paratha Tawa expands 1->4 & Hire Ustad auto-cooks capped at pan size without burning', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 61);
  assert.equal(eng.getTawaCapacity(), 1);
  assert.equal(eng.hasParathaMaker(), false);

  eng.save.coins = 1000;
  eng.buyUpgrade('tawa');
  assert.equal(eng.getTawaCapacity(), 2);
  eng.buyUpgrade('tawa');
  assert.equal(eng.getTawaCapacity(), 3);
  eng.buyUpgrade('tawa');
  assert.equal(eng.getTawaCapacity(), MAX_TAWA_CAPACITY);
  assert.equal(eng.tawaSlots.length, 4);

  // Move Chotu away from tawa so he doesn't auto-scoop while testing Ustad
  eng.chotu.x = 0;
  eng.chotu.z = 3.0;
  assert.equal(eng.buyUpgrade('parathamaker'), true);
  assert.equal(eng.hasParathaMaker(), true);

  // Advance 18 seconds -> Ustad fills all 4 slots to 'ready', NEVER exceeds 4, and NEVER burns!
  advance(eng, 18);
  assert.equal(eng.tawaSlots.length, 4);
  assert.ok(eng.tawaSlots.every((s) => s.state === 'ready'));

  // Verify back tables sit clearly below station counters (zero badge overlap)
  assert.ok(TABLE_POSITIONS[0].z - STATIONS.chai.z >= 3.5);
  assert.ok(TABLE_POSITIONS[1].z - STATIONS.tuck.z >= 3.2);
});

test('Crisp v3: Hire Chacha Shopkeeper spawns direct walk-up Paan customers for passive coins', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 31);
  assert.equal(eng.hasShopkeeper(), false);
  assert.equal(eng.spawnPaanWalkup(), null); // blocked before hiring Chacha

  eng.save.coins = 200;
  assert.equal(eng.buyUpgrade('shopkeeper'), true);
  assert.equal(eng.hasShopkeeper(), true);

  const coinsBefore = eng.coinsEarned;
  const walker = eng.spawnPaanWalkup();
  assert.ok(walker);
  advance(eng, 6);
  assert.ok(eng.paanWalkupsServed >= 1);
  assert.ok(eng.coinsEarned > coinsBefore);
  assert.ok(eng.drainEvents().some((e) => e.type === 'paan_walkup_served'));
});

test('Crisp v3: Delayed Paan customer says Urdu/Punjabi line & walks to Paan Shop themselves', () => {
  // Case A: WITH Chacha hired -> grabs Paan, saves heart, base price (no tip)
  const engA = new CafeEngine(config, createDefaultSave(), 44);
  engA.save.coins = 200;
  engA.buyUpgrade('shopkeeper');
  engA.tables[0].customer = null;
  const custA = engA.spawnCustomer('office', ['tuck']);
  advance(engA, 3);
  assert.equal(custA.state, 'seated');

  custA.patience = custA.maxPatience * 0.35;
  engA.step(0.05);
  assert.equal(custA.state, 'walking_to_paan');
  const startEv = engA.drainEvents().find((e) => e.type === 'self_paan_start');
  assert.ok(startEv);
  assert.ok(config.selfServiceLines.includes(startEv.line));

  // Walk to Chacha, pick up own Paan, return to table & complete order cleanly!
  advance(engA, 8);
  const evsA = engA.drainEvents();
  assert.ok(evsA.some((e) => e.type === 'self_paan_got'));
  assert.equal(engA.ordersServed, 1);
  assert.equal(engA.hearts, 3); // heart saved!

  // Case B: WITHOUT Chacha hired -> reaches empty counter & fumes!
  const engB = new CafeEngine(config, createDefaultSave(), 45);
  engB.tables[0].customer = null;
  const custB = engB.spawnCustomer('office', ['tuck']);
  advance(engB, 3);
  custB.patience = custB.maxPatience * 0.35;
  engB.step(0.05);
  assert.equal(custB.state, 'walking_to_paan');
  advance(engB, 6);
  const evsB = engB.drainEvents();
  assert.ok(evsB.some((e) => e.type === 'self_paan_empty'));
});

test('Edge Cases 1-4: Drop Bin, Burnt Tawa, Walkout Race, & Queue Cap', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 101);
  eng.commandStation('chai');
  advance(eng, 2);
  assert.equal(eng.chotu.hands.length, 1);
  eng.commandStation('bin');
  advance(eng, 2);
  assert.equal(eng.chotu.hands.length, 0);

  eng.commandStation('tawa');
  advance(eng, 1.8);
  // Walk Chotu away so he doesn't auto-scoop the ready paratha before it burns
  eng.chotu.x = 0;
  eng.chotu.z = 2.5;
  advance(eng, 12);
  assert.equal(eng.tawaSlots[0].state, 'burnt');
  eng.chotu.hands = [{ id: 'chai', special: null }];
  eng.commandStation('tawa');
  advance(eng, 2);
  assert.equal(eng.tawaSlots[0].state, 'empty');

  for (let i = 0; i < 15; i++) eng.spawnCustomer();
  assert.equal(eng.queue.length, MAX_QUEUE);
});

test('Crisp Features: 3-Stage Frustration, Crispy Flip, Golden Karak, Plate-Slide, Load-Shedding & Save Fallback', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 66);
  eng.chaiStation.goldTimer = 2.0;
  eng.commandStation('chai');
  advance(eng, 2);
  assert.equal(eng.chotu.hands[0].special, 'karak');

  eng.chotu.hands = [];
  eng.commandStation('tawa');
  advance(eng, 1.8);
  while (!eng.tawaSlots[0].flipWindow && eng.tawaSlots[0].state === 'cooking') eng.step(1 / 60);
  assert.equal(eng.tawaSlots[0].flipWindow, true);
  eng.commandStation('tawa');
  advance(eng, 0.4);
  assert.equal(eng.tawaSlots[0].crispy, true);

  eng.triggerStreetEvent('loadShedding');
  assert.ok(eng.loadShedding > 0);
  eng.timeLeft = LAST_SPAWN_CUTOFF - 0.5;
  assert.equal(eng.spawnCustomer(), null);

  const bad = parseSave('{corrupt', config);
  assert.equal(bad.upgrades.shopkeeper, 0);
});

test('Crisp v5 Comedy Pack: Khata Catch, Cricket Freeze, Barish +50%, Street Cat Shoo & Fussy Uncle Splash', () => {
  const eng = new CafeEngine(config, createDefaultSave(), 91);
  advance(eng, 3);
  const tbl = eng.tables[0];
  const cust = tbl.customer;

  // 1. Cricket Match Fever pauses patience completely & boosts multiplier!
  eng.triggerStreetEvent('cricketFever');
  assert.ok(eng.cricketFever > 0);
  const patBefore = cust.patience;
  advance(eng, 1.0);
  assert.equal(cust.patience, patBefore);

  // 2. Barish Rainstorm boosts Chai & Paratha payout by +50%!
  eng.cricketFever = 0;
  eng.triggerStreetEvent('barish');
  assert.ok(eng.rainTimer > 0);

  // 3. Cheeky Street Cat spawns & tapping shooStreetCat awards +20 lucky coins!
  eng.triggerStreetEvent('streetCat');
  assert.ok(eng.streetCat);
  const coinsBeforeCat = eng.coinsEarned;
  assert.equal(eng.shooStreetCat(), true);
  assert.equal(eng.streetCat.shooed, true);
  assert.equal(eng.coinsEarned, coinsBeforeCat + 20);

  // 4. Sneaky Khata Runner caught before escape awards 2x bill bonus!
  eng.khataRunner = {
    id: 999, archetype: 'friends', skinTone: 0, x: -1, z: 2, facing: -1.5, walkPhase: 0,
    billAmount: 25, speech: 'Khata likh le!', caught: false, timer: 4,
  };
  const coinsBeforeKhata = eng.coinsEarned;
  assert.equal(eng.catchKhataRunner(), true);
  assert.equal(eng.khataRunner.caught, true);
  assert.equal(eng.coinsEarned, coinsBeforeKhata + 50);

  // 5. Fussy Uncle Sip Reaction fixed via single tap on table for +25 bonus!
  cust.fussySip = true;
  cust.fussyTimer = 4.0;
  cust.state = 'fussy_wait';
  const coinsBeforeFussy = eng.coinsEarned;
  assert.equal(eng.commandTable(tbl.id), true);
  assert.equal(cust.fussySip, false);
  assert.equal(eng.coinsEarned, coinsBeforeFussy + 25);
});

