/**
 * Pure configuration loader and stage solvability validator (Core).
 * Zero DOM/browser/Three.js dependencies.
 */

export function normalizeAngle360(deg) {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

export function shortestSignedAngleDiff(aDeg, bDeg) {
  return ((normalizeAngle360(aDeg) - normalizeAngle360(bDeg) + 540) % 360) - 180;
}

export function absAngleDiff(aDeg, bDeg) {
  return Math.abs(shortestSignedAngleDiff(aDeg, bDeg));
}

export function isAngleInsideArc(angleDeg, startDeg, endDeg) {
  const a = normalizeAngle360(angleDeg);
  const s = normalizeAngle360(startDeg);
  const e = normalizeAngle360(endDeg);
  if (s <= e) {
    return a >= s && a <= e;
  }
  return a >= s || a <= e;
}

/**
 * Computes unobstructed open wood arc (degrees) on a 360-degree shield
 * given iron armor plates and pre-stuck blades (`baseHitArcDeg`).
 */
export function computeOpenWoodDegrees(stage, baseHitArcDeg = 14.0) {
  const halfHit = baseHitArcDeg * 0.5;
  let openDeg = 0;
  // 0.5-degree precision sampling (720 bins) across 360 degrees
  const step = 0.5;
  for (let deg = 0; deg < 360; deg += step) {
    let blocked = false;
    for (const plate of stage.plates || []) {
      if (isAngleInsideArc(deg, plate.startDeg, plate.endDeg)) {
        blocked = true;
        break;
      }
    }
    if (!blocked) {
      for (const stuckDeg of stage.preStuckAngles || []) {
        if (absAngleDiff(deg, stuckDeg) < halfHit) {
          blocked = true;
          break;
        }
      }
    }
    if (!blocked) {
      openDeg += step;
    }
  }
  return openDeg;
}

export function validateGameData({ balance, blades, bosses, stages, achievements }) {
  if (!balance || !balance.physics || !balance.combat || !balance.economy) {
    throw new Error("Invalid BalanceConfig schema");
  }
  if (!Array.isArray(blades) || blades.length !== 10) {
    throw new Error(`Expected 10 blades, got ${blades?.length ?? 0}`);
  }
  if (!Array.isArray(bosses) || bosses.length !== 5) {
    throw new Error(`Expected 5 bosses, got ${bosses?.length ?? 0}`);
  }
  if (!stages || !Array.isArray(stages.chapters) || stages.chapters.length !== 5) {
    throw new Error("Expected 5 chapters in Stages.json");
  }
  if (!Array.isArray(stages.stages) || stages.stages.length !== 25) {
    throw new Error(`Expected 25 stages, got ${stages?.stages?.length ?? 0}`);
  }
  if (!Array.isArray(achievements) || achievements.length !== 12) {
    throw new Error(`Expected 12 achievements, got ${achievements?.length ?? 0}`);
  }

  const bladeMap = Object.create(null);
  for (const b of blades) {
    bladeMap[b.id] = b;
  }
  const bossMap = Object.create(null);
  for (const boss of bosses) {
    bossMap[boss.id] = boss;
  }
  const stageMap = Object.create(null);
  const minOpenWoodDeg = balance.combat.minOpenWoodDeg ?? 126.0;

  for (const st of stages.stages) {
    const openDeg = computeOpenWoodDegrees(st, balance.combat.baseHitArcDeg);
    if (openDeg < minOpenWoodDeg) {
      throw new Error(
        `Stage ${st.id} fails solvability check: ${openDeg.toFixed(1)}° < ${minOpenWoodDeg}°`
      );
    }
    if (st.bossId && !bossMap[st.bossId]) {
      throw new Error(`Stage ${st.id} references unknown boss ${st.bossId}`);
    }
    stageMap[st.id] = st;
  }

  return {
    balance,
    blades,
    bladeMap,
    bosses,
    bossMap,
    chapters: stages.chapters,
    stages: stages.stages,
    stageMap,
    achievements,
  };
}
