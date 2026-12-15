export const DEFAULT_COINS = 100;
export const WIN_COIN_REWARD = 20;
export const EXTRA_HOLE_COST = 30;
export const CLEAR_HOLD_COST = 40;
export const BASE_HOLD_HOLES = 4;
export const MAX_OPEN_TOOLBOXES = 1;

function pointToSegDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Validates and normalizes persisted save data; falls back safely on corrupt input.
 * @param {unknown} raw
 * @param {number} totalLevels
 */
export function sanitizeSave(raw, totalLevels) {
  const maxLvl = Math.max(1, totalLevels);
  const fallback = { version: 2, level: 1, coins: DEFAULT_COINS, muted: false };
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
  return { version: 2, level, coins, muted };
}

/**
 * Pure decoupled state machine for 360° 3D Cube Bolt & Nut Unscrew.
 */
export class BoltPuzzleEngine {
  /**
   * @param {Array<{id:number,plates:Array<any>,bolts:Array<any>,toolboxQueue:string[]}>} levels
   * @param {unknown} [savedState]
   */
  constructor(levels, savedState = null) {
    if (!Array.isArray(levels) || levels.length === 0) {
      throw new Error('BoltPuzzleEngine requires at least 1 level');
    }
    this.levels = levels;
    const save = sanitizeSave(savedState, levels.length);
    this.coins = save.coins;
    this.muted = save.muted;
    this.currentLevelIndex = save.level - 1;

    this.bolts = [];
    this.plates = [];
    this.openToolboxes = [];
    this.queuedColors = [];
    this.holdHoles = [];
    this.maxHoldHoles = BASE_HOLD_HOLES;
    this.extraHoleUsed = false;
    this.score = 0;
    this.status = 'playing'; // 'playing' | 'won' | 'lost'

    this.loadLevel(save.level);
  }

  get currentLevel() {
    return this.levels[this.currentLevelIndex];
  }

  get remainingBolts() {
    let n = 0;
    for (const b of this.bolts) if (!b.removed) n++;
    return n;
  }

  loadLevel(levelNum) {
    const idx = Math.max(0, Math.min(this.levels.length - 1, levelNum - 1));
    this.currentLevelIndex = idx;
    const lvl = this.currentLevel;

    this.bolts = lvl.bolts.map((b) => ({ ...b, removed: false, frozen: Boolean(b.frozen) }));
    this.plates = lvl.plates.map((p) => ({ ...p, boltIds: [...p.boltIds], dropped: false }));
    this.queuedColors = [...lvl.toolboxQueue];
    this.openToolboxes = [];
    for (let i = 0; i < MAX_OPEN_TOOLBOXES && this.queuedColors.length > 0; i++) {
      this.openToolboxes.push({ color: this.queuedColors.shift(), count: 0 });
    }
    this.holdHoles = [];
    this.maxHoldHoles = BASE_HOLD_HOLES;
    this.extraHoleUsed = false;
    this.score = 0;
    this.status = 'playing';
  }

  isBoltBlocked(boltId) {
    const bolt = this.bolts[boltId];
    if (!bolt || bolt.removed) return false;
    const owner = this.plates[bolt.plateId];
    for (const p of this.plates) {
      if (p.id === owner.id || p.face !== owner.face || p.dropped || p.layer <= owner.layer) continue;
      const d = pointToSegDist(bolt.u, bolt.v, p.u1, p.v1, p.u2, p.v2);
      if (d < p.halfWidth + 0.1) return true;
    }
    return false;
  }

  _drainHoldHoles() {
    const transfers = [];
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < this.holdHoles.length; i++) {
        const col = this.holdHoles[i];
        const boxIdx = this.openToolboxes.findIndex((bx) => bx.color === col && bx.count < 3);
        if (boxIdx !== -1) {
          this.holdHoles.splice(i, 1);
          const box = this.openToolboxes[boxIdx];
          box.count++;
          transfers.push({ color: col, boxIndex: boxIdx, boxFull: box.count === 3 });
          if (box.count === 3) {
            this.score += 50;
            if (this.queuedColors.length > 0) {
              this.openToolboxes[boxIdx] = { color: this.queuedColors.shift(), count: 0 };
            } else {
              this.openToolboxes.splice(boxIdx, 1);
            }
          }
          changed = true;
          break;
        }
      }
    }
    return transfers;
  }

  _hasAnyPlayableMatch() {
    if (this.holdHoles.length < this.maxHoldHoles) return true;
    return this.bolts.some(
      (b) =>
        !b.removed &&
        !b.frozen &&
        !this.isBoltBlocked(b.id) &&
        this.openToolboxes.some((bx) => bx.color === b.color && bx.count < 3)
    );
  }

  /**
   * Attempts to unscrew a bolt by ID.
   */
  tapBolt(boltId) {
    if (this.status !== 'playing') return { ok: false, reason: 'ended' };
    const bolt = this.bolts[boltId];
    if (!bolt || bolt.removed) return { ok: false, reason: 'removed' };
    if (bolt.frozen) return { ok: false, reason: 'frozen' };
    if (this.isBoltBlocked(boltId)) return { ok: false, reason: 'blocked' };

    bolt.removed = true;
    this.score += 15;

    // Melt any frozen bolts on the same cube face
    const meltedBoltIds = [];
    for (const ob of this.bolts) {
      if (!ob.removed && ob.frozen && ob.face === bolt.face) {
        ob.frozen = false;
        meltedBoltIds.push(ob.id);
      }
    }

    // Check if owner plate is now free
    const owner = this.plates[bolt.plateId];
    const droppedPlates = [];
    if (!owner.dropped && owner.boltIds.every((id) => this.bolts[id].removed)) {
      owner.dropped = true;
      droppedPlates.push(owner.id);
      this.score += 30;
    }

    let dest = 'hold';
    let targetBoxIndex = -1;
    let transfers = [];

    const boxIdx = this.openToolboxes.findIndex((bx) => bx.color === bolt.color && bx.count < 3);
    if (boxIdx !== -1) {
      dest = 'toolbox';
      targetBoxIndex = boxIdx;
      const box = this.openToolboxes[boxIdx];
      box.count++;
      if (box.count === 3) {
        this.score += 50;
        if (this.queuedColors.length > 0) {
          this.openToolboxes[boxIdx] = { color: this.queuedColors.shift(), count: 0 };
        } else {
          this.openToolboxes.splice(boxIdx, 1);
        }
        transfers = this._drainHoldHoles();
      }
    } else {
      this.holdHoles.push(bolt.color);
    }

    if (this.remainingBolts === 0) {
      this.status = 'won';
      this.coins += WIN_COIN_REWARD;
      return { ok: true, dest, targetBoxIndex, droppedPlates, meltedBoltIds, transfers, won: true, lost: false };
    }

    const lost = !this._hasAnyPlayableMatch();
    if (lost) {
      this.status = 'lost';
    }

    return { ok: true, dest, targetBoxIndex, droppedPlates, meltedBoltIds, transfers, won: false, lost };
  }

  addExtraHole() {
    if (this.status !== 'playing' || this.extraHoleUsed || this.coins < EXTRA_HOLE_COST) {
      return false;
    }
    this.coins -= EXTRA_HOLE_COST;
    this.maxHoldHoles += 1;
    this.extraHoleUsed = true;
    return true;
  }

  clearHold() {
    if (this.status !== 'playing' || this.holdHoles.length === 0 || this.coins < CLEAR_HOLD_COST) {
      return false;
    }
    this.coins -= CLEAR_HOLD_COST;
    let cleared = 0;
    for (let i = this.holdHoles.length - 1; i >= 0 && cleared < 2; i--) {
      const col = this.holdHoles[i];
      const open = this.openToolboxes.find((bx) => bx.color === col && bx.count < 3);
      if (open) {
        open.count++;
        this.holdHoles.splice(i, 1);
        cleared++;
      } else {
        this.holdHoles.splice(i, 1);
        cleared++;
        const qIdx = this.queuedColors.indexOf(col);
        if (qIdx !== -1) {
          this.openToolboxes.push({ color: this.queuedColors.splice(qIdx, 1)[0], count: 1 });
        }
      }
    }
    while (this.openToolboxes.length > MAX_OPEN_TOOLBOXES) {
      const extra = this.openToolboxes.pop();
      if (extra) this.queuedColors.unshift(extra.color);
    }
    this._drainHoldHoles();
    return true;
  }

  exportSave() {
    return {
      version: 2,
      level: this.currentLevel.id,
      coins: this.coins,
      muted: this.muted,
    };
  }
}
