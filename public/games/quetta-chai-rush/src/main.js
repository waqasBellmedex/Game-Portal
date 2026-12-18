import {
  CafeEngine,
  STATIONS,
  TABLE_POSITIONS,
  parseSave,
  upgradeCost,
  totalStars,
} from './core/CafeEngine.js';
import { CafeWorld } from './presentation/CafeWorld.js';
import { CafeAudio } from './presentation/CafeAudio.js';
import { PortalBridge } from './presentation/PortalBridge.js';

const SAVE_KEY = 'quetta_chai_rush_v1';
const $ = (id) => document.getElementById(id);

const ITEM_SVGS = {
  chai: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M9 11h12l-1.5 14a3 3 0 0 1-3 2.7h-3a3 3 0 0 1-3-2.7L9 11z" fill="#d9822b" stroke="#2a1526" stroke-width="2.4" stroke-linejoin="round"/><ellipse cx="15" cy="11.5" rx="6" ry="2.2" fill="#fff6df" stroke="#2a1526" stroke-width="2"/><path d="M21 14h2.5a3 3 0 0 1 0 6H20.3" fill="none" stroke="#2a1526" stroke-width="2.4"/><path d="M12 6c0-2 2-2 2-4M17 6c0-2 2-2 2-4" stroke="#fff6df" stroke-width="2" stroke-linecap="round"/></svg>`,
  paratha: `<svg viewBox="0 0 32 32" aria-hidden="true"><ellipse cx="16" cy="17" rx="12" ry="9" fill="#f4b942" stroke="#2a1526" stroke-width="2.4"/><ellipse cx="16" cy="17" rx="7.5" ry="5.2" fill="none" stroke="#b86b16" stroke-width="2" stroke-dasharray="5 3"/><circle cx="13" cy="15" r="1.4" fill="#8f4a12"/><circle cx="20" cy="18" r="1.6" fill="#8f4a12"/></svg>`,
  tuck: `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M7 22c0-7 5-13 9-14 4 1 9 7 9 14-4 4-14 4-18 0z" fill="#2fa84f" stroke="#2a1526" stroke-width="2.4" stroke-linejoin="round"/><circle cx="16" cy="17" r="3" fill="#e8352e"/><path d="M16 11v13" stroke="#186832" stroke-width="1.8" stroke-linecap="round"/></svg>`,
};

const HEART_SVG = `<svg viewBox="0 0 24 22" aria-hidden="true"><path d="M12 20.6C4 14.8 1 11 1 6.8 1 3.5 3.5 1 6.7 1 9 1 11 2.3 12 4.2 13 2.3 15 1 17.3 1 20.5 1 23 3.5 23 6.8 23 11 20 14.8 12 20.6z"/></svg>`;

function loadSave(config) {
  try {
    return parseSave(localStorage.getItem(SAVE_KEY), config);
  } catch {
    return parseSave(null, config);
  }
}

function persistSave(save) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Ignore restricted storage environments
  }
}

async function boot() {
  const res = await fetch('./data/shifts.json');
  const config = await res.json();
  const save = loadSave(config);
  const engine = new CafeEngine(config, save, Date.now() & 0xffff);
  const world = new CafeWorld($('game-canvas'), config);
  const audio = new CafeAudio();
  const bridge = new PortalBridge('quetta-chai-rush');

  audio.setPrefs(save.sound, save.music);

  // Wait briefly for inline WOFF2 fonts so Urdu signboards render cleanly
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('400 32px Lalezar', 'کوئٹہ چائے'),
        document.fonts.load('700 16px Lexend', 'Quetta'),
      ]),
      new Promise((r) => setTimeout(r, 900)),
    ]);
  } catch {
    // Continue gracefully
  }

  // Rebuild signboards once Lalezar font is ready
  world.currentThemeId = null;
  world.setTheme(engine.shift.theme);

  const unlockAudio = () => audio.init();
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio, { passive: true });

  // Floating 3D-projected DOM layer containers
  const worldUi = $('world-ui');
  const floatLayer = $('float-layer');
  const edgeFx = $('edge-fx');

  // Pre-build reusable table bubble nodes (zero per-frame DOM churn)
  const tableNodes = TABLE_POSITIONS.map((tbl) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'order-bubble';
    el.hidden = true;
    el.dataset.table = String(tbl.id);
    el.innerHTML = `<div class="ob-speech"></div><div class="ob-items"></div><div class="ob-bar"><i></i></div>`;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      audio.init();
      audio.fx('tap');
      engine.commandTable(tbl.id);
    });
    worldUi.appendChild(el);
    return el;
  });

  const stationBadges = {};
  for (const id of ['chai', 'tawa', 'tuck']) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'st-badge';
    el.dataset.station = id;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      audio.init();
      audio.fx('tap');
      engine.commandStation(id);
    });
    worldUi.appendChild(el);
    stationBadges[id] = el;
  }

  const chotuBubble = document.createElement('div');
  chotuBubble.className = 'chotu-speech';
  chotuBubble.hidden = true;
  worldUi.appendChild(chotuBubble);

  function spawnFloat(text, wx, wy, wz, color = '#ffe066') {
    const pt = world.projectToScreen(wx, wy, wz);
    if (!pt.visible) return;
    const b = document.createElement('b');
    b.className = 'flt';
    b.textContent = text;
    b.style.left = `${Math.max(54, Math.min(world.width - 54, pt.x))}px`;
    b.style.top = `${Math.max(48, Math.min(world.height - 64, pt.y))}px`;
    b.style.color = color;
    floatLayer.appendChild(b);
    setTimeout(() => b.remove(), 950);
  }

  // Canvas 3D raycast interaction
  $('game-canvas').addEventListener('pointerdown', (e) => {
    if (engine.mode !== 'play' || engine.paused) return;
    audio.init();
    const hit = world.pickTarget(e.clientX, e.clientY);
    if (!hit) return;
    audio.fx('tap');
    if (hit.kind === 'station') engine.commandStation(hit.id);
    else if (hit.kind === 'table') engine.commandTable(hit.id);
  });

  // Bottom quick-station buttons (matching approved concept art)
  document.querySelectorAll('[data-quick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (engine.mode !== 'play' || engine.paused) return;
      audio.init();
      audio.fx('tap');
      engine.commandStation(btn.dataset.quick);
    });
  });

  // Keyboard shortcuts (1-4 stations, Q/E/A/D tables, P pause)
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (engine.mode === 'play') togglePause();
      return;
    }
    if (engine.mode !== 'play' || engine.paused) return;
    if (e.code === 'Digit1') engine.commandStation('chai');
    if (e.code === 'Digit2') engine.commandStation('tawa');
    if (e.code === 'Digit3') engine.commandStation('tuck');
    if (e.code === 'Digit4' || e.code === 'Backspace') engine.commandStation('bin');
  });

  // Pause & Hub modals
  let hubTab = 'upgrades';
  let lastScoreSent = -1;

  function togglePause(force) {
    engine.paused = typeof force === 'boolean' ? force : !engine.paused;
    $('pause-modal').hidden = !engine.paused;
    renderPauseBtns();
  }

  function renderPauseBtns() {
    $('btn-toggle-snd').textContent = `Sound: ${engine.save.sound ? 'ON' : 'OFF'}`;
    $('btn-toggle-mus').textContent = `Music: ${engine.save.music ? 'ON' : 'OFF'}`;
  }

  $('btn-pause').addEventListener('click', () => {
    audio.init();
    audio.fx('tap');
    togglePause(true);
  });
  $('btn-resume').addEventListener('click', () => {
    audio.fx('tap');
    togglePause(false);
  });
  $('btn-restart-shift').addEventListener('click', () => {
    audio.fx('tap');
    $('pause-modal').hidden = true;
    engine.startShift(engine.shiftIndex);
  });
  $('btn-open-hub').addEventListener('click', () => {
    audio.fx('tap');
    $('pause-modal').hidden = true;
    openHub();
  });
  $('btn-hud-shop').addEventListener('click', () => {
    audio.init();
    audio.fx('tap');
    engine.paused = true;
    openHub();
  });
  $('btn-toggle-snd').addEventListener('click', () => {
    engine.save.sound = engine.save.sound ? 0 : 1;
    audio.setPrefs(engine.save.sound, engine.save.music);
    persistSave(engine.save);
    renderPauseBtns();
  });
  $('btn-toggle-mus').addEventListener('click', () => {
    engine.save.music = engine.save.music ? 0 : 1;
    audio.setPrefs(engine.save.sound, engine.save.music);
    persistSave(engine.save);
    renderPauseBtns();
  });

  function openHub() {
    engine.paused = true;
    $('result-modal').hidden = true;
    $('hub-modal').hidden = false;
    renderHub();
  }

  function closeHubAndPlay(shiftIdx) {
    $('hub-modal').hidden = true;
    if (typeof shiftIdx === 'number') {
      engine.startShift(shiftIdx);
    } else if (engine.mode === 'play') {
      engine.paused = false;
    } else {
      engine.startShift(engine.save.lastShift);
    }
  }

  $('hub-close').addEventListener('click', () => {
    audio.fx('tap');
    closeHubAndPlay();
  });
  $('hub-play').addEventListener('click', () => {
    audio.fx('tap');
    closeHubAndPlay(engine.save.lastShift);
  });

  document.querySelectorAll('[data-hub-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.fx('tap');
      hubTab = btn.dataset.hubTab;
      renderHub();
    });
  });

  function renderHub() {
    $('hub-coins').textContent = String(engine.save.coins);
    $('hub-stars').textContent = String(totalStars(engine.save));
    document.querySelectorAll('[data-hub-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.hubTab === hubTab);
    });
    const body = $('hub-body');
    body.innerHTML = '';

    if (hubTab === 'upgrades') {
      for (const up of config.upgrades) {
        const lvl = engine.save.upgrades[up.id] || 0;
        const maxed = lvl >= up.maxLevel;
        const cost = upgradeCost(up, lvl);
        const canBuy = !maxed && engine.save.coins >= cost;
        const row = document.createElement('div');
        row.className = 'hub-row';
        row.innerHTML = `
          <div class="hub-info">
            <strong>${up.name}</strong>
            <small>${up.desc}</small>
            <div class="pips">${Array.from({ length: up.maxLevel }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</div>
          </div>
          <button type="button" class="buy-btn" ${canBuy ? '' : 'disabled'}>${maxed ? 'MAX' : `<span class="coin-dot" style="width:11px;height:11px;vertical-align:-1px;margin-right:3px;"></span>${cost}`}</button>
        `;
        row.querySelector('button').addEventListener('click', () => {
          if (engine.buyUpgrade(up.id)) {
            audio.fx('buy');
            persistSave(engine.save);
            renderHub();
          }
        });
        body.appendChild(row);
      }
    } else if (hubTab === 'shifts') {
      const grid = document.createElement('div');
      grid.className = 'shift-grid';
      config.shifts.forEach((sh, idx) => {
        const theme = config.themes[sh.theme];
        const unlocked = idx <= engine.save.unlockedShift;
        const mask = engine.save.stars[idx] || 0;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `shift-btn ${idx === engine.shiftIndex ? 'cur' : ''}`;
        btn.disabled = !unlocked;
        btn.innerHTML = `
          <b>Day ${idx + 1}</b>
          <small>${theme.timeLabel}</small>
          <span class="stars-mini">${[1, 2, 4].map((b) => `<i class="${mask & b ? 'on' : ''}">★</i>`).join('')}</span>
        `;
        btn.addEventListener('click', () => {
          audio.fx('tap');
          closeHubAndPlay(idx);
        });
        grid.appendChild(btn);
      });
      body.appendChild(grid);
    } else if (hubTab === 'outfits') {
      for (const out of config.outfits) {
        const owned = engine.save.ownedOutfits.includes(out.id);
        const equipped = engine.save.outfit === out.id;
        const canBuy = owned || engine.save.coins >= out.cost;
        const row = document.createElement('div');
        row.className = 'hub-row';
        row.innerHTML = `
          <div class="hub-info">
            <strong>${out.name}</strong>
            <div class="swatch-row">
              <span style="background:${out.kurta}"></span>
              <span style="background:${out.vest}"></span>
              <span style="background:${out.cap}"></span>
            </div>
          </div>
          <button type="button" class="buy-btn ${equipped ? 'eq' : ''}" ${!equipped && canBuy ? '' : 'disabled'}>
            ${equipped ? 'WEARING' : owned ? 'WEAR' : `<span class="coin-dot" style="width:11px;height:11px;vertical-align:-1px;margin-right:3px;"></span>${out.cost}`}
          </button>
        `;
        row.querySelector('button').addEventListener('click', () => {
          if (engine.selectOrBuyOutfit(out.id)) {
            audio.fx(owned ? 'tap' : 'buy');
            persistSave(engine.save);
            renderHub();
          }
        });
        body.appendChild(row);
      }
    }
  }

  function showResult(r) {
    persistSave(engine.save);
    bridge.over(r.coinsEarned);
    const theme = config.themes[engine.shift.theme];
    $('res-title').textContent = r.won ? 'SHIFT COMPLETE!' : r.reason === 'hearts' ? 'CUSTOMERS WALKED OUT!' : 'QUOTA MISSED!';
    $('res-sub').textContent = `Day ${r.shiftIndex + 1} · ${theme.name} (${theme.timeLabel})`;
    $('res-stars').innerHTML = [1, 2, 4]
      .map((b) => `<span class="${r.mask & b ? 'on' : ''}">★</span>`)
      .join('');
    $('res-stats').innerHTML = `
      <div><span>Orders Served</span><b>${r.ordersServed} / ${r.goalOrders}</b></div>
      <div><span>Coins Earned</span><b><span class="coin-dot" style="width:12px;height:12px;vertical-align:-1px;margin-right:4px;"></span>${r.coinsEarned}</b></div>
      <div><span>Walkouts</span><b>${r.walkouts}</b></div>
    `;
    const nextIdx = Math.min(config.shifts.length - 1, r.shiftIndex + 1);
    const nextBtn = $('btn-res-next');
    nextBtn.textContent = r.won && r.shiftIndex + 1 < config.shifts.length ? `Next Shift (Day ${nextIdx + 1}) ▶` : 'Play Again ▶';
    nextBtn.onclick = () => {
      audio.fx('tap');
      $('result-modal').hidden = true;
      engine.startShift(r.won && r.shiftIndex + 1 < config.shifts.length ? nextIdx : r.shiftIndex);
    };
    $('btn-res-hub').onclick = () => {
      audio.fx('tap');
      openHub();
    };
    $('result-modal').hidden = false;
  }

  function handleEngineEvents() {
    for (const ev of engine.drainEvents()) {
      if (ev.type === 'pour') {
        audio.fx('pour');
        world.puff(ev.x, 1.5, ev.z, 6, ['#fff6df', '#d9822b'], 1.4, 0.16, 1.8, 0.55);
      } else if (ev.type === 'sizzle') {
        audio.fx('sizzle');
        world.puff(ev.x, 1.3, ev.z, 5, ['#ffe08a', '#fff6df'], 1.1, 0.15, 1.5, 0.45);
      } else if (ev.type === 'flip') {
        audio.fx('flip');
        world.puff(ev.x, 1.6, ev.z, 6, ['#ffcf3d', '#ffffff'], 1.5, 0.14, 1.8, 0.45);
      } else if (ev.type === 'paratha_ready') {
        audio.fx('ready');
        spawnFloat('پراٹھا تیار!', ev.x, 1.9, ev.z, '#ffdf6b');
      } else if (ev.type === 'pickup_paratha') {
        audio.fx('tap');
      } else if (ev.type === 'tuck') {
        audio.fx('tuck');
        world.puff(ev.x, 1.4, ev.z, 6, ['#2fa84f', '#ffe066'], 1.4, 0.16, 1.8, 0.5);
      } else if (ev.type === 'serve') {
        audio.fx('serve');
        world.puff(ev.x, 1.4, ev.z, 12, ['#ffcf3d', '#06d6a0', '#ffffff'], 2.4, 0.18, 2.5, 0.65);
        spawnFloat(`+${ev.earned}${ev.khush ? ' ×2!' : ''}`, ev.x, 2.2, ev.z, '#ffdf6b');
        if (ev.combo >= 3) spawnFloat(`COMBO ×${ev.combo}!`, ev.x, 2.75, ev.z, '#06d6a0');
        if (engine.coinsEarned !== lastScoreSent) {
          lastScoreSent = engine.coinsEarned;
          bridge.score(engine.coinsEarned);
        }
      } else if (ev.type === 'serve_partial') {
        audio.fx('ready');
        world.puff(ev.x, 1.3, ev.z, 6, ['#fff6df', '#ffcf3d'], 1.6, 0.14, 1.8, 0.5);
      } else if (ev.type === 'burn') {
        audio.fx('burn');
        world.shake = 0.55;
        spawnFloat('جل گیا!', ev.x, 2.0, ev.z, '#ff5a3c');
      } else if (ev.type === 'argue') {
        audio.fx('argue');
        world.shake = 0.35;
        spawnFloat('Break khatam!', ev.x, 2.2, ev.z, '#ff5a3c');
      } else if (ev.type === 'clapback') {
        audio.fx('argue');
        world.shake = 0.6;
        spawnFloat('Khud bana lo!', ev.x, 2.3, ev.z, '#ff5a3c');
      } else if (ev.type === 'calm') {
        audio.fx('calm');
        world.puff(ev.x, 1.6, ev.z, 8, ['#8fe3ff', '#06d6a0'], 1.8, 0.15, 2.0, 0.55);
        spawnFloat('Bas 1 min!', ev.x, 2.2, ev.z, '#8fe3ff');
      } else if (ev.type === 'walkout') {
        audio.fx('walkout');
        world.shake = 0.85;
        spawnFloat('Walkout! -1❤', ev.x, 2.3, ev.z, '#ff3b20');
      } else if (ev.type === 'mood_change') {
        if (ev.to === 'garam') spawnFloat('GARAM MODE! 🔥', engine.chotu.x, 2.3, engine.chotu.z, '#ff4d3d');
        if (ev.to === 'khush') spawnFloat('KHUSH ×2! ✨', engine.chotu.x, 2.3, engine.chotu.z, '#06d6a0');
      } else if (ev.type === 'drop') {
        audio.fx('drop');
      } else if (ev.type === 'shift_win') {
        audio.fx('win');
        showResult(ev);
      } else if (ev.type === 'shift_fail') {
        audio.fx('fail');
        showResult(ev);
      }
    }
  }

  function updateHudAndBubbles() {
    // Hearts
    let hh = '';
    for (let i = 0; i < 3; i++) {
      hh += `<span class="hrt ${i < engine.hearts ? 'on' : ''}">${HEART_SVG}</span>`;
    }
    $('hud-hearts').innerHTML = hh;

    // Mood + Timer
    const ms = engine.chotu.moodState;
    const moodPill = $('hud-mood');
    moodPill.className = `mood-pill ${ms}`;
    moodPill.textContent = ms === 'khush' ? 'KHUSH ×2' : ms === 'garam' ? 'GARAM! 🔥' : 'CHILL';

    const sec = Math.ceil(engine.timeLeft);
    const mm = Math.floor(sec / 60);
    const ss = String(sec % 60).padStart(2, '0');
    $('hud-timer').textContent = `${mm}:${ss}`;
    $('hud-timer').classList.toggle('low', sec <= 12);
    $('hud-orders').textContent = `${engine.ordersServed}/${engine.shift.goalOrders}`;
    $('hud-coins').textContent = String(engine.coinsEarned);
    $('hud-day').textContent = `Day ${engine.shiftIndex + 1} · ${config.themes[engine.shift.theme].timeLabel}`;

    // Edge vignette when Garam or arguing
    const anyArguing = engine.tables.some((t) => t.customer && t.customer.arguing);
    edgeFx.className = ms === 'garam' ? 'garam' : anyArguing ? 'argue' : ms === 'khush' ? 'khush' : '';

    // Carried tray preview
    $('tray-slots').innerHTML = [0, 1]
      .map((i) => `<span class="tray-slot">${engine.chotu.hands[i] ? ITEM_SVGS[engine.chotu.hands[i]] : ''}</span>`)
      .join('');

    // Quick station badges
    $('q-chai-badge').textContent = `${engine.chaiStation.cups}`;
    const readyParathas = engine.tawaSlots.filter((s) => s.state === 'ready').length;
    const burntParathas = engine.tawaSlots.filter((s) => s.state === 'burnt').length;
    const cookingParathas = engine.tawaSlots.filter((s) => s.state === 'cooking').length;
    const tawaBtn = document.querySelector('[data-quick="tawa"]');
    tawaBtn.classList.toggle('ready', readyParathas > 0);
    tawaBtn.classList.toggle('burnt', burntParathas > 0);
    $('q-tawa-badge').textContent = burntParathas ? '!' : readyParathas ? `✓${readyParathas}` : cookingParathas ? '…' : '+';

    // Contextual one-line tutorial tip
    let tip = '';
    if (engine.mode === 'play') {
      if (engine.save.tutStep === 0) tip = 'Tap Chai or Paratha (bottom or counter) to pick up!';
      else if (engine.save.tutStep === 1) tip = 'Now tap the waiting customer table to serve!';
      else if (anyArguing && ms !== 'garam') tip = 'Customer arguing! Tap them to calm or serve fast!';
      else if (ms === 'garam') tip = 'Chotu is GARAM (+35% speed)! Land a serve to cool down!';
    }
    const tipEl = $('tip-bar');
    tipEl.textContent = tip;
    tipEl.classList.toggle('on', !!tip);

    // 3D-projected station floating badges
    const chaiPt = world.projectToScreen(STATIONS.chai.x, 2.35, STATIONS.chai.z - 0.35);
    stationBadges.chai.style.left = `${chaiPt.x}px`;
    stationBadges.chai.style.top = `${chaiPt.y}px`;
    stationBadges.chai.innerHTML = `<span class="st-ico">${ITEM_SVGS.chai}</span><b>${engine.chaiStation.cups}/${engine.chaiStation.maxCups}</b>`;

    const tawaPt = world.projectToScreen(STATIONS.tawa.x, 2.05, STATIONS.tawa.z - 0.38);
    stationBadges.tawa.style.left = `${tawaPt.x}px`;
    stationBadges.tawa.style.top = `${tawaPt.y}px`;
    const slot0 = engine.tawaSlots[0];
    let tawaTxt = 'TAWA';
    let tawaCls = 'st-badge';
    if (burntParathas > 0) {
      tawaTxt = 'BURNT! TAP';
      tawaCls += ' warn';
    } else if (readyParathas > 0) {
      tawaTxt = 'READY!';
      tawaCls += ' good';
    } else if (slot0 && slot0.state === 'cooking') {
      tawaTxt = `${Math.round(slot0.progress * 100)}%`;
    }
    stationBadges.tawa.className = tawaCls;
    stationBadges.tawa.innerHTML = `<span class="st-ico">${ITEM_SVGS.paratha}</span><b>${tawaTxt}</b>`;

    const tuckPt = world.projectToScreen(STATIONS.tuck.x + 0.25, 2.55, STATIONS.tuck.z - 0.3);
    stationBadges.tuck.style.left = `${tuckPt.x}px`;
    stationBadges.tuck.style.top = `${tuckPt.y}px`;
    stationBadges.tuck.innerHTML = `<span class="st-ico">${ITEM_SVGS.tuck}</span><b>PAAN</b>`;

    // 3D-projected Customer Order & Argument Bubbles
    engine.tables.forEach((tbl, idx) => {
      const el = tableNodes[idx];
      if (!el) return;
      const cust = tbl.customer;
      if (!cust || cust.state !== 'seated') {
        el.hidden = true;
        return;
      }
      const seatX = tbl.x < 0 ? tbl.x - 0.6 : tbl.x + 0.6;
      const pt = world.projectToScreen(seatX, 2.05, tbl.z);
      if (!pt.visible) {
        el.hidden = true;
        return;
      }
      el.hidden = false;
      el.style.left = `${Math.max(66, Math.min(world.width - 66, pt.x))}px`;
      el.style.top = `${Math.max(82, Math.min(world.height - 110, pt.y))}px`;
      el.classList.toggle('arguing', cust.arguing);

      const spEl = el.querySelector('.ob-speech');
      if (cust.speech) {
        spEl.textContent = cust.speech;
        spEl.hidden = false;
      } else {
        spEl.hidden = true;
      }

      const servedCopy = [...cust.served];
      el.querySelector('.ob-items').innerHTML = cust.order
        .map((itemId) => {
          const doneIdx = servedCopy.indexOf(itemId);
          const done = doneIdx !== -1;
          if (done) servedCopy.splice(doneIdx, 1);
          return `<span class="ob-item ${done ? 'done' : ''}">${ITEM_SVGS[itemId] || ''}</span>`;
        })
        .join('');

      const pct = Math.max(0, Math.min(100, (cust.patience / cust.maxPatience) * 100));
      const bar = el.querySelector('.ob-bar i');
      bar.style.width = `${pct}%`;
      bar.style.background = pct > 50 ? '#06d6a0' : pct > 28 ? '#ffb81c' : '#ff3b20';
    });

    // Chotu floating speech bubble
    if (engine.chotu.speech) {
      const pt = world.projectToScreen(engine.chotu.x, 2.15, engine.chotu.z);
      chotuBubble.hidden = !pt.visible;
      chotuBubble.style.left = `${pt.x}px`;
      chotuBubble.style.top = `${pt.y}px`;
      chotuBubble.textContent = engine.chotu.speech;
      chotuBubble.classList.toggle('garam', engine.chotu.moodState === 'garam');
    } else {
      chotuBubble.hidden = true;
    }
  }

  window.addEventListener('resize', () => world.resize());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && engine.mode === 'play' && !engine.paused) togglePause(true);
    audio.applyVolume();
  });

  // Main 60 Hz fixed-timestep loop
  let lastT = performance.now();
  let acc = 0;
  const FIXED_DT = 1 / 60;
  function frame(now) {
    requestAnimationFrame(frame);
    const raw = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    audio.tick(engine.mode === 'play', engine.paused, engine.chotu.moodState === 'garam');
    if (!engine.paused && engine.mode === 'play') {
      acc += raw;
      while (acc >= FIXED_DT) {
        engine.step(FIXED_DT);
        acc -= FIXED_DT;
      }
      handleEngineEvents();
    }
    world.render(engine, engine.paused ? 0 : raw);
    updateHudAndBubbles();
  }

  // Render first crisp frame beneath loading splash, then fade splash cleanly
  world.render(engine, 0.016);
  updateHudAndBubbles();
  requestAnimationFrame(frame);

  setTimeout(() => {
    const splash = $('portal-loading-splash');
    if (splash) {
      splash.classList.add('fade-out');
      setTimeout(() => splash.remove(), 360);
    }
    bridge.ready();
  }, 680);
}

boot();
