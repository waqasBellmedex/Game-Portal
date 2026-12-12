import * as THREE from "three";
import { ObjectPool } from "../vfx/ObjectPool.js";

/**
 * Pre-warmed Plasma Laser Bolts (`120`) + Faceted Shatter Sparks & Shockwave VFX (`24`).
 */
export class BulletAndVfxPool {
  constructor(scene) {
    this.scene = scene;
    this.activeBullets = new Map();

    const coreGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.78, 6);
    coreGeo.rotateX(Math.PI * 0.5);
    const glowGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.92, 6);
    glowGeo.rotateX(Math.PI * 0.5);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    this.bulletPool = new ObjectPool(
      () => {
        const grp = new THREE.Group();
        const glowMat = new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.65,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const core = new THREE.Mesh(coreGeo, coreMat);
        const glow = new THREE.Mesh(glowGeo, glowMat);
        grp.add(glow, core);
        grp.visible = false;
        grp.userData = { glowMat };
        this.scene.add(grp);
        return grp;
      },
      120,
      (grp) => {
        grp.visible = false;
      }
    );

    const chunkGeo = new THREE.OctahedronGeometry(0.14, 0);
    this.burstPool = new ObjectPool(
      () => {
        const grp = new THREE.Group();
        grp.visible = false;
        const mat = new THREE.MeshBasicMaterial({ color: 0xffc83d });
        const pieces = [];
        for (let i = 0; i < 8; i++) {
          const c = new THREE.Mesh(chunkGeo, mat);
          c.userData.vel = new THREE.Vector3();
          grp.add(c);
          pieces.push(c);
        }
        grp.userData = { pieces, mat, timer: 0, maxLife: 0.45 };
        this.scene.add(grp);
        return grp;
      },
      24,
      (grp) => {
        grp.visible = false;
        grp.userData.timer = 0;
      }
    );

    const ringGeo = new THREE.RingGeometry(0.28, 0.52, 24);
    this.shockPool = new ObjectPool(
      () => {
        const mat = new THREE.MeshBasicMaterial({
          color: 0xf97316,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const m = new THREE.Mesh(ringGeo, mat);
        m.rotation.x = -Math.PI / 2;
        m.visible = false;
        m.userData = { timer: 0, maxLife: 0.4 };
        this.scene.add(m);
        return m;
      },
      8,
      (m) => {
        m.visible = false;
        m.scale.setScalar(1);
      }
    );
  }

  spawnBurst(x, y, z, colorHex = "#ffc83d", scale = 1.0) {
    const grp = this.burstPool.acquire();
    grp.position.set(x, y, z);
    grp.visible = true;
    grp.userData.timer = grp.userData.maxLife;
    grp.userData.mat.color.set(colorHex);
    for (const p of grp.userData.pieces) {
      p.position.set(0, 0, 0);
      p.scale.setScalar(scale);
      const a = Math.random() * Math.PI * 2;
      const spd = (2.5 + Math.random() * 4.5) * scale;
      p.userData.vel.set(Math.cos(a) * spd, 2.5 + Math.random() * 4.2, Math.sin(a) * spd);
    }
  }

  spawnShockwave(x, z, colorHex = "#f97316") {
    const r = this.shockPool.acquire();
    r.position.set(x, 0.16, z);
    r.material.color.set(colorHex);
    r.material.opacity = 0.92;
    r.scale.setScalar(0.5);
    r.userData.timer = r.userData.maxLife;
    r.visible = true;
  }

  clearAll() {
    for (const m of this.activeBullets.values()) this.bulletPool.release(m);
    this.activeBullets.clear();
    this.burstPool.releaseAll();
    this.shockPool.releaseAll();
  }

  syncBullets(projectiles) {
    const aliveIds = new Set();
    for (const p of projectiles) {
      aliveIds.add(p.uid);
      let m = this.activeBullets.get(p.uid);
      if (!m) {
        m = this.bulletPool.acquire();
        m.userData.glowMat.color.set(p.color || "#38bdf8");
        m.visible = true;
        this.activeBullets.set(p.uid, m);
      }
      m.position.set(p.x, 0.62, p.z);
    }

    for (const [uid, m] of this.activeBullets.entries()) {
      if (!aliveIds.has(uid)) {
        this.bulletPool.release(m);
        this.activeBullets.delete(uid);
      }
    }
  }

  update(dt) {
    for (const b of Array.from(this.burstPool.active)) {
      b.userData.timer -= dt;
      if (b.userData.timer <= 0) {
        this.burstPool.release(b);
        continue;
      }
      const p = b.userData.timer / b.userData.maxLife;
      for (const c of b.userData.pieces) {
        c.userData.vel.y -= 13 * dt;
        c.position.addScaledVector(c.userData.vel, dt);
        c.rotation.x += dt * 8;
        c.rotation.y += dt * 10;
        c.scale.setScalar(Math.max(0.05, p));
      }
    }

    for (const r of Array.from(this.shockPool.active)) {
      r.userData.timer -= dt;
      if (r.userData.timer <= 0) {
        this.shockPool.release(r);
        continue;
      }
      const p = 1 - r.userData.timer / r.userData.maxLife;
      r.scale.setScalar(0.5 + p * 5.2);
      r.material.opacity = 0.92 * (1 - p);
    }
  }
}
