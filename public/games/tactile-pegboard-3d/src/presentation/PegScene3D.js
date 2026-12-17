import * as THREE from '/vendor/three-0.159/three.module.min.js';
import { applyMoveToBands } from '../core/PegEngine.js';

export const BAND_CSS = { coral: '#e2453c', blue: '#2c5fd1', green: '#1fa56b' };
const BAND_HEX = { coral: 0xd8362c, blue: 0x2250c4, green: 0x16965c };

const CERAMIC_SIZE = 5.4;
const PEG_SPAN = 4.3;

function roundedRectPath(target, w, h, r) {
  const x = -w / 2;
  const y = -h / 2;
  target.moveTo(x + r, y);
  target.lineTo(x + w - r, y);
  target.quadraticCurveTo(x + w, y, x + w, y + r);
  target.lineTo(x + w, y + h - r);
  target.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  target.lineTo(x + r, y + h);
  target.quadraticCurveTo(x, y + h, x, y + h - r);
  target.lineTo(x, y + r);
  target.quadraticCurveTo(x, y, x + r, y);
  return target;
}

function createMapleTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#c98a4c');
  g.addColorStop(0.5, '#b97a3c');
  g.addColorStop(1, '#c48546');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 170; i++) {
    const y = Math.random() * 512;
    const amp = 2 + Math.random() * 6;
    ctx.strokeStyle = Math.random() < 0.55 ? 'rgba(120,70,30,0.10)' : 'rgba(255,230,190,0.10)';
    ctx.lineWidth = 0.6 + Math.random() * 1.8;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) {
      ctx.lineTo(x, y + Math.sin(x * 0.02 + i) * amp);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.3, 0.3);
  return tex;
}

function createStudioEnv(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0xf4ead8);
  const panelGeo = new THREE.PlaneGeometry(12, 12);
  const top = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
  top.position.set(0, 7, 0);
  top.rotation.x = Math.PI / 2;
  const side = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0xfff1da, side: THREE.DoubleSide }));
  side.position.set(-7, 3, 3);
  side.lookAt(0, 0, 0);
  const side2 = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0xdce8ff, side: THREE.DoubleSide }));
  side2.position.set(7, 2, -2);
  side2.lookAt(0, 0, 0);
  envScene.add(top, side, side2);
  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export class PegScene3D {
  /**
   * @param {HTMLElement} container
   * @param {import('../core/PegEngine.js').PegEngine} engine
   * @param {{audio: any, onMoved: Function, onRejected: Function, onStatus: Function, onFrame: Function}} hooks
   */
  constructor(container, engine, hooks) {
    this.container = container;
    this.engine = engine;
    this.hooks = hooks;
    this.paused = false;

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.88;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf0e6d4);
    this.scene.environment = createStudioEnv(this.renderer);
    this.scene.environmentIntensity = 0.5;

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 80);
    this.raycaster = new THREE.Raycaster();
    this.drawPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.25);

    this._setupLights();
    this._buildStaticBoard();

    this.pegGroup = new THREE.Group();
    this.bandGroup = new THREE.Group();
    this.boardGroup.add(this.pegGroup, this.bandGroup);

    this.pegGeo = null;
    this.pegMeshes = [];
    this.segPool = [];
    this.jointPool = [];
    this.wrapPool = [];
    this.segGeo = new THREE.CylinderGeometry(1, 1, 1, 14, 1, false);
    this.jointGeo = new THREE.SphereGeometry(1, 18, 14);
    this.wrapGeo = new THREE.TorusGeometry(0.168, 0.056, 12, 24);
    this.wrapGeo.rotateX(Math.PI / 2);
    this.bandMats = {};
    for (const [name, hex] of Object.entries(BAND_HEX)) {
      this.bandMats[name] = new THREE.MeshPhysicalMaterial({
        color: hex,
        roughness: 0.38,
        metalness: 0,
        clearcoat: 0.6,
        clearcoatRoughness: 0.22,
        envMapIntensity: 0.8,
      });
    }

    this.ringGeo = new THREE.TorusGeometry(1, 0.07, 10, 40);
    this.rings = [0, 1, 2].map(() => {
      const m = new THREE.Mesh(
        this.ringGeo,
        new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.95, depthWrite: false })
      );
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      this.boardGroup.add(m);
      return m;
    });
    this.snapRing = new THREE.Mesh(
      this.ringGeo,
      new THREE.MeshBasicMaterial({ color: 0x28a745, transparent: true, opacity: 0.95, depthWrite: false })
    );
    this.snapRing.rotation.x = -Math.PI / 2;
    this.snapRing.visible = false;
    this.boardGroup.add(this.snapRing);

    this.particles = [];
    this.partGeo = new THREE.SphereGeometry(1, 8, 6);
    this.drag = null;
    this.hint = null;
    this.shake = 0;
    this.lastStatus = 'playing';

    this._bindEvents();
    this.buildLevel();
    this.resize();
    this._lastTs = performance.now();
    this._loop(this._lastTs);
  }

  _setupLights() {
    this.scene.add(new THREE.HemisphereLight(0xfff4e0, 0xd8c8a8, 0.75));
    const key = new THREE.DirectionalLight(0xfff1dc, 1.7);
    key.position.set(-4, 9, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -5;
    key.shadow.camera.right = 5;
    key.shadow.camera.top = 5;
    key.shadow.camera.bottom = -5;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 24;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xdfe9ff, 0.4);
    fill.position.set(5, 5, 3);
    this.scene.add(fill);
  }

  _buildStaticBoard() {
    this.boardGroup = new THREE.Group();
    this.scene.add(this.boardGroup);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({ color: 0xf2e8d6, roughness: 0.92 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.22;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const frameShape = roundedRectPath(new THREE.Shape(), 6.5, 6.5, 0.6);
    frameShape.holes.push(roundedRectPath(new THREE.Path(), 5.5, 5.5, 0.15));
    const depth = 0.3;
    const frameGeo = new THREE.ExtrudeGeometry(frameShape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 4,
      curveSegments: 20,
    });
    frameGeo.rotateX(-Math.PI / 2);
    const frame = new THREE.Mesh(
      frameGeo,
      new THREE.MeshPhysicalMaterial({
        map: createMapleTexture(),
        roughness: 0.5,
        clearcoat: 0.35,
        clearcoatRoughness: 0.35,
        envMapIntensity: 0.7,
      })
    );
    frame.position.y = 0.12 - depth - 0.04;
    frame.castShadow = true;
    frame.receiveShadow = true;
    this.boardGroup.add(frame);

    const bodyShape = roundedRectPath(new THREE.Shape(), 5.5, 5.5, 0.15);
    const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, { depth: 0.32, bevelEnabled: false, curveSegments: 12 });
    bodyGeo.rotateX(-Math.PI / 2);
    const body = new THREE.Mesh(
      bodyGeo,
      new THREE.MeshStandardMaterial({ color: 0xeee5d3, roughness: 0.6 })
    );
    body.position.y = -0.32;
    body.receiveShadow = true;
    this.boardGroup.add(body);

    this.topMat = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0, envMapIntensity: 0.15 });
    const top = new THREE.Mesh(new THREE.PlaneGeometry(CERAMIC_SIZE, CERAMIC_SIZE), this.topMat);
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.001;
    top.receiveShadow = true;
    this.boardGroup.add(top);
  }

  _makeTopTexture(grid, s) {
    const size = 1024;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const rg = ctx.createRadialGradient(size / 2, size / 2, 60, size / 2, size / 2, size * 0.75);
    rg.addColorStop(0, '#fbf5e8');
    rg.addColorStop(1, '#f0e5cf');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = Math.random() < 0.5 ? 'rgba(120,100,70,0.05)' : 'rgba(255,255,255,0.18)';
      ctx.fillRect(Math.random() * size, Math.random() * size, 1.5, 1.5);
    }
    const pxPerUnit = size / CERAMIC_SIZE;
    for (let r = 0; r < grid; r++) {
      for (let q = 0; q < grid; q++) {
        const wx = (q - (grid - 1) / 2) * s;
        const wz = (r - (grid - 1) / 2) * s;
        const px = size / 2 + wx * pxPerUnit;
        const py = size / 2 + wz * pxPerUnit;
        const hole = ctx.createRadialGradient(px, py, 2, px, py, 0.26 * pxPerUnit);
        hole.addColorStop(0, 'rgba(60,45,30,0.5)');
        hole.addColorStop(0.55, 'rgba(60,45,30,0.22)');
        hole.addColorStop(1, 'rgba(60,45,30,0)');
        ctx.fillStyle = hole;
        ctx.beginPath();
        ctx.arc(px, py, 0.26 * pxPerUnit, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  _makePegGeometry(ps) {
    const R = 0.15 * ps;
    const H = 0.64 * ps;
    const pts = [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(R * 1.55, 0),
      new THREE.Vector2(R * 1.55, 0.035),
      new THREE.Vector2(R * 1.18, 0.09),
      new THREE.Vector2(R, 0.15 * ps),
      new THREE.Vector2(R, H - 0.13 * ps),
    ];
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * (Math.PI / 2);
      pts.push(new THREE.Vector2(Math.max(0.001, R * 1.12 * Math.cos(a)), H - 0.13 * ps + 0.13 * ps * Math.sin(a)));
    }
    return new THREE.LatheGeometry(pts, 28);
  }

  buildLevel() {
    const lvl = this.engine.level;
    const N = lvl.grid;
    this.N = N;
    this.s = PEG_SPAN / (N - 1);
    this.ps = Math.max(0.72, Math.min(1.05, this.s / 1.15));

    if (this.topMat.map) this.topMat.map.dispose();
    this.topMat.map = this._makeTopTexture(N, this.s);
    this.topMat.emissiveMap = this.topMat.map;
    this.topMat.emissive = new THREE.Color(0xffffff);
    this.topMat.emissiveIntensity = 0.32;
    this.topMat.needsUpdate = true;

    while (this.pegGroup.children.length) this.pegGroup.remove(this.pegGroup.children.pop());
    if (this.pegGeo) this.pegGeo.dispose();
    this.pegGeo = this._makePegGeometry(this.ps);

    const brass = new THREE.MeshStandardMaterial({ color: 0xd9a23c, metalness: 1, roughness: 0.28, envMapIntensity: 1.5 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xaab3be, metalness: 1, roughness: 0.2, envMapIntensity: 1.3 });
    const iron = new THREE.MeshStandardMaterial({ color: 0x2b2d34, metalness: 0.6, roughness: 0.55, envMapIntensity: 0.9 });
    const redCap = new THREE.MeshStandardMaterial({ color: 0xc03a30, roughness: 0.4, emissive: 0x3a0806 });
    const capGeo = new THREE.CylinderGeometry(0.1 * this.ps, 0.1 * this.ps, 0.03, 20);

    this.pegMeshes = [];
    const blocked = new Set(lvl.blocked || []);
    const anchorColor = new Map();
    for (const b of this.engine.bands) {
      for (const a of b.anchors || []) anchorColor.set(a, b.color);
    }
    const collarGeo = new THREE.TorusGeometry(0.2 * this.ps, 0.042 * this.ps, 10, 24);
    for (let i = 0; i < N * N; i++) {
      const p = this._pegWorld(i);
      const isBlocked = blocked.has(i);
      const mesh = new THREE.Mesh(this.pegGeo, isBlocked ? iron : (i % 3 === 0 ? chrome : brass));
      mesh.position.set(p.x, 0, p.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.pegGroup.add(mesh);
      if (isBlocked) {
        const cap = new THREE.Mesh(capGeo, redCap);
        cap.position.set(p.x, 0.64 * this.ps + 0.002, p.z);
        this.pegGroup.add(cap);
      } else if (anchorColor.has(i)) {
        const collar = new THREE.Mesh(collarGeo, this.bandMats[anchorColor.get(i)]);
        collar.rotation.x = Math.PI / 2;
        collar.position.set(p.x, 0.055, p.z);
        this.pegGroup.add(collar);
      }
      this.pegMeshes.push(mesh);
    }
    this.drag = null;
    this.hint = null;
    this.snapRing.visible = false;
  }

  _pegWorld(idx) {
    const gx = idx % this.N;
    const gy = Math.floor(idx / this.N);
    return this._gridToWorld(gx, gy);
  }

  _gridToWorld(gx, gy) {
    const h = (this.N - 1) / 2;
    return { x: (gx - h) * this.s, z: (gy - h) * this.s };
  }

  _bandY(bi) {
    return (0.2 + bi * 0.13) * this.ps;
  }

  resize() {
    const w = Math.max(200, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const vfov = (this.camera.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.camera.aspect);
    const need = 7.8;
    const dist = Math.max(need / 2 / Math.tan(hfov / 2), 10 / 2 / Math.tan(vfov / 2));
    const elev = (58 * Math.PI) / 180;
    const target = new THREE.Vector3(0, 0, -0.1);
    this.camera.position.set(0, target.y + dist * Math.sin(elev), target.z + dist * Math.cos(elev));
    this.camera.lookAt(target);
    this.camera.updateProjectionMatrix();
  }

  // ---- interaction -------------------------------------------------------
  _clientToGrid(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.drawPlane, hit)) return null;
    const h = (this.N - 1) / 2;
    return [hit.x / this.s + h, hit.z / this.s + h];
  }

  _pickGrab(g) {
    let best = null;
    const N = this.N;
    // 1. Movable bend pegs (non-anchor pegs only, tight radius so short segments stay easy to stretch)
    this.engine.bands.forEach((band, bi) => {
      const anchors = new Set(band.anchors || []);
      const verts = new Set();
      for (const [a, b] of band.edges) {
        verts.add(a);
        verts.add(b);
      }
      for (const v of verts) {
        if (anchors.has(v)) continue;
        const d = Math.hypot(g[0] - (v % N), g[1] - Math.floor(v / N));
        if (d < 0.28 && (!best || d < best.d)) best = { kind: 'move', band: bi, from: v, d };
      }
    });
    if (best) return best;
    // 2. Stretch/bend any band segment (generous grab radius; anchors stay locked!)
    this.engine.bands.forEach((band, bi) => {
      for (const [a, b] of band.edges) {
        const d = segDist(g[0], g[1], a % N, Math.floor(a / N), b % N, Math.floor(b / N));
        if (d < 0.38 && (!best || d < best.d)) best = { kind: 'split', band: bi, a, b, d };
      }
    });
    return best;
  }

  _nearestPeg(g, maxD = 0.62) {
    const N = this.N;
    let best = -1;
    let bd = maxD;
    for (let i = 0; i < N * N; i++) {
      const d = Math.hypot(g[0] - (i % N), g[1] - Math.floor(i / N));
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }

  _dragToMove(d, peg) {
    return d.kind === 'split'
      ? { type: 'split', band: d.band, a: d.a, b: d.b, peg }
      : { type: 'move', band: d.band, from: d.from, to: peg };
  }

  _bindEvents() {
    const dom = this.renderer.domElement;
    dom.style.width = '100%';
    dom.style.height = '100%';
    dom.style.touchAction = 'none';

    dom.addEventListener('pointerdown', (e) => {
      if (this.drag || this.paused || this.engine.status !== 'playing') return;
      const g = this._clientToGrid(e);
      if (!g) return;
      const pick = this._pickGrab(g);
      if (!pick) return;
      this.drag = { ...pick, pid: e.pointerId, cur: g };
      try {
        dom.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      this.hint = null;
      this.hooks.audio.playGrab();
    });

    dom.addEventListener('pointermove', (e) => {
      if (!this.drag || e.pointerId !== this.drag.pid) return;
      const g = this._clientToGrid(e);
      if (!g) return;
      const lim = this.N - 1;
      this.drag.cur = [Math.max(-0.5, Math.min(lim + 0.5, g[0])), Math.max(-0.5, Math.min(lim + 0.5, g[1]))];
    });

    const finish = (e, cancel) => {
      if (!this.drag || e.pointerId !== this.drag.pid) return;
      const d = this.drag;
      this.drag = null;
      this.snapRing.visible = false;
      if (cancel) return;
      const peg = this._nearestPeg(d.cur);
      if (peg < 0) return; // EC-4: released off-board -> snap back
      const move = this._dragToMove(d, peg);
      const res = this.engine.applyMove(move);
      const p = this._pegWorld(peg);
      if (res.ok) {
        this._burst(p.x, 0.4, p.z, BAND_HEX[this.engine.bands[move.band].color], 10);
        this.hooks.audio.playSnap();
        this.hooks.onMoved(res);
        if (res.won) this._confetti();
      } else if (res.reason !== 'same_peg' && res.reason !== 'noop') {
        this.shake = 0.35;
        this.hooks.audio.playReject();
        this.hooks.onRejected(res.reason);
      }
    };
    dom.addEventListener('pointerup', (e) => finish(e, false));
    dom.addEventListener('pointercancel', (e) => finish(e, true));
    dom.addEventListener('lostpointercapture', (e) => finish(e, true));
    window.addEventListener('blur', () => {
      this.drag = null;
      this.snapRing.visible = false;
    });
    window.addEventListener('resize', () => this.resize());
  }

  showHint(move) {
    this.hint = { move, until: performance.now() + 5000 };
  }

  // ---- effects -----------------------------------------------------------
  _burst(x, y, z, hex, count) {
    const mat = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.4, emissive: hex, emissiveIntensity: 0.25 });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.partGeo, mat);
      m.scale.setScalar(0.035 + Math.random() * 0.035);
      m.position.set(x, y, z);
      this.boardGroup.add(m);
      const a = Math.random() * Math.PI * 2;
      const sp = 0.8 + Math.random() * 1.6;
      this.particles.push({ m, vx: Math.cos(a) * sp, vy: 1.4 + Math.random() * 1.8, vz: Math.sin(a) * sp, life: 0.7 });
    }
  }

  _confetti() {
    const colors = [0xe2453c, 0x2c5fd1, 0x1fa56b, 0xf4b43a];
    for (let i = 0; i < 4; i++) {
      this._burst((Math.random() - 0.5) * 3, 0.5, (Math.random() - 0.5) * 3, colors[i], 14);
    }
  }

  // ---- per-frame ---------------------------------------------------------
  _displayEdges() {
    const N = this.N;
    const out = [];
    const d = this.drag;
    this.engine.bands.forEach((band, bi) => {
      for (const [a, b] of band.edges) {
        const A = [a % N, Math.floor(a / N)];
        const B = [b % N, Math.floor(b / N)];
        if (d && d.band === bi) {
          if (d.kind === 'split' && d.a === a && d.b === b) {
            out.push({ p: A, q: d.cur, bi, lift: true }, { p: d.cur, q: B, bi, lift: true });
            continue;
          }
          if (d.kind === 'move' && (a === d.from || b === d.from)) {
            const P = a === d.from ? d.cur : A;
            const Q = b === d.from ? d.cur : B;
            out.push({ p: P, q: Q, bi, lift: true });
            continue;
          }
        }
        out.push({ p: A, q: B, bi, lift: false });
      }
    });
    return out;
  }

  _syncBands() {
    const edges = this._displayEdges();
    const r = 0.092 * this.ps;
    const up = new THREE.Vector3(0, 1, 0);
    let si = 0;
    let ji = 0;
    let wi = 0;
    const jointSeen = new Set();
    const wrapSeen = new Set();
    const lift = 0.12;

    const place = (list, geo, idx) => {
      if (!list[idx]) {
        const m = new THREE.Mesh(geo, this.bandMats.coral);
        m.castShadow = true;
        this.bandGroup.add(m);
        list[idx] = m;
      }
      list[idx].visible = true;
      return list[idx];
    };

    const wrapPeg = (gx, gy, bi, lifted) => {
      if (lifted) return;
      const rx = Math.round(gx);
      const ry = Math.round(gy);
      if (Math.abs(gx - rx) > 1e-3 || Math.abs(gy - ry) > 1e-3) return;
      const key = `${bi}|${rx}|${ry}`;
      if (wrapSeen.has(key)) return;
      wrapSeen.add(key);
      const w = this._gridToWorld(rx, ry);
      const m = place(this.wrapPool, this.wrapGeo, wi++);
      m.material = this.bandMats[this.engine.bands[bi].color];
      m.position.set(w.x, this._bandY(bi), w.z);
      m.scale.setScalar(this.ps);
    };

    const joint = (pt, bi, lifted) => {
      const key = `${bi}|${pt[0].toFixed(3)}|${pt[1].toFixed(3)}|${lifted ? 1 : 0}`;
      if (jointSeen.has(key)) return;
      jointSeen.add(key);
      const w = this._gridToWorld(pt[0], pt[1]);
      const m = place(this.jointPool, this.jointGeo, ji++);
      m.material = this.bandMats[this.engine.bands[bi].color];
      m.position.set(w.x, this._bandY(bi) + (lifted ? lift : 0), w.z);
      m.scale.setScalar(r * 1.1);
      wrapPeg(pt[0], pt[1], bi, lifted);
    };

    for (const e of edges) {
      const w0 = this._gridToWorld(e.p[0], e.p[1]);
      const w1 = this._gridToWorld(e.q[0], e.q[1]);
      const y = this._bandY(e.bi) + (e.lift ? lift : 0);
      const p0 = new THREE.Vector3(w0.x, y, w0.z);
      const p1 = new THREE.Vector3(w1.x, y, w1.z);
      const dir = p1.clone().sub(p0);
      const len = dir.length();
      if (len < 1e-4) continue;
      const m = place(this.segPool, this.segGeo, si++);
      m.material = this.bandMats[this.engine.bands[e.bi].color];
      m.position.copy(p0).add(p1).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(up, dir.normalize());
      m.scale.set(r, len, r);
      joint(e.p, e.bi, e.lift);
      joint(e.q, e.bi, e.lift);
      // Wrap any intermediate collinear peg the wire passes through
      if (!e.lift) {
        const dx = Math.round(e.q[0] - e.p[0]);
        const dy = Math.round(e.q[1] - e.p[1]);
        let a = Math.abs(dx);
        let b = Math.abs(dy);
        while (b !== 0) {
          const t = a % b;
          a = b;
          b = t;
        }
        if (a > 1) {
          for (let k = 1; k < a; k++) {
            wrapPeg(e.p[0] + (dx / a) * k, e.p[1] + (dy / a) * k, e.bi, false);
          }
        }
      }
    }
    for (let k = si; k < this.segPool.length; k++) this.segPool[k].visible = false;
    for (let k = ji; k < this.jointPool.length; k++) this.jointPool[k].visible = false;
    for (let k = wi; k < this.wrapPool.length; k++) this.wrapPool[k].visible = false;
  }

  _placeRing(ring, idx, color, pulse) {
    const p = this._pegWorld(idx);
    ring.visible = true;
    ring.material.color.setHex(color);
    ring.position.set(p.x, 0.04, p.z);
    ring.scale.setScalar((0.34 + pulse * 0.05) * this.ps * 1.4);
  }

  _syncRings(now) {
    this.rings.forEach((r) => {
      r.visible = false;
    });
    const pulse = Math.sin(now * 0.008);
    if (this.hint && now < this.hint.until) {
      const m = this.hint.move;
      if (m.type === 'split') {
        this._placeRing(this.rings[0], m.a, 0xffb020, pulse);
        this._placeRing(this.rings[1], m.b, 0xffb020, pulse);
        this._placeRing(this.rings[2], m.peg, 0x28a745, pulse * 1.5);
      } else {
        this._placeRing(this.rings[0], m.from, 0xffb020, pulse);
        this._placeRing(this.rings[1], m.to, 0x28a745, pulse * 1.5);
      }
    } else if (this.hint) {
      this.hint = null;
    }

    if (this.drag) {
      const peg = this._nearestPeg(this.drag.cur);
      if (peg >= 0) {
        const legal = applyMoveToBands(this.engine.bands, this._dragToMove(this.drag, peg), this.engine.ctx);
        const ok = legal.ok || legal.reason === 'same_peg' || legal.reason === 'noop';
        this.snapRing.material.color.setHex(legal.ok ? 0x28a745 : ok ? 0x9aa0a6 : 0xd93025);
        const p = this._pegWorld(peg);
        this.snapRing.position.set(p.x, 0.045, p.z);
        this.snapRing.scale.setScalar(0.5 * this.ps * 1.4 + pulse * 0.02);
        this.snapRing.visible = true;
      } else {
        this.snapRing.visible = false;
      }
    }
  }

  _update(dt) {
    if (!this.paused) this.engine.tick(dt);
    if (this.engine.status !== this.lastStatus) {
      this.lastStatus = this.engine.status;
      if (this.engine.status !== 'playing') {
        this.drag = null; // EC-6: cancel any active drag when the round ends
        this.snapRing.visible = false;
      }
      this.hooks.onStatus(this.engine.status);
    }
    this._syncBands();
    this._syncRings(performance.now());

    this.shake = Math.max(0, this.shake - dt);
    this.boardGroup.position.x = this.shake > 0 ? Math.sin(performance.now() * 0.12) * 0.06 * (this.shake / 0.35) : 0;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.vy -= 7 * dt;
      p.m.position.x += p.vx * dt;
      p.m.position.y += p.vy * dt;
      p.m.position.z += p.vz * dt;
      p.life -= dt;
      if (p.life <= 0 || p.m.position.y < -0.1) {
        this.boardGroup.remove(p.m);
        this.particles.splice(i, 1);
      }
    }
    this.hooks.onFrame();
  }

  _loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - this._lastTs) / 1000));
    this._lastTs = ts;
    this._update(dt);
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame((t) => this._loop(t));
  }
}
