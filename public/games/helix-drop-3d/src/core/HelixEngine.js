export const TAU = Math.PI * 2;
export const BALL_RADIUS = 0.36;
export const RING_HALF_THICK = 0.14;
export const FIREBALL_STREAK = 3;

export function normalizeAngle(rad) {
  const m = rad % TAU;
  return m < 0 ? m + TAU : m;
}

/**
 * Validates and normalizes persisted save data; falls back safely on corrupt input.
 * @param {unknown} raw
 * @param {number} totalLevels
 */
export function sanitizeSave(raw, totalLevels) {
  const maxLvl = Math.max(1, totalLevels);
  const fallback = { version: 1, level: 1, bestScore: 0, muted: false };
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = /** @type {Record<string, unknown>} */ (raw);
  const level =
    typeof obj.level === 'number' && Number.isInteger(obj.level) && obj.level >= 1
      ? Math.min(maxLvl, obj.level)
      : 1;
  const bestScore =
    typeof obj.bestScore === 'number' && Number.isFinite(obj.bestScore) && obj.bestScore >= 0
      ? Math.floor(obj.bestScore)
      : 0;
  const muted = typeof obj.muted === 'boolean' ? obj.muted : false;
  return { version: 1, level, bestScore, muted };
}

/**
 * Pure decoupled 3D Helix Drop state & physics engine (zero DOM/Three imports).
 */
export class HelixEngine {
  /**
   * @param {Array<{id:number,theme:string,safeColor:string,accentColor:string,pillarColor:string,gravity:number,bounceVelocity:number,ringSpacing:number,rings:Array<{index:number,sectors:number[],spinSpeed:number}>}>} levels
   * @param {unknown} [savedState]
   */
  constructor(levels, savedState = null) {
    if (!Array.isArray(levels) || levels.length === 0) {
      throw new Error('HelixEngine requires at least 1 level');
    }
    this.levels = levels;
    const save = sanitizeSave(savedState, levels.length);
    this.bestScore = save.bestScore;
    this.muted = save.muted;

    this.currentLevelIndex = save.level - 1;
    this.score = 0;
    this.towerAngle = 0;
    this.ballY = 1.6;
    this.ballVy = 0;
    this.streak = 0;
    this.isFireball = false;
    this.status = 'playing'; // 'playing' | 'won' | 'lost'
    this.rings = [];
    this.finishY = -50;

    this.loadLevel(save.level);
  }

  get currentLevel() {
    return this.levels[this.currentLevelIndex];
  }

  get progressRatio() {
    const passed = this.rings.filter((r) => r.passed || r.broken).length;
    return this.rings.length > 0 ? passed / this.rings.length : 0;
  }

  loadLevel(levelNum, preserveScore = false) {
    const idx = Math.max(0, Math.min(this.levels.length - 1, levelNum - 1));
    this.currentLevelIndex = idx;
    const lvl = this.currentLevel;

    if (!preserveScore) this.score = 0;
    this.towerAngle = 0;
    this.ballY = 1.5;
    this.ballVy = 0;
    this.streak = 0;
    this.isFireball = false;
    this.status = 'playing';

    this.rings = lvl.rings.map((r) => ({
      index: r.index,
      y: -r.index * lvl.ringSpacing,
      sectors: [...r.sectors],
      spinSpeed: r.spinSpeed || 0,
      offsetAngle: 0,
      passed: false,
      broken: false,
    }));
    this.finishY = -lvl.rings.length * lvl.ringSpacing;
  }

  rotateTower(deltaRad) {
    if (this.status !== 'playing' || !Number.isFinite(deltaRad)) return;
    this.towerAngle = normalizeAngle(this.towerAngle + deltaRad);
  }

  /**
   * Resolves which sector of a ring is directly beneath the ball (at world front theta = 0).
   */
  getSectorAtBall(ring) {
    const rel = normalizeAngle(-(this.towerAngle + ring.offsetAngle));
    const count = ring.sectors.length;
    const idx = Math.floor((rel / TAU) * count) % count;
    return { sectorIndex: idx, type: ring.sectors[idx], relAngle: rel };
  }

  /**
   * Advances physics with swept Y-collision so fast drops never tunnel through rings (EC-1).
   * @param {number} dt seconds
   */
  step(dt) {
    const events = [];
    if (this.status !== 'playing') return events;

    const clampedDt = Math.min(0.05, Math.max(0, dt));
    const lvl = this.currentLevel;

    for (const r of this.rings) {
      if (!r.broken && r.spinSpeed !== 0) {
        r.offsetAngle = normalizeAngle(r.offsetAngle + r.spinSpeed * clampedDt);
      }
    }

    const prevBottom = this.ballY - BALL_RADIUS;
    this.ballVy -= lvl.gravity * clampedDt;
    const nextBallY = this.ballY + this.ballVy * clampedDt;
    const nextBottom = nextBallY - BALL_RADIUS;

    if (this.ballVy < 0) {
      // Check all unbroken rings crossed between prevBottom and nextBottom (top-to-bottom)
      for (const r of this.rings) {
        if (r.broken) continue;
        const ringTop = r.y + RING_HALF_THICK;
        if (prevBottom >= ringTop - 0.02 && nextBottom <= ringTop) {
          const hit = this.getSectorAtBall(r);
          if (hit.type === 0) {
            if (!r.passed) {
              r.passed = true;
              this.streak += 1;
              if (this.streak >= FIREBALL_STREAK) this.isFireball = true;
              this.score += 10 * Math.max(1, this.streak);
              if (this.score > this.bestScore) this.bestScore = this.score;
              events.push({ type: 'pass', ringIndex: r.index, streak: this.streak, fireball: this.isFireball });
            }
            continue;
          }

          if (this.isFireball) {
            r.broken = true;
            r.passed = true;
            this.streak = 0;
            this.isFireball = false;
            this.ballY = ringTop + BALL_RADIUS;
            this.ballVy = lvl.bounceVelocity;
            this.score += 50;
            if (this.score > this.bestScore) this.bestScore = this.score;
            events.push({ type: 'shatter', ringIndex: r.index, wasDanger: hit.type === 2 });
            return events;
          }

          if (hit.type === 1) {
            this.streak = 0;
            this.ballY = ringTop + BALL_RADIUS;
            this.ballVy = lvl.bounceVelocity;
            events.push({ type: 'bounce', ringIndex: r.index, relAngle: hit.relAngle });
            return events;
          }

          // hit.type === 2 (danger without fireball)
          this.status = 'lost';
          this.ballY = ringTop + BALL_RADIUS;
          this.ballVy = 0;
          events.push({ type: 'lose', ringIndex: r.index });
          return events;
        }
      }
    }

    this.ballY = nextBallY;

    if (this.ballY - BALL_RADIUS <= this.finishY + RING_HALF_THICK) {
      this.status = 'won';
      this.ballY = this.finishY + RING_HALF_THICK + BALL_RADIUS;
      this.ballVy = 0;
      this.score += 100;
      if (this.score > this.bestScore) this.bestScore = this.score;
      events.push({ type: 'win' });
    }

    return events;
  }

  exportSave() {
    return {
      version: 1,
      level: this.currentLevel.id,
      bestScore: this.bestScore,
      muted: this.muted,
    };
  }
}
