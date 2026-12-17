export const COSTS = { undo: 5, hint: 20 };
export const START_COINS = 100;
export const STAR_COINS = { 1: 10, 2: 20, 3: 30 };
export const PAR_BONUS_COINS = 15;

/** @param {number} a @param {number} b */
export function normEdge(a, b) {
  return a < b ? [a, b] : [b, a];
}

/**
 * Removes zero-length edges and duplicates; returns sorted canonical edge list.
 * @param {Array<[number, number]>} edges
 */
export function dedupeEdges(edges) {
  const seen = new Map();
  for (const [a, b] of edges) {
    if (a === b) continue;
    const e = normEdge(a, b);
    seen.set(`${e[0]}-${e[1]}`, e);
  }
  return [...seen.values()].sort((x, y) => x[0] - y[0] || x[1] - y[1]);
}

export function sameEdgeSets(e1, e2) {
  const a = dedupeEdges(e1);
  const b = dedupeEdges(e2);
  if (a.length !== b.length) return false;
  return a.every((e, i) => e[0] === b[i][0] && e[1] === b[i][1]);
}

export function vertexSet(edges) {
  const s = new Set();
  for (const [a, b] of edges) {
    s.add(a);
    s.add(b);
  }
  return s;
}

function strictlyOnSegment(a, b, p, grid) {
  const ax = a % grid;
  const ay = Math.floor(a / grid);
  const bx = b % grid;
  const by = Math.floor(b / grid);
  const px = p % grid;
  const py = Math.floor(p / grid);
  const cross = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
  if (cross !== 0) return false;
  const dot = (px - ax) * (bx - ax) + (py - ay) * (by - ay);
  const len2 = (bx - ax) ** 2 + (by - ay) ** 2;
  return dot > 0 && dot < len2;
}

function pegOk(p, ctx) {
  return Number.isInteger(p) && p >= 0 && p < ctx.grid * ctx.grid && !ctx.blocked.has(p);
}

/**
 * Pure move application. Never mutates `bands`.
 * Moves: { type: 'split', band, a, b, peg } | { type: 'move', band, from, to }
 * @returns {{ok: boolean, reason?: string, bands?: Array<{color: string, edges: Array<[number, number]>}>}}
 */
export function applyMoveToBands(bands, move, ctx) {
  const band = bands[move.band];
  if (!band) return { ok: false, reason: 'bad_band' };

  if (move.type === 'split') {
    const [a, b] = normEdge(move.a, move.b);
    if (!band.edges.some((e) => e[0] === a && e[1] === b)) return { ok: false, reason: 'no_edge' };
    if (!Number.isInteger(move.peg) || move.peg < 0 || move.peg >= ctx.grid * ctx.grid) {
      return { ok: false, reason: 'bad_peg' };
    }
    if (ctx.blocked.has(move.peg)) return { ok: false, reason: 'blocked' };
    if (move.peg === a || move.peg === b) return { ok: false, reason: 'same_peg' };
    if (strictlyOnSegment(a, b, move.peg, ctx.grid)) return { ok: false, reason: 'collinear' };
    const edges = dedupeEdges([
      ...band.edges.filter((e) => !(e[0] === a && e[1] === b)),
      [a, move.peg],
      [move.peg, b],
    ]);
    return { ok: true, bands: bands.map((bd, i) => (i === move.band ? { ...bd, edges } : bd)) };
  }

  if (move.type === 'move') {
    if (!vertexSet(band.edges).has(move.from)) return { ok: false, reason: 'no_vertex' };
    if (band.anchors && band.anchors.includes(move.from)) return { ok: false, reason: 'anchor' };
    if (!Number.isInteger(move.to) || move.to < 0 || move.to >= ctx.grid * ctx.grid) {
      return { ok: false, reason: 'bad_peg' };
    }
    if (ctx.blocked.has(move.to)) return { ok: false, reason: 'blocked' };
    if (move.to === move.from) return { ok: false, reason: 'same_peg' };
    const edges = dedupeEdges(
      band.edges.map(([x, y]) => [x === move.from ? move.to : x, y === move.from ? move.to : y])
    );
    if (edges.length === 0) return { ok: false, reason: 'degenerate' };
    if (sameEdgeSets(edges, band.edges)) return { ok: false, reason: 'noop' };
    return { ok: true, bands: bands.map((bd, i) => (i === move.band ? { ...bd, edges } : bd)) };
  }

  return { ok: false, reason: 'bad_move' };
}

export function listLegalMoves(bands, ctx) {
  const out = [];
  const total = ctx.grid * ctx.grid;
  bands.forEach((band, bi) => {
    for (const [a, b] of band.edges) {
      for (let p = 0; p < total; p++) {
        const m = { type: 'split', band: bi, a, b, peg: p };
        if (applyMoveToBands(bands, m, ctx).ok) out.push(m);
      }
    }
    for (const v of vertexSet(band.edges)) {
      for (let p = 0; p < total; p++) {
        const m = { type: 'move', band: bi, from: v, to: p };
        if (applyMoveToBands(bands, m, ctx).ok) out.push(m);
      }
    }
  });
  return out;
}

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

/**
 * Splits every segment into elementary lattice unit steps so collinear splits
 * (e.g. [2,6]+[6,14] vs [2,14]) compare geometrically equal.
 * @param {Array<[number, number]>} edges
 * @param {number} grid
 */
export function atomicEdges(edges, grid) {
  const out = [];
  for (const [a, b] of dedupeEdges(edges)) {
    const ax = a % grid;
    const ay = Math.floor(a / grid);
    const bx = b % grid;
    const by = Math.floor(b / grid);
    const dx = bx - ax;
    const dy = by - ay;
    const g = gcd(dx, dy);
    const sx = dx / g;
    const sy = dy / g;
    for (let k = 0; k < g; k++) {
      const u = (ay + k * sy) * grid + (ax + k * sx);
      const v = (ay + (k + 1) * sy) * grid + (ax + (k + 1) * sx);
      out.push([u, v]);
    }
  }
  return dedupeEdges(out);
}

export function bandsMatchGoal(bands, level) {
  return level.bands.every(
    (lb, i) => bands[i] && sameEdgeSets(atomicEdges(bands[i].edges, level.grid), atomicEdges(lb.goal, level.grid))
  );
}

function movesEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Validates and normalizes persisted data; falls back safely on corrupt input.
 * @param {unknown} raw
 * @param {number} totalLevels
 */
export function sanitizeSave(raw, totalLevels) {
  const maxLvl = Math.max(1, totalLevels);
  const fallback = {
    version: 1,
    level: 1,
    maxUnlockedLevel: 1,
    coins: START_COINS,
    stars: {},
    muted: false,
  };
  if (!raw || typeof raw !== 'object') return fallback;
  const o = /** @type {Record<string, unknown>} */ (raw);
  const int = (v, min, max, def) =>
    typeof v === 'number' && Number.isInteger(v) && v >= min ? Math.min(max, v) : def;
  const level = int(o.level, 1, maxLvl, 1);
  const maxUnlockedLevel = Math.max(level, int(o.maxUnlockedLevel, 1, maxLvl, level));
  const coins =
    typeof o.coins === 'number' && Number.isFinite(o.coins) && o.coins >= 0
      ? Math.floor(o.coins)
      : START_COINS;
  const muted = typeof o.muted === 'boolean' ? o.muted : false;
  /** @type {Record<string, number>} */
  const stars = {};
  if (o.stars && typeof o.stars === 'object') {
    for (const [k, v] of Object.entries(/** @type {Record<string, unknown>} */ (o.stars))) {
      const n = Number(k);
      if (Number.isInteger(n) && n >= 1 && n <= maxLvl && typeof v === 'number' && v >= 1 && v <= 3) {
        stars[String(n)] = Math.floor(v);
      }
    }
  }
  return { version: 1, level, maxUnlockedLevel, coins, stars, muted };
}

/**
 * Pure, DOM-free game state for Tactile Studio Pegboard.
 */
export class PegEngine {
  /**
   * @param {Array<any>} levels
   * @param {unknown} [savedState]
   */
  constructor(levels, savedState = null) {
    if (!Array.isArray(levels) || levels.length === 0) {
      throw new Error('PegEngine requires at least 1 level');
    }
    this.levels = levels;
    const save = sanitizeSave(savedState, levels.length);
    this.coins = save.coins;
    this.stars = { ...save.stars };
    this.maxUnlockedLevel = save.maxUnlockedLevel;
    this.muted = save.muted;
    this.lastResult = null;
    this.loadLevel(save.level);
  }

  get level() {
    return this.levels[this.levelIndex];
  }

  get ctx() {
    return { grid: this.level.grid, blocked: this.blocked };
  }

  get starsNow() {
    const f = this.timeLeft / this.level.timeLimit;
    return f >= 0.5 ? 3 : f >= 0.2 ? 2 : 1;
  }

  loadLevel(id) {
    const idx = Math.max(0, Math.min(this.levels.length - 1, Math.floor(id) - 1));
    this.levelIndex = idx;
    const lvl = this.level;
    this.blocked = new Set(lvl.blocked || []);
    this.bands = lvl.bands.map((b) => {
      const startEdges = dedupeEdges(b.start);
      const anchors = Array.isArray(b.anchors) ? [...b.anchors] : [...vertexSet(startEdges)];
      return { color: b.color, edges: startEdges, anchors };
    });
    this.history = [];
    this.moveLog = [];
    this.timeLeft = lvl.timeLimit;
    this.status = 'playing';
    this.loseReason = null;
    this.lastResult = null;
  }

  restart() {
    this.loadLevel(this.level.id);
  }

  tick(dt) {
    if (this.status !== 'playing') return;
    this.timeLeft -= Math.min(0.25, Math.max(0, dt));
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.status = 'lost';
      this.loseReason = 'time_up';
    }
  }

  get moves() {
    return this.moveLog.length;
  }

  /** @returns {{ok: boolean, reason?: string, won?: boolean}} */
  applyMove(move) {
    if (this.status !== 'playing') return { ok: false, reason: 'not_playing' };
    const norm =
      move.type === 'split'
        ? { type: 'split', band: move.band, a: Math.min(move.a, move.b), b: Math.max(move.a, move.b), peg: move.peg }
        : { type: 'move', band: move.band, from: move.from, to: move.to };
    const res = applyMoveToBands(this.bands, norm, this.ctx);
    if (!res.ok) return { ok: false, reason: res.reason };
    this.history.push(this.bands);
    this.moveLog.push(norm);
    this.bands = res.bands;
    if (bandsMatchGoal(this.bands, this.level)) {
      this._win();
      return { ok: true, won: true };
    }
    return { ok: true, won: false };
  }

  _win() {
    this.status = 'won';
    const stars = this.starsNow;
    const parBonus = this.moves <= this.level.parMoves;
    const gained = STAR_COINS[stars] + (parBonus ? PAR_BONUS_COINS : 0);
    this.coins += gained;
    const key = String(this.level.id);
    this.stars[key] = Math.max(this.stars[key] || 0, stars);
    this.maxUnlockedLevel = Math.max(
      this.maxUnlockedLevel,
      Math.min(this.levels.length, this.level.id + 1)
    );
    this.lastResult = { stars, coinsGained: gained, parBonus, moves: this.moves };
  }

  canUndo() {
    return this.status === 'playing' && this.history.length > 0 && this.coins >= COSTS.undo;
  }

  undo() {
    if (!this.canUndo()) return false;
    this.coins -= COSTS.undo;
    this.bands = this.history.pop();
    this.moveLog.pop();
    return true;
  }

  canHint() {
    return this.status === 'playing' && this.coins >= COSTS.hint;
  }

  /** Charges coins only when a hint move is actually found. */
  hint() {
    if (!this.canHint()) return null;
    const m = this._findHint();
    if (!m) return null;
    this.coins -= COSTS.hint;
    return m;
  }

  _findHint() {
    const sol = this.level.solution || [];
    const onPath = this.moveLog.every((m, i) => sol[i] && movesEqual(m, sol[i]));
    if (onPath && sol[this.moveLog.length]) return sol[this.moveLog.length];
    const ctx = this.ctx;
    const first = listLegalMoves(this.bands, ctx);
    for (const m of first) {
      const r = applyMoveToBands(this.bands, m, ctx);
      if (r.ok && bandsMatchGoal(r.bands, this.level)) return m;
    }
    for (const m1 of first) {
      const r1 = applyMoveToBands(this.bands, m1, ctx);
      if (!r1.ok) continue;
      for (const m2 of listLegalMoves(r1.bands, ctx)) {
        const r2 = applyMoveToBands(r1.bands, m2, ctx);
        if (r2.ok && bandsMatchGoal(r2.bands, this.level)) return m1;
      }
    }
    return null;
  }

  exportSave() {
    return {
      version: 1,
      level: this.level.id,
      maxUnlockedLevel: this.maxUnlockedLevel,
      coins: this.coins,
      stars: { ...this.stars },
      muted: this.muted,
    };
  }
}
