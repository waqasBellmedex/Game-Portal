export const FIELD_W = 360;
export const FIELD_H = 520;
export const PADDLE_Y = 472;
export const PADDLE_H = 16;
export const HAZARD_Y = 506;
export const BALL_R = 7.5;
export const MIN_VY_RATIO = 0.24;

/**
 * Validates and normalizes persisted save data; falls back safely on corrupt input.
 * @param {unknown} raw
 * @param {number} totalStages
 */
export function sanitizeSave(raw, totalStages) {
  const maxStage = Math.max(1, totalStages);
  const fallback = {
    version: 1,
    unlockedStage: 1,
    bestScores: {},
    muted: false,
  };
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = /** @type {Record<string, unknown>} */ (raw);
  const unlockedStage =
    typeof obj.unlockedStage === 'number' &&
    Number.isInteger(obj.unlockedStage) &&
    obj.unlockedStage >= 1
      ? Math.min(maxStage, obj.unlockedStage)
      : 1;
  const bestScores = {};
  if (obj.bestScores && typeof obj.bestScores === 'object') {
    for (const [k, v] of Object.entries(obj.bestScores)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        bestScores[k] = Math.floor(v);
      }
    }
  }
  const muted = typeof obj.muted === 'boolean' ? obj.muted : false;
  return { version: 1, unlockedStage, bestScores, muted };
}

/**
 * Pure decoupled physics & progression engine for Jazz Prism Breaker.
 */
export class PrismBreakerEngine {
  /**
   * @param {Array<{id:number,cols:number,rows:number,ballSpeed:number,paddleWidthRatio:number,bricks:Array<{row:number,col:number,color:string,hp:number}>}>} stages
   * @param {unknown} [savedState]
   */
  constructor(stages, savedState = null) {
    if (!Array.isArray(stages) || stages.length === 0) {
      throw new Error('PrismBreakerEngine requires at least 1 stage');
    }
    this.stages = stages;
    const save = sanitizeSave(savedState, stages.length);
    this.unlockedStage = save.unlockedStage;
    this.bestScores = save.bestScores;
    this.muted = save.muted;

    this.currentStageIndex = 0;
    this.score = 0;
    this.combo = 0;
    this.status = 'ready'; // 'ready' | 'playing' | 'won' | 'lost'
    this.paddle = { x: FIELD_W / 2, w: 94, y: PADDLE_Y, h: PADDLE_H };
    this.ball = { x: FIELD_W / 2, y: PADDLE_Y - BALL_R - 2, vx: 0, vy: 0, speed: 350, r: BALL_R };
    this.bricks = [];

    this.loadStage(1, true);
  }

  get currentStage() {
    return this.stages[this.currentStageIndex];
  }

  get remainingBricks() {
    let count = 0;
    for (const b of this.bricks) if (b.hp > 0) count++;
    return count;
  }

  loadStage(stageNumber, force = false) {
    if (!Number.isInteger(stageNumber) || stageNumber < 1 || stageNumber > this.stages.length) {
      return false;
    }
    if (!force && stageNumber > this.unlockedStage) return false;

    this.currentStageIndex = stageNumber - 1;
    const st = this.currentStage;
    if (!Array.isArray(st.bricks) || st.bricks.length === 0) {
      throw new Error(`Stage ${st.id} has no bricks`);
    }

    const padX = 16;
    const topY = 22;
    const gap = 5;
    const usableW = FIELD_W - padX * 2;
    const cellSize = Math.floor((usableW - gap * (st.cols - 1)) / st.cols);
    const gridW = cellSize * st.cols + gap * (st.cols - 1);
    const startX = (FIELD_W - gridW) / 2;

    this.bricks = st.bricks.map((b) => ({
      x: startX + b.col * (cellSize + gap),
      y: topY + b.row * (cellSize + gap),
      w: cellSize,
      h: cellSize,
      color: b.color,
      hp: b.hp,
      maxHp: b.hp,
      flash: 0,
    }));

    this.paddle.w = Math.round(FIELD_W * st.paddleWidthRatio);
    this.paddle.x = FIELD_W / 2;
    this.ball.speed = st.ballSpeed;
    this.score = 0;
    this.combo = 0;
    this.status = 'ready';
    this._parkBallOnPaddle();
    return true;
  }

  _parkBallOnPaddle() {
    this.ball.x = this.paddle.x;
    this.ball.y = this.paddle.y - this.ball.r - 1;
    this.ball.vx = 0;
    this.ball.vy = 0;
  }

  setPaddleX(nx) {
    if (this.status === 'won' || this.status === 'lost') return;
    const half = this.paddle.w / 2;
    this.paddle.x = Math.max(half + 6, Math.min(FIELD_W - half - 6, nx));
    if (this.status === 'ready') {
      this._parkBallOnPaddle();
    }
  }

  launchBall(angleRad = -Math.PI / 2 + 0.28) {
    if (this.status !== 'ready') return false;
    this.status = 'playing';
    this.ball.vx = Math.cos(angleRad) * this.ball.speed;
    this.ball.vy = -Math.abs(Math.sin(angleRad) * this.ball.speed);
    this._clampVerticalAngle();
    return true;
  }

  _clampVerticalAngle() {
    const mag = Math.hypot(this.ball.vx, this.ball.vy) || this.ball.speed;
    const minVy = MIN_VY_RATIO * mag;
    if (Math.abs(this.ball.vy) < minVy) {
      const signY = this.ball.vy >= 0 ? 1 : -1;
      const signX = this.ball.vx >= 0 ? 1 : -1;
      this.ball.vy = signY * minVy;
      this.ball.vx = signX * Math.sqrt(Math.max(0, mag * mag - minVy * minVy));
    } else {
      const scale = this.ball.speed / mag;
      this.ball.vx *= scale;
      this.ball.vy *= scale;
    }
  }

  /**
   * Advances physics with sub-stepping to prevent brick/paddle tunneling (EC-1).
   * @param {number} dt seconds
   */
  step(dt) {
    const events = { brickHits: [], paddleHit: false, wallHit: false, won: false, lost: false };
    if (this.status !== 'playing') return events;

    const clampedDt = Math.min(0.05, Math.max(0, dt));
    const totalDist = this.ball.speed * clampedDt;
    const steps = Math.max(1, Math.ceil(totalDist / 5));
    const subDt = clampedDt / steps;

    for (let s = 0; s < steps; s++) {
      if (this.status !== 'playing') break;

      this.ball.x += this.ball.vx * subDt;
      this.ball.y += this.ball.vy * subDt;

      // Walls
      if (this.ball.x - this.ball.r <= 4) {
        this.ball.x = 4 + this.ball.r;
        this.ball.vx = Math.abs(this.ball.vx);
        this._clampVerticalAngle();
        events.wallHit = true;
      } else if (this.ball.x + this.ball.r >= FIELD_W - 4) {
        this.ball.x = FIELD_W - 4 - this.ball.r;
        this.ball.vx = -Math.abs(this.ball.vx);
        this._clampVerticalAngle();
        events.wallHit = true;
      }

      if (this.ball.y - this.ball.r <= 4) {
        this.ball.y = 4 + this.ball.r;
        this.ball.vy = Math.abs(this.ball.vy);
        this._clampVerticalAngle();
        events.wallHit = true;
      }

      // Paddle collision (only when moving downward, EC-3)
      if (this.ball.vy > 0) {
        const pLeft = this.paddle.x - this.paddle.w / 2;
        const pRight = this.paddle.x + this.paddle.w / 2;
        const pTop = this.paddle.y;
        const pBot = this.paddle.y + this.paddle.h;
        const cx = Math.max(pLeft, Math.min(this.ball.x, pRight));
        const cy = Math.max(pTop, Math.min(this.ball.y, pBot));
        if (Math.hypot(this.ball.x - cx, this.ball.y - cy) <= this.ball.r) {
          const hitOffset = Math.max(-1, Math.min(1, (this.ball.x - this.paddle.x) / (this.paddle.w / 2)));
          const bounceAngle = hitOffset * ((62 * Math.PI) / 180);
          this.ball.vx = Math.sin(bounceAngle) * this.ball.speed;
          this.ball.vy = -Math.cos(bounceAngle) * this.ball.speed;
          this.ball.y = pTop - this.ball.r - 0.5;
          this._clampVerticalAngle();
          this.combo = 0;
          events.paddleHit = true;
        }
      }

      // Brick collisions
      for (const b of this.bricks) {
        if (b.hp <= 0) continue;
        const cx = Math.max(b.x, Math.min(this.ball.x, b.x + b.w));
        const cy = Math.max(b.y, Math.min(this.ball.y, b.y + b.h));
        const dx = this.ball.x - cx;
        const dy = this.ball.y - cy;
        if (dx * dx + dy * dy <= this.ball.r * this.ball.r) {
          const overlapLeft = this.ball.x + this.ball.r - b.x;
          const overlapRight = b.x + b.w - (this.ball.x - this.ball.r);
          const overlapTop = this.ball.y + this.ball.r - b.y;
          const overlapBottom = b.y + b.h - (this.ball.y - this.ball.r);
          const minX = Math.min(overlapLeft, overlapRight);
          const minY = Math.min(overlapTop, overlapBottom);

          if (minX < minY) {
            this.ball.vx = overlapLeft < overlapRight ? -Math.abs(this.ball.vx) : Math.abs(this.ball.vx);
          } else {
            this.ball.vy = overlapTop < overlapBottom ? -Math.abs(this.ball.vy) : Math.abs(this.ball.vy);
          }
          this._clampVerticalAngle();

          b.hp -= 1;
          b.flash = 1;
          const destroyed = b.hp <= 0;
          this.combo += 1;
          this.score += (destroyed ? 25 : 10) + Math.min(50, (this.combo - 1) * 5);

          events.brickHits.push({
            x: b.x + b.w / 2,
            y: b.y + b.h / 2,
            w: b.w,
            color: b.color,
            destroyed,
            hp: b.hp,
          });

          if (this.remainingBricks === 0) {
            this.status = 'won';
            const stId = this.currentStage.id;
            const prevBest = this.bestScores[String(stId)] || 0;
            if (this.score > prevBest) this.bestScores[String(stId)] = this.score;
            if (stId >= this.unlockedStage && stId < this.stages.length) {
              this.unlockedStage = stId + 1;
            }
            events.won = true;
            return events;
          }
          break;
        }
      }

      // Bottom laser hazard check (EC-7 locked on win)
      if (this.ball.y + this.ball.r >= HAZARD_Y) {
        this.status = 'lost';
        events.lost = true;
        return events;
      }
    }

    return events;
  }

  exportSave() {
    return {
      version: 1,
      unlockedStage: this.unlockedStage,
      bestScores: this.bestScores,
      muted: this.muted,
    };
  }
}
