import * as THREE from "three";
import { GAME_CONFIG } from "./config.js";
import { createBreakfastMesh, createCornMesh, createEggMesh } from "./world.js";

function findClip(animations, preferredNames) {
  for (const name of preferredNames) {
    const match = animations.find(
      (a) => a.name.toLowerCase() === name.toLowerCase()
    );
    if (match) return match;
  }
  return animations[0] || null;
}

class AnimatedActor {
  constructor(modelObj, animations) {
    this.root = new THREE.Group();
    this.model = modelObj;
    this.root.add(this.model);
    this.mixer = animations.length ? new THREE.AnimationMixer(this.model) : null;
    this.actions = {};
    this.current = null;

    if (this.mixer) {
      const idleClip = findClip(animations, ["Idle", "IdleNeutral", "Eat"]);
      const walkClip = findClip(animations, ["Run", "Walk", "Jump"]);
      const workClip = findClip(animations, ["Interact", "Wave", "Idle"]);
      if (idleClip) this.actions.idle = this.mixer.clipAction(idleClip);
      if (walkClip) this.actions.walk = this.mixer.clipAction(walkClip);
      if (workClip) this.actions.work = this.mixer.clipAction(workClip);
      this.play("idle");
    }
  }

  play(state) {
    if (!this.mixer) return;
    const next = this.actions[state] || this.actions.idle;
    if (!next || next === this.current) return;
    if (this.current) {
      this.current.fadeOut(0.12);
    }
    next.reset().fadeIn(0.12).play();
    this.current = next;
  }

  update(dt) {
    if (this.mixer) this.mixer.update(dt);
  }
}

export class PlayerActor extends AnimatedActor {
  constructor(assets) {
    const { scene, animations } = assets.spawn("player");
    super(scene, animations);

    this.root.position.set(
      GAME_CONFIG.player.spawn.x,
      0,
      GAME_CONFIG.player.spawn.z
    );

    this.eggStackGroup = new THREE.Group();
    this.eggStackGroup.position.set(0, 1.05, 0.56);
    this.root.add(this.eggStackGroup);

    this.cornStackGroup = new THREE.Group();
    this.cornStackGroup.position.set(0, 1.05, -0.52);
    this.root.add(this.cornStackGroup);

    this.eggs = [];
    this.corn = [];
    this.capacity = GAME_CONFIG.player.baseCapacity;
    this.speed = GAME_CONFIG.player.baseSpeed;
  }

  addEgg(golden = false) {
    if (this.eggs.length >= this.capacity) return false;
    const mesh = createEggMesh(golden);
    mesh.position.y = this.eggs.length * 0.24;
    this.eggStackGroup.add(mesh);
    this.eggs.push(mesh);
    return true;
  }

  popEgg() {
    const mesh = this.eggs.pop();
    if (!mesh) return false;
    this.eggStackGroup.remove(mesh);
    return true;
  }

  addCorn() {
    if (this.corn.length >= this.capacity) return false;
    const mesh = createCornMesh();
    mesh.position.y = this.corn.length * 0.24;
    this.cornStackGroup.add(mesh);
    this.corn.push(mesh);
    return true;
  }

  popCorn() {
    const mesh = this.corn.pop();
    if (!mesh) return false;
    this.cornStackGroup.remove(mesh);
    return true;
  }

  move(vec, dt) {
    const { minX, maxX, minZ, maxZ } = GAME_CONFIG.worldBounds;
    if (vec.magnitude > 0.05) {
      this.root.position.x = Math.max(
        minX,
        Math.min(maxX, this.root.position.x + vec.x * this.speed * dt)
      );
      this.root.position.z = Math.max(
        minZ,
        Math.min(maxZ, this.root.position.z + vec.z * this.speed * dt)
      );

      const targetYaw = Math.atan2(vec.x, vec.z);
      let diff = targetYaw - this.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.root.rotation.y += diff * Math.min(1, dt * 14);
      this.play("walk");
    } else {
      this.play("idle");
    }
    this.update(dt);
  }
}

export class CoopChickens {
  constructor(parentGroup, assets, count) {
    this.items = [];
    for (let i = 0; i < count; i++) {
      const { scene, animations } = assets.spawn("chicken");
      const actor = new AnimatedActor(scene, animations);
      const angle = (i / count) * Math.PI * 2;
      const r = 1.45;
      actor.root.position.set(Math.cos(angle) * r, 0, Math.sin(angle) * r);
      parentGroup.add(actor.root);
      this.items.push({ actor, phase: i * 1.5, baseAngle: angle, r });
    }
  }

  update(time, dt, hasFeed) {
    for (const item of this.items) {
      item.actor.update(dt);
      const speed = hasFeed ? 0.95 : 0.25;
      const a = item.baseAngle + Math.sin(time * speed + item.phase) * 0.45;
      item.actor.root.position.x = Math.cos(a) * item.r;
      item.actor.root.position.z = Math.sin(a) * item.r;
      item.actor.root.rotation.y = -a;
      item.actor.root.position.y = hasFeed
        ? Math.max(0, Math.sin(time * 5 + item.phase) * 0.08)
        : 0;
    }
  }
}

export class SellerActor extends AnimatedActor {
  constructor(scene, assets) {
    const { scene: model, animations } = assets.spawn("seller");
    super(model, animations);
    this.root.position.set(
      GAME_CONFIG.sellCounter.sellerPos.x,
      0,
      GAME_CONFIG.sellCounter.sellerPos.z
    );
    this.root.rotation.y = -Math.PI * 0.72;
    scene.add(this.root);
  }
}

/**
 * Corn Field Worker: seeds empty plots (work animation), harvests ready corn,
 * and drops corn at the Coop Feed Pad.
 */
export class FarmHelperActor extends AnimatedActor {
  constructor(scene, assets) {
    const { scene: model, animations } = assets.spawn("helper");
    super(model, animations);
    this.root.position.set(
      GAME_CONFIG.upgrades.farmHelper.pad.x,
      0,
      GAME_CONFIG.upgrades.farmHelper.pad.z
    );
    scene.add(this.root);

    this.stackGroup = new THREE.Group();
    this.stackGroup.position.set(0, 1.0, 0.52);
    this.root.add(this.stackGroup);
    this.carrying = [];
    this.capacity = 3;
    this.workTimer = 0;
    this.workingAction = null;
  }

  addCorn() {
    if (this.carrying.length >= this.capacity) return false;
    const mesh = createCornMesh();
    mesh.position.y = this.carrying.length * 0.24;
    this.stackGroup.add(mesh);
    this.carrying.push(mesh);
    return true;
  }

  popCorn() {
    const mesh = this.carrying.pop();
    if (!mesh) return false;
    this.stackGroup.remove(mesh);
    return true;
  }

  _walkToward(targetPos, dt) {
    const dx = targetPos.x - this.root.position.x;
    const dz = targetPos.z - this.root.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.45) {
      const step = Math.min(dist, 4.8 * dt);
      this.root.position.x += (dx / dist) * step;
      this.root.position.z += (dz / dist) * step;
      this.root.rotation.y = Math.atan2(dx, dz);
      this.play("walk");
      return false;
    }
    return true;
  }

  updateBehavior(dt, cornPlots, feedPadPos, needsFeed, onFeedDelivered, onActionPopup) {
    // Finish active seeding/cutting work animation cleanly
    if (this.workTimer > 0) {
      this.workTimer -= dt;
      this.play("work");
      if (this.workTimer <= 0 && this.workingAction) {
        this.workingAction();
        this.workingAction = null;
      }
      this.update(dt);
      return;
    }

    // 1. Seed any empty soil plot first so crops keep growing
    const emptyPlot = cornPlots.find((p) => p.stage === "empty");
    if (emptyPlot && this.carrying.length < this.capacity) {
      const arrived = this._walkToward(emptyPlot.worldPos, dt);
      if (arrived) {
        this.workTimer = 0.35;
        this.workingAction = () => {
          emptyPlot.seed();
          if (onActionPopup) onActionPopup(emptyPlot.worldPos, "Seeded!", "#86efac");
        };
      }
      this.update(dt);
      return;
    }

    // 2. Cut ready corn if carrying < capacity and hens need feed
    const readyPlot = cornPlots.find((p) => p.stage === "ready");
    if (readyPlot && this.carrying.length < this.capacity && needsFeed) {
      const arrived = this._walkToward(readyPlot.worldPos, dt);
      if (arrived) {
        this.workTimer = 0.35;
        this.workingAction = () => {
          if (readyPlot.harvest()) {
            this.addCorn();
            if (onActionPopup) onActionPopup(readyPlot.worldPos, "Cut Corn!", "#fde047");
          }
        };
      }
      this.update(dt);
      return;
    }

    // 3. Deliver carried corn to Coop Feed Pad
    if (this.carrying.length > 0 && needsFeed) {
      const arrived = this._walkToward(feedPadPos, dt);
      if (arrived) {
        this.workTimer = 0.25;
        this.workingAction = () => {
          if (onFeedDelivered()) {
            this.popCorn();
          }
        };
      }
      this.update(dt);
      return;
    }

    this.play("idle");
    this.update(dt);
  }
}

/**
 * Cafe Egg Runner: carries Eggs from Coop Egg Pad to Breakfast Cafe Drop Pad.
 */
export class EggRunnerActor extends AnimatedActor {
  constructor(scene, assets) {
    const { scene: model, animations } = assets.spawn("seller");
    super(model, animations);
    this.root.position.set(
      GAME_CONFIG.upgrades.eggRunner.pad.x,
      0,
      GAME_CONFIG.upgrades.eggRunner.pad.z
    );
    scene.add(this.root);

    this.stackGroup = new THREE.Group();
    this.stackGroup.position.set(0, 1.0, 0.52);
    this.root.add(this.stackGroup);
    this.eggs = [];
    this.capacity = 3;
    this.cooldown = 0;
  }

  addEgg(golden) {
    if (this.eggs.length >= this.capacity) return false;
    const mesh = createEggMesh(golden);
    mesh.position.y = this.eggs.length * 0.24;
    this.stackGroup.add(mesh);
    this.eggs.push(mesh);
    return true;
  }

  popEgg() {
    const mesh = this.eggs.pop();
    if (!mesh) return false;
    this.stackGroup.remove(mesh);
    return true;
  }

  updateBehavior(dt, coopEggPad, cafeDropPad, canPickEgg, canDropAtCafe, golden, onPick, onDrop) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    let target = null;

    if (this.eggs.length < this.capacity && canPickEgg()) {
      target = coopEggPad;
      const dist = Math.hypot(
        target.x - this.root.position.x,
        target.z - this.root.position.z
      );
      if (dist < 1.1 && this.cooldown <= 0 && onPick()) {
        this.addEgg(golden);
        this.cooldown = 0.25;
      }
    } else if (this.eggs.length > 0 && canDropAtCafe()) {
      target = cafeDropPad;
      const dist = Math.hypot(
        target.x - this.root.position.x,
        target.z - this.root.position.z
      );
      if (dist < 1.1 && this.cooldown <= 0 && onDrop()) {
        this.popEgg();
        this.cooldown = 0.22;
      }
    }

    if (target) {
      const dx = target.x - this.root.position.x;
      const dz = target.z - this.root.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.35) {
        const step = Math.min(dist, 4.9 * dt);
        this.root.position.x += (dx / dist) * step;
        this.root.position.z += (dz / dist) * step;
        this.root.rotation.y = Math.atan2(dx, dz);
        this.play("walk");
      } else {
        this.play("idle");
      }
    } else {
      this.play("idle");
    }
    this.update(dt);
  }
}

/**
 * Cafe Waiter: delivers Breakfast Plates at the Breakfast Cafe automatically.
 */
export class CafeWaiterActor extends AnimatedActor {
  constructor(scene, assets) {
    const { scene: model, animations } = assets.spawn("helper");
    super(model, animations);
    this.root.position.set(
      GAME_CONFIG.cafe.pos.x - 1.6,
      0,
      GAME_CONFIG.cafe.pos.z - 0.8
    );
    this.root.rotation.y = -Math.PI * 0.7;
    scene.add(this.root);

    this.plateHolder = new THREE.Group();
    this.plateHolder.position.set(0, 1.15, 0.5);
    this.root.add(this.plateHolder);
    this.holdingMesh = null;
  }

  setHoldingPlate(hasPlate, golden) {
    if (hasPlate && !this.holdingMesh) {
      this.holdingMesh = createBreakfastMesh(golden);
      this.plateHolder.add(this.holdingMesh);
    } else if (!hasPlate && this.holdingMesh) {
      this.plateHolder.remove(this.holdingMesh);
      this.holdingMesh = null;
    }
  }
}

export class CustomerManager {
  constructor(scene, assets, { queueSlots, label, accentColor, spawnPos, exitDir }) {
    this.scene = scene;
    this.assets = assets;
    this.queueSlots = queueSlots;
    this.spawnPos = spawnPos;
    this.exitDir = exitDir;
    this.queue = [];
    this.leaving = [];
    this.spawnTimer = 0.5;
    this.bubbleTex = this._makeBubbleTexture(label, accentColor);
  }

  _makeBubbleTexture(label, accentColor) {
    const canvas = document.createElement("canvas");
    canvas.width = 200;
    canvas.height = 88;
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(6, 6, 188, 76, 22);
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = accentColor;
    ctx.stroke();

    ctx.fillStyle = "#0f172a";
    ctx.font = "900 24px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 100, 44);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  update(dt, active = true) {
    if (!active) return;
    this.spawnTimer -= dt;

    if (this.queue.length < this.queueSlots.length && this.spawnTimer <= 0) {
      const { scene, animations } = this.assets.spawn("customer");
      const actor = new AnimatedActor(scene, animations);
      actor.root.position.set(this.spawnPos.x, 0, this.spawnPos.z);

      const bubble = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: this.bubbleTex, transparent: true })
      );
      bubble.scale.set(1.65, 0.74, 1);
      bubble.position.set(0, 2.4, 0);
      actor.root.add(bubble);
      this.scene.add(actor.root);

      this.queue.push({ actor, bubble, readyAtSlot: false });
      this.spawnTimer = 1.5;
    }

    this.queue.forEach((cust, idx) => {
      const target = this.queueSlots[idx];
      const pos = cust.actor.root.position;
      const dx = target.x - pos.x;
      const dz = target.z - pos.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 0.14) {
        cust.readyAtSlot = false;
        const step = Math.min(dist, 4.0 * dt);
        pos.x += (dx / dist) * step;
        pos.z += (dz / dist) * step;
        cust.actor.root.rotation.y = Math.atan2(dx, dz);
        cust.actor.play("walk");
      } else {
        cust.readyAtSlot = idx === 0;
        cust.actor.root.rotation.y = Math.atan2(
          this.exitDir.faceX || 0,
          this.exitDir.faceZ || -1
        );
        cust.actor.play("idle");
      }
      cust.actor.update(dt);
    });

    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const c = this.leaving[i];
      c.actor.root.position.x += this.exitDir.vx * dt;
      c.actor.root.position.z += this.exitDir.vz * dt;
      c.actor.root.rotation.y = Math.atan2(this.exitDir.vx, this.exitDir.vz);
      c.actor.play("walk");
      c.actor.update(dt);
      if (
        Math.abs(c.actor.root.position.x) > 17 ||
        Math.abs(c.actor.root.position.z) > 15
      ) {
        this.scene.remove(c.actor.root);
        this.leaving.splice(i, 1);
      }
    }
  }

  hasReadyFrontCustomer() {
    return Boolean(this.queue[0]?.readyAtSlot);
  }

  serveFront() {
    const front = this.queue.shift();
    if (!front) return false;
    front.actor.root.remove(front.bubble);
    this.leaving.push(front);
    return true;
  }
}
