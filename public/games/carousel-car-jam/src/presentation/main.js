import { CarouselJamEngine } from "../core/CarouselJamEngine.mjs";
import { CarouselScene3D } from "./CarouselScene3D.js";
import { SoundFx } from "./SoundFx.js";
import { PortalBridge } from "./PortalBridge.js";

const SAVE_KEY = "CAROUSEL_CAR_JAM_V1";

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { level: 1, coins: 150, muted: false };
    const p = JSON.parse(raw);
    return {
      level: Math.max(1, Number(p.level) || 1),
      coins: Math.max(0, Number(p.coins) ?? 150),
      muted: Boolean(p.muted),
    };
  } catch {
    return { level: 1, coins: 150, muted: false };
  }
}

function saveState(d) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(d));
  } catch {
    // Ignore storage errors
  }
}

function boot() {
  const save = loadSave();
  const engine = new CarouselJamEngine();
  engine.coins = save.coins;
  engine.startLevel(save.level);

  const sfx = new SoundFx();
  sfx.muted = save.muted;
  const portal = new PortalBridge("carousel-car-jam");

  const canvas = document.getElementById("gl-canvas");
  const scene3d = new CarouselScene3D(canvas);

  const coinsEl = document.getElementById("hud-coins");
  const levelEl = document.getElementById("hud-level");
  const muteBtn = document.getElementById("btn-mute");
  const restartBtn = document.getElementById("btn-restart");
  const vipHint = document.getElementById("vip-banner");

  const btnShuffle = document.getElementById("btn-shuffle");
  const btnExtraBay = document.getElementById("btn-extrabay");
  const btnVip = document.getElementById("btn-vip");

  const overlay = document.getElementById("end-overlay");
  const ovTitle = document.getElementById("ov-title");
  const ovSub = document.getElementById("ov-sub");
  const ovBtn = document.getElementById("ov-btn");

  function syncHud() {
    coinsEl.textContent = `${engine.coins}`;
    levelEl.textContent = `LEVEL ${engine.level}`;
    muteBtn.textContent = sfx.muted ? "🔇" : "🔊";
    vipHint.style.display = engine.vipMode ? "block" : "none";

    save.level = engine.level;
    save.coins = engine.coins;
    save.muted = sfx.muted;
    saveState(save);
  }

  function checkEndState() {
    if (overlay.classList.contains("open")) return;
    if (engine.status === "victory") {
      sfx.playVictory();
      save.level = engine.level + 1;
      saveState(save);
      portal.reportScore(engine.coins);
      ovTitle.textContent = `LEVEL ${engine.level} CLEAR!`;
      ovSub.textContent = `All passengers boarded! Coins: ${engine.coins}`;
      ovBtn.textContent = "Next Level";
      overlay.classList.add("open");
    } else if (engine.status === "failed") {
      sfx.playFail();
      portal.reportGameOver(engine.coins);
      ovTitle.textContent = "MISSION FAILED";
      ovSub.textContent = engine.failReason || "No spare bays left!";
      ovBtn.textContent = "Retry Level";
      overlay.classList.add("open");
    }
  }

  function resize() {
    const r = canvas.parentElement.getBoundingClientRect();
    scene3d.resize(Math.max(1, r.width), Math.max(1, r.height));
  }
  resize();
  window.addEventListener("resize", resize);

  canvas.addEventListener("pointerdown", (e) => {
    if (engine.status !== "playing") return;
    sfx.unlock();
    const vid = scene3d.pickLotVehicle(e.clientX, e.clientY);
    if (!vid) return;

    const res = engine.tapVehicle(vid);
    if (!res.ok) {
      sfx.playBlocked();
      if (res.reason === "blocked") scene3d.triggerBlockedShake(vid);
      syncHud();
      checkEndState();
      return;
    }

    sfx.playDrive();
    scene3d.animateCarToBay(res.vehicle, res.bayIdx, engine.openBays);
    if (res.boarded?.departed?.length) {
      sfx.playDepart();
      for (const dep of res.boarded.departed) {
        scene3d.animateCarDepart(dep.vehicle, dep.bayIdx, engine.openBays);
      }
    }
    syncHud();
    checkEndState();
  });

  btnShuffle.addEventListener("click", () => {
    sfx.unlock();
    if (engine.useShuffle().ok) {
      sfx.playDrive();
      syncHud();
    } else {
      sfx.playBlocked();
    }
  });

  btnExtraBay.addEventListener("click", () => {
    sfx.unlock();
    if (engine.useExtraBay().ok) {
      sfx.playDepart();
      syncHud();
    } else {
      sfx.playBlocked();
    }
  });

  btnVip.addEventListener("click", () => {
    sfx.unlock();
    if (engine.useVip().ok) {
      sfx.playBoard();
      syncHud();
    } else {
      sfx.playBlocked();
    }
  });

  ovBtn.addEventListener("click", () => {
    sfx.unlock();
    overlay.classList.remove("open");
    if (engine.status === "victory") {
      engine.startLevel(engine.level + 1);
    } else {
      engine.startLevel(engine.level);
    }
    syncHud();
  });

  muteBtn.addEventListener("click", () => {
    sfx.unlock();
    sfx.muted = !sfx.muted;
    syncHud();
  });

  restartBtn.addEventListener("click", () => {
    sfx.unlock();
    overlay.classList.remove("open");
    engine.startLevel(engine.level);
    syncHud();
  });

  let last = performance.now();
  let elapsed = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    elapsed += dt;

    if (engine.status === "playing") {
      const tickRes = engine.step(dt);
      if (tickRes.boarded.length) sfx.playBoard();
      if (tickRes.departed.length) {
        sfx.playDepart();
        for (const dep of tickRes.departed) {
          scene3d.animateCarDepart(dep.vehicle, dep.bayIdx, engine.openBays);
        }
        portal.reportScore(engine.coins);
        syncHud();
      }
      checkEndState();
    }

    scene3d.syncState(engine, dt, elapsed);
  }

  syncHud();
  portal.notifyReady();
  requestAnimationFrame(frame);
}

boot();
