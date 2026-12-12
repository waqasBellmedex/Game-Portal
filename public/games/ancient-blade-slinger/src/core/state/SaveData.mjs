/**
 * Versioned SaveData factory and normalization (Core).
 */

export function createDefaultSaveData(balance) {
  return {
    saveVersion: balance?.saveVersion ?? 1,
    dinars: 0,
    emberShards: 0,
    equippedBladeId: "BLADE-001",
    unlockedChapter: 1,
    endlessUnlocked: false,
    endlessBestWave: 0,
    endlessBestScore: 0,
    grandMasterEmblem: false,
    chapterStars: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 },
    blades: {
      "BLADE-001": { unlocked: true, level: 1 },
    },
    achievements: {},
    stats: {
      curvedHits: 0,
      gemsShattered: 0,
      emberStrikes: 0,
      defeatedBosses: {},
      clearedStages: {},
      bossPerfectClears: 0,
    },
    settings: {
      sfxVolume: 1.0,
      musicVolume: 0.8,
      invertCurveDrag: false,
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

  const out = {
    ...def,
    ...raw,
    saveVersion: balance?.saveVersion ?? 1,
    dinars: Number.isFinite(raw.dinars) ? Math.max(0, Math.floor(raw.dinars)) : 0,
    emberShards: Number.isFinite(raw.emberShards)
      ? Math.max(0, Math.floor(raw.emberShards))
      : 0,
    unlockedChapter: Number.isFinite(raw.unlockedChapter)
      ? Math.min(5, Math.max(1, Math.floor(raw.unlockedChapter)))
      : 1,
    endlessUnlocked: Boolean(raw.endlessUnlocked),
    endlessBestWave: Number.isFinite(raw.endlessBestWave)
      ? Math.max(0, Math.floor(raw.endlessBestWave))
      : 0,
    endlessBestScore: Number.isFinite(raw.endlessBestScore)
      ? Math.max(0, Math.floor(raw.endlessBestScore))
      : 0,
    grandMasterEmblem: Boolean(raw.grandMasterEmblem),
    chapterStars: { ...def.chapterStars, ...(raw.chapterStars || {}) },
    blades: {
      ...def.blades,
      ...(raw.blades && typeof raw.blades === "object" ? raw.blades : {}),
    },
    achievements: {
      ...(raw.achievements && typeof raw.achievements === "object"
        ? raw.achievements
        : {}),
    },
    stats: {
      ...def.stats,
      ...(raw.stats && typeof raw.stats === "object" ? raw.stats : {}),
      defeatedBosses: {
        ...(raw.stats?.defeatedBosses || {}),
      },
      clearedStages: {
        ...(raw.stats?.clearedStages || {}),
      },
    },
    settings: {
      ...def.settings,
      ...(raw.settings && typeof raw.settings === "object" ? raw.settings : {}),
    },
  };

  if (!out.blades["BLADE-001"]) {
    out.blades["BLADE-001"] = { unlocked: true, level: 1 };
  } else {
    out.blades["BLADE-001"].unlocked = true;
    out.blades["BLADE-001"].level = Math.min(
      5,
      Math.max(1, out.blades["BLADE-001"].level || 1)
    );
  }

  if (!out.blades[out.equippedBladeId]?.unlocked) {
    out.equippedBladeId = "BLADE-001";
  }

  return out;
}
