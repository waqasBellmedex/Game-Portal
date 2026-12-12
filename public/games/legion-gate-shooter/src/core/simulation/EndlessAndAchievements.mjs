/**
 * Endless Siege Wave Generator (`F6`) and Achievement Tracker (`ACH-001..012`) (`LegionGate.Core`).
 */

export class EndlessWaveGenerator {
  constructor({ economyCalc, zones, bosses }) {
    this.eco = economyCalc;
    this.zones = zones;
    this.bosses = bosses;
  }

  generateWave(waveNumber) {
    const scaled = this.eco.calcEndlessScaling(waveNumber);
    const zoneIndex = Math.floor((scaled.wave - 1) / 5) % this.zones.length;
    const zoneDef = this.zones[zoneIndex];
    const bossIndex = Math.max(0, Math.floor((scaled.wave - 1) / 5)) % this.bosses.length;
    const baseBoss = this.bosses[bossIndex];

    const crates = ["CRATE-001", "CRATE-002", "CRATE-003", "CRATE-004", "CRATE-005"];
    const b1 = crates[(scaled.wave - 1) % crates.length];
    const b2 = crates[(scaled.wave + 2) % crates.length];

    return {
      id: `LVL-ENDLESS-${scaled.wave}`,
      zone: zoneDef.zone,
      stageInZone: ((scaled.wave - 1) % 5) + 1,
      stageNumber: scaled.wave,
      isEndless: true,
      isOverlord: scaled.isBossWave,
      bossId: baseBoss.id,
      bossHpOverride: scaled.isBossWave ? scaled.bossHp : Math.round(650 * scaled.enemyHpMult),
      enemyHpMultOverride: scaled.enemyHpMult,
      scrollSpeed: Math.min(5.8, 4.4 + scaled.wave * 0.05),
      sections: [
        {
          benefitSide: "left",
          gates: [
            { op: scaled.wave % 2 === 0 ? "Mul" : "Add", val: scaled.wave % 2 === 0 ? 2 : 5 + Math.floor(scaled.wave / 2) },
          ],
          barrels: [b1],
          enemies: [
            { id: "ENEMY-S01", count: 5 + Math.min(6, Math.floor(scaled.wave / 2)) },
            { id: "ENEMY-S03", count: Math.min(4, 1 + Math.floor(scaled.wave / 3)) },
          ],
          movingGates: scaled.wave >= 4,
        },
        {
          benefitSide: "right",
          gates: [
            { op: scaled.wave % 3 === 0 ? "Mul" : "Add", val: scaled.wave % 3 === 0 ? 2 : 6 + Math.floor(scaled.wave / 2) },
          ],
          barrels: [b2],
          enemies: [
            { id: "ENEMY-S02", count: 1 + Math.min(4, Math.floor(scaled.wave / 3)) },
            { id: "ENEMY-S04", count: Math.min(4, 1 + Math.floor(scaled.wave / 2)) },
          ],
          movingGates: scaled.wave >= 6,
        },
      ],
    };
  }
}

export class AchievementTracker {
  constructor(achievements, economyCalc) {
    this.defs = achievements;
    this.eco = economyCalc;
    this.defMap = Object.create(null);
    for (const a of achievements) this.defMap[a.id] = a;
  }

  _metric(saveData, metric) {
    const s = saveData.stats || {};
    switch (metric) {
      case "cleared_lvl_001":
        return s.clearedLvl001 ? 1 : 0;
      case "gates_flipped":
        return s.gatesFlipped || 0;
      case "max_squad_reached":
        return s.maxSquadReached || 1;
      case "barrels_shattered":
        return s.barrelsShattered || 0;
      case "weapons_unlocked":
        return (saveData.unlockedWeapons || []).length;
      case "starting_squad_level":
        return saveData.startingSquadLevel || 1;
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
      const val = Math.min(def.target, this._metric(saveData, def.metric));
      const wasUnlocked = Boolean(prev.unlocked);
      const isUnlocked = wasUnlocked || val >= def.target;
      saveData.achievements[def.id] = {
        progress: val,
        unlocked: isUnlocked,
        claimed: Boolean(prev.claimed),
      };
      if (!wasUnlocked && isUnlocked) newlyUnlocked.push(def);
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
    this.eco.grantCurrency(saveData, def.rewardCredits || 0, def.rewardCores || 0);
    return {
      ok: true,
      rewardCredits: def.rewardCredits || 0,
      rewardCores: def.rewardCores || 0,
      achievement: def,
    };
  }

  getUnclaimedCount(saveData) {
    let count = 0;
    for (const def of this.defs) {
      const e = saveData.achievements[def.id];
      if (e?.unlocked && !e?.claimed) count++;
    }
    return count;
  }
}
