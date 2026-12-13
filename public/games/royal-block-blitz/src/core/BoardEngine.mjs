/**
 * Pure 8x8 Board Engine: Placement, Line Clears, A/K/Q Goal Collection,
 * 3x3 Candy-Crush Bomb Blasts, Combo Charge, & Game-Over Detection.
 */
import { BOARD_SIZE, BOMB_SHAPE, SYMBOLS, createPieceFromShape, pickWeightedShape } from "./Shapes.mjs";
import { buildStarterBoard, getLevelDef } from "./Levels.mjs";

export class BoardEngine {
  constructor({ rng = Math.random } = {}) {
    this.rng = rng;
    this.level = 1;
    this.score = 0;
    this.bestScore = 0;
    this.combo = 0;
    this.bombCharges = 1;
    this.bombChargeProgress = 0;
    this.grid = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(null));
    this.goals = { A: 8, K: 8, Q: 8 };
    this.initialGoals = { A: 8, K: 8, Q: 8 };
    this.tray = [null, null, null];
    this.status = "playing"; // "playing" | "victory" | "gameover"
  }

  startLevel(levelNum = 1, keepScore = false) {
    const def = getLevelDef(levelNum);
    this.level = def.level;
    if (!keepScore) this.score = 0;
    this.combo = 0;
    this.bombCharges = 0;
    this.bombChargeProgress = 0;
    this.goals = { ...def.goals };
    this.initialGoals = { ...def.goals };
    this.grid = buildStarterBoard(def.pattern);
    this.status = "playing";
    this.refillTray();
    this._updateStatus();
    return def;
  }

  refillTray() {
    // Rarely (15% of tray refills), embed ONE Bomb tile inside one multi-cell tray piece
    const bombSlot = this.rng() < 0.15 ? Math.floor(this.rng() * 3) : -1;
    for (let i = 0; i < 3; i++) {
      let shape = pickWeightedShape(this.rng);
      if (i === bombSlot && shape.cells.length < 2) {
        shape = pickWeightedShape(this.rng);
      }
      this.tray[i] = createPieceFromShape(shape, {
        goalsLeft: this.goals,
        rng: this.rng,
        embedBomb: i === bombSlot,
      });
    }

    // Best-practice Block Puzzle fairness: if none of the 3 freshly spawned pieces fit,
    // swap slot 0 to a smaller shape that fits on the current board (if any space exists).
    if (!this.hasAnyValidMove()) {
      for (const fallback of [
        { id: "h2", cells: [[0, 0], [0, 1]] },
        { id: "v2", cells: [[0, 0], [1, 0]] },
        { id: "dot1", cells: [[0, 0]] },
      ]) {
        const candidate = createPieceFromShape(fallback, {
          goalsLeft: this.goals,
          rng: this.rng,
        });
        let fits = false;
        for (let r = 0; r < BOARD_SIZE && !fits; r++) {
          for (let c = 0; c < BOARD_SIZE && !fits; c++) {
            if (this.canPlacePiece(candidate, r, c)) fits = true;
          }
        }
        if (fits) {
          this.tray[0] = candidate;
          break;
        }
      }
    }
  }

  canPlacePiece(piece, baseR, baseC) {
    if (!piece) return false;
    if (piece.isBomb) {
      return baseR >= 0 && baseR < BOARD_SIZE && baseC >= 0 && baseC < BOARD_SIZE;
    }
    for (const t of piece.tiles) {
      const r = baseR + t.r;
      const c = baseC + t.c;
      if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) return false;
      if (this.grid[r][c] !== null) return false;
    }
    return true;
  }

  /**
   * Returns which rows/cols WOULD clear if `piece` were placed at `(baseR, baseC)` (for live preview).
   */
  previewClears(piece, baseR, baseC) {
    if (!this.canPlacePiece(piece, baseR, baseC) || piece.isBomb) {
      return { rows: [], cols: [] };
    }
    const temp = this.grid.map((row) => row.slice());
    for (const t of piece.tiles) {
      temp[baseR + t.r][baseC + t.c] = { color: t.color, symbol: t.symbol };
    }
    const rows = [];
    const cols = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      if (temp[r].every((cell) => cell !== null)) rows.push(r);
    }
    for (let c = 0; c < BOARD_SIZE; c++) {
      let full = true;
      for (let r = 0; r < BOARD_SIZE; r++) {
        if (temp[r][c] === null) { full = false; break; }
      }
      if (full) cols.push(c);
    }
    return { rows, cols };
  }

  /**
   * Places a tray piece (at index `trayIndex`) or a free Bomb power-up (`trayIndex === -1`).
   */
  placePiece(trayIndex, baseR, baseC) {
    if (this.status !== "playing") return { ok: false, reason: "not_playing" };

    const isPowerBomb = trayIndex === -1;
    let piece = null;
    if (isPowerBomb) {
      if (this.bombCharges <= 0) return { ok: false, reason: "no_bomb" };
      piece = createPieceFromShape(BOMB_SHAPE, { rng: this.rng, forceBomb: true });
    } else {
      piece = this.tray[trayIndex];
      if (!piece) return { ok: false, reason: "empty_slot" };
    }

    if (!this.canPlacePiece(piece, baseR, baseC)) {
      return { ok: false, reason: "invalid_cell" };
    }

    if (isPowerBomb) {
      this.bombCharges--;
    } else {
      this.tray[trayIndex] = null;
    }

    const clearedCells = [];
    const collected = { A: 0, K: 0, Q: 0 };
    const blastOrigins = [];
    let clearedRows = [];
    let clearedCols = [];

    if (piece.isBomb) {
      this._detonate3x3(baseR, baseC, clearedCells, collected, blastOrigins);
    } else {
      for (const t of piece.tiles) {
        this.grid[baseR + t.r][baseC + t.c] = {
          color: t.color,
          symbol: t.symbol,
          isBombTile: Boolean(t.isBombTile),
        };
      }
      this.score += piece.tiles.length * 10;

      // Detect completed rows & columns
      for (let r = 0; r < BOARD_SIZE; r++) {
        if (this.grid[r].every((c) => c !== null)) clearedRows.push(r);
      }
      for (let c = 0; c < BOARD_SIZE; c++) {
        let full = true;
        for (let r = 0; r < BOARD_SIZE; r++) {
          if (this.grid[r][c] === null) { full = false; break; }
        }
        if (full) clearedCols.push(c);
      }

      const toClear = new Set();
      for (const r of clearedRows) {
        for (let c = 0; c < BOARD_SIZE; c++) toClear.add(`${r},${c}`);
      }
      for (const c of clearedCols) {
        for (let r = 0; r < BOARD_SIZE; r++) toClear.add(`${r},${c}`);
      }

      const chainBombs = [];
      for (const key of toClear) {
        const [r, c] = key.split(",").map(Number);
        const cell = this.grid[r][c];
        if (!cell) continue;
        if (cell.isBombTile) chainBombs.push([r, c]);
        this._collectCell(r, c, cell, clearedCells, collected);
        this.grid[r][c] = null;
      }

      // Trigger any Board Bombs caught in cleared lines!
      for (const [br, bc] of chainBombs) {
        this._detonate3x3(br, bc, clearedCells, collected, blastOrigins);
      }
    }

    const totalLines = clearedRows.length + clearedCols.length;
    if (totalLines > 0 || blastOrigins.length > 0) {
      this.combo++;
      const mult = Math.min(4, this.combo);
      this.score += (totalLines * 100 + clearedCells.length * 15) * mult;
    } else {
      this.combo = 0;
    }

    if (this.score > this.bestScore) this.bestScore = this.score;

    // Refill tray when all 3 slots used
    if (!isPowerBomb && this.tray.every((p) => p === null)) {
      this.refillTray();
    }

    this._updateStatus();

    return {
      ok: true,
      clearedRows,
      clearedCols,
      clearedCells,
      blastOrigins,
      collected,
      combo: this.combo,
      status: this.status,
    };
  }

  _collectCell(r, c, cell, clearedCells, collected) {
    clearedCells.push({ r, c, color: cell.color, symbol: cell.symbol });
    if (cell.symbol && SYMBOLS.includes(cell.symbol)) {
      collected[cell.symbol] = (collected[cell.symbol] || 0) + 1;
      if (this.goals[cell.symbol] > 0) {
        this.goals[cell.symbol] = Math.max(0, this.goals[cell.symbol] - 1);
      }
    }
  }

  _detonate3x3(centerR, centerC, clearedCells, collected, blastOrigins) {
    blastOrigins.push({ r: centerR, c: centerC });
    const nested = [];
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const r = centerR + dr;
        const c = centerC + dc;
        if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) continue;
        const cell = this.grid[r][c];
        if (!cell) continue;
        this.grid[r][c] = null;
        this._collectCell(r, c, cell, clearedCells, collected);
        if (cell.isBombTile && (dr !== 0 || dc !== 0)) {
          nested.push([r, c]);
        }
      }
    }
    for (const [nr, nc] of nested) {
      this._detonate3x3(nr, nc, clearedCells, collected, blastOrigins);
    }
  }

  hasAnyValidMove() {
    for (const piece of this.tray) {
      if (!piece) continue;
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          if (this.canPlacePiece(piece, r, c)) return true;
        }
      }
    }
    return false;
  }

  _updateStatus() {
    if (this.goals.A <= 0 && this.goals.K <= 0 && this.goals.Q <= 0) {
      this.status = "victory";
      return;
    }
    if (!this.hasAnyValidMove()) {
      this.status = "gameover";
      return;
    }
    this.status = "playing";
  }
}
