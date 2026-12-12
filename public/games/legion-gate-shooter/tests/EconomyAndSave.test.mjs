import test from "node:test";
import assert from "node:assert/strict";
import { loadTestData } from "./testHelpers.mjs";
import { MemoryStorage, SaveService } from "../src/core/state/SaveService.mjs";
import { EconomyCalculator } from "../src/core/simulation/EconomyCalculator.mjs";

test("TASK-002 EconomyCalculator: DOC-006 worked examples F1..F6 match identically", () => {
  const data = loadTestData();
  const eco = new EconomyCalculator(data.balance, data.weaponMap);

  // F1: WPN-001 (Dmg=10, Rate=4.0), DmgLvl=4, RateLvl=3, Squad=48 => 27.2 dmg/bullet, 4.56/s, 2976.8 DPS
  const stats = eco.calcShotStats({
    weaponDef: data.weaponMap["WPN-001"],
    damageLevel: 4,
    fireRateLevel: 3,
    squadCount: 48,
  });
  assert.equal(stats.visualCount, 24);
  assert.ok(Math.abs(stats.shotDamage - 27.2) < 1e-6);
  assert.ok(Math.abs(stats.fireRate - 4.56) < 1e-6);
  assert.ok(Math.abs(stats.totalDps - 2976.768) < 1e-4);

  // F2: Zone 2 Gate threshold = 41 (Add/Sub), 123 (Mul)
  assert.equal(eco.calcGateThreshold(2, "Add"), 41);
  assert.equal(eco.calcGateThreshold(2, "Mul"), 123);

  // F3: Zone 1 Sub-Titan HP LVL-001..004 & Overlord LVL-005
  const b1 = data.bossMap["BOSS-001"];
  assert.equal(eco.calcStageBossHp(b1, 1, false), 560);
  assert.equal(eco.calcStageBossHp(b1, 2, false), 688);
  assert.equal(eco.calcStageBossHp(b1, 3, false), 816);
  assert.equal(eco.calcStageBossHp(b1, 4, false), 944);
  assert.equal(eco.calcStageBossHp(b1, 5, true), 1600);

  // F4: LVL-005, 22 surviving squad => 134 Credits
  assert.equal(eco.calcClearCredits(5, 22), 134);

  // F5: Upgrade costs
  assert.equal(eco.calcUpgradeCost("startingSquad", 2), 75);
  assert.equal(eco.calcUpgradeCost("startingSquad", 5), 1200);
  assert.equal(eco.calcUpgradeCost("startingSquad", 8), 3675);
  assert.equal(eco.calcUpgradeCost("damage", 2), 50);
  assert.equal(eco.calcUpgradeCost("damage", 3), 70);
  assert.equal(eco.calcUpgradeCost("damage", 4), 100);
  assert.equal(eco.calcUpgradeCost("fireRate", 2), 60);
  assert.equal(eco.calcUpgradeCost("fireRate", 3), 90);
  assert.equal(eco.calcUpgradeCost("fireRate", 4), 120);

  // F6: Endless wave 5 Boss HP = 1800, wave 10 = round(1800*1.35) = 2430
  assert.equal(eco.calcEndlessScaling(5).isBossWave, true);
  assert.equal(eco.calcEndlessScaling(5).bossHp, 1800);
  assert.equal(eco.calcEndlessScaling(10).bossHp, 2430);
});

test("TASK-002 SaveService & Armory: corrupt JSON recovery and upgrade blocking", () => {
  const data = loadTestData();
  const eco = new EconomyCalculator(data.balance, data.weaponMap);
  const storage = new MemoryStorage({ LG_SAVE_V1: "{bad-json" });
  const svc = new SaveService(storage, data.balance);
  const save = svc.load();

  assert.equal(storage.getItem("LG_SAVE_CORRUPT_BACKUP"), "{bad-json");
  assert.equal(save.equippedWeaponId, "WPN-001");
  assert.equal(eco.purchaseUpgrade(save, "startingSquad").ok, false);

  eco.grantCurrency(save, 500, 0);
  assert.equal(eco.purchaseUpgrade(save, "startingSquad").ok, true);
  assert.equal(save.startingSquadLevel, 2);
  assert.equal(save.credits, 425);
});
