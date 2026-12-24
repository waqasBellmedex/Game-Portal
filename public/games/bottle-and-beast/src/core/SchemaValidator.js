/**
 * Strict schema validation for Bottle & Beast levels.json and localStorage saves.
 * Zero DOM / Three.js dependencies (EC-6, EC-9).
 */

export const DEFAULT_SAVE = Object.freeze({
  highestWave: 1,
  bestScore: 0,
  coins: 0,
  magLevel: 0,
  muted: false,
});

function isFinitePositive(n) {
  return typeof n === 'number' && Number.isFinite(n) && n > 0;
}

function isFiniteNonNegative(n) {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0;
}

export function validateLevelsData(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('levels.json must be an object');
  }
  const { config, bottleSlots, waves } = raw;
  if (!config || typeof config !== 'object') {
    throw new Error('levels.json missing config object');
  }
  if (!isFinitePositive(config.magSize) || config.magSize < 1) {
    throw new Error('config.magSize must be >= 1');
  }
  if (!isFinitePositive(config.reloadDuration)) {
    throw new Error('config.reloadDuration must be > 0');
  }
  if (!isFinitePositive(config.maxHearts) || config.maxHearts < 1) {
    throw new Error('config.maxHearts must be >= 1');
  }
  if (!isFinitePositive(config.maxCombo) || config.maxCombo < 1) {
    throw new Error('config.maxCombo must be >= 1');
  }
  if (!isFiniteNonNegative(config.bottleBaseScore)) {
    throw new Error('config.bottleBaseScore must be >= 0');
  }

  if (!Array.isArray(bottleSlots) || bottleSlots.length === 0) {
    throw new Error('levels.json bottleSlots must be a non-empty array');
  }
  const validSlotIds = new Set();
  for (const slot of bottleSlots) {
    if (
      !slot ||
      typeof slot.id !== 'number' ||
      !Number.isInteger(slot.id) ||
      typeof slot.x !== 'number' ||
      typeof slot.y !== 'number' ||
      typeof slot.z !== 'number'
    ) {
      throw new Error('Invalid bottle slot entry');
    }
    validSlotIds.add(slot.id);
  }

  if (!Array.isArray(waves) || waves.length === 0) {
    throw new Error('levels.json waves must be a non-empty array');
  }

  const normalizedWaves = waves.map((w, idx) => {
    if (!w || typeof w !== 'object') {
      throw new Error(`Wave at index ${idx} must be an object`);
    }
    const waveNum = Number.isInteger(w.wave) && w.wave >= 1 ? w.wave : idx + 1;
    if (!Number.isInteger(w.bottleQuota) || w.bottleQuota < 1) {
      throw new Error(`Wave ${waveNum} bottleQuota must be >= 1`);
    }
    if (!Number.isFinite(w.timerSeconds) || w.timerSeconds < 10) {
      throw new Error(`Wave ${waveNum} timerSeconds must be >= 10`);
    }
    const allowedSlots = Array.isArray(w.allowedSlots)
      ? w.allowedSlots.filter((id) => validSlotIds.has(id))
      : [];
    const safeSlots = allowedSlots.length > 0 ? allowedSlots : [...validSlotIds];

    const saw = w.saw || {};
    const oni = w.oni || {};
    const turtle = w.turtle || {};
    const flyingShare =
      typeof w.flyingBottleShare === 'number' && Number.isFinite(w.flyingBottleShare)
        ? Math.max(0, Math.min(0.9, w.flyingBottleShare))
        : 0.5;

    return {
      wave: waveNum,
      title: typeof w.title === 'string' && w.title.trim() ? w.title.trim() : `Wave ${waveNum}`,
      bottleQuota: w.bottleQuota,
      flyingBottleShare: flyingShare,
      greenVisibleSeconds: isFinitePositive(w.greenVisibleSeconds) ? w.greenVisibleSeconds : 2.3,
      greenHiddenSeconds: isFinitePositive(w.greenHiddenSeconds) ? w.greenHiddenSeconds : 1.1,
      volleySize: Number.isInteger(w.volleySize) && w.volleySize >= 1 ? Math.min(4, w.volleySize) : 2,
      flyingInterval: isFinitePositive(w.flyingInterval) ? w.flyingInterval : 4.2,
      flyingFlightSeconds: isFinitePositive(w.flyingFlightSeconds) ? w.flyingFlightSeconds : 2.1,
      maxFlyingBottles: Number.isInteger(w.maxFlyingBottles) && w.maxFlyingBottles >= 0 ? w.maxFlyingBottles : 3,
      maxActiveBottles: Math.min(
        safeSlots.length,
        Math.max(1, Number.isInteger(w.maxActiveBottles) ? w.maxActiveBottles : config.maxActiveBottles || 4)
      ),
      timerSeconds: w.timerSeconds,
      allowedSlots: safeSlots,
      saw: {
        enabled: Boolean(saw.enabled),
        count: Number.isInteger(saw.count) && saw.count >= 0 ? saw.count : 0,
        hp: isFiniteNonNegative(saw.hp) ? saw.hp : 0,
        flySpeed: isFiniteNonNegative(saw.flySpeed) ? saw.flySpeed : 1.4,
        startZ: Number.isFinite(saw.startZ) ? saw.startZ : -9.4,
        attackZ: Number.isFinite(saw.attackZ) ? saw.attackZ : -1.5,
        knockback: isFinitePositive(saw.knockback) ? saw.knockback : 1.45,
        respawnDelay: isFinitePositive(saw.respawnDelay) ? saw.respawnDelay : 1.7,
      },
      oni: {
        enabled: Boolean(oni.enabled ?? (oni.count > 0)),
        count: Number.isInteger(oni.count) && oni.count >= 0 ? oni.count : 0,
        hp: isFiniteNonNegative(oni.hp) ? oni.hp : 0,
        hoverSpeed: isFiniteNonNegative(oni.hoverSpeed) ? oni.hoverSpeed : 0.85,
        flySpeed: isFiniteNonNegative(oni.flySpeed) ? oni.flySpeed : 1.2,
        startZ: Number.isFinite(oni.startZ) ? oni.startZ : (oni.isBoss ? -8.8 : -9.2),
        attackZ: Number.isFinite(oni.attackZ) ? oni.attackZ : -1.6,
        laserIdleSeconds: isFinitePositive(oni.laserIdleSeconds) ? oni.laserIdleSeconds : 2.0,
        laserReachSeconds: isFinitePositive(oni.laserReachSeconds) ? oni.laserReachSeconds : 1.25,
        knockback: isFinitePositive(oni.knockback) ? oni.knockback : 1.35,
        throwEnabled: Boolean(oni.throwEnabled),
        throwInterval: isFinitePositive(oni.throwInterval) ? oni.throwInterval : 3.0,
        respawnDelay: isFinitePositive(oni.respawnDelay) ? oni.respawnDelay : 1.6,
        isBoss: Boolean(oni.isBoss),
      },
      turtle: {
        enabled: Boolean(turtle.enabled ?? (turtle.count > 0)),
        count: Number.isInteger(turtle.count) && turtle.count >= 0 ? turtle.count : 0,
        hp: isFiniteNonNegative(turtle.hp) ? turtle.hp : 0,
        crawlSpeed: isFiniteNonNegative(turtle.crawlSpeed) ? turtle.crawlSpeed : 0.72,
        startZ: Number.isFinite(turtle.startZ) ? turtle.startZ : -9.6,
        attackZ: Number.isFinite(turtle.attackZ) ? turtle.attackZ : -2.4,
        fireIdleSeconds: isFinitePositive(turtle.fireIdleSeconds) ? turtle.fireIdleSeconds : 2.0,
        fireReachSeconds: isFinitePositive(turtle.fireReachSeconds) ? turtle.fireReachSeconds : 1.3,
        knockback: isFinitePositive(turtle.knockback) ? turtle.knockback : 1.5,
        respawnDelay: isFinitePositive(turtle.respawnDelay) ? turtle.respawnDelay : 1.7,
      },
    };
  });

  const upgradeCosts = Array.isArray(config.magUpgradeCosts)
    ? config.magUpgradeCosts.filter((c) => isFinitePositive(c)).map((c) => Math.floor(c))
    : [900, 1800, 3000, 4500, 6500];

  const coinsCfg = config.coins && typeof config.coins === 'object' ? config.coins : {};

  return {
    config: {
      magSize: Math.floor(config.magSize),
      magStep: Math.max(1, Math.floor(config.magStep ?? 3)),
      magUpgradeCosts: upgradeCosts,
      reloadDuration: config.reloadDuration,
      maxHearts: Math.floor(config.maxHearts),
      maxCombo: Math.floor(config.maxCombo),
      bottleBaseScore: Math.floor(config.bottleBaseScore),
      flyingBottleScore: Math.max(0, Math.floor(config.flyingBottleScore ?? 150)),
      streakAmmoEvery: Math.max(1, Math.floor(config.streakAmmoEvery ?? 4)),
      streakAmmoBonus: Math.max(0, Math.floor(config.streakAmmoBonus ?? 1)),
      oniBanishScore: Math.max(0, Math.floor(config.oniBanishScore ?? 550)),
      turtleBanishScore: Math.max(0, Math.floor(config.turtleBanishScore ?? 450)),
      sawCrashScore: Math.max(0, Math.floor(config.sawCrashScore ?? 500)),
      clearTimeBonusPerSec: Math.max(0, Math.floor(config.clearTimeBonusPerSec ?? 18)),
      invulnerabilitySeconds: Math.max(0.2, Number.isFinite(config.invulnerabilitySeconds) ? config.invulnerabilitySeconds : 1.0),
      bottleRespawnDelay: Math.max(0.1, Number.isFinite(config.bottleRespawnDelay) ? config.bottleRespawnDelay : 0.55),
      maxActiveBottles: Math.max(1, Math.floor(config.maxActiveBottles ?? 4)),
      coins: {
        bottle: Math.max(0, Math.floor(coinsCfg.bottle ?? 8)),
        flyingBottle: Math.max(0, Math.floor(coinsCfg.flyingBottle ?? 12)),
        oni: Math.max(0, Math.floor(coinsCfg.oni ?? 70)),
        turtle: Math.max(0, Math.floor(coinsCfg.turtle ?? 55)),
        saw: Math.max(0, Math.floor(coinsCfg.saw ?? 60)),
        levelClearBase: Math.max(0, Math.floor(coinsCfg.levelClearBase ?? 30)),
        levelClearPerWave: Math.max(0, Math.floor(coinsCfg.levelClearPerWave ?? 12)),
      },
    },
    bottleSlots: bottleSlots.map((s) => ({
      id: s.id,
      x: s.x,
      y: s.y,
      z: s.z,
      mount: typeof s.mount === 'string' ? s.mount : 'courtyard',
    })),
    waves: normalizedWaves,
  };
}

export function getMagCapacityForLevel(config, magLevel = 0) {
  const maxLv = config.magUpgradeCosts.length;
  const lv = Math.max(0, Math.min(maxLv, Math.floor(Number.isFinite(magLevel) ? magLevel : 0)));
  return config.magSize + lv * config.magStep;
}

export function getNextMagUpgradeCost(config, magLevel = 0) {
  const lv = Math.max(0, Math.floor(Number.isFinite(magLevel) ? magLevel : 0));
  if (lv >= config.magUpgradeCosts.length) return null;
  return config.magUpgradeCosts[lv];
}

export function parseSafeSave(rawInput, maxWave = 12, maxMagLevel = 5) {
  let obj = rawInput;
  if (typeof rawInput === 'string') {
    try {
      obj = JSON.parse(rawInput);
    } catch {
      return { ...DEFAULT_SAVE };
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ...DEFAULT_SAVE };
  }
  const safeMaxWave = Math.max(1, Math.floor(Number.isFinite(maxWave) ? maxWave : 12));
  const safeMaxMag = Math.max(0, Math.floor(Number.isFinite(maxMagLevel) ? maxMagLevel : 5));
  const highestWave =
    typeof obj.highestWave === 'number' && Number.isFinite(obj.highestWave) && obj.highestWave >= 1
      ? Math.min(safeMaxWave, Math.floor(obj.highestWave))
      : DEFAULT_SAVE.highestWave;
  const bestScore =
    typeof obj.bestScore === 'number' && Number.isFinite(obj.bestScore) && obj.bestScore >= 0
      ? Math.floor(obj.bestScore)
      : DEFAULT_SAVE.bestScore;
  const coins =
    typeof obj.coins === 'number' && Number.isFinite(obj.coins) && obj.coins >= 0
      ? Math.floor(obj.coins)
      : DEFAULT_SAVE.coins;
  const magLevel =
    typeof obj.magLevel === 'number' && Number.isFinite(obj.magLevel) && obj.magLevel >= 0
      ? Math.min(safeMaxMag, Math.floor(obj.magLevel))
      : DEFAULT_SAVE.magLevel;
  const muted = typeof obj.muted === 'boolean' ? obj.muted : DEFAULT_SAVE.muted;
  return { highestWave, bestScore, coins, magLevel, muted };
}
