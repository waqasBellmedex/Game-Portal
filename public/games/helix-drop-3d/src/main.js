import { HelixEngine } from './core/HelixEngine.js';
import { AudioEngine } from './presentation/AudioEngine.js';
import { PortalBridge } from './presentation/PortalBridge.js';
import { HelixScene3D } from './presentation/HelixScene3D.js';

const STORAGE_KEY = 'jazz_helix_drop_3d_v1';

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

async function boot() {
  const res = await fetch('./data/levels.json');
  if (!res.ok) throw new Error(`Failed to load levels.json: HTTP ${res.status}`);
  const data = await res.json();

  const engine = new HelixEngine(data.levels, readSave());
  const audio = new AudioEngine();
  audio.muted = engine.muted;
  const bridge = new PortalBridge();

  const els = {
    splash: document.getElementById('loading-splash'),
    stage: document.getElementById('stage-3d'),
    levelPill: document.getElementById('level-pill'),
    scoreVal: document.getElementById('score-val'),
    bestVal: document.getElementById('best-val'),
    progressFill: document.getElementById('progress-fill'),
    fireballBadge: document.getElementById('fireball-badge'),
    btnSound: document.getElementById('btn-sound'),
    overlay: document.getElementById('end-overlay'),
    overlayTitle: document.getElementById('overlay-title'),
    overlaySub: document.getElementById('overlay-sub'),
    btnAction: document.getElementById('btn-action'),
  };

  const syncHud = () => {
    els.levelPill.textContent = `LEVEL ${engine.currentLevel.id}`;
    els.scoreVal.textContent = String(engine.score);
    els.bestVal.textContent = `BEST ${engine.bestScore}`;
    els.progressFill.style.width = `${Math.round(engine.progressRatio * 100)}%`;
    els.fireballBadge.hidden = !engine.isFireball;
    els.btnSound.textContent = engine.muted ? '🔇' : '🔊';
  };

  let loseTimer = 0;

  const scene3D = new HelixScene3D(els.stage, engine, {
    audio,
    onHudUpdate: syncHud,
    onWin: () => {
      clearTimeout(loseTimer);
      const nextLvl = engine.currentLevel.id < engine.levels.length ? engine.currentLevel.id + 1 : 1;
      writeSave({ ...engine.exportSave(), level: nextLvl });
      bridge.score(engine.score, engine.currentLevel.id);
      els.overlayTitle.textContent = 'LEVEL CLEAR!';
      els.overlayTitle.dataset.state = 'win';
      els.overlaySub.textContent = `Score: ${engine.score}`;
      els.btnAction.textContent = nextLvl === 1 ? 'Play Again ▶' : `Level ${nextLvl} ▶`;
      els.overlay.hidden = false;
    },
    onLose: () => {
      clearTimeout(loseTimer);
      writeSave(engine.exportSave());
      bridge.over(engine.score, engine.currentLevel.id);
      els.overlayTitle.textContent = 'SHATTERED!';
      els.overlayTitle.dataset.state = 'lose';
      els.overlaySub.textContent = `Score: ${engine.score} • Best: ${engine.bestScore}`;
      els.btnAction.textContent = 'Retry Level ↻';
      // Let the player clearly see the ball shatter into pieces before showing Game Over
      loseTimer = window.setTimeout(() => {
        els.overlay.hidden = false;
      }, 900);
    },
  });

  els.btnAction.addEventListener('click', () => {
    clearTimeout(loseTimer);
    if (engine.status === 'won') {
      const nextLvl = engine.currentLevel.id < engine.levels.length ? engine.currentLevel.id + 1 : 1;
      engine.loadLevel(nextLvl, nextLvl !== 1);
    } else {
      engine.loadLevel(engine.currentLevel.id, false);
    }
    scene3D.ballMesh.visible = true;
    scene3D.rebuildTower();
    els.overlay.hidden = true;
    syncHud();
  });

  els.btnSound.addEventListener('click', () => {
    engine.muted = !engine.muted;
    audio.muted = engine.muted;
    writeSave(engine.exportSave());
    syncHud();
  });

  syncHud();
  bridge.ready();

  // Smoothly transition from loading splash to live 3D tower
  window.setTimeout(() => {
    if (els.splash) {
      els.splash.classList.add('fade-out');
      window.setTimeout(() => els.splash.remove(), 340);
    }
  }, 750);
}

boot().catch((err) => {
  console.error('Helix Drop 3D boot failed:', err);
});
