/**
 * Strict schema validation for Bottle & Beast levels.json and localStorage saves.
 * Zero DOM / Three.js dependencies (EC-6, EC-9).
 */

export const DEFAULT_SAVE = Object.freeze({
  highestWave: 1,
  bestScore: 0,
  muted: false,
});

function isFinitePositive(n) {
  return typeof n === 'number' && Number.isFinite(n) && n > 0;
}

function isFiniteNonNegative(n) {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0;
}

/**
 * Validates and normalizes levels.json. Throws with a clear message on invalid data.
 */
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

    return {
      wave: waveNum,
      title: typeof w.title === 'string' && w.title.trim() ? w.title.trim() : `Wave ${waveNum}`,
      bottleQuota: w.bottleQuota,
      maxActiveBottles: Math.min(
        safeSlots.length,
        Math.max(1, Number.isInteger(w.maxActiveBottles) ? w.maxActiveBottles : config.maxActiveBottles || 5)
      ),
      timerSeconds: w.timerSeconds,
      allowedSlots: safeSlots,
      saw: {
        enabled: Boolean(saw.enabled),
        speed: isFiniteNonNegative(saw.speed) ? saw.speed : 0,
        rangeX: isFinitePositive(saw.rangeX) ? saw.rangeX : 2.4,
        y: Number.isFinite(saw.y) ? saw.y : 0.45,
        z: Number.isFinite(saw.z) ? saw.z : -4.1,
        radius: isFinitePositive(saw.radius) ? saw.radius : 0.75,
      },
      oni: {
        count: Number.isInteger(oni.count) && oni.count >= 0 ? oni.count : 0,
        hp: isFiniteNonNegative(oni.hp) ? oni.hp : 0,
        chargeSeconds: isFinitePositive(oni.chargeSeconds) ? oni.chargeSeconds : 4.0,
        hoverSpeed: isFiniteNonNegative(oni.hoverSpeed) ? oni.hoverSpeed : 0.8,
        flySpeed: isFiniteNonNegative(oni.flySpeed) ? oni.flySpeed : 1.0,
        startZ: Number.isFinite(oni.startZ) ? oni.startZ : (oni.isBoss ? -8.6 : -9.0),
        attackZ: Number.isFinite(oni.attackZ) ? oni.attackZ : -1.8,
        knockback: isFinitePositive(oni.knockback) ? oni.knockback : 1.45,
        throwEnabled: Boolean(oni.throwEnabled),
        throwInterval: isFinitePositive(oni.throwInterval) ? oni.throwInterval : 3.4,
        throwFlightSeconds: isFinitePositive(oni.throwFlightSeconds) ? oni.throwFlightSeconds : 2.4,
        maxThrownBottles: Number.isInteger(oni.maxThrownBottles) && oni.maxThrownBottles >= 0 ? oni.maxThrownBottles : 1,
        respawnDelay: isFinitePositive(oni.respawnDelay) ? oni.respawnDelay : 1.5,
        isBoss: Boolean(oni.isBoss),
      },
      turtle: {
        count: Number.isInteger(turtle.count) && turtle.count >= 0 ? turtle.count : 0,
        hp: isFiniteNonNegative(turtle.hp) ? turtle.hp : 0,
        crawlSpeed: isFiniteNonNegative(turtle.crawlSpeed) ? turtle.crawlSpeed : 0.45,
        startZ: Number.isFinite(turtle.startZ) ? turtle.startZ : -9.8,
        attackZ: Number.isFinite(turtle.attackZ) ? turtle.attackZ : -2.9,
        knockback: isFinitePositive(turtle.knockback) ? turtle.knockback : 1.35,
        respawnDelay: isFinitePositive(turtle.respawnDelay) ? turtle.respawnDelay : 1.6,
      },
    };
  });

  return {
    config: {
      magSize: Math.floor(config.magSize),
      reloadDuration: config.reloadDuration,
      maxHearts: Math.floor(config.maxHearts),
      maxCombo: Math.floor(config.maxCombo),
      bottleBaseScore: Math.floor(config.bottleBaseScore),
      thrownBottleScore: Math.max(0, Math.floor(config.thrownBottleScore ?? 150)),
      streakAmmoEvery: Math.max(1, Math.floor(config.streakAmmoEvery ?? 3)),
      streakAmmoBonus: Math.max(0, Math.floor(config.streakAmmoBonus ?? 2)),
      oniBanishScore: Math.max(0, Math.floor(config.oniBanishScore ?? 500)),
      turtleBanishScore: Math.max(0, Math.floor(config.turtleBanishScore ?? 400)),
      clearTimeBonusPerSec: Math.max(0, Math.floor(config.clearTimeBonusPerSec ?? 20)),
      invulnerabilitySeconds: Math.max(0.2, Number.isFinite(config.invulnerabilitySeconds) ? config.invulnerabilitySeconds : 1.1),
      sawPauseSeconds: Math.max(0, Number.isFinite(config.sawPauseSeconds) ? config.sawPauseSeconds : 0.3),
      bottleRespawnDelay: Math.max(0.1, Number.isFinite(config.bottleRespawnDelay) ? config.bottleRespawnDelay : 0.55),
      maxActiveBottles: Math.max(1, Math.floor(config.maxActiveBottles ?? 5)),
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

/**
 * Safely validates a persisted save payload (EC-9).
 * Rejects NaN, negatives, corrupted JSON strings, or out-of-range waves.
 */
export function parseSafeSave(rawInput, maxWave = 12) {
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
  const highestWave =
    typeof obj.highestWave === 'number' && Number.isFinite(obj.highestWave) && obj.highestWave >= 1
      ? Math.min(safeMaxWave, Math.floor(obj.highestWave))
      : DEFAULT_SAVE.highestWave;
  const bestScore =
    typeof obj.bestScore === 'number' && Number.isFinite(obj.bestScore) && obj.bestScore >= 0
      ? Math.floor(obj.bestScore)
      : DEFAULT_SAVE.bestScore;
  const muted = typeof obj.muted === 'boolean' ? obj.muted : DEFAULT_SAVE.muted;
  return { highestWave, bestScore, muted };
}
