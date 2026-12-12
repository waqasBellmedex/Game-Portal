import * as THREE from "three";
import { BossPhase } from "../../core/simulation/BossController.mjs";
import { getContactShadowTexture, getGlowHaloTexture } from "../vfx/PaintedTextures.js";

/**
 * 5 Stylized Painted 3D Animated Champion Bosses (`ENEMY-001..005`) positioned behind the War Shield.
 * Renders Idle, 0.60s ParryTelegraph glint (`ASSET-VFX-008`), ActiveParrySweep trail, HitFlinch, and DefeatKneel.
 */
export class BossView {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.position.set(0, 2.35, -1.65);
    this.root.visible = false;
    scene.add(this.root);

    this.bodyPivot = new THREE.Group();
    this.root.add(this.bodyPivot);

    this.weaponArmPivot = new THREE.Group();
    this.weaponArmPivot.position.set(0.85, 0.72, 0.2);
    this.bodyPivot.add(this.weaponArmPivot);

    this.offhandArmPivot = new THREE.Group();
    this.offhandArmPivot.position.set(-0.85, 0.72, 0.2);
    this.bodyPivot.add(this.offhandArmPivot);

    this.armorMat = new THREE.MeshStandardMaterial({ color: 0x9c7238, metalness: 0.65, roughness: 0.35 });
    this.clothMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.78 });
    this.skinMat = new THREE.MeshStandardMaterial({ color: 0xc4956a, roughness: 0.7 });
    this.steelMat = new THREE.MeshStandardMaterial({ color: 0xd0dce8, metalness: 0.85, roughness: 0.2 });
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    this.glintMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.95 });
    this.trailMat = new THREE.MeshBasicMaterial({
      color: 0xe63946,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });

    this.helmSlot = new THREE.Group();
    this.weaponSlot = new THREE.Group();
    this.offhandSlot = new THREE.Group();

    this._buildRig();
    this.currentBossId = null;
    this.isDefeated = false;
  }

  _buildRig() {
    // Torso & Cape
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.48, 1.45, 8), this.armorMat);
    torso.position.y = 0.25;
    this.bodyPivot.add(torso);

    const cape = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.6, 0.08), this.clothMat);
    cape.position.set(0, 0.1, -0.45);
    cape.rotation.x = -0.12;
    this.bodyPivot.add(cape);

    for (const sx of [-0.72, 0.72]) {
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), this.armorMat);
      pauldron.position.set(sx, 0.82, 0);
      this.bodyPivot.add(pauldron);
    }

    // Head + Glowing Eyes + Unique Chapter Helm Slot
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), this.skinMat);
    head.position.set(0, 1.25, 0.05);
    this.bodyPivot.add(head);

    for (const ex of [-0.11, 0.11]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), this.eyeMat);
      eye.position.set(ex, 1.28, 0.34);
      this.bodyPivot.add(eye);
    }

    this.helmSlot.position.set(0, 1.32, 0.05);
    this.bodyPivot.add(this.helmSlot);

    // Weapon Arm & Offhand Arm
    const armMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.9, 8), this.armorMat);
    armMesh.position.set(0, -0.35, 0.15);
    this.weaponArmPivot.add(armMesh);
    this.weaponSlot.position.set(0, -0.78, 0.25);
    this.weaponArmPivot.add(this.weaponSlot);

    const offArmMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.85, 8), this.armorMat);
    offArmMesh.position.set(0, -0.32, 0.1);
    this.offhandArmPivot.add(offArmMesh);
    this.offhandSlot.position.set(0, -0.74, 0.2);
    this.offhandArmPivot.add(this.offhandSlot);

    // Parry telegraph star glint (`ASSET-VFX-008`) + additive bloom halo
    this.glintGroup = new THREE.Group();
    const gBar1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), this.glintMat);
    gBar1.scale.set(3.1, 0.42, 0.42);
    const gBar2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), this.glintMat);
    gBar2.scale.set(0.42, 3.1, 0.42);
    const glintSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getGlowHaloTexture("#ff3b30"),
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      })
    );
    glintSprite.scale.set(1.6, 1.6, 1);
    this.glintGroup.add(gBar1, gBar2, glintSprite);
    this.glintGroup.visible = false;
    this.weaponSlot.add(this.glintGroup);

    // Active Parry Sweep Arc Trail
    this.parryArc = new THREE.Mesh(
      new THREE.RingGeometry(1.4, 2.05, 18, 1, -Math.PI * 0.85, Math.PI * 0.7),
      this.trailMat
    );
    this.parryArc.position.set(0, -0.1, 1.75);
    this.parryArc.visible = false;
    this.root.add(this.parryArc);

    // Crimson floor Parry Danger Zone (`ParryTelegraph` & `ActiveParrySweep`)
    this.dangerMat = new THREE.MeshBasicMaterial({
      color: 0xe63946,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.dangerFloorZone = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 3.4, 16, 1, -Math.PI * 0.35, Math.PI * 0.7),
      this.dangerMat
    );
    this.dangerFloorZone.rotation.x = -Math.PI / 2;
    this.dangerFloorZone.position.set(0, -4.55, 2.5);
    this.dangerFloorZone.visible = false;
    this.root.add(this.dangerFloorZone);

    // Grounded contact shadow beneath Boss
    const bossShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 1.6),
      new THREE.MeshBasicMaterial({
        map: getContactShadowTexture(),
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      })
    );
    bossShadow.rotation.x = -Math.PI / 2;
    bossShadow.position.set(0, -4.57, 0);
    this.root.add(bossShadow);
  }

  _clearGroup(g) {
    while (g.children.length) g.remove(g.children[0]);
  }

  _buildSwordMesh(style) {
    const grp = new THREE.Group();
    const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.08), this.armorMat);
    grp.add(hilt);

    if (style === "spear_xiphos") {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.2, 6), this.armorMat);
      shaft.position.y = 0.85;
      grp.add(shaft);
      const spearTip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.5, 4), this.steelMat);
      spearTip.position.y = 2.05;
      grp.add(spearTip);
    } else if (style === "dual_scimitar" || style === "katana") {
      const len = style === "katana" ? 1.85 : 1.5;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, len, 0.03), this.steelMat);
      blade.position.set(0.04, len * 0.5 + 0.08, 0);
      blade.rotation.z = -0.09;
      grp.add(blade);
    } else {
      const width = style === "broadsword" ? 0.16 : 0.11;
      const len = style === "broadsword" ? 1.85 : 1.45;
      const blade = new THREE.Mesh(new THREE.ConeGeometry(width, len, 4), this.steelMat);
      blade.scale.set(1, 1, 0.25);
      blade.position.y = len * 0.5 + 0.06;
      grp.add(blade);
    }
    return grp;
  }

  configureBoss(bossDef) {
    if (!bossDef) {
      this.root.visible = false;
      this.currentBossId = null;
      return;
    }

    this.root.visible = true;
    this.isDefeated = false;
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);

    if (this.currentBossId === bossDef.id) return;
    this.currentBossId = bossDef.id;

    const palette = {
      "ENEMY-001": { armor: 0x9c7238, cloth: 0xb91c1c },
      "ENEMY-002": { armor: 0xd4a348, cloth: 0x991b1b },
      "ENEMY-003": { armor: 0x7c2d12, cloth: 0xdc2626 },
      "ENEMY-004": { armor: 0x64748b, cloth: 0x1e3a8a },
      "ENEMY-005": { armor: 0x18181b, cloth: 0x7f1d1d },
    }[bossDef.id] || { armor: 0x9c7238, cloth: 0xb91c1c };

    this.armorMat.color.setHex(palette.armor);
    this.clothMat.color.setHex(palette.cloth);

    this._clearGroup(this.helmSlot);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.37, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), this.armorMat);
    this.helmSlot.add(dome);

    if (bossDef.id === "ENEMY-001" || bossDef.id === "ENEMY-002") {
      // Crest plume
      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.35, 0.65), this.clothMat);
      crest.position.set(0, 0.38, 0);
      this.helmSlot.add(crest);
    } else if (bossDef.id === "ENEMY-004" || bossDef.id === "ENEMY-005") {
      // Viking horns / Shogun kabuto crescent horns
      for (const sx of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.48, 6), this.steelMat);
        horn.position.set(sx * 0.36, 0.32, 0);
        horn.rotation.z = -sx * 0.55;
        this.helmSlot.add(horn);
      }
    }

    this._clearGroup(this.weaponSlot);
    this.weaponSlot.add(this._buildSwordMesh(bossDef.weaponStyle));
    this.weaponSlot.add(this.glintGroup);

    this._clearGroup(this.offhandSlot);
    if (bossDef.weaponStyle === "dual_scimitar") {
      this.offhandSlot.add(this._buildSwordMesh("dual_scimitar"));
      this.offhandArmPivot.visible = true;
    } else {
      this.offhandArmPivot.visible = false;
    }
  }

  update(dt, elapsed, bossController) {
    if (!this.root.visible || !bossController) return;

    const phase = bossController.phase;
    if (phase === BossPhase.Defeated) {
      this.glintGroup.visible = false;
      this.parryArc.visible = false;
      this.dangerFloorZone.visible = false;
      // DefeatKneel animation
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, -0.75, Math.min(1, dt * 6));
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, 0.42, Math.min(1, dt * 6));
      this.weaponArmPivot.rotation.z = THREE.MathUtils.lerp(this.weaponArmPivot.rotation.z, -1.2, Math.min(1, dt * 6));
      return;
    }

    // Hit flinch recoil
    const flinch = bossController.flinchTimer > 0 ? Math.sin((bossController.flinchTimer / 0.22) * Math.PI) : 0;
    this.bodyPivot.position.z = flinch * 0.28;
    this.bodyPivot.rotation.x = -flinch * 0.18;
    this.bodyPivot.position.y = Math.sin(elapsed * 2.4) * 0.06;

    const midLaneDeg = (bossController.bossDef.parryMinDeg + bossController.bossDef.parryMaxDeg) * 0.5;
    const laneShiftX = Math.sin(THREE.MathUtils.degToRad(midLaneDeg)) * 1.4;

    if (phase === BossPhase.ParryTelegraph) {
      this.glintGroup.visible = true;
      this.glintGroup.position.set(0, 0.25, 0.25);
      this.glintGroup.rotation.z += dt * 9;
      this.eyeMat.color.setHex(0xff3b30);
      this.parryArc.visible = false;
      this.dangerFloorZone.visible = true;
      this.dangerFloorZone.position.x = laneShiftX;
      this.dangerMat.opacity = 0.26 + 0.14 * Math.sin(elapsed * 20);
      // RaiseSword pose
      this.weaponArmPivot.rotation.set(-0.6, 0, -0.95);
      this.offhandArmPivot.rotation.set(-0.6, 0, 0.95);
    } else if (phase === BossPhase.ActiveParrySweep) {
      this.glintGroup.visible = false;
      this.eyeMat.color.setHex(0xff3b30);
      this.parryArc.visible = true;
      this.trailMat.opacity = 0.68;
      this.dangerFloorZone.visible = true;
      this.dangerFloorZone.position.x = laneShiftX;
      this.dangerMat.opacity = 0.48;
      const p = bossController.sweepProgress;
      const sweepAngle = THREE.MathUtils.lerp(-1.1, 1.35, p);
      this.weaponArmPivot.rotation.set(0.75, 0, sweepAngle);
      this.offhandArmPivot.rotation.set(0.75, 0, -sweepAngle);
      // Orient parry visual indicator toward active lane
      this.parryArc.rotation.z = THREE.MathUtils.degToRad(midLaneDeg);
    } else if (phase === BossPhase.Recovery) {
      this.glintGroup.visible = false;
      this.parryArc.visible = false;
      this.dangerFloorZone.visible = false;
      this.eyeMat.color.setHex(0xffd166);
      this.weaponArmPivot.rotation.set(0.35, 0, 0.7);
      this.offhandArmPivot.rotation.set(0.35, 0, -0.7);
    } else {
      this.glintGroup.visible = false;
      this.parryArc.visible = false;
      this.dangerFloorZone.visible = false;
      this.eyeMat.color.setHex(0xffd166);
      this.weaponArmPivot.rotation.set(0.15 + Math.sin(elapsed * 2) * 0.08, 0, -0.25);
      this.offhandArmPivot.rotation.set(0.15 - Math.sin(elapsed * 2) * 0.08, 0, 0.25);
    }
  }
}
