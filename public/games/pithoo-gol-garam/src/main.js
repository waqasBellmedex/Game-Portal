import { PithooEngine, upgradeCost, clamp } from './core/PithooEngine.js';
import { PithooWorld } from './presentation/PithooWorld.js';
import { PithooAudio } from './presentation/PithooAudio.js';
import { PortalBridge } from './presentation/PortalBridge.js';

const SAVE_KEY = 'jazz_pithoo_gol_garam_v1';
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
    // Ignore storage quota / private browsing errors
  }
}

const HEART_SVG = '<svg class="hrt" viewBox="0 0 24 24" fill="#e8352e" stroke="#2a1526" stroke-width="2"><path d="M12 21s-7.5-4.8-9.5-9.2C1.1 8.6 3.1 5 6.8 5c2.1 0 3.7 1.1 5.2 2.8C13.5 6.1 15.1 5 17.2 5c3.7 0 5.7 3.6 4.3 6.8C19.5 16.2 12 21 12 21z"/></svg>';

async function boot() {
  const fill = $('splash-fill');
  if (fill) fill.style.width = '38%';

  const res = await fetch('./data/levels.json');
  const config = await res.json();
  if (fill) fill.style.width = '72%';

  const engine = new PithooEngine(config, loadSave());
  const world = new PithooWorld($('gl-canvas'), config);
  const audio = new PithooAudio();
  const bridge = new PortalBridge('pithoo-gol-garam');

  engine.matchIndex = engine.save.unlockedMatch || 0;
  engine.match = config.matches[engine.matchIndex] || config.matches[0];

  let bannerTimer = 0;
  let hubTab = 'upgrades';
  let returnToMenuAfterHub = true;

  // Banner & Floating World Popups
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
    div.style.left = `${clamp(pt.x, 60, world.width - 60)}px`;
    div.style.top = `${clamp(pt.y, 70, world.height - 90)}px`;
    $('world-popups').appendChild(div);
    setTimeout(() => div.remove(), 1150);
  }

  function updateMenuInfo() {
    const m = config.matches[engine.matchIndex] || config.matches[0];
    $('menu-match-lbl').textContent = `Match ${m.id} · ${m.name}`;
    $('menu-coins').textContent = engine.save.coins;
  }

  function startSelectedMatch(idx = engine.matchIndex) {
    audio.unlock();
    $('menu-modal').hidden = true;
    $('hub-modal').hidden = true;
    $('pause-modal').hidden = true;
    $('result-modal').hidden = true;
    $('hud').hidden = false;
    engine.startMatch(idx);
    syncStrikeZones();
    showBanner(
      engine.match.mode === 'fielding' ? 'FIELDING SHOWDOWN!' : `MATCH ${engine.match.id}: TOWER PHORO!`,
      engine.match.mode === 'fielding' ? 'good' : ''
    );
  }

  function syncStrikeZones() {
    const gw = engine.getGoldWindow();
    const hw = engine.getHitWindow();
    const aimHit = $('aim-hit');
    const aimGold = $('aim-gold');
    aimHit.style.left = `${(0.5 - hw * 0.5) * 100}%`;
    aimHit.style.width = `${hw * 100}%`;
    aimGold.style.left = `${(0.5 - gw * 0.5) * 100}%`;
    aimGold.style.width = `${gw * 100}%`;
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
    } else if (hubTab === 'matches') {
      const grid = document.createElement('div');
      grid.className = 'match-grid';
      config.matches.forEach((m, idx) => {
        const unlocked = idx <= engine.save.unlockedMatch;
        const st = engine.save.stars[idx] || 0;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `m-btn ${idx === engine.matchIndex ? 'cur' : ''}`;
        btn.disabled = !unlocked;
        btn.innerHTML = `
          <b>M${m.id}</b>
          <small>${m.mode === 'fielding' ? 'FIELD' : 'STACK'}</small>
          <div class="m-stars">${[1, 2, 3].map((k) => `<span class="${k <= st ? 'on' : ''}">★</span>`).join('')}</div>
        `;
        btn.addEventListener('click', () => {
          engine.matchIndex = idx;
          startSelectedMatch(idx);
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

  // Wire UI buttons
  $('btn-play').addEventListener('click', () => startSelectedMatch(engine.matchIndex));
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
    if (engine.phase === 'menu' || engine.phase === 'victory' || engine.phase === 'gameover') return;
    engine.paused = true;
    $('pause-modal').hidden = false;
  });
  $('btn-resume').addEventListener('click', () => {
    $('pause-modal').hidden = true;
    engine.paused = false;
  });
  $('btn-restart').addEventListener('click', () => startSelectedMatch(engine.matchIndex));
  $('btn-mute').addEventListener('click', () => {
    audio.muted = !audio.muted;
    $('btn-mute').textContent = `SOUND: ${audio.muted ? 'OFF' : 'ON'}`;
  });

  $('btn-next').addEventListener('click', () => {
    const nextIdx = Math.min(config.matches.length - 1, engine.matchIndex + 1);
    startSelectedMatch(nextIdx);
  });
  $('btn-retry').addEventListener('click', () => startSelectedMatch(engine.matchIndex));

  // Phase A: Throw Button
  $('btn-throw').addEventListener('click', () => {
    audio.unlock();
    engine.throwStrike();
  });

  // Phase B: Dodge Button
  $('btn-dodge').addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    audio.unlock();
    engine.triggerDodge();
  });

  // Silky 360° Virtual Thumbstick (fixed bottom-left pad + seamless floating 360° drag anywhere on canvas!)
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
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = Math.max(24, rect.width * 0.42);
    applyJoyVector(clientX - cx, clientY - cy, maxR);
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

  // Canvas Interaction:
  // - Quick Click/Tap from distance -> Smart Auto-Run straight to clicked stone / chalk circle / gali spot!
  // - Press & Drag (>14px) in Scramble -> Silky 360° analog steering anywhere on screen!
  const canvas = $('gl-canvas');
  let canvasPointerId = null;
  let canvasDragging = false;

  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    if (engine.paused) return;
    if (engine.phase === 'fielding') {
      const pt = world.screenToGround(e.clientX, e.clientY);
      if (pt) engine.throwFieldingBall(pt.x, pt.z);
      return;
    }
    if (engine.phase !== 'scramble') return;
    canvasPointerId = e.pointerId;
    canvasDragging = false;
    joyOriginX = e.clientX;
    joyOriginY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== canvasPointerId || engine.paused || engine.phase !== 'scramble') return;
    const dx = e.clientX - joyOriginX;
    const dy = e.clientY - joyOriginY;
    if (!canvasDragging && Math.hypot(dx, dy) >= 14) {
      canvasDragging = true;
    }
    if (canvasDragging) {
      applyJoyVector(dx, dy, 48);
    }
  });

  const endCanvasPointer = (e) => {
    if (e.pointerId !== canvasPointerId) return;
    const wasDragging = canvasDragging;
    canvasPointerId = null;
    canvasDragging = false;
    if (wasDragging) {
      joyKnob.style.transform = 'translate(0, 0)';
      engine.setMoveInput(0, 0);
    } else if (!engine.paused && engine.phase === 'scramble') {
      const pt = world.screenToGround(e.clientX, e.clientY);
      if (pt) {
        engine.setMoveTarget(pt.x, pt.z);
        if (engine.player.targetKind === 'stone') {
          world.spawnBurst(engine.player.targetX, 0.25, engine.player.targetZ, '#ffd43b', 6);
        }
      }
    }
  };
  canvas.addEventListener('pointerup', endCanvasPointer);
  canvas.addEventListener('pointercancel', endCanvasPointer);

  // Keyboard Controls (WASD / Arrows normalized 360° + Space to Throw or Dodge)
  const keys = new Set();
  function syncKeys() {
    let dx = 0;
    let dz = 0;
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
    if (e.code === 'Space' && !engine.paused) {
      audio.unlock();
      if (engine.phase === 'strike') engine.throwStrike();
      else if (engine.phase === 'scramble') engine.triggerDodge();
    }
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    syncKeys();
  });

  // Pause cleanly when browser tab hides
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (engine.phase === 'scramble' || engine.phase === 'fielding')) {
      engine.paused = true;
      $('pause-modal').hidden = false;
    }
  });

  window.addEventListener('resize', () => world.resize());

  // Process core engine events into audio, VFX, popups, & PortalBridge!
  function handleEvents() {
    for (const ev of engine.drainEvents()) {
      switch (ev.type) {
        case 'strike_thrown':
          audio.fx('throw');
          break;
        case 'tower_smashed':
          audio.fx('smash');
          world.addShake(0.35);
          world.spawnBurst(0, 0.5, 0, ev.gold ? '#ffd43b' : '#f07c26', 26);
          world.spawnFlyingCoins(0, 0.9, 0, ev.gold ? 6 : 3);
          showBanner(ev.gold ? 'TAPE-BALL ROCKET!! STACK 7 STONES!' : 'TOWER PHORA! STACK ALL 7!', 'good');
          break;
        case 'aunty_window':
          audio.fx('aunty');
          world.addShake(0.3);
          world.spawnBurst(-2.2, 3.6, -3.8, '#93c5fd', 18);
          showBanner(`AUNTY: "${ev.line}"`, 'danger');
          spawnWorldPopup(-2.2, 4.3, -3.8, ev.line, 'red');
          break;
        case 'strike_missed':
          audio.fx('hit');
          showBanner(`MISS! ${ev.strikesLeft} BALL${ev.strikesLeft === 1 ? '' : 'S'} LEFT`, 'danger');
          break;
        case 'stone_picked':
          audio.fx('pickup');
          world.spawnBurst(engine.player.x, 0.5, engine.player.z, '#ffcf3d', 8);
          break;
        case 'stone_stacked':
          audio.fx('stack', ev.stackedCount);
          world.spawnBurst(0, 0.2 + ev.stackedCount * 0.11, 0, '#06d6a0', 12);
          world.spawnFlyingCoins(0, 0.8, 0, 3);
          spawnWorldPopup(0, 1.3, 0, `${ev.stackedCount}/7!`, 'gold');
          break;
        case 'dodge':
          audio.fx('dodge');
          world.spawnBurst(engine.player.x, 0.2, engine.player.z, '#fff6e4', 10);
          break;
        case 'stylish_dodge':
          audio.fx('slowmo');
          world.addShake(0.18);
          world.spawnBurst(engine.player.x, 0.6, engine.player.z, '#ffd43b', 22);
          world.spawnFlyingCoins(engine.player.x, 1.0, engine.player.z, 5);
          spawnWorldPopup(engine.player.x, 1.65, engine.player.z, ev.line, 'gold');
          break;
        case 'garam_mode':
          audio.fx('garam');
          showBanner(`GARAM MODE! ${ev.line}`, 'good');
          break;
        case 'player_hit':
          audio.fx('hit');
          world.addShake(0.4);
          world.spawnBurst(engine.player.x, 0.7, engine.player.z, '#e8352e', 18);
          spawnWorldPopup(engine.player.x, 1.6, engine.player.z, ev.line, 'red');
          break;
        case 'event_rickshaw':
          audio.fx('rickshaw');
          showBanner(`RICKSHAW: "${ev.line}" — HIDE BEHIND IT!`);
          break;
        case 'rickshaw_block':
          audio.fx('stack', 4);
          world.spawnBurst(ev.x, 0.8, ev.z, '#06d6a0', 12);
          spawnWorldPopup(ev.x, 1.5, ev.z, 'BLOCKED!', 'gold');
          break;
        case 'event_sheru':
          audio.fx('sheru');
          showBanner(`SHERU: ${ev.line} (FREE STACKING!)`, 'good');
          break;
        case 'event_aunty':
          audio.fx('aunty');
          showBanner(`AUNTY CHAPPAL! "${ev.line}"`, 'danger');
          spawnWorldPopup(-2.2, 4.3, -3.8, ev.line, 'red');
          break;
        case 'fielding_throw':
          audio.fx('throw');
          break;
        case 'rival_tagged':
          audio.fx('smash');
          world.addShake(0.2);
          world.spawnBurst(ev.x, 0.7, ev.z, '#ffd43b', 18);
          world.spawnFlyingCoins(ev.x, 1.0, ev.z, 4);
          spawnWorldPopup(ev.x, 1.6, ev.z, 'OUT!!', 'gold');
          break;
        case 'ball_recover':
          spawnWorldPopup(engine.ball.x, 1.2, engine.ball.z, ev.line);
          break;
        case 'coins_earned':
          bridge.score(ev.score);
          persistSave(engine.save);
          break;
        case 'pithoo_win':
          audio.fx('win');
          world.spawnBurst(0, 1.2, 0, '#ffd43b', 34);
          world.spawnFlyingCoins(0, 1.4, 0, 10);
          showBanner(ev.line, 'good');
          persistSave(engine.save);
          bridge.score(ev.score);
          setTimeout(() => showResultModal(true, ev), 950);
          break;
        case 'match_lost':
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
    $('res-title').textContent = won ? 'PITHOO GOL GARAM!' : 'OUT HO GAYE!';
    $('res-stars').innerHTML = [1, 2, 3]
      .map((i) => `<span class="${won && i <= (ev.stars || 0) ? 'on' : ''}">★</span>`)
      .join('');
    const failMap = {
      missed_strikes: '3 balls zaya ho gayin! Dobara try karo!',
      tagged_out: 'Rivals ne ball maar ke OUT kar diya!',
      time_up: 'Time khatam ho gaya! Thora aur tez stack karo!',
      rivals_stacked: 'Rivals ne 7 patthar stack kar liye!',
    };
    $('res-sub').textContent = won ? (ev.line || 'Mohalla Champions!') : (failMap[ev.reason] || 'Dobara khelo!');
    $('res-score').textContent = engine.score;
    $('res-coins').textContent = `+${engine.matchCoins}`;
    $('res-dodges').textContent = engine.stylishDodges;
    $('btn-next').hidden = !won || engine.matchIndex >= config.matches.length - 1;
  }

  function syncHud() {
    const theme = config.themes[engine.match.theme] || config.themes[0];
    $('hud-match').textContent = `Match ${engine.match.id} · ${theme.name}`;
    $('hud-coins').textContent = engine.save.coins;

    // Hearts
    const hEl = $('hud-hearts');
    if (hEl.childElementCount !== engine.maxHearts) {
      hEl.innerHTML = Array.from({ length: engine.maxHearts }, () => HEART_SVG).join('');
    }
    Array.from(hEl.children).forEach((svg, i) => svg.classList.toggle('off', i >= engine.hearts));

    // Objective & Timer
    if (engine.phase === 'fielding') {
      const tagged = engine.rivals.filter((r) => r.out).length;
      $('hud-obj-lbl').textContent = 'OUTS';
      $('hud-stones').textContent = `${tagged}/${engine.rivals.length}`;
    } else {
      $('hud-obj-lbl').textContent = 'STONES';
      $('hud-stones').textContent = `${engine.stackedCount}/7`;
    }
    const sec = Math.ceil(engine.timeLeft);
    const m = Math.floor(sec / 60);
    const s = String(sec % 60).padStart(2, '0');
    const tEl = $('hud-timer');
    tEl.textContent = `${m}:${s}`;
    tEl.classList.toggle('warn', engine.phase !== 'strike' && sec <= 12);

    // Phase panels
    $('strike-ui').hidden = engine.phase !== 'strike';
    $('scramble-ui').hidden = engine.phase !== 'scramble';
    $('fielding-tip').hidden = engine.phase !== 'fielding';
    $('garam-bar').hidden = engine.phase !== 'scramble';

    if (engine.phase === 'strike') {
      $('strike-left').textContent = `${engine.strikesLeft} Ball${engine.strikesLeft === 1 ? '' : 's'} Left`;
      $('aim-needle').style.left = `${(engine.aimPos * 0.5 + 0.5) * 100}%`;
      $('pwr-needle').style.left = `${engine.powerPos * 100}%`;
    }

    if (engine.phase === 'scramble') {
      const db = $('btn-dodge');
      const onCd = engine.player.dodgeCd > 0;
      db.classList.toggle('cd', onCd);
      $('dodge-sub').textContent = onCd ? `${engine.player.dodgeCd.toFixed(1)}s` : 'SPACE';

      const gb = $('garam-bar');
      gb.classList.toggle('active', engine.garamTimer > 0);
      $('garam-lbl').textContent = engine.garamTimer > 0 ? `GARAM ${engine.garamTimer.toFixed(1)}s!` : 'GARAM';
      for (let i = 0; i < 3; i++) {
        $(`gp${i}`).classList.toggle('on', engine.garamTimer > 0 || i < engine.garamCharge);
      }
    }
  }

  // Main Animation Loop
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
    requestAnimationFrame(loop);
  }

  // Finish loading splash cleanly & announce GAME_READY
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

boot().catch((err) => {
  console.error('Pithoo Gol Garam boot failed:', err);
});
