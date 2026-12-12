/**
 * Economy and progression formulas F1..F5 + Forge currency mutations (Core).
 */

export class EconomyCalculator {
  constructor(balance, bladeMap) {
    this.balance = balance;
    this.econ = balance.economy;
    this.bladeMap = bladeMap;
  }

  /**
   * F4 — Linear trait interpolation L1 -> L5 (plus Cleaver L4 step).
   */
  calcTraitValue(bladeDef, level) {
    const L = Math.min(this.econ.maxBladeLevel, Math.max(1, Math.floor(level)));
    if (bladeDef.id === "BLADE-003" && bladeDef.passiveType === "cleaver_proc_cadence") {
      return L >= 4 ? (bladeDef.traitL4Value ?? 3) : bladeDef.traitMin;
    }
    return bladeDef.traitMin + ((L - 1) / 4) * (bladeDef.traitMax - bladeDef.traitMin);
  }

  /**
   * F1 — Stage Clear Gold Dinars
   */
  calcStageClearDinars({
    stageNumber,
    sealsLost,
    equippedBladeId,
    bladeLevel,
    unusedBlades,
    isEndless = false,
  }) {
    const cappedStage = isEndless
      ? Math.min(this.econ.endlessStageCapForClear, Math.max(1, stageNumber))
      : Math.max(1, stageNumber);
    const base =
      this.econ.baseClearDinarsOffset + this.econ.clearDinarsPerStage * cappedStage;
    const perfectBonus = sealsLost === 0 ? this.econ.perfectBonusPct : 0;

    let bladeGoldBonus = 0;
    const bladeDef = this.bladeMap[equippedBladeId];
    if (bladeDef && bladeDef.passiveType === "stage_gold_bonus") {
      bladeGoldBonus = this.calcTraitValue(bladeDef, bladeLevel);
    }

    const multiplied = Math.round(base * (1 + perfectBonus + bladeGoldBonus));
    const unusedBonus = this.econ.unusedBladeBonus * Math.max(0, unusedBlades);
    return multiplied + unusedBonus;
  }

  /**
   * F2 — Embedded Gem Payout
   */
  calcGemDinars({ chapter, equippedBladeId, bladeLevel }) {
    const chap = Math.max(1, chapter);
    let bladeGemBonus = 0;
    const bladeDef = this.bladeMap[equippedBladeId];
    if (bladeDef && bladeDef.passiveType === "gem_gold_bonus") {
      bladeGemBonus = this.calcTraitValue(bladeDef, bladeLevel);
    }
    return Math.round(
      this.econ.baseGemDinars *
        (1 + this.econ.gemChapterStepPct * (chap - 1)) *
        (1 + bladeGemBonus)
    );
  }

  /**
   * F3 — Blade Forge Upgrade Cost (L2 through L5)
   */
  calcUpgradeCost(bladeDef, targetLevel) {
    if (targetLevel < 2 || targetLevel > this.econ.maxBladeLevel) {
      return null;
    }
    const baseAnchor = Math.max(
      this.econ.upgradeMinBase,
      this.econ.upgradeBasePct * bladeDef.unlockDinars
    );
    const scaled =
      baseAnchor * Math.pow(this.econ.upgradeGrowthFactor, targetLevel - 2);
    const mult = this.econ.upgradeRoundMultiple;
    const dinars = mult * Math.round(scaled / mult);
    const shards =
      targetLevel === this.econ.maxBladeLevel ? bladeDef.l5UpgradeShards || 0 : 0;
    return { dinars, shards };
  }

  /**
   * F5 — Endless Arena Wave Scaling (W >= 1)
   */
  calcEndlessWave(wave) {
    const W = Math.max(1, Math.floor(wave));
    const e = this.econ.endless;
    const isBoss = W % e.bossWaveInterval === 0;
    const hp = Math.min(
      e.maxHp,
      e.baseHp + Math.floor(W / 2) + (isBoss ? e.bossExtraHp : 0)
    );
    const spinDeg = Math.min(e.maxSpinDeg, e.baseSpinDeg + e.spinStepDeg * W);
    const armorArcDeg = Math.min(e.maxArmorDeg, e.baseArmorDeg + e.armorStepDeg * W);
    const clearDinars =
      e.baseDinars +
      e.dinarsStep * Math.min(W, e.dinarsMaxWave) +
      (isBoss ? e.bossWaveBonusDinars : 0);

    return {
      wave: W,
      isBoss,
      hp,
      spinDeg,
      armorArcDeg,
      clearDinars,
    };
  }

  grantCurrency(saveData, dinarsDelta = 0, shardsDelta = 0) {
    saveData.dinars = Math.min(
      this.econ.maxDinars,
      Math.max(0, saveData.dinars + Math.floor(dinarsDelta))
    );
    saveData.emberShards = Math.min(
      this.econ.maxEmberShards,
      Math.max(0, saveData.emberShards + Math.floor(shardsDelta))
    );
  }

  canUnlockBlade(saveData, bladeId) {
    const def = this.bladeMap[bladeId];
    if (!def) return false;
    if (saveData.blades[bladeId]?.unlocked) return false;
    return (
      saveData.dinars >= def.unlockDinars &&
      saveData.emberShards >= (def.unlockShards || 0)
    );
  }

  unlockBlade(saveData, bladeId) {
    if (!this.canUnlockBlade(saveData, bladeId)) {
      return { ok: false, reason: "insufficient_currency_or_owned" };
    }
    const def = this.bladeMap[bladeId];
    saveData.dinars -= def.unlockDinars;
    saveData.emberShards -= def.unlockShards || 0;
    saveData.blades[bladeId] = { unlocked: true, level: 1 };
    return { ok: true, level: 1 };
  }

  canUpgradeBlade(saveData, bladeId) {
    const def = this.bladeMap[bladeId];
    const state = saveData.blades[bladeId];
    if (!def || !state?.unlocked) return false;
    if (state.level >= this.econ.maxBladeLevel) return false;
    const cost = this.calcUpgradeCost(def, state.level + 1);
    return (
      saveData.dinars >= cost.dinars &&
      saveData.emberShards >= (cost.shards || 0)
    );
  }

  upgradeBlade(saveData, bladeId) {
    if (!this.canUpgradeBlade(saveData, bladeId)) {
      return { ok: false, reason: "max_level_or_insufficient" };
    }
    const def = this.bladeMap[bladeId];
    const state = saveData.blades[bladeId];
    const targetLevel = state.level + 1;
    const cost = this.calcUpgradeCost(def, targetLevel);
    saveData.dinars -= cost.dinars;
    saveData.emberShards -= cost.shards || 0;
    state.level = targetLevel;
    return { ok: true, level: targetLevel, cost };
  }

  equipBlade(saveData, bladeId) {
    if (!saveData.blades[bladeId]?.unlocked) {
      return { ok: false, reason: "locked" };
    }
    saveData.equippedBladeId = bladeId;
    return { ok: true, equippedBladeId: bladeId };
  }
}
