/**
 * Strict schema validators and defensive save sanitizers for Apex Drift: Touge 3D.
 * Zero DOM / Three.js dependencies.
 */

const VALID_SIDES = new Set(['left', 'right']);
const VALID_SEG_TYPES = new Set(['mountain', 'viaduct']);
const UPGRADE_KEYS = ['engineSpeed', 'wheelsGrip', 'driftAngle', 'nitroBoost'];

export function validateLevelsData(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('Levels data must be an object');
  }
  if (!Array.isArray(data.chapters) || data.chapters.length === 0) {
    throw new Error('Levels data must contain at least one chapter');
  }
  if (!Array.isArray(data.levels) || data.levels.length === 0) {
    throw new Error('Levels data must contain at least one level');
  }

  const chapterIds = new Set();
  for (const ch of data.chapters) {
    if (!Number.isInteger(ch.id) || ch.id < 1) {
      throw new Error(`Invalid chapter id: ${ch.id}`);
    }
    if (typeof ch.grip !== 'number' || !Number.isFinite(ch.grip) || ch.grip <= 0 || ch.grip > 1.5) {
      throw new Error(`Invalid grip on chapter ${ch.id}`);
    }
    chapterIds.add(ch.id);
  }

  const seenIds = new Set();
  for (const lvl of data.levels) {
    if (!Number.isInteger(lvl.id) || lvl.id < 1 || seenIds.has(lvl.id)) {
      throw new Error(`Invalid or duplicate level id: ${lvl.id}`);
    }
    seenIds.add(lvl.id);

    if (!chapterIds.has(lvl.chapter)) {
      throw new Error(`Level ${lvl.id} references unknown chapter ${lvl.chapter}`);
    }
    if (typeof lvl.roadWidth !== 'number' || lvl.roadWidth < 8 || lvl.roadWidth > 24) {
      throw new Error(`Level ${lvl.id} has invalid roadWidth`);
    }
    if (typeof lvl.baseSpeed !== 'number' || lvl.baseSpeed <= 10) {
      throw new Error(`Level ${lvl.id} has invalid baseSpeed`);
    }
    if (typeof lvl.timeLimit !== 'number' || lvl.timeLimit <= 5) {
      throw new Error(`Level ${lvl.id} has invalid timeLimit`);
    }
    if (
      typeof lvl.targetScore !== 'number' ||
      typeof lvl.silverScore !== 'number' ||
      typeof lvl.goldScore !== 'number' ||
      lvl.targetScore <= 0 ||
      lvl.targetScore > lvl.silverScore ||
      lvl.silverScore > lvl.goldScore
    ) {
      throw new Error(`Level ${lvl.id} has invalid score thresholds`);
    }
    if (!Array.isArray(lvl.segments) || lvl.segments.length === 0) {
      throw new Error(`Level ${lvl.id} must have at least one segment`);
    }
    for (const seg of lvl.segments) {
      if (typeof seg.length !== 'number' || !Number.isFinite(seg.length) || seg.length <= 0) {
        throw new Error(`Level ${lvl.id} has invalid segment length`);
      }
      if (typeof seg.curvature !== 'number' || !Number.isFinite(seg.curvature)) {
        throw new Error(`Level ${lvl.id} has invalid segment curvature`);
      }
      if (seg.type && !VALID_SEG_TYPES.has(seg.type)) {
        throw new Error(`Level ${lvl.id} has invalid segment type: ${seg.type}`);
      }
    }
    if (Array.isArray(lvl.apexZones)) {
      const apexIds = new Set();
      for (const az of lvl.apexZones) {
        if (!az.id || apexIds.has(az.id)) {
          throw new Error(`Level ${lvl.id} has duplicate or missing apexZone id`);
        }
        apexIds.add(az.id);
        if (
          typeof az.progressStart !== 'number' ||
          typeof az.progressEnd !== 'number' ||
          az.progressStart <= 0 ||
          az.progressEnd >= 1 ||
          az.progressStart >= az.progressEnd
        ) {
          throw new Error(`Level ${lvl.id} apexZone ${az.id} has invalid progress range`);
        }
        if (!VALID_SIDES.has(az.side)) {
          throw new Error(`Level ${lvl.id} apexZone ${az.id} has invalid side`);
        }
        if (typeof az.bonus !== 'number' || az.bonus <= 0) {
          throw new Error(`Level ${lvl.id} apexZone ${az.id} has invalid bonus`);
        }
      }
    }
    if (Array.isArray(lvl.chicanes)) {
      for (const ch of lvl.chicanes) {
        if (!ch.id || typeof ch.progress !== 'number' || ch.progress <= 0.05 || ch.progress >= 0.95) {
          throw new Error(`Level ${lvl.id} has invalid chicane`);
        }
        if (!VALID_SIDES.has(ch.side)) {
          throw new Error(`Level ${lvl.id} chicane ${ch.id} has invalid side`);
        }
      }
    }
  }

  return true;
}

export function validateUpgradesData(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('Upgrades data must be an object');
  }
  if (!data.upgrades || typeof data.upgrades !== 'object') {
    throw new Error('Upgrades config missing upgrades object');
  }
  for (const key of UPGRADE_KEYS) {
    const u = data.upgrades[key];
    if (!u || !Number.isInteger(u.maxTier) || u.maxTier < 1 || !Array.isArray(u.costs) || u.costs.length < u.maxTier) {
      throw new Error(`Invalid upgrade track: ${key}`);
    }
  }
  for (const listName of ['paints', 'wheels', 'underglow']) {
    if (!Array.isArray(data[listName]) || data[listName].length === 0) {
      throw new Error(`Upgrades config must include at least one item in ${listName}`);
    }
    for (const item of data[listName]) {
      if (!item.id || typeof item.cost !== 'number' || item.cost < 0) {
        throw new Error(`Invalid ${listName} preset: ${item?.id}`);
      }
    }
  }
  return true;
}

export function createDefaultSave(upgradesData) {
  const defaultPaint = upgradesData?.paints?.[0]?.id || 'crimson';
  const defaultWheel = upgradesData?.wheels?.[0]?.id || 'bronze_te37';
  const defaultGlow = upgradesData?.underglow?.[0]?.id || 'none';
  return {
    version: 2,
    unlockedLevel: 1,
    coins: 0,
    bestScores: {},
    bestStars: {},
    upgrades: {
      engineSpeed: 0,
      wheelsGrip: 0,
      driftAngle: 0,
      nitroBoost: 0,
    },
    selectedPaint: defaultPaint,
    ownedPaints: [defaultPaint],
    selectedWheel: defaultWheel,
    ownedWheels: [defaultWheel],
    selectedUnderglow: defaultGlow,
    ownedUnderglow: [defaultGlow],
  };
}

function sanitizeOwnedList(rawOwned, rawSelected, validIds, defaultId) {
  const ownedSet = new Set([defaultId]);
  if (Array.isArray(rawOwned)) {
    for (const id of rawOwned) {
      if (typeof id === 'string' && validIds.has(id)) {
        ownedSet.add(id);
      }
    }
  }
  const selected = typeof rawSelected === 'string' && ownedSet.has(rawSelected) ? rawSelected : defaultId;
  return { owned: Array.from(ownedSet), selected };
}

export function sanitizeSaveData(raw, maxLevel, upgradesData) {
  const fallback = createDefaultSave(upgradesData);
  if (!raw || typeof raw !== 'object') return fallback;

  const unlockedLevel = Number.isInteger(raw.unlockedLevel)
    ? Math.min(Math.max(1, raw.unlockedLevel), Math.max(1, maxLevel))
    : 1;

  const coins =
    typeof raw.coins === 'number' && Number.isFinite(raw.coins) && raw.coins >= 0
      ? Math.floor(raw.coins)
      : 0;

  const bestScores = {};
  if (raw.bestScores && typeof raw.bestScores === 'object') {
    for (const [k, v] of Object.entries(raw.bestScores)) {
      const id = Number(k);
      if (Number.isInteger(id) && id >= 1 && id <= maxLevel && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        bestScores[String(id)] = Math.floor(v);
      }
    }
  }

  const bestStars = {};
  if (raw.bestStars && typeof raw.bestStars === 'object') {
    for (const [k, v] of Object.entries(raw.bestStars)) {
      const id = Number(k);
      if (Number.isInteger(id) && id >= 1 && id <= maxLevel && Number.isInteger(v) && v >= 0 && v <= 3) {
        bestStars[String(id)] = v;
      }
    }
  }

  const upgrades = { ...fallback.upgrades };
  if (raw.upgrades && typeof raw.upgrades === 'object') {
    // Support seamless migration from v1 save keys (exitBoost -> engineSpeed, recoveryGrip -> wheelsGrip)
    const legacyMap = {
      engineSpeed: raw.upgrades.engineSpeed ?? raw.upgrades.exitBoost,
      wheelsGrip: raw.upgrades.wheelsGrip ?? raw.upgrades.recoveryGrip,
      driftAngle: raw.upgrades.driftAngle,
      nitroBoost: raw.upgrades.nitroBoost,
    };
    for (const key of UPGRADE_KEYS) {
      const maxTier = upgradesData?.upgrades?.[key]?.maxTier ?? 5;
      const val = legacyMap[key];
      if (Number.isInteger(val) && val >= 0 && val <= maxTier) {
        upgrades[key] = val;
      }
    }
  }

  const paintState = sanitizeOwnedList(
    raw.ownedPaints,
    raw.selectedPaint,
    new Set((upgradesData?.paints || []).map((p) => p.id)),
    fallback.selectedPaint
  );
  const wheelState = sanitizeOwnedList(
    raw.ownedWheels,
    raw.selectedWheel,
    new Set((upgradesData?.wheels || []).map((w) => w.id)),
    fallback.selectedWheel
  );
  const glowState = sanitizeOwnedList(
    raw.ownedUnderglow,
    raw.selectedUnderglow,
    new Set((upgradesData?.underglow || []).map((g) => g.id)),
    fallback.selectedUnderglow
  );

  return {
    version: 2,
    unlockedLevel,
    coins,
    bestScores,
    bestStars,
    upgrades,
    selectedPaint: paintState.selected,
    ownedPaints: paintState.owned,
    selectedWheel: wheelState.selected,
    ownedWheels: wheelState.owned,
    selectedUnderglow: glowState.selected,
    ownedUnderglow: glowState.owned,
  };
}
