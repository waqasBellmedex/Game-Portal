export const DEFAULT_COINS = 200;
export const WIN_REWARD_FIRST = 20;
export const WIN_REWARD_REPLAY = 5;
export const HINT_COST = 25;
export const SKIP_COST = 50;

/**
 * Validates and normalizes persisted save data; falls back safely on corrupt input.
 * @param {unknown} raw
 * @param {number} totalLevels
 */
export function sanitizeSave(raw, totalLevels) {
  const maxLvl = Math.max(1, totalLevels);
  const fallback = {
    version: 1,
    coins: DEFAULT_COINS,
    highestUnlockedLevel: 1,
    currentLevel: 1,
    completedLevels: [],
    muted: false,
    theme: 'light',
  };
  if (!raw || typeof raw !== 'object') return fallback;

  const obj = /** @type {Record<string, unknown>} */ (raw);
  const coins =
    typeof obj.coins === 'number' && Number.isFinite(obj.coins) && obj.coins >= 0
      ? Math.floor(obj.coins)
      : fallback.coins;
  const highestUnlockedLevel =
    typeof obj.highestUnlockedLevel === 'number' &&
    Number.isInteger(obj.highestUnlockedLevel) &&
    obj.highestUnlockedLevel >= 1
      ? Math.min(maxLvl, obj.highestUnlockedLevel)
      : 1;
  const currentLevel =
    typeof obj.currentLevel === 'number' &&
    Number.isInteger(obj.currentLevel) &&
    obj.currentLevel >= 1
      ? Math.min(highestUnlockedLevel, obj.currentLevel)
      : highestUnlockedLevel;
  const completedLevels = Array.isArray(obj.completedLevels)
    ? [...new Set(obj.completedLevels.filter((n) => Number.isInteger(n) && n >= 1 && n <= maxLvl))]
    : [];
  const muted = typeof obj.muted === 'boolean' ? obj.muted : false;
  const theme = obj.theme === 'dark' ? 'dark' : 'light';

  return {
    version: 1,
    coins,
    highestUnlockedLevel,
    currentLevel,
    completedLevels,
    muted,
    theme,
  };
}

/**
 * Pure decoupled state machine for One-Line Draw (Eulerian path puzzle).
 * Contains zero DOM, Canvas, or browser API dependencies.
 */
export class OneLineEngine {
  /**
   * @param {Array<{id:number,name:string,vertices:number[][],edges:number[][],solutionPath:number[]}>} levels
   * @param {unknown} [savedState]
   */
  constructor(levels, savedState = null) {
    if (!Array.isArray(levels) || levels.length === 0) {
      throw new Error('OneLineEngine requires at least 1 level');
    }
    this.levels = levels;
    const save = sanitizeSave(savedState, levels.length);
    this.coins = save.coins;
    this.highestUnlockedLevel = save.highestUnlockedLevel;
    this.completedLevels = new Set(save.completedLevels);
    this.muted = save.muted;
    this.theme = save.theme;

    this.currentLevelIndex = save.currentLevel - 1;
    this.activeVertex = null;
    this.path = [];
    this.visitedEdges = new Set();
    this.isWon = false;
    this.isDeadEnd = false;
    this.hintActive = false;
    this.lastEarnedCoins = 0;

    this._buildEdgeLookup();
  }

  get currentLevel() {
    return this.levels[this.currentLevelIndex];
  }

  get progressRatio() {
    const total = this.currentLevel.edges.length;
    return total > 0 ? this.visitedEdges.size / total : 0;
  }

  _buildEdgeLookup() {
    this._edgeMap = new Map();
    const { edges } = this.currentLevel;
    for (let i = 0; i < edges.length; i++) {
      const [a, b] = edges[i];
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      this._edgeMap.set(key, i);
    }
  }

  /**
   * @param {number} a
   * @param {number} b
   * @returns {number} edge index or -1
   */
  findEdgeIndex(a, b) {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    const idx = this._edgeMap.get(key);
    return idx === undefined ? -1 : idx;
  }

  /**
   * @param {number} levelNumber 1-based level id
   */
  loadLevel(levelNumber) {
    if (!Number.isInteger(levelNumber) || levelNumber < 1 || levelNumber > this.levels.length) {
      return false;
    }
    if (levelNumber > this.highestUnlockedLevel) {
      return false;
    }
    this.currentLevelIndex = levelNumber - 1;
    this.isWon = false;
    this.hintActive = false;
    this.lastEarnedCoins = 0;
    this._buildEdgeLookup();
    this.resetStroke();
    return true;
  }

  resetStroke() {
    if (this.isWon) return;
    this.activeVertex = null;
    this.path = [];
    this.visitedEdges.clear();
    this.isDeadEnd = false;
  }

  /**
   * @param {number} vertexIndex
   * @returns {boolean}
   */
  startStroke(vertexIndex) {
    if (this.isWon) return false;
    if (vertexIndex < 0 || vertexIndex >= this.currentLevel.vertices.length) return false;
    this.activeVertex = vertexIndex;
    this.path = [vertexIndex];
    this.visitedEdges.clear();
    this.isDeadEnd = false;
    return true;
  }

  /**
   * Returns unvisited neighbor vertex indices from `vertexIndex`.
   * @param {number} vertexIndex
   * @returns {number[]}
   */
  getAvailableNeighbors(vertexIndex) {
    const out = [];
    const { edges } = this.currentLevel;
    for (let i = 0; i < edges.length; i++) {
      if (this.visitedEdges.has(i)) continue;
      const [a, b] = edges[i];
      if (a === vertexIndex) out.push(b);
      else if (b === vertexIndex) out.push(a);
    }
    return out;
  }

  /**
   * Attempts to advance the continuous stroke from `activeVertex` to `targetVertex`.
   * @param {number} targetVertex
   * @returns {{ moved: boolean, won: boolean, deadEnd: boolean, edgeIndex: number }}
   */
  stepToVertex(targetVertex) {
    if (this.isWon || this.activeVertex === null || targetVertex === this.activeVertex) {
      return { moved: false, won: false, deadEnd: this.isDeadEnd, edgeIndex: -1 };
    }
    const edgeIdx = this.findEdgeIndex(this.activeVertex, targetVertex);
    if (edgeIdx === -1 || this.visitedEdges.has(edgeIdx)) {
      return { moved: false, won: false, deadEnd: this.isDeadEnd, edgeIndex: -1 };
    }

    this.visitedEdges.add(edgeIdx);
    this.path.push(targetVertex);
    this.activeVertex = targetVertex;

    if (this.visitedEdges.size === this.currentLevel.edges.length) {
      this.isWon = true;
      this.isDeadEnd = false;
      const lvlId = this.currentLevel.id;
      const isFirst = !this.completedLevels.has(lvlId);
      const reward = isFirst ? WIN_REWARD_FIRST : WIN_REWARD_REPLAY;
      this.completedLevels.add(lvlId);
      this.coins += reward;
      this.lastEarnedCoins = reward;
      if (lvlId >= this.highestUnlockedLevel && lvlId < this.levels.length) {
        this.highestUnlockedLevel = lvlId + 1;
      }
      return { moved: true, won: true, deadEnd: false, edgeIndex: edgeIdx };
    }

    const deadEnd = this.getAvailableNeighbors(this.activeVertex).length === 0;
    this.isDeadEnd = deadEnd;
    return { moved: true, won: false, deadEnd, edgeIndex: edgeIdx };
  }

  /**
   * @returns {{ ok: boolean, vertices: number[] | null }}
   */
  useHint() {
    if (this.isWon) return { ok: false, vertices: null };
    if (this.hintActive) {
      return { ok: true, vertices: this.currentLevel.solutionPath.slice(0, 4) };
    }
    if (this.coins < HINT_COST) return { ok: false, vertices: null };
    this.coins -= HINT_COST;
    this.hintActive = true;
    return { ok: true, vertices: this.currentLevel.solutionPath.slice(0, 4) };
  }

  /**
   * @returns {boolean}
   */
  skipLevel() {
    if (this.isWon) return false;
    if (this.currentLevelIndex >= this.levels.length - 1) return false;
    if (this.coins < SKIP_COST) return false;
    this.coins -= SKIP_COST;
    const nextLvl = this.currentLevel.id + 1;
    if (nextLvl > this.highestUnlockedLevel) {
      this.highestUnlockedLevel = nextLvl;
    }
    return this.loadLevel(nextLvl);
  }

  advanceAfterWin() {
    const nextLvl = Math.min(this.levels.length, this.currentLevel.id + 1);
    if (this.currentLevel.id === this.levels.length) {
      // Loop back to Level 1 on final victory or allow replay
      this.isWon = false;
      return this.loadLevel(1);
    }
    this.isWon = false;
    return this.loadLevel(nextLvl);
  }

  exportSave() {
    return {
      version: 1,
      coins: this.coins,
      highestUnlockedLevel: this.highestUnlockedLevel,
      currentLevel: this.currentLevel.id,
      completedLevels: [...this.completedLevels],
      muted: this.muted,
      theme: this.theme,
    };
  }
}
