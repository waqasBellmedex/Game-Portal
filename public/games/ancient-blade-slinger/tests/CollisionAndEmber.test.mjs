import test from "node:test";
import assert from "node:assert/strict";
import { loadTestData } from "./testHelpers.mjs";
import { resolveShieldImpact } from "../src/core/simulation/CollisionResolver.mjs";
import { evaluateShieldAngularVel } from "../src/core/simulation/ShieldRotation.mjs";

function makeShield(overrides = {}) {
  return {
    currentAngleDeg: 0,
    targetHp: 8,
    maxHp: 8,
    frostSlowTimer: 0,
    frostSlowPct: 0,
    plates: [],
    gems: [],
    stuckBlades: [],
    ...overrides,
  };
}

test("TASK-004 CollisionResolver: priority Stuck > Iron > Gem > Wood & 0°/360° seam", () => {
  const data = loadTestData();
  const b1 = data.bladeMap["BLADE-001"];

  // 358° hit vs 2° stuck blade -> diff = 4° < 14° => StuckClash across 0/360 seam
  const shieldSeam = makeShield({
    stuckBlades: [{ id: 1, angleDeg: 2, bladeId: "BLADE-001", isPreStuck: true }],
  });
  const seamRes = resolveShieldImpact({
    shield: shieldSeam,
    impactWorldDeg: 358,
    bladeDef: b1,
    traitValue: 0.05,
    isEmberStrike: false,
    cleanHitCount: 0,
    balance: data.balance,
  });
  assert.equal(seamRes.outcome, "StuckClash");
  assert.equal(seamRes.sealLost, true);
  assert.equal(seamRes.quiverRefund, true);
  assert.equal(shieldSeam.targetHp, 8);

  // Iron plate blocks normal throw cleanly
  const shieldArmor = makeShield({
    plates: [{ id: "p1", startDeg: 345, endDeg: 25, destroyed: false }],
  });
  const armorRes = resolveShieldImpact({
    shield: shieldArmor,
    impactWorldDeg: 10,
    bladeDef: b1,
    traitValue: 0.05,
    isEmberStrike: false,
    cleanHitCount: 0,
    balance: data.balance,
  });
  assert.equal(armorRes.outcome, "ArmorDeflect");
  assert.equal(armorRes.plateId, "p1");
  assert.equal(shieldArmor.targetHp, 8);

  // Gem hit at targetHp=1 simultaneously grants gem AND clears shield
  const shieldGemKill = makeShield({
    targetHp: 1,
    gems: [{ id: "g1", angleDeg: 5, collected: false }],
  });
  const gemKillRes = resolveShieldImpact({
    shield: shieldGemKill,
    impactWorldDeg: 0,
    bladeDef: b1,
    traitValue: 0.05,
    isEmberStrike: false,
    cleanHitCount: 0,
    balance: data.balance,
  });
  assert.equal(gemKillRes.outcome, "GemHit");
  assert.equal(gemKillRes.collectedGemId, "g1");
  assert.equal(gemKillRes.emberDelta, 2);
  assert.equal(gemKillRes.shieldCleared, true);
  assert.equal(shieldGemKill.targetHp, 0);
});

test("TASK-004 EmberSystem: Ember Strike pierces armor, clears <=18° blade, deals 2 HP, BLADE-009 shatters plate", () => {
  const data = loadTestData();
  const khopesh = data.bladeMap["BLADE-009"];
  const shield = makeShield({
    targetHp: 5,
    plates: [{ id: "p1", startDeg: 350, endDeg: 30, destroyed: false }],
    stuckBlades: [{ id: 10, angleDeg: 14, bladeId: "BLADE-001", isPreStuck: true }],
  });

  const res = resolveShieldImpact({
    shield,
    impactWorldDeg: 0,
    bladeDef: khopesh,
    traitValue: 1,
    isEmberStrike: true,
    cleanHitCount: 5,
    balance: data.balance,
  });

  assert.equal(res.outcome, "WoodHit");
  assert.equal(res.piercedArmor, true);
  assert.equal(res.shatteredPlateId, "p1");
  assert.equal(res.clearedStuckBladeId, 10);
  assert.equal(res.damage, 2);
  assert.equal(shield.targetHp, 3);
  assert.equal(shield.plates[0].destroyed, true);
});

test("TASK-004 ShieldRotation & Blade Traits: frost slow, heavy cleaver proc, rotation patterns", () => {
  const data = loadTestData();
  const francisca = data.bladeMap["BLADE-003"];
  const seax = data.bladeMap["BLADE-005"];

  const s1 = makeShield({ targetHp: 6 });
  // 4th hit with BLADE-003 L1 deals 2 damage
  const cleaverRes = resolveShieldImpact({
    shield: s1,
    impactWorldDeg: 40,
    bladeDef: francisca,
    traitValue: 4,
    isEmberStrike: false,
    cleanHitCount: 3,
    balance: data.balance,
  });
  assert.equal(cleaverRes.cleaverProc, true);
  assert.equal(cleaverRes.damage, 2);
  assert.equal(s1.targetHp, 4);

  // Viking Seax applies frostSlowTimer
  const s2 = makeShield({ targetHp: 6 });
  resolveShieldImpact({
    shield: s2,
    impactWorldDeg: 45,
    bladeDef: seax,
    traitValue: 0.3,
    isEmberStrike: false,
    cleanHitCount: 0,
    balance: data.balance,
  });
  assert.equal(s2.frostSlowTimer, 1.2);
  assert.equal(s2.frostSlowPct, 0.3);

  // Reverse & pulse rotation checks
  assert.equal(evaluateShieldAngularVel({ pattern: "reverse", speedDeg: 70, intervalSec: 3.5 }, 1.0), 70);
  assert.equal(evaluateShieldAngularVel({ pattern: "reverse", speedDeg: 70, intervalSec: 3.5 }, 4.0), -70);
  assert.equal(evaluateShieldAngularVel({ pattern: "stutter_stop", speedDeg: 110, spinSec: 1.6, pauseSec: 0.45 }, 1.7), 0);
});
