import { RangeEngine } from './core/RangeEngine.js';
import { AudioEngine } from './presentation/AudioEngine.js';
import { PortalBridge } from './presentation/PortalBridge.js';
import { RangeScene3D } from './presentation/RangeScene3D.js';

const STORAGE_KEY = 'jazz_range_master_3d_v1';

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

  const save = readSave();
  const urlRound = Number.parseInt(new URLSearchParams(window.location.search).get('round') || '', 10);
  const maxUnlocked = save && typeof save.maxUnlockedRound === 'number' ? save.maxUnlockedRound : 1;
  const engine = new RangeEngine(
    data.levels,
    Number.isInteger(urlRound) && urlRound >= 1 && urlRound <= maxUnlocked
      ? { ...(save || {}), round: urlRound }
      : save
  );
  const audio = new AudioEngine();
  audio.muted = engine.muted;
  const bridge = new PortalBridge();

  const els = {
    splash: document.getElementById('loading-splash'),
    stage: document.getElementById('stage-3d'),
    roundPill: document.getElementById('round-pill'),
    scoreVal: document.getElementById('score-val'),
    ammoVal: document.getElementById('ammo-val'),
    targetsVal: document.getElementById('targets-val'),
    btnSound: document.getElementById('btn-sound'),
    btnReload: document.getElementById('btn-reload'),
    btnFire: document.getElementById('btn-fire'),
    overlay: document.getElementById('end-overlay'),
    overlayTitle: document.getElementById('overlay-title'),
    overlaySub: document.getElementById('overlay-sub'),
    btnAction: document.getElementById('btn-action'),
    roundsModal: document.getElementById('rounds-modal'),
    roundsGrid: document.getElementById('rounds-grid'),
    btnCloseRounds: document.getElementById('btn-close-rounds'),
    powerHud: document.getElementById('power-hud'),
    popupFeed: document.getElementById('popup-feed'),
  };

  let endTimer = 0;

  const spawnPopup = (text, kind = '') => {
    const el = document.createElement('div');
    el.className = `hit-popup${kind ? ` ${kind}` : ''}`;
    el.textContent = text;
    els.popupFeed.appendChild(el);
    window.setTimeout(() => el.remove(), 980);
  };

  const renderRoundsGrid = () => {
    els.roundsGrid.innerHTML = '';
    for (const lvl of engine.levels) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const unlocked = lvl.id <= engine.maxUnlockedRound;
      const isCurrent = lvl.id === engine.currentLevel.id;
      const earnedStars = engine.stars[String(lvl.id)] || 0;
      btn.className = `round-btn${isCurrent ? ' active' : ''}`;
      btn.disabled = !unlocked;
      btn.innerHTML = unlocked
        ? `<span>${lvl.id}</span>${earnedStars > 0 ? `<span class="round-stars">${'⭐'.repeat(earnedStars)}</span>` : ''}`
        : `<span>${lvl.id}</span><span>🔒</span>`;
      if (unlocked) {
        btn.addEventListener('click', () => {
          clearTimeout(endTimer);
          els.overlay.hidden = true;
          els.roundsModal.hidden = true;
          engine.loadRound(lvl.id, false);
          writeSave(engine.exportSave());
          scene3D.rebuildRound();
          syncHud();
        });
      }
      els.roundsGrid.appendChild(btn);
    }
  };

  const syncHud = () => {
    els.roundPill.textContent = `ROUND ${engine.currentLevel.id} ▾`;
    els.scoreVal.textContent = `SCORE ${engine.score}`;
    els.ammoVal.textContent =
      engine.reloadTimer > 0
        ? 'RELOADING...'
        : `${engine.magAmmo}/${engine.reserveAmmo}`;
    els.targetsVal.textContent = `Targets: ${engine.remainingRequiredTargets}`;
    els.btnSound.textContent = engine.muted ? '🔇' : '🔊';
    els.btnReload.disabled =
      engine.status !== 'playing' ||
      engine.reloadTimer > 0 ||
      engine.magAmmo >= engine.currentLevel.magSize ||
      engine.reserveAmmo <= 0;

    let powerHtml = '';
    if (engine.laserTimer > 0) {
      powerHtml += `<div class="power-badge laser">🟢 LASER ${Math.ceil(engine.laserTimer)}s</div>`;
    }
    if (engine.slowMoTimer > 0) {
      powerHtml += `<div class="power-badge slowmo">⏱ SLOW-MO ${Math.ceil(engine.slowMoTimer)}s</div>`;
    }
    els.powerHud.innerHTML = powerHtml;
  };

  const scene3D = new RangeScene3D(els.stage, engine, {
    audio,
    onHudUpdate: syncHud,
    onShotFeedback: (res) => {
      if (res.result === 'shatter') {
        spawnPopup(`+${res.pointsGained}`);
        if (res.target && res.target.kind === 'gold') {
          spawnPopup('GOLD +1 AMMO!', 'bonus');
        }
      } else if (res.result === 'armor_hit') {
        spawnPopup('ARMOR +50');
      }
      if (res.laserActivated) {
        spawnPopup('HAT TRICK! +150 • LASER 15s', 'bonus');
      }
      if (res.slowMoActivated) {
        spawnPopup('4x STREAK! SLOW-MO 5s', 'slowmo');
      }
    },
    onWin: () => {
      const nextRound =
        engine.currentLevel.id < engine.levels.length ? engine.currentLevel.id + 1 : 1;
      writeSave({ ...engine.exportSave(), round: nextRound });
      bridge.score(engine.score, engine.currentLevel.id);
      clearTimeout(endTimer);
      endTimer = window.setTimeout(() => {
        const starStr = '⭐'.repeat(engine.lastRoundStars || 1);
        els.overlayTitle.textContent = engine.lastPerfectClear
          ? `PERFECT CLEAR! ${starStr}`
          : `ROUND CLEAR! ${starStr}`;
        els.overlayTitle.dataset.state = 'win';
        els.overlaySub.textContent = engine.lastPerfectClear
          ? `Perfect +300 • Score: ${engine.score} • Best: ${engine.bestScore}`
          : `Score: ${engine.score} • Best: ${engine.bestScore}`;
        els.btnAction.textContent = nextRound === 1 ? 'Play Again ▶' : `Round ${nextRound} ▶`;
        els.overlay.hidden = false;
      }, 650);
    },
    onLose: () => {
      writeSave(engine.exportSave());
      bridge.over(engine.score, engine.currentLevel.id);
      clearTimeout(endTimer);
      endTimer = window.setTimeout(() => {
        els.overlayTitle.textContent =
          engine.loseReason === 'danger_hit' ? 'HIT DANGER BOTTLE!' : 'OUT OF AMMO!';
        els.overlayTitle.dataset.state = 'lose';
        els.overlaySub.textContent = `Score: ${engine.score}`;
        els.btnAction.textContent = 'Retry Round ↻';
        els.overlay.hidden = false;
      }, engine.loseReason === 'danger_hit' ? 800 : 550);
    },
  });

  await scene3D.loadModels();

  els.btnFire.addEventListener('click', () => {
    scene3D.fireFromCrosshair();
  });

  els.btnReload.addEventListener('click', () => {
    if (engine.manualReload()) {
      audio.playReload();
      syncHud();
    }
  });

  els.btnAction.addEventListener('click', () => {
    clearTimeout(endTimer);
    els.overlay.hidden = true;
    if (engine.status === 'won') {
      const nextRound =
        engine.currentLevel.id < engine.levels.length ? engine.currentLevel.id + 1 : 1;
      engine.loadRound(nextRound, nextRound !== 1);
    } else {
      engine.loadRound(engine.currentLevel.id, false);
    }
    scene3D.rebuildRound();
    syncHud();
  });

  els.roundPill.addEventListener('click', () => {
    renderRoundsGrid();
    els.roundsModal.hidden = false;
  });

  els.btnCloseRounds.addEventListener('click', () => {
    els.roundsModal.hidden = true;
  });

  els.btnSound.addEventListener('click', () => {
    engine.muted = !engine.muted;
    audio.muted = engine.muted;
    writeSave(engine.exportSave());
    syncHud();
  });

  syncHud();
  bridge.ready();

  window.setTimeout(() => {
    if (els.splash) {
      els.splash.classList.add('fade-out');
      window.setTimeout(() => els.splash.remove(), 340);
    }
  }, 500);
}

boot().catch((err) => {
  console.error('Range Master 3D boot failed:', err);
});
