import * as THREE from "three";

/**
 * Dotted chalk-gold Bézier trajectory preview (`ASSET-VFX-002`) turning Parry Crimson when dangerous.
 */
export class TrajectoryPreview {
  constructor(scene, count = 10) {
    this.group = new THREE.Group();
    scene.add(this.group);

    this.normalMat = new THREE.MeshBasicMaterial({
      color: 0xf2b63d,
      transparent: true,
      opacity: 0.9,
    });
    this.dangerMat = new THREE.MeshBasicMaterial({
      color: 0xe63946,
      transparent: true,
      opacity: 0.95,
    });

    this.pips = [];
    const geo = new THREE.SphereGeometry(0.085, 8, 8);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, this.normalMat);
      const scale = 1.0 - (i / count) * 0.32;
      m.scale.setScalar(scale);
      m.visible = false;
      this.group.add(m);
      this.pips.push(m);
    }
  }

  hide() {
    this.group.visible = false;
    for (const p of this.pips) p.visible = false;
  }

  show(points, crossesParry = false) {
    this.group.visible = true;
    const mat = crossesParry ? this.dangerMat : this.normalMat;
    for (let i = 0; i < this.pips.length; i++) {
      const pip = this.pips[i];
      if (i < points.length) {
        pip.visible = true;
        pip.material = mat;
        pip.position.set(points[i].x, points[i].y, 0.15);
      } else {
        pip.visible = false;
      }
    }
  }
}
