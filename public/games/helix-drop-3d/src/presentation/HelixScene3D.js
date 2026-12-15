import * as THREE from '/vendor/three-0.159/three.module.min.js';
import { RING_HALF_THICK, BALL_RADIUS, TAU } from '../core/HelixEngine.js';

const BALL_ORBIT_R = 1.44;
const INNER_R = 0.72;
const OUTER_R = 2.18;

function createWedgeGeometry(startAngle, endAngle) {
  const shape = new THREE.Shape();
  const segs = 6;
  shape.moveTo(Math.cos(startAngle) * INNER_R, Math.sin(startAngle) * INNER_R);
  shape.lineTo(Math.cos(startAngle) * OUTER_R, Math.sin(startAngle) * OUTER_R);
  for (let i = 1; i <= segs; i++) {
    const a = startAngle + ((endAngle - startAngle) * i) / segs;
    shape.lineTo(Math.cos(a) * OUTER_R, Math.sin(a) * OUTER_R);
  }
  for (let i = segs; i >= 0; i--) {
    const a = startAngle + ((endAngle - startAngle) * i) / segs;
    shape.lineTo(Math.cos(a) * INNER_R, Math.sin(a) * INNER_R);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: RING_HALF_THICK * 2 - 0.04,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, RING_HALF_THICK, 0);
  return geo;
}

/**
 * Three.js PBR 3D presentation for Helix Drop 3D.
 */
export class HelixScene3D {
  /**
   * @param {HTMLElement} container
   * @param {import('../core/HelixEngine.js').HelixEngine} engine
   * @param {{ audio: import('./AudioEngine.js').AudioEngine, onHudUpdate: () => void, onWin: () => void, onLose: () => void }} hooks
   */
  constructor(container, engine, hooks) {
    this.container = container;
    this.engine = engine;
    this.hooks = hooks;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(46, 1, 0.1, 160);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);

    this._setupLights();

    this.towerGroup = new THREE.Group();
    this.scene.add(this.towerGroup);

    this.ringGroups = [];
    this.shards = [];
    this.splats = [];
    this.cameraY = 4.2;
    this.shake = 0;
    this.ballSquash = 0;

    this._createBall();
    this.rebuildTower();

    this.activePointerId = null;
    this.lastClientX = 0;
    this.keys = { left: false, right: false };

    this._bindEvents();
    this.resize();
    this._lastTs = performance.now();
    this._loop(this._lastTs);
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x0f172a, 0.95);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 1.55);
    key.position.set(5, 12, 9);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 45;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x38bdf8, 0.85);
    rim.position.set(-7, 4, -6);
    this.scene.add(rim);
  }

  _createBall() {
    const geo = new THREE.SphereGeometry(BALL_RADIUS, 28, 28);
    this.ballMat = new THREE.MeshPhysicalMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.45,
      roughness: 0.18,
      metalness: 0.1,
      clearcoat: 1,
    });
    this.ballMesh = new THREE.Mesh(geo, this.ballMat);
    this.ballMesh.castShadow = true;
    this.ballMesh.position.set(0, this.engine.ballY, BALL_ORBIT_R);
    this.scene.add(this.ballMesh);

    // Subtle fireball aura light
    this.ballLight = new THREE.PointLight(0xf59e0b, 0.8, 6);
    this.ballMesh.add(this.ballLight);
  }

  rebuildTower() {
    while (this.towerGroup.children.length > 0) {
      const child = this.towerGroup.children.pop();
      this.towerGroup.remove(child);
    }
    this.ringGroups = [];
    this.splats = [];
    this.shards = [];

    const lvl = this.engine.currentLevel;
    const totalHeight = lvl.rings.length * lvl.ringSpacing + 18;

    // Central glossy pillar
    const pillarGeo = new THREE.CylinderGeometry(INNER_R, INNER_R, totalHeight, 28);
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0x1e293b,
      emissiveIntensity: 0.35,
      roughness: 0.22,
      metalness: 0.35,
    });
    const pillar = new THREE.Mesh(pillarGeo, pillarMat);
    pillar.position.y = -totalHeight / 2 + 6;
    pillar.receiveShadow = true;
    this.towerGroup.add(pillar);

    // Shared sector geometry
    const sectorsCount = 12;
    const sectorSpan = TAU / sectorsCount;
    const sectorGeo = createWedgeGeometry(-sectorSpan * 0.48, sectorSpan * 0.48);

    const safeMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(lvl.safeColor),
      emissive: new THREE.Color(lvl.safeColor),
      emissiveIntensity: 0.18,
      roughness: 0.15,
      metalness: 0.08,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.9,
    });

    const dangerMat = new THREE.MeshPhysicalMaterial({
      color: 0xe11d48,
      emissive: 0xbe123c,
      emissiveIntensity: 0.55,
      roughness: 0.2,
      metalness: 0.1,
      clearcoat: 1.0,
    });

    for (const r of this.engine.rings) {
      const rg = new THREE.Group();
      rg.position.y = r.y;
      for (let s = 0; s < r.sectors.length; s++) {
        const type = r.sectors[s];
        if (type === 0) continue;
        // Align sector 0 to front (+Z = PI/2 in XY->XZ rotated shape)
        const angle = (s + 0.5) * sectorSpan;
        const mesh = new THREE.Mesh(sectorGeo, type === 2 ? dangerMat : safeMat);
        // local +X rotated by (angle - PI/2) around Y maps to (sin(angle), 0, cos(angle))
        mesh.rotation.y = angle - Math.PI / 2;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        rg.add(mesh);
      }
      this.towerGroup.add(rg);
      this.ringGroups.push(rg);
    }

    // Finish Pad
    const finishGeo = new THREE.CylinderGeometry(OUTER_R + 0.2, OUTER_R + 0.2, 0.4, 32);
    const finishMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.3,
    });
    const finishPad = new THREE.Mesh(finishGeo, finishMat);
    finishPad.position.y = this.engine.finishY;
    finishPad.receiveShadow = true;
    this.towerGroup.add(finishPad);

    this.cameraY = this.engine.ballY + 3.0;
  }

  _spawnSplat(ringIndex, relAngle) {
    const rg = this.ringGroups[ringIndex];
    const ring = this.engine.rings[ringIndex];
    if (!rg || !ring) return;

    const count = ring.sectors.length;
    const span = TAU / count;
    const idx = Math.floor((relAngle / TAU) * count) % count;
    const sectorStart = idx * span;
    const sectorEnd = (idx + 1) * span;
    const margin = 0.14;

    let clampedAngle = relAngle;
    if (ring.sectors[(idx - 1 + count) % count] === 0 && clampedAngle < sectorStart + margin) {
      clampedAngle = sectorStart + margin;
    }
    if (ring.sectors[(idx + 1) % count] === 0 && clampedAngle > sectorEnd - margin) {
      clampedAngle = sectorEnd - margin;
    }

    const geo = new THREE.CircleGeometry(0.18, 14);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: this.engine.isFireball ? 0xf97316 : 0xfde047,
      transparent: true,
      opacity: 0.9,
    });
    const splat = new THREE.Mesh(geo, mat);
    splat.position.set(
      Math.sin(clampedAngle) * BALL_ORBIT_R,
      RING_HALF_THICK + 0.015,
      Math.cos(clampedAngle) * BALL_ORBIT_R
    );
    rg.add(splat);
    this.splats.push(splat);
  }

  _spawnShatterShards(y, colorHex, count = 18) {
    const shardGeo = new THREE.ConeGeometry(0.24, 0.55, 3);
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(colorHex),
      emissive: new THREE.Color(colorHex),
      emissiveIntensity: 0.3,
      roughness: 0.12,
      transparent: true,
      opacity: 0.9,
    });
    for (let i = 0; i < count; i++) {
      const a = (TAU * i) / count + Math.random() * 0.3;
      const m = new THREE.Mesh(shardGeo, mat);
      const r = INNER_R + Math.random() * (OUTER_R - INNER_R);
      m.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      this.scene.add(m);
      this.shards.push({
        mesh: m,
        vx: Math.cos(a) * (3.5 + Math.random() * 4.5),
        vy: 1.5 + Math.random() * 4.0,
        vz: Math.sin(a) * (3.5 + Math.random() * 4.5),
        vrot: (Math.random() - 0.5) * 12,
        life: 0.95,
      });
    }
  }

  resize() {
    const w = Math.max(200, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  _bindEvents() {
    const dom = this.renderer.domElement;
    dom.style.width = '100%';
    dom.style.height = '100%';
    dom.style.touchAction = 'none';

    const onDown = (e) => {
      if (this.activePointerId !== null) return;
      this.activePointerId = e.pointerId;
      this.lastClientX = e.clientX;
      try {
        dom.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    };

    const onMove = (e) => {
      if (e.pointerId !== this.activePointerId) return;
      const dx = e.clientX - this.lastClientX;
      this.lastClientX = e.clientX;
      const sens = 0.011;
      this.engine.rotateTower(dx * sens);
    };

    const onUp = (e) => {
      if (e.pointerId === this.activePointerId) {
        this.activePointerId = null;
      }
    };

    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('blur', () => {
      this.activePointerId = null;
      this.keys.left = false;
      this.keys.right = false;
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.keys.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.keys.right = true;
    });
    window.addEventListener('keyup', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.keys.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.keys.right = false;
    });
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
    if (this.keys.left) this.engine.rotateTower(-3.2 * dt);
    if (this.keys.right) this.engine.rotateTower(3.2 * dt);

    const events = this.engine.step(dt);
    let hudDirty = false;

    for (const ev of events) {
      if (ev.type === 'bounce') {
        this.ballSquash = 1;
        this._spawnSplat(ev.ringIndex, ev.relAngle);
        this.hooks.audio.playBounce();
      } else if (ev.type === 'pass') {
        hudDirty = true;
        this.hooks.audio.playPass(ev.streak);
      } else if (ev.type === 'shatter') {
        hudDirty = true;
        this.shake = 0.28;
        this.ballSquash = 1;
        const rg = this.ringGroups[ev.ringIndex];
        if (rg) rg.visible = false;
        this._spawnShatterShards(
          this.engine.rings[ev.ringIndex].y,
          ev.wasDanger ? '#E11D48' : this.engine.currentLevel.safeColor,
          20
        );
        this.hooks.audio.playShatter();
      } else if (ev.type === 'lose') {
        hudDirty = true;
        this.shake = 0.45;
        this.ballMesh.visible = false;
        // Dramatic yellow ball crash shards + red impact burst at ball's exact world position
        const crashGeo = new THREE.DodecahedronGeometry(0.14, 0);
        const crashMat = new THREE.MeshPhysicalMaterial({
          color: 0xfde047,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.55,
          roughness: 0.2,
        });
        for (let i = 0; i < 18; i++) {
          const a = (TAU * i) / 18 + Math.random() * 0.3;
          const m = new THREE.Mesh(crashGeo, crashMat);
          m.position.set(0, this.engine.ballY, BALL_ORBIT_R);
          m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
          this.scene.add(m);
          this.shards.push({
            mesh: m,
            vx: Math.cos(a) * (2.5 + Math.random() * 4.5),
            vy: 2.2 + Math.random() * 4.5,
            vz: Math.sin(a) * (2.5 + Math.random() * 4.5),
            vrot: (Math.random() - 0.5) * 16,
            life: 1.05,
          });
        }
        this.hooks.audio.playLose();
        this.hooks.onLose();
      } else if (ev.type === 'win') {
        hudDirty = true;
        this._spawnShatterShards(this.engine.finishY + 1, '#10B981', 26);
        this.hooks.audio.playWin();
        this.hooks.onWin();
      }
    }

    // Sync tower & spinning ring rotations
    this.towerGroup.rotation.y = this.engine.towerAngle;
    for (let i = 0; i < this.engine.rings.length; i++) {
      const r = this.engine.rings[i];
      const rg = this.ringGroups[i];
      if (rg) rg.rotation.y = r.offsetAngle;
    }

    // Sync ball position, squash-stretch & Fireball glow
    this.ballMesh.position.y = this.engine.ballY;
    this.ballSquash = Math.max(0, this.ballSquash - dt * 6);
    const sq = 1 - this.ballSquash * 0.28;
    const stretch = 1 + this.ballSquash * 0.22;
    this.ballMesh.scale.set(stretch, sq, stretch);

    if (this.engine.isFireball) {
      this.ballMat.color.setHex(0xf97316);
      this.ballMat.emissive.setHex(0xea580c);
      this.ballMat.emissiveIntensity = 1.4;
      this.ballLight.intensity = 2.4;
    } else {
      this.ballMat.color.setHex(0xfde047);
      this.ballMat.emissive.setHex(0xf59e0b);
      this.ballMat.emissiveIntensity = 0.45;
      this.ballLight.intensity = 0.8;
    }

    // Smooth camera downward tracking
    const targetCamY = Math.min(this.cameraY, this.engine.ballY + 3.2);
    if (this.engine.ballY + 3.2 < this.cameraY) {
      this.cameraY += (targetCamY - this.cameraY) * Math.min(1, dt * 8);
    } else if (this.engine.status === 'playing' && this.engine.ballY > this.cameraY - 1.5) {
      this.cameraY += (this.engine.ballY + 3.0 - this.cameraY) * Math.min(1, dt * 3);
    }

    this.shake = Math.max(0, this.shake - dt * 1.4);
    const sx = (Math.random() - 0.5) * this.shake;
    const sy = (Math.random() - 0.5) * this.shake;

    this.camera.position.set(sx, this.cameraY + 4.8 + sy, 11.2);
    this.camera.lookAt(0, this.cameraY - 3.6, 0);

    // Update flying shards
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.vy -= 18 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      s.mesh.rotation.x += s.vrot * dt;
      s.mesh.rotation.y += s.vrot * dt;
      s.life -= dt;
      s.mesh.scale.setScalar(Math.max(0.01, s.life));
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        this.shards.splice(i, 1);
      }
    }

    if (hudDirty) this.hooks.onHudUpdate();
  }
}
