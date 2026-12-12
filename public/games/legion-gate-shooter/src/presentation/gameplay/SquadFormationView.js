import * as THREE from "three";
import {
  drawSquadCounterBadge,
  getContactShadowTexture,
  getGlowSpriteTex,
  makeSquadCounterCanvas,
} from "../vfx/BridgeTextures.js";

/**
 * 24-unit Sculpted Armored Commando Formation (`DEC-005`),
 * Translucent Hex Aegis Shield dome, and Winged Rank Counter badge.
 */
export class SquadFormationView {
  constructor(scene) {
    this.root = new THREE.Group();
    scene.add(this.root);

    this.troopers = [];
    this.lastVisualCount = -1;
    this.lastBadgeCount = -1;
    this.lastWeaponId = null;
    this.muzzleFlashTimer = 0;

    this.armorMat = new THREE.MeshStandardMaterial({ color: 0x2d8cff, roughness: 0.38, metalness: 0.48 });
    this.trimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.32, metalness: 0.55 });
    this.steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.78, roughness: 0.25 });
    this.visorMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });
    this.muzzleMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    this.shadowTex = getContactShadowTexture();

    this._buildTrooperPool();
    this._buildAegisDome();
    this._buildBadge();
  }

  _buildTrooperMesh() {
    const grp = new THREE.Group();

    // Grounded contact shadow
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.62),
      new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    grp.add(shadow);

    const torsoPivot = new THREE.Group();
    grp.add(torsoPivot);

    // Tapered chestplate + chest emblem
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.36, 8), this.armorMat);
    torso.position.y = 0.54;
    torsoPivot.add(torso);

    const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), this.visorMat);
    chestCore.position.set(0, 0.58, 0.14);
    torsoPivot.add(chestCore);

    // Backpack thruster with glowing vent strip
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.12), this.steelMat);
    pack.position.set(0, 0.55, -0.16);
    torsoPivot.add(pack);
    const packGlow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.03), this.visorMat);
    packGlow.position.set(0, 0.58, -0.22);
    torsoPivot.add(packGlow);

    // Domed helmet + crest fin + curved visor
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 8), this.trimMat);
    head.position.set(0, 0.87, 0.01);
    torsoPivot.add(head);

    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 0.2), this.armorMat);
    crest.position.set(0, 0.98, -0.02);
    torsoPivot.add(crest);

    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.132, 0.132, 0.075, 10, 1, true, -0.95, 1.9),
      this.visorMat
    );
    visor.position.set(0, 0.87, 0.02);
    torsoPivot.add(visor);

    // Rounded shoulder pauldrons
    for (const sx of [-0.18, 0.18]) {
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.088, 8, 6), this.armorMat);
      pauldron.position.set(sx, 0.66, 0);
      torsoPivot.add(pauldron);
    }

    // Articulated armored legs + boots
    const legs = [];
    for (const lx of [-0.085, 0.085]) {
      const legPivot = new THREE.Group();
      legPivot.position.set(lx, 0.38, 0);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.052, 0.34, 7), this.steelMat);
      thigh.position.y = -0.17;
      legPivot.add(thigh);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.16), this.armorMat);
      boot.position.set(0, -0.33, 0.03);
      legPivot.add(boot);
      grp.add(legPivot);
      legs.push(legPivot);
    }

    // Articulated weapon rig
    const gun = new THREE.Group();
    gun.position.set(0.15, 0.56, 0.18);
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.32), this.steelMat);
    gun.add(receiver);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.36, 7), this.trimMat);
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.02, 0.28);
    gun.add(barrel);
    const energyRail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.28), this.visorMat);
    energyRail.position.set(0, 0.06, 0.16);
    gun.add(energyRail);
    torsoPivot.add(gun);

    const muzzle = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), this.muzzleMat);
    muzzle.position.set(0.15, 0.58, 0.68);
    muzzle.visible = false;
    torsoPivot.add(muzzle);

    grp.userData = { torsoPivot, legs, gun, muzzle, curX: 0, curZ: 0, targetX: 0, targetZ: 0 };
    grp.visible = false;
    return grp;
  }

  _buildTrooperPool() {
    for (let i = 0; i < 24; i++) {
      const t = this._buildTrooperMesh();
      this.root.add(t);
      this.troopers.push(t);
    }
  }

  _buildAegisDome() {
    this.shieldDome = new THREE.Group();
    const shell = new THREE.Mesh(
      new THREE.CylinderGeometry(1.55, 1.65, 1.4, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
        wireframe: true,
      })
    );
    shell.position.y = 0.72;
    this.shieldDome.add(shell);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.62, 0.04, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0x6ee7b7, transparent: true, opacity: 0.75 })
    );
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 0.16;
    this.shieldDome.add(ring);

    this.shieldDome.visible = false;
    this.root.add(this.shieldDome);
  }

  _buildBadge() {
    this.badgeBundle = makeSquadCounterCanvas();
    this.badgeSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.badgeBundle.tex,
        transparent: true,
        depthTest: false,
      })
    );
    this.badgeSprite.scale.set(1.55, 0.72, 1);
    this.badgeSprite.position.set(0, 1.9, 0);
    this.root.add(this.badgeSprite);

    this.auraSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getGlowSpriteTex("#38bdf8"),
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      })
    );
    this.auraSprite.scale.set(2.6, 2.2, 1);
    this.auraSprite.position.set(0, 0.25, 0);
    this.root.add(this.auraSprite);
  }

  applyWeaponStyle(weaponDef) {
    if (!weaponDef || this.lastWeaponId === weaponDef.id) return;
    this.lastWeaponId = weaponDef.id;
    this.armorMat.color.set(weaponDef.armorHex || "#2D8CFF");
    const lenScale =
      weaponDef.id === "WPN-006"
        ? 1.65
        : weaponDef.id === "WPN-005"
        ? 1.35
        : weaponDef.id === "WPN-002"
        ? 0.78
        : 1.0;
    const widthScale = weaponDef.id === "WPN-003" ? 1.55 : weaponDef.id === "WPN-005" ? 1.45 : 1.0;
    for (const t of this.troopers) {
      t.userData.gun.scale.set(widthScale, 1, lenScale);
    }
  }

  triggerMuzzleFlash() {
    this.muzzleFlashTimer = 0.05;
  }

  _recomputeTargets(visualCount, anchorX) {
    const rowCapacity = [1, 4, 6, 7, 6];
    let idx = 0;
    for (let r = 0; r < rowCapacity.length && idx < visualCount; r++) {
      const cap = Math.min(rowCapacity[r], visualCount - idx);
      for (let c = 0; c < cap; c++) {
        const spread = cap === 1 ? 0 : (c - (cap - 1) * 0.5) * 0.44;
        const t = this.troopers[idx++];
        t.userData.targetX = THREE.MathUtils.clamp(anchorX + spread, -3.2, 3.2);
        t.userData.targetZ = -r * 0.46;
      }
    }
  }

  update(dt, elapsed, { squadCount, anchorX, leanDeg, shieldTimer, weaponDef, isMoving }) {
    this.applyWeaponStyle(weaponDef);
    const visualCount = Math.min(24, Math.max(0, squadCount));

    if (visualCount !== this.lastVisualCount) {
      this.lastVisualCount = visualCount;
      for (let i = 0; i < 24; i++) {
        this.troopers[i].visible = i < visualCount;
      }
    }

    this._recomputeTargets(visualCount, anchorX);
    if (this.muzzleFlashTimer > 0) this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);

    const leanRad = THREE.MathUtils.degToRad(leanDeg || 0);
    for (let i = 0; i < visualCount; i++) {
      const t = this.troopers[i];
      t.userData.curX = THREE.MathUtils.lerp(t.userData.curX, t.userData.targetX, Math.min(1, dt * 16));
      t.userData.curZ = THREE.MathUtils.lerp(t.userData.curZ, t.userData.targetZ, Math.min(1, dt * 16));
      t.position.set(t.userData.curX, 0, t.userData.curZ);
      t.rotation.z = leanRad;
      t.userData.muzzle.visible = this.muzzleFlashTimer > 0;

      if (isMoving) {
        const phase = elapsed * 16 + i * 0.7;
        const swing = Math.sin(phase) * 0.52;
        t.userData.legs[0].rotation.x = swing;
        t.userData.legs[1].rotation.x = -swing;
        t.userData.torsoPivot.position.y = Math.abs(Math.cos(phase)) * 0.045;
      } else {
        t.userData.legs[0].rotation.x = 0;
        t.userData.legs[1].rotation.x = 0;
        t.userData.torsoPivot.position.y = 0;
      }
    }

    this.shieldDome.visible = shieldTimer > 0;
    this.shieldDome.position.x = anchorX;
    if (this.shieldDome.visible) {
      this.shieldDome.rotation.y += dt * 2.2;
    }

    this.badgeSprite.visible = squadCount > 0;
    this.badgeSprite.position.x = anchorX;
    if (squadCount !== this.lastBadgeCount) {
      this.lastBadgeCount = squadCount;
      drawSquadCounterBadge(this.badgeBundle, squadCount);
    }

    this.auraSprite.visible = squadCount > 0;
    this.auraSprite.position.x = anchorX;
    const auraRadius = Math.min(3.8, 1.8 + visualCount * 0.08);
    this.auraSprite.scale.set(auraRadius, auraRadius * 0.85, 1);
  }
}
