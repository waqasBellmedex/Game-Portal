import { BeastEngine } from './core/BeastEngine.js';
import { getMagCapacityForLevel, getNextMagUpgradeCost, parseSafeSave } from './core/SchemaValidator.js';
import { AudioEngine } from './presentation/AudioEngine.js';
import { CourtyardScene3D } from './presentation/CourtyardScene3D.js';
import { PortalBridge } from './presentation/PortalBridge.js';

const SAVE_KEY = 'bottle-and-beast:save:v1';

const el = {
  splash: document.getElementById('loading-splash'),
  splashFill: document.getElementById('splash-fill'),
  splashLabel: document.getElementById('splash-label'),
  splashRetry: document.getElementById('splash-retry'),
  stage: document.getElementById('stage-3d'),
  damageFlash: document.getElementById('damage-flash'),
  crackOverlay: document.getElementById('crack-overlay'),
  reticle: document.getElementById('reticle'),
  popups: document.getElementById('popups'),
  scoreText: document.getElementById('score-text'),
  comboPill: document.getElementById('combo-pill'),
  timerFill: document.getElementById('timer-fill'),
  timerText: document.getElementById('timer-text'),
  waveBadge: document.getElementById('wave-badge'),
  coinsText: document.getElementById('coins-text'),
  heartsRow: document.getElementById('hearts-row'),
  objBottles: document.getElementById('obj-bottles'),
  objFlying: document.getElementById('obj-flying'),
  objBeasts: document.getElementById('obj-beasts'),
  bossWrap: document.getElementById('boss-bar-wrap'),
  bossFill: document.getElementById('boss-fill'),
  bossLabel: document.getElementById('boss-label'),
  ammoText: document.getElementById('ammo-text'),
  btnReload: document.getElementById('btn-reload'),
  reloadInd: document.getElementById('reload-indicator'),
  btnPause: document.getElementById('btn-pause'),
  pauseModal: document.getElementById('pause-modal'),
  pauseStats: document.getElementById('pause-stats'),
  btnResume: document.getElementById('btn-resume'),
  btnOpenLevels: document.getElementById('btn-open-levels'),
  btnMute: document.getElementById('btn-mute'),
  btnRestartWave: document.getElementById('btn-restart-wave'),
  levelsModal: document.getElementById('levels-modal'),
  levelsCoins: document.getElementById('levels-coins'),
  levelsGrid: document.getElementById('levels-grid'),
  magUpgTitle: document.getElementById('mag-upg-title'),
  magUpgSub: document.getElementById('mag-upg-sub'),
  btnBuyMag: document.getElementById('btn-buy-mag'),
  btnCloseLevels: document.getElementById('btn-close-levels'),
  endModal: document.getElementById('end-modal'),
  endTitle: document.getElementById('end-title'),
  endStats: document.getElementById('end-stats'),
  btnEndPrimary: document.getElementById('btn-end-primary'),
  btnEndLevels: document.getElementById('btn-end-levels'),
  btnEndSecondary: document.getElementById('btn-end-secondary'),
};

function readSave(maxWave, maxMagLevel) {
  try {
    return parseSafeSave(window.localStorage.getItem(SAVE_KEY), maxWave, maxMagLevel);
  } catch {
    return parseSafeSave(null, maxWave, maxMagLevel);
  }
}

function writeSave(saveData) {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(saveData));
  } catch {
    // Ignore storage quota/privacy restrictions
  }
}

function formatTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function spawnPopup(text, clientX, clientY, kind = 'bottle') {
  const rect = el.stage.getBoundingClientRect();
  const node = document.createElement('div');
  node.className = `popup ${kind}`;
  node.textContent = text;
  node.style.left = `${Math.max(46, Math.min(rect.width - 46, clientX - rect.left))}px`;
  node.style.top = `${Math.max(70, Math.min(rect.height - 90, clientY - rect.top))}px`;
  el.popups.appendChild(node);
  window.setTimeout(() => node.remove(), 800);
}

let scene3d = null;
let engine = null;
let audio = null;
let bridge = null;
let save = { highestWave: 1, bestScore: 0, coins: 0, magLevel: 0, muted: false };
let paused = false;
let lastFrameMs = 0;
let rafId = 0;
let activePointerId = null;
let reticleTimer = 0;
let flashTimer = 0;
let crackTimer = 0;
let endReported = false;
let elapsedVisual = 0;
let waveCoinsCommitted = 0;

function syncWaveCoinsToSave() {
  if (!engine) return;
  const delta = engine.waveCoins - waveCoinsCommitted;
  if (delta > 0) {
    save.coins += delta;
    waveCoinsCommitted = engine.waveCoins;
    writeSave(save);
  }
}

function startWave(waveNum, keepScore = false) {
  syncWaveCoinsToSave();
  waveCoinsCommitted = 0;
  endReported = false;
  paused = false;
  el.pauseModal.hidden = true;
  el.levelsModal.hidden = true;
  el.endModal.hidden = true;
  engine.loadWave(waveNum, keepScore);
  updateHud(engine.getSnapshot());
}

function showReticle(clientX, clientY, ricochet = false) {
  const rect = el.stage.getBoundingClientRect();
  el.reticle.style.left = `${clientX - rect.left}px`;
  el.reticle.style.top = `${clientY - rect.top}px`;
  el.reticle.classList.toggle('ricochet', ricochet);
  el.reticle.classList.add('show');
  window.clearTimeout(reticleTimer);
  reticleTimer = window.setTimeout(() => el.reticle.classList.remove('show'), 220);
}

function triggerDamageFlash() {
  el.damageFlash.classList.add('active');
  window.clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => el.damageFlash.classList.remove('active'), 240);
}

function triggerGlassCrack() {
  if (!el.crackOverlay) return;
  el.crackOverlay.classList.add('show');
  window.clearTimeout(crackTimer);
  crackTimer = window.setTimeout(() => el.crackOverlay.classList.remove('show'), 90);
}

function updateHud(snap) {
  syncWaveCoinsToSave();
  el.scoreText.textContent = snap.score.toLocaleString();
  el.comboPill.textContent = `x${snap.combo}`;
  el.comboPill.classList.toggle('hot', snap.combo >= 3);
  el.waveBadge.textContent = `W${snap.wave} ▾`;
  el.coinsText.textContent = save.coins.toLocaleString();
  el.timerText.textContent = formatTime(snap.timeLeft);
  const pct = Math.max(0, Math.min(100, (snap.timeLeft / Math.max(1, snap.timerSeconds)) * 100));
  el.timerFill.style.width = `${pct}%`;
  el.timerFill.classList.toggle('low', snap.timeLeft <= 10);

  let heartsHtml = '';
  for (let i = 0; i < snap.maxHearts; i++) {
    heartsHtml += `<span class="heart${i >= snap.hearts ? ' lost' : ''}">♥</span>`;
  }
  if (el.heartsRow.innerHTML !== heartsHtml) el.heartsRow.innerHTML = heartsHtml;

  el.objBottles.textContent = `GREEN ${Math.min(snap.courtyardShattered, snap.courtyardQuota)}/${snap.courtyardQuota}`;
  el.objFlying.hidden = snap.flyingQuota <= 0;
  el.objFlying.textContent = `FLY ${Math.min(snap.flyingShattered, snap.flyingQuota)}/${snap.flyingQuota}`;

  const evilsLeft = snap.sawRemaining + snap.oniRemaining + snap.turtleRemaining;
  if (evilsLeft > 0) {
    el.objBeasts.hidden = false;
    el.objBeasts.textContent = `EVILS ${evilsLeft}`;
  } else {
    el.objBeasts.hidden = true;
  }

  // Boss / active threat HP bar priority: Oni > Saw > Dragon Turtle
  if (snap.oniActive) {
    el.bossWrap.hidden = false;
    el.bossLabel.textContent = snap.oniActive.firingLaser
      ? 'ONI EYE LASER!'
      : snap.oniActive.isBoss
        ? 'ONI LORD'
        : 'ONI HEAD';
    el.bossFill.style.width = `${Math.max(0, (snap.oniActive.hp / snap.oniActive.maxHp) * 100)}%`;
  } else if (snap.sawActive) {
    el.bossWrap.hidden = false;
    el.bossLabel.textContent = 'FLYING SAW';
    el.bossFill.style.width = `${Math.max(0, (snap.sawActive.hp / snap.sawActive.maxHp) * 100)}%`;
  } else if (snap.turtleActive) {
    el.bossWrap.hidden = false;
    el.bossLabel.textContent = snap.turtleActive.breathingFire ? 'DRAGON 🔥 FIRE!' : 'FIRE DRAGON';
    el.bossFill.style.width = `${Math.max(0, (snap.turtleActive.hp / snap.turtleActive.maxHp) * 100)}%`;
  } else {
    el.bossWrap.hidden = true;
  }

  el.ammoText.textContent = `${snap.ammo} / ${snap.magSize}`;
  el.ammoText.classList.toggle('low', snap.ammo <= 3);
  el.btnReload.disabled = snap.reloading || snap.ammo >= snap.magSize || snap.state !== 'playing';
  el.reloadInd.hidden = !snap.reloading;
}

function renderLevelsModal() {
  if (!engine) return;
  syncWaveCoinsToSave();
  el.levelsCoins.innerHTML = `Coins: <strong>${save.coins.toLocaleString()}</strong> • Unlocked: ${save.highestWave}/${engine.totalWaves}`;

  const curCap = getMagCapacityForLevel(engine.config, save.magLevel);
  const nextCost = getNextMagUpgradeCost(engine.config, save.magLevel);
  if (nextCost === null) {
    el.magUpgTitle.textContent = `MAG ${curCap} (MAX)`;
    el.magUpgSub.textContent = 'Fully upgraded!';
    el.btnBuyMag.textContent = 'MAXED';
    el.btnBuyMag.disabled = true;
  } else {
    const nextCap = curCap + engine.config.magStep;
    el.magUpgTitle.textContent = `MAG ${curCap} → ${nextCap}`;
    el.magUpgSub.textContent = `+${engine.config.magStep} rounds per reload`;
    el.btnBuyMag.textContent = `${nextCost.toLocaleString()} ●`;
    el.btnBuyMag.disabled = save.coins < nextCost;
  }

  el.levelsGrid.innerHTML = '';
  for (const w of engine.data.waves) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `lvl-btn${w.wave === engine.currentWave.wave ? ' active' : ''}`;
    const unlocked = w.wave <= save.highestWave;
    btn.disabled = !unlocked;

    const tags = [];
    if (w.turtle.enabled) tags.push('🐉');
    if (w.saw.enabled) tags.push('⚙');
    if (w.oni.enabled) tags.push(w.oni.isBoss ? '👑' : '👹');
    const sub = unlocked ? (tags.length ? tags.join('') : '🍾') : '🔒';
    btn.innerHTML = `<span>${w.wave}</span><span class="lvl-sub">${sub}</span>`;
    btn.addEventListener('click', () => {
      if (!unlocked) return;
      startWave(w.wave, false);
    });
    el.levelsGrid.appendChild(btn);
  }
}

function openLevelsModal() {
  if (!engine) return;
  paused = true;
  el.pauseModal.hidden = true;
  renderLevelsModal();
  el.levelsModal.hidden = false;
}

function closeLevelsModal() {
  el.levelsModal.hidden = true;
  if (engine && engine.state === 'playing' && el.endModal.hidden) {
    paused = false;
  }
}

function handleEndState(snap) {
  if (endReported) return;
  endReported = true;
  paused = false;
  el.pauseModal.hidden = true;
  el.levelsModal.hidden = true;
  syncWaveCoinsToSave();

  if (snap.score > save.bestScore) save.bestScore = snap.score;
  if (snap.state === 'wave_clear') {
    // Permanently unlock next level in localStorage — stays open!
    save.highestWave = Math.max(save.highestWave, Math.min(snap.totalWaves, snap.wave + 1));
    writeSave(save);
    audio.playWaveClear();
    bridge.score(snap.score, snap.wave);
    el.endTitle.textContent = `LEVEL ${snap.wave} CLEAR!`;
    el.endTitle.dataset.tone = 'win';
    el.endStats.innerHTML = `Score: <strong>${snap.score.toLocaleString()}</strong> • +${snap.waveCoins} coins<br>Total Coins: <strong>${save.coins.toLocaleString()}</strong> • Level ${snap.wave + 1} Unlocked!`;
    el.btnEndPrimary.textContent = `Level ${snap.wave + 1} ▶`;
    el.btnEndPrimary.onclick = () => startWave(snap.wave + 1, true);
    el.btnEndSecondary.hidden = true;
  } else if (snap.state === 'victory') {
    save.highestWave = snap.totalWaves;
    writeSave(save);
    audio.playWaveClear();
    bridge.over(snap.score, snap.wave);
    el.endTitle.textContent = 'CURSE BROKEN!';
    el.endTitle.dataset.tone = 'win';
    el.endStats.innerHTML = `Final Score: <strong>${snap.score.toLocaleString()}</strong> • Accuracy: ${snap.accuracy}%<br>All 12 levels cleared! Coins: <strong>${save.coins.toLocaleString()}</strong>`;
    el.btnEndPrimary.textContent = 'Play Again';
    el.btnEndPrimary.onclick = () => startWave(1, false);
    el.btnEndSecondary.hidden = true;
  } else {
    writeSave(save);
    audio.playGameOver();
    bridge.over(snap.score, snap.wave);
    el.endTitle.textContent = snap.failReason === 'timeout' ? 'TIME EXPIRED!' : 'GATE BREACHED!';
    el.endTitle.dataset.tone = 'lose';
    el.endStats.innerHTML = `Level ${snap.wave} • Score: <strong>${snap.score.toLocaleString()}</strong><br>+${snap.waveCoins} coins saved • Total: ${save.coins.toLocaleString()}`;
    el.btnEndPrimary.textContent = `Retry Level ${snap.wave}`;
    el.btnEndPrimary.onclick = () => startWave(snap.wave, false);
    el.btnEndSecondary.hidden = false;
    el.btnEndSecondary.textContent = 'Restart Level 1';
    el.btnEndSecondary.onclick = () => startWave(1, false);
  }
  el.endModal.hidden = false;
}

function setPaused(nextPaused) {
  if (!engine || engine.state !== 'playing') return;
  paused = nextPaused;
  el.levelsModal.hidden = true;
  el.pauseModal.hidden = !paused;
  el.pauseStats.textContent = `Level ${engine.currentWave.wave} • Coins ${save.coins.toLocaleString()} • Best ${save.bestScore.toLocaleString()}`;
  el.btnMute.textContent = `Sound: ${save.muted ? 'OFF' : 'ON'}`;
}

function handleTapShot(clientX, clientY) {
  if (!engine || !scene3d || paused || engine.state !== 'playing') return;
  audio.unlock();

  const { hits, aimPoint } = scene3d.collectHitCandidates(clientX, clientY);
  const res = engine.fire(hits, paused);

  if (!res.fired) {
    if (res.outcome === 'reloading') audio.playReload();
    return;
  }

  audio.playShot();
  scene3d.triggerShotVfx(aimPoint, res.outcome);
  showReticle(clientX, clientY, res.outcome === 'saw_hit');

  if (res.outcome === 'bottle') {
    audio.playBottleShatter(res.combo);
    spawnPopup(`+${res.points}`, clientX, clientY, 'bottle');
    if (res.ammoBonus > 0) spawnPopup(`+${res.ammoBonus} AMMO`, clientX, clientY - 26, 'ammo');
  } else if (res.outcome === 'thrown_bottle') {
    audio.playBottleShatter(res.combo + 1);
    spawnPopup(`DEFLECT +${res.points}`, clientX, clientY, 'ammo');
  } else if (res.outcome === 'saw_crash') {
    audio.playSawCrash();
    spawnPopup(`CRASHED +${res.points}`, clientX, clientY, 'banish');
  } else if (res.outcome === 'saw_hit') {
    audio.playSawRicochet();
    spawnPopup(`PUSH +${res.points}`, clientX, clientY, 'ricochet');
  } else if (res.outcome === 'oni_banish') {
    audio.playBanish();
    spawnPopup(`${res.isBoss ? 'BOSS ' : ''}BANISHED +${res.points}`, clientX, clientY, 'banish');
  } else if (res.outcome === 'oni_hit') {
    audio.playEnemyHit(false);
    spawnPopup(`+${res.points}`, clientX, clientY, 'banish');
  } else if (res.outcome === 'turtle_banish') {
    audio.playBanish();
    spawnPopup(`CRUSHED +${res.points}`, clientX, clientY, 'banish');
  } else if (res.outcome === 'turtle_face') {
    audio.playEnemyHit(false);
    spawnPopup(`PUSH BACK +${res.points}`, clientX, clientY, 'bottle');
  } else if (res.outcome === 'turtle_shell') {
    audio.playEnemyHit(true);
    spawnPopup(`ARMOR +${res.points}`, clientX, clientY, 'ricochet');
  }

  if (res.autoReload) audio.playReload();

  const snap = engine.getSnapshot();
  updateHud(snap);
  bridge.score(snap.score, snap.wave);
  if (snap.state !== 'playing') handleEndState(snap);
}

function loop(nowMs) {
  rafId = window.requestAnimationFrame(loop);
  if (!lastFrameMs) lastFrameMs = nowMs;
  const dt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;

  if (engine && scene3d) {
    if (!paused) {
      elapsedVisual += dt;
      const events = engine.step(dt, paused);
      for (const ev of events) {
        if (ev.type === 'oni_spawn' || ev.type === 'oni_throw') audio.playOniRoar();
        if (ev.type === 'oni_laser_start') audio.playLaserBeam();
        if (ev.type === 'saw_spawn') audio.playSawRicochet();
        if (ev.type === 'dragon_fire_start') audio.playFireBlast();
        if (ev.type === 'player_hit') {
          if (ev.source === 'thrown_bottle') {
            audio.playGlassCrash();
            triggerGlassCrack();
          } else if (ev.source === 'dragon_fire') {
            audio.playFireBlast();
          } else if (ev.source === 'oni_laser') {
            audio.playLaserBeam();
            triggerGlassCrack();
          } else if (ev.source === 'saw') {
            audio.playSawCrash();
            triggerGlassCrack();
          } else {
            audio.playPlayerHurt();
            if (ev.source === 'oni') triggerGlassCrack();
          }
          scene3d.triggerDamageShake();
          triggerDamageFlash();
          const rect = el.stage.getBoundingClientRect();
          const msg =
            ev.source === 'thrown_bottle'
              ? 'BOTTLE HIT -1♥'
              : ev.source === 'dragon_fire'
                ? 'DRAGON FIRE -1♥'
                : ev.source === 'oni_laser'
                  ? 'EYE LASER -1♥'
                  : ev.source === 'saw'
                    ? 'SAW HIT -1♥'
                    : ev.source === 'oni'
                      ? 'ONI SLAM -1♥'
                      : 'BITE -1♥';
          spawnPopup(msg, rect.left + rect.width / 2, rect.top + rect.height * 0.48, 'hurt');
        }
      }
      const snap = engine.getSnapshot();
      scene3d.syncSnapshot(snap, dt, elapsedVisual);
      updateHud(snap);
      if (snap.state !== 'playing') handleEndState(snap);
    }
    scene3d.render();
  }
}

async function boot() {
  el.splashRetry.hidden = true;
  el.splashFill.style.width = '6%';
  el.splashLabel.textContent = 'LOADING DATA... 5%';

  try {
    const res = await fetch('./data/levels.json');
    if (!res.ok) throw new Error(`HTTP ${res.status} loading levels.json`);
    const levelsData = await res.json();

    const maxWaves = levelsData.waves?.length || 12;
    const maxMag = levelsData.config?.magUpgradeCosts?.length || 5;
    save = readSave(maxWaves, maxMag);
    engine = new BeastEngine(levelsData, Math.random, save.magLevel);

    // Optional ?wave=N query param (respects unlocked waves OR allows QA preview via &preview=1)
    try {
      const qs = new URLSearchParams(window.location.search);
      const wParam = parseInt(qs.get('wave') || '', 10);
      if (Number.isInteger(wParam) && wParam >= 1 && wParam <= engine.totalWaves) {
        engine.loadWave(wParam, false);
      }
    } catch {
      // Ignore malformed query string
    }

    audio = new AudioEngine(save.muted);
    bridge = new PortalBridge();

    if (scene3d) scene3d.dispose();
    el.stage.innerHTML = '';
    scene3d = new CourtyardScene3D(el.stage);

    await scene3d.loadAssets((progress) => {
      const pct = Math.round(10 + progress * 90);
      el.splashFill.style.width = `${pct}%`;
      el.splashLabel.textContent = `LOADING TEMPLE COURTYARD... ${pct}%`;
    });

    const snap = engine.getSnapshot();
    scene3d.syncSnapshot(snap, 0.016, 0);
    scene3d.render();
    updateHud(snap);

    el.splashFill.style.width = '100%';
    el.splashLabel.textContent = 'READY';
    window.setTimeout(() => el.splash.classList.add('fade-out'), 220);

    bridge.ready();
    lastFrameMs = 0;
    if (!rafId) rafId = window.requestAnimationFrame(loop);
  } catch (err) {
    el.splashLabel.textContent = `LOAD FAILED: ${err?.message || 'Check connection'}`;
    el.splashRetry.hidden = false;
  }
}

// Single-pointer tap-to-shoot (EC-5)
el.stage.addEventListener('pointerdown', (e) => {
  if (activePointerId !== null) return;
  activePointerId = e.pointerId;
  handleTapShot(e.clientX, e.clientY);
});
window.addEventListener('pointerup', (e) => {
  if (e.pointerId === activePointerId) activePointerId = null;
});
window.addEventListener('pointercancel', () => {
  activePointerId = null;
});

el.btnReload.addEventListener('click', () => {
  if (!engine) return;
  audio.unlock();
  if (engine.requestReload()) {
    audio.playReload();
    updateHud(engine.getSnapshot());
  }
});

el.waveBadge.addEventListener('click', () => openLevelsModal());
el.btnPause.addEventListener('click', () => setPaused(!paused));
el.btnResume.addEventListener('click', () => setPaused(false));
el.btnOpenLevels.addEventListener('click', () => openLevelsModal());
el.btnEndLevels.addEventListener('click', () => openLevelsModal());
el.btnCloseLevels.addEventListener('click', () => closeLevelsModal());

el.btnBuyMag.addEventListener('click', () => {
  if (!engine) return;
  const cost = getNextMagUpgradeCost(engine.config, save.magLevel);
  if (cost === null || save.coins < cost) return;
  save.coins -= cost;
  save.magLevel += 1;
  writeSave(save);
  engine.setMagLevel(save.magLevel);
  audio.playWaveClear();
  renderLevelsModal();
  updateHud(engine.getSnapshot());
});

el.btnMute.addEventListener('click', () => {
  save.muted = !save.muted;
  audio.setMuted(save.muted);
  writeSave(save);
  el.btnMute.textContent = `Sound: ${save.muted ? 'OFF' : 'ON'}`;
});
el.btnRestartWave.addEventListener('click', () => startWave(engine.currentWave.wave, false));

el.splashRetry.addEventListener('click', () => boot());
window.addEventListener('resize', () => scene3d?.resize());
window.addEventListener('blur', () => {
  activePointerId = null;
  if (engine?.state === 'playing' && el.splash.classList.contains('fade-out') && el.levelsModal.hidden) {
    setPaused(true);
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && engine?.state === 'playing' && el.splash.classList.contains('fade-out') && el.levelsModal.hidden) {
    setPaused(true);
  }
});

boot();
