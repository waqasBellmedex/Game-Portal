import { BoardEngine } from "../core/BoardEngine.mjs";
import { RoyalScene3D } from "./RoyalScene3D.js";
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

  const canvas = document.getElementById("gl-canvas");
  const stage = document.getElementById("portrait-stage");
  const scene3d = new RoyalScene3D(canvas);

  const goalEls = {
    A: document.getElementById("goal-A"),
    K: document.getElementById("goal-K"),
    Q: document.getElementById("goal-Q"),
  };
  const levelEl = document.getElementById("hud-level");
  const scoreEl = document.getElementById("hud-score");
  const bombCountEl = document.getElementById("bomb-count");
  const muteBtn = document.getElementById("btn-mute");
  const restartBtn = document.getElementById("btn-restart");
  const overlay = document.getElementById("end-overlay");
  const overlayTitle = document.getElementById("ov-title");
  const overlaySub = document.getElementById("ov-sub");
  const overlayBtn = document.getElementById("ov-btn");

  let dragState = null;

  function syncHud() {
    goalEls.A.textContent = `${engine.goals.A}`;
    goalEls.K.textContent = `${engine.goals.K}`;
    goalEls.Q.textContent = `${engine.goals.Q}`;
    levelEl.textContent = `LEVEL ${engine.level}`;
    scoreEl.textContent = `${engine.score}`;
    bombCountEl.textContent = `BOMB ×${engine.bombCharges}`;
    muteBtn.textContent = sfx.muted ? "🔇" : "🔊";

    save.level = engine.level;
    save.bestScore = Math.max(save.bestScore, engine.bestScore);
    save.muted = sfx.muted;
    saveState(save);
  }

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    scene3d.resize(Math.max(1, rect.width), Math.max(1, rect.height));
  }
  resize();
  window.addEventListener("resize", resize);

  canvas.addEventListener("pointerdown", (e) => {
    if (engine.status !== "playing" || dragState) return;
    sfx.unlock();

    const idx = scene3d.pickTrayIndex(e.clientX, e.clientY);
    if (idx === null) return;

    let piece = null;
    if (idx === -1) {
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
      piece = engine.tray[idx];
      if (!piece) return;
    }

    sfx.playPickup();
    const isTouch = e.pointerType === "touch";
    const pos = scene3d.screenToBoard(e.clientX, e.clientY, piece, isTouch);
    dragState = {
      pointerId: e.pointerId,
      trayIndex: idx,
      piece,
      isTouch,
      hoverR: pos.r,
      hoverC: pos.c,
      dragWorldX: pos.dragWorldX,
      dragWorldZ: pos.dragWorldZ,
    };
  });

  window.addEventListener("pointermove", (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const pos = scene3d.screenToBoard(e.clientX, e.clientY, dragState.piece, dragState.isTouch);
    dragState.hoverR = pos.r;
    dragState.hoverC = pos.c;
    dragState.dragWorldX = pos.dragWorldX;
    dragState.dragWorldZ = pos.dragWorldZ;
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

    scene3d.spawnClearVfx(res);
    syncHud();
    portal.reportScore(engine.score);

    if (engine.status === "victory") {
      sfx.playVictory();
      save.level = engine.level + 1;
      saveState(save);
      showOverlay(
        `LEVEL ${engine.level} CLEAR!`,
        `Score: ${engine.score} • All Ace, King & Queen emblems collected!`,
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

  let lastTime = performance.now();
  let elapsed = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += dt;

    scene3d.syncBoard(engine.grid);
    scene3d.syncTray(engine.tray, engine.bombCharges, dragState ? dragState.trayIndex : null);
    scene3d.syncDragAndGhost(dragState, engine);
    scene3d.updateAndRender(dt, elapsed);
  }

  syncHud();
  portal.notifyReady();
  requestAnimationFrame(frame);

  // Keep stage reference clean
  void stage;
}

boot();
