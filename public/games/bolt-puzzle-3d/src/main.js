import { ScrewPhysicsEngine, EXTRA_HOLE_COST } from './core/ScrewPhysicsEngine.js';
import { AudioEngine } from './presentation/AudioEngine.js';
import { PortalBridge } from './presentation/PortalBridge.js';
import { PegboardCanvasRenderer } from './presentation/PegboardCanvasRenderer.js';

const STORAGE_KEY = 'jazz_screw_physics_v3';

function readSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeSave(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage errors
  }
}

function formatTime(sec) {
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

async function boot() {
  const res = await fetch('./data/levels.json');
  if (!res.ok) throw new Error(`Failed to load levels.json: HTTP ${res.status}`);
  const data = await res.json();

  const engine = new ScrewPhysicsEngine(data.levels, readSave());
  const audio = new AudioEngine();
  audio.muted = engine.muted;
  const bridge = new PortalBridge();

  const els = {
    splash: document.getElementById('loading-splash'),
    canvas: document.getElementById('game-canvas'),
    timerPill: document.getElementById('timer-pill'),
    levelPill: document.getElementById('level-pill'),
    coinsVal: document.getElementById('coins-val'),
    btnSound: document.getElementById('btn-sound'),
    btnUndo: document.getElementById('btn-undo'),
    btnExtraHole: document.getElementById('btn-extra-hole'),
    btnRestart: document.getElementById('btn-restart'),
    overlay: document.getElementById('end-overlay'),
    overlayTitle: document.getElementById('overlay-title'),
    overlaySub: document.getElementById('overlay-sub'),
    btnOverlayUndo: document.getElementById('btn-overlay-undo'),
    btnOverlayAction: document.getElementById('btn-overlay-action'),
  };

  const syncUI = () => {
    els.levelPill.textContent = `• Level ${engine.currentLevel.id} •`;
    els.coinsVal.textContent = String(engine.coins);
    els.btnSound.textContent = engine.muted ? '🔇' : '🔊';
    els.btnUndo.disabled = engine.status !== 'playing' || engine.undoStack.length === 0;
    els.btnExtraHole.disabled =
      engine.status !== 'playing' || engine.extraHoleUsed || engine.coins < EXTRA_HOLE_COST;
    writeSave(engine.exportSave());
  };

  new PegboardCanvasRenderer(els.canvas, engine, {
    audio,
    onStateChange: syncUI,
    onWin: () => {
      bridge.score(engine.score, engine.currentLevel.id);
      const nextLvl = engine.currentLevel.id < engine.levels.length ? engine.currentLevel.id + 1 : 1;
      writeSave({ ...engine.exportSave(), level: nextLvl });
      els.overlayTitle.textContent = 'LEVEL CLEAR!';
      els.overlayTitle.dataset.state = 'win';
      els.overlaySub.textContent = `Time: ${formatTime(engine.elapsedSec)} • +20 Coins`;
      els.btnOverlayUndo.hidden = true;
      els.btnOverlayAction.textContent = nextLvl === 1 ? 'Play Again ▶' : `Level ${nextLvl} ▶`;
      els.overlay.hidden = false;
      syncUI();
    },
    onLose: () => {
      bridge.over(engine.score, engine.currentLevel.id);
      els.overlayTitle.textContent = 'NO MOVES LEFT!';
      els.overlayTitle.dataset.state = 'lose';
      els.overlaySub.textContent = 'All empty holes are blocked';
      els.btnOverlayUndo.hidden = engine.undoStack.length === 0;
      els.btnOverlayAction.textContent = 'Retry Level ↻';
      els.overlay.hidden = false;
      syncUI();
    },
  });

  window.setInterval(() => {
    els.timerPill.textContent = `⏱ ${formatTime(engine.elapsedSec)}`;
  }, 250);

  els.btnUndo.addEventListener('click', () => {
    if (engine.undo()) {
      audio.playUnscrew();
      syncUI();
    }
  });

  els.btnExtraHole.addEventListener('click', () => {
    if (engine.addExtraHole()) {
      audio.playBoxComplete();
      syncUI();
    }
  });

  els.btnRestart.addEventListener('click', () => {
    els.overlay.hidden = true;
    engine.loadLevel(engine.currentLevel.id);
    syncUI();
  });

  els.btnOverlayUndo.addEventListener('click', () => {
    if (engine.undo()) {
      els.overlay.hidden = true;
      audio.playUnscrew();
      syncUI();
    }
  });

  els.btnOverlayAction.addEventListener('click', () => {
    els.overlay.hidden = true;
    if (engine.status === 'won') {
      const nextLvl = engine.currentLevel.id < engine.levels.length ? engine.currentLevel.id + 1 : 1;
      engine.loadLevel(nextLvl);
    } else {
      engine.loadLevel(engine.currentLevel.id);
    }
    syncUI();
  });

  els.btnSound.addEventListener('click', () => {
    engine.muted = !engine.muted;
    audio.muted = engine.muted;
    syncUI();
  });

  syncUI();
  bridge.ready();

  window.setTimeout(() => {
    if (els.splash) {
      els.splash.classList.add('fade-out');
      window.setTimeout(() => els.splash.remove(), 340);
    }
  }, 750);
}

boot().catch((err) => {
  console.error('Nuts & Bolts boot failed:', err);
});
