import * as THREE from "three";
import { GAME_CONFIG } from "./config.js";
import { createCornMesh, createEggMesh } from "./world.js";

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
      if (idleClip) this.actions.idle = this.mixer.clipAction(idleClip);
      if (walkClip) this.actions.walk = this.mixer.clipAction(walkClip);
      this.play("idle");
    }
  }

  play(state) {
    if (!this.mixer) return;
    const next = this.actions[state] || this.actions.idle;
    if (!next || next === this.current) return;
    if (this.current) this.current.fadeOut(0.14);
    next.reset().fadeIn(0.14).play();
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

    // Front stack for Eggs, Back stack for Corn (carry both simultaneously)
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
    this.root.rotation.y = Math.PI * 0.5;
    scene.add(this.root);
  }
}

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
    this.stackGroup.position.set(0, 1.0, 0.5);
    this.root.add(this.stackGroup);
    this.carrying = [];
    this.capacity = 3;
    this.cooldown = 0;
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

  updateBehavior(dt, cornPlots, feedPadPos, needsFeed, onFeedDelivered) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    let targetPos = null;

    if (this.carrying.length < this.capacity && needsFeed) {
      const readyPlot = cornPlots.find((p) => p.ready);
      if (readyPlot) {
        targetPos = readyPlot.worldPos;
        const dist = Math.hypot(
          targetPos.x - this.root.position.x,
          targetPos.z - this.root.position.z
        );
        if (dist < 1.1 && this.cooldown <= 0) {
          readyPlot.harvest();
          this.addCorn();
          this.cooldown = 0.25;
        }
      }
    }

    if (this.carrying.length > 0 && (this.carrying.length >= this.capacity || !targetPos)) {
      targetPos = feedPadPos;
      const dist = Math.hypot(
        targetPos.x - this.root.position.x,
        targetPos.z - this.root.position.z
      );
      if (dist < 1.2 && this.cooldown <= 0) {
        if (onFeedDelivered() && this.popCorn()) {
          this.cooldown = 0.22;
        }
      }
    }

    if (targetPos) {
      const dx = targetPos.x - this.root.position.x;
      const dz = targetPos.z - this.root.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.3) {
        const step = Math.min(dist, 4.6 * dt);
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

export class CustomerManager {
  constructor(scene, assets) {
    this.scene = scene;
    this.assets = assets;
    this.queue = [];
    this.leaving = [];
    this.spawnTimer = 0.4;
    this.bubbleTex = this._makeEggBubbleTexture();
  }

  _makeEggBubbleTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 88;
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(6, 6, 148, 76, 22);
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#f59e0b";
    ctx.stroke();

    ctx.fillStyle = "#0f172a";
    ctx.font = "900 26px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("EGGS", 80, 44);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  update(dt) {
    const slots = GAME_CONFIG.sellCounter.queueSlots;
    this.spawnTimer -= dt;

    if (this.queue.length < slots.length && this.spawnTimer <= 0) {
      const { scene, animations } = this.assets.spawn("customer");
      const actor = new AnimatedActor(scene, animations);
      actor.root.position.set(slots[0].x, 0, 14.5);

      const bubble = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: this.bubbleTex, transparent: true })
      );
      bubble.scale.set(1.45, 0.8, 1);
      bubble.position.set(0, 2.4, 0);
      actor.root.add(bubble);
      this.scene.add(actor.root);

      this.queue.push({ actor, bubble, readyAtSlot: false });
      this.spawnTimer = 1.4;
    }

    this.queue.forEach((cust, idx) => {
      const target = slots[idx];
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
        cust.actor.root.rotation.y = Math.PI;
        cust.actor.play("idle");
      }
      cust.actor.update(dt);
    });

    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const c = this.leaving[i];
      c.actor.root.position.x += 5.0 * dt;
      c.actor.root.position.z += 1.5 * dt;
      c.actor.root.rotation.y = Math.atan2(5.0, 1.5);
      c.actor.play("walk");
      c.actor.update(dt);
      if (c.actor.root.position.x > 16) {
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
