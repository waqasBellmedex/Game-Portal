import {
  absAngleDiff,
  isAngleInsideArc,
  normalizeAngle360,
} from "../config/ConfigLoader.mjs";

/**
 * Deterministic circular sector collision resolver (Core).
 * Priority strictly: StuckBlade > IronPlate > Gem > Wood.
 */
export function resolveShieldImpact({
  shield,
  impactWorldDeg,
  bladeDef,
  traitValue,
  isEmberStrike,
  cleanHitCount,
  balance,
  nextBladeId = 1,
}) {
  const localDeg = normalizeAngle360(impactWorldDeg - shield.currentAngleDeg);
  const baseHitArc = balance.combat.baseHitArcDeg;
  const gemHitArc = balance.combat.gemHitArcDeg;

  // BLADE-006 narrows stuck-blade collision envelope
  const stuckReduction =
    bladeDef.passiveType === "stuck_arc_reduction" ? traitValue : 0;
  const effectiveBladeHitArc =
    baseHitArc * (bladeDef.widthMult ?? 1.0) * (1 - stuckReduction);

  // Check nearby stuck blades first (Priority 1)
  let blockingStuck = null;
  let closestStuckDist = Infinity;
  let closestEmberClearTarget = null;
  let closestEmberClearDist = Infinity;

  for (const stuck of shield.stuckBlades) {
    const d = absAngleDiff(localDeg, stuck.angleDeg);
    if (d < effectiveBladeHitArc && d < closestStuckDist) {
      closestStuckDist = d;
      blockingStuck = stuck;
    }
    if (
      isEmberStrike &&
      d <= balance.combat.emberClearRadiusDeg &&
      d < closestEmberClearDist
    ) {
      closestEmberClearDist = d;
      closestEmberClearTarget = stuck;
    }
  }

  if (blockingStuck && !isEmberStrike) {
    return {
      outcome: "StuckClash",
      localDeg,
      blockingStuckId: blockingStuck.id,
      sealLost: true,
      damage: 0,
      emberDelta: 0,
      emberReset: true,
      quiverRefund: true,
    };
  }

  // Priority 2 — Iron Armor Plates
  let hitPlate = null;
  for (const plate of shield.plates) {
    if (!plate.destroyed && isAngleInsideArc(localDeg, plate.startDeg, plate.endDeg)) {
      hitPlate = plate;
      break;
    }
  }

  if (hitPlate && !isEmberStrike) {
    return {
      outcome: "ArmorDeflect",
      localDeg,
      plateId: hitPlate.id,
      sealLost: true,
      damage: 0,
      emberDelta: 0,
      emberReset: true,
      quiverRefund: true,
    };
  }

  // Ember Strike special side-effects (clears 1 stuck blade <= 18°, BLADE-009 shatters struck plate)
  let clearedStuckBladeId = null;
  if (isEmberStrike && closestEmberClearTarget) {
    shield.stuckBlades = shield.stuckBlades.filter(
      (b) => b.id !== closestEmberClearTarget.id
    );
    clearedStuckBladeId = closestEmberClearTarget.id;
  }

  let shatteredPlateId = null;
  if (
    isEmberStrike &&
    hitPlate &&
    bladeDef.passiveType === "ember_shatter_plate"
  ) {
    hitPlate.destroyed = true;
    shatteredPlateId = hitPlate.id;
  }

  // Priority 3 — Embedded Gem (also counts as a clean wood hit!)
  let collectedGem = null;
  for (const gem of shield.gems) {
    if (!gem.collected && absAngleDiff(localDeg, gem.angleDeg) < gemHitArc) {
      gem.collected = true;
      collectedGem = gem;
      break;
    }
  }

  // Priority 4 — Exposed Wood Hit (or pierced Ember hit)
  let damage = 1;
  let cleaverProc = false;
  if (isEmberStrike) {
    damage = balance.combat.emberDamage;
  } else if (bladeDef.passiveType === "cleaver_proc_cadence") {
    const cadence = Math.max(1, Math.round(traitValue));
    if ((cleanHitCount + 1) % cadence === 0) {
      damage = 2;
      cleaverProc = true;
    }
  }

  const prevHp = shield.targetHp;
  shield.targetHp = Math.max(0, shield.targetHp - damage);
  const actualDamage = prevHp - shield.targetHp;

  shield.stuckBlades.push({
    id: nextBladeId,
    angleDeg: localDeg,
    bladeId: bladeDef.id,
    isPreStuck: false,
    isEmber: Boolean(isEmberStrike),
  });

  if (bladeDef.passiveType === "frost_slow_pct") {
    shield.frostSlowTimer = bladeDef.frostDurationSec ?? 1.2;
    shield.frostSlowPct = traitValue;
  }

  const emberDelta = isEmberStrike ? 0 : collectedGem ? 2 : 1;

  return {
    outcome: collectedGem ? "GemHit" : "WoodHit",
    localDeg,
    piercedArmor: Boolean(hitPlate && isEmberStrike),
    shatteredPlateId,
    clearedStuckBladeId,
    collectedGemId: collectedGem ? collectedGem.id : null,
    damage: actualDamage,
    requestedDamage: damage,
    cleaverProc,
    emberDelta,
    emberReset: false,
    quiverRefund: false,
    shieldCleared: shield.targetHp === 0,
  };
}
