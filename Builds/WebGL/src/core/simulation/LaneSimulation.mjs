import {
  applyDamageToGate,
  clamp,
  createGate,
  resolveGatePairCrossing,
} from "./SquadAndGate.mjs";

export const StagePhase = Object.freeze({
  Idle: "Idle",
  Intro: "Intro",
  Active: "Active",
  BossWarning: "BossWarning",
  BossFight: "BossFight",
  VictorySlowMo: "VictorySlowMo",
  Victory: "Victory",
  Defeat: "Defeat",
});

/**
 * Pure fixed-step lane shooter simulation (`LegionGate.Core`).
 * Drives horizontal drag, 24-unit DPS scaling, shoot-to-flip Math Gates,
 * Reward Barrels, Enemy Swarms + non-recursive Volt Hound AoE, and Giant Titan Bosses.
 */
export class LaneSimulation {
  constructor({
    data,
    saveService,
    economyCalc,
    achievementTracker,
    endlessGenerator,
    onEvent = null,
  }) {
    this.data = data;
    this.balance = data.balance;
    this.phys = data.balance.physics;
    this.saveService = saveService;
    this.eco = economyCalc;
    this.achievements = achievementTracker;
    this.endless = endlessGenerator;
    this.onEvent = onEvent || (() => {});

    this.phase = StagePhase.Idle;
    this.isPaused = false;
    this.runMode = "campaign"; // "campaign" | "endless"
    this.stageDef = null;
    this.endlessWave = 1;
    this.endlessScore = 0;

    this.squadCount = 1;
    this.initialSquadCount = 1;
    this.squadTargetX = 0;
    this.squadAnchorX = 0;
    this.squadLeanDeg = 0;
    this.fireTimer = 0;

    this.gatlingTimer = 0;
    this.spreadTimer = 0;
    this.shieldTimer = 0;
    this.shieldStacks = 0;

    this.introTimer = 0;
    this.bossWarnTimer = 0;
    this.slowMoTimer = 0;
    this.stageElapsed = 0;
    this.runCredits = 0;
    this.runCores = 0;
    this.reviveUsedThisRun = false;
    this.bountyDoubled = false;

    this.nextUid = 1;
    this.sectionIndex = 0;
    this.sectionSpawnTimer = 0;
    this.gatePairs = [];
    this.barrels = [];
    this.enemies = [];
    this.projectiles = [];
    this.boss = null;
  }

  _emit(evt) {
    this.onEvent(evt);
  }

  getEquippedWeapon() {
    const id = this.saveService.data.equippedWeaponId || "WPN-001";
    return this.data.weaponMap[id] || this.data.weaponMap["WPN-001"];
  }

  getShotStats() {
    return this.eco.calcShotStats({
      weaponDef: this.getEquippedWeapon(),
      damageLevel: this.saveService.data.damageLevel,
      fireRateLevel: this.saveService.data.fireRateLevel,
      squadCount: this.squadCount,
      isGatlingActive: this.gatlingTimer > 0,
    });
  }

  startCampaignStage(stageNumber) {
    const idx = clamp(Math.floor(stageNumber) - 1, 0, this.data.stages.length - 1);
    this.runMode = "campaign";
    this.endlessScore = 0;
    this.runCredits = 0;
    this.runCores = 0;
    this.reviveUsedThisRun = false;
    this.loadStage(this.data.stages[idx]);
  }

  startEndlessRun() {
    if (!this.saveService.data.endlessUnlocked) {
      return { ok: false, reason: "endless_locked" };
    }
    this.runMode = "endless";
    this.endlessWave = 1;
    this.endlessScore = 0;
    this.runCredits = 0;
    this.runCores = 0;
    this.reviveUsedThisRun = false;
    this.loadStage(this.endless.generateWave(1));
    return { ok: true };
  }

  advanceEndlessWave() {
    this.endlessWave++;
    this.loadStage(this.endless.generateWave(this.endlessWave));
  }

  loadStage(stageDef) {
    this.stageDef = stageDef;
    this.isPaused = false;
    this.bountyDoubled = false;
    this.stageElapsed = 0;
    this.sectionIndex = 0;
    this.sectionSpawnTimer = 0.4;
    this.gatePairs = [];
    this.barrels = [];
    this.enemies = [];
    this.projectiles = [];
    this.boss = null;

    if (!this.runMode || this.runMode === "campaign" || this.endlessWave === 1) {
      const startUnits = this.saveService.data.startingSquadLevel || 1;
      this.squadCount = startUnits;
      this.initialSquadCount = startUnits;
      this.gatlingTimer = 0;
      this.spreadTimer = 0;
      this.shieldTimer = 0;
      this.shieldStacks = 0;
    }
    this.squadTargetX = 0;
    this.squadAnchorX = 0;
    this.squadLeanDeg = 0;
    this.fireTimer = 0;

    this.phase = StagePhase.Intro;
    this.introTimer = 0.65;
    this._emit({ type: "StageLoaded", stageDef });
  }

  moveHorizontalDelta(dxScreen, screenWidth) {
    if (
      this.isPaused ||
      (this.phase !== StagePhase.Active &&
        this.phase !== StagePhase.BossWarning &&
        this.phase !== StagePhase.BossFight)
    ) {
      return;
    }
    const w = Math.max(1, screenWidth || 360);
    const sens = (this.saveService.data.settings?.sensitivity ?? 1.0) * this.phys.bridgeSensitivity;
    const dxWorld = (dxScreen / w) * sens;
    this.squadTargetX = clamp(
      this.squadTargetX + dxWorld,
      this.phys.laneMinX,
      this.phys.laneMaxX
    );
  }

  setTargetXDirect(x) {
    this.squadTargetX = clamp(x, this.phys.laneMinX, this.phys.laneMaxX);
  }

  setPaused(paused) {
    this.isPaused = Boolean(paused);
  }

  _spawnNextSection() {
    const sections = this.stageDef.sections || [];
    if (this.sectionIndex >= sections.length) return;
    const sec = sections[this.sectionIndex];
    const zone = this.stageDef.zone || 1;
    const zoneScale = Math.pow(1.35, zone - 1);
    const benefitSide =
      sec.benefitSide || (this.sectionIndex % 2 === 0 ? "left" : "right");
    const benefitDir = benefitSide === "left" ? -1 : 1;
    const enemyDir = -benefitDir;

    // Split Two-Lane Section: Benefit Gate + Weapon Chest on one lane, Enemy Swarm on opposite lane
    const gatesArr = sec.gates || [];
    if (gatesArr.length >= 1) {
      const scoreGate = (g) =>
        g.op === "Mul" ? g.val * 100 : g.op === "Div" ? -50 : g.val;
      const chosenDef =
        gatesArr.length === 1
          ? gatesArr[0]
          : gatesArr.reduce((best, g) => (scoreGate(g) > scoreGate(best) ? g : best), gatesArr[0]);
      const pairId = `pair_${this.nextUid++}`;
      const pair = {
        pairId,
        benefitSide,
        z: 24.5,
        resolved: false,
        left: createGate({
          id: `${pairId}_L`,
          pairId,
          side: benefitSide,
          op: chosenDef.op,
          val: chosenDef.val,
          centerX: benefitDir * 1.65,
          moving: Boolean(sec.movingGates),
        }),
        right: null,
      };
      this.gatePairs.push(pair);
      this._emit({ type: "GatePairSpawned", pair });
    }

    // Breakable Reward Barrels / Weapon Chests strictly in Benefit Lane
    const barrelDefs = sec.barrels || [];
    barrelDefs.forEach((bId, i) => {
      const def = this.data.barrelMap[bId];
      if (!def) return;
      const hp = Math.round(def.baseHp * zoneScale);
      const bx = clamp(benefitDir * (1.65 + (i % 2 === 0 ? 0.0 : -0.45)), -2.65, 2.65);
      const barrel = {
        uid: this.nextUid++,
        def,
        x: bx,
        z: 21.5 + i * 2.2,
        hp,
        maxHp: hp,
        destroyed: false,
      };
      this.barrels.push(barrel);
      this._emit({ type: "BarrelSpawned", barrel });
    });

    // Enemy Swarm Pack strictly on OPPOSITE lane from Benefits
    const enemyColumns = [0.78, 1.48, 2.15, 2.75];
    let enemyOffset = 0;
    const stageNum = this.stageDef.stageNumber || 1;
    for (const pack of sec.enemies || []) {
      const eDef = this.data.enemyMap[pack.id];
      if (!eDef) continue;
      let hp = 1;
      if (eDef.id === "ENEMY-S01") {
        hp = zone >= 3 ? 2 : 1;
      } else if (eDef.id === "ENEMY-S04") {
        hp = 2 + Math.floor((stageNum - 1) / 5);
      } else if (eDef.id === "ENEMY-S03") {
        hp = 3 + Math.floor((stageNum - 1) / 4);
      } else if (eDef.id === "ENEMY-S02") {
        hp = 5 + Math.floor((stageNum - 1) / 3);
      } else {
        hp = Math.max(1, Math.round(eDef.baseHp / 20));
      }

      for (let i = 0; i < pack.count; i++) {
        const colIdx = (enemyOffset + i) % enemyColumns.length;
        const rowIdx = Math.floor((enemyOffset + i) / enemyColumns.length);
        const startX = clamp(enemyDir * enemyColumns[colIdx], -2.85, 2.85);
        const enemy = {
          uid: this.nextUid++,
          def: eDef,
          laneSide: enemyDir,
          baseX: startX,
          x: startX,
          z: this.phys.enemySpawnZ + 2.5 + rowIdx * 1.35,
          hp,
          maxHp: hp,
          slowTimer: 0,
          alive: true,
          phaseSeed: enemyOffset + i,
        };
        this.enemies.push(enemy);
        this._emit({ type: "EnemySpawned", enemy });
      }
      enemyOffset += pack.count;
    }

    this.sectionIndex++;
  }

  _spawnGiantBoss() {
    const bossDef = this.data.bossMap[this.stageDef.bossId];
    const zone = this.stageDef.zone || 1;
    const hp =
      this.stageDef.bossHpOverride ||
      (zone === 1 && !this.stageDef.isOverlord
        ? 500 + (this.stageDef.stageInZone || 1) * 25
        : zone === 1 && this.stageDef.isOverlord
        ? 750
        : this.eco.calcStageBossHp(
            bossDef,
            this.stageDef.stageInZone,
            this.stageDef.isOverlord
          ));
    this.boss = {
      def: bossDef,
      x: 0,
      z: this.phys.bossSpawnZ,
      hp,
      maxHp: hp,
      hazardState: "Marching", // "Marching" | "TelegraphHazard"
      hazardTimer: bossDef.hazardIntervalSec,
      hazardLaneCenterX: 0,
      hazardHalfWidth: bossDef.hazardHalfWidth,
      minionTimer: bossDef.minionIntervalSec || 0,
      shieldTimer: bossDef.shieldCycleSec || 0,
      shieldActive: false,
      alive: true,
    };
    this._emit({ type: "BossSpawned", boss: this.boss });
  }

  _fireVolley() {
    const wpn = this.getEquippedWeapon();
    const { visualCount, shotDamage } = this.getShotStats();
    if (visualCount <= 0) return;

    const pellets = wpn.pellets || 1;
    const isSpreadBuff = this.spreadTimer > 0;
    const totalAngles = [];

    if (pellets === 1) {
      totalAngles.push({ deg: 0, dmgMult: 1.0 });
    } else {
      const halfSpread = wpn.spreadDeg || 6;
      for (let i = 0; i < pellets; i++) {
        const frac = pellets === 1 ? 0 : (i / (pellets - 1)) * 2 - 1;
        totalAngles.push({ deg: frac * halfSpread, dmgMult: 1.0 });
      }
    }

    if (isSpreadBuff) {
      totalAngles.push(
        { deg: -this.phys.triSpreadAngleDeg, dmgMult: this.phys.triSpreadDmgMult },
        { deg: this.phys.triSpreadAngleDeg, dmgMult: this.phys.triSpreadDmgMult }
      );
    }

    // Cap visual laser streams cleanly (1..4) so lasers never flood the screen
    const visualSlots = clamp(Math.ceil(visualCount / 4), 1, 4);
    const dmgScalePerStream = visualCount / visualSlots;
    const powerDamage = Math.max(1, Math.round(this.squadCount / visualSlots));

    for (let s = 0; s < visualSlots; s++) {
      const offsetFrac = visualSlots === 1 ? 0 : (s / (visualSlots - 1)) * 2 - 1;
      const startX = this.squadAnchorX + offsetFrac * Math.min(0.85, visualCount * 0.08);
      for (const ang of totalAngles) {
        const rad = (ang.deg * Math.PI) / 180;
        const proj = {
          uid: this.nextUid++,
          x: startX,
          z: this.phys.squadZ + 0.5,
          vx: Math.sin(rad) * this.phys.projectileSpeed,
          vz: Math.cos(rad) * this.phys.projectileSpeed,
          damage: shotDamage * dmgScalePerStream * ang.dmgMult,
          powerDamage,
          gateBarrelDamage:
            shotDamage * dmgScalePerStream * ang.dmgMult * (wpn.gateBarrelMult || 1.0),
          pierceLeft: wpn.pierceCount || 1,
          slowPct: wpn.slowPct || 0,
          slowDurationSec: wpn.slowDurationSec || 0,
          color: this.gatlingTimer > 0 ? "#FFC83D" : wpn.tracerColor,
          hitIds: new Set(),
          alive: true,
        };
        this.projectiles.push(proj);
      }
    }

    this._emit({
      type: "VolleyFired",
      weapon: wpn,
      anchorX: this.squadAnchorX,
      visualCount,
      isGatling: this.gatlingTimer > 0,
    });
  }

  /**
   * Non-recursive Volt Hound AoE explosion (`visited` Set prevents infinite recursion loops).
   */
  _killEnemy(enemy, visited = new Set()) {
    if (!enemy.alive || visited.has(enemy.uid)) return;
    visited.add(enemy.uid);
    enemy.alive = false;

    const save = this.saveService.data;
    const creditsEarned = enemy.def.creditDrop || 3;
    this.eco.grantCurrency(save, creditsEarned, 0);
    this.runCredits += creditsEarned;
    if (this.runMode === "endless") {
      this.endlessScore += creditsEarned * 4;
    }

    this._emit({ type: "EnemyKilled", enemy, creditsEarned });

    if (enemy.def.aoeOnDeath) {
      const rSq = this.phys.voltAoERadius * this.phys.voltAoERadius;
      const aoeDmg = this.phys.voltAoEDamage;
      this._emit({ type: "VoltExplosion", x: enemy.x, z: enemy.z });
      for (const other of this.enemies) {
        if (!other.alive || visited.has(other.uid)) continue;
        const dx = other.x - enemy.x;
        const dz = other.z - enemy.z;
        if (dx * dx + dz * dz <= rSq) {
          other.hp -= aoeDmg;
          if (other.hp <= 0) {
            this._killEnemy(other, visited);
          }
        }
      }
    }
  }

  _applyBarrelReward(barrel) {
    const save = this.saveService.data;
    save.stats.barrelsShattered = (save.stats.barrelsShattered || 0) + 1;
    const def = barrel.def;
    const zone = this.stageDef.zone || 1;

    if (def.rewardType === "squad") {
      const add = zone >= 3 ? def.squadZone34 : def.squadZone12;
      this.squadCount = clamp(this.squadCount + add, 0, this.phys.maxLogicalSquad);
    } else if (def.rewardType === "gatling") {
      this.gatlingTimer = def.durationSec;
    } else if (def.rewardType === "spread") {
      this.spreadTimer = def.durationSec;
    } else if (def.rewardType === "shield") {
      this.shieldTimer = def.durationSec;
      this.shieldStacks = def.stacks;
    } else if (def.rewardType === "credits") {
      const amt = Math.round((def.baseCredits || 35) * zone);
      this.eco.grantCurrency(save, amt, 0);
      this.runCredits += amt;
    }
    this._recordMaxSquad();
    this.achievements.sync(save);
    this._emit({ type: "BarrelShattered", barrel });
  }

  _recordMaxSquad() {
    const save = this.saveService.data;
    if (this.squadCount > (save.stats.maxSquadReached || 1)) {
      save.stats.maxSquadReached = this.squadCount;
    }
  }

  _loseTroopers(count, reason) {
    if (this.shieldStacks > 0 && this.shieldTimer > 0) {
      this.shieldStacks--;
      this._emit({ type: "ShieldAbsorbed", stacksLeft: this.shieldStacks, reason });
      if (this.shieldStacks <= 0) this.shieldTimer = 0;
      return;
    }
    this.squadCount = Math.max(0, this.squadCount - count);
    this._emit({ type: "SquadDamaged", lost: count, reason, squadCount: this.squadCount });
    if (this.squadCount <= 0) {
      this._triggerDefeat(reason);
    }
  }

  _triggerDefeat(reason) {
    if (this.phase === StagePhase.Defeat || this.phase === StagePhase.Victory) return;
    this.phase = StagePhase.Defeat;
    if (this.runMode === "endless") {
      const save = this.saveService.data;
      save.endlessBestWave = Math.max(save.endlessBestWave || 0, this.endlessWave);
      save.endlessBestScore = Math.max(save.endlessBestScore || 0, this.endlessScore);
    }
    this.saveService.save();
    this._emit({
      type: "RunDefeated",
      reason,
      canRevive: !this.reviveUsedThisRun,
      creditsEarned: this.runCredits,
    });
  }

  useRevive() {
    if (this.phase !== StagePhase.Defeat || this.reviveUsedThisRun) return false;
    this.reviveUsedThisRun = true;
    this.squadCount = Math.max(5, this.initialSquadCount);
    // Push back boss/enemies slightly for fair recovery
    if (this.boss && this.boss.z < 8.0) {
      this.boss.z = 8.0;
      this.phase = StagePhase.BossFight;
    } else {
      this.phase = this.boss ? StagePhase.BossFight : StagePhase.Active;
    }
    this.enemies = this.enemies.filter((e) => e.z > 4.0);
    this._emit({ type: "SquadRevived", squadCount: this.squadCount });
    return true;
  }

  _finishVictory() {
    const save = this.saveService.data;
    const isOverlord = Boolean(this.stageDef.isOverlord);
    const clearCredits = this.eco.calcClearCredits(
      this.stageDef.stageNumber,
      this.squadCount
    );
    const bounty = isOverlord ? this.boss.def.overlordCredits : 0;
    const cores = isOverlord
      ? this.runMode === "endless"
        ? this.balance.economy.endless.bossCoreReward
        : this.boss.def.overlordCores
      : 0;

    const totalWinCredits = clearCredits + bounty;
    this.eco.grantCurrency(save, totalWinCredits, cores);
    this.runCredits += totalWinCredits;
    this.runCores += cores;

    if (this.runMode === "campaign") {
      if (this.stageDef.id === "LVL-001") {
        save.stats.clearedLvl001 = true;
      }
      if (this.stageDef.stageNumber === 5) {
        save.endlessUnlocked = true;
      }
      if (this.stageDef.stageNumber >= (save.unlockedStage || 1) && this.stageDef.stageNumber < 20) {
        save.unlockedStage = this.stageDef.stageNumber + 1;
      }
    } else {
      this.endlessScore += 200 + (isOverlord ? 400 : 0);
      save.endlessBestWave = Math.max(save.endlessBestWave || 0, this.endlessWave);
      save.endlessBestScore = Math.max(save.endlessBestScore || 0, this.endlessScore);
    }

    if (isOverlord && this.boss) {
      save.stats.defeatedBosses[this.boss.def.id] = true;
    }
    this._recordMaxSquad();
    const unlockedAchievements = this.achievements.sync(save);
    this.saveService.save();

    this.phase = StagePhase.Victory;
    this._emit({
      type: "StageVictory",
      clearCredits: totalWinCredits,
      clearCores: cores,
      survivingSquad: this.squadCount,
      isOverlord,
      unlockedAchievements,
    });
  }

  applyDoubleVictoryCredits() {
    if (this.bountyDoubled || this.phase !== StagePhase.Victory) return 0;
    this.bountyDoubled = true;
    const bonus = this.runCredits;
    this.eco.grantCurrency(this.saveService.data, bonus, 0);
    this.runCredits += bonus;
    this.saveService.save();
    return bonus;
  }

  /**
   * Fixed-timestep update (`dt = 1/60s`).
   */
  step(dt) {
    if (this.isPaused || this.phase === StagePhase.Idle || this.phase === StagePhase.Victory || this.phase === StagePhase.Defeat) {
      return;
    }

    if (this.phase === StagePhase.Intro) {
      this.introTimer -= dt;
      if (this.introTimer <= 0) {
        this.phase = StagePhase.Active;
        this._spawnNextSection();
        this.sectionSpawnTimer = 6.2;
        this._emit({ type: "StageStarted" });
      }
      return;
    }

    if (this.phase === StagePhase.VictorySlowMo) {
      this.slowMoTimer -= dt;
      if (this.slowMoTimer <= 0) {
        this._finishVictory();
      }
      return;
    }

    this.stageElapsed += dt;

    // Timed buffs decay
    if (this.gatlingTimer > 0) this.gatlingTimer = Math.max(0, this.gatlingTimer - dt);
    if (this.spreadTimer > 0) this.spreadTimer = Math.max(0, this.spreadTimer - dt);
    if (this.shieldTimer > 0) {
      this.shieldTimer = Math.max(0, this.shieldTimer - dt);
      if (this.shieldTimer <= 0) this.shieldStacks = 0;
    }

    // Smooth horizontal squad lerp + strafe lean
    const prevX = this.squadAnchorX;
    const alpha = Math.min(1, this.phys.squadLerpSpeed * dt);
    this.squadAnchorX += (this.squadTargetX - this.squadAnchorX) * alpha;
    const vx = (this.squadAnchorX - prevX) / Math.max(1e-4, dt);
    this.squadLeanDeg = clamp(-vx * 1.4, -12, 12);

    // Synchronized auto-fire (`FEAT-002`)
    const { fireRate } = this.getShotStats();
    this.fireTimer -= dt;
    if (this.fireTimer <= 0 && fireRate > 0) {
      this.fireTimer = 1 / fireRate;
      this._fireVolley();
    }

    // Wave / Boss Warning sequencing
    if (this.phase === StagePhase.Active) {
      const totalSections = (this.stageDef.sections || []).length;
      if (this.sectionIndex < totalSections) {
        this.sectionSpawnTimer -= dt;
        if (this.sectionSpawnTimer <= 0) {
          this._spawnNextSection();
          this.sectionSpawnTimer = 6.5;
        }
      } else if (this.gatePairs.length === 0 && this.enemies.length === 0) {
        this.phase = StagePhase.BossWarning;
        this.bossWarnTimer = 1.5;
        this._emit({ type: "BossWarningStarted", bossId: this.stageDef.bossId });
      }
    } else if (this.phase === StagePhase.BossWarning) {
      this.bossWarnTimer -= dt;
      if (this.bossWarnTimer <= 0) {
        this.phase = StagePhase.BossFight;
        this._spawnGiantBoss();
      }
    }

    const scrollSpeed = this.stageDef.scrollSpeed || this.phys.scrollSpeedBase;
    const zone = this.stageDef.zone || 1;

    // Advance Math Gates (`FEAT-003`)
    for (const pair of this.gatePairs) {
      pair.z -= scrollSpeed * dt;
      if (pair.left.moving) {
        const minX = pair.left.baseX < 0 ? -2.45 : 0.9;
        const maxX = pair.left.baseX < 0 ? -0.9 : 2.45;
        pair.left.centerX = clamp(
          pair.left.baseX + Math.sin(this.stageElapsed * 2.1) * 0.42,
          minX,
          maxX
        );
        if (pair.right) {
          pair.right.centerX = pair.right.baseX - Math.sin(this.stageElapsed * 2.1) * 0.42;
        }
      }
      const res = resolveGatePairCrossing(pair, this.squadAnchorX, this.squadCount, this.balance);
      if (res) {
        this.squadCount = res.nextCount;
        this._recordMaxSquad();
        this.achievements.sync(this.saveService.data);
        this._emit({ type: "GatePairCrossed", pair, ...res });
        if (this.squadCount <= 0) {
          this._triggerDefeat("MathGate");
          return;
        }
      }
    }
    this.gatePairs = this.gatePairs.filter((p) => !p.resolved && p.z > -2);

    // Advance Barrels (`FEAT-004`)
    for (const b of this.barrels) {
      b.z -= scrollSpeed * dt;
      if (b.z <= 0.4 && !b.destroyed) {
        b.destroyed = true; // Harmlessly shatters out of path if unbroken
      }
    }
    this.barrels = this.barrels.filter((b) => !b.destroyed && b.z > -1);

    // Advance Swarm Enemies (`FEAT-006`)
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
      const speedMult = e.slowTimer > 0 ? 0.7 : 1.0;
      e.z -= e.def.speed * speedMult * dt;
      if (e.def.zigzagAmp) {
        const minZ = e.laneSide === 1 ? 0.5 : e.laneSide === -1 ? -2.9 : -2.9;
        const maxZ = e.laneSide === 1 ? 2.9 : e.laneSide === -1 ? -0.5 : 2.9;
        e.x = clamp(
          e.baseX + Math.sin(this.stageElapsed * 3.0 + e.phaseSeed) * e.def.zigzagAmp,
          minZ,
          maxZ
        );
      }
      if (e.z <= this.phys.enemyHitZ) {
        const hitDist = Math.abs(e.x - this.squadAnchorX);
        if (hitDist <= 1.65) {
          const loss = clamp(Math.ceil(e.hp / 25), 1, 3);
          e.alive = false;
          this._loseTroopers(loss, "SwarmCollision");
          if (this.phase === StagePhase.Defeat) return;
        } else {
          e.alive = false; // Slipped past wide flank
        }
      }
    }
    this.enemies = this.enemies.filter((e) => e.alive && e.z > -1);

    // Advance Giant Titan Boss (`FEAT-007`)
    if (this.boss && this.boss.alive && this.phase === StagePhase.BossFight) {
      const b = this.boss;
      b.z -= b.def.speed * dt;
      if (b.z <= this.phys.bossBreachZ) {
        this._loseTroopers(this.squadCount, "BossBreach");
        return;
      }

      // Boss Shield cycle (`BOSS-003`)
      if (b.def.shieldCycleSec > 0) {
        b.shieldTimer -= dt;
        b.shieldActive = b.shieldTimer <= b.def.shieldActiveSec;
        if (b.shieldTimer <= 0) b.shieldTimer = b.def.shieldCycleSec;
      }

      // Boss Minion Spawn (`BOSS-002`, `BOSS-004`)
      if (b.def.minionIntervalSec > 0) {
        b.minionTimer -= dt;
        if (b.minionTimer <= 0) {
          b.minionTimer = b.def.minionIntervalSec;
          const mType = b.def.minionType || "ENEMY-S01";
          const mDef = this.data.enemyMap[mType];
          const mCount = b.def.minionCount || 2;
          for (let i = 0; i < mCount; i++) {
            const hp = this.eco.calcEnemyHp(mDef.baseHp, this.stageDef.stageNumber);
            const enemy = {
              uid: this.nextUid++,
              def: mDef,
              baseX: clamp((i - (mCount - 1) / 2) * 1.4, -2.5, 2.5),
              x: clamp((i - (mCount - 1) / 2) * 1.4, -2.5, 2.5),
              z: b.z - 1.5,
              hp,
              maxHp: hp,
              slowTimer: 0,
              alive: true,
              phaseSeed: i,
            };
            this.enemies.push(enemy);
            this._emit({ type: "EnemySpawned", enemy });
          }
        }
      }

      // Boss Telegraphed Lane Hazard
      b.hazardTimer -= dt;
      if (b.hazardState === "Marching" && b.hazardTimer <= 0) {
        b.hazardState = "TelegraphHazard";
        b.hazardTimer = b.def.telegraphDurationSec;
        b.hazardLaneCenterX = clamp(this.squadAnchorX, -2.2, 2.2);
        this._emit({
          type: "BossHazardTelegraph",
          centerX: b.hazardLaneCenterX,
          halfWidth: b.hazardHalfWidth,
          duration: b.def.telegraphDurationSec,
        });
      } else if (b.hazardState === "TelegraphHazard" && b.hazardTimer <= 0) {
        b.hazardState = "Marching";
        b.hazardTimer = b.def.hazardIntervalSec;
        this._emit({
          type: "BossHazardSlam",
          centerX: b.hazardLaneCenterX,
          halfWidth: b.hazardHalfWidth,
        });
        if (Math.abs(this.squadAnchorX - b.hazardLaneCenterX) <= b.hazardHalfWidth + 0.45) {
          this._loseTroopers(3, "BossHazard");
          if (this.phase === StagePhase.Defeat) return;
        }
      }
    }

    // Advance Projectiles & Hit Detection
    for (const p of this.projectiles) {
      if (!p.alive) continue;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      if (p.z >= this.phys.projectileMaxZ) {
        p.alive = false;
        continue;
      }

      // Hit Enemies (1 power per bullet for Swarm Runners, scaled for elites)
      for (const e of this.enemies) {
        if (!e.alive || p.hitIds.has(e.uid)) continue;
        if (Math.abs(p.x - e.x) <= 0.65 && Math.abs(p.z - e.z) <= 0.85) {
          p.hitIds.add(e.uid);
          const pDmg = e.def.hasFrontShield
            ? Math.max(1, Math.floor((p.powerDamage || 1) * 0.6))
            : (p.powerDamage || 1);
          e.hp -= pDmg;
          if (p.slowPct > 0) e.slowTimer = p.slowDurationSec;
          if (e.hp <= 0) {
            this._killEnemy(e);
          } else {
            this._emit({ type: "EnemyDamaged", enemy: e });
          }
          p.pierceLeft--;
          if (p.pierceLeft <= 0) {
            p.alive = false;
            break;
          }
        }
      }
      if (!p.alive) continue;

      // Hit Barrels
      for (const b of this.barrels) {
        if (b.destroyed) continue;
        if (Math.abs(p.x - b.x) <= this.phys.barrelRadius + 0.2 && Math.abs(p.z - b.z) <= 0.75) {
          b.hp -= p.gateBarrelDamage;
          p.alive = false;
          if (b.hp <= 0) {
            b.destroyed = true;
            this._applyBarrelReward(b);
          } else {
            this._emit({ type: "BarrelDamaged", barrel: b });
          }
          break;
        }
      }
      if (!p.alive) continue;

      // Hit Math Gates: Fixed-Value Claim (2 hits claims printed bonus & finishes gate)
      for (const pair of this.gatePairs) {
        if (pair.resolved) continue;
        if (Math.abs(p.z - pair.z) <= 0.55) {
          const hitGate =
            Math.abs(p.x - pair.left.centerX) <= this.phys.gateHalfWidth
              ? pair.left
              : pair.right && Math.abs(p.x - pair.right.centerX) <= this.phys.gateHalfWidth
              ? pair.right
              : null;
          if (hitGate) {
            p.alive = false;
            if (hitGate.isPositive) {
              hitGate.claimHits = (hitGate.claimHits || 0) + 1;
              this._emit({ type: "GateShot", gate: hitGate, flippedToPositive: false, upgrades: 0 });
              if (hitGate.claimHits >= 2) {
                pair.resolved = true;
                pair.left.resolved = true;
                if (pair.right) pair.right.resolved = true;
                const prevCount = this.squadCount;
                let nextCount = prevCount;
                if (hitGate.op === "Add" || hitGate.op === "Sub") nextCount = prevCount + hitGate.val;
                else if (hitGate.op === "Mul") nextCount = prevCount * hitGate.val;
                else if (hitGate.op === "Div") nextCount = Math.floor(prevCount / Math.max(1, hitGate.val));
                this.squadCount = clamp(nextCount, 0, this.phys.maxLogicalSquad);
                this._recordMaxSquad();
                this.achievements.sync(this.saveService.data);
                this._emit({
                  type: "GatePairCrossed",
                  pair,
                  chosenGate: hitGate,
                  prevCount,
                  nextCount: this.squadCount,
                  isPositive: true,
                });
              }
            } else {
              hitGate.claimHits = (hitGate.claimHits || 0) + 1;
              if (hitGate.claimHits >= 3) {
                hitGate.op = "Add";
                hitGate.val = 1;
                hitGate.isPositive = true;
                hitGate.claimHits = 0;
                this.saveService.data.stats.gatesFlipped =
                  (this.saveService.data.stats.gatesFlipped || 0) + 1;
                this._emit({ type: "GateShot", gate: hitGate, flippedToPositive: true, upgrades: 1 });
              } else {
                this._emit({ type: "GateShot", gate: hitGate, flippedToPositive: false, upgrades: 0 });
              }
            }
            break;
          }
        }
      }
      if (!p.alive) continue;

      // Hit Giant Boss (power ticks down by p.powerDamage per bullet)
      if (this.boss && this.boss.alive && this.phase === StagePhase.BossFight) {
        const b = this.boss;
        if (Math.abs(p.x - b.x) <= 2.1 && Math.abs(p.z - b.z) <= 1.25) {
          let dmg = p.powerDamage || 1;
          if (b.shieldActive && Math.abs(p.x) < 1.1) {
            dmg = Math.max(1, Math.floor(dmg * (b.def.shieldFrontDmgMult || 0.5)));
          }
          if (
            b.def.armorPhaseHpRatio &&
            b.hp / b.maxHp < b.def.armorPhaseHpRatio
          ) {
            dmg *= b.def.armorPhaseDmgMult || 0.65;
          }
          b.hp = Math.max(0, b.hp - dmg);
          p.alive = false;
          this._emit({ type: "BossDamaged", boss: b, damage: dmg });
          if (b.hp <= 0) {
            b.alive = false;
            this.phase = StagePhase.VictorySlowMo;
            this.slowMoTimer = this.balance.juice.killSlowMoRealSec;
            this._emit({ type: "BossFinisherStarted", boss: b });
            break;
          }
        }
      }
    }

    this.projectiles = this.projectiles.filter((p) => p.alive);
  }
}
