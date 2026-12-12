import * as THREE from "three";
import { ObjectPool } from "./ObjectPool.js";

/**
 * Pooled VFX system: wood splinters, steel/parry sparks, gem bursts, shockwave rings (`DOC-009`).
 */
export class ShatterAndVfx {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);

    const splinterGeo = new THREE.BoxGeometry(0.08, 0.24, 0.06);
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8d5b34, roughness: 0.8 });
    const sparkGeo = new THREE.OctahedronGeometry(0.075, 0);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xff9e1a });
    const gemMat = new THREE.MeshBasicMaterial({ color: 0xf2b63d });

    this.burstPool = new ObjectPool(
      () => {
        const container = new THREE.Group();
        container.visible = false;
        const shards = [];
        for (let i = 0; i < 8; i++) {
          const m = new THREE.Mesh(splinterGeo, woodMat);
          m.userData.vel = new THREE.Vector3();
          m.userData.rotVel = new THREE.Vector3();
          container.add(m);
          shards.push(m);
        }
        container.userData = { shards, timer: 0, maxLife: 0.55 };
        this.group.add(container);
        return container;
      },
      10,
      (item) => {
        item.visible = false;
        item.userData.timer = 0;
      }
    );

    const ringGeo = new THREE.RingGeometry(0.18, 0.34, 24);
    this.ringPool = new ObjectPool(
      () => {
        const mat = new THREE.MeshBasicMaterial({
          color: 0xff6b1a,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.9,
        });
        const mesh = new THREE.Mesh(ringGeo, mat);
        mesh.visible = false;
        mesh.userData = { timer: 0, maxLife: 0.38 };
        this.group.add(mesh);
        return mesh;
      },
      6,
      (item) => {
        item.visible = false;
        item.scale.setScalar(1);
        item.userData.timer = 0;
      }
    );

    this.ricochetPool = new ObjectPool(
      () => {
        const grp = new THREE.Group();
        const mesh = new THREE.Mesh(
          new THREE.ConeGeometry(0.1, 0.52, 4),
          new THREE.MeshStandardMaterial({ color: 0xd0dce8, metalness: 0.78, roughness: 0.25 })
        );
        mesh.scale.set(1, 1, 0.3);
        grp.add(mesh);
        grp.visible = false;
        grp.userData = { vel: new THREE.Vector3(), spin: 0, timer: 0 };
        this.group.add(grp);
        return grp;
      },
      6,
      (item) => {
        item.visible = false;
        item.userData.timer = 0;
      }
    );

    this.splinterGeo = splinterGeo;
    this.sparkGeo = sparkGeo;
    this.woodMat = woodMat;
    this.sparkMat = sparkMat;
    this.gemMat = gemMat;
  }

  _spawnBurst(x, y, z, geo, mat, speedScale = 1.0) {
    const b = this.burstPool.acquire();
    b.position.set(x, y, z);
    b.visible = true;
    b.userData.timer = b.userData.maxLife;
    for (const s of b.userData.shards) {
      s.geometry = geo;
      s.material = mat;
      s.position.set(0, 0, 0);
      s.scale.setScalar(1);
      const ang = Math.random() * Math.PI * 2;
      const spd = (2.2 + Math.random() * 3.4) * speedScale;
      s.userData.vel.set(Math.cos(ang) * spd, Math.sin(ang) * spd + 1.2, (Math.random() - 0.5) * 2.5);
      s.userData.rotVel.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
    }
  }

  spawnWoodSplinters(x, y) {
    this._spawnBurst(x, y, 0.22, this.splinterGeo, this.woodMat, 1.0);
  }

  spawnSparks(x, y) {
    this._spawnBurst(x, y, 0.28, this.sparkGeo, this.sparkMat, 1.4);
  }

  spawnGemBurst(x, y) {
    this._spawnBurst(x, y, 0.28, this.sparkGeo, this.gemMat, 1.25);
  }

  spawnEmberShockwave(x, y) {
    const ring = this.ringPool.acquire();
    ring.position.set(x, y, 0.3);
    ring.visible = true;
    ring.scale.setScalar(0.6);
    ring.userData.timer = ring.userData.maxLife;
    ring.material.opacity = 0.95;
    this.spawnSparks(x, y);
  }

  spawnRicochetBlade(x, y, dirSign = 1) {
    const r = this.ricochetPool.acquire();
    r.position.set(x, y, 0.35);
    r.visible = true;
    r.userData.timer = 0.85;
    r.userData.vel.set((dirSign || (Math.random() > 0.5 ? 1 : -1)) * (4.2 + Math.random() * 2.2), -2.4, 2.5);
    r.userData.spin = (Math.random() > 0.5 ? 1 : -1) * 18;
  }

  clearAll() {
    this.burstPool.releaseAll();
    this.ringPool.releaseAll();
    this.ricochetPool.releaseAll();
  }

  update(dt) {
    for (const b of Array.from(this.burstPool.active)) {
      b.userData.timer -= dt;
      if (b.userData.timer <= 0) {
        this.burstPool.release(b);
        continue;
      }
      const p = b.userData.timer / b.userData.maxLife;
      for (const s of b.userData.shards) {
        s.userData.vel.y -= 11.0 * dt;
        s.position.addScaledVector(s.userData.vel, dt);
        s.rotation.x += s.userData.rotVel.x * dt;
        s.rotation.y += s.userData.rotVel.y * dt;
        s.scale.setScalar(Math.max(0.05, p));
      }
    }

    for (const ring of Array.from(this.ringPool.active)) {
      ring.userData.timer -= dt;
      if (ring.userData.timer <= 0) {
        this.ringPool.release(ring);
        continue;
      }
      const p = 1 - ring.userData.timer / ring.userData.maxLife;
      ring.scale.setScalar(0.6 + p * 4.5);
      ring.material.opacity = 0.95 * (1 - p);
    }

    for (const r of Array.from(this.ricochetPool.active)) {
      r.userData.timer -= dt;
      if (r.userData.timer <= 0) {
        this.ricochetPool.release(r);
        continue;
      }
      r.userData.vel.y -= 12 * dt;
      r.position.addScaledVector(r.userData.vel, dt);
      r.rotation.z += r.userData.spin * dt;
    }
  }
}
