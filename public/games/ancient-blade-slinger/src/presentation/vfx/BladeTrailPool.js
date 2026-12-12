import * as THREE from "three";
import { ObjectPool } from "./ObjectPool.js";

const TRAIL_POINTS = 10;

/**
 * Pooled tapered luminous ribbon trails (`ASSET-VFX-001`, `ASSET-VFX-003`) with zero per-frame allocations.
 */
export class BladeTrailPool {
  constructor(scene) {
    this.scene = scene;
    this.activeByUid = new Map();
    this.fading = new Set();

    this.pool = new ObjectPool(
      () => {
        const vertCount = TRAIL_POINTS * 2;
        const positions = new Float32Array(vertCount * 3);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        const indices = [];
        for (let i = 0; i < TRAIL_POINTS - 1; i++) {
          const a = i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          indices.push(a, b, c, b, d, c);
        }
        geo.setIndex(indices);

        const mat = new THREE.MeshBasicMaterial({
          color: 0xf2b63d,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false;
        mesh.visible = false;
        this.scene.add(mesh);

        const pts = [];
        for (let i = 0; i < TRAIL_POINTS; i++) pts.push({ x: 0, y: 0 });

        return {
          mesh,
          geo,
          mat,
          positions,
          pts,
          initialized: false,
          fadeTimer: 0,
        };
      },
      15,
      (item) => {
        item.mesh.visible = false;
        item.initialized = false;
        item.fadeTimer = 0;
        item.mat.opacity = 0.72;
      }
    );
  }

  startTrail(uid, x, y, colorCss = "#D9E2EC", isEmber = false) {
    const t = this.pool.acquire();
    t.mat.color.set(isEmber ? "#ff6b1a" : colorCss || "#D9E2EC");
    t.mat.opacity = isEmber ? 0.92 : 0.72;
    t.fadeTimer = 0;
    t.initialized = true;
    for (let i = 0; i < TRAIL_POINTS; i++) {
      t.pts[i].x = x;
      t.pts[i].y = y;
    }
    this._rebuildGeometry(t, isEmber ? 0.16 : 0.11);
    t.mesh.visible = true;
    this.activeByUid.set(uid, { trail: t, isEmber });
  }

  updatePoint(uid, x, y) {
    const entry = this.activeByUid.get(uid);
    if (!entry) return;
    const t = entry.trail;
    for (let i = TRAIL_POINTS - 1; i > 0; i--) {
      t.pts[i].x = t.pts[i - 1].x;
      t.pts[i].y = t.pts[i - 1].y;
    }
    t.pts[0].x = x;
    t.pts[0].y = y;
    this._rebuildGeometry(t, entry.isEmber ? 0.16 : 0.11);
  }

  endTrail(uid) {
    const entry = this.activeByUid.get(uid);
    if (!entry) return;
    this.activeByUid.delete(uid);
    entry.trail.fadeTimer = 0.18;
    this.fading.add(entry.trail);
  }

  clearAll() {
    this.activeByUid.clear();
    this.fading.clear();
    this.pool.releaseAll();
  }

  update(dt) {
    for (const t of Array.from(this.fading)) {
      t.fadeTimer -= dt;
      if (t.fadeTimer <= 0) {
        this.fading.delete(t);
        this.pool.release(t);
      } else {
        t.mat.opacity = (t.fadeTimer / 0.18) * 0.72;
      }
    }
  }

  _rebuildGeometry(t, maxHalfWidth) {
    const pos = t.positions;
    for (let i = 0; i < TRAIL_POINTS; i++) {
      const p = t.pts[i];
      const next = t.pts[Math.min(TRAIL_POINTS - 1, i + 1)];
      const prev = t.pts[Math.max(0, i - 1)];
      let dx = prev.x - next.x;
      let dy = prev.y - next.y;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;
      const nx = -dy;
      const ny = dx;
      const width = maxHalfWidth * (1 - i / (TRAIL_POINTS - 1));

      const base = i * 6;
      pos[base] = p.x + nx * width;
      pos[base + 1] = p.y + ny * width;
      pos[base + 2] = 0.08;

      pos[base + 3] = p.x - nx * width;
      pos[base + 4] = p.y - ny * width;
      pos[base + 5] = 0.08;
    }
    t.geo.attributes.position.needsUpdate = true;
  }
}
