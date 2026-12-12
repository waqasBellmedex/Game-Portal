import * as THREE from "three";
import { ObjectPool } from "../vfx/ObjectPool.js";
import {
  drawBossPowerBadge,
  getContactShadowTexture,
  getEnemyPowerTexture,
  getGlowSpriteTex,
  makeBossPowerCanvas,
} from "../vfx/BridgeTextures.js";

function makeChevronHazardTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "rgba(225, 29, 72, 0.35)";
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = "#fda4af";
  ctx.lineWidth = 10;
  ctx.strokeRect(4, 0, 248, 256);

  ctx.fillStyle = "rgba(255, 56, 76, 0.85)";
  for (let y = 0; y < 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(28, y + 52);
    ctx.lineTo(128, y + 12);
    ctx.lineTo(228, y + 52);
    ctx.lineTo(228, y + 32);
    ctx.lineTo(128, y - 8);
    ctx.lineTo(28, y + 32);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 6);
  return tex;
}

/**
 * Pre-pooled Sculpted Swarm Enemies (`35`) + 5x Giant Titan Overlord Boss (`BOSS-001..004`)
 * with Animated Chevron Floor Slam Hazard Lane (`FEAT-007`).
 */
export class EnemyAndBossView {
  constructor(scene) {
    this.scene = scene;
    this.activeEnemies = new Map();
    const shadowTex = getContactShadowTexture();
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2a44 });
    const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.72, roughness: 0.3 });
    const clawMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8, roughness: 0.25 });

    this.enemyPool = new ObjectPool(
      () => {
        const grp = new THREE.Group();

        const shadow = new THREE.Mesh(
          new THREE.PlaneGeometry(0.95, 0.95),
          new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
        );
        shadow.rotation.x = -Math.PI / 2;
        shadow.position.y = 0.02;
        grp.add(shadow);

        const meshPivot = new THREE.Group();
        grp.add(meshPivot);

        const bodyMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45, metalness: 0.35 });

        // Hunched muscular cyber-mutant torso
        const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.16, 0.46, 8), bodyMat);
        torso.position.set(0, 0.58, 0);
        torso.rotation.x = -0.22;
        meshPivot.add(torso);

        // Armored head + twin horns + glowing red visor eyes
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), darkMetalMat);
        head.position.set(0, 0.84, -0.1);
        meshPivot.add(head);

        for (const hx of [-0.11, 0.11]) {
          const horn = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.2, 5), bodyMat);
          horn.position.set(hx, 0.99, -0.08);
          horn.rotation.z = hx > 0 ? -0.35 : 0.35;
          meshPivot.add(horn);

          const eye = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.04), eyeMat);
          eye.position.set(hx * 0.55, 0.84, -0.26);
          meshPivot.add(eye);
        }

        // Clawed arms reaching toward squad (-Z)
        for (const ax of [-0.26, 0.26]) {
          const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.42, 6), bodyMat);
          arm.position.set(ax, 0.58, -0.18);
          arm.rotation.x = 1.15;
          meshPivot.add(arm);

          const claw = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.18, 4), clawMat);
          claw.position.set(ax, 0.49, -0.4);
          claw.rotation.x = -1.45;
          meshPivot.add(claw);
        }

        // Articulated striding legs
        const legs = [];
        for (const lx of [-0.11, 0.11]) {
          const legPivot = new THREE.Group();
          legPivot.position.set(lx, 0.36, 0);
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.055, 0.36, 6), darkMetalMat);
          leg.position.y = -0.18;
          legPivot.add(leg);
          meshPivot.add(legPivot);
          legs.push(legPivot);
        }

        // Optional Drone Wings (`ENEMY-S03`)
        const wings = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.05, 0.28), bodyMat);
        wings.position.set(0, 0.72, 0.08);
        wings.visible = false;
        meshPivot.add(wings);

        // Optional Riot Brute Translucent Red Holographic Energy Shield (`ENEMY-S02`)
        const frontShield = new THREE.Group();
        const shieldPane = new THREE.Mesh(
          new THREE.PlaneGeometry(0.95, 1.05),
          new THREE.MeshBasicMaterial({
            color: 0xff2a44,
            transparent: true,
            opacity: 0.42,
            side: THREE.DoubleSide,
          })
        );
        const shieldRim = new THREE.Mesh(
          new THREE.BoxGeometry(0.98, 0.08, 0.08),
          new THREE.MeshBasicMaterial({ color: 0xfda4af })
        );
        shieldRim.position.y = 0.52;
        frontShield.add(shieldPane, shieldRim);
        frontShield.position.set(0, 0.58, -0.46);
        frontShield.visible = false;
        meshPivot.add(frontShield);

        grp.visible = false;
        const hpSprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: getEnemyPowerTexture(1),
            transparent: true,
            depthTest: false,
          })
        );
        hpSprite.position.set(0, 1.38, 0);
        hpSprite.scale.set(0.76, 0.38, 1);
        grp.add(hpSprite);

        grp.userData = { meshPivot, bodyMat, legs, wings, frontShield, hpSprite, lastHp: -1, lastType: "" };
        this.scene.add(grp);
        return grp;
      },
      35,
      (grp) => {
        grp.visible = false;
      }
    );

    // Towering 5x Giant Titan Boss Rig
    this.bossRoot = new THREE.Group();
    this.bossRoot.visible = false;
    scene.add(this.bossRoot);

    this.bossArmorMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.32 });
    this.bossAccentMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0x7c2d12, emissiveIntensity: 0.45, metalness: 0.5, roughness: 0.35 });
    this.bossDarkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.72, roughness: 0.35 });
    this.bossGlowMat = new THREE.MeshBasicMaterial({ color: 0xff9f1c });

    this._buildBossRig(shadowTex);
    this._buildHazardStrip();
    this.currentBossId = null;
  }

  _buildBossRig(shadowTex) {
    const bossShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(5.8, 4.6),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    bossShadow.rotation.x = -Math.PI / 2;
    bossShadow.position.y = 0.03;
    this.bossRoot.add(bossShadow);

    this.bossBody = new THREE.Group();
    this.bossRoot.add(this.bossBody);

    // Tapered Titan Chest + Pelvis
    const chest = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.05, 2.3, 10), this.bossArmorMat);
    chest.position.y = 2.85;
    this.bossBody.add(chest);

    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.75, 8), this.bossDarkMat);
    waist.position.y = 1.5;
    this.bossBody.add(waist);

    // Blazing Molten Reactor Core inside Titan chest + Additive Halo
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.52, 12, 10), this.bossGlowMat);
    core.position.set(0, 2.95, -0.98);
    this.bossBody.add(core);

    const coreHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getGlowSpriteTex("#f97316"),
        color: 0xffedd5,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    coreHalo.position.set(0, 2.95, -1.25);
    coreHalo.scale.set(2.8, 2.8, 1);
    this.bossBody.add(coreHalo);

    // Colossal Spiked Pauldrons
    for (const sx of [-1.75, 1.75]) {
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 8), this.bossAccentMat);
      pauldron.position.set(sx, 3.85, 0);
      this.bossBody.add(pauldron);

      for (const offsetAngle of [-0.35, 0.15]) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.85, 6), this.bossDarkMat);
        spike.position.set(sx + (sx > 0 ? 0.35 : -0.35), 4.45 + offsetAngle * 0.2, offsetAngle * 0.6);
        spike.rotation.z = sx > 0 ? -0.55 : 0.55;
        this.bossBody.add(spike);
      }
    }

    // Armored Greaves & Stomping Boots
    for (const lx of [-0.76, 0.76]) {
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 1.35, 8), this.bossDarkMat);
      thigh.position.set(lx, 0.8, 0);
      this.bossBody.add(thigh);
      const kneePlate = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.55, 6), this.bossAccentMat);
      kneePlate.position.set(lx, 1.05, -0.4);
      kneePlate.rotation.x = -0.35;
      this.bossBody.add(kneePlate);
    }

    // Horned Titan Dread-Helm & Fierce Glowing Eyes
    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.48, 0.95, 8), this.bossDarkMat);
    helm.position.set(0, 4.45, -0.05);
    this.bossBody.add(helm);

    for (const hx of [-0.52, 0.52]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.25, 6), this.bossAccentMat);
      horn.position.set(hx, 4.95, -0.1);
      horn.rotation.z = hx > 0 ? -0.48 : 0.48;
      horn.rotation.x = -0.25;
      this.bossBody.add(horn);

      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.14), this.bossGlowMat);
      eye.position.set(hx * 0.42, 4.5, -0.56);
      eye.rotation.z = hx > 0 ? 0.22 : -0.22;
      this.bossBody.add(eye);
    }

    // Left Arm (Gauntlet & Siege Claw)
    const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.28, 2.0, 8), this.bossArmorMat);
    leftArm.position.set(-1.92, 2.65, -0.25);
    leftArm.rotation.x = 0.45;
    this.bossBody.add(leftArm);

    // Right Weapon Arm (Articulated Molten War Hammer / Siege Cannon)
    this.weaponArm = new THREE.Group();
    this.weaponArm.position.set(1.92, 3.25, 0);
    this.bossBody.add(this.weaponArm);

    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.26, 1.5, 8), this.bossArmorMat);
    upperArm.position.set(0, -0.65, -0.1);
    this.weaponArm.add(upperArm);

    const hammerShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 3.2, 8), this.bossDarkMat);
    hammerShaft.position.set(0, -1.25, -0.65);
    hammerShaft.rotation.x = 0.55;
    this.weaponArm.add(hammerShaft);

    const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.85, 1.55), this.bossAccentMat);
    hammerHead.position.set(0, -2.2, -1.45);
    this.weaponArm.add(hammerHead);

    const hammerCore = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.32, 1.62), this.bossGlowMat);
    hammerCore.position.set(0, -2.2, -1.45);
    this.weaponArm.add(hammerCore);

    // Dreadnought Barrier Field (`BOSS-003`)
    this.bossShield = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.6, 3.8, 16, 1, true, -0.8, 1.6),
      new THREE.MeshBasicMaterial({
        color: 0x3b82f6,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        wireframe: true,
      })
    );
    this.bossShield.rotation.y = Math.PI;
    this.bossShield.position.set(0, 2.4, -0.6);
    this.bossShield.visible = false;
    this.bossRoot.add(this.bossShield);

    this.bossPowerBundle = makeBossPowerCanvas();
    this.bossPowerSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.bossPowerBundle.tex,
        transparent: true,
        depthTest: false,
      })
    );
    this.bossPowerSprite.position.set(0, 6.0, 0);
    this.bossPowerSprite.scale.set(2.9, 1.1, 1);
    this.bossRoot.add(this.bossPowerSprite);
    this.lastBossHp = -1;
  }

  _buildHazardStrip() {
    this.hazardTex = makeChevronHazardTexture();
    this.hazardMat = new THREE.MeshBasicMaterial({
      map: this.hazardTex,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.hazardStrip = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 22), this.hazardMat);
    this.hazardStrip.rotation.x = -Math.PI / 2;
    this.hazardStrip.position.set(0, 0.08, 10.5);
    this.hazardStrip.visible = false;
    this.scene.add(this.hazardStrip);
  }

  clearAll() {
    this.activeEnemies.clear();
    this.enemyPool.releaseAll();
    this.bossRoot.visible = false;
    this.hazardStrip.visible = false;
  }

  sync(dt, elapsed, enemies, boss) {
    const liveIds = new Set();
    for (const e of enemies) {
      liveIds.add(e.uid);
      let grp = this.activeEnemies.get(e.uid);
      if (!grp) {
        grp = this.enemyPool.acquire();
        grp.visible = true;
        this.activeEnemies.set(e.uid, grp);
      }
      if (grp.userData.lastType !== e.def.id) {
        grp.userData.lastType = e.def.id;
        grp.userData.frontShield.visible = Boolean(e.def.hasFrontShield);
        grp.userData.wings.visible = e.def.id === "ENEMY-S03";
        const s = e.def.id === "ENEMY-S02" ? 1.45 : e.def.id === "ENEMY-S04" ? 0.94 : 1.08;
        grp.userData.meshPivot.scale.set(s, s, s);
      }
      grp.userData.bodyMat.color.set(e.slowTimer > 0 ? "#7CE0FF" : e.def.color);
      const hoverY = e.def.hoverHeight ? e.def.hoverHeight + Math.sin(elapsed * 8 + e.uid) * 0.16 : 0;
      grp.position.set(e.x, hoverY, e.z);

      const stride = Math.sin(elapsed * 12 + e.uid) * 0.45;
      grp.userData.legs[0].rotation.x = stride;
      grp.userData.legs[1].rotation.x = -stride;

      const dispHp = Math.max(1, Math.ceil(e.hp));
      if (grp.userData.lastHp !== dispHp) {
        grp.userData.lastHp = dispHp;
        grp.userData.hpSprite.material.map = getEnemyPowerTexture(dispHp);
        grp.userData.hpSprite.material.needsUpdate = true;
      }
    }

    for (const [uid, grp] of this.activeEnemies.entries()) {
      if (!liveIds.has(uid)) {
        this.enemyPool.release(grp);
        this.activeEnemies.delete(uid);
      }
    }

    if (!boss || !boss.alive) {
      this.bossRoot.visible = false;
      this.hazardStrip.visible = false;
      return;
    }

    this.bossRoot.visible = true;
    if (this.currentBossId !== boss.def.id) {
      this.currentBossId = boss.def.id;
      const accent = boss.def.accentHex || "#f97316";
      this.bossAccentMat.color.set(accent);
      this.bossAccentMat.emissive.set(accent);
      this.bossGlowMat.color.set(accent);
    }

    this.bossRoot.position.set(boss.x, 0, boss.z);
    this.bossBody.position.y = Math.abs(Math.sin(elapsed * 4.2)) * 0.18;
    this.bossShield.visible = Boolean(boss.shieldActive);

    const bossDispHp = Math.max(0, Math.ceil(boss.hp));
    if (this.lastBossHp !== bossDispHp) {
      this.lastBossHp = bossDispHp;
      drawBossPowerBadge(this.bossPowerBundle, bossDispHp);
    }

    if (boss.hazardState === "TelegraphHazard") {
      this.hazardStrip.visible = true;
      this.hazardStrip.position.x = boss.hazardLaneCenterX;
      this.hazardStrip.scale.x = (boss.hazardHalfWidth * 2) / 2.2;
      this.hazardTex.offset.y -= dt * 2.4;
      this.hazardMat.opacity = 0.65 + 0.3 * Math.sin(elapsed * 20);
      this.weaponArm.rotation.x = THREE.MathUtils.lerp(this.weaponArm.rotation.x, -1.75, Math.min(1, dt * 10));
    } else {
      this.hazardStrip.visible = false;
      this.weaponArm.rotation.x = THREE.MathUtils.lerp(
        this.weaponArm.rotation.x,
        Math.sin(elapsed * 3) * 0.12,
        Math.min(1, dt * 8)
      );
    }
  }
}
