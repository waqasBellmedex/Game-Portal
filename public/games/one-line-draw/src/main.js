import { OneLineEngine, HINT_COST, SKIP_COST } from './core/OneLineEngine.js';
import { AudioEngine } from './presentation/AudioEngine.js';
import { PortalBridge } from './presentation/PortalBridge.js';
import { NeonCanvasRenderer } from './presentation/NeonCanvasRenderer.js';

const STORAGE_KEY = 'jazz_one_line_draw_v1';

function readStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStorage(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota/private-mode storage errors
  }
}

async function boot() {
  const res = await fetch('./data/levels.json');
  if (!res.ok) throw new Error(`Failed to load levels.json: HTTP ${res.status}`);
  const data = await res.json();

  const engine = new OneLineEngine(data.levels, readStorage());
  const audio = new AudioEngine();
  audio.muted = engine.muted;
  const bridge = new PortalBridge();

  const els = {
    app: document.getElementById('app'),
    canvas: document.getElementById('game-canvas'),
    coins: document.getElementById('coin-count'),
    levelBtn: document.getElementById('level-pill'),
    levelTitle: document.getElementById('level-title'),
    levelName: document.getElementById('level-name'),
    progressFill: document.getElementById('progress-fill'),
    statusHint: document.getElementById('status-hint'),
    btnSound: document.getElementById('btn-sound'),
    btnTheme: document.getElementById('btn-theme'),
    btnRestart: document.getElementById('btn-restart'),
    btnSkip: document.getElementById('btn-skip'),
    btnHint: document.getElementById('btn-hint'),
    modal: document.getElementById('level-modal'),
    modalGrid: document.getElementById('level-grid'),
    modalClose: document.getElementById('modal-close'),
  };

  let advanceTimer = 0;

  const syncUI = () => {
    document.body.dataset.theme = engine.theme;
    els.coins.textContent = String(engine.coins);
    els.levelTitle.textContent = `Level ${engine.currentLevel.id}`;
    els.levelName.textContent = engine.currentLevel.name;
    els.progressFill.style.width = `${Math.round(engine.progressRatio * 100)}%`;

    els.btnSound.textContent = engine.muted ? '🔇' : '🔊';
    els.btnTheme.textContent = engine.theme === 'dark' ? '☀️' : '🌗';

    els.btnHint.disabled = engine.isWon || (!engine.hintActive && engine.coins < HINT_COST);
    els.btnSkip.disabled =
      engine.isWon ||
      engine.currentLevelIndex >= engine.levels.length - 1 ||
      engine.coins < SKIP_COST;

    if (engine.isWon) {
      els.statusHint.textContent = `+${engine.lastEarnedCoins} Coins! Next level...`;
      els.statusHint.dataset.tone = 'win';
    } else if (engine.isDeadEnd) {
      els.statusHint.textContent = 'Dead end — lift finger to retry';
      els.statusHint.dataset.tone = 'warn';
    } else if (engine.activeVertex !== null) {
      els.statusHint.textContent = `${engine.visitedEdges.size} / ${engine.currentLevel.edges.length} lines`;
      els.statusHint.dataset.tone = 'normal';
    } else {
      els.statusHint.textContent = 'Draw the whole shape in one stroke';
      els.statusHint.dataset.tone = 'normal';
    }

    writeStorage(engine.exportSave());
  };

  const renderer = new NeonCanvasRenderer(els.canvas, engine, {
    audio,
    onStateChange: syncUI,
    onWin: () => {
      bridge.score(engine.coins, engine.currentLevel.id);
      clearTimeout(advanceTimer);
      advanceTimer = window.setTimeout(() => {
        renderer.clearCelebration();
        engine.advanceAfterWin();
        syncUI();
      }, 1350);
    },
  });

  const shakeButton = (btn) => {
    btn.classList.remove('shake');
    void btn.offsetWidth;
    btn.classList.add('shake');
  };

  els.btnRestart.addEventListener('click', () => {
    if (engine.isWon) return;
    engine.resetStroke();
    audio.playReset();
    syncUI();
  });

  els.btnHint.addEventListener('click', () => {
    const out = engine.useHint();
    if (!out.ok) {
      audio.playDeadEnd();
      shakeButton(els.btnHint);
      return;
    }
    audio.playStart();
    syncUI();
  });

  els.btnSkip.addEventListener('click', () => {
    if (!engine.skipLevel()) {
      audio.playDeadEnd();
      shakeButton(els.btnSkip);
      return;
    }
    renderer.clearCelebration();
    audio.playStart();
    syncUI();
  });

  els.btnSound.addEventListener('click', () => {
    engine.muted = !engine.muted;
    audio.muted = engine.muted;
    syncUI();
  });

  els.btnTheme.addEventListener('click', () => {
    engine.theme = engine.theme === 'dark' ? 'light' : 'dark';
    syncUI();
  });

  const openLevelModal = () => {
    els.modalGrid.innerHTML = '';
    for (const lvl of engine.levels) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const unlocked = lvl.id <= engine.highestUnlockedLevel;
      const done = engine.completedLevels.has(lvl.id);
      const current = lvl.id === engine.currentLevel.id;
      btn.className = `lvl-cell${unlocked ? '' : ' locked'}${done ? ' done' : ''}${current ? ' current' : ''}`;
      btn.textContent = unlocked ? String(lvl.id) : '🔒';
      btn.disabled = !unlocked;
      btn.addEventListener('click', () => {
        clearTimeout(advanceTimer);
        renderer.clearCelebration();
        engine.loadLevel(lvl.id);
        els.modal.hidden = true;
        syncUI();
      });
      els.modalGrid.appendChild(btn);
    }
    els.modal.hidden = false;
  };

  els.levelBtn.addEventListener('click', openLevelModal);
  els.modalClose.addEventListener('click', () => {
    els.modal.hidden = true;
  });
  els.modal.addEventListener('click', (e) => {
    if (e.target === els.modal) els.modal.hidden = true;
  });

  syncUI();
  bridge.ready();
}

boot().catch((err) => {
  console.error('One-Line Draw boot failed:', err);
});
