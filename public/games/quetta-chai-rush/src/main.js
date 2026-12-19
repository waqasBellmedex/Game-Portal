import {
  CafeEngine,
  STATIONS,
  TABLE_POSITIONS,
  parseSave,
  upgradeCost,
  totalStars,
  normalizeHandItem,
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

  world.currentThemeId = null;
  world.setTheme(engine.shift.theme);

  const unlockAudio = () => audio.init();
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio, { passive: true });

  const worldUi = $('world-ui');
  const floatLayer = $('float-layer');
  const edgeFx = $('edge-fx');
  const bannerEl = $('event-banner');
  let bannerTimer = null;
  let tauntActiveUntil = 0;

  function showBanner(text, kind = 'gold', dur = 2400) {
    bannerEl.textContent = text;
    bannerEl.className = `ev-banner on ${kind}`;
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => bannerEl.classList.remove('on'), dur);
  }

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

  const tipNodes = TABLE_POSITIONS.map((tbl) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'tip-pill';
    el.hidden = true;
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

  const khataBtn = document.createElement('button');
  khataBtn.type = 'button';
  khataBtn.className = 'comedy-btn khata';
  khataBtn.hidden = true;
  khataBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.init();
    engine.catchKhataRunner();
  });
  worldUi.appendChild(khataBtn);

  const catBtn = document.createElement('button');
  catBtn.type = 'button';
  catBtn.className = 'comedy-btn cat';
  catBtn.hidden = true;
  catBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.init();
    engine.shooStreetCat();
  });
  worldUi.appendChild(catBtn);

  function spawnFloat(text, wx, wy, wz, color = '#ffe066') {
    const pt = world.projectToScreen(wx, wy, wz);
    if (!pt.visible) return;
    const b = document.createElement('b');
    b.className = 'flt';
    b.textContent = text;
    b.style.left = `${Math.max(58, Math.min(world.width - 58, pt.x))}px`;
    b.style.top = `${Math.max(48, Math.min(world.height - 64, pt.y))}px`;
    b.style.color = color;
    floatLayer.appendChild(b);
    setTimeout(() => b.remove(), 950);
  }

  $('game-canvas').addEventListener('pointerdown', (e) => {
    if (engine.mode !== 'play' || engine.paused) return;
    audio.init();
    const hit = world.pickTarget(e.clientX, e.clientY);
    if (!hit) return;
    audio.fx('tap');
    if (hit.kind === 'station') engine.commandStation(hit.id);
    else if (hit.kind === 'table') engine.commandTable(hit.id);
    else if (hit.kind === 'cat') engine.shooStreetCat();
    else if (hit.kind === 'khata') engine.catchKhataRunner();
  });

  document.querySelectorAll('[data-quick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (engine.mode !== 'play' || engine.paused) return;
      audio.init();
      audio.fx('tap');
      engine.commandStation(btn.dataset.quick);
    });
  });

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

  $('btn-pause').addEventListener('click', () => { audio.init(); audio.fx('tap'); togglePause(true); });
  $('btn-resume').addEventListener('click', () => { audio.fx('tap'); togglePause(false); });
  $('btn-restart-shift').addEventListener('click', () => {
    audio.fx('tap');
    $('pause-modal').hidden = true;
    engine.startShift(engine.shiftIndex);
  });
  $('btn-open-hub').addEventListener('click', () => { audio.fx('tap'); $('pause-modal').hidden = true; openHub(); });
  $('btn-hud-shop').addEventListener('click', () => { audio.init(); audio.fx('tap'); engine.paused = true; openHub(); });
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
    if (typeof shiftIdx === 'number') engine.startShift(shiftIdx);
    else if (engine.mode === 'play') engine.paused = false;
    else engine.startShift(engine.save.lastShift);
  }

  $('hub-close').addEventListener('click', () => { audio.fx('tap'); closeHubAndPlay(); });
  $('hub-play').addEventListener('click', () => { audio.fx('tap'); closeHubAndPlay(engine.save.lastShift); });

  document.querySelectorAll('[data-hub-tab]').forEach((btn) => {
    btn.addEventListener('click', () => { audio.fx('tap'); hubTab = btn.dataset.hubTab; renderHub(); });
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
        const extra = up.id === 'tray'
          ? ` (Now: ${engine.getTrayCapacity()} slot${engine.getTrayCapacity() > 1 ? 's' : ''})`
          : up.id === 'shopkeeper'
            ? (engine.hasShopkeeper() ? ' (HIRED!)' : '')
            : up.id === 'parathamaker'
              ? (engine.hasParathaMaker() ? ' (HIRED!)' : '')
              : up.id === 'tawa'
                ? ` (Pan: ${engine.getTawaCapacity()})`
                : up.id === 'samovar'
                  ? ` (Cups: ${engine.getChaiMaxCups()})`
                  : up.id === 'tuck'
                    ? ` (Stock: ${engine.getPaanMaxStock()})`
                    : '';
        const row = document.createElement('div');
        row.className = 'hub-row';
        row.innerHTML = `
          <div class="hub-info">
            <strong>${up.name}${extra}</strong>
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
        btn.addEventListener('click', () => { audio.fx('tap'); closeHubAndPlay(idx); });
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
    $('res-stars').innerHTML = [1, 2, 4].map((b) => `<span class="${r.mask & b ? 'on' : ''}">★</span>`).join('');
    $('res-stats').innerHTML = `
      <div><span>Orders Served</span><b>${r.ordersServed} / ${r.goalOrders}</b></div>
      <div><span>Coins Earned</span><b><span class="coin-dot" style="width:12px;height:12px;vertical-align:-1px;margin-right:4px;"></span>${r.coinsEarned}</b></div>
      <div><span>Clutch Saves</span><b>${r.clutchSaves || 0}</b></div>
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
    $('btn-res-hub').onclick = () => { audio.fx('tap'); openHub(); };
    $('result-modal').hidden = false;
  }

  function syncScoreBridge() {
    if (engine.coinsEarned !== lastScoreSent) {
      lastScoreSent = engine.coinsEarned;
      bridge.score(engine.coinsEarned);
    }
  }

  function handleEngineEvents() {
    for (const ev of engine.drainEvents()) {
      if (ev.type === 'pour') {
        audio.fx('pour');
        world.puff(ev.x, 1.5, ev.z, 6, ['#fff6df', '#d9822b'], 1.4, 0.16, 1.8, 0.55);
        if (ev.count > 1) spawnFloat(`+${ev.count} CHAI!`, ev.x, 2.2, ev.z, '#ffdf6b');
      } else if (ev.type === 'karak_pour') {
        audio.fx('karak_pour');
        world.zoomPunch = 0.45;
        world.puff(ev.x, 1.8, ev.z, 14, ['#ffd43b', '#fff6df', '#ff9f1c'], 2.2, 0.18, 2.4, 0.7);
        spawnFloat(ev.count > 1 ? `PHENTA ×${ev.count}!` : 'SPECIAL PHENTA!', ev.x, 2.3, ev.z, '#ffd43b');
      } else if (ev.type === 'sizzle') {
        audio.fx('sizzle');
        world.puff(ev.x, 1.3, ev.z, 5, ['#ffe08a', '#fff6df'], 1.1, 0.15, 1.5, 0.45);
      } else if (ev.type === 'flip') {
        audio.fx('flip');
        world.puff(ev.x, 1.6, ev.z, 6, ['#ffcf3d', '#ffffff'], 1.5, 0.14, 1.8, 0.45);
      } else if (ev.type === 'crispy_flip') {
        audio.fx('crispy_flip');
        world.zoomPunch = 0.55;
        world.shake = 0.35;
        world.puff(ev.x, 1.8, ev.z, 14, ['#ffd43b', '#ff8c24', '#ffffff'], 2.4, 0.17, 2.5, 0.65);
        spawnFloat('CRISPY FLIP! +50%', ev.x, 2.3, ev.z, '#ffd43b');
      } else if (ev.type === 'paratha_ready') {
        audio.fx('ready');
        spawnFloat(ev.crispy ? 'CRISPY تیار!' : 'پراٹھا تیار!', ev.x, 1.9, ev.z, '#ffdf6b');
      } else if (ev.type === 'pickup_paratha') {
        audio.fx('tap');
        if (ev.count > 1) spawnFloat(`+${ev.count} PARATHA!`, ev.x, 2.1, ev.z, '#ffd43b');
      } else if (ev.type === 'auto_pickup') {
        audio.fx('ready');
        world.puff(ev.x, 1.4, ev.z, 8, ['#ffcf3d', '#06d6a0', '#ffffff'], 1.6, 0.15, 2.0, 0.5);
        spawnFloat(ev.count > 1 ? `AUTO ×${ev.count}!` : ev.crispy ? 'CRISPY SCOOP!' : 'AUTO SCOOP!', ev.x, 2.0, ev.z, '#06d6a0');
      } else if (ev.type === 'tuck') {
        audio.fx('tuck');
        world.puff(ev.x, 1.4, ev.z, 6, ['#2fa84f', '#ffe066'], 1.4, 0.16, 1.8, 0.5);
        if (ev.count > 1) spawnFloat(`+${ev.count} PAAN!`, ev.x, 2.1, ev.z, '#4ade80');
      } else if (ev.type === 'shopkeeper_hired') {
        audio.fx('clutch_save');
        world.puff(ev.x, 1.6, ev.z, 16, ['#2fa84f', '#ffd43b', '#ffffff'], 2.4, 0.18, 2.5, 0.7);
        showBanner('CHACHA PAANWALA HIRED!', 'go', 2200);
      } else if (ev.type === 'paratha_maker_hired') {
        audio.fx('clutch_save');
        world.puff(ev.x, 1.6, ev.z, 16, ['#ffb81c', '#ff7a1c', '#ffffff'], 2.4, 0.18, 2.5, 0.7);
        showBanner('USTAD PARATHAWALA HIRED!', 'gold', 2200);
      } else if (ev.type === 'paan_walkup_served') {
        audio.fx('sweep_coins');
        world.spawnFlyingCoins(ev.x, 1.3, ev.z, 4);
        world.puff(ev.x, 1.3, ev.z, 8, ['#ffd43b', '#4ade80'], 1.8, 0.15, 2.0, 0.5);
        spawnFloat(`CHACHA +${ev.coins}`, ev.x, 2.2, ev.z, '#4ade80');
        syncScoreBridge();
      } else if (ev.type === 'self_paan_start') {
        audio.fx('argue');
        world.shake = 0.3;
        tauntActiveUntil = performance.now() + 2600;
        showBanner(ev.line, 'gold', 2200);
      } else if (ev.type === 'self_paan_got') {
        audio.fx('tuck');
        tauntActiveUntil = performance.now() + 1400;
        spawnFloat('Khud le liya!', ev.x, 2.2, ev.z, '#ffb81c');
      } else if (ev.type === 'self_paan_empty') {
        audio.fx('burn');
        world.shake = 0.5;
        tauntActiveUntil = performance.now() + 1800;
        spawnFloat(ev.line || 'Dukaan khali?!', ev.x, 2.3, ev.z, '#ff4d3d');
      } else if (ev.type === 'plate_slide') {
        audio.fx('plate_slide');
        world.shake = 0.55;
        world.zoomPunch = 0.5;
        world.spawnPlateSlide(ev.fromX, ev.fromZ, ev.toX, ev.toZ, ev.item);
        spawnFloat('LO BHAI PAKRO!', ev.toX, 2.5, ev.toZ, '#ff5a3c');
      } else if (ev.type === 'serve') {
        audio.fx('serve');
        world.puff(ev.x, 1.4, ev.z, 14, ['#ffcf3d', '#06d6a0', '#ffffff'], 2.5, 0.18, 2.6, 0.65);
        world.spawnFlyingCoins(ev.x, 1.2, ev.z, Math.min(7, 3 + Math.floor(ev.earned / 18)));
        const tag = ev.blackout ? ' 2×!' : ev.khush ? ' ×2!' : '';
        spawnFloat(`+${ev.earned}${tag}`, ev.x, 2.2, ev.z, '#ffdf6b');
        if (ev.combo >= 3) spawnFloat(`COMBO ×${ev.combo}!`, ev.x, 2.75, ev.z, '#06d6a0');
        syncScoreBridge();
      } else if (ev.type === 'clutch_save') {
        audio.fx('clutch_save');
        world.zoomPunch = 0.9;
        world.shake = 0.45;
        showBanner('BACH GAYA! CLUTCH SAVE!', 'go', 1900);
        spawnFloat('BACH GAYA!', ev.x, 2.8, ev.z, '#06d6a0');
      } else if (ev.type === 'sweep_coins') {
        audio.fx('sweep_coins');
        world.spawnFlyingCoins(ev.x, 1.0, ev.z, 4);
        world.puff(ev.x, 1.1, ev.z, 8, ['#ffd43b', '#ffffff'], 1.8, 0.14, 2.0, 0.5);
        spawnFloat(`TIP +${ev.coins}`, ev.x, 1.9, ev.z, '#ffd43b');
        syncScoreBridge();
      } else if (ev.type === 'serve_partial') {
        audio.fx('ready');
        world.puff(ev.x, 1.3, ev.z, 6, ['#fff6df', '#ffcf3d'], 1.6, 0.14, 1.8, 0.5);
      } else if (ev.type === 'burn') {
        audio.fx('burn');
        world.shake = 0.55;
        spawnFloat('جل گیا!', ev.x, 2.0, ev.z, '#ff5a3c');
      } else if (ev.type === 'table_slam') {
        audio.fx('table_slam');
        world.shake = 0.8;
        world.zoomPunch = 0.4;
        world.puff(ev.x, 1.1, ev.z, 10, ['#ff4d3d', '#ffe08a'], 2.2, 0.18, 2.2, 0.6);
        spawnFloat('BREAK KHATAM!', ev.x, 2.4, ev.z, '#ff4d3d');
      } else if (ev.type === 'clapback') {
        audio.fx('argue');
        world.shake = 0.6;
        spawnFloat('KHUD BANA LO!', ev.x, 2.3, ev.z, '#ff5a3c');
      } else if (ev.type === 'calm') {
        audio.fx('calm');
        world.puff(ev.x, 1.6, ev.z, 8, ['#8fe3ff', '#06d6a0'], 1.8, 0.15, 2.0, 0.55);
        spawnFloat('Bas 1 min!', ev.x, 2.2, ev.z, '#8fe3ff');
      } else if (ev.type === 'walkout') {
        audio.fx('walkout');
        world.shake = 0.95;
        spawnFloat('WALKOUT! -1❤', ev.x, 2.4, ev.z, '#ff3b20');
      } else if (ev.type === 'load_shedding_start') {
        audio.fx('load_shedding');
        world.shake = 0.5;
        showBanner('BATTI CHALI GAYI! 2× BLACKOUT TIPS!', 'dark', 3200);
      } else if (ev.type === 'load_shedding_end') {
        audio.fx('ready');
        showBanner('LIGHT AA GAYI!', 'go', 1500);
      } else if (ev.type === 'office_rush') {
        audio.fx('office_rush');
        world.shake = 0.4;
        showBanner('1 PM OFFICE BREAK RUSH!', 'red', 2400);
      } else if (ev.type === 'chacha_lucky_start') {
        audio.fx('chacha_lucky');
        showBanner('CHACHA SPECIAL PAAN! TAP PAAN SHOP!', 'go', 2600);
      } else if (ev.type === 'cricket_fever_start') {
        audio.fx('cricket_sixer');
        world.zoomPunch = 0.65;
        world.shake = 0.4;
        world.puff(0.45, 2.6, -3.3, 18, ['#22c55e', '#ffd43b', '#ffffff'], 2.8, 0.18, 2.8, 0.8);
        showBanner('SIXER!! PATIENCE PAUSED 5s!', 'go', 2600);
      } else if (ev.type === 'barish_start') {
        audio.fx('barish');
        showBanner('BARISH AA GAYI! +50% CHAI & PARATHA!', 'rain', 2800);
      } else if (ev.type === 'cat_spawn') {
        audio.fx('cat_meow');
      } else if (ev.type === 'cat_shooed') {
        audio.fx('cat_meow');
        audio.fx('sweep_coins');
        world.spawnFlyingCoins(ev.x, 0.8, ev.z, 4);
        world.puff(ev.x, 0.7, ev.z, 10, ['#f59e0b', '#ffd43b', '#ffffff'], 2.2, 0.16, 2.2, 0.55);
        spawnFloat(`BHAAG BILLI! +${ev.bonus}`, ev.x, 1.8, ev.z, '#ffd43b');
        syncScoreBridge();
      } else if (ev.type === 'cat_swipe') {
        audio.fx('cat_meow');
        spawnFloat('Meow! Tip le gayi!', ev.x, 1.8, ev.z, '#ff9f1c');
      } else if (ev.type === 'khata_start') {
        audio.fx('khata_alert');
        showBanner('KHATA RUNNER! TAP TO CATCH!', 'red', 2200);
      } else if (ev.type === 'khata_caught') {
        audio.fx('clutch_save');
        world.zoomPunch = 0.6;
        world.shake = 0.45;
        world.spawnFlyingCoins(ev.x, 1.3, ev.z, 6);
        world.puff(ev.x, 1.4, ev.z, 14, ['#ffd43b', '#06d6a0', '#ffffff'], 2.5, 0.18, 2.5, 0.65);
        spawnFloat(`BILL MILA! +${ev.bonus}`, ev.x, 2.3, ev.z, '#06d6a0');
        syncScoreBridge();
      } else if (ev.type === 'khata_escaped') {
        audio.fx('drop');
        spawnFloat('Khata chala gaya!', -3.5, 2.0, 3.5, '#ff9f1c');
      } else if (ev.type === 'fussy_start') {
        audio.fx('argue');
      } else if (ev.type === 'fussy_fixed') {
        audio.fx('karak_pour');
        world.zoomPunch = 0.45;
        world.spawnFlyingCoins(ev.x, 1.4, ev.z, 5);
        world.puff(ev.x, 1.7, ev.z, 12, ['#d9822b', '#ffd43b', '#ffffff'], 2.2, 0.16, 2.4, 0.65);
        spawnFloat(`WAH USTAD! +${ev.bonus}`, ev.x, 2.4, ev.z, '#ffd43b');
        syncScoreBridge();
      } else if (ev.type === 'lucky_paan_claimed') {
        audio.fx('clutch_save');
        world.zoomPunch = 0.6;
        world.puff(ev.x, 1.6, ev.z, 16, ['#06d6a0', '#ffd43b', '#ffffff'], 2.8, 0.18, 2.8, 0.7);
        showBanner('ALL TABLES CALMED! CHOTU COOL!', 'go', 1900);
      } else if (ev.type === 'mood_change') {
        if (ev.to === 'garam') spawnFloat('GARAM MODE! SLIDE!', engine.chotu.x, 2.3, engine.chotu.z, '#ff4d3d');
        if (ev.to === 'khush') spawnFloat('KHUSH ×2!', engine.chotu.x, 2.3, engine.chotu.z, '#06d6a0');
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
    let hh = '';
    for (let i = 0; i < 3; i++) hh += `<span class="hrt ${i < engine.hearts ? 'on' : ''}">${HEART_SVG}</span>`;
    $('hud-hearts').innerHTML = hh;

    const ms = engine.chotu.moodState;
    const moodPill = $('hud-mood');
    moodPill.className = `mood-pill ${engine.loadShedding > 0 ? 'blackout' : engine.cricketFever > 0 ? 'khush' : engine.rainTimer > 0 ? 'rain' : ms}`;
    moodPill.textContent = engine.loadShedding > 0
      ? 'UPS 2×!'
      : engine.cricketFever > 0
        ? 'SIXER!'
        : engine.rainTimer > 0
          ? 'BARISH!'
          : ms === 'khush' ? 'KHUSH ×2' : ms === 'garam' ? 'GARAM!' : 'CHILL';

    const sec = Math.ceil(engine.timeLeft);
    const mm = Math.floor(sec / 60);
    const ss = String(sec % 60).padStart(2, '0');
    $('hud-timer').textContent = `${mm}:${ss}`;
    $('hud-timer').classList.toggle('low', sec <= 12);
    $('hud-orders').textContent = `${engine.ordersServed}/${engine.shift.goalOrders}`;
    $('hud-coins').textContent = String(engine.coinsEarned);
    $('hud-day').textContent = `Day ${engine.shiftIndex + 1} · ${config.themes[engine.shift.theme].timeLabel}`;

    const anyArguing = engine.tables.some((t) => t.customer && t.customer.arguing);
    edgeFx.className = engine.loadShedding > 0 ? 'blackout' : ms === 'garam' ? 'garam' : anyArguing ? 'argue' : ms === 'khush' ? 'khush' : '';

    // Dynamic 1..4 Tray slots in bottom dock!
    const cap = engine.getTrayCapacity();
    $('tray-slots').innerHTML = Array.from({ length: cap }, (_, i) => {
      const raw = engine.chotu.hands[i];
      if (!raw) return `<span class="tray-slot"></span>`;
      const item = normalizeHandItem(raw);
      return `<span class="tray-slot filled ${item.special ? 'spec' : ''}">${ITEM_SVGS[item.id] || ''}</span>`;
    }).join('');

    // Quick station active timing highlights!
    const chaiGold = engine.chaiStation.goldTimer > 0;
    const chaiBtn = document.querySelector('[data-quick="chai"]');
    chaiBtn.classList.toggle('gold-glow', chaiGold);
    $('q-chai-badge').textContent = chaiGold ? '2×' : `${engine.chaiStation.cups}`;

    const readyParathas = engine.tawaSlots.filter((s) => s.state === 'ready').length;
    const burntParathas = engine.tawaSlots.filter((s) => s.state === 'burnt').length;
    const flipParathas = engine.tawaSlots.some((s) => s.flipWindow);
    const cookingParathas = engine.tawaSlots.filter((s) => s.state === 'cooking').length;
    const tawaBtn = document.querySelector('[data-quick="tawa"]');
    tawaBtn.classList.toggle('ready', readyParathas > 0);
    tawaBtn.classList.toggle('gold-glow', flipParathas);
    tawaBtn.classList.toggle('burnt', burntParathas > 0);
    $('q-tawa-badge').textContent = burntParathas ? '!' : flipParathas ? 'FLIP' : readyParathas ? `✓${readyParathas}` : cookingParathas ? '…' : '+';

    const tuckBtn = document.querySelector('[data-quick="tuck"]');
    tuckBtn.classList.toggle('gold-glow', engine.chachaLuckyTimer > 0);
    const paanBadge = $('q-paan-badge');
    if (paanBadge) {
      paanBadge.textContent = engine.chachaLuckyTimer > 0 ? 'BELL' : `${engine.paanStation.stock}`;
    }

    // Contextual one-line tip
    let tip = '';
    if (engine.mode === 'play') {
      if (engine.chachaLuckyTimer > 0) tip = 'Chacha rang the bell! Tap PAAN to calm ALL tables!';
      else if (flipParathas) tip = 'Tap TAWA now for a CRISPY FLIP (+50% coins)!';
      else if (chaiGold) tip = 'Samovar glowing gold! Tap CHAI for Special Phenta!';
      else if (engine.save.tutStep === 0) tip = 'Tap CHAI or TAWA to grab an order (upgrade Tray to carry 4)!';
      else if (engine.save.tutStep === 1) tip = 'Now tap the waiting customer table to serve!';
      else if (ms === 'garam') tip = 'GARAM MODE! Tap a table to SLIDE plates from afar!';
      else if (anyArguing) tip = 'Customer slamming table! Serve fast or tap to calm!';
    }
    const tipEl = $('tip-bar');
    tipEl.textContent = tip;
    tipEl.classList.toggle('on', !!tip);

    // Hide Chai & Tawa stall badges whenever a Paan taunt / self-service walk-up is active so the taunt is 100% clear!
    const anySelfPaanWalk = engine.tables.some(
      (t) => t.customer && (t.customer.state === 'walking_to_paan' || t.customer.state === 'at_paan' || t.customer.state === 'walking_back')
    );
    const hideKitchenBadges = anySelfPaanWalk || performance.now() < tauntActiveUntil;

    // 3D-projected station badges lifted cleanly above counter so zero back-table bubbles ever cover them!
    stationBadges.chai.hidden = hideKitchenBadges;
    const chaiPt = world.projectToScreen(STATIONS.chai.x - 0.42, 2.58, STATIONS.chai.z - 0.35);
    stationBadges.chai.style.left = `${chaiPt.x}px`;
    stationBadges.chai.style.top = `${chaiPt.y}px`;
    stationBadges.chai.className = `st-badge${chaiGold ? ' gold' : ''}`;
    stationBadges.chai.innerHTML = `<span class="st-ico">${ITEM_SVGS.chai}</span><b>${chaiGold ? 'PHENTA!' : `${engine.chaiStation.cups}/${engine.chaiStation.maxCups}`}</b>`;

    stationBadges.tawa.hidden = hideKitchenBadges;
    const tawaPt = world.projectToScreen(STATIONS.tawa.x + 0.12, 2.42, STATIONS.tawa.z - 0.38);
    stationBadges.tawa.style.left = `${tawaPt.x}px`;
    stationBadges.tawa.style.top = `${tawaPt.y}px`;
    const slot0 = engine.tawaSlots[0];
    const tawaCap = engine.tawaSlots.length;
    let tawaTxt = tawaCap > 1 ? `TAWA ${readyParathas}/${tawaCap}` : 'TAWA';
    let tawaCls = 'st-badge';
    if (burntParathas > 0) { tawaTxt = 'BURNT! TAP'; tawaCls += ' warn'; }
    else if (flipParathas) { tawaTxt = 'FLIP NOW!'; tawaCls += ' gold'; }
    else if (readyParathas > 0) { tawaTxt = tawaCap > 1 ? `READY ${readyParathas}/${tawaCap}` : 'READY!'; tawaCls += ' good'; }
    else if (slot0 && slot0.state === 'cooking') { tawaTxt = `${Math.round(slot0.progress * 100)}%`; }
    stationBadges.tawa.className = tawaCls;
    stationBadges.tawa.innerHTML = `<span class="st-ico">${ITEM_SVGS.paratha}</span><b>${tawaTxt}</b>`;

    const tuckPt = world.projectToScreen(STATIONS.tuck.x + 0.25, 2.82, STATIONS.tuck.z - 0.3);
    stationBadges.tuck.style.left = `${tuckPt.x}px`;
    stationBadges.tuck.style.top = `${tuckPt.y}px`;
    stationBadges.tuck.className = `st-badge${engine.chachaLuckyTimer > 0 ? ' good' : ''}`;
    const paanLbl = engine.chachaLuckyTimer > 0
      ? 'LUCKY PAAN!'
      : `PAAN ${engine.paanStation.stock}/${engine.paanStation.maxStock}`;
    stationBadges.tuck.innerHTML = `<span class="st-ico">${ITEM_SVGS.tuck}</span><b>${paanLbl}</b>`;

    // 3D-projected Customer Order Bubbles + Waiting Table Tip Pills
    engine.tables.forEach((tbl, idx) => {
      const tipElNode = tipNodes[idx];
      if (tbl.tipCoins > 0) {
        const tpt = world.projectToScreen(tbl.x, 1.28, tbl.z);
        tipElNode.hidden = !tpt.visible;
        tipElNode.style.left = `${tpt.x}px`;
        tipElNode.style.top = `${tpt.y}px`;
        tipElNode.innerHTML = `<span class="coin-dot" style="width:11px;height:11px;"></span>+${tbl.tipCoins}`;
      } else {
        tipElNode.hidden = true;
      }

      const el = tableNodes[idx];
      if (!el) return;
      const cust = tbl.customer;
      const isSelfWalk = cust && (cust.state === 'walking_to_paan' || cust.state === 'at_paan' || cust.state === 'walking_back');
      const isFussy = cust && cust.fussySip;
      if (!cust || (cust.state !== 'seated' && !isSelfWalk && !isFussy)) { el.hidden = true; return; }
      const seatX = isSelfWalk ? cust.x : (tbl.x < 0 ? tbl.x - 0.6 : tbl.x + 0.6);
      const seatZ = isSelfWalk ? cust.z : tbl.z;
      const pt = world.projectToScreen(seatX, 2.05, seatZ);
      if (!pt.visible) { el.hidden = true; return; }
      el.hidden = false;
      el.style.left = `${Math.max(72, Math.min(world.width - 72, pt.x))}px`;
      el.style.top = `${Math.max(82, Math.min(world.height - 110, pt.y))}px`;
      el.classList.toggle('impatient', (cust.frustrationStage === 1 && !cust.arguing) || isSelfWalk);
      el.classList.toggle('self-taunt', Boolean(isSelfWalk));
      el.classList.toggle('fussy', Boolean(isFussy));
      el.classList.toggle('arguing', cust.arguing);

      const spEl = el.querySelector('.ob-speech');
      if (isFussy) {
        spEl.textContent = `${cust.speech} TAP!`;
        spEl.hidden = false;
      } else if (cust.speech) {
        spEl.textContent = cust.speech;
        spEl.hidden = false;
      } else {
        spEl.hidden = true;
      }

      const servedCopy = [...cust.served];
      el.querySelector('.ob-items').innerHTML = isFussy
        ? `<span class="ob-item">${ITEM_SVGS.chai}</span>`
        : cust.order
          .map((itemId) => {
            const doneIdx = servedCopy.indexOf(itemId);
            const done = doneIdx !== -1;
            if (done) servedCopy.splice(doneIdx, 1);
            return `<span class="ob-item ${done ? 'done' : ''}">${ITEM_SVGS[itemId] || ''}</span>`;
          })
          .join('');

      const pct = isFussy
        ? Math.max(0, Math.min(100, (cust.fussyTimer / 4.2) * 100))
        : Math.max(0, Math.min(100, (cust.patience / cust.maxPatience) * 100));
      const bar = el.querySelector('.ob-bar i');
      bar.style.width = `${pct}%`;
      bar.style.background = isFussy ? '#38bdf8' : pct > 50 ? '#06d6a0' : pct > 25 ? '#ffb81c' : '#ff3b20';
    });

    // Tappable Sneaky Khata Runner bubble!
    if (engine.khataRunner && !engine.khataRunner.caught) {
      const kr = engine.khataRunner;
      const pt = world.projectToScreen(kr.x, 2.05, kr.z);
      khataBtn.hidden = !pt.visible;
      khataBtn.style.left = `${Math.max(76, Math.min(world.width - 76, pt.x))}px`;
      khataBtn.style.top = `${Math.max(82, Math.min(world.height - 110, pt.y))}px`;
      khataBtn.textContent = `${kr.speech} TAP!`;
    } else {
      khataBtn.hidden = true;
    }

    // Tappable Cheeky Mohalla Cat bubble!
    if (engine.streetCat && !engine.streetCat.shooed) {
      const cat = engine.streetCat;
      const pt = world.projectToScreen(cat.x, 1.05, cat.z);
      catBtn.hidden = !pt.visible;
      catBtn.style.left = `${Math.max(62, Math.min(world.width - 62, pt.x))}px`;
      catBtn.style.top = `${Math.max(82, Math.min(world.height - 110, pt.y))}px`;
      catBtn.textContent = 'Hatt Billi! TAP!';
    } else {
      catBtn.hidden = true;
    }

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

  let lastT = performance.now();
  let acc = 0;
  const FIXED_DT = 1 / 60;
  function frame(now) {
    requestAnimationFrame(frame);
    const raw = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    audio.tick(engine.mode === 'play', engine.paused, engine.chotu.moodState === 'garam', engine.loadShedding > 0);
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
