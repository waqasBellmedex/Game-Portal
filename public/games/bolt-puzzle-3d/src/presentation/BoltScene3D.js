import * as THREE from '/vendor/three-0.159/three.module.min.js';

const BOLT_COLORS = {
  red: 0xe11d48,
  blue: 0x2563eb,
  gold: 0xf59e0b,
  emerald: 0x10b981,
};

const PLATE_TINTS = {
  frost: 0xe2e8f0,
  cyan: 0x38bdf8,
  rose: 0xfb7185,
  amber: 0xfbbf24,
  violet: 0xc084fc,
};

const FACE_TRANSFORMS = {
  front: { pos: [0, 0, 1.0], rot: [0, 0, 0] },
  back: { pos: [0, 0, -1.0], rot: [0, Math.PI, 0] },
  right: { pos: [1.0, 0, 0], rot: [0, Math.PI / 2, 0] },
  left: { pos: [-1.0, 0, 0], rot: [0, -Math.PI / 2, 0] },
  top: { pos: [0, 1.0, 0], rot: [-Math.PI / 2, 0, 0] },
  bottom: { pos: [0, -1.0, 0], rot: [Math.PI / 2, 0, 0] },
};

function createCapsulePlateGeo(length, halfWidth) {
  const halfLen = length / 2;
  const shape = new THREE.Shape();
  shape.absarc(-halfLen, 0, halfWidth, Math.PI / 2, (Math.PI * 3) / 2, false);
  shape.lineTo(halfLen, -halfWidth);
  shape.absarc(halfLen, 0, halfWidth, -Math.PI / 2, Math.PI / 2, false);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.065,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

/**
 * Generates a bright studio softbox PMREM environment texture so PBR metal & glass gleam.
 */
function createStudioEnv(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0f172a);

  const panelGeo = new THREE.PlaneGeometry(8, 8);
  const topLight = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
  topLight.position.set(0, 6, 0);
  topLight.rotation.x = Math.PI / 2;

  const sideCyan = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0x7dd3fc, side: THREE.DoubleSide }));
  sideCyan.position.set(-6, 1, 3);
  sideCyan.lookAt(0, 0, 0);

  const sideWarm = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0xfde68a, side: THREE.DoubleSide }));
  sideWarm.position.set(6, 2, 3);
  sideWarm.lookAt(0, 0, 0);

  envScene.add(topLight, sideCyan, sideWarm);
  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

/**
 * Three.js PBR 360° 3D Cube presentation for Bolt & Nut Unscrew 3D.
 */
export class BoltScene3D {
  /**
   * @param {HTMLElement} container
   * @param {import('../core/BoltPuzzleEngine.js').BoltPuzzleEngine} engine
   * @param {{ audio: import('./AudioEngine.js').AudioEngine, onTapBolt: (id: number) => void }} hooks
   */
  constructor(container, engine, hooks) {
    this.container = container;
    this.engine = engine;
    this.hooks = hooks;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
    this.camera.position.set(0, 0.1, 6.1);
    this.camera.lookAt(0, 0, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    container.appendChild(this.renderer.domElement);

    this.scene.environment = createStudioEnv(this.renderer);
    this._setupLights();

    this.cubeRoot = new THREE.Group();
    this.cubeRoot.rotation.set(0.36, -0.52, 0);
    this.scene.add(this.cubeRoot);

    this.faceGroups = {};
    this.plateMeshes = new Map();
    this.boltGroups = new Map();
    this.iceGroups = new Map();
    this.flyingBolts = [];
    this.fallingPlates = [];
    this.iceShards = [];
    this.shakeTargets = new Map();

    this.raycaster = new THREE.Raycaster();
    this.activePointerId = null;
    this.pointerDownPos = null;
    this.lastPos = null;
    this.isDragging = false;
    this.rotVel = { x: 0, y: 0 };

    this.rebuildBoard();
    this._bindEvents();
    this.resize();
    this._lastTs = performance.now();
    this._loop(this._lastTs);
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x0f172a, 0.9);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(4, 6, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x38bdf8, 0.85);
    rim.position.set(-5, -2, 4);
    this.scene.add(rim);
  }

  rebuildBoard() {
    while (this.cubeRoot.children.length > 0) {
      this.cubeRoot.remove(this.cubeRoot.children.pop());
    }
    this.faceGroups = {};
    this.plateMeshes.clear();
    this.boltGroups.clear();
    this.iceGroups.clear();
    this.flyingBolts = [];
    this.fallingPlates = [];
    this.iceShards = [];
    this.shakeTargets.clear();

    // Central brushed dark-steel mechanical cube core
    const coreGeo = new THREE.BoxGeometry(1.94, 1.94, 1.94);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.38,
      metalness: 0.72,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.receiveShadow = true;
    this.cubeRoot.add(coreMesh);

    // Subtle glowing edge wireframe around cube core
    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.96, 1.96, 1.96));
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.45 });
    this.cubeRoot.add(new THREE.LineSegments(edges, edgeMat));

    // Create 6 face anchor groups
    for (const [face, tf] of Object.entries(FACE_TRANSFORMS)) {
      const fg = new THREE.Group();
      fg.position.set(...tf.pos);
      fg.rotation.set(...tf.rot);
      this.cubeRoot.add(fg);
      this.faceGroups[face] = fg;
    }

    // Plates
    for (const p of this.engine.plates) {
      const fg = this.faceGroups[p.face];
      if (!fg) continue;
      const dx = p.u2 - p.u1;
      const dy = p.v2 - p.v1;
      const len = Math.max(0.2, Math.hypot(dx, dy));
      const angle = Math.atan2(dy, dx);
      const geo = createCapsulePlateGeo(len, p.halfWidth);
      const mat = new THREE.MeshPhysicalMaterial({
        color: PLATE_TINTS[p.tint] || PLATE_TINTS.frost,
        roughness: 0.14,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        transparent: true,
        opacity: 0.76,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set((p.u1 + p.u2) / 2, (p.v1 + p.v2) / 2, 0.05 + p.layer * 0.12);
      mesh.rotation.z = angle;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      fg.add(mesh);
      this.plateMeshes.set(p.id, mesh);
    }

    // Chamfered Hex Bolts + Allen-key center + Washer + Ice shell
    const hexGeo = new THREE.CylinderGeometry(0.105, 0.115, 0.085, 6);
    hexGeo.rotateX(Math.PI / 2);
    const allenGeo = new THREE.CylinderGeometry(0.046, 0.046, 0.022, 6);
    allenGeo.rotateX(Math.PI / 2);
    const washerGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.02, 22);
    washerGeo.rotateX(Math.PI / 2);
    const shaftGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.2, 16);
    shaftGeo.rotateX(Math.PI / 2);
    const threadRingGeo = new THREE.TorusGeometry(0.056, 0.011, 8, 16);
    const iceGeo = new THREE.IcosahedronGeometry(0.165, 0);

    const allenMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.6 });
    const washerMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.9, roughness: 0.18 });
    const iceMat = new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      emissive: 0x0284c7,
      emissiveIntensity: 0.35,
      roughness: 0.1,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.78,
    });

    for (const b of this.engine.bolts) {
      const owner = this.engine.plates[b.plateId];
      const fg = this.faceGroups[b.face];
      if (!fg) continue;

      const z = 0.05 + owner.layer * 0.12 + 0.08;
      const g = new THREE.Group();
      g.position.set(b.u, b.v, z);
      g.userData.boltId = b.id;

      const boltMat = new THREE.MeshPhysicalMaterial({
        color: BOLT_COLORS[b.color] || BOLT_COLORS.gold,
        metalness: 0.78,
        roughness: 0.18,
        clearcoat: 1.0,
      });

      const head = new THREE.Mesh(hexGeo, boltMat);
      head.position.z = 0.04;
      head.castShadow = true;
      head.userData.boltId = b.id;

      const allen = new THREE.Mesh(allenGeo, allenMat);
      allen.position.z = 0.075;
      allen.userData.boltId = b.id;

      const washer = new THREE.Mesh(washerGeo, washerMat);
      washer.position.z = -0.01;
      washer.userData.boltId = b.id;

      const shaft = new THREE.Mesh(shaftGeo, boltMat);
      shaft.position.z = -0.1;
      shaft.userData.boltId = b.id;

      for (let t = 0; t < 3; t++) {
        const ring = new THREE.Mesh(threadRingGeo, boltMat);
        ring.position.z = -0.05 - t * 0.045;
        g.add(ring);
      }

      if (b.frozen) {
        const iceMesh = new THREE.Mesh(iceGeo, iceMat);
        iceMesh.position.z = 0.04;
        iceMesh.scale.set(1, 1, 0.7);
        iceMesh.userData.boltId = b.id;
        g.add(iceMesh);
        this.iceGroups.set(b.id, iceMesh);
      }

      const hitGeo = new THREE.SphereGeometry(0.19, 10, 10);
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.userData.boltId = b.id;

      g.add(head, allen, washer, shaft, hitMesh);
      fg.add(g);
      this.boltGroups.set(b.id, g);
    }

    this._refreshBlockedVisuals();
  }

  _refreshBlockedVisuals() {
    for (const b of this.engine.bolts) {
      const g = this.boltGroups.get(b.id);
      if (!g) continue;
      const blocked = this.engine.isBoltBlocked(b.id);
      const headMat = g.children[0].material;
      headMat.opacity = blocked ? 0.52 : 1.0;
      headMat.transparent = blocked;
    }
  }

  animateUnscrew(boltId, droppedPlateIds, meltedBoltIds = []) {
    const g = this.boltGroups.get(boltId);
    if (g) {
      this.boltGroups.delete(boltId);
      this.flyingBolts.push({ group: g, parent: g.parent, vz: 5.5, life: 0.45 });
    }

    for (const mid of meltedBoltIds) {
      const ice = this.iceGroups.get(mid);
      if (ice && ice.parent) {
        const worldPos = new THREE.Vector3();
        ice.getWorldPosition(worldPos);
        ice.parent.remove(ice);
        this.iceGroups.delete(mid);
        this._spawnIceBreak(worldPos);
      }
    }

    for (const pid of droppedPlateIds) {
      const pm = this.plateMeshes.get(pid);
      if (pm && pm.parent) {
        this.plateMeshes.delete(pid);
        this.fallingPlates.push({
          mesh: pm,
          parent: pm.parent,
          vz: 2.8,
          vy: -1.2,
          vrotZ: (Math.random() - 0.5) * 4,
          vrotX: 1.8,
          life: 0.75,
        });
      }
    }

    this._refreshBlockedVisuals();
  }

  _spawnIceBreak(worldPos) {
    const geo = new THREE.TetrahedronGeometry(0.075);
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.4,
      transparent: true,
      opacity: 0.9,
    });
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(worldPos);
      this.scene.add(m);
      this.iceShards.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 3.2,
        vy: 1.2 + Math.random() * 2.5,
        vz: (Math.random() - 0.5) * 3.2,
        life: 0.65,
      });
    }
  }

  shakeBolt(boltId) {
    const g = this.boltGroups.get(boltId);
    if (g) {
      this.shakeTargets.set(boltId, { group: g, baseX: g.position.x, time: 0.25 });
    }
  }

  resize() {
    const w = Math.max(200, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.position.z = this.camera.aspect < 0.72 ? 6.4 : 5.4;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  _bindEvents() {
    const dom = this.renderer.domElement;
    dom.style.width = '100%';
    dom.style.height = '100%';
    dom.style.touchAction = 'none';

    dom.addEventListener('pointerdown', (e) => {
      if (this.activePointerId !== null) return;
      this.activePointerId = e.pointerId;
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      this.lastPos = { x: e.clientX, y: e.clientY };
      this.isDragging = false;
      try {
        dom.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    });

    dom.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.activePointerId || !this.lastPos) return;
      const dx = e.clientX - this.lastPos.x;
      const dy = e.clientY - this.lastPos.y;
      this.lastPos = { x: e.clientX, y: e.clientY };

      if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 10) {
        this.isDragging = true;
      }
      if (this.isDragging) {
        this.cubeRoot.rotation.y += dx * 0.01;
        this.cubeRoot.rotation.x = Math.max(-1.1, Math.min(1.1, this.cubeRoot.rotation.x + dy * 0.01));
        this.rotVel = { x: dy * 0.004, y: dx * 0.004 };
      }
    });

    const onUp = (e) => {
      if (e.pointerId !== this.activePointerId) return;
      const wasDrag = this.isDragging;
      this.activePointerId = null;
      this.lastPos = null;
      this.isDragging = false;
      if (wasDrag) return;

      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      const targets = [...this.boltGroups.values()];
      const hits = this.raycaster.intersectObjects(targets, true);
      if (hits.length > 0) {
        const boltId = hits[0].object.userData.boltId;
        if (typeof boltId === 'number') {
          this.hooks.onTapBolt(boltId);
        }
      }
    };

    dom.addEventListener('pointerup', onUp);
    dom.addEventListener('pointercancel', onUp);
    window.addEventListener('resize', () => this.resize());
  }

  _loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - this._lastTs) / 1000));
    this._lastTs = ts;
    this._update(dt);
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame((t) => this._loop(t));
  }

  _update(dt) {
    if (!this.isDragging) {
      this.cubeRoot.rotation.y += this.rotVel.y;
      this.cubeRoot.rotation.x = Math.max(-1.1, Math.min(1.1, this.cubeRoot.rotation.x + this.rotVel.x));
      this.rotVel.x *= 0.9;
      this.rotVel.y *= 0.9;
    }

    for (const [id, item] of this.shakeTargets.entries()) {
      item.time -= dt;
      if (item.time <= 0) {
        item.group.position.x = item.baseX;
        this.shakeTargets.delete(id);
      } else {
        item.group.position.x = item.baseX + Math.sin(item.time * 65) * 0.04;
      }
    }

    for (let i = this.flyingBolts.length - 1; i >= 0; i--) {
      const fb = this.flyingBolts[i];
      fb.group.position.z += fb.vz * dt;
      fb.group.rotation.z += 22 * dt;
      fb.life -= dt;
      fb.group.scale.setScalar(Math.max(0.05, fb.life * 2.2));
      if (fb.life <= 0) {
        if (fb.parent) fb.parent.remove(fb.group);
        this.flyingBolts.splice(i, 1);
      }
    }

    for (let i = this.fallingPlates.length - 1; i >= 0; i--) {
      const fp = this.fallingPlates[i];
      fp.mesh.position.z += fp.vz * dt;
      fp.mesh.position.y += fp.vy * dt;
      fp.mesh.rotation.z += fp.vrotZ * dt;
      fp.mesh.rotation.x += fp.vrotX * dt;
      fp.life -= dt;
      fp.mesh.material.opacity = Math.max(0, fp.life * 0.9);
      if (fp.life <= 0) {
        if (fp.parent) fp.parent.remove(fp.mesh);
        this.fallingPlates.splice(i, 1);
      }
    }

    for (let i = this.iceShards.length - 1; i >= 0; i--) {
      const is = this.iceShards[i];
      is.vy -= 9 * dt;
      is.mesh.position.x += is.vx * dt;
      is.mesh.position.y += is.vy * dt;
      is.mesh.position.z += is.vz * dt;
      is.mesh.rotation.x += 10 * dt;
      is.life -= dt;
      is.mesh.scale.setScalar(Math.max(0.01, is.life * 1.5));
      if (is.life <= 0) {
        this.scene.remove(is.mesh);
        this.iceShards.splice(i, 1);
      }
    }
  }
}
