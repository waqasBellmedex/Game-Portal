import * as THREE from "three";
import { GAME_CONFIG } from "./config.js";
import { sfx } from "./audio.js";
import { InputController } from "./input.js";
import { AssetLibrary } from "./assets.js";
import {
  buildCourtyardEnvironment,
  createEggConveyor,
  createEggMesh,
  createGroundPad,
  createGroundTrail,
  createStatusBadge,
} from "./world.js";
import {
  CoopChickens,
  CustomerManager,
  FarmHelperActor,
  PlayerActor,
  SellerActor,
} from "./entities.js";

const SAVE_KEY = "egg-farm-mart-3d-v3";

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

    this.state = this._loadState();
    this.assets = new AssetLibrary();
    this.clock = new THREE.Clock();

    this.coopEggMeshes = [];
    this.counterEggMeshes = [];
    this.cornPlots = [];

    this.sellerActor = null;
    this.farmHelperActor = null;
    this.conveyor = null;

    this.layTimer = 0;
    this.emergencyFeedTimer = 0;
    this.pickupTimer = 0;
    this.cornTimer = 0;
    this.dropTimer = 0;
    this.sellTimer = 0;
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
      carryLevel: 0,
      goldenEggs: false,
    };
  }

  _loadState() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return this._defaultState();
      return { ...this._defaultState(), ...JSON.parse(raw) };
    } catch {
      return this._defaultState();
    }
  }

  _saveState() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.state));
    } catch {}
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
    this._setupUpgrades();

    this.player = new PlayerActor(this.assets);
    this.player.capacity =
      GAME_CONFIG.player.baseCapacity + this.state.carryLevel * 2;
    this.scene.add(this.player.root);

    this.customers = new CustomerManager(this.scene, this.assets);
    this.trail = createGroundTrail();
    this.scene.add(this.trail.group);

    if (this.state.sellerHired) {
      this.sellerActor = new SellerActor(this.scene, this.assets);
    }
    if (this.state.farmHelperHired) {
      this.farmHelperActor = new FarmHelperActor(this.scene, this.assets);
    }
    if (this.state.autoBeltUnlocked) {
      this._activateConveyor();
    }

    this._syncEggMeshes();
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

  _setupRenderer() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      GAME_CONFIG.camera.fov,
      window.innerWidth / window.innerHeight,
      0.1,
      100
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
    this.input = new InputController(this.canvas, joyEl, knobEl, () => {
      if (this.tutorialHintEl) this.tutorialHintEl.classList.add("fade-out");
    });

    const muteBtn = document.getElementById("btn-mute");
    muteBtn.addEventListener("click", () => {
      const muted = sfx.toggleMute();
      muteBtn.textContent = muted ? "Muted" : "Sound On";
    });

    document.getElementById("btn-reset").addEventListener("click", () => {
      localStorage.removeItem(SAVE_KEY);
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
      "EGG COUNTER",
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
    this.counterEggStackGroup.position.set(sc.pos.x - 0.9, 1.05, sc.pos.z);
    this.scene.add(this.counterEggStackGroup);
  }

  _setupCornField() {
    const cf = GAME_CONFIG.cornField;
    this.cornFieldGroup = new THREE.Group();
    this.cornFieldGroup.position.set(cf.pos.x, 0, cf.pos.z);
    this.cornFieldGroup.visible = this.state.cornUnlocked;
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
        ready: true,
        regrow: 0,
        harvest() {
          if (!this.ready) return false;
          this.ready = false;
          this.regrow = cf.regrowSec;
          this.cornMesh.scale.set(0.25, 0.2, 0.25);
          return true;
        },
        tick(dt) {
          if (this.ready) return;
          this.regrow -= dt;
          const progress = Math.max(0.2, 1 - this.regrow / cf.regrowSec);
          this.cornMesh.scale.set(progress, progress, progress);
          if (this.regrow <= 0) {
            this.ready = true;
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
    this.cornUnlockPad.group.visible = !this.state.cornUnlocked;
    this.scene.add(this.cornUnlockPad.group);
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
    this.sellerPad.group.visible = !this.state.sellerHired;
    this.scene.add(this.sellerPad.group);

    this.farmHelperPad = createGroundPad({
      x: u.farmHelper.pad.x,
      z: u.farmHelper.pad.z,
      title: u.farmHelper.title,
      subtitle: `$${u.farmHelper.cost}`,
      accent: "#a855f7",
      radius: 1.35,
    });
    this.farmHelperPad.group.visible =
      this.state.cornUnlocked && !this.state.farmHelperHired;
    this.scene.add(this.farmHelperPad.group);

    this.autoBeltPad = createGroundPad({
      x: u.autoBelt.pad.x,
      z: u.autoBelt.pad.z,
      title: u.autoBelt.title,
      subtitle: `$${u.autoBelt.cost}`,
      accent: "#f59e0b",
      radius: 1.35,
    });
    this.autoBeltPad.group.visible =
      this.state.sellerHired && !this.state.autoBeltUnlocked;
    this.scene.add(this.autoBeltPad.group);

    const capCost = u.carry.baseCost + this.state.carryLevel * u.carry.costStep;
    this.carryPad = createGroundPad({
      x: u.carry.pad.x,
      z: u.carry.pad.z,
      title: u.carry.title,
      subtitle: `$${capCost}`,
      accent: "#38bdf8",
      radius: 1.3,
    });
    this.carryPad.group.visible = this.state.carryLevel < u.carry.maxLevel;
    this.scene.add(this.carryPad.group);

    this.goldenPad = createGroundPad({
      x: u.goldenEggs.pad.x,
      z: u.goldenEggs.pad.z,
      title: u.goldenEggs.title,
      subtitle: `$${u.goldenEggs.cost}`,
      accent: "#facc15",
      radius: 1.35,
    });
    this.goldenPad.group.visible =
      this.state.autoBeltUnlocked && !this.state.goldenEggs;
    this.scene.add(this.goldenPad.group);
  }

  _activateConveyor() {
    if (this.conveyor) return;
    this.conveyor = createEggConveyor(
      GAME_CONFIG.coop.eggPad,
      GAME_CONFIG.sellCounter.counterPad
    );
    this.scene.add(this.conveyor.group);
  }

  _eggPrice() {
    return this.state.goldenEggs
      ? GAME_CONFIG.egg.goldenPrice
      : GAME_CONFIG.egg.basePrice;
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
      this._saveState();
      this._syncHud();
    } else {
      this.padTimers.set(key, next);
    }
  }

  _computeGuideTarget() {
    if (this.player.eggs.length > 0) {
      return {
        pos: GAME_CONFIG.sellCounter.counterPad,
        text: this.state.sellerHired
          ? "Drop Eggs on Sell Counter"
          : "Sell Eggs at Counter",
      };
    }

    if (
      this.player.corn.length > 0 &&
      this.state.coopFeed < GAME_CONFIG.egg.maxFeed
    ) {
      return {
        pos: GAME_CONFIG.coop.feedPad,
        text: "Drop Corn at Coop Feed Pad",
      };
    }

    if (
      !this.state.sellerHired &&
      this.state.cash >= GAME_CONFIG.upgrades.seller.cost
    ) {
      return {
        pos: GAME_CONFIG.upgrades.seller.pad,
        text: `Hire Egg Seller ($${GAME_CONFIG.upgrades.seller.cost})`,
      };
    }

    if (
      !this.state.cornUnlocked &&
      this.state.cash >= GAME_CONFIG.cornField.cost
    ) {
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
        text: `Unlock Auto Belt ($${GAME_CONFIG.upgrades.autoBelt.cost})`,
      };
    }

    if (
      this.state.autoBeltUnlocked &&
      !this.state.goldenEggs &&
      this.state.cash >= GAME_CONFIG.upgrades.goldenEggs.cost
    ) {
      return {
        pos: GAME_CONFIG.upgrades.goldenEggs.pad,
        text: `Unlock Gold Eggs ($${GAME_CONFIG.upgrades.goldenEggs.cost})`,
      };
    }

    if (this.state.coopEggs > 0 && !this.state.autoBeltUnlocked) {
      return {
        pos: GAME_CONFIG.coop.eggPad,
        text: "Pick Eggs at Coop",
      };
    }

    if (
      this.state.coopFeed <= 4 &&
      this.state.cornUnlocked &&
      !this.state.farmHelperHired
    ) {
      return {
        pos: GAME_CONFIG.cornField.pos,
        text: "Cut Corn & Feed Hens",
      };
    }

    return {
      pos: null,
      text: this.state.autoBeltUnlocked
        ? "Farm Automated! Collect Cash & Upgrade"
        : "Pick Eggs -> Sell -> Grow Farm!",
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
      this.state.sellerHired ? "AUTO SELLER" : "SELL COUNTER",
      `STOCK: ${this.state.counterEggs}/${GAME_CONFIG.egg.maxCounterStock}`,
      "#22c55e"
    );

    this.counterPad.updateText(
      this.state.sellerHired ? "DROP EGGS" : "SELL EGGS",
      `$${this._eggPrice()}`,
      "#22c55e"
    );

    // Highlight affordable upgrade pads in green, locked/insufficient in muted slate
    const padColor = (cost, base) =>
      this.state.cash >= cost ? "#22c55e" : base;
    if (!this.state.sellerHired) {
      this.sellerPad.updateText(
        GAME_CONFIG.upgrades.seller.title,
        `$${GAME_CONFIG.upgrades.seller.cost}`,
        padColor(GAME_CONFIG.upgrades.seller.cost, "#a855f7")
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
  }

  _reportScore(delta) {
    this.totalEarned += delta;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: "GAME_SCORE",
          slug: GAME_CONFIG.slug,
          score: this.totalEarned,
        },
        window.location.origin
      );
    }
  }

  _sellOneEgg() {
    if (!this.customers.hasReadyFrontCustomer()) return false;
    if (this.state.counterEggs <= 0) return false;

    this.state.counterEggs -= 1;
    this.customers.serveFront();
    const price = this._eggPrice();
    this.state.cash += price;
    sfx.playCash();
    this._spawnPopup(GAME_CONFIG.sellCounter.pos, `+$${price}`, "#fde047");
    this._syncEggMeshes();
    this._saveState();
    this._syncHud();
    this._reportScore(price);
    return true;
  }

  _update(dt, elapsed) {
    const moveVec = this.input.getMoveVector();
    this.player.move(moveVec, dt);

    const cam = GAME_CONFIG.camera;
    const targetCamPos = new THREE.Vector3(
      this.player.root.position.x + cam.offset.x,
      cam.offset.y,
      this.player.root.position.z + cam.offset.z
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
        this._saveState();
        this._syncHud();
      }
    }

    // Soft-lock protection if Feed hits 0 before Corn Land is purchased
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

    // 2. Player picks Eggs from Coop Egg Pad (works even while carrying Corn!)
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
      this._saveState();
      this._syncHud();
    }

    // 3. Player drops ONLY Eggs on Sell Counter (never Corn!)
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
        this._saveState();
        this._syncHud();
      }

      if (!this.state.sellerHired && this.sellTimer <= 0) {
        if (this._sellOneEgg()) {
          this.sellTimer = 0.35;
        }
      }
    }

    // 4. Seller AI automatically serves customers from Counter Egg Stock
    if (this.sellerActor) {
      this.sellerActor.update(dt);
      if (this.sellTimer <= 0 && this._sellOneEgg()) {
        this.sellTimer = 0.45;
      }
    }

    // 5. Customers queue update
    this.customers.update(dt);

    // 6. Corn Land unlock, crop regrowth, player cutting, and dropping Corn on Feed Pad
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
          this._spawnPopup(
            GAME_CONFIG.cornField.pos,
            "Corn Land Ready!",
            "#4ade80"
          );
        }
      );
    } else {
      for (const plot of this.cornPlots) {
        plot.tick(dt);
        if (
          plot.ready &&
          this.cornTimer <= 0 &&
          this._isNear(plot.worldPos, GAME_CONFIG.cornField.harvestRadius) &&
          this.player.addCorn()
        ) {
          plot.harvest();
          this.cornTimer = 0.2;
          sfx.playCook();
          this._spawnPopup(this.player.root.position, "+1 Corn", "#4ade80");
          this._syncHud();
        }
      }

      // Drop ONLY Corn on Coop Feed Pad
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
        this._saveState();
        this._syncHud();
      }
    }

    // 7. Corn Worker AI cuts Corn & feeds Hens automatically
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
          this._saveState();
          this._syncHud();
          return true;
        }
      );
    }

    // 8. Auto Egg Conveyor transfers Eggs from Coop to Sell Counter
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
        this._saveState();
        this._syncHud();
      });
    }

    // 9. Upgrades (Seller, Corn Worker, Auto Belt, Carry +2, Golden Eggs)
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
            "Seller Hired!",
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
            "Auto Egg Belt Ready!",
            "#fde047"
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
