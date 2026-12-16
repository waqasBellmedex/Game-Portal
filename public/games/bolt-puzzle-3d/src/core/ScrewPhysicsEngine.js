export const BOARD_W = 300;
export const BOARD_H = 380;
export const SCREW_R = 11;
export const GRAVITY = 880;
export const DEFAULT_COINS = 100;
export const WIN_COIN_REWARD = 20;
export const EXTRA_HOLE_COST = 30;

function closestPointOnSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return { x: ax, y: ay, dist: Math.hypot(px - ax, py - ay) };
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return { x: cx, y: cy, dist: Math.hypot(px - cx, py - cy) };
}

export function sanitizeSave(raw, totalLevels) {
  const maxLvl = Math.max(1, totalLevels);
  const fallback = { version: 3, level: 1, coins: DEFAULT_COINS, muted: false };
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = /** @type {Record<string, unknown>} */ (raw);
  const level =
    typeof obj.level === 'number' && Number.isInteger(obj.level) && obj.level >= 1
      ? Math.min(maxLvl, obj.level)
      : 1;
  const coins =
    typeof obj.coins === 'number' && Number.isFinite(obj.coins) && obj.coins >= 0
      ? Math.floor(obj.coins)
      : DEFAULT_COINS;
  const muted = typeof obj.muted === 'boolean' ? obj.muted : false;
  return { version: 3, level, coins, muted };
}

/**
 * Pure decoupled 2D rigid-body hinge & screw-collision physics engine.
 */
export class ScrewPhysicsEngine {
  /**
   * @param {Array<{id:number,holes:Array<any>,bars:Array<any>}>} levels
   * @param {unknown} [savedState]
   */
  constructor(levels, savedState = null) {
    if (!Array.isArray(levels) || levels.length === 0) {
      throw new Error('ScrewPhysicsEngine requires at least 1 level');
    }
    this.levels = levels;
    const save = sanitizeSave(savedState, levels.length);
    this.coins = save.coins;
    this.muted = save.muted;
    this.currentLevelIndex = save.level - 1;

    this.holes = [];
    this.bars = [];
    this.selectedHoleId = null;
    this.undoStack = [];
    this.extraHoleUsed = false;
    this.score = 0;
    this.elapsedSec = 0;
    this.stuckTimer = 0;
    this.status = 'playing'; // 'playing' | 'won' | 'lost'

    this.loadLevel(save.level);
  }

  get currentLevel() {
    return this.levels[this.currentLevelIndex];
  }

  get remainingBars() {
    let n = 0;
    for (const b of this.bars) if (!b.fallen) n++;
    return n;
  }

  loadLevel(levelNum) {
    const idx = Math.max(0, Math.min(this.levels.length - 1, levelNum - 1));
    this.currentLevelIndex = idx;
    const lvl = this.currentLevel;

    this.holes = lvl.holes.map((h) => ({
      id: h.id,
      x: h.x,
      y: h.y,
      screw: h.screw ? { ...h.screw } : null,
    }));

    this.bars = lvl.bars.map((b) => {
      const hA = this.holes[b.pins[0]];
      const hB = this.holes[b.pins[1]];
      const cx = (hA.x + hB.x) / 2;
      const cy = (hA.y + hB.y) / 2;
      const angle = Math.atan2(hB.y - hA.y, hB.x - hA.x);
      const pinDist = Math.hypot(hB.x - hA.x, hB.y - hA.y);
      const halfLen = pinDist / 2 + 18;
      return {
        id: b.id,
        color: b.color,
        halfWidth: b.halfWidth || 17,
        halfLen,
        x: cx,
        y: cy,
        angle,
        vx: 0,
        vy: 0,
        omega: 0,
        fallen: false,
        localPins: [
          { holeId: hA.id, lx: -pinDist / 2 },
          { holeId: hB.id, lx: pinDist / 2 },
        ],
      };
    });

    this.selectedHoleId = null;
    this.undoStack = [];
    this.extraHoleUsed = false;
    this.score = 0;
    this.elapsedSec = 0;
    this.stuckTimer = 0;
    this.status = 'playing';
  }

  getBarSpine(bar) {
    const reach = Math.max(2, bar.halfLen - bar.halfWidth);
    const dx = Math.cos(bar.angle) * reach;
    const dy = Math.sin(bar.angle) * reach;
    return { ax: bar.x - dx, ay: bar.y - dy, bx: bar.x + dx, by: bar.y + dy };
  }

  /**
   * Returns true if an empty hole is physically covered by any unfallen bar's solid body.
   */
  isHoleBlocked(holeId) {
    const hole = this.holes[holeId];
    if (!hole || hole.screw !== null) return false;
    for (const bar of this.bars) {
      if (bar.fallen) continue;
      const spine = this.getBarSpine(bar);
      const cp = closestPointOnSegment(hole.x, hole.y, spine.ax, spine.ay, spine.bx, spine.by);
      if (cp.dist < bar.halfWidth + SCREW_R * 0.45) {
        return true;
      }
    }
    return false;
  }

  _pushUndo() {
    this.undoStack.push({
      holes: this.holes.map((h) => ({ ...h, screw: h.screw ? { ...h.screw } : null })),
      bars: this.bars.map((b) => ({
        ...b,
        localPins: b.localPins.map((p) => ({ ...p })),
      })),
      score: this.score,
    });
    if (this.undoStack.length > 25) this.undoStack.shift();
  }

  undo() {
    if ((this.status !== 'playing' && this.status !== 'lost') || this.undoStack.length === 0) return false;
    const snap = this.undoStack.pop();
    this.holes = snap.holes;
    this.bars = snap.bars;
    this.score = snap.score;
    this.selectedHoleId = null;
    this.stuckTimer = 0;
    this.status = 'playing';
    return true;
  }

  hasValidMove() {
    const hasScrew = this.holes.some((h) => h.screw !== null);
    const hasOpenHole = this.holes.some((h) => h.screw === null && !this.isHoleBlocked(h.id));
    return hasScrew && hasOpenHole;
  }

  addExtraHole() {
    if (this.status !== 'playing' || this.extraHoleUsed || this.coins < EXTRA_HOLE_COST) {
      return false;
    }
    // Find a clean open spot near bottom corners not overlapping existing holes
    const candidates = [
      [55, 330],
      [245, 330],
      [150, 340],
      [55, 225],
      [245, 225],
    ];
    let chosen = candidates[0];
    for (const [cx, cy] of candidates) {
      const clear = this.holes.every((h) => Math.hypot(h.x - cx, h.y - cy) > 36);
      if (clear) {
        chosen = [cx, cy];
        break;
      }
    }
    this.coins -= EXTRA_HOLE_COST;
    this.extraHoleUsed = true;
    this.holes.push({ id: this.holes.length, x: chosen[0], y: chosen[1], screw: null });
    return true;
  }

  /**
   * Handles tapping a hole (either selecting a screw or placing into an empty hole).
   */
  tapHole(holeId) {
    if (this.status !== 'playing') return { ok: false, action: 'ended' };
    const hole = this.holes[holeId];
    if (!hole) return { ok: false, action: 'invalid' };

    if (hole.screw !== null) {
      if (this.selectedHoleId === holeId) {
        this.selectedHoleId = null;
        return { ok: true, action: 'deselect' };
      }
      this.selectedHoleId = holeId;
      return { ok: true, action: 'select', holeId };
    }

    // Empty hole tapped
    if (this.selectedHoleId === null) {
      return { ok: false, action: 'no_selection' };
    }
    if (this.isHoleBlocked(holeId)) {
      return { ok: false, action: 'blocked' };
    }

    const srcHole = this.holes[this.selectedHoleId];
    if (!srcHole || !srcHole.screw) {
      this.selectedHoleId = null;
      return { ok: false, action: 'invalid' };
    }

    this._pushUndo();
    hole.screw = srcHole.screw;
    srcHole.screw = null;
    this.selectedHoleId = null;

    // Release any bar pins anchored at srcHole
    for (const bar of this.bars) {
      if (bar.fallen) continue;
      for (const pin of bar.localPins) {
        if (pin.holeId === srcHole.id) {
          pin.holeId = null;
        }
      }
    }

    return { ok: true, action: 'move', from: srcHole.id, to: holeId };
  }

  /**
   * Advances rigid-body hinge & screw-collision physics.
   * @param {number} dt seconds
   */
  step(dt) {
    const events = [];
    if (this.status !== 'playing') return events;

    const clampedDt = Math.min(0.033, Math.max(0, dt));
    this.elapsedSec += clampedDt;
    const subSteps = 2;
    const subDt = clampedDt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      for (const bar of this.bars) {
        if (bar.fallen) continue;

        const attached = bar.localPins.filter(
          (p) => p.holeId !== null && this.holes[p.holeId]?.screw !== null
        );

        if (attached.length >= 2) {
          bar.vx = 0;
          bar.vy = 0;
          bar.omega = 0;
          continue;
        }

        if (attached.length === 1) {
          // Real pendulum hinge physics around the remaining screw!
          const pin = attached[0];
          const anchor = this.holes[pin.holeId];
          const comOffset = -pin.lx; // distance from hinge to center of mass along bar
          const inertia = Math.max(200, bar.halfLen * bar.halfLen * 0.45);
          const torque = GRAVITY * comOffset * Math.cos(bar.angle);
          const alpha = torque / inertia;

          bar.omega = (bar.omega + alpha * subDt) * 0.965;
          const prevAngle = bar.angle;
          bar.angle += bar.omega * subDt;
          bar.x = anchor.x - Math.cos(bar.angle) * pin.lx;
          bar.y = anchor.y - Math.sin(bar.angle) * pin.lx;

          // Check collision of swinging bar against other occupied screws
          const spine = this.getBarSpine(bar);
          for (const oh of this.holes) {
            if (oh.id === anchor.id || oh.screw === null) continue;
            const cp = closestPointOnSegment(oh.x, oh.y, spine.ax, spine.ay, spine.bx, spine.by);
            if (cp.dist < bar.halfWidth + SCREW_R) {
              bar.angle = prevAngle;
              bar.x = anchor.x - Math.cos(bar.angle) * pin.lx;
              bar.y = anchor.y - Math.sin(bar.angle) * pin.lx;
              bar.omega *= -0.2;
              break;
            }
          }
          continue;
        }

        // 0 attached screws: free-falling rigid body that collides/catches on lower screws!
        bar.vy += GRAVITY * subDt;
        bar.x += bar.vx * subDt;
        bar.y += bar.vy * subDt;
        bar.angle += bar.omega * subDt;
        bar.vx *= 0.995;
        bar.omega *= 0.985;

        const spine = this.getBarSpine(bar);
        for (const oh of this.holes) {
          if (oh.screw === null) continue;
          const cp = closestPointOnSegment(oh.x, oh.y, spine.ax, spine.ay, spine.bx, spine.by);
          const minDist = bar.halfWidth + SCREW_R;
          if (cp.dist < minDist && cp.dist > 0.0001) {
            const nx = (cp.x - oh.x) / cp.dist;
            const ny = (cp.y - oh.y) / cp.dist;
            const pen = minDist - cp.dist;
            bar.x += nx * pen;
            bar.y += ny * pen;

            const vDot = bar.vx * nx + bar.vy * ny;
            if (vDot < 0) {
              bar.vx -= 1.18 * vDot * nx;
              bar.vy -= 1.18 * vDot * ny;
              const rx = cp.x - bar.x;
              const ry = cp.y - bar.y;
              bar.omega += (rx * ny - ry * nx) * 0.015;
              if (Math.abs(vDot) > 90) {
                events.push({ type: 'clink', x: oh.x, y: oh.y });
              }
            }
          }
        }

        if (bar.y - bar.halfLen > BOARD_H + 35) {
          bar.fallen = true;
          this.score += 50;
          events.push({ type: 'bar_fallen', barId: bar.id });
        }
      }
    }

    if (this.remainingBars === 0 && this.status === 'playing') {
      this.status = 'won';
      this.coins += WIN_COIN_REWARD;
      events.push({ type: 'win' });
      return events;
    }

    // Deadlock detection: if all unfallen bars have settled and 0 unblocked empty holes remain -> lost
    const allSettled = this.bars.every(
      (b) =>
        b.fallen ||
        (Math.abs(b.vx) < 12 && Math.abs(b.vy) < 12 && Math.abs(b.omega) < 0.2)
    );
    if (allSettled && !this.hasValidMove()) {
      this.stuckTimer += clampedDt;
      if (this.stuckTimer >= 0.45) {
        this.status = 'lost';
        events.push({ type: 'lose' });
      }
    } else {
      this.stuckTimer = 0;
    }

    return events;
  }

  exportSave() {
    return {
      version: 3,
      level: this.currentLevel.id,
      coins: this.coins,
      muted: this.muted,
    };
  }
}
