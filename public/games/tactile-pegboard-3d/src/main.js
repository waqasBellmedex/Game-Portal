import { PegEngine, sanitizeSave, COSTS } from './core/PegEngine.js';
import { PegAudio } from './presentation/PegAudio.js';
import { PortalBridge } from './presentation/PortalBridge.js';
import { PegScene3D, BAND_CSS } from './presentation/PegScene3D.js';

const STORAGE_KEY = 'jazz_tactile_pegboard_v1';
const MIN_SPLASH_MS = 1100;
const bootStart = performance.now();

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

function fmtTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

async function boot() {
  const res = await fetch('./data/levels.json');
  if (!res.ok) throw new Error(`Failed to load levels.json: HTTP ${res.status}`);
  const { levels } = await res.json();

  const save = sanitizeSave(readSave(), levels.length);
  const urlLevel = Number.parseInt(new URLSearchParams(window.location.search).get('level') || '', 10);
  const startSave =
    Number.isInteger(urlLevel) && urlLevel >= 1 && urlLevel <= save.maxUnlockedLevel
      ? { ...save, level: urlLevel }
      : save;

  const engine = new PegEngine(levels, startSave);
  const audio = new PegAudio();
  audio.muted = engine.muted;
  const bridge = new PortalBridge();

  const $ = (id) => document.getElementById(id);
  const els = {
    splash: $('loading-splash'),
    stage: $('stage-3d'),
    levelPill: $('level-pill'),
    timerPill: $('timer-pill'),
    starsPill: $('stars-pill'),
    coinsPill: $('coins-pill'),
    soundBtn: $('sound-btn'),
    goal: $('goal-canvas'),
    undo: $('btn-undo'),
    restart: $('btn-restart'),
    hint: $('btn-hint'),
    toast: $('toast'),
    levelsModal: $('levels-modal'),
    levelsGrid: $('levels-grid'),
    levelsClose: $('levels-close'),
    endModal: $('end-modal'),
    endTitle: $('end-title'),
    endStars: $('end-stars'),
    endSub: $('end-sub'),
    primary: $('btn-primary'),
    secondary: $('btn-secondary'),
  };

  let toastTimer = 0;
  let endTimer = 0;
  let lastTimerText = '';
  let lastStarsOn = -1;

  const toast = (msg) => {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => els.toast.classList.remove('show'), 1700);
  };

  const persist = () => writeSave(engine.exportSave());

  const drawGoal = () => {
    const lvl = engine.level;
    const c = els.goal;
    const ctx = c.getContext('2d');
    const W = c.width;
    ctx.clearRect(0, 0, W, W);
    const pad = 20;
    const N = lvl.grid;
    const step = (W - pad * 2) / (N - 1);
    const pt = (i) => [pad + (i % N) * step, pad + Math.floor(i / N) * step];
    const blocked = new Set(lvl.blocked || []);
    for (let i = 0; i < N * N; i++) {
      const [x, y] = pt(i);
      if (blocked.has(i)) {
        ctx.strokeStyle = '#b3322c';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x - 6, y - 6);
        ctx.lineTo(x + 6, y + 6);
        ctx.moveTo(x + 6, y - 6);
        ctx.lineTo(x - 6, y + 6);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#c9b48d';
        ctx.beginPath();
        ctx.arc(x, y, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = 5;
    lvl.bands.forEach((band) => {
      ctx.strokeStyle = BAND_CSS[band.color] || '#444';
      ctx.globalAlpha = 0.92;
      for (const [a, b] of band.goal) {
        const [x1, y1] = pt(a);
        const [x2, y2] = pt(b);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    });
    ctx.globalAlpha = 1;
  };

  const syncStatic = () => {
    els.levelPill.textContent = `LV ${engine.level.id} ▾`;
    els.coinsPill.innerHTML = `<span class="coin"></span> ${engine.coins}`;
    els.soundBtn.textContent = engine.muted ? '🔇' : '🔊';
    els.undo.disabled = !engine.canUndo();
    els.hint.disabled = !engine.canHint();
  };

  const syncTimer = () => {
    const t = fmtTime(engine.timeLeft);
    if (t !== lastTimerText) {
      lastTimerText = t;
      els.timerPill.textContent = `⏱ ${t}`;
      els.timerPill.classList.toggle('low', engine.timeLeft <= 10 && engine.status === 'playing');
    }
    const on = engine.status === 'won' ? engine.lastResult.stars : engine.starsNow;
    if (on !== lastStarsOn) {
      lastStarsOn = on;
      [...els.starsPill.querySelectorAll('.star')].forEach((s, i) => s.classList.toggle('on', i < on));
    }
  };

  const loadLevel = (id) => {
    clearTimeout(endTimer);
    els.endModal.hidden = true;
    engine.loadLevel(id);
    scene.buildLevel();
    scene.lastStatus = 'playing';
    lastTimerText = '';
    lastStarsOn = -1;
    drawGoal();
    syncStatic();
    syncTimer();
    persist();
  };

  const showEnd = (won) => {
    els.endTitle.textContent = won ? 'LEVEL CLEAR!' : "Time's up!";
    els.endTitle.dataset.state = won ? 'win' : 'lose';
    const isLast = engine.level.id >= engine.levels.length;
    if (won) {
      const r = engine.lastResult;
      els.endStars.innerHTML = [1, 2, 3]
        .map((n) => `<span class="${n <= r.stars ? 'on' : 'off'}">★</span>`)
        .join('');
      els.endSub.textContent = `+${r.coinsGained} coins${r.parBonus ? ' • PERFECT MOVES!' : ''} • ${r.moves} move${r.moves === 1 ? '' : 's'}`;
      els.primary.textContent = isLast ? 'Play Again ▶' : `Level ${engine.level.id + 1} ▶`;
      els.secondary.textContent = 'Replay for more stars';
    } else {
      els.endStars.innerHTML = '';
      els.endSub.textContent = "Don't worry, retrying is free.";
      els.primary.textContent = 'Try again ↻';
      els.secondary.textContent = 'Choose level';
    }
    els.endModal.hidden = false;
  };

  const scene = new PegScene3D(els.stage, engine, {
    audio,
    onMoved: () => {
      syncStatic();
      persist();
    },
    onRejected: (reason) => {
      if (reason === 'blocked') toast('Blocked peg — route around it');
      else if (reason === 'collinear') toast('Pick a peg off the line to bend it');
      syncStatic();
    },
    onStatus: (status) => {
      syncStatic();
      persist();
      clearTimeout(endTimer);
      if (status === 'won') {
        const r = engine.lastResult;
        bridge.score(r.stars * 100 + Math.round(engine.timeLeft) * 2, engine.level.id);
        audio.playWin();
        endTimer = window.setTimeout(() => showEnd(true), 900);
      } else if (status === 'lost') {
        bridge.over(0, engine.level.id);
        audio.playLose();
        endTimer = window.setTimeout(() => showEnd(false), 450);
      }
    },
    onFrame: syncTimer,
  });

  const renderLevels = () => {
    els.levelsGrid.innerHTML = '';
    for (const lvl of engine.levels) {
      const b = document.createElement('button');
      b.type = 'button';
      const unlocked = lvl.id <= engine.maxUnlockedLevel;
      const st = engine.stars[String(lvl.id)] || 0;
      b.className = `lvl-btn${lvl.id === engine.level.id ? ' active' : ''}`;
      b.disabled = !unlocked;
      b.innerHTML = `<span>${unlocked ? lvl.id : '🔒'}</span><small>${unlocked ? '★'.repeat(st) : ''}</small>`;
      if (unlocked) {
        b.addEventListener('click', () => {
          els.levelsModal.hidden = true;
          scene.paused = false;
          loadLevel(lvl.id);
        });
      }
      els.levelsGrid.appendChild(b);
    }
  };

  els.levelPill.addEventListener('click', () => {
    renderLevels();
    scene.paused = true;
    els.levelsModal.hidden = false;
  });
  els.levelsClose.addEventListener('click', () => {
    els.levelsModal.hidden = true;
    scene.paused = false;
  });

  els.undo.addEventListener('click', () => {
    if (engine.undo()) {
      audio.playUndo();
      syncStatic();
      persist();
    } else {
      toast(engine.coins < COSTS.undo ? `Need ${COSTS.undo} coins` : 'Nothing to undo');
    }
  });
  els.restart.addEventListener('click', () => loadLevel(engine.level.id));
  els.hint.addEventListener('click', () => {
    if (!engine.canHint()) {
      toast(`Need ${COSTS.hint} coins`);
      return;
    }
    const m = engine.hint();
    if (!m) {
      toast('No hint found — try Undo');
      return;
    }
    scene.showHint(m);
    audio.playHint();
    syncStatic();
    persist();
  });
  els.soundBtn.addEventListener('click', () => {
    engine.muted = !engine.muted;
    audio.muted = engine.muted;
    syncStatic();
    persist();
  });

  els.primary.addEventListener('click', () => {
    if (engine.status === 'won') {
      const next = engine.level.id < engine.levels.length ? engine.level.id + 1 : 1;
      loadLevel(next);
    } else {
      loadLevel(engine.level.id);
    }
  });
  els.secondary.addEventListener('click', () => {
    if (engine.status === 'won') {
      loadLevel(engine.level.id);
    } else {
      els.endModal.hidden = true;
      renderLevels();
      scene.paused = true;
      els.levelsModal.hidden = false;
    }
  });

  drawGoal();
  syncStatic();
  syncTimer();
  bridge.ready();

  // Timer stays frozen behind the loading splash so the player never loses time while loading
  scene.paused = true;
  const wait = Math.max(0, MIN_SPLASH_MS - (performance.now() - bootStart));
  window.setTimeout(() => {
    scene.paused = !els.levelsModal.hidden;
    els.splash.classList.add('fade-out');
    window.setTimeout(() => els.splash.remove(), 380);
  }, wait);
}

boot().catch((err) => {
  console.error('Stretch Pegboard boot failed:', err);
});
