import * as THREE from "three";
import { ObjectPool } from "../vfx/ObjectPool.js";
import { formatGateLabel } from "../../core/simulation/SquadAndGate.mjs";
import {
  getBarrelLabelTexture,
  getContactShadowTexture,
  getGateLabelTexture,
  getGlowSpriteTex,
} from "../vfx/BridgeTextures.js";

/**
 * Pooled Holographic Math Gates & Armored Weapon Chests (`Split-Lane` single or dual support).
 */
export class GateAndBarrelView {
  constructor(scene) {
    this.scene = scene;
    this.activePairs = new Map();
    this.activeBarrels = new Map();

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.78, roughness: 0.28 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.85, roughness: 0.25 });
    const postGeo = new THREE.CylinderGeometry(0.11, 0.14, 2.35, 8);
    const capGeo = new THREE.OctahedronGeometry(0.18, 0);
    const headerGeo = new THREE.BoxGeometry(2.75, 0.22, 0.26);
    const paneGeo = new THREE.PlaneGeometry(2.38, 1.95);
    const shadowTex = getContactShadowTexture();

    const makeGateSide = () => {
      const g = new THREE.Group();
      const emitterMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const glowBarMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });

      for (const sx of [-1.25, 1.25]) {
        const post = new THREE.Mesh(postGeo, frameMat);
        post.position.set(sx, 1.18, 0);
        g.add(post);

        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.2, 8), trimMat);
        base.position.set(sx, 0.1, 0);
        g.add(base);

        const cap = new THREE.Mesh(capGeo, emitterMat);
        cap.position.set(sx, 2.48, 0);
        g.add(cap);
      }

      const header = new THREE.Mesh(headerGeo, frameMat);
      header.position.set(0, 2.34, 0);
      g.add(header);

      const bottomLaser = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.08, 0.12), glowBarMat);
      bottomLaser.position.set(0, 0.06, 0);
      g.add(bottomLaser);

      const paneMat = new THREE.MeshBasicMaterial({
        map: getGateLabelTexture("+1", true),
        transparent: true,
        side: THREE.DoubleSide,
      });
      const pane = new THREE.Mesh(paneGeo, paneMat);
      pane.position.set(0, 1.24, 0);
      pane.rotation.y = Math.PI;
      g.add(pane);

      // Shoot-to-Charge progress meter above gate header
      const chargeBg = new THREE.Mesh(
        new THREE.PlaneGeometry(1.75, 0.15),
        new THREE.MeshBasicMaterial({ color: 0x090d16, side: THREE.DoubleSide })
      );
      chargeBg.position.set(0, 2.7, -0.02);
      g.add(chargeBg);

      const chargeFillMat = new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide });
      const chargeFill = new THREE.Mesh(new THREE.PlaneGeometry(1.68, 0.09), chargeFillMat);
      chargeFill.position.set(0, 2.7, -0.04);
      g.add(chargeFill);

      g.userData = { pane, paneMat, emitterMat, glowBarMat, chargeFill, lastKey: "" };
      return g;
    };

    this.pairPool = new ObjectPool(
      () => {
        const container = new THREE.Group();
        const left = makeGateSide();
        const right = makeGateSide();
        container.add(left, right);
        container.visible = false;
        container.userData = { left, right };
        this.scene.add(container);
        return container;
      },
      12,
      (grp) => {
        grp.visible = false;
      }
    );

    // Armored Military Weapon Chests
    const chestHullGeo = new THREE.BoxGeometry(1.36, 0.84, 0.92);
    const chestLidGeo = new THREE.CylinderGeometry(0.45, 0.45, 1.32, 8, 1, false, 0, Math.PI);
    const bandGeo = new THREE.BoxGeometry(0.14, 0.9, 0.98);
    const labelGeo = new THREE.PlaneGeometry(1.32, 0.62);
    const hpBgGeo = new THREE.PlaneGeometry(1.34, 0.18);

    this.barrelPool = new ObjectPool(
      () => {
        const grp = new THREE.Group();

        const shadow = new THREE.Mesh(
          new THREE.PlaneGeometry(1.9, 1.45),
          new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
        );
        shadow.rotation.x = -Math.PI / 2;
        shadow.position.y = 0.02;
        grp.add(shadow);

        const hullMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.34 });
        const accentMat = new THREE.MeshStandardMaterial({
          color: 0x2d8cff,
          emissive: 0x1d4ed8,
          emissiveIntensity: 0.45,
          metalness: 0.55,
          roughness: 0.35,
        });

        const meshPivot = new THREE.Group();
        const hull = new THREE.Mesh(chestHullGeo, hullMat);
        hull.position.y = 0.44;
        meshPivot.add(hull);

        const lid = new THREE.Mesh(chestLidGeo, accentMat);
        lid.rotation.z = Math.PI * 0.5;
        lid.position.y = 0.84;
        meshPivot.add(lid);

        for (const bx of [-0.46, 0.46]) {
          const band = new THREE.Mesh(bandGeo, accentMat);
          band.position.set(bx, 0.46, 0);
          meshPivot.add(band);
        }
        grp.add(meshPivot);

        const halo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: getGlowSpriteTex("#2D8CFF"),
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.42,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        halo.position.y = 0.65;
        halo.scale.set(2.3, 1.8, 1);
        grp.add(halo);

        const labelMat = new THREE.MeshBasicMaterial({
          map: getBarrelLabelTexture("+SQUAD", "#2D8CFF"),
          transparent: true,
        });
        const label = new THREE.Mesh(labelGeo, labelMat);
        label.position.set(0, 1.48, -0.15);
        label.rotation.y = Math.PI;
        grp.add(label);

        const hpBg = new THREE.Mesh(
          hpBgGeo,
          new THREE.MeshBasicMaterial({ color: 0x090d16, side: THREE.DoubleSide })
        );
        hpBg.position.set(0, 1.92, -0.15);
        grp.add(hpBg);

        const hpFillMat = new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide });
        const hpFill = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 0.11), hpFillMat);
        hpFill.position.set(0, 1.92, -0.17);
        grp.add(hpFill);

        grp.visible = false;
        grp.userData = { meshPivot, accentMat, halo, labelMat, hpFill, lastId: "" };
        this.scene.add(grp);
        return grp;
      },
      8,
      (grp) => {
        grp.visible = false;
      }
    );
  }

  _updateGateSide(mesh, gateState) {
    if (!gateState) {
      mesh.visible = false;
      return;
    }
    mesh.visible = true;
    mesh.position.x = gateState.centerX;
    const label = formatGateLabel(gateState);
    const key = `${label}_${gateState.isPositive}`;
    if (mesh.userData.lastKey !== key) {
      mesh.userData.lastKey = key;
      mesh.userData.paneMat.map = getGateLabelTexture(label, gateState.isPositive);
      mesh.userData.paneMat.needsUpdate = true;
      const col = gateState.isPositive ? 0x38bdf8 : 0xf43f5e;
      mesh.userData.emitterMat.color.setHex(col);
      mesh.userData.glowBarMat.color.setHex(col);
    }
    const chargeFrac = Math.max(0.06, Math.min(1, (gateState.chargeBuffer || 0) / 30));
    mesh.userData.chargeFill.scale.x = chargeFrac;
  }

  pulseGate(pairId, side) {
    const grp = this.activePairs.get(pairId);
    if (!grp) return;
    const mesh = side === "left" || !grp.userData.right.visible ? grp.userData.left : grp.userData.right;
    if (mesh) mesh.scale.set(1.06, 1.09, 1.06);
  }

  clearAll() {
    this.activePairs.clear();
    this.activeBarrels.clear();
    this.pairPool.releaseAll();
    this.barrelPool.releaseAll();
  }

  sync(dt, gatePairs, barrels) {
    const livePairIds = new Set();
    for (const pair of gatePairs) {
      livePairIds.add(pair.pairId);
      let grp = this.activePairs.get(pair.pairId);
      if (!grp) {
        grp = this.pairPool.acquire();
        grp.visible = true;
        this.activePairs.set(pair.pairId, grp);
      }
      grp.position.z = pair.z;
      this._updateGateSide(grp.userData.left, pair.left);
      this._updateGateSide(grp.userData.right, pair.right);

      const sL = THREE.MathUtils.lerp(grp.userData.left.scale.y, 1, Math.min(1, dt * 16));
      grp.userData.left.scale.set(sL, sL, sL);
      const sR = THREE.MathUtils.lerp(grp.userData.right.scale.y, 1, Math.min(1, dt * 16));
      grp.userData.right.scale.set(sR, sR, sR);
    }
    for (const [id, grp] of this.activePairs.entries()) {
      if (!livePairIds.has(id)) {
        this.pairPool.release(grp);
        this.activePairs.delete(id);
      }
    }

    const liveBarrelIds = new Set();
    for (const b of barrels) {
      liveBarrelIds.add(b.uid);
      let grp = this.activeBarrels.get(b.uid);
      if (!grp) {
        grp = this.barrelPool.acquire();
        grp.visible = true;
        this.activeBarrels.set(b.uid, grp);
      }
      if (grp.userData.lastId !== b.def.id) {
        grp.userData.lastId = b.def.id;
        grp.userData.accentMat.color.set(b.def.color);
        grp.userData.accentMat.emissive.set(b.def.color);
        grp.userData.halo.material.color.set(b.def.color);
        grp.userData.labelMat.map = getBarrelLabelTexture(b.def.label, b.def.color);
        grp.userData.labelMat.needsUpdate = true;
      }
      grp.position.set(b.x, 0, b.z);
      grp.userData.meshPivot.rotation.y = Math.sin(performance.now() * 0.002 + b.uid) * 0.25;
      grp.userData.hpFill.scale.x = Math.max(0.05, b.hp / b.maxHp);
    }
    for (const [uid, grp] of this.activeBarrels.entries()) {
      if (!liveBarrelIds.has(uid)) {
        this.barrelPool.release(grp);
        this.activeBarrels.delete(uid);
      }
    }
  }
}
