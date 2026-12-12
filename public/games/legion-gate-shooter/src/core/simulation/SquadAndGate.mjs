/**
 * Pure Squad movement, Math Gate Charge/Flip, Pair Exclusivity, & Barrel Rewards (`LegionGate.Core`).
 */

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function createGate({ id, pairId, side, op, val, centerX, moving = false }) {
  const isPositive =
    op === "Mul" ? val >= 1 : op === "Div" ? false : val >= 0;
  return {
    id,
    pairId,
    side,
    op, // "Add" | "Sub" | "Mul" | "Div"
    val, // For Sub, stored negative (e.g. -5). For Mul/Div >= 2
    baseX: centerX,
    centerX,
    moving,
    chargeBuffer: 0,
    isPositive,
    resolved: false,
  };
}

export function formatGateLabel(gate) {
  if (gate.op === "Mul") return `x${gate.val}`;
  if (gate.op === "Div") return `÷${gate.val}`;
  return gate.val >= 0 ? `+${gate.val}` : `${gate.val}`;
}

/**
 * Shoot-to-Charge Math Gate (`FEAT-003`, Formula `F2`).
 */
export function applyDamageToGate(gate, rawDamage, zone, eco) {
  if (gate.resolved) return { flippedToPositive: false, upgrades: 0 };
  if (gate.op === "Mul" && gate.val >= eco.econ.mulMaxVal) {
    return { flippedToPositive: false, upgrades: 0 };
  }

  gate.chargeBuffer += rawDamage;
  let flippedToPositive = false;
  let upgrades = 0;

  while (true) {
    const threshold = eco.calcGateThreshold(zone, gate.op);
    if (gate.chargeBuffer < threshold) break;
    gate.chargeBuffer -= threshold;
    upgrades++;

    const wasPositive = gate.isPositive;
    if (gate.op === "Div") {
      gate.op = "Sub";
      gate.val = -3;
      gate.isPositive = false;
    } else if (gate.op === "Add" || gate.op === "Sub") {
      gate.val += 1;
      if (gate.val >= 0) {
        gate.op = "Add";
        gate.isPositive = true;
      }
    } else if (gate.op === "Mul") {
      if (gate.val < eco.econ.mulMaxVal) {
        gate.val += 1;
      } else {
        gate.chargeBuffer = 0;
        break;
      }
    }

    if (!wasPositive && gate.isPositive) {
      flippedToPositive = true;
    }
  }

  return { flippedToPositive, upgrades };
}

/**
 * Resolves gate pair crossing with strict `pairId` single-trigger exclusivity.
 */
export function resolveGatePairCrossing(pair, squadX, squadCount, balance) {
  if (pair.resolved) return null;
  if (pair.z > balance.physics.squadZ + balance.physics.gateCrossZOffset) {
    return null;
  }

  const distL = Math.abs(squadX - pair.left.centerX);
  const halfW = balance.physics.gateHalfWidth;

  let chosen = null;
  if (!pair.right) {
    pair.resolved = true;
    pair.left.resolved = true;
    if (distL > halfW) {
      return null;
    }
    chosen = pair.left;
  } else {
    const distR = Math.abs(squadX - pair.right.centerX);
    if (distL <= halfW && distR <= halfW) {
      chosen = distL <= distR ? pair.left : pair.right;
    } else if (distL <= halfW) {
      chosen = pair.left;
    } else if (distR <= halfW) {
      chosen = pair.right;
    } else {
      chosen = distL <= distR ? pair.left : pair.right;
    }

    pair.resolved = true;
    pair.left.resolved = true;
    pair.right.resolved = true;
  }

  let nextCount = squadCount;
  if (chosen.op === "Add" || chosen.op === "Sub") {
    nextCount = squadCount + chosen.val;
  } else if (chosen.op === "Mul") {
    nextCount = squadCount * chosen.val;
  } else if (chosen.op === "Div") {
    nextCount = Math.floor(squadCount / Math.max(1, chosen.val));
  }

  nextCount = Math.max(0, Math.min(balance.physics.maxLogicalSquad, nextCount));

  return {
    chosenGate: chosen,
    prevCount: squadCount,
    nextCount,
    isPositive: chosen.isPositive,
  };
}
