import * as THREE from "three";
import { validateGameData } from "../core/config/ConfigLoader.mjs";
import { SaveService } from "../core/state/SaveService.mjs";
import { EconomyCalculator } from "../core/simulation/EconomyCalculator.mjs";
import { AchievementTracker } from "../core/simulation/AchievementTracker.mjs";
import { EndlessWaveGenerator } from "../core/simulation/EndlessWaveGenerator.mjs";
import { GameSimulation, RunPhase } from "../core/simulation/GameSimulation.mjs";
import { buildThrowTrajectory } from "../core/simulation/CurveMath.mjs";
import { BossPhase } from "../core/simulation/BossController.mjs";

import { ObjectPool } from "./vfx/ObjectPool.js";
import { CameraJuice } from "./vfx/CameraJuice.js";
import { ShatterAndVfx } from "./vfx/ShatterAndVfx.js";
import { BladeTrailPool } from "./vfx/BladeTrailPool.js";
import { ArenaBuilder } from "./gameplay/ArenaBuilder.js";
import { applyBladeSpin, createBladeMesh } from "./gameplay/BladeMeshFactory.js";
import { HandRigView } from "./gameplay/HandRigView.js";
import { TrajectoryPreview } from "./gameplay/TrajectoryPreview.js";
import { ShieldView } from "./gameplay/ShieldView.js";
import { BossView } from "./gameplay/BossView.js";
import { AudioManager } from "./audio/AudioManager.js";
import { PortalBridge } from "./platform/PortalBridge.js";
import { LocalStorageAdapter } from "./platform/LocalStorageAdapter.js";
import { UiController } from "./ui/UiController.js";

async function loadJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Failed loading ${path}: ${res.status}`);
  return res.json();
}

async function boot() {
  const [balance, blades, bosses, stages, achievements] = await Promise.all([
    loadJson("./data/BalanceConfig.json"),
    loadJson("./data/Blades.json"),
    loadJson("./data/Bosses.json"),
    loadJson("./data/Stages.json"),
    loadJson("./data/Achievements.json"),
  ]);

  const data = validateGameData({ balance, blades, bosses, stages, achievements });
  const saveService = new SaveService(LocalStorageAdapter, data.balance);
  saveService.load();

  const eco = new EconomyCalculator(data.balance, data.bladeMap);
  const achievementTracker = new AchievementTracker(data.achievements, eco);
  const endlessGenerator = new EndlessWaveGenerator({
    economyCalc: eco,
    bosses: data.bosses,
    chapters: data.chapters,
    balance: data.balance,
  });

  const audio = new AudioManager();
  audio.setSettings(saveService.data.settings);
  const portalBridge = new PortalBridge(data.balance.slug);

  // Three.js Renderer + Portrait Camera
  const stageEl = document.getElementById("portrait-stage");
  const canvas = document.getElementById("game-canvas");
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const applyQuality = (high) => {
    renderer.setPixelRatio(high ? Math.min(window.devicePixelRatio || 1, 2) : 1);
  };
  applyQuality(saveService.data.settings.highQuality);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 9 / 16, 0.1, 80);

  const resizeRenderer = () => {
    const w = Math.max(1, stageEl.clientWidth);
    const h = Math.max(1, stageEl.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resizeRenderer();
  window.addEventListener("resize", resizeRenderer);

  const cameraJuice = new CameraJuice(camera, data.balance.juice);
  cameraJuice.setScreenShakeEnabled(saveService.data.settings.screenShake);

  const arena = new ArenaBuilder(scene);
  const shieldView = new ShieldView(
    scene,
    data.balance.physics.shieldCenterY,
    data.balance.physics.shieldRadius
  );
  const bossView = new BossView(scene);
  const handRig = new HandRigView(scene);
  const trajectoryPreview = new TrajectoryPreview(scene, 10);
  const vfx = new ShatterAndVfx(scene);
  const bladeTrails = new BladeTrailPool(scene);

  // 3D Showcase Turntable (Main Menu & Forge)
  const showcaseRoot = new THREE.Group();
  showcaseRoot.position.set(0, 0.75, 5.2);
  scene.add(showcaseRoot);
  let showcaseMesh = null;
  let showcaseBladeId = null;
  let showcaseAngleY = 0;

  const setShowcaseBlade = (bladeId) => {
    if (showcaseBladeId === bladeId && showcaseMesh) return;
    showcaseBladeId = bladeId;
    if (showcaseMesh) showcaseRoot.remove(showcaseMesh);
    showcaseMesh = createBladeMesh(bladeId);
    showcaseMesh.scale.setScalar(2.4);
    showcaseRoot.add(showcaseMesh);
  };
  setShowcaseBlade(saveService.data.equippedBladeId);

  // Flying projectile mesh pool (`15` pre-allocated slots)
  const flyingVisuals = new Map();
  const projectilePool = new ObjectPool(
    () => {
      const grp = new THREE.Group();
      grp.visible = false;
      grp.userData = { cachedBladeId: null, mesh: null };
      scene.add(grp);
      return grp;
    },
    15,
    (grp) => {
      grp.visible = false;
    }
  );

  const releaseAllProjectiles = () => {
    for (const grp of flyingVisuals.values()) {
      projectilePool.release(grp);
    }
    flyingVisuals.clear();
    bladeTrails.clearAll();
  };

  let sim = null;
  let ui = null;
  let lastStageClearAutoTimer = 0;

  const handleSimEvent = (evt) => {
    switch (evt.type) {
      case "StageLoaded": {
        releaseAllProjectiles();
        vfx.clearAll();
        trajectoryPreview.hide();
        cameraJuice.restoreNormalTimeAndFraming();

        const chDef = data.chapters[(evt.stageDef.chapter || 1) - 1] || data.chapters[0];
        arena.setTheme(chDef.theme);
        shieldView.setVisible(true);
        shieldView.loadStageVisuals(evt.stageDef, sim.shield);
        bossView.configureBoss(evt.bossDef);
        handRig.setVisible(true);
        handRig.setEquippedBlade(sim.getEquippedBlade().def.id);
        audio.setMusicMode(evt.bossDef ? "boss" : "combat");
        ui.renderHud();
        break;
      }
      case "BladeLaunched": {
        const b = evt.blade;
        handRig.triggerThrowSnap();
        trajectoryPreview.hide();
        audio.playWhoosh(b.throwType === "Curved", b.isEmber);

        const grp = projectilePool.acquire();
        if (grp.userData.cachedBladeId !== b.bladeId) {
          if (grp.userData.mesh) grp.remove(grp.userData.mesh);
          grp.userData.mesh = createBladeMesh(b.bladeId);
          grp.userData.cachedBladeId = b.bladeId;
          grp.add(grp.userData.mesh);
        }
        const aura = grp.userData.mesh.getObjectByName("emberAura");
        if (aura) aura.visible = b.isEmber;
        grp.visible = true;
        grp.position.set(b.pos.x, b.pos.y, 0);
        flyingVisuals.set(b.uid, grp);
        const bDef = data.bladeMap[b.bladeId];
        bladeTrails.startTrail(b.uid, b.pos.x, b.pos.y, bDef?.trailColor, b.isEmber);
        ui.renderHud();
        break;
      }
      case "ShieldImpact": {
        const { blade, result, gemDinars, unlockedAchievements } = evt;
        const grp = flyingVisuals.get(blade.uid);
        if (grp) {
          projectilePool.release(grp);
          flyingVisuals.delete(blade.uid);
        }
        bladeTrails.endTrail(blade.uid);

        const newlyLodged = sim.shield.stuckBlades.find((s) => s.id === blade.uid);
        if (newlyLodged) shieldView.addStuckBladeVisual(newlyLodged);
        if (result.clearedStuckBladeId) {
          shieldView.removeStuckBladeVisual(result.clearedStuckBladeId);
        }
        if (result.shatteredPlateId) {
          shieldView.destroyPlateVisual(result.shatteredPlateId);
        }
        if (result.collectedGemId) {
          shieldView.collectGemVisual(result.collectedGemId);
          vfx.spawnGemBurst(blade.p2.x, blade.p2.y);
          audio.playGemChime();
          ui.spawnFloatingPopup(`+${gemDinars}`, 36, "#f2b63d");
        }

        shieldView.triggerImpactPunch();
        if (blade.isEmber) {
          vfx.spawnEmberShockwave(blade.p2.x, blade.p2.y);
          audio.playEmberImpact();
          cameraJuice.triggerArmorOrParryClash();
        } else {
          vfx.spawnWoodSplinters(blade.p2.x, blade.p2.y);
          audio.playWoodHit();
          cameraJuice.triggerWoodImpact();
        }

        for (const a of unlockedAchievements || []) {
          ui.showAchievementToast(a);
        }
        ui.renderHud();
        break;
      }
      case "EmberArmed": {
        ui.spawnFloatingPopup("EMBER STRIKE!", 48, "#ff6b1a");
        ui.renderHud();
        break;
      }
      case "ThrowDeflected": {
        const { blade, reason } = evt;
        const grp = flyingVisuals.get(blade.uid);
        if (grp) {
          projectilePool.release(grp);
          flyingVisuals.delete(blade.uid);
        }
        bladeTrails.endTrail(blade.uid);
        vfx.spawnSparks(blade.pos.x, blade.pos.y);
        vfx.spawnRicochetBlade(blade.pos.x, blade.pos.y, blade.pos.x >= 0 ? 1 : -1);
        audio.playIronClang();
        audio.playSealCrack();
        cameraJuice.triggerArmorOrParryClash();
        ui.flashRedVignette();
        ui.spawnFloatingPopup(
          reason === "BossParry" ? "PARRIED!" : reason === "StuckClash" ? "CLASH!" : "ARMOR!",
          40,
          "#e63946"
        );
        ui.renderHud();
        break;
      }
      case "SealSaved": {
        const { blade } = evt;
        const grp = flyingVisuals.get(blade.uid);
        if (grp) {
          projectilePool.release(grp);
          flyingVisuals.delete(blade.uid);
        }
        bladeTrails.endTrail(blade.uid);
        vfx.spawnSparks(blade.pos.x, blade.pos.y);
        vfx.spawnRicochetBlade(blade.pos.x, blade.pos.y, 1);
        audio.playIronClang();
        ui.spawnFloatingPopup("SEAL SAVED!", 40, "#34d399");
        ui.renderHud();
        break;
      }
      case "OnBossPhaseChanged": {
        if (evt.phase === BossPhase.ParryTelegraph) {
          audio.playSwordDrawWarning();
        }
        ui.renderHud();
        break;
      }
      case "KillCamStarted": {
        releaseAllProjectiles();
        trajectoryPreview.hide();
        shieldView.triggerShatter();
        vfx.spawnEmberShockwave(0, data.balance.physics.shieldCenterY);
        audio.playShieldShatter();
        cameraJuice.startKillCam();
        break;
      }
      case "StageCleared": {
        cameraJuice.restoreNormalTimeAndFraming();
        portalBridge.syncCoins(evt.clearDinars);
        if (sim.runMode === "endless") {
          portalBridge.reportScore(sim.endlessScore);
        } else {
          portalBridge.reportScore(evt.clearDinars);
        }
        for (const a of evt.unlockedAchievements || []) {
          ui.showAchievementToast(a);
        }
        ui.showStageClearOverlay(evt);
        break;
      }
      case "RunDefeated": {
        cameraJuice.restoreNormalTimeAndFraming();
        if (sim.runMode === "endless") {
          portalBridge.reportGameOver(sim.endlessScore);
        }
        ui.showDefeatOverlay(evt);
        break;
      }
      case "SecondWindRevived": {
        ui.renderHud();
        break;
      }
      default:
        break;
    }
  };

  sim = new GameSimulation({
    data,
    saveService,
    economyCalc: eco,
    achievementTracker,
    endlessGenerator,
    onEvent: handleSimEvent,
    screenYDown: true,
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
      const isShowcase = screen === "menu" || screen === "forge" || screen === "chapters" || screen === "achievements";
      showcaseRoot.visible = isShowcase;
      shieldView.setVisible(!isShowcase);
      handRig.setVisible(!isShowcase);
      if (isShowcase) {
        bossView.configureBoss(null);
        releaseAllProjectiles();
        trajectoryPreview.hide();
        cameraJuice.restoreNormalTimeAndFraming();
        setShowcaseBlade(
          screen === "forge" ? ui.selectedForgeBladeId : saveService.data.equippedBladeId
        );
        const ch = data.chapters[(saveService.data.unlockedChapter || 1) - 1] || data.chapters[0];
        arena.setTheme(ch.theme);
        audio.setMusicMode("menu");
      }
      if (screen === "forge") {
        showcaseRoot.position.set(0, 1.45, 5.2);
      } else {
        showcaseRoot.position.set(0, 0.75, 5.2);
      }
    },
    onSelectedForgeBladeChanged: (id) => setShowcaseBlade(id),
    onForgeDragDelta: (dx) => {
      showcaseAngleY += dx * 0.015;
    },
    onQualityChanged: (high) => applyQuality(high),
    onShakeChanged: (enabled) => cameraJuice.setScreenShakeEnabled(enabled),
  });

  // Pointer controls on canvas (1-finger touch / mouse parity)
  const toStageCoords = (e) => {
    const rect = canvas.getBoundingClientRect();
    return {
      pointerId: e.pointerId,
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      viewportHeight: rect.height,
    };
  };

  canvas.addEventListener("pointerdown", (e) => {
    audio.unlock();
    if (ui.activeScreen !== "hud" || sim.phase !== RunPhase.Playing) return;
    sim.handlePointerDown(toStageCoords(e));
  });

  window.addEventListener("pointermove", (e) => {
    if (ui.activeScreen !== "hud" || sim.phase !== RunPhase.Playing) return;
    const res = sim.handlePointerMove(toStageCoords(e));
    if (!res) return;
    if (res.state === "AimingCurve") {
      handRig.setAimState({ isAiming: true, steer: res.trajectory.steer });
      trajectoryPreview.show(
        res.trajectory.previewPoints,
        Boolean(res.crossesActiveParry)
      );
    } else if (res.state === "Canceled") {
      handRig.setAimState({ isAiming: false });
      trajectoryPreview.hide();
    }
  });

  const endPointer = (e) => {
    if (ui.activeScreen !== "hud") return;
    handRig.setAimState({ isAiming: false });
    trajectoryPreview.hide();
    sim.handlePointerUp(toStageCoords(e));
  };
  window.addEventListener("pointerup", endPointer);
  window.addEventListener("pointercancel", endPointer);

  window.addEventListener("blur", () => {
    sim.handleFocusLost();
    handRig.setAimState({ isAiming: false });
    trajectoryPreview.hide();
    cameraJuice.restoreNormalTimeAndFraming();
  });

  // Desktop bonus shortcuts (Space/Up = straight throw, Esc/P = pause, F = fullscreen)
  window.addEventListener("keydown", (e) => {
    audio.unlock();
    if (e.code === "KeyF") {
      portalBridge.toggleFullscreen(stageEl);
      return;
    }
    if (e.code === "Escape" || e.code === "KeyP") {
      if (ui.activeScreen === "hud") {
        sim.setPaused(true);
        ui.showScreen("pause");
      } else if (ui.activeScreen === "pause") {
        sim.setPaused(false);
        ui.showScreen("hud");
      }
      return;
    }
    if ((e.code === "Space" || e.code === "ArrowUp") && ui.activeScreen === "hud") {
      e.preventDefault();
      if (sim.canThrowNow()) {
        const traj = buildThrowTrajectory({
          steer: 0,
          isCurved: false,
          physics: data.balance.physics,
          maxCurveAngleDeg: data.balance.input.maxCurveAngleDeg,
        });
        sim.launchTrajectory(traj);
      }
    }
  });

  ui.showScreen("menu");
  portalBridge.notifyReady();

  // Fixed-timestep simulation loop (`1/60s`) decoupled from render FPS
  const fixedDt = data.balance.physics.fixedDt;
  let accumulator = 0;
  let lastTime = performance.now();
  let totalElapsed = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    const rawDt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    totalElapsed += rawDt;

    arena.update(rawDt, totalElapsed);
    audio.updateMusic(rawDt);

    if (showcaseRoot.visible) {
      showcaseAngleY += rawDt * 1.1;
      showcaseRoot.rotation.set(0.25, showcaseAngleY, -0.2);
      renderer.render(scene, camera);
      return;
    }

    const timeScale = sim.isPaused ? 0 : cameraJuice.update(rawDt);
    const scaledDt = rawDt * timeScale;
    accumulator += scaledDt;

    // Limit sub-steps per frame to prevent spiral of death
    let guard = 0;
    while (accumulator >= fixedDt && guard < 8) {
      sim.step(fixedDt);
      accumulator -= fixedDt;
      guard++;
    }

    // Sync active flying blade transforms & spin profiles
    const eqBladeDef = sim.getEquippedBlade().def;
    for (const b of sim.activeBlades) {
      const grp = flyingVisuals.get(b.uid);
      if (grp) {
        grp.position.set(b.pos.x, b.pos.y, 0);
        applyBladeSpin(grp.userData.mesh, eqBladeDef.spinProfile, scaledDt);
        bladeTrails.updatePoint(b.uid, b.pos.x, b.pos.y);
      }
    }

    if (sim.shield) {
      shieldView.update(scaledDt, totalElapsed, sim.shield);
    }
    if (sim.bossController) {
      bossView.update(scaledDt, totalElapsed, sim.bossController);
    }
    handRig.update(rawDt, totalElapsed, {
      isEmberArmed: sim.isEmberArmed,
      quiverRemaining: sim.quiverRemaining,
    });
    vfx.update(scaledDt);
    bladeTrails.update(scaledDt);

    if (sim.phase === RunPhase.StageClear && !sim.bossController) {
      lastStageClearAutoTimer += rawDt;
    } else {
      lastStageClearAutoTimer = 0;
    }

    renderer.render(scene, camera);
  }

  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error("[AncientBladeSlinger] Boot failed:", err);
});
