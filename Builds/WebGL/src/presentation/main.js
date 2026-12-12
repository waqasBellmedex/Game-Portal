import * as THREE from "three";
import { validateLegionData } from "../core/config/ConfigLoader.mjs";
import { SaveService } from "../core/state/SaveService.mjs";
import { EconomyCalculator } from "../core/simulation/EconomyCalculator.mjs";
import {
  AchievementTracker,
  EndlessWaveGenerator,
} from "../core/simulation/EndlessAndAchievements.mjs";
import { LaneSimulation, StagePhase } from "../core/simulation/LaneSimulation.mjs";

import { CameraJuice } from "./vfx/CameraJuice.js";
import { getEnvReflectionTexture } from "./vfx/BridgeTextures.js";
import { BridgeBuilder } from "./gameplay/BridgeBuilder.js";
import { SquadFormationView } from "./gameplay/SquadFormationView.js";
import { BulletAndVfxPool } from "./gameplay/BulletAndVfxPool.js";
import { GateAndBarrelView } from "./gameplay/GateAndBarrelView.js";
import { EnemyAndBossView } from "./gameplay/EnemyAndBossView.js";
import { AudioManager } from "./audio/AudioManager.js";
import { PortalBridge } from "./platform/PortalBridge.js";
import { LocalStorageAdapter } from "./platform/LocalStorageAdapter.js";
import { UiController } from "./ui/UiController.js";

async function loadJson(p) {
  const res = await fetch(p);
  if (!res.ok) throw new Error(`Failed loading ${p}: ${res.status}`);
  return res.json();
}

async function boot() {
  const [balance, weaponsData, bossesData, stagesData, achievements] = await Promise.all([
    loadJson("./data/BalanceConfig.json"),
    loadJson("./data/Weapons.json"),
    loadJson("./data/Bosses.json"),
    loadJson("./data/Stages.json"),
    loadJson("./data/Achievements.json"),
  ]);

  const data = validateLegionData({ balance, weaponsData, bossesData, stagesData, achievements });
  const saveService = new SaveService(LocalStorageAdapter, data.balance);
  saveService.load();

  const eco = new EconomyCalculator(data.balance, data.weaponMap);
  const achievementTracker = new AchievementTracker(data.achievements, eco);
  const endlessGenerator = new EndlessWaveGenerator({
    economyCalc: eco,
    zones: data.zones,
    bosses: data.bosses,
  });

  const audio = new AudioManager();
  audio.setSettings(saveService.data.settings);
  const portalBridge = new PortalBridge(data.balance.slug);

  const stageEl = document.getElementById("portrait-stage");
  const canvas = document.getElementById("game-canvas");
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const applyQuality = (high) => {
    renderer.setPixelRatio(high ? Math.min(window.devicePixelRatio || 1, 2) : 1);
  };
  applyQuality(saveService.data.settings.highQuality);

  const scene = new THREE.Scene();
  scene.environment = getEnvReflectionTexture();
  const camera = new THREE.PerspectiveCamera(44, 9 / 16, 0.1, 140);

  const resize = () => {
    const w = Math.max(1, stageEl.clientWidth);
    const h = Math.max(1, stageEl.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener("resize", resize);

  const cameraJuice = new CameraJuice(camera, data.balance.juice);
  cameraJuice.setScreenShakeEnabled(saveService.data.settings.screenShake);

  const bridge = new BridgeBuilder(scene);
  const squadView = new SquadFormationView(scene);
  const bulletVfx = new BulletAndVfxPool(scene);
  const gateBarrelView = new GateAndBarrelView(scene);
  const enemyBossView = new EnemyAndBossView(scene);

  let sim = null;
  let ui = null;

  const onSimEvent = (evt) => {
    switch (evt.type) {
      case "StageLoaded": {
        bulletVfx.clearAll();
        gateBarrelView.clearAll();
        enemyBossView.clearAll();
        cameraJuice.restoreNormalTimeAndFraming();
        const zoneDef = data.zones[(evt.stageDef.zone || 1) - 1] || data.zones[0];
        bridge.setTheme(zoneDef.theme);
        audio.setMusicMode("combat");
        ui.renderHud();
        break;
      }
      case "VolleyFired": {
        squadView.triggerMuzzleFlash();
        audio.playShot();
        break;
      }
      case "GateShot": {
        gateBarrelView.pulseGate(evt.gate.pairId, evt.gate.side);
        audio.playGatePing(0.5);
        if (evt.flippedToPositive) {
          audio.playBlueGateChime();
          bulletVfx.spawnBurst(evt.gate.centerX, 1.2, 8, "#2D8CFF", 1.2);
        }
        break;
      }
      case "GatePairCrossed": {
        bulletVfx.spawnBurst(
          evt.chosenGate.centerX,
          1.2,
          0.4,
          evt.isPositive ? "#2D8CFF" : "#FF384C",
          1.4
        );
        if (evt.isPositive) audio.playBlueGateChime();
        else audio.playRedGateCrunch();
        ui.renderHud();
        break;
      }
      case "BarrelShattered": {
        bulletVfx.spawnBurst(evt.barrel.x, 0.8, evt.barrel.z, evt.barrel.def.color, 1.5);
        audio.playBarrelCrack();
        ui.renderHud();
        break;
      }
      case "EnemyKilled": {
        bulletVfx.spawnBurst(evt.enemy.x, 0.6, evt.enemy.z, evt.enemy.def.color, 1.0);
        audio.playEnemyPop(evt.enemy.def.aoeOnDeath);
        ui.renderHud();
        break;
      }
      case "VoltExplosion": {
        bulletVfx.spawnShockwave(evt.x, evt.z, "#F97316");
        break;
      }
      case "BossWarningStarted": {
        audio.playBossSiren();
        audio.setMusicMode("boss");
        ui.renderHud();
        break;
      }
      case "SquadDamaged": {
        cameraJuice.triggerSquadDamageShake();
        bulletVfx.spawnBurst(sim.squadAnchorX, 0.7, 0, "#FF384C", 1.1);
        ui.renderHud();
        break;
      }
      case "BossFinisherStarted": {
        bulletVfx.spawnBurst(evt.boss.x, 2.2, evt.boss.z, "#FFC83D", 2.4);
        bulletVfx.spawnShockwave(evt.boss.x, evt.boss.z, "#FFC83D");
        audio.playBossExplosion();
        cameraJuice.startBossFinisher(evt.boss.z);
        break;
      }
      case "StageVictory": {
        cameraJuice.restoreNormalTimeAndFraming();
        portalBridge.syncCredits(evt.clearCredits);
        portalBridge.reportScore(
          sim.runMode === "endless" ? sim.endlessScore : sim.runCredits
        );
        for (const a of evt.unlockedAchievements || []) ui.showAchievementToast(a);
        ui.showVictoryOverlay(evt);
        break;
      }
      case "RunDefeated": {
        cameraJuice.restoreNormalTimeAndFraming();
        if (sim.runMode === "endless") portalBridge.reportGameOver(sim.endlessScore);
        ui.showDefeatOverlay(evt);
        break;
      }
      default:
        break;
    }
  };

  sim = new LaneSimulation({
    data,
    saveService,
    economyCalc: eco,
    achievementTracker,
    endlessGenerator,
    onEvent: onSimEvent,
  });

  ui = new UiController({
    data,
    sim,
    saveService,
    eco,
    achievements: achievementTracker,
    audio,
    portalBridge,
    onScreenChanged: (screen) => {
      if (screen === "home" || screen === "armory" || screen === "stages") {
        bulletVfx.clearAll();
        gateBarrelView.clearAll();
        enemyBossView.clearAll();
        cameraJuice.restoreNormalTimeAndFraming();
        sim.squadCount = saveService.data.startingSquadLevel || 1;
        sim.squadAnchorX = 0;
        sim.squadTargetX = 0;
        const zNum = Math.min(4, Math.ceil((saveService.data.unlockedStage || 1) / 5));
        bridge.setTheme(data.zones[zNum - 1]?.theme || "outpost");
        audio.setMusicMode("menu");
      }
    },
    onArmoryWeaponChanged: (wpnId) => {
      if (saveService.data.unlockedWeapons.includes(wpnId)) {
        saveService.data.equippedWeaponId = wpnId;
      }
      squadView.applyWeaponStyle(data.weaponMap[wpnId]);
    },
    onQualityChanged: (high) => applyQuality(high),
    onShakeChanged: (en) => cameraJuice.setScreenShakeEnabled(en),
  });

  // Pointer drag + Keyboard controls (`A`/`D`, `Left`/`Right`, `Esc`/`P`, `F`)
  let activePointerId = null;
  let lastPointerX = 0;
  const keys = new Set();

  canvas.addEventListener("pointerdown", (e) => {
    audio.unlock();
    if (ui.activeScreen !== "hud" || activePointerId !== null) return;
    activePointerId = e.pointerId;
    lastPointerX = e.clientX;
  });
  window.addEventListener("pointermove", (e) => {
    if (ui.activeScreen !== "hud" || e.pointerId !== activePointerId) return;
    const dx = e.clientX - lastPointerX;
    lastPointerX = e.clientX;
    // Camera faces +Z from -Z so world -X is screen right; invert dx cleanly
    sim.moveHorizontalDelta(-dx, stageEl.clientWidth);
  });
  const endDrag = (e) => {
    if (e.pointerId === activePointerId) activePointerId = null;
  };
  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);

  window.addEventListener("blur", () => {
    activePointerId = null;
    keys.clear();
    cameraJuice.restoreNormalTimeAndFraming();
  });

  window.addEventListener("keydown", (e) => {
    audio.unlock();
    keys.add(e.code);
    if (e.code === "KeyF") portalBridge.toggleFullscreen(stageEl);
    if (e.code === "Escape" || e.code === "KeyP") {
      if (ui.activeScreen === "hud") {
        sim.setPaused(true);
        ui.showScreen("pause");
      } else if (ui.activeScreen === "pause") {
        sim.setPaused(false);
        ui.showScreen("hud");
      }
    }
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));

  ui.showScreen("home");
  portalBridge.notifyReady();

  // Fixed-timestep simulation loop (`60 Hz`)
  const fixedDt = data.balance.physics.fixedDt;
  let accumulator = 0;
  let lastTime = performance.now();
  let elapsed = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    const rawDt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += rawDt;

    audio.updateMusic(rawDt);

    if (ui.activeScreen !== "hud") {
      bridge.update(rawDt, 2.2, false);
      const previewWpn =
        ui.activeScreen === "armory"
          ? data.weaponMap[ui.selectedWeaponId]
          : sim.getEquippedWeapon();
      squadView.update(rawDt, elapsed, {
        squadCount: ui.activeScreen === "armory" ? 1 : saveService.data.startingSquadLevel,
        anchorX: 0,
        leanDeg: 0,
        shieldTimer: 0,
        weaponDef: previewWpn,
        isMoving: false,
      });
      if (ui.activeScreen === "armory") {
        camera.position.set(Math.sin(elapsed * 0.9) * 3.2, 2.1, -3.5);
        camera.lookAt(0, 0.85, 0);
      } else {
        cameraJuice.update(rawDt, 0);
      }
      renderer.render(scene, camera);
      return;
    }

    // Keyboard lateral assist
    if (!sim.isPaused && (sim.phase === StagePhase.Active || sim.phase === StagePhase.BossWarning || sim.phase === StagePhase.BossFight)) {
      if (keys.has("ArrowLeft") || keys.has("KeyA")) sim.moveHorizontalDelta(420 * rawDt, 360);
      if (keys.has("ArrowRight") || keys.has("KeyD")) sim.moveHorizontalDelta(-420 * rawDt, 360);
    }

    const timeScale = sim.isPaused ? 0 : cameraJuice.update(rawDt, sim.squadAnchorX);
    const scaledDt = rawDt * timeScale;
    accumulator += scaledDt;

    let guard = 0;
    while (accumulator >= fixedDt && guard < 8) {
      sim.step(fixedDt);
      accumulator -= fixedDt;
      guard++;
    }

    const activePlay =
      !sim.isPaused &&
      (sim.phase === StagePhase.Active ||
        sim.phase === StagePhase.BossWarning ||
        sim.phase === StagePhase.BossFight);

    bridge.update(scaledDt, sim.stageDef?.scrollSpeed || 4.5, activePlay);
    squadView.update(scaledDt, elapsed, {
      squadCount: sim.squadCount,
      anchorX: sim.squadAnchorX,
      leanDeg: sim.squadLeanDeg,
      shieldTimer: sim.shieldTimer,
      weaponDef: sim.getEquippedWeapon(),
      isMoving: activePlay,
    });
    bulletVfx.syncBullets(sim.projectiles);
    bulletVfx.update(scaledDt);
    gateBarrelView.sync(scaledDt, sim.gatePairs, sim.barrels);
    enemyBossView.sync(scaledDt, elapsed, sim.enemies, sim.boss);

    if (activePlay) ui.renderHud();

    renderer.render(scene, camera);
  }

  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error("[LegionGate] Boot failed:", err);
});
