import * as THREE from "three";
import { GAME_CONFIG } from "./config.js";
import { sfx } from "./audio.js";
import { InputController } from "./input.js";
import { AssetLibrary } from "./assets.js";
import {
  buildCourtyardEnvironment,
  createBreakfastMesh,
  createEggConveyor,
  createEggMesh,
  createGroundPad,
  createGroundTrail,
  createStatusBadge,
} from "./world.js";
import {
  CafeWaiterActor,
  CoopChickens,
  CustomerManager,
  EggRunnerActor,
  FarmHelperActor,
  PlayerActor,
  SellerActor,
} from "./entities.js";

class EggFarmGame {
  constructor() {
    this.canvas = document.getElementById("game-canvas");
    this.cashEl = document.getElementById("hud-cash");
    this.eggsEl = document.getElementById("hud-eggs");
    this.cornEl = document.getElementById("hud-corn");
    this.goalEl = document.getElementById("hud-goal");
    this.popupsEl = document.getElementById("floating-popups");
    this.loadingEl = document.getElementById("loading-screen");
    this.loadingBarEl = document.getElementById("loading-bar");
    this.tutorialHintEl = document.getElementById("tutorial-hint");

    this.state = this._defaultState();
    this.assets = new AssetLibrary();
    this.clock = new THREE.Clock();

    this.zoom = GAME_CONFIG.camera.defaultZoom;
    this.coopEggMeshes = [];
    this.counterEggMeshes = [];
    this.cafeEggMeshes = [];
    this.cafePlateMeshes = [];
    this.cornPlots = [];

    this.sellerActor = null;
    this.farmHelperActor = null;
    this.eggRunnerActor = null;
    this.cafeWaiterActor = null;
    this.conveyor = null;

    this.layTimer = 0;
    this.emergencyFeedTimer = 0;
    this.pickupTimer = 0;
    this.cornTimer = 0;
    this.dropTimer = 0;
    this.sellTimer = 0;
    this.cafeCookTimer = 0;
    this.cafeServeTimer = 0;
    this.beltTimer = 0;
    this.padTimers = new Map();
    this.needWarnTimers = new Map();
    this.totalEarned = 0;
  }

  _defaultState() {
    return {
      cash: GAME_CONFIG.startingCash,
      coopFeed: GAME_CONFIG.egg.starterFeed,
      coopEggs: 2,
      counterEggs: 0,
      sellerHired: false,
      cornUnlocked: false,
      farmHelperHired: false,
      autoBeltUnlocked: false,
      cafeUnlocked: false,
      cafeEggs: 0,
      cafePlates: 0,
      eggRunnerHired: false,
      cafeWaiterHired: false,
      carryLevel: 0,
      goldenEggs: false,
    };
  }

  async init() {
    this._setupRenderer();
    this._setupControls();

    await this.assets.preloadAll((p) => {
      this.loadingBarEl.style.width = `${Math.round(p * 100)}%`;
    });

    buildCourtyardEnvironment(this.scene, this.assets);
    this._setupCoop();
    this._setupSellCounter();
    this._setupCornField();
    this._setupCafe();
    this._setupUpgrades();

    this.player = new PlayerActor(this.assets);
    this.scene.add(this.player.root);

    this.marketCustomers = new CustomerManager(this.scene, this.assets, {
      queueSlots: GAME_CONFIG.sellCounter.queueSlots,
      label: "EGGS",
      accentColor: "#f59e0b",
      spawnPos: { x: 1.5, z: 3.5 },
      exitDir: { vx: 4.5, vz: 2.2, faceX: 1, faceZ: -1 },
    });

    this.cafeCustomers = new CustomerManager(this.scene, this.assets, {
      queueSlots: GAME_CONFIG.cafe.queueSlots,
      label: "BREAKFAST",
      accentColor: "#fb923c",
      spawnPos: { x: -1.8, z: 10.5 },
      exitDir: { vx: 0.2, vz: 4.8, faceX: 1, faceZ: 0 },
    });

    this.trail = createGroundTrail();
    this.scene.add(this.trail.group);

    this._syncEggMeshes();
    this._syncCafeMeshes();
    this._syncHud();
    this.loadingEl.classList.add("hidden");

    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        { type: "GAME_READY", slug: GAME_CONFIG.slug },
        window.location.origin
      );
    }

    this._loop();
  }

  _adjustZoom(factor) {
    const { minZoom, maxZoom } = GAME_CONFIG.camera;
    this.zoom = Math.max(minZoom, Math.min(maxZoom, this.zoom * factor));
  }

  _setupRenderer() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      GAME_CONFIG.camera.fov,
      window.innerWidth / window.innerHeight,
      0.1,
      120
    );

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    window.addEventListener("resize", () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  _setupControls() {
    const joyEl = document.getElementById("joystick");
    const knobEl = document.getElementById("joystick-knob");
    this.input = new InputController(
      this.canvas,
      joyEl,
      knobEl,
      () => {
        if (this.tutorialHintEl) this.tutorialHintEl.classList.add("fade-out");
      },
      (factor) => this._adjustZoom(factor)
    );

    document.getElementById("btn-zoom-in").addEventListener("click", () => {
      this._adjustZoom(0.84);
    });
    document.getElementById("btn-zoom-out").addEventListener("click", () => {
      this._adjustZoom(1.18);
    });

    const muteBtn = document.getElementById("btn-mute");
    muteBtn.addEventListener("click", () => {
      const muted = sfx.toggleMute();
      muteBtn.textContent = muted ? "Muted" : "Sound On";
    });

    document.getElementById("btn-reset").addEventListener("click", () => {
      window.location.reload();
    });
  }

  _setupCoop() {
    const cfg = GAME_CONFIG.coop;
    const coopGroup = new THREE.Group();
    coopGroup.position.set(cfg.pos.x, 0, cfg.pos.z);
    coopGroup.rotation.y = cfg.rotationY;

    const { scene: coopModel } = this.assets.spawn("coop");
    coopGroup.add(coopModel);
    this.chickens = new CoopChickens(coopGroup, this.assets, cfg.chickenCount);
    this.scene.add(coopGroup);

    this.coopStatusBadge = createStatusBadge(
      `FEED: ${this.state.coopFeed}/${GAME_CONFIG.egg.maxFeed}`,
      `EGGS: ${this.state.coopEggs}/${GAME_CONFIG.egg.maxCoopStock}`,
      "#facc15"
    );
    this.coopStatusBadge.sprite.position.set(cfg.pos.x, 3.85, cfg.pos.z);
    this.scene.add(this.coopStatusBadge.sprite);

    this.eggPad = createGroundPad({
      x: cfg.eggPad.x,
      z: cfg.eggPad.z,
      title: "PICK EGGS",
      subtitle: "",
      accent: "#38bdf8",
      radius: 1.35,
    });
    this.scene.add(this.eggPad.group);

    this.coopEggStackGroup = new THREE.Group();
    this.coopEggStackGroup.position.set(
      cfg.eggStackPos.x,
      0.1,
      cfg.eggStackPos.z
    );
    this.scene.add(this.coopEggStackGroup);

    this.feedPad = createGroundPad({
      x: cfg.feedPad.x,
      z: cfg.feedPad.z,
      title: "FEED HENS",
      subtitle: "DROP CORN",
      accent: "#4ade80",
      radius: 1.35,
    });
    this.scene.add(this.feedPad.group);
  }

  _setupSellCounter() {
    const sc = GAME_CONFIG.sellCounter;
    const { scene: standModel } = this.assets.spawn("market_stand");
    standModel.position.set(sc.pos.x, 0, sc.pos.z);
    standModel.rotation.y = sc.rotationY;
    this.scene.add(standModel);

    this.counterStatusBadge = createStatusBadge(
      "EGG MARKET",
      `STOCK: ${this.state.counterEggs}/${GAME_CONFIG.egg.maxCounterStock}`,
      "#22c55e"
    );
    this.counterStatusBadge.sprite.position.set(sc.pos.x, 3.85, sc.pos.z);
    this.scene.add(this.counterStatusBadge.sprite);

    this.counterPad = createGroundPad({
      x: sc.counterPad.x,
      z: sc.counterPad.z,
      title: "SELL EGGS",
      subtitle: `$${this._eggPrice()}`,
      accent: "#22c55e",
      radius: 1.45,
    });
    this.scene.add(this.counterPad.group);

    this.counterEggStackGroup = new THREE.Group();
    this.counterEggStackGroup.position.set(sc.pos.x - 1.0, 1.05, sc.pos.z + 0.3);
    this.scene.add(this.counterEggStackGroup);
  }

  _setupCornField() {
    const cf = GAME_CONFIG.cornField;
    this.cornFieldGroup = new THREE.Group();
    this.cornFieldGroup.position.set(cf.pos.x, 0, cf.pos.z);
    this.cornFieldGroup.visible = false;
    this.scene.add(this.cornFieldGroup);

    for (const off of cf.plotOffsets) {
      const cellGroup = new THREE.Group();
      cellGroup.position.set(off.x, 0, off.z);

      const { scene: plotMesh } = this.assets.spawn("plot");
      cellGroup.add(plotMesh);

      const { scene: cornMesh } = this.assets.spawn("corn");
      cornMesh.position.y = 0.08;
      cellGroup.add(cornMesh);

      this.cornFieldGroup.add(cellGroup);

      const plotObj = {
        worldPos: { x: cf.pos.x + off.x, z: cf.pos.z + off.z },
        cornMesh,
        stage: "ready", // "empty" | "growing" | "ready"
        growTimer: 0,
        harvest() {
          if (this.stage !== "ready") return false;
          this.stage = "empty";
          this.growTimer = 0;
          this.cornMesh.visible = false;
          this.cornMesh.scale.set(0.15, 0.15, 0.15);
          return true;
        },
        seed() {
          if (this.stage !== "empty") return false;
          this.stage = "growing";
          this.growTimer = cf.growSec;
          this.cornMesh.visible = true;
          this.cornMesh.scale.set(0.2, 0.18, 0.2);
          return true;
        },
        tick(dt) {
          if (this.stage !== "growing") return;
          this.growTimer -= dt;
          const progress = Math.max(0.18, 1 - this.growTimer / cf.growSec);
          this.cornMesh.scale.set(progress, progress, progress);
          if (this.growTimer <= 0) {
            this.stage = "ready";
            this.cornMesh.scale.set(1, 1, 1);
          }
        },
      };
      this.cornPlots.push(plotObj);
    }

    this.cornUnlockPad = createGroundPad({
      x: cf.unlockPad.x,
      z: cf.unlockPad.z,
      title: "CORN LAND",
      subtitle: `$${cf.cost}`,
      accent: "#f59e0b",
      radius: 1.4,
    });
    this.scene.add(this.cornUnlockPad.group);
  }

  _setupCafe() {
    const cf = GAME_CONFIG.cafe;
    this.cafeGroup = new THREE.Group();
    this.cafeGroup.visible = false;
    this.scene.add(this.cafeGroup);

    const { scene: cafeModel } = this.assets.spawn("cafe");
    cafeModel.position.set(cf.pos.x, 0, cf.pos.z);
    cafeModel.rotation.y = cf.rotationY;
    this.cafeGroup.add(cafeModel);

    for (const tPos of cf.tables) {
      const { scene: tableModel } = this.assets.spawn("dining_table");
      tableModel.position.set(tPos.x, 0, tPos.z);
      this.cafeGroup.add(tableModel);
    }

    this.cafeStatusBadge = createStatusBadge(
      "BREAKFAST CAFE",
      "EGGS: 0/8 • PLATES: 0",
      "#fb923c"
    );
    this.cafeStatusBadge.sprite.position.set(cf.pos.x + 0.4, 4.6, cf.pos.z + 0.3);
    this.cafeGroup.add(this.cafeStatusBadge.sprite);

    this.cafeEggStackGroup = new THREE.Group();
    this.cafeEggStackGroup.position.set(cf.dropPad.x + 1.2, 0.1, cf.dropPad.z);
    this.cafeGroup.add(this.cafeEggStackGroup);

    this.cafePlateStackGroup = new THREE.Group();
    this.cafePlateStackGroup.position.set(cf.pos.x - 1.5, 1.05, cf.pos.z - 0.5);
    this.cafeGroup.add(this.cafePlateStackGroup);

    this.cafeDropPad = createGroundPad({
      x: cf.dropPad.x,
      z: cf.dropPad.z,
      title: "CAFE EGGS",
      subtitle: `$${cf.breakfastPrice}`,
      accent: "#fb923c",
      radius: 1.4,
    });
    this.cafeGroup.add(this.cafeDropPad.group);

    this.cafeUnlockPad = createGroundPad({
      x: cf.unlockPad.x,
      z: cf.unlockPad.z,
      title: "CAFE",
      subtitle: `$${cf.cost}`,
      accent: "#fb923c",
      radius: 1.45,
    });
    this.scene.add(this.cafeUnlockPad.group);
  }

  _setupUpgrades() {
    const u = GAME_CONFIG.upgrades;

    this.sellerPad = createGroundPad({
      x: u.seller.pad.x,
      z: u.seller.pad.z,
      title: u.seller.title,
      subtitle: `$${u.seller.cost}`,
      accent: "#a855f7",
      radius: 1.35,
    });
    this.scene.add(this.sellerPad.group);

    this.farmHelperPad = createGroundPad({
      x: u.farmHelper.pad.x,
      z: u.farmHelper.pad.z,
      title: u.farmHelper.title,
      subtitle: `$${u.farmHelper.cost}`,
      accent: "#a855f7",
      radius: 1.35,
    });
    this.farmHelperPad.group.visible = false;
    this.scene.add(this.farmHelperPad.group);

    this.autoBeltPad = createGroundPad({
      x: u.autoBelt.pad.x,
      z: u.autoBelt.pad.z,
      title: u.autoBelt.title,
      subtitle: `$${u.autoBelt.cost}`,
      accent: "#f59e0b",
      radius: 1.35,
    });
    this.autoBeltPad.group.visible = false;
    this.scene.add(this.autoBeltPad.group);

    this.eggRunnerPad = createGroundPad({
      x: u.eggRunner.pad.x,
      z: u.eggRunner.pad.z,
      title: u.eggRunner.title,
      subtitle: `$${u.eggRunner.cost}`,
      accent: "#a855f7",
      radius: 1.3,
    });
    this.eggRunnerPad.group.visible = false;
    this.scene.add(this.eggRunnerPad.group);

    this.cafeWaiterPad = createGroundPad({
      x: u.cafeWaiter.pad.x,
      z: u.cafeWaiter.pad.z,
      title: u.cafeWaiter.title,
      subtitle: `$${u.cafeWaiter.cost}`,
      accent: "#a855f7",
      radius: 1.3,
    });
    this.cafeWaiterPad.group.visible = false;
    this.scene.add(this.cafeWaiterPad.group);

    const capCost = u.carry.baseCost + this.state.carryLevel * u.carry.costStep;
    this.carryPad = createGroundPad({
      x: u.carry.pad.x,
      z: u.carry.pad.z,
      title: u.carry.title,
      subtitle: `$${capCost}`,
      accent: "#38bdf8",
      radius: 1.3,
    });
    this.scene.add(this.carryPad.group);

    this.goldenPad = createGroundPad({
      x: u.goldenEggs.pad.x,
      z: u.goldenEggs.pad.z,
      title: u.goldenEggs.title,
      subtitle: `$${u.goldenEggs.cost}`,
      accent: "#facc15",
      radius: 1.35,
    });
    this.goldenPad.group.visible = false;
    this.scene.add(this.goldenPad.group);
  }

  _activateConveyor() {
    if (this.conveyor) return;
    this.conveyor = createEggConveyor(
      GAME_CONFIG.coop.eggPad,
      GAME_CONFIG.sellCounter.beltEndPos
    );
    this.scene.add(this.conveyor.group);
  }

  _eggPrice() {
    return this.state.goldenEggs
      ? GAME_CONFIG.egg.goldenPrice
      : GAME_CONFIG.egg.basePrice;
  }

  _breakfastPrice() {
    return this.state.goldenEggs
      ? GAME_CONFIG.cafe.goldenBreakfastPrice
      : GAME_CONFIG.cafe.breakfastPrice;
  }

  _syncEggMeshes() {
    while (this.coopEggMeshes.length < this.state.coopEggs) {
      const m = createEggMesh(this.state.goldenEggs);
      m.position.y = this.coopEggMeshes.length * 0.24;
      this.coopEggStackGroup.add(m);
      this.coopEggMeshes.push(m);
    }
    while (this.coopEggMeshes.length > this.state.coopEggs) {
      const m = this.coopEggMeshes.pop();
      this.coopEggStackGroup.remove(m);
    }

    while (this.counterEggMeshes.length < this.state.counterEggs) {
      const idx = this.counterEggMeshes.length;
      const m = createEggMesh(this.state.goldenEggs);
      m.position.set(
        0,
        Math.floor(idx / 2) * 0.24,
        idx % 2 === 0 ? -0.35 : 0.35
      );
      this.counterEggStackGroup.add(m);
      this.counterEggMeshes.push(m);
    }
    while (this.counterEggMeshes.length > this.state.counterEggs) {
      const m = this.counterEggMeshes.pop();
      this.counterEggStackGroup.remove(m);
    }
  }

  _syncCafeMeshes() {
    while (this.cafeEggMeshes.length < this.state.cafeEggs) {
      const m = createEggMesh(this.state.goldenEggs);
      m.position.y = this.cafeEggMeshes.length * 0.22;
      this.cafeEggStackGroup.add(m);
      this.cafeEggMeshes.push(m);
    }
    while (this.cafeEggMeshes.length > this.state.cafeEggs) {
      const m = this.cafeEggMeshes.pop();
      this.cafeEggStackGroup.remove(m);
    }

    while (this.cafePlateMeshes.length < this.state.cafePlates) {
      const m = createBreakfastMesh(this.state.goldenEggs);
      m.position.y = this.cafePlateMeshes.length * 0.16;
      this.cafePlateStackGroup.add(m);
      this.cafePlateMeshes.push(m);
    }
    while (this.cafePlateMeshes.length > this.state.cafePlates) {
      const m = this.cafePlateMeshes.pop();
      this.cafePlateStackGroup.remove(m);
    }
  }

  _spawnPopup(worldPos, text, color = "#fde047") {
    const projected = new THREE.Vector3(worldPos.x, 2.3, worldPos.z).project(
      this.camera
    );
    const x = (projected.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-projected.y * 0.5 + 0.5) * window.innerHeight;
    const el = document.createElement("div");
    el.className = "popup-text";
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.color = color;
    this.popupsEl.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  _isNear(pos, radius) {
    const dx = this.player.root.position.x - pos.x;
    const dz = this.player.root.position.z - pos.z;
    return Math.hypot(dx, dz) <= radius;
  }

  _processTimedPad(key, active, cost, padObj, title, dt, onComplete) {
    const canAfford = this.state.cash >= cost;
    const warnTimer = Math.max(0, (this.needWarnTimers.get(key) || 0) - dt);
    this.needWarnTimers.set(key, warnTimer);

    if (!active) {
      this.padTimers.set(key, 0);
      padObj.setProgress(0);
      return;
    }

    if (!canAfford) {
      this.padTimers.set(key, 0);
      padObj.setProgress(0);
      if (warnTimer <= 0) {
        this.needWarnTimers.set(key, 1.5);
        this._spawnPopup(
          this.player.root.position,
          `Need $${cost} (${title})`,
          "#fca5a5"
        );
      }
      return;
    }

    const next = (this.padTimers.get(key) || 0) + dt;
    const duration = 0.4;
    padObj.setProgress(next / duration);
    if (next >= duration) {
      this.padTimers.set(key, 0);
      padObj.setProgress(0);
      this.state.cash -= cost;
      sfx.playUnlock();
      onComplete();
      this._syncHud();
    } else {
      this.padTimers.set(key, next);
    }
  }

  _computeGuideTarget() {
    if (this.player.eggs.length > 0) {
      if (this.state.cafeUnlocked && this.state.cafeEggs < 3 && !this.state.eggRunnerHired) {
        return {
          pos: GAME_CONFIG.cafe.dropPad,
          text: "Drop Eggs at Breakfast Cafe",
        };
      }
      return {
        pos: GAME_CONFIG.sellCounter.counterPad,
        text: this.state.sellerHired ? "Drop Eggs at Market" : "Sell Eggs at Market",
      };
    }

    if (this.player.corn.length > 0 && this.state.coopFeed < GAME_CONFIG.egg.maxFeed) {
      return {
        pos: GAME_CONFIG.coop.feedPad,
        text: "Drop Corn at Coop Feed Pad",
      };
    }

    if (!this.state.sellerHired && this.state.cash >= GAME_CONFIG.upgrades.seller.cost) {
      return {
        pos: GAME_CONFIG.upgrades.seller.pad,
        text: `Hire Egg Seller ($${GAME_CONFIG.upgrades.seller.cost})`,
      };
    }

    if (!this.state.cafeUnlocked && this.state.cash >= GAME_CONFIG.cafe.cost) {
      return {
        pos: GAME_CONFIG.cafe.unlockPad,
        text: `Open Breakfast Cafe ($${GAME_CONFIG.cafe.cost})`,
      };
    }

    if (!this.state.cornUnlocked && this.state.cash >= GAME_CONFIG.cornField.cost) {
      return {
        pos: GAME_CONFIG.cornField.unlockPad,
        text: `Buy Corn Land ($${GAME_CONFIG.cornField.cost})`,
      };
    }

    if (
      this.state.cornUnlocked &&
      !this.state.farmHelperHired &&
      this.state.cash >= GAME_CONFIG.upgrades.farmHelper.cost
    ) {
      return {
        pos: GAME_CONFIG.upgrades.farmHelper.pad,
        text: `Hire Corn Worker ($${GAME_CONFIG.upgrades.farmHelper.cost})`,
      };
    }

    if (
      this.state.sellerHired &&
      !this.state.autoBeltUnlocked &&
      this.state.cash >= GAME_CONFIG.upgrades.autoBelt.cost
    ) {
      return {
        pos: GAME_CONFIG.upgrades.autoBelt.pad,
        text: `Unlock Factory Belt ($${GAME_CONFIG.upgrades.autoBelt.cost})`,
      };
    }

    if (this.state.coopEggs > 0 && !this.state.autoBeltUnlocked) {
      return { pos: GAME_CONFIG.coop.eggPad, text: "Pick Eggs at Coop" };
    }

    return {
      pos: null,
      text: "Expand Farm, Cafe & Automation!",
    };
  }

  _syncHud() {
    this.cashEl.textContent = `$${this.state.cash}`;
    this.eggsEl.textContent = `Eggs: ${this.player.eggs.length}/${this.player.capacity}`;
    this.cornEl.style.display = this.state.cornUnlocked ? "inline-flex" : "none";
    this.cornEl.textContent = `Corn: ${this.player.corn.length}/${this.player.capacity}`;

    const guide = this._computeGuideTarget();
    this.goalEl.textContent = guide.text;

    const feedWarn = this.state.coopFeed === 0;
    this.coopStatusBadge.update(
      feedWarn
        ? "NEED CORN!"
        : `FEED: ${this.state.coopFeed}/${GAME_CONFIG.egg.maxFeed}`,
      `EGGS: ${this.state.coopEggs}/${GAME_CONFIG.egg.maxCoopStock}`,
      feedWarn ? "#ef4444" : "#facc15"
    );

    this.counterStatusBadge.update(
      this.state.sellerHired ? "AUTO SELLER" : "EGG MARKET",
      `STOCK: ${this.state.counterEggs}/${GAME_CONFIG.egg.maxCounterStock}`,
      "#22c55e"
    );

    if (this.state.cafeUnlocked) {
      this.cafeStatusBadge.update(
        "BREAKFAST CAFE",
        `EGGS: ${this.state.cafeEggs}/${GAME_CONFIG.cafe.maxEggStock} • PLATES: ${this.state.cafePlates}`,
        "#fb923c"
      );
      this.cafeDropPad.updateText(
        this.state.cafeWaiterHired ? "CAFE EGGS" : "SERVE CAFE",
        `$${this._breakfastPrice()}`,
        "#fb923c"
      );
    }

    const padColor = (cost, base) => (this.state.cash >= cost ? "#22c55e" : base);
    if (!this.state.sellerHired) {
      this.sellerPad.updateText(
        GAME_CONFIG.upgrades.seller.title,
        `$${GAME_CONFIG.upgrades.seller.cost}`,
        padColor(GAME_CONFIG.upgrades.seller.cost, "#a855f7")
      );
    }
    if (!this.state.cafeUnlocked) {
      this.cafeUnlockPad.updateText(
        "CAFE",
        `$${GAME_CONFIG.cafe.cost}`,
        padColor(GAME_CONFIG.cafe.cost, "#fb923c")
      );
    }
    if (!this.state.cornUnlocked) {
      this.cornUnlockPad.updateText(
        "CORN LAND",
        `$${GAME_CONFIG.cornField.cost}`,
        padColor(GAME_CONFIG.cornField.cost, "#f59e0b")
      );
    }
    if (this.state.cornUnlocked && !this.state.farmHelperHired) {
      this.farmHelperPad.updateText(
        GAME_CONFIG.upgrades.farmHelper.title,
        `$${GAME_CONFIG.upgrades.farmHelper.cost}`,
        padColor(GAME_CONFIG.upgrades.farmHelper.cost, "#a855f7")
      );
    }
    if (this.state.sellerHired && !this.state.autoBeltUnlocked) {
      this.autoBeltPad.updateText(
        GAME_CONFIG.upgrades.autoBelt.title,
        `$${GAME_CONFIG.upgrades.autoBelt.cost}`,
        padColor(GAME_CONFIG.upgrades.autoBelt.cost, "#f59e0b")
      );
    }
    if (this.state.cafeUnlocked && !this.state.eggRunnerHired) {
      this.eggRunnerPad.updateText(
        GAME_CONFIG.upgrades.eggRunner.title,
        `$${GAME_CONFIG.upgrades.eggRunner.cost}`,
        padColor(GAME_CONFIG.upgrades.eggRunner.cost, "#a855f7")
      );
    }
    if (this.state.cafeUnlocked && !this.state.cafeWaiterHired) {
      this.cafeWaiterPad.updateText(
        GAME_CONFIG.upgrades.cafeWaiter.title,
        `$${GAME_CONFIG.upgrades.cafeWaiter.cost}`,
        padColor(GAME_CONFIG.upgrades.cafeWaiter.cost, "#a855f7")
      );
    }
  }

  _reportScore(delta) {
    this.totalEarned += delta;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        { type: "GAME_SCORE", slug: GAME_CONFIG.slug, score: this.totalEarned },
        window.location.origin
      );
    }
  }

  _sellOneEgg() {
    if (!this.marketCustomers.hasReadyFrontCustomer()) return false;
    if (this.state.counterEggs <= 0) return false;

    this.state.counterEggs -= 1;
    this.marketCustomers.serveFront();
    const price = this._eggPrice();
    this.state.cash += price;
    sfx.playCash();
    this._spawnPopup(GAME_CONFIG.sellCounter.pos, `+$${price}`, "#fde047");
    this._syncEggMeshes();
    this._syncHud();
    this._reportScore(price);
    return true;
  }

  _serveOneBreakfast() {
    if (!this.cafeCustomers.hasReadyFrontCustomer()) return false;
    if (this.state.cafePlates <= 0) return false;

    this.state.cafePlates -= 1;
    this.cafeCustomers.serveFront();
    const price = this._breakfastPrice();
    this.state.cash += price;
    sfx.playCash();
    this._spawnPopup(GAME_CONFIG.cafe.pos, `+$${price} Cafe!`, "#fdba74");
    this._syncCafeMeshes();
    this._syncHud();
    this._reportScore(price);
    return true;
  }

  _update(dt, elapsed) {
    const moveVec = this.input.getMoveVector();
    this.player.move(moveVec, dt);

    const cam = GAME_CONFIG.camera;
    const targetCamPos = new THREE.Vector3(
      this.player.root.position.x + cam.offset.x * this.zoom,
      cam.offset.y * this.zoom,
      this.player.root.position.z + cam.offset.z * this.zoom
    );
    this.camera.position.lerp(targetCamPos, Math.min(1, dt * cam.followLerp));
    this.camera.lookAt(
      this.player.root.position.x + cam.lookOffset.x,
      cam.lookOffset.y,
      this.player.root.position.z + cam.lookOffset.z
    );

    // 1. Chickens lay Eggs while Feed > 0
    this.chickens.update(elapsed, dt, this.state.coopFeed > 0);
    if (
      this.state.coopFeed > 0 &&
      this.state.coopEggs < GAME_CONFIG.egg.maxCoopStock
    ) {
      this.layTimer += dt;
      if (this.layTimer >= GAME_CONFIG.egg.layIntervalSec) {
        this.layTimer = 0;
        this.state.coopFeed -= 1;
        this.state.coopEggs += 1;
        this._syncEggMeshes();
        this._syncHud();
      }
    }

    // Soft-lock protection if Feed hits 0 before Corn Land is unlocked
    if (
      this.state.coopFeed === 0 &&
      this.state.coopEggs === 0 &&
      this.state.counterEggs === 0 &&
      this.player.eggs.length === 0 &&
      !this.state.cornUnlocked &&
      this.state.cash < GAME_CONFIG.cornField.cost
    ) {
      this.emergencyFeedTimer += dt;
      if (this.emergencyFeedTimer >= 3.0) {
        this.emergencyFeedTimer = 0;
        this.state.coopFeed = 2;
        this._spawnPopup(GAME_CONFIG.coop.pos, "+2 Free Feed!", "#4ade80");
        this._syncHud();
      }
    }

    // 2. Player picks Eggs at Coop
    this.pickupTimer = Math.max(0, this.pickupTimer - dt);
    if (
      this._isNear(GAME_CONFIG.coop.eggPad, 1.45) &&
      this.pickupTimer <= 0 &&
      this.state.coopEggs > 0 &&
      this.player.addEgg(this.state.goldenEggs)
    ) {
      this.state.coopEggs -= 1;
      this.pickupTimer = 0.2;
      sfx.playPickup();
      this._spawnPopup(this.player.root.position, "+1 Egg", "#fde047");
      this._syncEggMeshes();
      this._syncHud();
    }

    // 3. Egg Market Counter (drop Eggs + manual/Seller serve)
    this.dropTimer = Math.max(0, this.dropTimer - dt);
    this.sellTimer = Math.max(0, this.sellTimer - dt);

    if (this._isNear(GAME_CONFIG.sellCounter.counterPad, 1.55)) {
      if (
        this.dropTimer <= 0 &&
        this.state.counterEggs < GAME_CONFIG.egg.maxCounterStock &&
        this.player.popEgg()
      ) {
        this.state.counterEggs += 1;
        this.dropTimer = 0.16;
        sfx.playPickup();
        this._syncEggMeshes();
        this._syncHud();
      }
      if (!this.state.sellerHired && this.sellTimer <= 0 && this._sellOneEgg()) {
        this.sellTimer = 0.35;
      }
    }

    if (this.sellerActor) {
      this.sellerActor.update(dt);
      if (this.sellTimer <= 0 && this._sellOneEgg()) {
        this.sellTimer = 0.45;
      }
    }
    this.marketCustomers.update(dt, true);

    // 4. Breakfast Cafe unlock, egg drop, cooking, waiter/player serve
    if (!this.state.cafeUnlocked) {
      this._processTimedPad(
        "unlock-cafe",
        this._isNear(GAME_CONFIG.cafe.unlockPad, 1.5),
        GAME_CONFIG.cafe.cost,
        this.cafeUnlockPad,
        "Cafe",
        dt,
        () => {
          this.state.cafeUnlocked = true;
          this.cafeGroup.visible = true;
          this.cafeUnlockPad.group.visible = false;
          this.eggRunnerPad.group.visible = true;
          this.cafeWaiterPad.group.visible = true;
          this._spawnPopup(GAME_CONFIG.cafe.pos, "Breakfast Cafe Open!", "#fb923c");
        }
      );
    } else {
      this.cafeCustomers.update(dt, true);

      if (this._isNear(GAME_CONFIG.cafe.dropPad, 1.5)) {
        if (
          this.dropTimer <= 0 &&
          this.state.cafeEggs < GAME_CONFIG.cafe.maxEggStock &&
          this.player.popEgg()
        ) {
          this.state.cafeEggs += 1;
          this.dropTimer = 0.16;
          sfx.playPickup();
          this._spawnPopup(GAME_CONFIG.cafe.dropPad, "+1 Cafe Egg", "#fb923c");
          this._syncCafeMeshes();
          this._syncHud();
        }
        if (
          !this.state.cafeWaiterHired &&
          this.cafeServeTimer <= 0 &&
          this._serveOneBreakfast()
        ) {
          this.cafeServeTimer = 0.35;
        }
      }

      if (
        this.state.cafeEggs > 0 &&
        this.state.cafePlates < GAME_CONFIG.cafe.maxPlateStock
      ) {
        this.cafeCookTimer += dt;
        if (this.cafeCookTimer >= GAME_CONFIG.cafe.cookTimeSec) {
          this.cafeCookTimer = 0;
          this.state.cafeEggs -= 1;
          this.state.cafePlates += 1;
          sfx.playCook();
          this._syncCafeMeshes();
          this._syncHud();
        }
      }

      this.cafeServeTimer = Math.max(0, this.cafeServeTimer - dt);
      if (this.cafeWaiterActor) {
        this.cafeWaiterActor.setHoldingPlate(
          this.state.cafePlates > 0,
          this.state.goldenEggs
        );
        this.cafeWaiterActor.update(dt);
        if (this.cafeServeTimer <= 0 && this._serveOneBreakfast()) {
          this.cafeServeTimer = 0.55;
        }
      }
    }

    // 5. Corn Land unlock, 10s crop growth, seeding, cutting, and Coop feeding
    this.cornTimer = Math.max(0, this.cornTimer - dt);
    if (!this.state.cornUnlocked) {
      this._processTimedPad(
        "unlock-corn",
        this._isNear(GAME_CONFIG.cornField.unlockPad, 1.45),
        GAME_CONFIG.cornField.cost,
        this.cornUnlockPad,
        "Corn Land",
        dt,
        () => {
          this.state.cornUnlocked = true;
          this.cornFieldGroup.visible = true;
          this.cornUnlockPad.group.visible = false;
          this.farmHelperPad.group.visible = true;
          this._spawnPopup(GAME_CONFIG.cornField.pos, "Corn Land Ready!", "#4ade80");
        }
      );
    } else {
      for (const plot of this.cornPlots) {
        plot.tick(dt);
        if (this.cornTimer <= 0 && this._isNear(plot.worldPos, GAME_CONFIG.cornField.harvestRadius)) {
          if (plot.stage === "ready" && this.player.addCorn()) {
            plot.harvest();
            this.cornTimer = 0.2;
            sfx.playCook();
            this._spawnPopup(this.player.root.position, "+1 Corn", "#4ade80");
            this._syncHud();
          } else if (plot.stage === "empty" && !this.state.farmHelperHired) {
            plot.seed();
            this.cornTimer = 0.18;
            this._spawnPopup(plot.worldPos, "Seeded! (10s)", "#86efac");
          }
        }
      }

      if (
        this._isNear(GAME_CONFIG.coop.feedPad, 1.45) &&
        this.dropTimer <= 0 &&
        this.state.coopFeed < GAME_CONFIG.egg.maxFeed &&
        this.player.popCorn()
      ) {
        this.state.coopFeed = Math.min(
          GAME_CONFIG.egg.maxFeed,
          this.state.coopFeed + GAME_CONFIG.egg.feedPerCorn
        );
        this.dropTimer = 0.18;
        sfx.playPickup();
        this._spawnPopup(
          GAME_CONFIG.coop.feedPad,
          `+${GAME_CONFIG.egg.feedPerCorn} Feed`,
          "#4ade80"
        );
        this._syncHud();
      }
    }

    // 6. Corn Worker AI (seeds empty plots -> waits/cuts ready corn -> drops at Coop)
    if (this.farmHelperActor && this.state.cornUnlocked) {
      this.farmHelperActor.updateBehavior(
        dt,
        this.cornPlots,
        GAME_CONFIG.coop.feedPad,
        this.state.coopFeed < GAME_CONFIG.egg.maxFeed - 2,
        () => {
          if (this.state.coopFeed >= GAME_CONFIG.egg.maxFeed) return false;
          this.state.coopFeed = Math.min(
            GAME_CONFIG.egg.maxFeed,
            this.state.coopFeed + GAME_CONFIG.egg.feedPerCorn
          );
          this._spawnPopup(GAME_CONFIG.coop.feedPad, "+Feed", "#4ade80");
          this._syncHud();
          return true;
        },
        (pos, text, color) => this._spawnPopup(pos, text, color)
      );
    }

    // 7. Egg Runner AI carries Eggs from Coop to Breakfast Cafe
    if (this.eggRunnerActor && this.state.cafeUnlocked) {
      this.eggRunnerActor.updateBehavior(
        dt,
        GAME_CONFIG.coop.eggPad,
        GAME_CONFIG.cafe.dropPad,
        () => this.state.coopEggs > 0,
        () => this.state.cafeEggs < GAME_CONFIG.cafe.maxEggStock,
        this.state.goldenEggs,
        () => {
          if (this.state.coopEggs <= 0) return false;
          this.state.coopEggs -= 1;
          this._syncEggMeshes();
          this._syncHud();
          return true;
        },
        () => {
          if (this.state.cafeEggs >= GAME_CONFIG.cafe.maxEggStock) return false;
          this.state.cafeEggs += 1;
          this._syncCafeMeshes();
          this._syncHud();
          return true;
        }
      );
    }

    // 8. Factory Roller Conveyor transfers Eggs from Coop to Egg Market Counter
    if (this.conveyor) {
      this.beltTimer += dt;
      if (
        this.beltTimer >= GAME_CONFIG.upgrades.autoBelt.transferSec &&
        this.state.coopEggs > 0 &&
        this.state.counterEggs < GAME_CONFIG.egg.maxCounterStock
      ) {
        this.beltTimer = 0;
        this.state.coopEggs -= 1;
        this._syncEggMeshes();
        this._syncHud();
        this.conveyor.spawnEgg(this.state.goldenEggs);
      }

      this.conveyor.update(dt, () => {
        this.state.counterEggs = Math.min(
          GAME_CONFIG.egg.maxCounterStock,
          this.state.counterEggs + 1
        );
        this._syncEggMeshes();
        this._syncHud();
      });
    }

    // 9. Upgrades
    if (!this.state.sellerHired) {
      this._processTimedPad(
        "upgrade-seller",
        this._isNear(GAME_CONFIG.upgrades.seller.pad, 1.4),
        GAME_CONFIG.upgrades.seller.cost,
        this.sellerPad,
        "Egg Seller",
        dt,
        () => {
          this.state.sellerHired = true;
          this.sellerPad.group.visible = false;
          this.autoBeltPad.group.visible = true;
          this.sellerActor = new SellerActor(this.scene, this.assets);
          this._spawnPopup(
            GAME_CONFIG.upgrades.seller.pad,
            "Egg Seller Hired!",
            "#c084fc"
          );
        }
      );
    }

    if (this.state.cornUnlocked && !this.state.farmHelperHired) {
      this._processTimedPad(
        "upgrade-helper",
        this._isNear(GAME_CONFIG.upgrades.farmHelper.pad, 1.4),
        GAME_CONFIG.upgrades.farmHelper.cost,
        this.farmHelperPad,
        "Corn Worker",
        dt,
        () => {
          this.state.farmHelperHired = true;
          this.farmHelperPad.group.visible = false;
          this.farmHelperActor = new FarmHelperActor(this.scene, this.assets);
          this._spawnPopup(
            GAME_CONFIG.upgrades.farmHelper.pad,
            "Corn Worker Hired!",
            "#c084fc"
          );
        }
      );
    }

    if (this.state.sellerHired && !this.state.autoBeltUnlocked) {
      this._processTimedPad(
        "upgrade-belt",
        this._isNear(GAME_CONFIG.upgrades.autoBelt.pad, 1.4),
        GAME_CONFIG.upgrades.autoBelt.cost,
        this.autoBeltPad,
        "Auto Belt",
        dt,
        () => {
          this.state.autoBeltUnlocked = true;
          this.autoBeltPad.group.visible = false;
          this.goldenPad.group.visible = true;
          this._activateConveyor();
          this._spawnPopup(
            GAME_CONFIG.upgrades.autoBelt.pad,
            "Factory Conveyor Ready!",
            "#fde047"
          );
        }
      );
    }

    if (this.state.cafeUnlocked && !this.state.eggRunnerHired) {
      this._processTimedPad(
        "upgrade-runner",
        this._isNear(GAME_CONFIG.upgrades.eggRunner.pad, 1.35),
        GAME_CONFIG.upgrades.eggRunner.cost,
        this.eggRunnerPad,
        "Egg Runner",
        dt,
        () => {
          this.state.eggRunnerHired = true;
          this.eggRunnerPad.group.visible = false;
          this.eggRunnerActor = new EggRunnerActor(this.scene, this.assets);
          this._spawnPopup(
            GAME_CONFIG.upgrades.eggRunner.pad,
            "Egg Runner Hired!",
            "#c084fc"
          );
        }
      );
    }

    if (this.state.cafeUnlocked && !this.state.cafeWaiterHired) {
      this._processTimedPad(
        "upgrade-waiter",
        this._isNear(GAME_CONFIG.upgrades.cafeWaiter.pad, 1.35),
        GAME_CONFIG.upgrades.cafeWaiter.cost,
        this.cafeWaiterPad,
        "Cafe Waiter",
        dt,
        () => {
          this.state.cafeWaiterHired = true;
          this.cafeWaiterPad.group.visible = false;
          this.cafeWaiterActor = new CafeWaiterActor(this.scene, this.assets);
          this._spawnPopup(
            GAME_CONFIG.upgrades.cafeWaiter.pad,
            "Cafe Waiter Hired!",
            "#c084fc"
          );
        }
      );
    }

    const capCfg = GAME_CONFIG.upgrades.carry;
    if (this.state.carryLevel < capCfg.maxLevel) {
      const capCost = capCfg.baseCost + this.state.carryLevel * capCfg.costStep;
      this._processTimedPad(
        "upgrade-carry",
        this._isNear(capCfg.pad, 1.35),
        capCost,
        this.carryPad,
        "Carry +2",
        dt,
        () => {
          this.state.carryLevel += 1;
          this.player.capacity =
            GAME_CONFIG.player.baseCapacity + this.state.carryLevel * 2;
          if (this.state.carryLevel >= capCfg.maxLevel) {
            this.carryPad.group.visible = false;
          } else {
            const nextCost =
              capCfg.baseCost + this.state.carryLevel * capCfg.costStep;
            this.carryPad.updateText(capCfg.title, `$${nextCost}`, "#38bdf8");
          }
          this._spawnPopup(capCfg.pad, "Carry +2!", "#38bdf8");
        }
      );
    }

    if (this.state.autoBeltUnlocked && !this.state.goldenEggs) {
      this._processTimedPad(
        "upgrade-golden",
        this._isNear(GAME_CONFIG.upgrades.goldenEggs.pad, 1.4),
        GAME_CONFIG.upgrades.goldenEggs.cost,
        this.goldenPad,
        "Gold Eggs",
        dt,
        () => {
          this.state.goldenEggs = true;
          this.goldenPad.group.visible = false;
          this._syncEggMeshes();
          this._syncCafeMeshes();
          this._spawnPopup(
            GAME_CONFIG.upgrades.goldenEggs.pad,
            "2x Golden Eggs!",
            "#fde047"
          );
        }
      );
    }

    const guide = this._computeGuideTarget();
    this.trail.update(
      elapsed,
      this.player.root.position,
      guide.pos,
      Boolean(guide.pos)
    );
  }

  _loop() {
    const tick = () => {
      requestAnimationFrame(tick);
      const dt = Math.min(this.clock.getDelta(), 0.05);
      const elapsed = this.clock.elapsedTime;
      this._update(dt, elapsed);
      this.renderer.render(this.scene, this.camera);
    };
    tick();
  }
}

new EggFarmGame().init();
