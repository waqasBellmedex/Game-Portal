import { BoardEngine } from "../core/BoardEngine.mjs";
import { BOARD_SIZE } from "../core/Shapes.mjs";
import { drawBeveledTile } from "./TileRenderer.js";
import { SoundFx } from "./SoundFx.js";
import { PortalBridge } from "./PortalBridge.js";

const SAVE_KEY = "ROYAL_BLOCK_BLITZ_V1";

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { level: 1, bestScore: 0, muted: false };
    const parsed = JSON.parse(raw);
    return {
      level: Math.max(1, Number(parsed.level) || 1),
      bestScore: Math.max(0, Number(parsed.bestScore) || 0),
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { level: 1, bestScore: 0, muted: false };
  }
}

function saveState(data) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

function boot() {
  const save = loadSave();
  const engine = new BoardEngine();
  engine.bestScore = save.bestScore;
  engine.startLevel(save.level);

  const sfx = new SoundFx();
  sfx.muted = save.muted;
  const portal = new PortalBridge("royal-block-blitz");

  const boardCanvas = document.getElementById("board-canvas");
  const boardCtx = boardCanvas.getContext("2d");
  const trayCanvases = [0, 1, 2].map((i) => document.getElementById(`tray-${i}`));
  const bombSlot = document.getElementById("btn-bomb-power");
  const bombCanvas = document.getElementById("bomb-canvas");
  const dragLayer = document.getElementById("drag-canvas");
  const dragCtx = dragLayer.getContext("2d");

  const goalEls = {
    A: document.getElementById("goal-A"),
    K: document.getElementById("goal-K"),
    Q: document.getElementById("goal-Q"),
  };
  const levelEl = document.getElementById("hud-level");
  const scoreEl = document.getElementById("hud-score");
  const bombCountEl = document.getElementById("bomb-count");
  const bombFillEl = document.getElementById("bomb-charge-fill");
  const muteBtn = document.getElementById("btn-mute");
  const restartBtn = document.getElementById("btn-restart");

  const overlay = document.getElementById("end-overlay");
  const overlayTitle = document.getElementById("ov-title");
  const overlaySub = document.getElementById("ov-sub");
  const overlayBtn = document.getElementById("ov-btn");

  const particles = [];
  const beams = [];
  let boardMetric = { size: 320, cellSize: 40, dpr: 1 };
  let dragState = null; // { trayIndex, piece, clientX, clientY, isTouch, hoverR, hoverC }

  function syncHud() {
    goalEls.A.textContent = `${engine.goals.A}`;
    goalEls.K.textContent = `${engine.goals.K}`;
    goalEls.Q.textContent = `${engine.goals.Q}`;
    levelEl.textContent = `LEVEL ${engine.level}`;
    scoreEl.textContent = `${engine.score}`;
    bombCountEl.textContent = `${engine.bombCharges}`;
    bombFillEl.style.width = `${Math.round((engine.bombChargeProgress / 3) * 100)}%`;
    bombSlot.classList.toggle("is-empty", engine.bombCharges <= 0);
    muteBtn.textContent = sfx.muted ? "🔇" : "🔊";

    save.level = engine.level;
    save.bestScore = Math.max(save.bestScore, engine.bestScore);
    save.muted = sfx.muted;
    saveState(save);
  }

  function resizeCanvases() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const wrap = boardCanvas.parentElement;
    const rect = wrap.getBoundingClientRect();
    const side = Math.max(200, Math.floor(Math.min(rect.width, rect.height)));
    boardCanvas.width = side * dpr;
    boardCanvas.height = side * dpr;
    boardCanvas.style.width = `${side}px`;
    boardCanvas.style.height = `${side}px`;
    boardMetric = { size: side, cellSize: side / BOARD_SIZE, dpr };

    const stage = document.getElementById("portrait-stage").getBoundingClientRect();
    dragLayer.width = stage.width * dpr;
    dragLayer.height = stage.height * dpr;

    for (const tc of trayCanvases) {
      const r = tc.parentElement.getBoundingClientRect();
      const s = Math.max(64, Math.floor(Math.min(r.width - 8, r.height - 8)));
      tc.width = s * dpr;
      tc.height = s * dpr;
      tc.style.width = `${s}px`;
      tc.style.height = `${s}px`;
    }

    const br = bombCanvas.parentElement.getBoundingClientRect();
    const bs = Math.max(44, Math.floor(Math.min(br.width - 6, br.height - 14)));
    bombCanvas.width = bs * dpr;
    bombCanvas.height = bs * dpr;
    bombCanvas.style.width = `${bs}px`;
    bombCanvas.style.height = `${bs}px`;
  }

  function spawnBlastVfx(res) {
    const cs = boardMetric.cellSize;
    for (const r of res.clearedRows) {
      beams.push({ type: "row", idx: r, timer: 0.36, maxLife: 0.36 });
    }
    for (const c of res.clearedCols) {
      beams.push({ type: "col", idx: c, timer: 0.36, maxLife: 0.36 });
    }
    for (const cell of res.clearedCells) {
      const cx = (cell.c + 0.5) * cs;
      const cy = (cell.r + 0.5) * cs;
      const col = cell.color === "emerald" ? "#34d399" : cell.color === "crimson" ? "#fb7185" : "#fde047";
      for (let i = 0; i < 6; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 60 + Math.random() * 140;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 40,
          size: 3 + Math.random() * 4,
          color: col,
          life: 0.45,
          maxLife: 0.45,
        });
      }
    }
    for (const b of res.blastOrigins) {
      const cx = (b.c + 0.5) * cs;
      const cy = (b.r + 0.5) * cs;
      for (let i = 0; i < 20; i++) {
        const ang = (i / 20) * Math.PI * 2;
        const spd = 90 + Math.random() * 170;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          size: 5 + Math.random() * 5,
          color: i % 2 === 0 ? "#fbbf24" : "#f43f5e",
          life: 0.55,
          maxLife: 0.55,
        });
      }
    }
  }

  function screenToBoardCell(clientX, clientY, piece, isTouch) {
    const rect = boardCanvas.getBoundingClientRect();
    const cs = rect.width / BOARD_SIZE;
    const liftY = isTouch ? cs * 1.45 : 0;
    const px = clientX - rect.left;
    const py = clientY - liftY - rect.top;

    // Snap piece center to grid
    const originX = px - (piece.width * cs) * 0.5 + cs * 0.5;
    const originY = py - (piece.height * cs) * 0.5 + cs * 0.5;
    const c = Math.round(originX / cs);
    const r = Math.round(originY / cs);
    return { r, c, liftY };
  }

  function startDrag(trayIndex, e) {
    if (engine.status !== "playing") return;
    sfx.unlock();

    let piece = null;
    if (trayIndex === -1) {
      if (engine.bombCharges <= 0) {
        sfx.playInvalid();
        return;
      }
      piece = {
        isBomb: true,
        width: 1,
        height: 1,
        tiles: [{ r: 0, c: 0, color: "obsidian", symbol: "BOMB" }],
      };
    } else {
      piece = engine.tray[trayIndex];
      if (!piece) return;
    }

    sfx.playPickup();
    const isTouch = e.pointerType === "touch";
    const { r, c, liftY } = screenToBoardCell(e.clientX, e.clientY, piece, isTouch);
    dragState = {
      pointerId: e.pointerId,
      trayIndex,
      piece,
      clientX: e.clientX,
      clientY: e.clientY,
      isTouch,
      liftY,
      hoverR: r,
      hoverC: c,
    };
  }

  trayCanvases.forEach((tc, i) => {
    tc.parentElement.addEventListener("pointerdown", (e) => startDrag(i, e));
  });
  bombSlot.addEventListener("pointerdown", (e) => startDrag(-1, e));

  window.addEventListener("pointermove", (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    dragState.clientX = e.clientX;
    dragState.clientY = e.clientY;
    const { r, c, liftY } = screenToBoardCell(e.clientX, e.clientY, dragState.piece, dragState.isTouch);
    dragState.hoverR = r;
    dragState.hoverC = c;
    dragState.liftY = liftY;
  });

  function finishDrag(e) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const { trayIndex, hoverR, hoverC } = dragState;
    dragState = null;

    const res = engine.placePiece(trayIndex, hoverR, hoverC);
    if (!res.ok) {
      sfx.playInvalid();
      return;
    }

    if (res.blastOrigins.length > 0) {
      sfx.playBombBlast();
    } else if (res.clearedRows.length > 0 || res.clearedCols.length > 0) {
      sfx.playLineClear(res.combo);
    } else {
      sfx.playPlace();
    }

    spawnBlastVfx(res);
    syncHud();
    portal.reportScore(engine.score);

    if (engine.status === "victory") {
      sfx.playVictory();
      save.level = engine.level + 1;
      saveState(save);
      showOverlay(
        `LEVEL ${engine.level} CLEAR!`,
        `Score: ${engine.score} • All Ace, King & Queen goals collected!`,
        "Next Level"
      );
    } else if (engine.status === "gameover") {
      sfx.playGameOver();
      portal.reportGameOver(engine.score);
      showOverlay(
        "NO MOVES LEFT",
        `Score: ${engine.score} • Best: ${engine.bestScore}`,
        "Retry Level"
      );
    }
  }

  window.addEventListener("pointerup", finishDrag);
  window.addEventListener("pointercancel", finishDrag);

  function showOverlay(title, sub, btnText) {
    overlayTitle.textContent = title;
    overlaySub.textContent = sub;
    overlayBtn.textContent = btnText;
    overlay.classList.add("open");
  }

  overlayBtn.addEventListener("click", () => {
    sfx.unlock();
    overlay.classList.remove("open");
    if (engine.status === "victory") {
      engine.startLevel(engine.level + 1, true);
    } else {
      engine.startLevel(engine.level, false);
    }
    syncHud();
  });

  muteBtn.addEventListener("click", () => {
    sfx.unlock();
    sfx.muted = !sfx.muted;
    syncHud();
  });

  restartBtn.addEventListener("click", () => {
    sfx.unlock();
    overlay.classList.remove("open");
    engine.startLevel(engine.level, false);
    syncHud();
  });

  function renderFrame(now) {
    requestAnimationFrame(renderFrame);
    const tSec = now * 0.001;
    const dt = 1 / 60;
    const { size, cellSize, dpr } = boardMetric;

    // 1. Draw 8x8 Obsidian Grid
    boardCtx.save();
    boardCtx.scale(dpr, dpr);
    boardCtx.clearRect(0, 0, size, size);

    boardCtx.fillStyle = "#09121a";
    boardCtx.fillRect(0, 0, size, size);

    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const x = c * cellSize;
        const y = r * cellSize;
        boardCtx.fillStyle = (r + c) % 2 === 0 ? "#0f1d28" : "#0b1620";
        boardCtx.fillRect(x + 1, y + 1, cellSize - 2, cellSize - 2);
        boardCtx.strokeStyle = "rgba(212, 175, 55, 0.12)";
        boardCtx.lineWidth = 1;
        boardCtx.strokeRect(x + 0.5, y + 0.5, cellSize - 1, cellSize - 1);
      }
    }

    // 2. Ghost Snap & Line-Clear Preview
    let preview = { rows: [], cols: [] };
    if (dragState) {
      const { piece, hoverR, hoverC } = dragState;
      const valid = engine.canPlacePiece(piece, hoverR, hoverC);
      if (valid) {
        preview = engine.previewClears(piece, hoverR, hoverC);
        if (piece.isBomb) {
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              const rr = hoverR + dr;
              const cc = hoverC + dc;
              if (rr >= 0 && rr < BOARD_SIZE && cc >= 0 && cc < BOARD_SIZE) {
                boardCtx.fillStyle = "rgba(244, 63, 94, 0.35)";
                boardCtx.fillRect(cc * cellSize, rr * cellSize, cellSize, cellSize);
              }
            }
          }
        } else {
          for (const rr of preview.rows) {
            boardCtx.fillStyle = "rgba(250, 204, 21, 0.22)";
            boardCtx.fillRect(0, rr * cellSize, size, cellSize);
          }
          for (const cc of preview.cols) {
            boardCtx.fillStyle = "rgba(250, 204, 21, 0.22)";
            boardCtx.fillRect(cc * cellSize, 0, cellSize, size);
          }
          for (const t of piece.tiles) {
            drawBeveledTile(
              boardCtx,
              (hoverC + t.c) * cellSize,
              (hoverR + t.r) * cellSize,
              cellSize,
              t.color,
              t.symbol,
              tSec,
              0.52
            );
          }
        }
      }
    }

    // 3. Draw Placed Tiles on Board
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const cell = engine.grid[r][c];
        if (!cell) continue;
        drawBeveledTile(
          boardCtx,
          c * cellSize,
          r * cellSize,
          cellSize,
          cell.color,
          cell.isBombTile ? "BOMB" : cell.symbol,
          tSec,
          1
        );
      }
    }

    // 4. Golden-Cyan Laser Clear Sweeps
    for (let i = beams.length - 1; i >= 0; i--) {
      const b = beams[i];
      b.timer -= dt;
      if (b.timer <= 0) {
        beams.splice(i, 1);
        continue;
      }
      const p = b.timer / b.maxLife;
      boardCtx.save();
      boardCtx.globalAlpha = p;
      boardCtx.fillStyle = "#fef08a";
      boardCtx.shadowColor = "#38bdf8";
      boardCtx.shadowBlur = 18;
      if (b.type === "row") {
        boardCtx.fillRect(0, b.idx * cellSize + cellSize * 0.2, size, cellSize * 0.6);
      } else {
        boardCtx.fillRect(b.idx * cellSize + cellSize * 0.2, 0, cellSize * 0.6, size);
      }
      boardCtx.restore();
    }

    // 5. Shatter & Blast Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      pt.vy += 260 * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      boardCtx.save();
      boardCtx.globalAlpha = pt.life / pt.maxLife;
      boardCtx.fillStyle = pt.color;
      boardCtx.fillRect(pt.x - pt.size * 0.5, pt.y - pt.size * 0.5, pt.size, pt.size);
      boardCtx.restore();
    }
    boardCtx.restore();

    // 6. Draw 3-Slot Tray Pieces
    for (let i = 0; i < 3; i++) {
      const tc = trayCanvases[i];
      const tCtx = tc.getContext("2d");
      const w = tc.width / dpr;
      const h = tc.height / dpr;
      tCtx.save();
      tCtx.scale(dpr, dpr);
      tCtx.clearRect(0, 0, w, h);

      const piece = engine.tray[i];
      const beingDragged = dragState && dragState.trayIndex === i;
      if (piece && !beingDragged) {
        const tileS = Math.min(w / Math.max(3, piece.width), h / Math.max(3, piece.height)) * 0.88;
        const ox = (w - piece.width * tileS) * 0.5;
        const oy = (h - piece.height * tileS) * 0.5;
        for (const t of piece.tiles) {
          drawBeveledTile(tCtx, ox + t.c * tileS, oy + t.r * tileS, tileS, t.color, t.symbol, tSec, 1);
        }
      }
      tCtx.restore();
    }

    // 7. Draw Bomb Rescue Slot Icon
    const bCtx = bombCanvas.getContext("2d");
    const bw = bombCanvas.width / dpr;
    const bh = bombCanvas.height / dpr;
    bCtx.save();
    bCtx.scale(dpr, dpr);
    bCtx.clearRect(0, 0, bw, bh);
    const bSize = Math.min(bw, bh) * 0.86;
    drawBeveledTile(
      bCtx,
      (bw - bSize) * 0.5,
      (bh - bSize) * 0.5,
      bSize,
      "obsidian",
      "BOMB",
      tSec,
      engine.bombCharges > 0 ? 1 : 0.35
    );
    bCtx.restore();

    // 8. Floating Drag Piece Overlay
    const stageRect = document.getElementById("portrait-stage").getBoundingClientRect();
    dragCtx.save();
    dragCtx.scale(dpr, dpr);
    dragCtx.clearRect(0, 0, stageRect.width, stageRect.height);
    if (dragState) {
      const { piece, clientX, clientY, liftY } = dragState;
      const tileS = boardMetric.cellSize;
      const cx = clientX - stageRect.left - (piece.width * tileS) * 0.5;
      const cy = clientY - liftY - stageRect.top - (piece.height * tileS) * 0.5;
      for (const t of piece.tiles) {
        drawBeveledTile(dragCtx, cx + t.c * tileS, cy + t.r * tileS, tileS, t.color, t.symbol, tSec, 0.94);
      }
    }
    dragCtx.restore();
  }

  resizeCanvases();
  window.addEventListener("resize", resizeCanvases);
  syncHud();
  portal.notifyReady();
  requestAnimationFrame(renderFrame);
}

boot();
