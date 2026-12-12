import test from "node:test";
import assert from "node:assert/strict";
import { loadTestData } from "./testHelpers.mjs";
import { BossController, BossPhase } from "../src/core/simulation/BossController.mjs";
import { EndlessWaveGenerator } from "../src/core/simulation/EndlessWaveGenerator.mjs";
import { EconomyCalculator } from "../src/core/simulation/EconomyCalculator.mjs";
import { AchievementTracker } from "../src/core/simulation/AchievementTracker.mjs";
import { MemoryStorage, SaveService } from "../src/core/state/SaveService.mjs";
import { GameSimulation, RunPhase } from "../src/core/simulation/GameSimulation.mjs";
import { buildThrowTrajectory } from "../src/core/simulation/CurveMath.mjs";

test("TASK-005 BossStateMachine: 0.60s telegraph -> ActiveParrySweep blocks straight lane, curved bypasses, Ember interrupts", () => {
  const data = loadTestData();
  const marcus = data.bossMap["ENEMY-001"]; // idle=3.0, telegraph=0.60, parry=0.90, recovery=1.20, lane [-18..18]
  const events = [];
  const boss = new BossController(marcus, (e) => events.push(e));

  assert.equal(boss.phase, BossPhase.IdleSpin);
  boss.update(3.01);
  assert.equal(boss.phase, BossPhase.ParryTelegraph);
  boss.update(0.61);
  assert.equal(boss.phase, BossPhase.ActiveParrySweep);

  // Straight throw (0 deg) is parried
  assert.equal(boss.checkBladeParry({ rimAngleDeg: 0, isEmberStrike: false }).parried, true);
  // Curved throw (-40 deg) bypasses center lane cleanly
  assert.equal(boss.checkBladeParry({ rimAngleDeg: -40, isEmberStrike: false }).parried, false);
  // Ember Strike interrupts active parry into Recovery
  const emberRes = boss.checkBladeParry({ rimAngleDeg: 0, isEmberStrike: true });
  assert.equal(emberRes.parried, false);
  assert.equal(emberRes.interrupted, true);
  assert.equal(boss.phase, BossPhase.Recovery);
});

test("TASK-005 EndlessGenerator: locks before LVL-005, unlocks after LVL-005, generates waves 1-6 per F5", () => {
  const data = loadTestData();
  const eco = new EconomyCalculator(data.balance, data.bladeMap);
  const saveSvc = new SaveService(new MemoryStorage(), data.balance);
  const save = saveSvc.load();
  const ach = new AchievementTracker(data.achievements, eco);
  const gen = new EndlessWaveGenerator({
    economyCalc: eco,
    bosses: data.bosses,
    chapters: data.chapters,
    balance: data.balance,
  });

  const sim = new GameSimulation({
    data,
    saveService: saveSvc,
    economyCalc: eco,
    achievementTracker: ach,
    endlessGenerator: gen,
  });

  // Endless locked initially
  assert.equal(sim.startEndlessRun().ok, false);

  // Generate waves 1..6 and verify wave 5 spawns Boss Marcus with F5 HP (12)
  for (let w = 1; w <= 6; w++) {
    const waveDef = gen.generateWave(w);
    if (w === 5) {
      assert.equal(waveDef.bossId, "ENEMY-001");
      assert.equal(waveDef.targetHp, 12);
    } else {
      assert.equal(waveDef.bossId, null);
    }
  }
});

test("TASK-005+013 GameSimulation: full Chapter 1 Boss victory, Defeat/Second Wind, & Achievements", () => {
  const data = loadTestData();
  const eco = new EconomyCalculator(data.balance, data.bladeMap);
  const saveSvc = new SaveService(new MemoryStorage(), data.balance);
  saveSvc.load();
  const ach = new AchievementTracker(data.achievements, eco);
  const gen = new EndlessWaveGenerator({
    economyCalc: eco,
    bosses: data.bosses,
    chapters: data.chapters,
    balance: data.balance,
  });

  const sim = new GameSimulation({
    data,
    saveService: saveSvc,
    economyCalc: eco,
    achievementTracker: ach,
    endlessGenerator: gen,
  });

  // Start Chapter 1 directly at LVL-005 (Marcus) to verify Boss clear unlocks Endless + Ch.2
  sim.startCampaignChapter(1);
  sim.stageIndexInChapter = 4;
  sim.loadStage(data.stageMap["LVL-005"]);
  sim.step(0.8); // exit Intro -> Playing
  assert.equal(sim.phase, RunPhase.Playing);

  // Simulate 3 consecutive failures (0 seals) -> Defeat once + Second Wind revive
  for (let i = 0; i < 3; i++) {
    sim.throwCooldown = 0;
    sim.shield.currentAngleDeg = 330; // Plate [0..60] sits at world 0° when shield=330° (local ~28-30°)
    const traj = buildThrowTrajectory({
      steer: 0,
      isCurved: false,
      physics: data.balance.physics,
      maxCurveAngleDeg: 48,
    });
    sim.launchTrajectory(traj);
    for (let t = 0; t < 30 && sim.activeBlades.length > 0; t++) {
      sim.shield.currentAngleDeg = 330;
      sim.step(1 / 60);
    }
  }
  assert.equal(sim.phase, RunPhase.Defeat);
  assert.equal(sim.sealsRemaining, 0);
  assert.equal(sim.useSecondWindRevive(), true);
  assert.equal(sim.useSecondWindRevive(), false); // Max 1 revive per run
  assert.equal(sim.phase, RunPhase.Playing);
  assert.equal(sim.sealsRemaining, 1);

  // Now clear LVL-005 -> should unlock Endless + Chapter 2
  sim.loadStage(data.stageMap["LVL-005"]);
  sim.step(0.8);
  let targetAngle = 210; // open wood sector on LVL-005 (plates 0..60, stuck 190 -> 210..350 is wide open)
  while (sim.phase === RunPhase.Playing) {
    targetAngle = 210 + (sim.cleanHitCount * 16) % 140;
    const shieldDegForOpenWood = (360 - targetAngle) % 360;
    sim.shield.currentAngleDeg = shieldDegForOpenWood;
    sim.throwCooldown = 0;
    const traj = buildThrowTrajectory({
      steer: 0,
      isCurved: false,
      physics: data.balance.physics,
      maxCurveAngleDeg: 48,
    });
    sim.launchTrajectory(traj);
    for (let f = 0; f < 30 && sim.phase === RunPhase.Playing && sim.activeBlades.length > 0; f++) {
      sim.shield.currentAngleDeg = shieldDegForOpenWood;
      sim.bossController.phase = BossPhase.IdleSpin;
      sim.step(1 / 60);
    }
  }
  assert.equal(sim.phase, RunPhase.KillCam);
  sim.step(0.7);
  assert.equal(sim.phase, RunPhase.Victory);
  assert.equal(saveSvc.data.endlessUnlocked, true);
  assert.equal(saveSvc.data.unlockedChapter, 2);

  // Achievement ACH-005 claim idempotency
  const c1 = ach.claim(saveSvc.data, "ACH-005");
  const c2 = ach.claim(saveSvc.data, "ACH-005");
  assert.equal(c1.ok, true);
  assert.equal(c1.rewardDinars, 100);
  assert.equal(c2.ok, false);
});
