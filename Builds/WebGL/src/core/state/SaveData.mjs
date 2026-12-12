/**
 * Versioned SaveData schema (`LG_SAVE_V1`) (`LegionGate.Core`).
 */
export function createDefaultSaveData(balance) {
  return {
    saveVersion: balance?.saveVersion ?? 1,
    credits: 0,
    titanCores: 0,
    equippedWeaponId: "WPN-001",
    unlockedStage: 1,
    endlessUnlocked: false,
    endlessBestWave: 0,
    endlessBestScore: 0,
    startingSquadLevel: 1,
    damageLevel: 1,
    fireRateLevel: 1,
    unlockedWeapons: ["WPN-001"],
    achievements: {},
    stats: {
      clearedLvl001: false,
      gatesFlipped: 0,
      maxSquadReached: 1,
      barrelsShattered: 0,
      defeatedBosses: {},
    },
    settings: {
      sfxVolume: 1.0,
      musicVolume: 0.8,
      sensitivity: 1.0,
      screenShake: true,
      highQuality: true,
    },
  };
}

export function normalizeSaveData(raw, balance) {
  const def = createDefaultSaveData(balance);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return def;
  }
  const unlockedWeapons = Array.isArray(raw.unlockedWeapons)
    ? Array.from(new Set(["WPN-001", ...raw.unlockedWeapons]))
    : ["WPN-001"];

  const out = {
    ...def,
    ...raw,
    saveVersion: balance?.saveVersion ?? 1,
    credits: Number.isFinite(raw.credits) ? Math.max(0, Math.floor(raw.credits)) : 0,
    titanCores: Number.isFinite(raw.titanCores)
      ? Math.max(0, Math.floor(raw.titanCores))
      : 0,
    unlockedStage: Number.isFinite(raw.unlockedStage)
      ? Math.min(20, Math.max(1, Math.floor(raw.unlockedStage)))
      : 1,
    endlessUnlocked: Boolean(raw.endlessUnlocked),
    endlessBestWave: Number.isFinite(raw.endlessBestWave)
      ? Math.max(0, Math.floor(raw.endlessBestWave))
      : 0,
    endlessBestScore: Number.isFinite(raw.endlessBestScore)
      ? Math.max(0, Math.floor(raw.endlessBestScore))
      : 0,
    startingSquadLevel: Math.min(8, Math.max(1, Math.floor(raw.startingSquadLevel || 1))),
    damageLevel: Math.min(15, Math.max(1, Math.floor(raw.damageLevel || 1))),
    fireRateLevel: Math.min(10, Math.max(1, Math.floor(raw.fireRateLevel || 1))),
    unlockedWeapons,
    equippedWeaponId: unlockedWeapons.includes(raw.equippedWeaponId)
      ? raw.equippedWeaponId
      : "WPN-001",
    achievements: { ...(raw.achievements || {}) },
    stats: {
      ...def.stats,
      ...(raw.stats || {}),
      defeatedBosses: { ...(raw.stats?.defeatedBosses || {}) },
    },
    settings: { ...def.settings, ...(raw.settings || {}) },
  };
  return out;
}
