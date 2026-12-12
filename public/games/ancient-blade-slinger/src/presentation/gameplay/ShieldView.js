import * as THREE from "three";
import { createBladeMesh } from "./BladeMeshFactory.js";
import {
  getGlowHaloTexture,
  getOakShieldTexture,
  getRivetedIronTexture,
} from "../vfx/PaintedTextures.js";

/**
 * 3D War Shield (`radius = 1.55`) with Chapter wood/rims, modular iron plates,
 * pulsing gems, lodged blades, frost visual feedback, and 8-piece shatter explosion.
 */
export class ShieldView {
  constructor(scene, shieldCenterY = 2.25, shieldRadius = 1.55) {
    this.scene = scene;
    this.shieldCenterY = shieldCenterY;
    this.radius = shieldRadius;

    this.root = new THREE.Group();
    this.root.position.set(0, shieldCenterY, 0);
    scene.add(this.root);

    this.spinGroup = new THREE.Group();
    this.root.add(this.spinGroup);

    this.shatterGroup = new THREE.Group();
    this.shatterGroup.visible = false;
    this.root.add(this.shatterGroup);

    this.plateMeshes = new Map();
    this.gemMeshes = new Map();
    this.stuckMeshes = new Map();
    this.shatterChunks = [];
    this.punchScale = 1.0;
    this.isShattered = false;

    this._buildBaseMaterials();
    this._buildShieldCore();
    this._buildShatterChunks();
  }

  _buildBaseMaterials() {
    this.chapterWoodHex = "#6e472b";
    this.lastCrackStage = -1;
    this.woodMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getOakShieldTexture(0, this.chapterWoodHex),
      roughness: 0.72,
      metalness: 0.08,
    });
    this.rimMat = new THREE.MeshStandardMaterial({
      color: 0xb8863b,
      metalness: 0.78,
      roughness: 0.28,
    });
    this.ironPlateMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getRivetedIronTexture(),
      metalness: 0.84,
      roughness: 0.26,
    });
    this.gemMat = new THREE.MeshStandardMaterial({
      color: 0xf2b63d,
      emissive: 0xff8c1a,
      emissiveIntensity: 0.75,
      metalness: 0.35,
      roughness: 0.16,
    });
    this.gemHaloMat = new THREE.SpriteMaterial({
      map: getGlowHaloTexture("#f2b63d"),
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
    this.frostMat = new THREE.MeshBasicMaterial({
      color: 0x7ce0ff,
      transparent: true,
      opacity: 0.0,
    });
  }

  _buildShieldCore() {
    this.coreGroup = new THREE.Group();
    this.spinGroup.add(this.coreGroup);

    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(this.radius, this.radius, 0.34, 28),
      this.woodMat
    );
    disc.rotation.x = Math.PI / 2;
    this.coreGroup.add(disc);

    // Chapter decorative rim
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(this.radius - 0.05, 0.085, 8, 32),
      this.rimMat
    );
    rim.position.z = 0.15;
    this.coreGroup.add(rim);

    // Center shield umbo boss
    const umbo = new THREE.Mesh(
      new THREE.SphereGeometry(0.38, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
      this.rimMat
    );
    umbo.rotation.x = Math.PI / 2;
    umbo.position.z = 0.15;
    this.coreGroup.add(umbo);

    // Frost slow aura ring (BLADE-005)
    this.frostRing = new THREE.Mesh(
      new THREE.RingGeometry(this.radius * 0.72, this.radius * 1.05, 32),
      this.frostMat
    );
    this.frostRing.position.z = 0.22;
    this.coreGroup.add(this.frostRing);

    this.platesGroup = new THREE.Group();
    this.gemsGroup = new THREE.Group();
    this.stuckGroup = new THREE.Group();
    this.spinGroup.add(this.platesGroup, this.gemsGroup, this.stuckGroup);
  }

  _buildShatterChunks() {
    const count = 8;
    const step = (Math.PI * 2) / count;
    for (let i = 0; i < count; i++) {
      const wedge = new THREE.Mesh(
        new THREE.CylinderGeometry(this.radius * 0.96, this.radius * 0.96, 0.34, 3, 1, false, i * step, step * 0.92),
        this.woodMat
      );
      wedge.rotation.x = Math.PI / 2;
      wedge.userData = {
        baseAngle: i * step + step * 0.5,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
      };
      this.shatterGroup.add(wedge);
      this.shatterChunks.push(wedge);
    }
  }

  _applyChapterLook(chapter) {
    const woodPalette = ["#6e472b", "#7c4a26", "#5d2e35", "#43352b", "#222530"];
    const rimPalette = [0xc28e3c, 0xd4a348, 0xeab308, 0x64748b, 0x991b1b];
    const idx = Math.max(0, Math.min(4, (chapter || 1) - 1));
    this.chapterWoodHex = woodPalette[idx];
    this.lastCrackStage = 0;
    this.woodMat.map = getOakShieldTexture(0, this.chapterWoodHex);
    this.woodMat.needsUpdate = true;
    this.rimMat.color.setHex(rimPalette[idx]);
  }

  _clearDynamicChildren() {
    while (this.platesGroup.children.length) this.platesGroup.remove(this.platesGroup.children[0]);
    while (this.gemsGroup.children.length) this.gemsGroup.remove(this.gemsGroup.children[0]);
    while (this.stuckGroup.children.length) this.stuckGroup.remove(this.stuckGroup.children[0]);
    this.plateMeshes.clear();
    this.gemMeshes.clear();
    this.stuckMeshes.clear();
  }

  loadStageVisuals(stageDef, shieldState) {
    this.isShattered = false;
    this.spinGroup.visible = true;
    this.shatterGroup.visible = false;
    this.punchScale = 1.0;
    this.spinGroup.scale.setScalar(1);
    this._applyChapterLook(stageDef.chapter);
    this._clearDynamicChildren();

    // Build riveted iron plates aligned exactly with CollisionResolver localDeg (0° = bottom -Y)
    for (const plate of shieldState.plates) {
      let span = plate.endDeg - plate.startDeg;
      if (span < 0) span += 360;
      const thetaStart = THREE.MathUtils.degToRad(plate.startDeg - 90);
      const thetaLen = THREE.MathUtils.degToRad(span);

      const plateMesh = new THREE.Mesh(
        new THREE.RingGeometry(this.radius * 0.78, this.radius * 1.04, 16, 1, thetaStart, thetaLen),
        this.ironPlateMat
      );
      plateMesh.position.z = 0.21;
      plateMesh.material.side = THREE.DoubleSide;

      const plateGrp = new THREE.Group();
      plateGrp.add(plateMesh);
      this.platesGroup.add(plateGrp);
      this.plateMeshes.set(plate.id, plateGrp);
    }

    // Build pulsing gold gems + additive glow halo
    const gemGeo = new THREE.OctahedronGeometry(0.19, 0);
    for (const gem of shieldState.gems) {
      const m = new THREE.Mesh(gemGeo, this.gemMat);
      const rad = THREE.MathUtils.degToRad(gem.angleDeg);
      m.position.set(Math.sin(rad) * (this.radius + 0.04), -Math.cos(rad) * (this.radius + 0.04), 0.14);
      m.rotation.z = rad;
      const halo = new THREE.Sprite(this.gemHaloMat);
      halo.scale.set(0.75, 0.75, 1);
      m.add(halo);
      this.gemsGroup.add(m);
      this.gemMeshes.set(gem.id, m);
    }

    // Pre-stuck blades
    for (const stuck of shieldState.stuckBlades) {
      this.addStuckBladeVisual(stuck);
    }
  }

  addStuckBladeVisual(stuck) {
    if (this.stuckMeshes.has(stuck.id)) return;
    const bladeId = stuck.bladeId === "PRE-STUCK" ? "BLADE-001" : stuck.bladeId;
    const mesh = createBladeMesh(bladeId);
    const rad = THREE.MathUtils.degToRad(stuck.angleDeg);
    mesh.position.set(
      Math.sin(rad) * (this.radius + 0.16),
      -Math.cos(rad) * (this.radius + 0.16),
      0
    );
    mesh.rotation.z = rad;
    mesh.scale.setScalar(0.86);
    const aura = mesh.getObjectByName("emberAura");
    if (aura) aura.visible = Boolean(stuck.isEmber);

    this.stuckGroup.add(mesh);
    this.stuckMeshes.set(stuck.id, mesh);
  }

  removeStuckBladeVisual(id) {
    const m = this.stuckMeshes.get(id);
    if (m) {
      this.stuckGroup.remove(m);
      this.stuckMeshes.delete(id);
    }
  }

  destroyPlateVisual(plateId) {
    const p = this.plateMeshes.get(plateId);
    if (p) p.visible = false;
  }

  collectGemVisual(gemId) {
    const g = this.gemMeshes.get(gemId);
    if (g) g.visible = false;
  }

  triggerImpactPunch() {
    this.punchScale = 0.93;
  }

  triggerShatter() {
    if (this.isShattered) return;
    this.isShattered = true;
    this.spinGroup.visible = false;
    this.shatterGroup.visible = true;

    for (const chunk of this.shatterChunks) {
      chunk.position.set(0, 0, 0);
      chunk.rotation.set(Math.PI / 2, 0, 0);
      const a = chunk.userData.baseAngle + THREE.MathUtils.degToRad(this.spinGroup.rotation.z);
      const spd = 3.2 + Math.random() * 2.5;
      chunk.userData.vel.set(Math.cos(a) * spd, Math.sin(a) * spd + 1.8, (Math.random() - 0.5) * 3.0);
      chunk.userData.rotVel.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
    }
  }

  setVisible(visible) {
    this.root.visible = visible;
  }

  update(dt, elapsed, shieldState) {
    if (!this.root.visible || !shieldState) return;

    if (this.isShattered) {
      for (const c of this.shatterChunks) {
        c.userData.vel.y -= 10 * dt;
        c.position.addScaledVector(c.userData.vel, dt);
        c.rotation.x += c.userData.rotVel.x * dt;
        c.rotation.y += c.userData.rotVel.y * dt;
        c.rotation.z += c.userData.rotVel.z * dt;
      }
      return;
    }

    this.spinGroup.rotation.z = THREE.MathUtils.degToRad(shieldState.currentAngleDeg);
    this.punchScale = THREE.MathUtils.lerp(this.punchScale, 1.0, Math.min(1, dt * 20));
    this.spinGroup.scale.setScalar(this.punchScale);

    // Progressive painted battle cracks as shield HP drops
    const hpRatio = shieldState.maxHp > 0 ? shieldState.targetHp / shieldState.maxHp : 1;
    const crackStage = hpRatio <= 0.3 ? 2 : hpRatio <= 0.65 ? 1 : 0;
    if (crackStage !== this.lastCrackStage) {
      this.lastCrackStage = crackStage;
      this.woodMat.map = getOakShieldTexture(crackStage, this.chapterWoodHex);
      this.woodMat.needsUpdate = true;
    }

    this.frostMat.opacity = shieldState.frostSlowTimer > 0
      ? 0.45 + 0.15 * Math.sin(elapsed * 12)
      : 0;

    for (const g of this.gemMeshes.values()) {
      if (g.visible) {
        g.rotation.y += dt * 3.5;
        const pulse = 1 + 0.12 * Math.sin(elapsed * 6);
        g.scale.setScalar(pulse);
      }
    }
  }
}
