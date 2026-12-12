import test from "node:test";
import assert from "node:assert/strict";
import { loadTestData } from "./testHelpers.mjs";
import { MemoryStorage, SaveService } from "../src/core/state/SaveService.mjs";
import { EconomyCalculator } from "../src/core/simulation/EconomyCalculator.mjs";

test("TASK-002 EconomyCalculator: DOC-006 worked examples F1..F5 match identically", () => {
  const data = loadTestData();
  const eco = new EconomyCalculator(data.balance, data.bladeMap);

  // F1: LVL-004 (Stage 4), Perfect Clear, BLADE-001 L1, 1 unused blade => 59 Dinars
  assert.equal(
    eco.calcStageClearDinars({
      stageNumber: 4,
      sealsLost: 0,
      equippedBladeId: "BLADE-001",
      bladeLevel: 1,
      unusedBlades: 1,
    }),
    59
  );

  // F2: Chapter 3, BLADE-004 L1 (+25% gem bonus) => 24 Dinars
  assert.equal(
    eco.calcGemDinars({
      chapter: 3,
      equippedBladeId: "BLADE-004",
      bladeLevel: 1,
    }),
    24
  );

  // F3: BLADE-003 (unlock 300) => L2:135, L3:215, L4:345, L5:555
  const b3 = data.bladeMap["BLADE-003"];
  assert.equal(eco.calcUpgradeCost(b3, 2).dinars, 135);
  assert.equal(eco.calcUpgradeCost(b3, 3).dinars, 215);
  assert.equal(eco.calcUpgradeCost(b3, 4).dinars, 345);
  assert.equal(eco.calcUpgradeCost(b3, 5).dinars, 555);

  // F3: Starter BLADE-001 => L2:60, L3:95, L4:155, L5:245
  const b1 = data.bladeMap["BLADE-001"];
  assert.equal(eco.calcUpgradeCost(b1, 2).dinars, 60);
  assert.equal(eco.calcUpgradeCost(b1, 3).dinars, 95);
  assert.equal(eco.calcUpgradeCost(b1, 4).dinars, 155);
  assert.equal(eco.calcUpgradeCost(b1, 5).dinars, 245);

  // F3: BLADE-009 L5 requires 1 Ember Shard
  assert.equal(eco.calcUpgradeCost(data.bladeMap["BLADE-009"], 5).shards, 1);

  // F4: BLADE-002 Flanking Arc 0.15 -> 0.35 linear
  const b2 = data.bladeMap["BLADE-002"];
  for (let lvl = 1; lvl <= 5; lvl++) {
    assert.ok(
      Math.abs(eco.calcTraitValue(b2, lvl) - (0.1 + 0.05 * lvl)) < 1e-6
    );
  }

  // F5: Endless Wave 5 (Boss wave)
  const w5 = eco.calcEndlessWave(5);
  assert.equal(w5.isBoss, true);
  assert.equal(w5.hp, 6 + 2 + 4);
  assert.equal(w5.spinDeg, 68 + 3.2 * 5);
  assert.equal(w5.armorArcDeg, 35 + 6 * 5);
  assert.equal(w5.clearDinars, 22 + 3 * 5 + 100);
});

test("TASK-002 EconomyCalculator: Forge unlock/upgrade validates currency & L5 cap", () => {
  const data = loadTestData();
  const eco = new EconomyCalculator(data.balance, data.bladeMap);
  const saveSvc = new SaveService(new MemoryStorage(), data.balance);
  const save = saveSvc.load();

  // Insufficient funds blocked
  assert.equal(eco.unlockBlade(save, "BLADE-002").ok, false);
  assert.equal(save.dinars, 0);

  // Earn Dinars -> unlock BLADE-002 (150) -> upgrade to L5
  eco.grantCurrency(save, 1000, 0);
  assert.equal(eco.unlockBlade(save, "BLADE-002").ok, true);
  assert.equal(save.dinars, 850);
  assert.equal(eco.equipBlade(save, "BLADE-002").ok, true);
  assert.equal(save.equippedBladeId, "BLADE-002");

  for (let target = 2; target <= 5; target++) {
    assert.equal(eco.upgradeBlade(save, "BLADE-002").ok, true);
  }
  assert.equal(save.blades["BLADE-002"].level, 5);
  assert.equal(eco.upgradeBlade(save, "BLADE-002").ok, false);
});

test("TASK-002 SaveService: corrupt JSON falls back to clean default with BLADE-001", () => {
  const data = loadTestData();
  const storage = new MemoryStorage({ ABS_SAVE_V1: "{corrupt-json!!" });
  const svc = new SaveService(storage, data.balance);
  const loaded = svc.load();

  assert.equal(storage.getItem("ABS_SAVE_CORRUPT_BACKUP"), "{corrupt-json!!");
  assert.equal(loaded.saveVersion, 1);
  assert.equal(loaded.equippedBladeId, "BLADE-001");
  assert.equal(loaded.blades["BLADE-001"].unlocked, true);
  assert.equal(loaded.blades["BLADE-001"].level, 1);
});
