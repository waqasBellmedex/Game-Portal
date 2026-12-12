/**
 * Deterministic shield rotation evaluator & angular velocity patterns (Core).
 */

export function evaluateShieldAngularVel(rotation, timeSec) {
  if (!rotation) return 55;
  const dir = rotation.dir ?? 1;
  switch (rotation.pattern) {
    case "constant":
      return (rotation.speedDeg ?? 60) * dir;
    case "reverse": {
      const interval = Math.max(0.5, rotation.intervalSec ?? 3.0);
      const cycle = Math.floor(timeSec / interval);
      const sign = cycle % 2 === 0 ? 1 : -1;
      return (rotation.speedDeg ?? 75) * sign;
    }
    case "pause_spin":
    case "pause_jerk":
    case "stutter_stop": {
      const spinSec = rotation.spinSec ?? 1.8;
      const pauseSec = rotation.pauseSec ?? 0.45;
      const period = spinSec + pauseSec;
      const phase = timeSec % period;
      if (phase >= spinSec) {
        return 0;
      }
      if (rotation.pattern === "pause_jerk" && phase < 0.25) {
        return (rotation.speedDeg ?? 110) * 1.35 * dir;
      }
      return (rotation.speedDeg ?? 80) * dir;
    }
    case "stutter_reverse": {
      const interval = Math.max(0.8, rotation.intervalSec ?? 2.0);
      const pauseSec = rotation.pauseSec ?? 0.45;
      const cycle = Math.floor(timeSec / interval);
      const sign = cycle % 2 === 0 ? 1 : -1;
      const phase = timeSec % interval;
      if (phase > interval - pauseSec) {
        return 0;
      }
      return (rotation.speedDeg ?? 95) * sign;
    }
    case "pulse": {
      const minS = rotation.minSpeedDeg ?? 50;
      const maxS = rotation.maxSpeedDeg ?? 120;
      const period = Math.max(0.5, rotation.periodSec ?? 2.2);
      const wave = 0.5 - 0.5 * Math.cos((2 * Math.PI * timeSec) / period);
      return (minS + (maxS - minS) * wave) * dir;
    }
    default:
      return (rotation.speedDeg ?? 60) * dir;
  }
}
