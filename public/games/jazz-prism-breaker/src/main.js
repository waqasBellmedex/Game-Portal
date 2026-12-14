import { PrismBreakerEngine } from './core/PrismBreakerEngine.js';
import { AudioEngine } from './presentation/AudioEngine.js';
import { PortalBridge } from './presentation/PortalBridge.js';
import { PrismCanvasRenderer } from './presentation/PrismCanvasRenderer.js';

const STORAGE_KEY = 'jazz_prism_breaker_v1';
const STAGES_PER_PAGE = 20;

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
  const res = await fetch('./data/stages.json');
  if (!res.ok) throw new Error(`Failed to load stages.json: HTTP ${res.status}`);
  const data = await res.json();

  const engine = new PrismBreakerEngine(data.stages, readSave());
  const audio = new AudioEngine();
  audio.muted = engine.muted;
  const bridge = new PortalBridge();

  const els = {
    stageScreen: document.getElementById('stage-screen'),
    playScreen: document.getElementById('play-screen'),
    stageGrid: document.getElementById('stage-grid'),
    pageDots: document.getElementById('page-dots'),
    btnPrevPage: document.getElementById('btn-prev-page'),
    btnNextPage: document.getElementById('btn-next-page'),
    btnBackStages: document.getElementById('btn-back-stages'),
    btnSound: document.getElementById('btn-sound'),
    btnSoundMenu: document.getElementById('btn-sound-menu'),
    stageLabel: document.getElementById('stage-label'),
    scoreLabel: document.getElementById('score-label'),
    canvas: document.getElementById('game-canvas'),
    overlay: document.getElementById('end-overlay'),
    overlayTitle: document.getElementById('overlay-title'),
    overlayScore: document.getElementById('overlay-score'),
    btnOverlayMenu: document.getElementById('btn-overlay-menu'),
    btnOverlayAction: document.getElementById('btn-overlay-action'),
  };

  let currentPage = Math.floor((engine.unlockedStage - 1) / STAGES_PER_PAGE);
  const totalPages = Math.ceil(engine.stages.length / STAGES_PER_PAGE);

  const syncSoundIcons = () => {
    const icon = engine.muted ? '🔇' : '🔊';
    els.btnSound.textContent = icon;
    els.btnSoundMenu.textContent = icon;
  };

  const renderStageGrid = () => {
    els.stageGrid.innerHTML = '';
    const startIdx = currentPage * STAGES_PER_PAGE;
    const endIdx = Math.min(engine.stages.length, startIdx + STAGES_PER_PAGE);

    for (let i = startIdx; i < endIdx; i++) {
      const st = engine.stages[i];
      const unlocked = st.id <= engine.unlockedStage;
      const cleared = Boolean(engine.bestScores[String(st.id)]);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `stage-btn${unlocked ? ' unlocked' : ' locked'}${cleared ? ' cleared' : ''}`;
      btn.textContent = unlocked ? String(st.id) : '🔒';
      btn.disabled = !unlocked;
      btn.addEventListener('click', () => startStage(st.id));
      els.stageGrid.appendChild(btn);
    }

    els.pageDots.innerHTML = '';
    for (let p = 0; p < totalPages; p++) {
      const dot = document.createElement('span');
      dot.className = `dot${p === currentPage ? ' active' : ''}`;
      els.pageDots.appendChild(dot);
    }
    els.btnPrevPage.disabled = currentPage <= 0;
    els.btnNextPage.disabled = currentPage >= totalPages - 1;
  };

  const renderer = new PrismCanvasRenderer(els.canvas, engine, {
    audio,
    onScore: () => {
      els.scoreLabel.textContent = `Score: ${engine.score}`;
    },
    onWin: () => {
      writeSave(engine.exportSave());
      bridge.score(engine.score, engine.currentStage.id);
      els.overlayTitle.textContent = 'STAGE CLEAR!';
      els.overlayTitle.dataset.state = 'win';
      els.overlayScore.textContent = `Score: ${engine.score}`;
      const hasNext = engine.currentStage.id < engine.stages.length;
      els.btnOverlayAction.textContent = hasNext ? 'Next Stage ▶' : 'Replay Stage ↻';
      els.overlay.hidden = false;
    },
    onLose: () => {
      bridge.over(engine.score, engine.currentStage.id);
      els.overlayTitle.textContent = 'GAME OVER';
      els.overlayTitle.dataset.state = 'lose';
      els.overlayScore.textContent = `Score: ${engine.score}`;
      els.btnOverlayAction.textContent = 'Retry ↻';
      els.overlay.hidden = false;
    },
  });

  const startStage = (stageNum) => {
    if (!engine.loadStage(stageNum)) return;
    renderer.clearEffects();
    els.overlay.hidden = true;
    els.stageScreen.hidden = true;
    els.playScreen.hidden = false;
    els.stageLabel.textContent = `Stage ${engine.currentStage.id}`;
    els.scoreLabel.textContent = `Score: ${engine.score}`;
    renderer.resize();
  };

  const openStageSelect = () => {
    els.overlay.hidden = true;
    els.playScreen.hidden = true;
    els.stageScreen.hidden = false;
    currentPage = Math.floor((engine.unlockedStage - 1) / STAGES_PER_PAGE);
    renderStageGrid();
  };

  els.btnPrevPage.addEventListener('click', () => {
    if (currentPage > 0) {
      currentPage--;
      renderStageGrid();
    }
  });
  els.btnNextPage.addEventListener('click', () => {
    if (currentPage < totalPages - 1) {
      currentPage++;
      renderStageGrid();
    }
  });

  const toggleMute = () => {
    engine.muted = !engine.muted;
    audio.muted = engine.muted;
    syncSoundIcons();
    writeSave(engine.exportSave());
  };

  els.btnSound.addEventListener('click', toggleMute);
  els.btnSoundMenu.addEventListener('click', toggleMute);
  els.btnBackStages.addEventListener('click', openStageSelect);
  els.btnOverlayMenu.addEventListener('click', openStageSelect);

  els.btnOverlayAction.addEventListener('click', () => {
    if (engine.status === 'won' && engine.currentStage.id < engine.stages.length) {
      startStage(engine.currentStage.id + 1);
    } else {
      startStage(engine.currentStage.id);
    }
  });

  syncSoundIcons();
  renderStageGrid();
  bridge.ready();
}

boot().catch((err) => {
  console.error('Jazz Prism Breaker boot failed:', err);
});
