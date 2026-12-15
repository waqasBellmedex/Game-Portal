import {
  BoltPuzzleEngine,
  EXTRA_HOLE_COST,
  CLEAR_HOLD_COST,
} from './core/BoltPuzzleEngine.js';
import { AudioEngine } from './presentation/AudioEngine.js';
import { PortalBridge } from './presentation/PortalBridge.js';
import { BoltScene3D } from './presentation/BoltScene3D.js';

const STORAGE_KEY = 'jazz_bolt_puzzle_3d_v1';

const COLOR_HEX = {
  red: '#E11D48',
  blue: '#2563EB',
  gold: '#F59E0B',
  emerald: '#10B981',
};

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

  const engine = new BoltPuzzleEngine(data.levels, readSave());
  const audio = new AudioEngine();
  audio.muted = engine.muted;
  const bridge = new PortalBridge();

  const els = {
    splash: document.getElementById('loading-splash'),
    stage: document.getElementById('stage-3d'),
    levelPill: document.getElementById('level-pill'),
    coinsVal: document.getElementById('coins-val'),
    btnSound: document.getElementById('btn-sound'),
    toolboxRow: document.getElementById('toolbox-row'),
    holdRow: document.getElementById('hold-row'),
    btnExtraHole: document.getElementById('btn-extra-hole'),
    btnClearHold: document.getElementById('btn-clear-hold'),
    btnRestart: document.getElementById('btn-restart'),
    overlay: document.getElementById('end-overlay'),
    overlayTitle: document.getElementById('overlay-title'),
    overlaySub: document.getElementById('overlay-sub'),
    btnOverlayAction: document.getElementById('btn-overlay-action'),
  };

  let endTimer = 0;

  const syncUI = () => {
    els.levelPill.textContent = `Level ${engine.currentLevel.id}`;
    els.coinsVal.textContent = String(engine.coins);
    els.btnSound.textContent = engine.muted ? '🔇' : '🔊';

    // Render 1 Active Toolbox + Next Toolbox Preview
    els.toolboxRow.innerHTML = '';
    const activeBox = engine.openToolboxes[0];
    if (activeBox) {
      const div = document.createElement('div');
      div.className = `toolbox box-${activeBox.color}`;
      for (let s = 0; s < 3; s++) {
        const slot = document.createElement('span');
        slot.className = `slot${s < activeBox.count ? ' filled' : ''}`;
        if (s < activeBox.count) slot.style.background = COLOR_HEX[activeBox.color];
        div.appendChild(slot);
      }
      els.toolboxRow.appendChild(div);
    }
    const nextColor = engine.queuedColors[0];
    const nextDiv = document.createElement('div');
    nextDiv.className = nextColor ? `toolbox next-preview box-${nextColor}` : 'toolbox empty';
    nextDiv.innerHTML = nextColor
      ? '<span style="font-size:10px;font-weight:900;letter-spacing:.08em;opacity:.92">NEXT</span>'
      : '';
    els.toolboxRow.appendChild(nextDiv);

    // Render holding holes
    els.holdRow.innerHTML = '';
    for (let i = 0; i < engine.maxHoldHoles; i++) {
      const col = engine.holdHoles[i];
      const hole = document.createElement('div');
      hole.className = `hold-hole${col ? ' filled' : ''}`;
      if (col) {
        const peg = document.createElement('span');
        peg.className = 'hold-peg';
        peg.style.background = COLOR_HEX[col];
        hole.appendChild(peg);
      }
      els.holdRow.appendChild(hole);
    }

    els.btnExtraHole.disabled =
      engine.status !== 'playing' || engine.extraHoleUsed || engine.coins < EXTRA_HOLE_COST;
    els.btnClearHold.disabled =
      engine.status !== 'playing' || engine.holdHoles.length === 0 || engine.coins < CLEAR_HOLD_COST;

    writeSave(engine.exportSave());
  };

  const scene3D = new BoltScene3D(els.stage, engine, {
    audio,
    onTapBolt: (boltId) => {
      const resTap = engine.tapBolt(boltId);
      if (!resTap.ok) {
        if (resTap.reason === 'blocked' || resTap.reason === 'frozen') {
          scene3D.shakeBolt(boltId);
          audio.playBlocked();
        }
        return;
      }

      audio.playUnscrew();
      if (resTap.meltedBoltIds.length > 0 || resTap.droppedPlates.length > 0) {
        window.setTimeout(() => audio.playPlateDrop(), 110);
      }
      if (resTap.transfers.length > 0) {
        audio.playBoxComplete();
      }
      scene3D.animateUnscrew(boltId, resTap.droppedPlates, resTap.meltedBoltIds);
      syncUI();

      if (resTap.won) {
        audio.playWin();
        bridge.score(engine.score, engine.currentLevel.id);
        const nextLvl = engine.currentLevel.id < engine.levels.length ? engine.currentLevel.id + 1 : 1;
        writeSave({ ...engine.exportSave(), level: nextLvl });
        clearTimeout(endTimer);
        endTimer = window.setTimeout(() => {
          els.overlayTitle.textContent = 'LEVEL CLEAR!';
          els.overlayTitle.dataset.state = 'win';
          els.overlaySub.textContent = `+20 Coins • Score: ${engine.score}`;
          els.btnOverlayAction.textContent = nextLvl === 1 ? 'Play Again ▶' : `Level ${nextLvl} ▶`;
          els.overlay.hidden = false;
        }, 550);
      } else if (resTap.lost) {
        audio.playLose();
        bridge.over(engine.score, engine.currentLevel.id);
        clearTimeout(endTimer);
        endTimer = window.setTimeout(() => {
          els.overlayTitle.textContent = 'OUT OF SPACE!';
          els.overlayTitle.dataset.state = 'lose';
          els.overlaySub.textContent = 'All holding holes are full';
          els.btnOverlayAction.textContent = 'Retry Level ↻';
          els.overlay.hidden = false;
        }, 450);
      }
    },
  });

  els.btnExtraHole.addEventListener('click', () => {
    if (engine.addExtraHole()) {
      audio.playBoxComplete();
      syncUI();
    }
  });

  els.btnClearHold.addEventListener('click', () => {
    if (engine.clearHold()) {
      audio.playBoxComplete();
      syncUI();
    }
  });

  els.btnRestart.addEventListener('click', () => {
    clearTimeout(endTimer);
    els.overlay.hidden = true;
    engine.loadLevel(engine.currentLevel.id);
    scene3D.rebuildBoard();
    syncUI();
  });

  els.btnOverlayAction.addEventListener('click', () => {
    clearTimeout(endTimer);
    els.overlay.hidden = true;
    if (engine.status === 'won') {
      const nextLvl = engine.currentLevel.id < engine.levels.length ? engine.currentLevel.id + 1 : 1;
      engine.loadLevel(nextLvl);
    } else {
      engine.loadLevel(engine.currentLevel.id);
    }
    scene3D.rebuildBoard();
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
  console.error('Bolt & Nut Unscrew 3D boot failed:', err);
});
