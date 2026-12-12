import test from "node:test";
import assert from "node:assert/strict";
import { loadTestData } from "./testHelpers.mjs";
import { EconomyCalculator } from "../src/core/simulation/EconomyCalculator.mjs";
import { MemoryStorage, SaveService } from "../src/core/state/SaveService.mjs";
import {
  applyDamageToGate,
  createGate,
  resolveGatePairCrossing,
} from "../src/core/simulation/SquadAndGate.mjs";
import {
  AchievementTracker,
  EndlessWaveGenerator,
} from "../src/core/simulation/EndlessAndAchievements.mjs";
import { LaneSimulation, StagePhase } from "../src/core/simulation/LaneSimulation.mjs";

function makeSim() {
  const data = loadTestData();
  const eco = new EconomyCalculator(data.balance, data.weaponMap);
  const saveSvc = new SaveService(new MemoryStorage(), data.balance);
  saveSvc.load();
  const ach = new AchievementTracker(data.achievements, eco);
  const endless = new EndlessWaveGenerator({
    economyCalc: eco,
    zones: data.zones,
    bosses: data.bosses,
  });
  return {
    data,
    eco,
    saveSvc,
    ach,
    sim: new LaneSimulation({
      data,
      saveService: saveSvc,
      economyCalc: eco,
      achievementTracker: ach,
      endlessGenerator: endless,
    }),
  };
}

test("TASK-003 SquadAndFire: lane clamping [-3.2, +3.2] and DPS conservation at SquadCount=48", () => {
  const { sim } = makeSim();
  sim.startCampaignStage(1);
  sim.step(0.7);
  assert.equal(sim.phase, StagePhase.Active);

  // Extreme drag right & left stays clamped strictly in [-3.2, +3.2]
  sim.moveHorizontalDelta(9000, 360);
  assert.equal(sim.squadTargetX, 3.2);
  sim.moveHorizontalDelta(-9000, 360);
  assert.equal(sim.squadTargetX, -3.2);

  // SquadCount=48 yields visualCount=24 and exact 2.0x damage/shot scaling (baseDmg=10 -> 20)
  sim.squadCount = 48;
  const stats = sim.getShotStats();
  assert.equal(stats.visualCount, 24);
  assert.equal(stats.shotDamage, 20);
});

test("TASK-004 MathGates: pairId single-trigger at X=0 & shoot-to-flip -3 -> +1 blue gate", () => {
  const { data, eco } = makeSim();

  // Straddling center X=0 triggers strictly 1 gate (`pair.resolved = true`)
  const pair = {
    pairId: "p1",
    z: 0.2,
    resolved: false,
    left: createGate({ id: "L", pairId: "p1", side: "left", op: "Add", val: 5, centerX: -1.3 }),
    right: createGate({ id: "R", pairId: "p1", side: "right", op: "Mul", val: 2, centerX: 1.3 }),
  };
  const cross1 = resolveGatePairCrossing(pair, 0, 10, data.balance);
  const cross2 = resolveGatePairCrossing(pair, 0, cross1.nextCount, data.balance);
  assert.equal(cross1.nextCount, 15);
  assert.equal(cross2, null);

  // Shoot -3 gate 4 threshold cycles (4 * 30 = 120 dmg) -> flips -3 -> -2 -> -1 -> 0 -> +1
  const redGate = createGate({ id: "G", pairId: "p2", side: "left", op: "Sub", val: -3, centerX: -1.5 });
  assert.equal(redGate.isPositive, false);
  const res = applyDamageToGate(redGate, 120, 1, eco);
  assert.equal(res.flippedToPositive, true);
  assert.equal(redGate.val, 1);
  assert.equal(redGate.op, "Add");
  assert.equal(redGate.isPositive, true);

  // Squad 3 hitting -5 clamps to 0 cleanly
  const negPair = {
    pairId: "p3",
    z: 0.2,
    resolved: false,
    left: createGate({ id: "L", pairId: "p3", side: "left", op: "Sub", val: -5, centerX: -1.0 }),
    right: createGate({ id: "R", pairId: "p3", side: "right", op: "Add", val: 2, centerX: 1.5 }),
  };
  assert.equal(resolveGatePairCrossing(negPair, -1.0, 3, data.balance).nextCount, 0);
});

test("TASK-005 CombatAndBoss: Volt Hound non-recursive AoE, Boss 1.1s hazard telegraph & breach defeat", () => {
  const { data, sim, saveSvc, ach } = makeSim();
  sim.startCampaignStage(1);
  sim.step(0.7);

  // Volt Hound AoE (no infinite loop when two Volt Hounds stand next to each other)
  sim.enemies = [
    { uid: 101, def: data.enemyMap["ENEMY-S04"], x: 0, z: 10, hp: 10, alive: true },
    { uid: 102, def: data.enemyMap["ENEMY-S04"], x: 0.8, z: 10, hp: 10, alive: true },
  ];
  sim._killEnemy(sim.enemies[0]);
  assert.equal(sim.enemies[0].alive, false);
  assert.equal(sim.enemies[1].alive, false);

  // Boss hazard telegraph (1.1s) & breach defeat at Z <= 1.2
  sim.phase = StagePhase.BossFight;
  sim._spawnGiantBoss();
  sim.squadCount = 5;
  sim.boss.hazardTimer = 0.05;
  sim.step(0.06);
  assert.equal(sim.boss.hazardState, "TelegraphHazard");

  // Breach triggers Defeat + Revive once
  sim.boss.z = 1.1;
  sim.step(1 / 60);
  assert.equal(sim.phase, StagePhase.Defeat);
  assert.equal(sim.useRevive(), true);
  assert.equal(sim.useRevive(), false);

  // Clearing Stage 5 unlocks Endless Siege + ACH-005 claim idempotency
  sim.startCampaignStage(5);
  sim.phase = StagePhase.BossFight;
  sim._spawnGiantBoss();
  sim._finishVictory();
  assert.equal(saveSvc.data.endlessUnlocked, true);
  assert.equal(sim.startEndlessRun().ok, true);
  assert.equal(ach.claim(saveSvc.data, "ACH-005").ok, true);
  assert.equal(ach.claim(saveSvc.data, "ACH-005").ok, false);
});

test("Split Two-Lane Combat: Benefit Gate & Barrel on one lane, Enemy Swarm strictly on opposite lane", () => {
  const { data, sim } = makeSim();
  sim.startCampaignStage(1);
  sim.step(0.7); // Spawns section 0

  assert.equal(sim.gatePairs.length, 1);
  const pair = sim.gatePairs[0];
  assert.equal(pair.right, null);
  assert.equal(pair.benefitSide, "left");
  assert.equal(pair.left.centerX < 0, true);
  assert.equal(sim.barrels.length, 1);
  assert.equal(sim.barrels[0].x < 0, true);
  assert.equal(sim.enemies.length > 0, true);
  for (const e of sim.enemies) {
    assert.equal(e.x > 0, true, "Enemy must spawn strictly on opposite right lane");
  }

  // If squad crosses on Enemy right lane (X=+2.0), single Benefit Gate resolves cleanly as skipped (returns null)
  const splitPair = {
    pairId: "split1",
    z: 0.2,
    resolved: false,
    left: createGate({ id: "L", pairId: "split1", side: "left", op: "Add", val: 5, centerX: -1.65 }),
    right: null,
  };
  assert.equal(resolveGatePairCrossing(splitPair, 2.0, 10, data.balance), null);
  assert.equal(splitPair.resolved, true);

  // Crossing on Benefit left lane (X=-1.65) grants gate bonus cleanly
  const splitPair2 = {
    pairId: "split2",
    z: 0.2,
    resolved: false,
    left: createGate({ id: "L", pairId: "split2", side: "left", op: "Mul", val: 2, centerX: -1.65 }),
    right: null,
  };
  assert.equal(resolveGatePairCrossing(splitPair2, -1.65, 10, data.balance).nextCount, 20);

  // Fixed-claim Benefit Gate: firing never inflates +5, claims once on 2 hits & finishes
  const { sim: sim2 } = makeSim();
  sim2.startCampaignStage(1);
  sim2.step(0.7);
  const gPair = sim2.gatePairs[0];
  const printedVal = gPair.left.val;
  assert.equal(sim2.enemies[0].hp, 1, "Swarm Runner has 1 power (1 bullet kill)");
  sim2.projectiles.push({
    uid: 9001, x: gPair.left.centerX, z: gPair.z - 0.5, vx: 0, vz: 32,
    damage: 10, powerDamage: 1, gateBarrelDamage: 10, pierceLeft: 1, slowPct: 0, slowDurationSec: 0, hitIds: new Set(), alive: true
  });
  sim2.step(1 / 60);
  assert.equal(gPair.left.val, printedVal, "Gate value must not inflate on fire");
  assert.equal(gPair.resolved, false);
  sim2.projectiles.push({
    uid: 9002, x: gPair.left.centerX, z: gPair.z - 0.5, vx: 0, vz: 32,
    damage: 10, powerDamage: 1, gateBarrelDamage: 10, pierceLeft: 1, slowPct: 0, slowDurationSec: 0, hitIds: new Set(), alive: true
  });
  sim2.step(1 / 60);
  assert.equal(gPair.resolved, true, "Gate finishes immediately once claimed on fire");

  // Stage 1 Giant Titan Boss power is in 500..600 range (525)
  sim2.phase = StagePhase.BossFight;
  sim2._spawnGiantBoss();
  assert.equal(sim2.boss.hp >= 500 && sim2.boss.hp <= 600, true);
});
