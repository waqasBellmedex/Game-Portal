import { DriftEngine } from './core/DriftEngine.js';
import { TougeScene3D } from './presentation/TougeScene3D.js';
import { AudioEngine } from './presentation/AudioEngine.js';
import { PortalBridge } from './presentation/PortalBridge.js';

const RING_CIRCUMFERENCE = 126;

const dom = {
  splash: document.getElementById('loading-splash'),
  splashFill: document.getElementById('splash-bar-fill'),
  splashLabel: document.getElementById('splash-label'),
  stage: document.getElementById('stage-3d'),

  btnLevels: document.getElementById('btn-levels'),
  levelBadge: document.getElementById('level-badge'),
  levelName: document.getElementById('level-name'),
  timerVal: document.getElementById('timer-val'),
  btnGarage: document.getElementById('btn-garage'),
  btnSound: document.getElementById('btn-sound'),
  btnPause: document.getElementById('btn-pause'),

  ringFg: document.getElementById('ring-fg'),
  multVal: document.getElementById('mult-val'),
  scoreVal: document.getElementById('score-val'),
  pendingVal: document.getElementById('pending-val'),
  targetLabel: document.getElementById('target-label'),
  progressPct: document.getElementById('progress-pct'),
  progressFill: document.getElementById('progress-fill'),
  popupFeed: document.getElementById('popup-feed'),
  launchBanner: document.getElementById('launch-banner'),
  speedChip: document.getElementById('speed-chip'),

  btnLeft: document.getElementById('btn-left'),
  btnRight: document.getElementById('btn-right'),
  btnDrift: document.getElementById('btn-drift'),
  btnBoost: document.getElementById('btn-boost'),
  boostPct: document.getElementById('boost-pct'),

  levelsModal: document.getElementById('levels-modal'),
  levelsList: document.getElementById('levels-list'),
  btnCloseLevels: document.getElementById('btn-close-levels'),

  garageModal: document.getElementById('garage-modal'),
  garageCoins: document.getElementById('garage-coins'),
  upgradesList: document.getElementById('upgrades-list'),
  paintsGrid: document.getElementById('paints-grid'),
  wheelsGrid: document.getElementById('wheels-grid'),
  underglowGrid: document.getElementById('underglow-grid'),
  btnCloseGarage: document.getElementById('btn-close-garage'),

  pauseModal: document.getElementById('pause-modal'),
  btnResume: document.getElementById('btn-resume'),
  btnPauseRetry: document.getElementById('btn-pause-retry'),

  endModal: document.getElementById('end-modal'),
  endTitle: document.getElementById('end-title'),
  endStars: document.getElementById('end-stars'),
  endSub: document.getElementById('end-sub'),
  endStats: document.getElementById('end-stats'),
  btnEndGarage: document.getElementById('btn-end-garage'),
  btnEndPrimary: document.getElementById('btn-end-primary'),
};

const portal = new PortalBridge();
const audio = new AudioEngine();
const scene3d = new TougeScene3D(dom.stage);

let engine = null;
let lastTime = 0;
let elapsedSec = 0;
let simAccumulator = 0;
let dragPointerId = null;
let dragStartX = 0;
const FIXED_DT = 1 / 120;

function formatTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function showPopup(text, cls = 'apex') {
  const el = document.createElement('div');
  el.className = `drift-popup ${cls}`;
  el.textContent = text;
  dom.popupFeed.appendChild(el);
  setTimeout(() => el.remove(), 1020);
}

function startIfReady() {
  audio.unlock();
  if (engine && engine.run.status === 'ready') {
    engine.startRun();
    dom.launchBanner.hidden = true;
  }
}

let hintTimer = null;

function showAutoDriveHint() {
  if (hintTimer) clearTimeout(hintTimer);
  dom.launchBanner.hidden = false;
  dom.launchBanner.style.opacity = '1';
  hintTimer = setTimeout(() => {
    dom.launchBanner.style.opacity = '0';
    setTimeout(() => {
      dom.launchBanner.hidden = true;
    }, 420);
  }, 3200);
}

function loadAndBuildLevel(levelId, autoStart = true) {
  const snap = engine.loadLevel(levelId);
  scene3d.buildLevel(engine.track, snap.level, snap.chapter);
  scene3d.applyPaint(snap.paint);
  scene3d.applyWheel(snap.wheel);
  scene3d.applyUnderglow(snap.underglow);

  dom.endModal.hidden = true;
  dom.pauseModal.hidden = true;
  dom.levelsModal.hidden = true;
  dom.garageModal.hidden = true;
  simAccumulator = 0;

  if (autoStart) {
    engine.startRun();
    showAutoDriveHint();
  }
  updateHud(engine.getSnapshot());
}

function updateHud(snap) {
  const lvlNum = String(snap.level.id).padStart(2, '0');
  dom.levelBadge.textContent = `LVL ${lvlNum}`;
  dom.levelName.textContent = `${snap.level.name.toUpperCase()} ▾`;

  dom.timerVal.textContent = formatTime(snap.timeRemaining);
  dom.timerVal.classList.toggle('urgent', snap.timeRemaining <= 8 && snap.status === 'running');

  dom.multVal.textContent = `x${snap.multiplier.toFixed(1)}`;
  const charge = snap.multiplier >= 5.0 ? 1 : snap.comboCharge;
  dom.ringFg.style.strokeDashoffset = String(Math.round(RING_CIRCUMFERENCE * (1 - charge)));
  dom.ringFg.style.stroke = snap.isDrifting ? '#38BDF8' : '#FBBF24';

  dom.scoreVal.textContent = snap.liveDisplayScore.toLocaleString();
  dom.pendingVal.textContent =
    snap.pendingDriftScore > 0 ? `+${snap.pendingDriftScore.toLocaleString()} DRIFTING` : '';

  const hitTarget = snap.liveDisplayScore >= snap.level.targetScore;
  dom.targetLabel.textContent = hitTarget
    ? `TARGET MET ✓`
    : `TARGET ${snap.level.targetScore.toLocaleString()}`;
  dom.targetLabel.style.color = hitTarget ? '#4ADE80' : '#F1F5F9';

  const pct = Math.min(100, Math.round(snap.progress * 100));
  dom.progressPct.textContent = `${pct}%`;
  dom.progressFill.style.width = `${pct}%`;

  dom.speedChip.textContent = `${snap.speedKmh} KM/H`;
  dom.btnDrift.classList.toggle('active', Boolean(snap.driftModeActive));
  const nitroPct = Math.round((snap.nitro || 0) * 100);
  dom.boostPct.textContent = `${nitroPct}%`;
  const nitroReady = !snap.isBoosting && nitroPct >= 50;
  dom.btnBoost.classList.toggle('ready', nitroReady);
  dom.btnBoost.classList.toggle('empty', !snap.isBoosting && nitroPct < 50);
  dom.btnBoost.classList.toggle('active', Boolean(snap.isBoosting));
}

function handleEvents(events, snap) {
  for (const ev of events) {
    if (ev.type === 'apex_clip') {
      audio.playApexClip();
      showPopup(`APEX CLIP! +${ev.points.toLocaleString()}`, 'apex');
    } else if (ev.type === 'wall_kiss') {
      audio.playWallKiss();
      scene3d.emitSparks(snap.worldPos, ev.side, 12);
      showPopup(`WALL KISS! +${ev.points.toLocaleString()}`, 'kiss');
    } else if (ev.type === 'multiplier_up') {
      audio.playMultiplierUp(ev.multiplier);
      showPopup(`x${ev.multiplier.toFixed(1)} DRIFT COMBO!`, 'mult');
    } else if (ev.type === 'drift_banked' && ev.points >= 250) {
      audio.playBankScore();
      portal.score(ev.totalScore, snap.level.id);
    } else if (ev.type === 'nitro_start') {
      audio.playNitroBurst();
      showPopup('NOS BOOST!', 'apex');
    } else if (ev.type === 'wall_hit' || ev.type === 'chicane_hit') {
      audio.playWallHit();
      scene3d.emitSparks(snap.worldPos, ev.side, 24);
      scene3d.triggerImpactShake(0.65);
      showPopup(ev.type === 'chicane_hit' ? 'BARRIER HIT!' : 'GUARDRAIL SLAM!', 'hit');
    } else if (ev.type === 'level_complete') {
      audio.playWin();
      portal.score(ev.totalScore, snap.level.id);
      portal.over(ev.totalScore, snap.level.id);
      openEndModal(true, snap);
    } else if (ev.type === 'level_failed') {
      audio.playLose();
      portal.over(ev.totalScore, snap.level.id);
      openEndModal(false, snap);
    }
  }
}

function openEndModal(won, snap) {
  dom.launchBanner.hidden = true;
  dom.endModal.hidden = false;

  if (won) {
    dom.endTitle.textContent = snap.level.id >= engine.maxLevel ? 'TOUGE KING!' : 'STAGE CLEAR!';
    dom.endTitle.dataset.state = 'win';
    dom.endStars.textContent = '★'.repeat(snap.starsEarned) + '☆'.repeat(3 - snap.starsEarned);
    dom.endSub.textContent = `${snap.level.name} • +${snap.coinsEarned} Drift Coins`;
    dom.btnEndPrimary.textContent =
      snap.level.id < engine.maxLevel ? `Stage ${snap.level.id + 1} ▶` : 'Replay Finale ↻';
    dom.btnEndPrimary.dataset.action = snap.level.id < engine.maxLevel ? 'next' : 'retry';
  } else {
    dom.endTitle.textContent = snap.failReason === 'timeout' ? 'TIME EXPIRED' : 'SCORE SHORTFALL';
    dom.endTitle.dataset.state = 'lose';
    dom.endStars.textContent = '☆☆☆';
    const gap = Math.max(0, snap.level.targetScore - snap.totalScore);
    dom.endSub.textContent =
      snap.failReason === 'timeout'
        ? `Ran out of time at ${Math.round(snap.progress * 100)}% • +${snap.coinsEarned} Coins`
        : `Need ${gap.toLocaleString()} more drift pts • +${snap.coinsEarned} Coins`;
    dom.btnEndPrimary.textContent = 'Retry Stage ↻';
    dom.btnEndPrimary.dataset.action = 'retry';
  }

  dom.endStats.innerHTML = `
    <span>Drift Score</span><span class="stat-val">${snap.totalScore.toLocaleString()}</span>
    <span>Target Score</span><span class="stat-val">${snap.level.targetScore.toLocaleString()}</span>
    <span>Apex Clips</span><span class="stat-val">${snap.apexClips}</span>
    <span>Wall Kisses / Hits</span><span class="stat-val">${snap.wallKisses} / ${snap.wallHits}</span>
  `;
}

function renderLevelsModal() {
  dom.levelsList.innerHTML = '';
  for (const ch of engine.levelsData.chapters) {
    const title = document.createElement('div');
    title.className = 'chapter-title';
    title.textContent = `CH ${ch.id} • ${ch.name}`;
    dom.levelsList.appendChild(title);

    const grid = document.createElement('div');
    grid.className = 'levels-grid';
    const chLevels = engine.levelsData.levels.filter((l) => l.chapter === ch.id);

    for (const lvl of chLevels) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `lvl-btn${lvl.id === engine.level.id ? ' active' : ''}`;
      const locked = lvl.id > engine.save.unlockedLevel;
      btn.disabled = locked;
      const stars = engine.save.bestStars[String(lvl.id)] || 0;
      btn.innerHTML = `<span>${lvl.id}</span><span class="lvl-stars">${locked ? '🔒' : '★'.repeat(stars) + '☆'.repeat(3 - stars)}</span>`;
      btn.addEventListener('click', () => {
        audio.playClick();
        loadAndBuildLevel(lvl.id);
      });
      grid.appendChild(btn);
    }
    dom.levelsList.appendChild(grid);
  }
}

function renderGarageModal() {
  dom.garageCoins.innerHTML = `<span class="coin-badge">C</span>${engine.save.coins.toLocaleString()}`;
  dom.upgradesList.innerHTML = '';

  for (const [key, cfg] of Object.entries(engine.upgradesData.upgrades)) {
    const tier = engine.save.upgrades[key] || 0;
    const isMax = tier >= cfg.maxTier;
    const cost = isMax ? 0 : cfg.costs[tier];

    const row = document.createElement('div');
    row.className = 'upgrade-row';

    let pipsHtml = '';
    for (let i = 0; i < cfg.maxTier; i++) {
      pipsHtml += `<span class="pip${i < tier ? ' on' : ''}"></span>`;
    }

    row.innerHTML = `
      <div class="upgrade-info">
        <span class="upgrade-name">${cfg.label}</span>
        <span class="upgrade-desc">${cfg.description}</span>
        <div class="tier-pips">${pipsHtml}</div>
      </div>
      <button type="button" class="buy-btn" ${isMax || engine.save.coins < cost ? 'disabled' : ''}>
        ${isMax ? 'MAX' : `${cost} C`}
      </button>
    `;
    const btn = row.querySelector('.buy-btn');
    btn.addEventListener('click', () => {
      const res = engine.buyUpgrade(key);
      if (res.ok) {
        audio.playApexClip();
        renderGarageModal();
      }
    });
    dom.upgradesList.appendChild(row);
  }

  const renderCosmeticGrid = (container, items, ownedList, selectedId, onPick) => {
    container.innerHTML = '';
    for (const item of items) {
      const owned = ownedList.includes(item.id);
      const selected = selectedId === item.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `paint-btn${selected ? ' selected' : ''}`;
      btn.innerHTML = `
        <span class="paint-dot" style="background:${item.swatch}"></span>
        <span class="paint-meta">
          <span>${item.name}</span>
          <span class="paint-cost">${selected ? 'EQUIPPED' : owned ? 'SELECT' : `${item.cost} C`}</span>
        </span>
      `;
      btn.addEventListener('click', () => onPick(item.id));
      container.appendChild(btn);
    }
  };

  renderCosmeticGrid(
    dom.paintsGrid,
    engine.upgradesData.paints,
    engine.save.ownedPaints,
    engine.save.selectedPaint,
    (id) => {
      const res = engine.buyOrSelectPaint(id);
      if (res.ok) {
        audio.playClick();
        scene3d.applyPaint(engine.getSelectedPaint());
        renderGarageModal();
      }
    }
  );

  renderCosmeticGrid(
    dom.wheelsGrid,
    engine.upgradesData.wheels,
    engine.save.ownedWheels,
    engine.save.selectedWheel,
    (id) => {
      const res = engine.buyOrSelectWheel(id);
      if (res.ok) {
        audio.playClick();
        scene3d.applyWheel(engine.getSelectedWheel());
        renderGarageModal();
      }
    }
  );

  renderCosmeticGrid(
    dom.underglowGrid,
    engine.upgradesData.underglow,
    engine.save.ownedUnderglow,
    engine.save.selectedUnderglow,
    (id) => {
      const res = engine.buyOrSelectUnderglow(id);
      if (res.ok) {
        audio.playClick();
        scene3d.applyUnderglow(engine.getSelectedUnderglow());
        renderGarageModal();
      }
    }
  );
}

function bindControls() {
  const bindHold = (btn, prop) => {
    const down = (e) => {
      e.preventDefault();
      startIfReady();
      engine.setInput({ [prop]: true });
      btn.classList.add('active');
    };
    const up = (e) => {
      e.preventDefault();
      engine.setInput({ [prop]: false });
      btn.classList.remove('active');
    };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointerleave', up);
    btn.addEventListener('pointercancel', up);
  };

  bindHold(dom.btnLeft, 'left');
  bindHold(dom.btnRight, 'right');
  bindHold(dom.btnDrift, 'handbrake');

  // One-click NOS trigger (>= 50% required -> burns automatically to 0% -> then refills)
  dom.btnBoost.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    startIfReady();
    engine.triggerNitro();
  });

  // Tap & hold anywhere on the 3D track screen activates DRIFT MODE (+ optional smooth drag steer!)
  dom.stage.addEventListener('pointerdown', (e) => {
    startIfReady();
    dragPointerId = e.pointerId;
    dragStartX = e.clientX;
    engine.setInput({ handbrake: true });
    dom.btnDrift.classList.add('active');
  });
  dom.stage.addEventListener('pointermove', (e) => {
    if (dragPointerId !== e.pointerId) return;
    const dx = e.clientX - dragStartX;
    const steer = Math.max(-1, Math.min(1, dx / 48));
    engine.setInput({ analogSteer: steer });
  });
  const endDrag = (e) => {
    if (dragPointerId !== e.pointerId) return;
    dragPointerId = null;
    engine.setInput({ analogSteer: 0, handbrake: false });
    dom.btnDrift.classList.remove('active');
  };
  dom.stage.addEventListener('pointerup', endDrag);
  dom.stage.addEventListener('pointercancel', endDrag);

  dom.launchBanner.addEventListener('click', () => startIfReady());

  // Desktop keyboard controls
  window.addEventListener('keydown', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      startIfReady();
      engine.setInput({ left: true });
      dom.btnLeft.classList.add('active');
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      startIfReady();
      engine.setInput({ right: true });
      dom.btnRight.classList.add('active');
    } else if (e.code === 'Space') {
      e.preventDefault();
      startIfReady();
      engine.setInput({ handbrake: true });
      dom.btnDrift.classList.add('active');
    } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      startIfReady();
      engine.triggerNitro();
    } else if (e.code === 'Escape' && engine.run.status === 'running') {
      engine.pauseRun();
      dom.pauseModal.hidden = false;
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      engine.setInput({ left: false });
      dom.btnLeft.classList.remove('active');
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      engine.setInput({ right: false });
      dom.btnRight.classList.remove('active');
    } else if (e.code === 'Space') {
      engine.setInput({ handbrake: false });
      dom.btnDrift.classList.remove('active');
    }
  });

  // Safety: auto-pause & release inputs on tab switch or window blur
  const releaseAll = () => {
    if (!engine) return;
    engine.clearInputs();
    dom.btnLeft.classList.remove('active');
    dom.btnRight.classList.remove('active');
    dom.btnDrift.classList.remove('active');
    dragPointerId = null;
  };
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && engine && engine.run.status === 'running') {
      releaseAll();
      engine.pauseRun();
      dom.pauseModal.hidden = false;
    }
  });

  // HUD & Modal buttons
  dom.btnSound.addEventListener('click', () => {
    audio.unlock();
    const muted = audio.toggleMute();
    dom.btnSound.textContent = muted ? '🔇' : '🔊';
  });

  dom.btnLevels.addEventListener('click', () => {
    audio.unlock();
    audio.playClick();
    if (engine.run.status === 'running') engine.pauseRun();
    renderLevelsModal();
    dom.levelsModal.hidden = false;
  });
  dom.btnCloseLevels.addEventListener('click', () => {
    audio.playClick();
    dom.levelsModal.hidden = true;
    if (engine.run.status === 'paused') engine.resumeRun();
  });

  dom.btnGarage.addEventListener('click', () => {
    audio.unlock();
    audio.playClick();
    if (engine.run.status === 'running') engine.pauseRun();
    renderGarageModal();
    dom.garageModal.hidden = false;
  });
  dom.btnCloseGarage.addEventListener('click', () => {
    audio.playClick();
    dom.garageModal.hidden = true;
    if (engine.run.status === 'paused') engine.resumeRun();
  });

  dom.btnPause.addEventListener('click', () => {
    audio.playClick();
    if (engine.run.status === 'running') {
      engine.pauseRun();
      dom.pauseModal.hidden = false;
    }
  });
  dom.btnResume.addEventListener('click', () => {
    audio.playClick();
    dom.pauseModal.hidden = true;
    engine.resumeRun();
  });
  dom.btnPauseRetry.addEventListener('click', () => {
    audio.playClick();
    loadAndBuildLevel(engine.level.id);
  });

  dom.btnEndGarage.addEventListener('click', () => {
    audio.playClick();
    dom.endModal.hidden = true;
    renderGarageModal();
    dom.garageModal.hidden = false;
  });
  dom.btnEndPrimary.addEventListener('click', () => {
    audio.playClick();
    const action = dom.btnEndPrimary.dataset.action;
    if (action === 'next' && engine.level.id < engine.maxLevel) {
      loadAndBuildLevel(engine.level.id + 1);
    } else {
      loadAndBuildLevel(engine.level.id);
    }
  });
}

function animate(ts) {
  requestAnimationFrame(animate);
  if (!engine) return;

  const rawDt = lastTime ? (ts - lastTime) / 1000 : 0.016;
  lastTime = ts;
  const frameDt = Math.min(Math.max(rawDt, 0.001), 0.05);
  elapsedSec += frameDt;

  // Fixed 120Hz physics sub-stepping eliminates variable-frame jitter completely!
  simAccumulator = Math.min(0.06, simAccumulator + frameDt);
  let snapshot = engine.getSnapshot();
  while (simAccumulator >= FIXED_DT) {
    simAccumulator -= FIXED_DT;
    const stepRes = engine.step(FIXED_DT);
    snapshot = stepRes.snapshot;
    if (stepRes.events.length > 0) {
      handleEvents(stepRes.events, snapshot);
    }
  }

  updateHud(snapshot);
  scene3d.render(snapshot, frameDt, elapsedSec);

  const active = snapshot.status === 'running';
  const speedRatio = snapshot.speed / Math.max(1, snapshot.level.baseSpeed);
  const slipRatio = Math.min(1, snapshot.slipDeg / 55);
  audio.updateContinuous(
    active,
    speedRatio,
    slipRatio,
    snapshot.isDrifting,
    snapshot.chapter.rain,
    snapshot.isBoosting
  );
}

async function boot() {
  try {
    dom.splashFill.style.width = '18%';
    const [levelsRes, upgradesRes] = await Promise.all([
      fetch('./data/levels.json'),
      fetch('./data/upgrades.json'),
    ]);
    if (!levelsRes.ok || !upgradesRes.ok) {
      throw new Error('Failed to load game configuration JSON');
    }
    const [levelsData, upgradesData] = await Promise.all([
      levelsRes.json(),
      upgradesRes.json(),
    ]);

    dom.splashFill.style.width = '30%';
    dom.splashLabel.textContent = 'LOADING 3D MODELS...';

    await scene3d.loadAssets((ratio) => {
      const pct = Math.round(30 + ratio * 65);
      dom.splashFill.style.width = `${pct}%`;
      dom.splashLabel.textContent = `LOADING 3D ASSETS ${pct}%`;
    });

    engine = new DriftEngine(levelsData, upgradesData, window.localStorage);
    bindControls();
    loadAndBuildLevel(engine.save.unlockedLevel, false);

    dom.splashFill.style.width = '100%';
    dom.splashLabel.textContent = 'READY TO DRIFT!';
    portal.ready();

    requestAnimationFrame(animate);

    setTimeout(() => {
      dom.splash.classList.add('fade-out');
      engine.startRun();
      showAutoDriveHint();
      setTimeout(() => {
        dom.splash.hidden = true;
      }, 400);
    }, 280);
  } catch (err) {
    dom.splashLabel.textContent = `LOAD ERROR: ${err.message}`;
    console.error('[ApexDrift] Boot failed:', err);
  }
}

boot();
