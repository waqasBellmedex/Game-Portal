import * as THREE from "three";
import { createBladeMesh } from "./BladeMeshFactory.js";

/**
 * Low-foreground 3D warrior gloved throwing hand & bracer (`ASSET-CHAR-001`).
 */
export class HandRigView {
  constructor(scene) {
    this.root = new THREE.Group();
    this.root.position.set(0, -2.05, 2.5);
    scene.add(this.root);

    this.armPivot = new THREE.Group();
    this.root.add(this.armPivot);

    const leather = new THREE.MeshStandardMaterial({ color: 0x4b2e1e, roughness: 0.78 });
    const ironBracer = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.72,
      roughness: 0.35,
    });
    const emberTrimMat = new THREE.MeshStandardMaterial({
      color: 0xf2b63d,
      emissive: 0xff6b1a,
      emissiveIntensity: 0.15,
      metalness: 0.8,
      roughness: 0.25,
    });
    this.emberTrimMat = emberTrimMat;

    const forearm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.3, 1.05, 8),
      leather
    );
    forearm.position.set(0.25, -0.55, 0.3);
    forearm.rotation.z = 0.24;
    forearm.rotation.x = -0.45;
    this.armPivot.add(forearm);

    const bracer = new THREE.Mesh(
      new THREE.CylinderGeometry(0.265, 0.29, 0.56, 8),
      ironBracer
    );
    bracer.position.copy(forearm.position);
    bracer.rotation.copy(forearm.rotation);
    this.armPivot.add(bracer);

    const cuff = new THREE.Mesh(
      new THREE.TorusGeometry(0.26, 0.035, 6, 12),
      emberTrimMat
    );
    cuff.position.set(0.18, -0.25, 0.1);
    cuff.rotation.x = Math.PI / 2 - 0.35;
    this.armPivot.add(cuff);

    const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), leather);
    fist.position.set(0.06, 0.02, -0.08);
    this.armPivot.add(fist);

    this.heldBladeSlot = new THREE.Group();
    this.heldBladeSlot.position.set(0, 0.32, -0.2);
    this.armPivot.add(this.heldBladeSlot);

    this.heldBladeMesh = null;
    this.currentBladeId = null;

    this.snapTimer = 0;
    this.drawAmount = 0;
    this.steerTilt = 0;
    this.isEmber = false;
  }

  setEquippedBlade(bladeId) {
    if (this.currentBladeId === bladeId && this.heldBladeMesh) return;
    this.currentBladeId = bladeId;
    if (this.heldBladeMesh) {
      this.heldBladeSlot.remove(this.heldBladeMesh);
    }
    this.heldBladeMesh = createBladeMesh(bladeId);
    this.heldBladeMesh.scale.setScalar(1.08);
    this.heldBladeSlot.add(this.heldBladeMesh);
  }

  triggerThrowSnap() {
    this.snapTimer = 0.20;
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
    this.isEmber = isEmberArmed;
    if (this.heldBladeMesh) {
      this.heldBladeMesh.visible = quiverRemaining > 0 && this.snapTimer <= 0.08;
      const aura = this.heldBladeMesh.getObjectByName("emberAura");
      if (aura) {
        aura.visible = Boolean(isEmberArmed);
        if (isEmberArmed) {
          const pulse = 1 + 0.18 * Math.sin(elapsed * 18);
          aura.scale.set(pulse, pulse, pulse);
        }
      }
    }

    this.emberTrimMat.emissiveIntensity = isEmberArmed
      ? 1.4 + 0.5 * Math.sin(elapsed * 14)
      : 0.18;

    if (this.snapTimer > 0) {
      this.snapTimer = Math.max(0, this.snapTimer - dt);
      const p = this.snapTimer / 0.2;
      this.armPivot.position.set(0, Math.sin(p * Math.PI) * 0.42, -Math.sin(p * Math.PI) * 0.45);
      this.armPivot.rotation.set(0.45 * Math.sin(p * Math.PI), 0, 0);
      return;
    }

    const breath = Math.sin(elapsed * 2.6) * 0.035;
    const targetY = this.drawAmount ? -0.34 : breath;
    const targetZ = this.drawAmount ? 0.35 : 0;
    const targetRotZ = this.drawAmount ? -this.steerTilt * 0.35 : 0;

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
