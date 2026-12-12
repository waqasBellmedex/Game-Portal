import { evalQuadraticBezier } from "./CurveMath.mjs";
import { ThrowPlanner } from "./ThrowPlanner.mjs";
import { evaluateShieldAngularVel } from "./ShieldRotation.mjs";
import { resolveShieldImpact } from "./CollisionResolver.mjs";
import { BossController } from "./BossController.mjs";
import { normalizeAngle360 } from "../config/ConfigLoader.mjs";

export const RunPhase = Object.freeze({
  Idle: "Idle",
  Intro: "Intro",
  Playing: "Playing",
  KillCam: "KillCam",
  StageClear: "StageClear",
  Defeat: "Defeat",
  Victory: "Victory",
});

/**
 * Pure deterministic core gameplay engine (`GameSimulation`).
 * Drives fixed-timestep throws, Bézier travel, shield/boss collisions, Seals, Ember, and progression.
 */
export class GameSimulation {
  constructor({
    data,
    saveService,
    economyCalc,
    achievementTracker,
    endlessGenerator,
    rng = Math.random,
    onEvent = null,
    screenYDown = true,
  }) {
    this.data = data;
    this.balance = data.balance;
    this.saveService = saveService;
    this.eco = economyCalc;
    this.achievements = achievementTracker;
    this.endless = endlessGenerator;
    this.rng = rng;
    this.onEvent = onEvent || (() => {});
    this.planner = new ThrowPlanner(this.balance, screenYDown);

    this.phase = RunPhase.Idle;
    this.isPaused = false;
    this.runMode = "campaign"; // "campaign" | "endless"
    this.currentChapter = 1;
    this.stageIndexInChapter = 0;
    this.endlessWave = 1;
    this.endlessScore = 0;

    this.sealsRemaining = this.balance.combat.maxWarriorSeals;
    this.sealsLostThisStage = 0;
    this.sealsLostThisRun = 0;
    this.reviveUsedThisRun = false;

    this.emberCharge = 0;
    this.isEmberArmed = false;
    this.emberMax = this.balance.combat.emberMaxCharge;
    this.cleanHitCount = 0;
    this.firstArmorAttemptUsed = false;

    this.quiverRemaining = 0;
    this.throwCooldown = 0;
    this.introTimer = 0;
    this.killCamTimer = 0;
    this.stageTimeSec = 0;
    this.runDinars = 0;
    this.runShards = 0;
    this.nextBladeUid = 1;
    this.nextLaunchOrder = 1;

    this.activeBlades = [];
    this.shield = null;
    this.stageDef = null;
    this.bossController = null;
    this.isRunEnded = false;
    this.bountyDoubled = false;
  }

  _emit(evt) {
    this.onEvent(evt);
  }

  getEquippedBlade() {
    const save = this.saveService.data;
    const id = save.equippedBladeId || "BLADE-001";
    const def = this.data.bladeMap[id] || this.data.bladeMap["BLADE-001"];
    const level = save.blades[def.id]?.level || 1;
    const traitValue = this.eco.calcTraitValue(def, level);
    return { def, level, traitValue };
  }

  getThrowCooldownDuration() {
    const { def, traitValue } = this.getEquippedBlade();
    if (def.passiveType === "rapid_volley_ember_cap") {
      return traitValue; // BLADE-007 scales 0.22 -> 0.14
    }
    return this.balance.physics.baseThrowCooldown;
  }

  getEmberCap() {
    const { def, level } = this.getEquippedBlade();
    if (def.passiveType === "rapid_volley_ember_cap" && level >= 5) {
      return def.emberCapAtL5 ?? 4;
    }
    return this.balance.combat.emberMaxCharge;
  }

  getCurveMult() {
    const { def, traitValue } = this.getEquippedBlade();
    const bonus = def.passiveType === "curve_range_bonus" ? traitValue : 0;
    return (def.curveMult ?? 1.0) * (1 + bonus);
  }

  startCampaignChapter(chapterNumber) {
    const chapter = Math.min(5, Math.max(1, chapterNumber));
    this.runMode = "campaign";
    this.currentChapter = chapter;
    this.stageIndexInChapter = 0;
    this.sealsRemaining = this.balance.combat.maxWarriorSeals;
    this.sealsLostThisRun = 0;
    this.reviveUsedThisRun = false;
    this.emberCharge = 0;
    this.isEmberArmed = false;
    this.runDinars = 0;
    this.runShards = 0;
    this.isRunEnded = false;
    this.loadStage(this._getCampaignStage(chapter, 0));
  }

  startEndlessRun() {
    if (!this.saveService.data.endlessUnlocked) {
      return { ok: false, reason: "endless_locked" };
    }
    this.runMode = "endless";
    this.endlessWave = 1;
    this.endlessScore = 0;
    this.sealsRemaining = this.balance.combat.maxWarriorSeals;
    this.sealsLostThisRun = 0;
    this.reviveUsedThisRun = false;
    this.emberCharge = 0;
    this.isEmberArmed = false;
    this.runDinars = 0;
    this.runShards = 0;
    this.isRunEnded = false;
    this.loadStage(this.endless.generateWave(1));
    return { ok: true };
  }

  _getCampaignStage(chapter, idx) {
    const stages = this.data.stages.filter((s) => s.chapter === chapter);
    return stages[idx] || stages[0];
  }

  loadStage(stageDef) {
    this.stageDef = stageDef;
    this.currentChapter = stageDef.chapter;
    this.isPaused = false;
    this.isRunEnded = false;
    this.bountyDoubled = false;
    this.sealsLostThisStage = 0;
    this.cleanHitCount = 0;
    this.firstArmorAttemptUsed = false;
    this.stageTimeSec = 0;
    this.throwCooldown = 0;
    this.activeBlades = [];
    this.planner.resetPointer();

    this.emberMax = this.getEmberCap();
    const { def, traitValue } = this.getEquippedBlade();
    if (def.passiveType === "starting_ember_charge" && !this.isEmberArmed) {
      this.emberCharge = Math.min(this.emberMax, Math.round(traitValue));
      if (this.emberCharge >= this.emberMax) {
        this.isEmberArmed = true;
      }
    }

    let uid = 1;
    this.shield = {
      currentAngleDeg: 0,
      angularVelDegPerSec: evaluateShieldAngularVel(stageDef.rotation, 0),
      targetHp: stageDef.targetHp,
      maxHp: stageDef.targetHp,
      frostSlowTimer: 0,
      frostSlowPct: 0,
      plates: (stageDef.plates || []).map((p, idx) => ({
        id: `plate_${idx}`,
        startDeg: p.startDeg,
        endDeg: p.endDeg,
        destroyed: false,
      })),
      gems: (stageDef.gemAngles || []).map((ang, idx) => ({
        id: `gem_${idx}`,
        angleDeg: ang,
        collected: false,
      })),
      stuckBlades: (stageDef.preStuckAngles || []).map((ang) => ({
        id: uid++,
        angleDeg: ang,
        bladeId: "PRE-STUCK",
        isPreStuck: true,
        isEmber: false,
      })),
    };
    this.nextBladeUid = uid;
    this.quiverRemaining = stageDef.targetHp;

    if (stageDef.bossId) {
      const bossDef = stageDef.bossOverride || this.data.bossMap[stageDef.bossId];
      this.bossController = new BossController(bossDef, (e) => this._emit(e));
    } else {
      this.bossController = null;
    }

    this.phase = RunPhase.Intro;
    this.introTimer = this.balance.combat.stageIntroSec;
    this._emit({
      type: "StageLoaded",
      stageDef,
      bossDef: this.bossController?.bossDef || null,
    });
  }

  canThrowNow() {
    if (this.isPaused || this.phase !== RunPhase.Playing || this.isRunEnded) {
      return false;
    }
    if (this.throwCooldown > 0) return false;
    if (this.activeBlades.length >= this.balance.physics.maxActiveBlades) return false;
    if (this.quiverRemaining <= 0) return false;
    return true;
  }

  launchTrajectory(trajectory) {
    if (!this.canThrowNow()) {
      return { fired: false };
    }
    const { def } = this.getEquippedBlade();
    const speed = this.balance.physics.baseFlightSpeed * (def.speedMult ?? 1.0);
    const flightDuration = Math.max(0.08, trajectory.arcLength / speed);
    const isEmber = this.isEmberArmed;
    if (isEmber) {
      this.isEmberArmed = false;
      this.emberCharge = 0;
    }

    this.quiverRemaining = Math.max(0, this.quiverRemaining - 1);
    this.throwCooldown = this.getThrowCooldownDuration();

    const bladeObj = {
      uid: this.nextBladeUid++,
      launchOrder: this.nextLaunchOrder++,
      bladeId: def.id,
      throwType: trajectory.throwType,
      steer: trajectory.steer,
      rimAngleDeg: trajectory.rimAngleDeg,
      p0: trajectory.p0,
      p1: trajectory.p1,
      p2: trajectory.p2,
      t: 0,
      duration: flightDuration,
      isEmber,
      pos: { ...trajectory.p0 },
      parryChecked: false,
    };
    this.activeBlades.push(bladeObj);

    this._emit({
      type: "BladeLaunched",
      blade: bladeObj,
    });
    return { fired: true, blade: bladeObj };
  }

  handlePointerDown(evt) {
    if (this.isPaused || this.phase !== RunPhase.Playing) return null;
    return this.planner.onPointerDown(evt);
  }

  handlePointerMove(evt) {
    if (this.isPaused || this.phase !== RunPhase.Playing) return null;
    const res = this.planner.onPointerMove({
      ...evt,
      curveMult: this.getCurveMult(),
      invertCurveDrag: Boolean(this.saveService.data.settings.invertCurveDrag),
    });
    if (res?.state === "AimingCurve" && this.bossController) {
      res.crossesActiveParry = this.bossController.isDangerParryActiveOrTelegraph(
        res.trajectory.rimAngleDeg
      );
    }
    return res;
  }

  handlePointerUp(evt) {
    const res = this.planner.onPointerUp({
      ...evt,
      curveMult: this.getCurveMult(),
      invertCurveDrag: Boolean(this.saveService.data.settings.invertCurveDrag),
    });
    if (res.action === "fire") {
      return this.launchTrajectory(res.trajectory);
    }
    return { fired: false, canceled: res.action === "cancel" };
  }

  handleFocusLost() {
    this.planner.onFocusLost();
  }

  setPaused(paused) {
    this.isPaused = Boolean(paused);
    if (this.isPaused) {
      this.planner.resetPointer();
    }
  }

  /**
   * Fixed-timestep update (`dt = 1/60`).
   */
  step(dt) {
    if (this.isPaused) return;

    if (this.phase === RunPhase.Intro) {
      this.introTimer -= dt;
      if (this.introTimer <= 0) {
        this.phase = RunPhase.Playing;
        this._emit({ type: "StageStarted", stageDef: this.stageDef });
      }
      return;
    }

    if (this.phase === RunPhase.KillCam) {
      this.killCamTimer -= dt;
      if (this.killCamTimer <= 0) {
        this._finishStageClear();
      }
      return;
    }

    if (this.phase !== RunPhase.Playing) return;

    this.stageTimeSec += dt;
    if (this.throwCooldown > 0) {
      this.throwCooldown = Math.max(0, this.throwCooldown - dt);
    }

    // Update shield frost slow & spin
    if (this.shield.frostSlowTimer > 0) {
      this.shield.frostSlowTimer = Math.max(0, this.shield.frostSlowTimer - dt);
    }
    let vel = evaluateShieldAngularVel(this.stageDef.rotation, this.stageTimeSec);
    if (this.shield.frostSlowTimer > 0) {
      vel *= 1 - (this.shield.frostSlowPct || 0);
    }
    this.shield.angularVelDegPerSec = vel;
    this.shield.currentAngleDeg = normalizeAngle360(
      this.shield.currentAngleDeg + vel * dt
    );

    if (this.bossController) {
      this.bossController.update(dt);
    }

    // Advance projectiles deterministically sorted by launchOrder
    this.activeBlades.sort((a, b) => a.launchOrder - b.launchOrder);
    const remaining = [];

    for (const blade of this.activeBlades) {
      if (this.isRunEnded || this.phase !== RunPhase.Playing) {
        break;
      }
      blade.t = Math.min(1, blade.t + dt / blade.duration);
      blade.pos = evalQuadraticBezier(blade.p0, blade.p1, blade.p2, blade.t);

      // Boss Parry Plane check
      if (
        this.bossController &&
        !blade.parryChecked &&
        blade.pos.y >= this.balance.physics.parryPlaneY
      ) {
        blade.parryChecked = true;
        const parryRes = this.bossController.checkBladeParry({
          rimAngleDeg: blade.rimAngleDeg,
          isEmberStrike: blade.isEmber,
        });
        if (parryRes.parried) {
          this._applyFailedThrow("BossParry", blade);
          continue;
        }
        if (parryRes.interrupted) {
          this._emit({ type: "BossParryInterrupted", blade });
        }
      }

      if (blade.t >= 1) {
        this._resolveArrival(blade);
      } else {
        remaining.push(blade);
      }
    }

    if (this.phase === RunPhase.Playing) {
      this.activeBlades = remaining;
    } else {
      this.activeBlades = [];
    }
  }

  _resolveArrival(blade) {
    const { def, traitValue } = this.getEquippedBlade();
    const res = resolveShieldImpact({
      shield: this.shield,
      impactWorldDeg: blade.rimAngleDeg,
      bladeDef: def,
      traitValue,
      isEmberStrike: blade.isEmber,
      cleanHitCount: this.cleanHitCount,
      balance: this.balance,
      nextBladeId: blade.uid,
    });

    if (res.outcome === "ArmorDeflect" || res.outcome === "StuckClash") {
      this._applyFailedThrow(res.outcome, blade, res);
      return;
    }

    this.cleanHitCount++;
    const save = this.saveService.data;

    if (blade.throwType === "Curved") {
      save.stats.curvedHits = (save.stats.curvedHits || 0) + 1;
    }
    if (blade.isEmber) {
      save.stats.emberStrikes = (save.stats.emberStrikes || 0) + 1;
    }

    // Gem payout
    let gemDinars = 0;
    if (res.collectedGemId) {
      save.stats.gemsShattered = (save.stats.gemsShattered || 0) + 1;
      const { level } = this.getEquippedBlade();
      gemDinars = this.eco.calcGemDinars({
        chapter: this.currentChapter,
        equippedBladeId: def.id,
        bladeLevel: level,
      });
      this.eco.grantCurrency(save, gemDinars, 0);
      this.runDinars += gemDinars;
    }

    // Keep quiver synchronized with TargetHP (refund excess if 2-dmg hit capped HP at 0)
    if (this.quiverRemaining > this.shield.targetHp) {
      // Unused blades left in quiver become UnusedBladeBonus on stage clear!
    }

    // Ember progression (non-Ember hits build Ember up to cap)
    if (!blade.isEmber && res.emberDelta > 0) {
      const cap = this.getEmberCap();
      this.emberMax = cap;
      this.emberCharge = Math.min(cap, this.emberCharge + res.emberDelta);
      if (this.emberCharge >= cap && !this.isEmberArmed) {
        this.isEmberArmed = true;
        this._emit({ type: "EmberArmed" });
      }
    }

    if (this.bossController && !res.shieldCleared) {
      this.bossController.triggerFlinch();
    }

    if (this.runMode === "endless") {
      this.endlessScore += res.damage * 10 + (res.collectedGemId ? 25 : 0);
    }

    const unlockedToasts = this.achievements.sync(save);

    this._emit({
      type: "ShieldImpact",
      blade,
      result: res,
      gemDinars,
      unlockedAchievements: unlockedToasts,
    });

    if (res.shieldCleared) {
      if (this.bossController) {
        this.bossController.markDefeated();
      }
      this.phase = RunPhase.KillCam;
      this.killCamTimer = this.balance.juice.killCamDurationRealSec;
      this._emit({
        type: "KillCamStarted",
        isBoss: Boolean(this.bossController),
        stageDef: this.stageDef,
      });
    }
  }

  _applyFailedThrow(reason, blade, collisionRes = null) {
    const { def, traitValue } = this.getEquippedBlade();

    // Always refund failed throw so quiver never soft-locks TargetHP
    this.quiverRemaining = Math.max(this.shield.targetHp, this.quiverRemaining + 1);

    // BLADE-008 first armor hit save roll
    if (
      reason === "ArmorDeflect" &&
      !this.firstArmorAttemptUsed &&
      def.passiveType === "first_armor_save_chance"
    ) {
      this.firstArmorAttemptUsed = true;
      if (this.rng() < traitValue) {
        this._emit({
          type: "SealSaved",
          blade,
          reason,
        });
        return;
      }
    } else if (reason === "ArmorDeflect") {
      this.firstArmorAttemptUsed = true;
    }

    if (this.isRunEnded) return;

    this.sealsRemaining = Math.max(0, this.sealsRemaining - 1);
    this.sealsLostThisStage++;
    this.sealsLostThisRun++;
    this.emberCharge = 0;
    this.isEmberArmed = false;

    this._emit({
      type: "ThrowDeflected",
      reason,
      blade,
      collisionRes,
      sealsRemaining: this.sealsRemaining,
    });

    if (this.sealsRemaining === 0 && !this.isRunEnded) {
      this.isRunEnded = true;
      this.phase = RunPhase.Defeat;
      this.activeBlades = [];
      this.planner.resetPointer();
      if (this.runMode === "endless") {
        this._recordEndlessBest();
      }
      this.saveService.save();
      this._emit({
        type: "RunDefeated",
        canRevive: !this.reviveUsedThisRun,
        dinarsEarnedSoFar: this.runDinars,
      });
    }
  }

  triggerKillCamFinishNow() {
    if (this.phase === RunPhase.KillCam) {
      this._finishStageClear();
    }
  }

  _finishStageClear() {
    const save = this.saveService.data;
    const { def, level } = this.getEquippedBlade();
    const unusedBlades = Math.max(0, this.quiverRemaining);
    const isBoss = Boolean(this.bossController);

    let clearDinars = 0;
    if (this.runMode === "endless") {
      clearDinars = this.stageDef.clearDinars;
      this.endlessScore += 50 + (isBoss ? 150 : 0);
      save.endlessBestWave = Math.max(save.endlessBestWave || 0, this.endlessWave);
      save.endlessBestScore = Math.max(save.endlessBestScore || 0, this.endlessScore);
    } else if (isBoss) {
      clearDinars = this.stageDef.clearDinars;
      if (def.passiveType === "stage_gold_bonus") {
        clearDinars = Math.round(
          clearDinars * (1 + this.eco.calcTraitValue(def, level))
        );
      }
      clearDinars += this.balance.economy.unusedBladeBonus * unusedBlades;
    } else {
      clearDinars = this.eco.calcStageClearDinars({
        stageNumber: this.stageDef.stageNumber,
        sealsLost: this.sealsLostThisStage,
        equippedBladeId: def.id,
        bladeLevel: level,
        unusedBlades,
      });
    }

    const clearShards = this.stageDef.clearShards || 0;
    this.eco.grantCurrency(save, clearDinars, clearShards);
    this.runDinars += clearDinars;
    this.runShards += clearShards;

    save.stats.clearedStages[this.stageDef.id] = true;
    if (isBoss && this.bossController) {
      save.stats.defeatedBosses[this.bossController.bossDef.id] = true;
      if (this.sealsRemaining === this.balance.combat.maxWarriorSeals) {
        save.stats.bossPerfectClears = (save.stats.bossPerfectClears || 0) + 1;
      }

      // Restore +1 Seal up to max 3 on boss kill (DOC-006)
      this.sealsRemaining = Math.min(
        this.balance.combat.maxWarriorSeals,
        this.sealsRemaining + this.balance.combat.bossPostWinSealRestore
      );

      if (this.runMode === "campaign") {
        const stars =
          this.sealsLostThisRun === 0 ? 3 : this.sealsLostThisRun === 1 ? 2 : 1;
        const chKey = String(this.currentChapter);
        save.chapterStars[chKey] = Math.max(save.chapterStars[chKey] || 0, stars);

        if (this.currentChapter === 1) {
          save.endlessUnlocked = true;
        }
        if (this.currentChapter < 5) {
          save.unlockedChapter = Math.max(
            save.unlockedChapter || 1,
            this.currentChapter + 1
          );
        } else {
          save.grandMasterEmblem = true;
        }
      }
    }

    const unlockedToasts = this.achievements.sync(save);
    this.saveService.save();

    const isChapterClear = isBoss && this.runMode === "campaign";
    this.phase = isChapterClear ? RunPhase.Victory : RunPhase.StageClear;
    this._emit({
      type: "StageCleared",
      stageDef: this.stageDef,
      clearDinars,
      clearShards,
      isBoss,
      isChapterClear,
      stars:
        this.sealsLostThisRun === 0 ? 3 : this.sealsLostThisRun === 1 ? 2 : 1,
      unlockedAchievements: unlockedToasts,
    });
  }

  _recordEndlessBest() {
    const save = this.saveService.data;
    save.endlessBestWave = Math.max(save.endlessBestWave || 0, this.endlessWave);
    save.endlessBestScore = Math.max(save.endlessBestScore || 0, this.endlessScore);
  }

  advanceToNextStage() {
    if (this.runMode === "endless") {
      this.endlessWave++;
      this.loadStage(this.endless.generateWave(this.endlessWave));
      return;
    }

    if (this.stageIndexInChapter < 4) {
      this.stageIndexInChapter++;
      this.loadStage(
        this._getCampaignStage(this.currentChapter, this.stageIndexInChapter)
      );
    } else if (this.currentChapter < 5) {
      this.startCampaignChapter(this.currentChapter + 1);
    }
  }

  useSecondWindRevive() {
    if (
      this.phase !== RunPhase.Defeat ||
      this.reviveUsedThisRun
    ) {
      return false;
    }
    this.reviveUsedThisRun = true;
    this.isRunEnded = false;
    this.sealsRemaining = 1;
    this.quiverRemaining = Math.max(this.shield.targetHp, this.quiverRemaining);
    this.phase = RunPhase.Playing;
    this._emit({ type: "SecondWindRevived", sealsRemaining: 1 });
    return true;
  }

  applyDoubleBossBounty() {
    if (this.bountyDoubled || !this.bossController) return 0;
    this.bountyDoubled = true;
    const bonus = this.stageDef.clearDinars;
    this.eco.grantCurrency(this.saveService.data, bonus, 0);
    this.runDinars += bonus;
    this.saveService.save();
    return bonus;
  }
}
