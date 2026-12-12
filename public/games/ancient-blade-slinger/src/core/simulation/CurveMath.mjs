/**
 * Pure quadratic Bézier curve and trajectory math (Core).
 */

const DEG_TO_RAD = Math.PI / 180;

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function evalQuadraticBezier(p0, p1, p2, t) {
  const u = 1 - t;
  const uu = u * u;
  const tt = t * t;
  const twoUT = 2 * u * t;
  return {
    x: uu * p0.x + twoUT * p1.x + tt * p2.x,
    y: uu * p0.y + twoUT * p1.y + tt * p2.y,
  };
}

export function evalQuadraticBezierTangent(p0, p1, p2, t) {
  const u = 1 - t;
  return {
    x: 2 * u * (p1.x - p0.x) + 2 * t * (p2.x - p1.x),
    y: 2 * u * (p1.y - p0.y) + 2 * t * (p2.y - p1.y),
  };
}

export function computeBezierArcLength(p0, p1, p2, segments = 16) {
  let len = 0;
  let prev = p0;
  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    const pt = evalQuadraticBezier(p0, p1, p2, t);
    const dx = pt.x - prev.x;
    const dy = pt.y - prev.y;
    len += Math.hypot(dx, dy);
    prev = pt;
  }
  return len;
}

/**
 * Computes P0, P1, P2, impact rim offset angle (-48..+48 deg), and sampled pips.
 */
export function buildThrowTrajectory({
  steer,
  isCurved,
  physics,
  maxCurveAngleDeg,
  curveMult = 1.0,
}) {
  const p0 = { x: 0, y: physics.spawnY };
  const rimAngleDeg = isCurved ? clamp(steer, -1, 1) * maxCurveAngleDeg : 0;
  const theta = rimAngleDeg * DEG_TO_RAD;
  const p2 = {
    x: Math.sin(theta) * physics.shieldRadius,
    y: physics.shieldCenterY - Math.cos(theta) * physics.shieldRadius,
  };
  const p1 = isCurved
    ? {
        x: clamp(steer, -1, 1) * physics.curveApexX * curveMult,
        y: physics.curveControlY,
      }
    : {
        x: 0,
        y: (p0.y + p2.y) * 0.5,
      };

  const arcLength = computeBezierArcLength(p0, p1, p2, 16);
  const previewPoints = [];
  const pipCount = 10;
  for (let i = 1; i <= pipCount; i++) {
    previewPoints.push(evalQuadraticBezier(p0, p1, p2, i / (pipCount + 1)));
  }

  return {
    throwType: isCurved ? "Curved" : "Straight",
    steer: isCurved ? clamp(steer, -1, 1) : 0,
    rimAngleDeg,
    p0,
    p1,
    p2,
    arcLength,
    previewPoints,
  };
}
