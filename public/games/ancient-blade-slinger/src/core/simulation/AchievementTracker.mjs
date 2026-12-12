/**
 * Tracks ACH-001..012 progress, unlocks, and idempotent reward claims (Core).
 */
export class AchievementTracker {
  constructor(achievements, economyCalc) {
    this.defs = achievements;
    this.eco = economyCalc;
    this.defMap = Object.create(null);
    for (const a of achievements) {
      this.defMap[a.id] = a;
    }
  }

  _computeMetric(saveData, metric) {
    const s = saveData.stats || {};
    switch (metric) {
      case "cleared_lvl_001":
        return s.clearedStages?.["LVL-001"] ? 1 : 0;
      case "curved_hits":
        return s.curvedHits || 0;
      case "gems_shattered":
        return s.gemsShattered || 0;
      case "ember_strikes":
        return s.emberStrikes || 0;
      case "boss_perfect_clear":
        return s.bossPerfectClears || 0;
      case "blades_unlocked":
        return Object.values(saveData.blades || {}).filter((b) => b.unlocked).length;
      case "endless_best_wave":
        return saveData.endlessBestWave || 0;
      default:
        if (metric.startsWith("defeated_")) {
          const bossId = metric.slice("defeated_".length);
          return s.defeatedBosses?.[bossId] ? 1 : 0;
        }
        return 0;
    }
  }

  sync(saveData) {
    const newlyUnlocked = [];
    for (const def of this.defs) {
      const prev = saveData.achievements[def.id] || {
        progress: 0,
        unlocked: false,
        claimed: false,
      };
      const val = Math.min(def.target, this._computeMetric(saveData, def.metric));
      const wasUnlocked = Boolean(prev.unlocked);
      const isUnlocked = wasUnlocked || val >= def.target;
      saveData.achievements[def.id] = {
        progress: val,
        unlocked: isUnlocked,
        claimed: Boolean(prev.claimed),
      };
      if (!wasUnlocked && isUnlocked) {
        newlyUnlocked.push(def);
      }
    }
    return newlyUnlocked;
  }

  claim(saveData, achievementId) {
    this.sync(saveData);
    const def = this.defMap[achievementId];
    const entry = saveData.achievements[achievementId];
    if (!def || !entry || !entry.unlocked || entry.claimed) {
      return { ok: false };
    }
    entry.claimed = true;
    this.eco.grantCurrency(saveData, def.rewardDinars || 0, def.rewardShards || 0);
    return {
      ok: true,
      rewardDinars: def.rewardDinars || 0,
      rewardShards: def.rewardShards || 0,
      achievement: def,
    };
  }

  getUnclaimedCount(saveData) {
    let count = 0;
    for (const def of this.defs) {
      const entry = saveData.achievements[def.id];
      if (entry?.unlocked && !entry?.claimed) count++;
    }
    return count;
  }
}
