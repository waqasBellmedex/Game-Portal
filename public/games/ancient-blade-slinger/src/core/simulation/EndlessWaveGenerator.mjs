import { computeOpenWoodDegrees } from "../config/ConfigLoader.mjs";

/**
 * Deterministic procedural wave generator for Endless Arena (Core).
 */
export class EndlessWaveGenerator {
  constructor({ economyCalc, bosses, chapters, balance }) {
    this.eco = economyCalc;
    this.bosses = bosses;
    this.chapters = chapters;
    this.balance = balance;
  }

  generateWave(waveNumber) {
    const scaled = this.eco.calcEndlessWave(waveNumber);
    const chapterIndex = Math.floor((scaled.wave - 1) / 5) % this.chapters.length;
    const chapterDef = this.chapters[chapterIndex];

    let bossDef = null;
    if (scaled.isBoss) {
      const bossIndex =
        (Math.floor(scaled.wave / 5) - 1) % this.bosses.length;
      const cycle = Math.floor((Math.floor(scaled.wave / 5) - 1) / this.bosses.length);
      const baseBoss = this.bosses[bossIndex];
      bossDef = {
        ...baseBoss,
        baseHp: scaled.hp + cycle * (this.balance.economy.endless.bossCycleExtraHp ?? 3),
      };
    }

    // Partition ArmorArc across 1..3 balanced plates leaving >= 170° unobstructed wood
    const plateCount = scaled.armorArcDeg >= 120 ? 3 : scaled.armorArcDeg >= 65 ? 2 : 1;
    const perPlate = Math.floor(scaled.armorArcDeg / plateCount);
    const plates = [];
    for (let i = 0; i < plateCount; i++) {
      const startDeg = (i * Math.floor(360 / plateCount)) % 360;
      plates.push({ startDeg, endDeg: (startDeg + perPlate) % 360 });
    }

    // Place 1..3 pre-stuck blades strictly inside safe wood gaps
    const desiredPreStuck = Math.min(3, Math.floor((scaled.wave - 1) / 3));
    const preStuckAngles = [];
    for (let i = 0; i < desiredPreStuck; i++) {
      const candidate = (i * 120 + Math.floor(perPlate * 0.5) + 52) % 360;
      preStuckAngles.push(candidate);
    }

    // Place 2 rotating gold gems in open wood windows
    const gemAngles = [
      (Math.floor(perPlate) + 32) % 360,
      (Math.floor(perPlate) + 212) % 360,
    ];

    const patterns = ["constant", "reverse", "pulse", "stutter_reverse", "stutter_stop"];
    const pattern = patterns[(scaled.wave - 1) % patterns.length];
    const rotation =
      pattern === "pulse"
        ? {
            pattern,
            minSpeedDeg: Math.round(scaled.spinDeg * 0.6),
            maxSpeedDeg: Math.round(scaled.spinDeg * 1.1),
            periodSec: 2.1,
            dir: scaled.wave % 2 === 0 ? -1 : 1,
          }
        : {
            pattern,
            speedDeg: scaled.spinDeg,
            intervalSec: Math.max(1.6, 3.0 - scaled.wave * 0.04),
            spinSec: 1.6,
            pauseSec: 0.42,
            dir: scaled.wave % 2 === 0 ? -1 : 1,
          };

    const stageDef = {
      id: `LVL-ENDLESS-${scaled.wave}`,
      chapter: chapterDef.chapter,
      zoneId: chapterDef.zoneId,
      stageInChapter: ((scaled.wave - 1) % 5) + 1,
      stageNumber: scaled.wave,
      isEndless: true,
      targetType: bossDef ? `BOSS: ${bossDef.name}` : `Endless Wave ${scaled.wave}`,
      targetHp: bossDef ? bossDef.baseHp : scaled.hp,
      bossId: bossDef ? bossDef.id : null,
      bossOverride: bossDef,
      preStuckAngles,
      plates,
      gemAngles,
      rotation,
      clearDinars: scaled.clearDinars,
      clearShards: scaled.isBoss ? 1 : 0,
    };

    // Assert guaranteed solvability (>= 126° wood)
    const openWood = computeOpenWoodDegrees(stageDef, this.balance.combat.baseHitArcDeg);
    if (openWood < this.balance.combat.minOpenWoodDeg) {
      stageDef.preStuckAngles = [];
    }

    return stageDef;
  }
}
