/**
 * Pure configuration loader and schema validator (`LegionGate.Core`).
 * Zero DOM/browser/Three.js dependencies.
 */

export function validateLegionData({ balance, weaponsData, bossesData, stagesData, achievements }) {
  if (!balance || !balance.physics || !balance.economy) {
    throw new Error("Invalid BalanceConfig schema");
  }
  const weapons = weaponsData?.weapons;
  const barrels = weaponsData?.barrels;
  if (!Array.isArray(weapons) || weapons.length !== 6) {
    throw new Error(`Expected 6 weapons, got ${weapons?.length ?? 0}`);
  }
  if (!Array.isArray(barrels) || barrels.length !== 5) {
    throw new Error(`Expected 5 barrels, got ${barrels?.length ?? 0}`);
  }
  const enemies = bossesData?.enemies;
  const bosses = bossesData?.bosses;
  if (!Array.isArray(enemies) || enemies.length !== 4) {
    throw new Error(`Expected 4 enemies, got ${enemies?.length ?? 0}`);
  }
  if (!Array.isArray(bosses) || bosses.length !== 4) {
    throw new Error(`Expected 4 bosses, got ${bosses?.length ?? 0}`);
  }
  if (!Array.isArray(stagesData?.zones) || stagesData.zones.length !== 4) {
    throw new Error("Expected 4 zones in Stages.json");
  }
  if (!Array.isArray(stagesData?.stages) || stagesData.stages.length !== 20) {
    throw new Error(`Expected 20 stages, got ${stagesData?.stages?.length ?? 0}`);
  }
  if (!Array.isArray(achievements) || achievements.length !== 12) {
    throw new Error(`Expected 12 achievements, got ${achievements?.length ?? 0}`);
  }

  const weaponMap = Object.create(null);
  for (const w of weapons) weaponMap[w.id] = w;
  const barrelMap = Object.create(null);
  for (const b of barrels) barrelMap[b.id] = b;
  const enemyMap = Object.create(null);
  for (const e of enemies) enemyMap[e.id] = e;
  const bossMap = Object.create(null);
  for (const b of bosses) bossMap[b.id] = b;
  const stageMap = Object.create(null);
  for (const s of stagesData.stages) {
    if (!bossMap[s.bossId]) {
      throw new Error(`Stage ${s.id} references unknown boss ${s.bossId}`);
    }
    stageMap[s.id] = s;
  }

  return {
    balance,
    weapons,
    weaponMap,
    barrels,
    barrelMap,
    enemies,
    enemyMap,
    bosses,
    bossMap,
    zones: stagesData.zones,
    stages: stagesData.stages,
    stageMap,
    achievements,
  };
}
