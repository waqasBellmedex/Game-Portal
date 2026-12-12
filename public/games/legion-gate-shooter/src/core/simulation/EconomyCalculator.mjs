/**
 * Economy and combat formulas F1..F6 (`DOC-006`) + Armory mutations (`LegionGate.Core`).
 */
export class EconomyCalculator {
  constructor(balance, weaponMap) {
    this.balance = balance;
    this.econ = balance.economy;
    this.phys = balance.physics;
    this.weaponMap = weaponMap;
  }

  /**
   * F1 — Effective Shot Damage per visual trooper bullet & Fire Rate.
   */
  calcShotStats({
    weaponDef,
    damageLevel,
    fireRateLevel,
    squadCount,
    isGatlingActive = false,
  }) {
    const safeSquad = Math.max(0, squadCount);
    const visualCount = Math.min(this.phys.maxVisualSoldiers, safeSquad);
    const ratio = visualCount > 0 ? safeSquad / visualCount : 1;

    const dmgMult = 1 + this.econ.damageStepPct * (Math.max(1, damageLevel) - 1);
    const shotDamage = weaponDef.baseDamage * dmgMult * ratio;

    const rateMult = 1 + this.econ.rateStepPct * (Math.max(1, fireRateLevel) - 1);
    const gatlingMult = isGatlingActive ? this.phys.gatlingRateMult : 1.0;
    const fireRate = weaponDef.fireRate * rateMult * gatlingMult;

    const totalDps = visualCount * shotDamage * (weaponDef.pellets || 1) * fireRate;

    return { visualCount, shotDamage, fireRate, totalDps };
  }

  /**
   * F2 — Math Gate Shoot-to-Charge Damage Threshold.
   */
  calcGateThreshold(zone, opType) {
    const base = Math.round(
      this.econ.gateBaseChargeDmg * Math.pow(this.econ.gateZoneScale, Math.max(0, zone - 1))
    );
    return opType === "Mul" ? base * this.econ.mulChargeMult : base;
  }

  /**
   * F3 — Small Enemy & Giant Boss Stage HP Scaling.
   */
  calcEnemyHp(baseHp, stageNumber) {
    return Math.round(baseHp * (1 + this.econ.enemyStageHpStep * (Math.max(1, stageNumber) - 1)));
  }

  calcStageBossHp(bossDef, stageInZone, isOverlord) {
    if (isOverlord || stageInZone >= 5) {
      return bossDef.overlordHp;
    }
    const mult =
      this.econ.subTitanMinRatio +
      this.econ.subTitanStepRatio * (Math.max(1, stageInZone) - 1);
    return Math.round(bossDef.overlordHp * mult);
  }

  /**
   * F4 — Stage Clear Gold Credits.
   */
  calcClearCredits(stageNumber, survivingSquad) {
    return (
      this.econ.clearCreditsBase +
      this.econ.clearCreditsPerStage * Math.max(1, stageNumber) +
      this.econ.clearSquadBonusPerUnit *
        Math.min(Math.max(0, survivingSquad), this.econ.clearSquadBonusCap)
    );
  }

  /**
   * F5 — Armory Upgrade Costs (`startingSquad`, `damage`, `fireRate`).
   */
  calcUpgradeCost(type, targetLevel) {
    const u = this.econ.upgrades;
    if (type === "startingSquad") {
      if (targetLevel < 2 || targetLevel > u.startingSquad.maxLevel) return null;
      return u.startingSquad.baseCoeff * Math.pow(targetLevel - 1, 2);
    }
    if (type === "damage") {
      if (targetLevel < 2 || targetLevel > u.damage.maxLevel) return null;
      const mult = u.damage.roundMultiple;
      return (
        mult *
        Math.round(
          (u.damage.baseAnchor * Math.pow(u.damage.growth, targetLevel - 2)) / mult
        )
      );
    }
    if (type === "fireRate") {
      if (targetLevel < 2 || targetLevel > u.fireRate.maxLevel) return null;
      const mult = u.fireRate.roundMultiple;
      return (
        mult *
        Math.round(
          (u.fireRate.baseAnchor * Math.pow(u.fireRate.growth, targetLevel - 2)) / mult
        )
      );
    }
    return null;
  }

  /**
   * F6 — Endless Wave Scaling.
   */
  calcEndlessScaling(wave) {
    const W = Math.max(1, Math.floor(wave));
    const e = this.econ.endless;
    const isBossWave = W % e.bossInterval === 0;
    const enemyHpMult = 1.0 + e.hpStep * (W - 1);
    const bossHp = isBossWave
      ? Math.round(e.bossBaseHp * Math.pow(e.bossGrowth, W / e.bossInterval - 1))
      : 0;
    return { wave: W, isBossWave, enemyHpMult, bossHp };
  }

  grantCurrency(saveData, creditsDelta = 0, coresDelta = 0) {
    saveData.credits = Math.min(
      this.econ.maxCredits,
      Math.max(0, saveData.credits + Math.floor(creditsDelta))
    );
    saveData.titanCores = Math.min(
      this.econ.maxTitanCores,
      Math.max(0, saveData.titanCores + Math.floor(coresDelta))
    );
  }

  purchaseUpgrade(saveData, type) {
    const field =
      type === "startingSquad"
        ? "startingSquadLevel"
        : type === "damage"
        ? "damageLevel"
        : "fireRateLevel";
    const nextLvl = (saveData[field] || 1) + 1;
    const cost = this.calcUpgradeCost(type, nextLvl);
    if (cost === null || saveData.credits < cost) {
      return { ok: false };
    }
    saveData.credits -= cost;
    saveData[field] = nextLvl;
    return { ok: true, level: nextLvl, cost };
  }

  unlockWeapon(saveData, weaponId) {
    const w = this.weaponMap[weaponId];
    if (!w || saveData.unlockedWeapons.includes(weaponId)) {
      return { ok: false };
    }
    if (
      saveData.credits < w.unlockCredits ||
      saveData.titanCores < (w.unlockCores || 0)
    ) {
      return { ok: false };
    }
    saveData.credits -= w.unlockCredits;
    saveData.titanCores -= w.unlockCores || 0;
    saveData.unlockedWeapons.push(weaponId);
    saveData.equippedWeaponId = weaponId;
    return { ok: true };
  }

  equipWeapon(saveData, weaponId) {
    if (!saveData.unlockedWeapons.includes(weaponId)) {
      return { ok: false };
    }
    saveData.equippedWeaponId = weaponId;
    return { ok: true };
  }
}
