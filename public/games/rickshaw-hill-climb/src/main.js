import {
  RickshawEngine,
  UPGRADE_DEFS,
  MAX_UPGRADE_LVL,
  SKINS,
} from './core/RickshawEngine.js';
import { RickshawAudio } from './presentation/RickshawAudio.js';
import { PortalBridge } from './presentation/PortalBridge.js';
import { RickshawRenderer } from './presentation/RickshawRenderer.js';

const STORAGE_KEY = 'jazz_rickshaw_hill_climb_v1';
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
  const res = await fetch('./data/tracks.json');
  if (!res.ok) throw new Error(`Failed to load tracks.json: HTTP ${res.status}`);
  const { tracks } = await res.json();

  const engine = new RickshawEngine(tracks, readSave());
  const audio = new RickshawAudio();
  audio.muted = engine.muted;
  const bridge = new PortalBridge();

  const $ = (id) => document.getElementById(id);
  const els = {
    splash: $('loading-splash'),
    canvas: $('game-canvas'),
    fuelFill: $('fuel-fill'),
    distPill: $('dist-pill'),
    coinsPill: $('coins-pill'),
    btnGarage: $('btn-garage'),
    btnSound: $('btn-sound'),
    btnBrake: $('btn-brake'),
    btnGas: $('btn-gas'),
    btnHorn: $('btn-horn'),
    garageModal: $('garage-modal'),
    garageCoins: $('garage-coins'),
    garageClose: $('garage-close'),
    garageBody: $('garage-body'),
    garageDrive: $('garage-drive'),
    endModal: $('end-modal'),
    endTitle: $('end-title'),
    endStats: $('end-stats'),
    btnRetry: $('btn-retry'),
    btnEndGarage: $('btn-end-garage'),
  };

  let activeTab = 'upgrades';
  let lastDistText = '';
  let lastCoins = -1;
  let endTimer = 0;

  const persist = () => writeSave(engine.exportSave());

  const SOUND_ON_SVG =
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#2A173B" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a9 9 0 0 1 0 14"/></svg>';
  const SOUND_OFF_SVG =
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#2A173B" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';

  const syncHud = () => {
    els.fuelFill.style.width = `${Math.max(0, Math.min(100, engine.fuel))}%`;
    const distText = `${engine.distanceMeters}m / ${engine.track.goalMeters}m`;
    if (distText !== lastDistText) {
      lastDistText = distText;
      els.distPill.textContent = distText;
    }
    if (engine.coins !== lastCoins) {
      lastCoins = engine.coins;
      els.coinsPill.innerHTML = `<span class="coin-dot"></span> ${engine.coins}`;
      els.garageCoins.innerHTML = `<span class="coin-dot"></span> ${engine.coins}`;
    }
    els.btnSound.innerHTML = engine.muted ? SOUND_OFF_SVG : SOUND_ON_SVG;
  };

  const renderGarage = () => {
    els.garageCoins.innerHTML = `<span class="coin-dot"></span> ${engine.coins}`;
    els.garageBody.innerHTML = '';

    if (activeTab === 'upgrades') {
      for (const u of UPGRADE_DEFS) {
        const lvl = engine.upgrades[u.key];
        const cost = engine.getUpgradeCost(u.key);
        const row = document.createElement('div');
        row.className = 'row-item';
        const pips = Array.from({ length: MAX_UPGRADE_LVL }, (_, i) => `<span class="pip${i < lvl ? ' on' : ''}"></span>`).join('');
        row.innerHTML = `
          <div class="row-info">
            <strong>${u.name} (Lv ${lvl}/${MAX_UPGRADE_LVL})</strong>
            <small>${u.desc}</small>
            <div class="lvl-pips">${pips}</div>
          </div>
          <button class="buy-btn" type="button" ${cost === null || engine.coins < cost ? 'disabled' : ''}>
            ${cost === null ? 'MAX' : `<span class="coin-dot"></span>${cost}`}
          </button>`;
        const btn = row.querySelector('button');
        btn.addEventListener('click', () => {
          if (engine.buyUpgrade(u.key)) {
            audio.playBuy();
            persist();
            syncHud();
            renderGarage();
          }
        });
        els.garageBody.appendChild(row);
      }
    } else if (activeTab === 'tracks') {
      for (const tr of engine.tracks) {
        const unlocked = engine.unlockedTracks.includes(tr.id);
        const selected = engine.selectedTrackId === tr.id;
        const best = engine.bestDistance[tr.id] || 0;
        const st = engine.stars[tr.id] || 0;
        const row = document.createElement('div');
        row.className = 'row-item';
        row.innerHTML = `
          <div class="row-info">
            <strong>${tr.name} ${st > 0 ? '★'.repeat(st) : ''}</strong>
            <small>${tr.subtitle} • Best: ${best}m</small>
          </div>
          <button class="buy-btn" type="button" ${!unlocked && engine.coins < tr.unlockCost ? 'disabled' : ''}>
            ${selected ? 'SELECTED' : unlocked ? 'SELECT' : `🔓 ${tr.unlockCost}`}
          </button>`;
        row.querySelector('button').addEventListener('click', () => {
          if (engine.unlockOrSelectTrack(tr.id)) {
            audio.playBuy();
            engine.startRun(tr.id);
            renderer.resetEffects();
            persist();
            syncHud();
            renderGarage();
          }
        });
        els.garageBody.appendChild(row);
      }
    } else if (activeTab === 'skins') {
      for (const sk of SKINS) {
        const unlocked = engine.unlockedSkins.includes(sk.id);
        const equipped = engine.equippedSkin === sk.id;
        const row = document.createElement('div');
        row.className = 'row-item';
        row.innerHTML = `
          <div class="row-info">
            <strong><span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:${sk.body};border:2px solid #3E2723;vertical-align:middle;margin-right:4px;"></span>${sk.name}</strong>
            <small>${equipped ? 'Equipped on your rickshaw' : unlocked ? 'Owned' : 'Unlock custom paint'}</small>
          </div>
          <button class="buy-btn" type="button" ${!unlocked && engine.coins < sk.cost ? 'disabled' : ''}>
            ${equipped ? 'EQUIPPED' : unlocked ? 'EQUIP' : `<span class="coin-dot" style="vertical-align:-2px;margin-right:4px;"></span>${sk.cost}`}
          </button>`;
        row.querySelector('button').addEventListener('click', () => {
          if (engine.unlockOrEquipSkin(sk.id)) {
            audio.playBuy();
            persist();
            syncHud();
            renderGarage();
          }
        });
        els.garageBody.appendChild(row);
      }
    } else if (activeTab === 'quests') {
      const quests = engine.activeQuests;
      if (quests.length === 0) {
        els.garageBody.innerHTML = '<div class="row-item"><strong>🏆 All Quests Completed!</strong></div>';
      } else {
        for (const q of quests) {
          const row = document.createElement('div');
          row.className = 'row-item';
          row.innerHTML = `
            <div class="row-info">
              <strong>🎯 ${q.label}</strong>
              <small>Reward: +${q.reward} Coins</small>
            </div>
            <span class="coin-pill"><span class="coin-dot"></span> +${q.reward}</span>`;
          els.garageBody.appendChild(row);
        }
      }
    }
  };

  const openGarage = () => {
    renderer.paused = true;
    engine.releaseAllInputs();
    els.endModal.hidden = true;
    renderGarage();
    els.garageModal.hidden = false;
  };

  const closeGarageAndDrive = () => {
    els.garageModal.hidden = true;
    if (engine.status !== 'playing') {
      engine.startRun();
      renderer.resetEffects();
    }
    renderer.paused = false;
    syncHud();
  };

  const renderer = new RickshawRenderer(els.canvas, engine, {
    audio,
    onHud: syncHud,
    onGameOver: (reason) => {
      persist();
      bridge.over(engine.distanceMeters, engine.track.id);
      clearTimeout(endTimer);
      endTimer = window.setTimeout(() => {
        els.endTitle.textContent = reason === 'flipped' ? 'FLIPPED OVER! 😵' : 'OUT OF PETROL! ⛽';
        els.endStats.innerHTML = `
          Distance: <b>${engine.distanceMeters}m</b> (Best: ${engine.bestDistance[engine.track.id] || 0}m)<br/>
          Coins Earned This Run: <b>+${engine.runCoins}</b><br/>
          Stunts & Flips: <b>${engine.runFlips}</b>
        `;
        els.endModal.hidden = false;
      }, 650);
    },
  });

  // Pedal controls (touch + pointer + keyboard)
  const bindPedal = (btn, key) => {
    const down = (e) => {
      e.preventDefault();
      btn.classList.add('pressed');
      engine.input[key] = true;
    };
    const up = () => {
      btn.classList.remove('pressed');
      engine.input[key] = false;
    };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('pointerleave', up);
  };
  bindPedal(els.btnGas, 'gas');
  bindPedal(els.btnBrake, 'brake');

  els.btnHorn.addEventListener('click', () => audio.playHorn());

  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      engine.input.gas = true;
      els.btnGas.classList.add('pressed');
    } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      engine.input.brake = true;
      els.btnBrake.classList.add('pressed');
    } else if (e.key === 'h' || e.key === 'H' || e.key === ' ') {
      audio.playHorn();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      engine.input.gas = false;
      els.btnGas.classList.remove('pressed');
    } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      engine.input.brake = false;
      els.btnBrake.classList.remove('pressed');
    }
  });
  window.addEventListener('blur', () => {
    engine.releaseAllInputs();
    els.btnGas.classList.remove('pressed');
    els.btnBrake.classList.remove('pressed');
  });

  // Garage & Modal buttons
  els.btnGarage.addEventListener('click', openGarage);
  els.garageClose.addEventListener('click', closeGarageAndDrive);
  els.garageDrive.addEventListener('click', closeGarageAndDrive);
  document.querySelectorAll('.tab-btn').forEach((tab) => {
    tab.addEventListener('click', () => {
      activeTab = tab.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((t) => t.classList.toggle('active', t === tab));
      renderGarage();
    });
  });

  els.btnSound.addEventListener('click', () => {
    engine.muted = !engine.muted;
    audio.muted = engine.muted;
    persist();
    syncHud();
  });

  els.btnRetry.addEventListener('click', () => {
    els.endModal.hidden = true;
    engine.startRun();
    renderer.resetEffects();
    renderer.paused = false;
    syncHud();
  });
  els.btnEndGarage.addEventListener('click', openGarage);

  renderer.resetEffects();
  syncHud();
  bridge.ready();

  const wait = Math.max(0, MIN_SPLASH_MS - (performance.now() - bootStart));
  window.setTimeout(() => {
    els.splash.classList.add('fade-out');
    window.setTimeout(() => els.splash.remove(), 360);
  }, wait);
}

boot().catch((err) => {
  console.error('Rickshaw Hill Climb boot failed:', err);
});
