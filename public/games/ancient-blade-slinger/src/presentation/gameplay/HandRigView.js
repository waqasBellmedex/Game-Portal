import * as THREE from "three";
import { createBladeMesh } from "./BladeMeshFactory.js";
import {
  getContactShadowTexture,
  getGlowHaloTexture,
  getMoltenLeatherTexture,
} from "../vfx/PaintedTextures.js";

/**
 * Low-foreground sculpted 3D warrior gloved throwing hand & molten bracer (`ASSET-CHAR-001`).
 */
export class HandRigView {
  constructor(scene) {
    this.root = new THREE.Group();
    this.root.position.set(0, -2.02, 2.55);
    scene.add(this.root);

    this.armPivot = new THREE.Group();
    this.armPivot.rotation.z = 0.08;
    this.root.add(this.armPivot);

    const moltenTex = getMoltenLeatherTexture();
    const leather = new THREE.MeshStandardMaterial({
      map: moltenTex,
      emissive: 0xff5a12,
      emissiveMap: moltenTex,
      emissiveIntensity: 0.25,
      roughness: 0.72,
    });
    this.leatherMat = leather;

    const gloveMat = new THREE.MeshStandardMaterial({
      color: 0x4b2e1e,
      roughness: 0.78,
    });
    const ironBracer = new THREE.MeshStandardMaterial({
      color: 0x7a8a9e,
      metalness: 0.76,
      roughness: 0.3,
    });
    const emberTrimMat = new THREE.MeshStandardMaterial({
      color: 0xf2b63d,
      emissive: 0xff6b1a,
      emissiveIntensity: 0.22,
      metalness: 0.82,
      roughness: 0.22,
    });
    this.emberTrimMat = emberTrimMat;

    // Forearm & Armored Bracer
    const forearm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.23, 0.31, 1.15, 10),
      leather
    );
    forearm.position.set(0.28, -0.58, 0.34);
    forearm.rotation.z = 0.26;
    forearm.rotation.x = -0.48;
    this.armPivot.add(forearm);

    const bracer = new THREE.Mesh(
      new THREE.CylinderGeometry(0.255, 0.295, 0.6, 10),
      ironBracer
    );
    bracer.position.copy(forearm.position);
    bracer.rotation.copy(forearm.rotation);
    this.armPivot.add(bracer);

    const cuff = new THREE.Mesh(
      new THREE.TorusGeometry(0.26, 0.038, 6, 14),
      emberTrimMat
    );
    cuff.position.set(0.18, -0.26, 0.12);
    cuff.rotation.x = Math.PI / 2 - 0.38;
    this.armPivot.add(cuff);

    // Sculpted Palm + 4 Wrapped Fingers + Thumb gripping hilt
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.26), gloveMat);
    palm.position.set(0.06, -0.02, -0.06);
    palm.rotation.z = 0.18;
    this.armPivot.add(palm);

    for (let f = 0; f < 4; f++) {
      const knuckle = new THREE.Mesh(
        new THREE.CapsuleGeometry
          ? new THREE.CapsuleGeometry(0.042, 0.14, 4, 6)
          : new THREE.CylinderGeometry(0.042, 0.038, 0.2, 6),
        gloveMat
      );
      knuckle.rotation.z = Math.PI / 2 + 0.12;
      knuckle.rotation.y = 0.25;
      knuckle.position.set(0.02, 0.1 - f * 0.075, -0.18);
      this.armPivot.add(knuckle);
    }
    const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.044, 0.22, 6), gloveMat);
    thumb.rotation.z = -0.65;
    thumb.rotation.x = -0.3;
    thumb.position.set(-0.08, 0.06, -0.14);
    this.armPivot.add(thumb);

    // Held Blade + Additive Ember Halo
    this.heldBladeSlot = new THREE.Group();
    this.heldBladeSlot.position.set(-0.02, 0.34, -0.18);
    this.heldBladeSlot.rotation.z = 0.06;
    this.armPivot.add(this.heldBladeSlot);

    this.emberHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getGlowHaloTexture("#ff6b1a"),
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
    );
    this.emberHalo.position.set(0, 0.3, 0);
    this.emberHalo.scale.set(1.35, 1.85, 1);
    this.emberHalo.visible = false;
    this.heldBladeSlot.add(this.emberHalo);

    // Subtle soft ground shadow under hand
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 0.85),
      new THREE.MeshBasicMaterial({
        map: getContactShadowTexture(),
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0.1, -0.82, -0.45);
    this.root.add(shadow);

    this.heldBladeMesh = null;
    this.currentBladeId = null;
    this.snapTimer = 0;
    this.drawAmount = 0;
    this.steerTilt = 0;
  }

  setEquippedBlade(bladeId) {
    if (this.currentBladeId === bladeId && this.heldBladeMesh) return;
    this.currentBladeId = bladeId;
    if (this.heldBladeMesh) {
      this.heldBladeSlot.remove(this.heldBladeMesh);
    }
    this.heldBladeMesh = createBladeMesh(bladeId);
    this.heldBladeMesh.scale.setScalar(1.12);
    this.heldBladeSlot.add(this.heldBladeMesh);
  }

  triggerThrowSnap() {
    this.snapTimer = 0.2;
    this.drawAmount = 0;
  }

  setAimState({ isAiming, steer = 0 }) {
    this.drawAmount = isAiming ? 1 : 0;
    this.steerTilt = steer;
  }

  setVisible(visible) {
    this.root.visible = visible;
  }

  update(dt, elapsed, { isEmberArmed, quiverRemaining }) {
    const showBlade = quiverRemaining > 0 && this.snapTimer <= 0.08;
    if (this.heldBladeMesh) {
      this.heldBladeMesh.visible = showBlade;
      const aura = this.heldBladeMesh.getObjectByName("emberAura");
      if (aura) {
        aura.visible = Boolean(isEmberArmed);
        if (isEmberArmed) {
          const pulse = 1 + 0.2 * Math.sin(elapsed * 18);
          aura.scale.set(pulse, pulse * 1.15, pulse);
        }
      }
    }
    this.emberHalo.visible = Boolean(isEmberArmed) && showBlade;
    if (this.emberHalo.visible) {
      const s = 1.3 + 0.25 * Math.sin(elapsed * 16);
      this.emberHalo.scale.set(s, s * 1.45, 1);
    }

    this.leatherMat.emissiveIntensity = isEmberArmed
      ? 0.95 + 0.35 * Math.sin(elapsed * 14)
      : 0.22;
    this.emberTrimMat.emissiveIntensity = isEmberArmed
      ? 1.5 + 0.5 * Math.sin(elapsed * 14)
      : 0.2;

    if (this.snapTimer > 0) {
      this.snapTimer = Math.max(0, this.snapTimer - dt);
      const p = this.snapTimer / 0.2;
      this.armPivot.position.set(0, Math.sin(p * Math.PI) * 0.42, -Math.sin(p * Math.PI) * 0.45);
      this.armPivot.rotation.set(0.45 * Math.sin(p * Math.PI), 0, 0.08);
      return;
    }

    const breath = Math.sin(elapsed * 2.6) * 0.032;
    const targetY = this.drawAmount ? -0.34 : breath;
    const targetZ = this.drawAmount ? 0.35 : 0;
    const targetRotZ = 0.08 + (this.drawAmount ? -this.steerTilt * 0.35 : 0);

    this.armPivot.position.y = THREE.MathUtils.lerp(this.armPivot.position.y, targetY, Math.min(1, dt * 16));
    this.armPivot.position.z = THREE.MathUtils.lerp(this.armPivot.position.z, targetZ, Math.min(1, dt * 16));
    this.armPivot.rotation.x = THREE.MathUtils.lerp(
      this.armPivot.rotation.x,
      this.drawAmount ? -0.25 : 0,
      Math.min(1, dt * 16)
    );
    this.armPivot.rotation.z = THREE.MathUtils.lerp(this.armPivot.rotation.z, targetRotZ, Math.min(1, dt * 16));
  }
}
