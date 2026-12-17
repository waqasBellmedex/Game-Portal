import { SiegeEngine, sanitizeSave, AMMO_STATS } from './core/SiegeEngine.js';
import { SiegeAudio } from './presentation/SiegeAudio.js';
import { PortalBridge } from './presentation/PortalBridge.js';
import { SiegeRenderer } from './presentation/SiegeRenderer.js';

const STORAGE_KEY = 'jazz_monkey_mango_siege_v1';
const MIN_SPLASH_MS = 950;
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

  const engine = new SiegeEngine(levels, startSave);
  const audio = new SiegeAudio();
  audio.muted = engine.muted;
  const bridge = new PortalBridge();

  const $ = (id) => document.getElementById(id);
  const els = {
    splash: $('loading-splash'),
    canvas: $('game-canvas'),
    levelBtn: $('level-btn'),
    scorePill: $('score-pill'),
    starsHud: $('stars-hud'),
    soundBtn: $('sound-btn'),
    restartBtn: $('restart-btn'),
    zoomInBtn: $('zoom-in-btn'),
    zoomOutBtn: $('zoom-out-btn'),
    ammoBanner: $('ammo-banner'),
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

  let endTimer = 0;
  const persist = () => writeSave(engine.exportSave());

  const syncHud = () => {
    els.levelBtn.textContent = `LV ${engine.level.id} ▾`;
    els.scorePill.textContent = `SCORE ${engine.score}`;
    els.soundBtn.textContent = engine.muted ? '🔇' : '🔊';
    const [s1, s2, s3] = engine.level.starScores;
    const liveStars = engine.score >= s3 ? 3 : engine.score >= s2 ? 2 : engine.score >= s1 ? 1 : 0;
    els.starsHud.innerHTML = [1, 2, 3]
      .map((n) => `<span class="${n <= liveStars ? 'on' : 'off'}">★</span>`)
      .join('');

    if (engine.projectiles.length > 0) {
      const p = engine.projectiles.find((item) => item.alive);
      if (p && !p.abilityUsed && p.kind !== 'chappal') {
        const st = AMMO_STATS[p.kind];
        els.ammoBanner.textContent = `TAP SCREEN NOW → ${st.power.toUpperCase()}!`;
      } else {
        els.ammoBanner.textContent = `MONKEYS LEFT: ${engine.aliveMonkeys}`;
      }
    } else if (engine.loadedAmmo) {
      const st = AMMO_STATS[engine.loadedAmmo];
      els.ammoBanner.textContent = `${st.name.toUpperCase()} • ${st.power} • DRAG SLINGSHOT`;
    } else {
      els.ammoBanner.textContent = `MONKEYS LEFT: ${engine.aliveMonkeys}`;
    }
  };

  const loadLevel = (id) => {
    clearTimeout(endTimer);
    els.endModal.hidden = true;
    engine.loadLevel(id);
    renderer.resetCamera();
    renderer.paused = false;
    syncHud();
    persist();
  };

  const showEnd = (won) => {
    const isLast = engine.level.id >= engine.levels.length;
    els.endTitle.textContent = won ? 'MANGOES SAVED!' : 'MONKEYS ESCAPED!';
    els.endTitle.dataset.state = won ? 'win' : 'lose';
    if (won) {
      const r = engine.lastResult;
      els.endStars.innerHTML = [1, 2, 3]
        .map((n) => `<span class="${n <= r.stars ? 'on' : 'off'}">★</span>`)
        .join('');
      els.endSub.textContent = `Score: ${r.score}${r.unused > 0 ? ` (+${r.ammoBonus} unused ammo)` : ''}`;
      els.primary.textContent = isLast ? 'Play Again ▶' : `Level ${engine.level.id + 1} ▶`;
      els.secondary.textContent = 'Replay for 3★';
    } else {
      els.endStars.innerHTML = '';
      els.endSub.textContent = `Score: ${engine.score} • Try a higher arc or tap mid-air!`;
      els.primary.textContent = 'Retry Level ↻';
      els.secondary.textContent = 'Select Level';
    }
    els.endModal.hidden = false;
  };

  const renderer = new SiegeRenderer(els.canvas, engine, {
    audio,
    onHud: syncHud,
    onEnd: (won) => {
      persist();
      clearTimeout(endTimer);
      if (won) {
        bridge.score(engine.score, engine.level.id);
        endTimer = window.setTimeout(() => showEnd(true), 850);
      } else {
        bridge.over(engine.score, engine.level.id);
        endTimer = window.setTimeout(() => showEnd(false), 600);
      }
    },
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
          loadLevel(lvl.id);
        });
      }
      els.levelsGrid.appendChild(b);
    }
  };

  els.levelBtn.addEventListener('click', () => {
    renderLevels();
    renderer.paused = true;
    els.levelsModal.hidden = false;
  });
  els.levelsClose.addEventListener('click', () => {
    els.levelsModal.hidden = true;
    renderer.paused = false;
  });
  els.restartBtn.addEventListener('click', () => loadLevel(engine.level.id));
  els.zoomInBtn.addEventListener('click', () => renderer.zoomBy(0.22));
  els.zoomOutBtn.addEventListener('click', () => renderer.zoomBy(-0.22));
  els.soundBtn.addEventListener('click', () => {
    engine.muted = !engine.muted;
    audio.muted = engine.muted;
    syncHud();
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
      renderer.paused = true;
      els.levelsModal.hidden = false;
    }
  });

  syncHud();
  bridge.ready();

  const wait = Math.max(0, MIN_SPLASH_MS - (performance.now() - bootStart));
  window.setTimeout(() => {
    els.splash.classList.add('fade-out');
    window.setTimeout(() => els.splash.remove(), 360);
  }, wait);
}

boot().catch((err) => {
  console.error('Monkey Mango Siege boot failed:', err);
});
