import { BakraEngine, upgradeCost, clamp } from './core/BakraEngine.js';
import { BakraWorld } from './presentation/BakraWorld.js';
import { BakraAudio } from './presentation/BakraAudio.js';
import { PortalBridge } from './presentation/PortalBridge.js';

const SAVE_KEY = 'jazz_bakra_bhaag_gaya_v1';
const $ = (id) => document.getElementById(id);

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function persistSave(save) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors
  }
}

const HEART_SVG = '<svg class="hrt" viewBox="0 0 24 24" fill="#e8352e" stroke="#2a1526" stroke-width="2"><path d="M12 21s-7.5-4.8-9.5-9.2C1.1 8.6 3.1 5 6.8 5c2.1 0 3.7 1.1 5.2 2.8C13.5 6.1 15.1 5 17.2 5c3.7 0 5.7 3.6 4.3 6.8C19.5 16.2 12 21 12 21z"/></svg>';

async function boot() {
  const fill = $('splash-fill');
  if (fill) fill.style.width = '40%';

  const res = await fetch('./data/levels.json');
  const config = await res.json();
  if (fill) fill.style.width = '75%';

  const engine = new BakraEngine(config, loadSave());
  const world = new BakraWorld($('gl-canvas'), config);
  const audio = new BakraAudio();
  const bridge = new PortalBridge('bakra-bhaag-gaya');

  engine.levelIndex = engine.save.unlockedLevel || 0;
  engine.level = config.levels[engine.levelIndex] || config.levels[0];

  let bannerTimer = 0;
  let hubTab = 'upgrades';
  let returnToMenuAfterHub = true;

  function showBanner(text, kind = '') {
    const el = $('ev-banner');
    el.textContent = text;
    el.className = `on ${kind}`.trim();
    bannerTimer = 2.4;
  }

  function spawnWorldPopup(wx, wy, wz, text, cls = '') {
    const pt = world.projectToScreen(wx, wy, wz);
    if (!pt.visible) return;
    const div = document.createElement('div');
    div.className = `w-pop ${cls}`.trim();
    div.textContent = text;
    div.style.left = `${clamp(pt.x, 65, world.width - 65)}px`;
    div.style.top = `${clamp(pt.y, 74, world.height - 96)}px`;
    $('world-popups').appendChild(div);
    setTimeout(() => div.remove(), 1200);
  }

  function updateMenuInfo() {
    const lv = config.levels[engine.levelIndex] || config.levels[0];
    $('menu-lvl-lbl').textContent = `Level ${lv.id} · ${lv.name}`;
    $('menu-coins').textContent = engine.save.coins;
  }

  function startSelectedLevel(idx = engine.levelIndex) {
    audio.unlock();
    $('menu-modal').hidden = true;
    $('hub-modal').hidden = true;
    $('pause-modal').hidden = true;
    $('result-modal').hidden = true;
    $('hud').hidden = false;
    $('controls').hidden = false;
    engine.startLevel(idx);
    showBanner(`LEVEL ${engine.level.id}: LASSO ALL ${engine.bakras.length} BAKRAS!`, 'good');
  }

  function renderHub() {
    const body = $('hub-body');
    body.innerHTML = '';
    if (hubTab === 'upgrades') {
      for (const up of config.upgrades) {
        const lv = engine.save.upgrades[up.id] || 0;
        const maxed = lv >= up.maxLevel;
        const cost = upgradeCost(up, lv);
        const row = document.createElement('div');
        row.className = 'hub-row';
        row.innerHTML = `
          <div>
            <strong>${up.name}</strong>
            <small>${up.desc}</small>
            <div class="pips">${Array.from({ length: up.maxLevel }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div>
          </div>
          <button type="button" class="buy-btn" ${!maxed && engine.save.coins >= cost ? '' : 'disabled'}>
            ${maxed ? 'MAX' : `<span class="coin-dot" style="width:10px;height:10px;vertical-align:-1px;margin-right:3px;"></span>${cost}`}
          </button>
        `;
        row.querySelector('button').addEventListener('click', () => {
          if (engine.buyUpgrade(up.id)) {
            audio.fx('buy');
            persistSave(engine.save);
            updateMenuInfo();
            renderHub();
          }
        });
        body.appendChild(row);
      }
    } else if (hubTab === 'levels') {
      const grid = document.createElement('div');
      grid.className = 'lvl-grid';
      config.levels.forEach((lv, idx) => {
        const unlocked = idx <= engine.save.unlockedLevel;
        const st = engine.save.stars[idx] || 0;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `l-btn ${idx === engine.levelIndex ? 'cur' : ''}`;
        btn.disabled = !unlocked;
        btn.innerHTML = `
          <b>L${lv.id}</b>
          <small>${lv.bakras.length} Goats</small>
          <div class="l-stars">${[1, 2, 3].map((k) => `<span class="${k <= st ? 'on' : ''}">★</span>`).join('')}</div>
        `;
        btn.addEventListener('click', () => {
          engine.levelIndex = idx;
          startSelectedLevel(idx);
        });
        grid.appendChild(btn);
      });
      body.appendChild(grid);
    } else {
      for (const o of config.outfits) {
        const owned = engine.save.outfitsOwned.includes(o.id);
        const eq = engine.save.outfit === o.id;
        const row = document.createElement('div');
        row.className = 'hub-row';
        row.innerHTML = `
          <div>
            <strong>${o.name}</strong>
            <small>${eq ? 'Currently Equipped' : owned ? 'Owned — Tap to wear!' : 'Unlock for your hero'}</small>
          </div>
          <button type="button" class="buy-btn" ${eq || (!owned && engine.save.coins < o.cost) ? 'disabled' : ''}>
            ${eq ? 'WEARING' : owned ? 'EQUIP' : `<span class="coin-dot" style="width:10px;height:10px;vertical-align:-1px;margin-right:3px;"></span>${o.cost}`}
          </button>
        `;
        row.querySelector('button').addEventListener('click', () => {
          if (engine.buyOrEquipOutfit(o.id)) {
            audio.fx('buy');
            persistSave(engine.save);
            renderHub();
          }
        });
        body.appendChild(row);
      }
    }
  }

  function openHub(fromMenu = false) {
    returnToMenuAfterHub = fromMenu;
    engine.paused = true;
    $('pause-modal').hidden = true;
    $('result-modal').hidden = true;
    $('menu-modal').hidden = true;
    $('hub-modal').hidden = false;
    renderHub();
  }

  // Modal & HUD Buttons
  $('btn-play').addEventListener('click', () => startSelectedLevel(engine.levelIndex));
  $('btn-open-hub').addEventListener('click', () => openHub(true));
  $('btn-hud-shop').addEventListener('click', () => openHub(false));
  $('btn-pause-hub').addEventListener('click', () => openHub(false));
  $('btn-res-hub').addEventListener('click', () => openHub(false));

  $('btn-close-hub').addEventListener('click', () => {
    $('hub-modal').hidden = true;
    if (returnToMenuAfterHub || engine.phase === 'menu') {
      updateMenuInfo();
      $('menu-modal').hidden = false;
    } else if (engine.phase === 'victory' || engine.phase === 'gameover') {
      $('result-modal').hidden = false;
    } else {
      engine.paused = false;
    }
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      hubTab = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('on', b === btn));
      renderHub();
    });
  });

  $('btn-pause').addEventListener('click', () => {
    if (engine.phase !== 'playing') return;
    engine.paused = true;
    $('pause-modal').hidden = false;
  });
  $('btn-resume').addEventListener('click', () => { $('pause-modal').hidden = true; engine.paused = false; });
  $('btn-restart').addEventListener('click', () => startSelectedLevel(engine.levelIndex));
  $('btn-mute').addEventListener('click', () => {
    audio.muted = !audio.muted;
    $('btn-mute').textContent = `SOUND: ${audio.muted ? 'OFF' : 'ON'}`;
  });
  $('btn-next').addEventListener('click', () => startSelectedLevel(Math.min(config.levels.length - 1, engine.levelIndex + 1)));
  $('btn-retry').addEventListener('click', () => startSelectedLevel(engine.levelIndex));

  // Action Buttons: RASSI! / YANK! & CHARA
  $('btn-rassi').addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    audio.unlock();
    engine.throwLasso();
  });
  $('btn-chara').addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    audio.unlock();
    engine.tossChara();
  });

  // Silky 360° Joystick + Floating Canvas Drag (>14px) OR Click-on-Bakra Auto-Run & Lasso!
  const joyZone = $('joy-zone');
  const joyKnob = $('joy-knob');
  let joyPointerId = null;
  let joyOriginX = 0;
  let joyOriginY = 0;

  function applyJoyVector(dx, dy, maxR) {
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxR, dist);
    const ang = Math.atan2(dy, dx);
    const kx = dist > 0.5 ? Math.cos(ang) * clamped : 0;
    const ky = dist > 0.5 ? Math.sin(ang) * clamped : 0;
    joyKnob.style.transform = `translate(${kx}px, ${ky}px)`;
    engine.setMoveInput(kx / maxR, ky / maxR);
  }

  function updateFixedJoy(clientX, clientY) {
    const rect = joyZone.getBoundingClientRect();
    const maxR = Math.max(24, rect.width * 0.42);
    applyJoyVector(clientX - (rect.left + rect.width / 2), clientY - (rect.top + rect.height / 2), maxR);
  }

  joyZone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    audio.unlock();
    joyPointerId = e.pointerId;
    joyZone.setPointerCapture(e.pointerId);
    updateFixedJoy(e.clientX, e.clientY);
  });
  joyZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyPointerId) return;
    e.preventDefault();
    updateFixedJoy(e.clientX, e.clientY);
  });
  const resetJoy = (e) => {
    if (e.pointerId !== joyPointerId) return;
    joyPointerId = null;
    joyKnob.style.transform = 'translate(0, 0)';
    engine.setMoveInput(0, 0);
  };
  joyZone.addEventListener('pointerup', resetJoy);
  joyZone.addEventListener('pointercancel', resetJoy);

  const canvas = $('gl-canvas');
  let canvasPointerId = null;
  let canvasDragging = false;
  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    if (engine.paused || engine.phase !== 'playing') return;
    canvasPointerId = e.pointerId;
    canvasDragging = false;
    joyOriginX = e.clientX;
    joyOriginY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== canvasPointerId || engine.paused || engine.phase !== 'playing') return;
    const dx = e.clientX - joyOriginX;
    const dy = e.clientY - joyOriginY;
    if (!canvasDragging && Math.hypot(dx, dy) >= 14) canvasDragging = true;
    if (canvasDragging) applyJoyVector(dx, dy, 48);
  });
  const endCanvas = (e) => {
    if (e.pointerId !== canvasPointerId) return;
    const wasDrag = canvasDragging;
    canvasPointerId = null;
    canvasDragging = false;
    if (wasDrag) {
      joyKnob.style.transform = 'translate(0, 0)';
      engine.setMoveInput(0, 0);
    } else if (!engine.paused && engine.phase === 'playing') {
      const pt = world.screenToGround(e.clientX, e.clientY);
      if (pt) engine.commandClickGround(pt.x, pt.z);
    }
  };
  canvas.addEventListener('pointerup', endCanvas);
  canvas.addEventListener('pointercancel', endCanvas);

  // Keyboard Controls (WASD / Arrows + Space = Rassi/Yank + E = Chara)
  const keys = new Set();
  function syncKeys() {
    let dx = 0, dz = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) dx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) dx += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) dz -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) dz += 1;
    const len = Math.hypot(dx, dz);
    if (len > 1) { dx /= len; dz /= len; }
    if (joyPointerId === null && !canvasDragging) engine.setMoveInput(dx, dz);
  }
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    syncKeys();
    if (!engine.paused && engine.phase === 'playing') {
      if (e.code === 'Space') { audio.unlock(); engine.throwLasso(); }
      if (e.code === 'KeyE') { audio.unlock(); engine.tossChara(); }
    }
  });
  window.addEventListener('keyup', (e) => { keys.delete(e.code); syncKeys(); });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && engine.phase === 'playing') {
      engine.paused = true;
      $('pause-modal').hidden = false;
    }
  });
  window.addEventListener('resize', () => world.resize());

  function handleEvents() {
    for (const ev of engine.drainEvents()) {
      switch (ev.type) {
        case 'lasso_thrown':
          audio.fx('lasso');
          break;
        case 'bakra_lassoed':
          audio.fx(ev.type === 'boo' ? 'poot' : 'bleat', ev.type);
          world.spawnBurst(ev.x, 0.8, ev.z, ev.smelly ? '#84cc16' : '#ffcf3d', 14);
          spawnWorldPopup(ev.x, 1.45, ev.z, ev.line, ev.smelly ? 'red' : 'gold');
          if ((ev.smelly || ev.type === 'boo') && engine.player.maskTimer <= 0) {
            showBanner(ev.type === 'boo' ? 'BOO BAKRA!! JALDI PEN MEIN DAALO YA MASK PEHNO!' : 'SMELLY BAKRA! GRAB THE BLUE MASK!', 'danger');
          }
          break;
        case 'bakra_juked':
          audio.fx('juke');
          world.spawnBurst(ev.x, 0.4, ev.z, '#fff6e4', 10);
          spawnWorldPopup(ev.x, 1.45, ev.z, ev.line);
          break;
        case 'bakra_poo':
          world.spawnBurst(ev.x, 0.25, ev.z, '#7d4923', 6);
          break;
        case 'bakra_susu':
          audio.fx('poot');
          world.spawnBurst(ev.x, 0.4, ev.z, '#facc15', 14);
          showBanner(ev.line, 'danger');
          spawnWorldPopup(ev.x, 1.5, ev.z, ev.line, 'red');
          break;
        case 'boo_poot':
          audio.fx('poot');
          world.spawnBurst(ev.x, 0.7, ev.z, '#84cc16', 14);
          break;
        case 'mask_spawned':
          showBanner('BLUE MASK DROPPED! GRAB FOR SMELL IMMUNITY!', 'good');
          break;
        case 'mask_equipped':
          audio.fx('mask');
          world.spawnBurst(ev.x, 0.8, ev.z, '#38bdf8', 16);
          spawnWorldPopup(ev.x, 1.55, ev.z, ev.line, 'green');
          break;
        case 'rope_pickup_spawned':
          showBanner('+1 RASSI BUNDLE DROPPED IN GALI!', 'good');
          break;
        case 'rope_bonus':
          audio.fx('rope_bonus');
          world.spawnBurst(ev.x, 0.9, ev.z, '#ffd43b', 16);
          spawnWorldPopup(ev.x, 1.75, ev.z, ev.line, 'gold');
          break;
        case 'no_rope':
          audio.fx('snap');
          showBanner(ev.line, 'danger');
          break;
        case 'stylish_catch':
          world.spawnFlyingCoins(ev.x, 1.1, ev.z, 5);
          spawnWorldPopup(ev.x, 1.85, ev.z, ev.line, 'gold');
          break;
        case 'rope_yank':
          audio.fx('yank');
          world.spawnBurst(ev.x, 0.35, ev.z, '#fff6e4', 8);
          break;
        case 'rope_snapped':
          audio.fx('snap');
          world.addShake(0.24);
          world.spawnBurst(ev.x, 0.7, ev.z, '#ff3b30', 14);
          spawnWorldPopup(ev.x, 1.5, ev.z, ev.line, 'red');
          break;
        case 'bakra_tied':
          audio.fx('tied');
          world.spawnBurst(ev.x, 0.9, ev.z, '#4ade80', 20);
          world.spawnFlyingCoins(ev.x, 1.1, ev.z, ev.type === 'vip' ? 8 : 5);
          spawnWorldPopup(ev.x, 1.65, ev.z, ev.line, 'green');
          break;
        case 'chara_tossed':
          audio.fx('chara');
          world.spawnBurst(ev.x, 0.35, ev.z, '#4ade80', 12);
          spawnWorldPopup(ev.x, 1.0, ev.z, ev.line, 'green');
          break;
        case 'turbo_windup':
          audio.fx('charge');
          spawnWorldPopup(ev.x, 1.5, ev.z, ev.line, 'red');
          break;
        case 'turbo_bonk':
          audio.fx('bonk');
          world.addShake(0.22);
          world.spawnBurst(ev.x, 0.8, ev.z, '#ffd43b', 16);
          spawnWorldPopup(ev.x, 1.6, ev.z, ev.line, 'gold');
          break;
        case 'sabzi_raid':
          audio.fx('sabzi');
          world.spawnBurst(ev.x, 1.0, ev.z, '#e8352e', 20); // Flying 3D tomatoes!
          showBanner(ev.line, 'danger');
          spawnWorldPopup(ev.x, 1.6, ev.z, ev.line, 'red');
          break;
        case 'clothes_raid':
          audio.fx('sabzi');
          world.spawnBurst(ev.x, 1.3, ev.z, '#ff5c9e', 16);
          showBanner(ev.line, 'danger');
          spawnWorldPopup(ev.x, 1.7, ev.z, ev.line, 'red');
          break;
        case 'player_hit':
          audio.fx(ev.reason === 'poo' ? 'poo' : ev.reason === 'stink' ? 'poot' : 'hit');
          world.addShake(0.38);
          world.spawnBurst(ev.x, 0.7, ev.z, ev.reason === 'poo' ? '#7d4923' : ev.reason === 'stink' ? '#84cc16' : '#e8352e', 18);
          spawnWorldPopup(ev.x, 1.65, ev.z, ev.line, 'red');
          break;
        case 'eid_fever':
          audio.fx('fever');
          showBanner(ev.line, 'good');
          break;
        case 'coins_earned':
          bridge.score(ev.score);
          persistSave(engine.save);
          break;
        case 'level_won':
          audio.fx('win');
          world.spawnBurst(0, 1.2, -1.6, '#ffd43b', 34);
          world.spawnFlyingCoins(0, 1.4, -1.6, 10);
          showBanner(ev.line, 'good');
          persistSave(engine.save);
          bridge.score(ev.score);
          setTimeout(() => showResultModal(true, ev), 950);
          break;
        case 'level_lost':
          audio.fx('lose');
          persistSave(engine.save);
          bridge.over(ev.score);
          setTimeout(() => showResultModal(false, ev), 550);
          break;
      }
    }
  }

  function showResultModal(won, ev) {
    $('result-modal').hidden = false;
    $('res-title').textContent = won ? 'EID MUBARAK!' : 'BAKRA BHAAG GAYA!';
    $('res-stars').innerHTML = [1, 2, 3].map((i) => `<span class="${won && i <= (ev.stars || 0) ? 'on' : ''}">★</span>`).join('');
    const failMap = {
      time_up: 'Time khatam ho gaya! Bakray gali se nikal gaye!',
      headbutted: 'Gussa Bakre ne takkar maar ke gira diya!',
      stepped_poo: 'Chee!! Bakre ke gobar par slip ho gaye!',
      stink_knockout: 'BOO BAKRA ki badboo se behosh ho gaye! Mask pehno!',
      out_of_ropes: 'Saari rassiyan khatam ho gayin! Chara bait use karo!',
    };
    $('res-sub').textContent = won ? 'Sab bakray khuntay pe bandh gaye!' : (failMap[ev.reason] || 'Dobara try karo!');
    $('res-score').textContent = engine.score;
    $('res-coins').textContent = `+${engine.levelCoins}`;
    $('res-tied').textContent = `${engine.tiedCount}/${engine.bakras.length}`;
    $('btn-next').hidden = !won || engine.levelIndex >= config.levels.length - 1;
  }

  function syncHud() {
    const theme = config.themes[engine.level.theme] || config.themes[0];
    $('hud-lvl').textContent = `Level ${engine.level.id} · ${theme.name}`;
    $('hud-coins').textContent = engine.save.coins;
    $('hud-bakras').textContent = `${engine.tiedCount}/${engine.bakras.length}`;

    const hEl = $('hud-hearts');
    if (hEl.childElementCount !== engine.maxHearts) {
      hEl.innerHTML = Array.from({ length: engine.maxHearts }, () => HEART_SVG).join('');
    }
    Array.from(hEl.children).forEach((svg, i) => svg.classList.toggle('off', i >= engine.hearts));

    const sec = Math.ceil(engine.timeLeft);
    const m = Math.floor(sec / 60);
    const s = String(sec % 60).padStart(2, '0');
    const tEl = $('hud-timer');
    tEl.textContent = `${m}:${s}`;
    tEl.classList.toggle('warn', engine.phase === 'playing' && sec <= 12);

    // Ropes Left, Mask Timer, Breath / Stink Meter, Tension & Fever strips
    const remaining = engine.bakras.length - engine.tiedCount;
    const lowRopes = engine.ropes <= remaining && !engine.tetheredId;
    $('hud-ropes').textContent = engine.ropes;
    $('rope-pill').classList.toggle('low', lowRopes);
    const rBadge = $('rassi-badge');
    rBadge.textContent = engine.ropes;
    rBadge.classList.toggle('low', lowRopes);

    const hasMask = engine.player.maskTimer > 0;
    $('mask-pill').hidden = !hasMask;
    if (hasMask) $('mask-sec').textContent = `${Math.ceil(engine.player.maskTimer)}s`;

    const held = engine.tetheredId ? engine.bakras.find((b) => b.id === engine.tetheredId) : null;
    const inhalingStink = Boolean(held && (held.smelly || held.type === 'boo') && !hasMask);
    $('breath-box').hidden = !inhalingStink;
    if (inhalingStink) {
      const bp = Math.round(clamp(engine.player.breath, 0, 1) * 100);
      const bf = $('b-fill');
      bf.style.width = `${bp}%`;
      bf.style.background = bp < 35 ? '#ff3b30' : bp < 65 ? '#facc15' : '#84cc16';
    }

    const hasTether = Boolean(engine.tetheredId);
    $('tension-box').hidden = !hasTether;
    if (hasTether) {
      const pct = Math.round(clamp(engine.ropeTension, 0, 1) * 100);
      const tf = $('t-fill');
      tf.style.width = `${pct}%`;
      tf.style.background = engine.feverTimer > 0 ? '#ffd43b' : pct > 70 ? '#ff3b30' : pct > 40 ? '#ff922b' : '#4ade80';
    }
    const fb = $('fever-bar');
    fb.classList.toggle('active', engine.feverTimer > 0);
    $('fever-lbl').textContent = engine.feverTimer > 0 ? `FEVER ${engine.feverTimer.toFixed(1)}s!` : 'FEVER';
    for (let i = 0; i < 3; i++) $(`fp${i}`).classList.toggle('on', engine.feverTimer > 0 || i < engine.feverStreak);

    // Rassi / Yank & Chara buttons
    const rb = $('btn-rassi');
    rb.classList.toggle('yank', hasTether);
    $('rassi-lbl').textContent = hasTether ? 'YANK!' : 'RASSI!';
    $('rassi-sub').textContent = hasTether ? 'REEL IN' : 'SPACE';

    const cb = $('btn-chara');
    const onCd = engine.charaCd > 0;
    cb.classList.toggle('cd', onCd);
    $('chara-sub').textContent = onCd ? `${engine.charaCd.toFixed(1)}s` : 'BAIT';
  }

  let lastEdgeHtml = '';
  function syncEdgeIndicators() {
    const host = $('edge-indicators');
    if (!host) return;
    if (engine.phase !== 'playing' || engine.paused) {
      if (lastEdgeHtml) { lastEdgeHtml = ''; host.innerHTML = ''; }
      return;
    }
    const items = [];
    const margin = 16;
    const check = (x, y, z, label, cls) => {
      const pt = world.projectToScreen(x, y, z);
      const offLeft = pt.visible ? pt.x < margin : x < world.camLook.x;
      const offRight = pt.visible ? pt.x > world.width - margin : x > world.camLook.x;
      if (!offLeft && !offRight) return;
      const side = offLeft ? 'left' : 'right';
      const py = Math.round(clamp(pt.visible ? pt.y : world.height * 0.48, 114, world.height - 148) / 4) * 4;
      items.push({ side, py, label, cls, dist: Math.hypot(x - engine.player.x, z - engine.player.z) });
    };

    if (engine.maskPickup) check(engine.maskPickup.x, 0.7, engine.maskPickup.z, 'MASK', 'mask');
    if (engine.ropePickup) check(engine.ropePickup.x, 0.7, engine.ropePickup.z, 'RASSI', 'rope');
    for (const b of engine.bakras) {
      if (b.state === 'tied' || b.id === engine.tetheredId) continue;
      const isDanger = b.type === 'boo' || b.smelly;
      check(b.x, 0.9, b.z, b.type === 'boo' ? 'BOO!' : b.smelly ? 'SMELLY' : 'BAKRA', isDanger ? 'danger' : '');
    }

    items.sort((a, b) => a.dist - b.dist);
    const html = items.slice(0, 4).map((it) =>
      `<div class="edge-arrow ${it.side} ${it.cls}" style="top:${it.py}px">${it.side === 'left' ? `◀ ${it.label}` : `${it.label} ▶`}</div>`
    ).join('');
    if (html !== lastEdgeHtml) { lastEdgeHtml = html; host.innerHTML = html; }
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) $('ev-banner').classList.remove('on');
    }
    engine.step(dt);
    handleEvents();
    syncHud();
    world.render(engine, dt);
    syncEdgeIndicators();
    requestAnimationFrame(loop);
  }

  updateMenuInfo();
  if (fill) fill.style.width = '100%';
  setTimeout(() => {
    const sp = $('portal-loading-splash');
    if (sp) sp.classList.add('done');
    setTimeout(() => sp?.remove(), 380);
  }, 420);

  bridge.ready();
  requestAnimationFrame(loop);
}

boot().catch((err) => console.error('Bakra Bhaag Gaya boot failed:', err));
