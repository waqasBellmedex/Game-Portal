import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA } from '../core/PithooEngine.js';

const INK_COLOR = new THREE.Color('#2a1526');
const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();

const TOON_GRAD = (() => {
  const t = new THREE.DataTexture(new Uint8Array([122, 198, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
})();

const TOON_VC = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: TOON_GRAD });
const GLOW_VC = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });

const OUTLINE_MAT = new THREE.ShaderMaterial({
  uniforms: { uColor: { value: INK_COLOR }, uThickness: { value: 0.03 } },
  vertexShader: `
    uniform float uThickness;
    void main() {
      vec3 p = position + normalize(normal) * uThickness;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: `
    uniform vec3 uColor;
    void main() { gl_FragColor = vec4(uColor, 1.0); }`,
  side: THREE.BackSide,
});

function addOutline(mesh, thickness = 0.028) {
  const mat = thickness === 0.03 ? OUTLINE_MAT : OUTLINE_MAT.clone();
  if (thickness !== 0.03) mat.uniforms.uThickness.value = thickness;
  const out = new THREE.Mesh(mesh.geometry, mat);
  out.renderOrder = -1;
  mesh.add(out);
  return out;
}

const PRIMS = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
  sph: new THREE.SphereGeometry(0.5, 14, 12),
  cone: new THREE.ConeGeometry(0.5, 1, 12),
  hemi: new THREE.SphereGeometry(0.5, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
  tor: new THREE.TorusGeometry(0.5, 0.16, 10, 18),
  tap: new THREE.CylinderGeometry(0.42, 0.55, 1, 12),
  blob: new THREE.IcosahedronGeometry(0.5, 1),
};

function capGeo(r, h) {
  return new THREE.CapsuleGeometry(r, h, 5, 10);
}

function lathe(pts, seg = 14) {
  return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
}

class Bake {
  constructor() {
    this.gs = [];
    this.tx = 0;
    this.ty = 0;
    this.tz = 0;
    this.ry = 0;
  }
  at(x, y, z, ry = 0) {
    this.tx = x; this.ty = y; this.tz = z; this.ry = ry;
    return this;
  }
  reset() {
    this.tx = this.ty = this.tz = this.ry = 0;
    return this;
  }
  add(kind, color, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
    const src = typeof kind === 'string' ? PRIMS[kind] : kind;
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (g.attributes.uv) g.deleteAttribute('uv');
    _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
    g.applyMatrix4(_m);
    if (this.ry || this.tx || this.ty || this.tz) {
      _m.compose(_v.set(this.tx, this.ty, this.tz), _q.setFromEuler(_e.set(0, this.ry, 0)), _s.set(1, 1, 1));
      g.applyMatrix4(_m);
    }
    _c.set(color);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.gs.push(g);
    return this;
  }
  box(c, x, y, z, w, h, d, ry = 0, rx = 0, rz = 0) { return this.add('box', c, x, y, z, w, h, d, rx, ry, rz); }
  cyl(c, x, y, z, r, h, rx = 0, rz = 0) { return this.add('cyl', c, x, y, z, r * 2, h, r * 2, rx, 0, rz); }
  sph(c, x, y, z, r, sy = 1, sz = 1) { return this.add('sph', c, x, y, z, r * 2, r * 2 * sy, r * 2 * sz); }
  mesh(mat = TOON_VC, cast = true, recv = true, outline = true) {
    const merged = mergeGeometries(this.gs, false);
    this.gs.forEach((g) => g.dispose());
    this.gs = [];
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = cast;
    m.receiveShadow = recv;
    if (outline) addOutline(m, 0.025);
    return m;
  }
}

function makeSkyDome(top, mid, bot) {
  const g = new THREE.SphereGeometry(85, 24, 16);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const cTop = new THREE.Color(top);
  const cMid = new THREE.Color(mid);
  const cBot = new THREE.Color(bot);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = THREE.MathUtils.clamp((pos.getY(i) / 85 + 0.12) / 1.12, 0, 1);
    if (y < 0.42) tmp.copy(cBot).lerp(cMid, y / 0.42);
    else tmp.copy(cMid).lerp(cTop, (y - 0.42) / 0.58);
    col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.Mesh(
    g,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })
  );
}

function makeBrickRoadTexture(cA, cB, night) {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 512;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = night ? '#48343d' : '#a86942';
  ctx.fillRect(0, 0, 512, 512);
  const rows = 12;
  const cols = 6;
  const bw = 512 / cols;
  const bh = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? cA : cB;
      ctx.fillRect(c * bw + off + 3, r * bh + 3, bw - 6, bh - 6);
      ctx.fillStyle = 'rgba(255,244,218,0.12)';
      ctx.fillRect(c * bw + off + 4, r * bh + 4, bw - 8, 5);
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4.5, 4.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTapeBallMesh() {
  const g = new THREE.Group();
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#c8f12e';
  ctx.fillRect(0, 0, 128, 128);
  // Iconic red Pakistani electrical tape strips wrapped around tennis ball!
  ctx.fillStyle = '#e8352e';
  ctx.fillRect(0, 48, 128, 22);
  ctx.fillStyle = '#ff5733';
  ctx.fillRect(0, 54, 128, 8);
  ctx.save();
  ctx.translate(64, 64);
  ctx.rotate(0.55);
  ctx.fillStyle = '#d92626';
  ctx.fillRect(-75, -10, 150, 20);
  ctx.restore();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(0.21, 16, 14),
    new THREE.MeshToonMaterial({ map: tex, gradientMap: TOON_GRAD })
  );
  ball.castShadow = true;
  addOutline(ball, 0.024);
  g.add(ball);
  return g;
}

function buildKidRig(opts) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const skin = opts.skin || '#c98a5c';
  const kurta = opts.kurta || '#1ca8b8';
  const trim = opts.trim || '#ffcf3d';
  const pants = opts.pants || '#1d5b7a';
  const shoes = opts.shoes || '#ff6b35';
  const hair = opts.hair || '#24121f';

  const torsoB = new Bake();
  torsoB.add(
    lathe([[0, 0], [0.24, 0], [0.26, 0.05], [0.22, 0.28], [0.2, 0.5], [0.1, 0.58], [0, 0.6]]),
    kurta, 0, 0.36, 0, 1, 1, 1
  );
  torsoB.box(trim, 0, 0.86, 0.14, 0.14, 0.14, 0.05);
  torsoB.box(trim, 0, 0.4, 0, 0.46, 0.04, 0.46);
  body.add(torsoB.mesh(TOON_VC));

  const makeLeg = (side) => {
    const g = new THREE.Group();
    g.position.set(side * 0.11, 0.36, 0);
    const b = new Bake();
    b.add(capGeo(0.075, 0.17), pants, 0, -0.15, 0, 1, 1, 1);
    b.add('sph', shoes, 0, -0.31, 0.05, 0.19, 0.12, 0.27);
    b.box('#ffffff', 0, -0.35, 0.05, 0.17, 0.035, 0.24);
    g.add(b.mesh(TOON_VC));
    body.add(g);
    return g;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  const makeArm = (side) => {
    const g = new THREE.Group();
    g.position.set(side * 0.24, 0.84, 0);
    const b = new Bake();
    b.add(capGeo(0.065, 0.2), kurta, 0, -0.14, 0, 1, 1, 1);
    b.sph(skin, 0, -0.3, 0, 0.074);
    g.add(b.mesh(TOON_VC));
    body.add(g);
    return g;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  const head = new THREE.Group();
  head.position.set(0, 1.18, 0);
  const hb = new Bake();
  hb.sph(skin, 0, 0, 0, 0.275, 0.98, 0.96);
  hb.sph(skin, -0.26, -0.02, 0, 0.05);
  hb.sph(skin, 0.26, -0.02, 0, 0.05);
  hb.add('hemi', hair, 0, 0.03, -0.03, 0.59, 0.59, 0.59, -0.35);
  hb.sph(hair, -0.11, 0.24, 0.06, 0.09, 0.7, 1.1);
  hb.sph(hair, 0.07, 0.26, 0.11, 0.085, 0.75, 1.0);
  for (const s of [-1, 1]) {
    hb.sph('#ffffff', s * 0.095, 0.025, 0.235, 0.062, 1.1, 0.55);
    hb.sph('#24121f', s * 0.095, 0.025, 0.265, 0.035);
    hb.sph('#ffffff', s * 0.085, 0.042, 0.29, 0.012);
  }
  hb.sph('#9e2a3b', 0, -0.11, 0.245, 0.046, 0.45, 0.5);
  if (opts.headband) {
    hb.add('tor', opts.headband, 0, 0.13, 0, 0.55, 0.55, 0.24, Math.PI / 2);
  }
  head.add(hb.mesh(TOON_VC));
  body.add(head);

  return { root, body, legL, legR, armL, armR, head };
}

function buildAuntyRig() {
  const root = new THREE.Group();
  const b = new Bake();
  b.add(lathe([[0, 0], [0.3, 0], [0.33, 0.35], [0.25, 0.65], [0.12, 0.75], [0, 0.78]]), '#d94c8a', 0, 0.15, 0, 1, 1, 1);
  b.sph('#c98a5c', 0, 1.15, 0, 0.27);
  b.add('hemi', '#b03476', 0, 1.18, -0.02, 0.62, 0.64, 0.64, -0.1);
  for (const s of [-1, 1]) {
    b.sph('#ffffff', s * 0.09, 1.18, 0.24, 0.055);
    b.sph('#24121f', s * 0.09, 1.18, 0.27, 0.03);
    b.add('tor', '#24121f', s * 0.1, 1.18, 0.26, 0.14, 0.14, 0.2);
  }
  b.sph('#8c2230', 0, 1.04, 0.24, 0.055, 0.8, 0.5);
  root.add(b.mesh(TOON_VC));

  const armR = new THREE.Group();
  armR.position.set(0.28, 0.85, 0.06);
  const ab = new Bake();
  ab.add(capGeo(0.07, 0.24), '#d94c8a', 0, 0.14, 0.05, 1, 1, 1, -0.4);
  ab.sph('#c98a5c', 0, 0.32, 0.12, 0.075);
  // Iconic Pink Chappal in Aunty's raised hand!
  ab.box('#ff5c9e', 0, 0.44, 0.14, 0.14, 0.28, 0.05, 0, 0.2, 0.2);
  ab.box('#ffcf3d', 0, 0.46, 0.17, 0.12, 0.06, 0.04);
  armR.add(ab.mesh(TOON_VC));
  root.add(armR);

  return { root, armR };
}

function buildRickshawMesh() {
  const g = new THREE.Group();
  const b = new Bake();
  // Classic green & yellow Pakistani Qingqi / Tuk-Tuk Rickshaw!
  b.box('#188c4b', 0, 0.62, 0, 2.05, 0.72, 1.12);
  b.box('#ffcf3d', 0, 0.96, 0, 2.1, 0.16, 1.16);
  b.box('#2a1c2e', -0.05, 1.38, 0, 1.85, 0.68, 1.08);
  b.box('#e8352e', 0.92, 0.72, 0, 0.28, 0.55, 0.92);
  b.box('#7fd4ff', 0.95, 1.18, 0, 0.08, 0.38, 0.82);
  b.cyl('#fff3b0', 1.06, 0.62, 0, 0.12, 0.08, 0, Math.PI / 2);
  // Truck-art painted decorative flowers
  b.sph('#ff5f9e', -0.35, 0.64, 0.57, 0.12);
  b.sph('#ffcf3d', -0.35, 0.64, 0.6, 0.06);
  b.sph('#ff5f9e', -0.35, 0.64, -0.57, 0.12);
  // 3 chunky wheels
  b.cyl('#241526', 0.82, 0.24, 0, 0.24, 0.18, Math.PI / 2);
  b.cyl('#241526', -0.68, 0.24, 0.56, 0.24, 0.16, Math.PI / 2);
  b.cyl('#241526', -0.68, 0.24, -0.56, 0.24, 0.16, Math.PI / 2);
  g.add(b.mesh(TOON_VC));
  return g;
}

function buildSheruDogRig() {
  const root = new THREE.Group();
  const b = new Bake();
  // Warm golden-orange mohalla street dog ("Sheru")
  b.add(capGeo(0.18, 0.36), '#e68e35', 0, 0.36, 0, 1, 1, 1, Math.PI / 2);
  b.sph('#f6b868', 0, 0.55, 0.3, 0.19);
  b.sph('#fff1d6', 0, 0.49, 0.44, 0.11, 0.8, 1.1);
  b.sph('#24121f', 0, 0.54, 0.53, 0.045);
  // Floppy ears
  b.box('#a85824', -0.17, 0.52, 0.26, 0.07, 0.2, 0.12, 0, 0.1, 0.3);
  b.box('#a85824', 0.17, 0.52, 0.26, 0.07, 0.2, 0.12, 0, 0.1, -0.3);
  // Eyes & happy tongue
  for (const s of [-1, 1]) {
    b.sph('#ffffff', s * 0.07, 0.6, 0.43, 0.04);
    b.sph('#24121f', s * 0.07, 0.6, 0.46, 0.025);
  }
  b.box('#ff5f9e', 0, 0.42, 0.48, 0.07, 0.11, 0.04, 0, 0.35);
  // 4 paws
  for (const [lx, lz] of [[-0.12, 0.18], [0.12, 0.18], [-0.12, -0.18], [0.12, -0.18]]) {
    b.cyl('#d47824', lx, 0.14, lz, 0.055, 0.26);
  }
  root.add(b.mesh(TOON_VC));

  const tail = new THREE.Group();
  tail.position.set(0, 0.42, -0.28);
  const tb = new Bake();
  tb.add(capGeo(0.045, 0.22), '#e68e35', 0, 0.14, -0.06, 1, 1, 1, -0.5);
  tail.add(tb.mesh(TOON_VC));
  root.add(tail);

  return { root, tail };
}

function buildChappalMesh() {
  const g = new THREE.Group();
  const b = new Bake();
  b.box('#ff5c9e', 0, 0, 0, 0.24, 0.07, 0.48);
  b.box('#ffcf3d', 0, 0.05, 0.06, 0.22, 0.06, 0.12);
  g.add(b.mesh(TOON_VC));
  return g;
}

const STONE_COLORS = ['#2fa84f', '#d9468f', '#2e7dd1', '#f07c26', '#f7c92a', '#24b5b0', '#e8352e'];

export class PithooWorld {
  constructor(canvas, config) {
    this.canvas = canvas;
    this.config = config;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 160);
    this.camPos = new THREE.Vector3(0, 8.8, 9.5);
    this.camLook = new THREE.Vector3(0, 0.5, -0.2);

    this.hemi = new THREE.HemisphereLight('#fff5dc', '#c98b5b', 0.95);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight('#fff3d1', 1.35);
    this.sun.position.set(7.5, 13.5, 7.0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.left = -9;
    this.sun.shadow.camera.right = 9;
    this.sun.shadow.camera.top = 9;
    this.sun.shadow.camera.bottom = -9;
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.sun);

    this.staticGroup = null;
    this.skyDome = null;
    this.themeIndex = -1;
    this.time = 0;
    this.shake = 0;
    this.width = 800;
    this.height = 600;

    // Ground raycast plane for tap-to-move / Fielding throws
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();

    // Dynamic objects
    this.playerRig = null;
    this.playerOutfitId = null;
    this.rivalRigs = new Map();
    this.buddyRigs = new Map();
    this.stoneMeshes = [];
    this.stoneRings = [];
    this.fieldingBallMeshes = [];
    this.flyingCoins = [];
    this.particles = [];

    this._buildDynamicActors();
    this.setTheme(0);
    this.ensurePlayer('teal');
    this.resize();
  }

  _buildDynamicActors() {
    // 7 colorful chunky Pithoo stones + golden pickup glow rings
    for (let i = 0; i < ARENA.stoneCount; i++) {
      const r = 0.44 - i * 0.038;
      const g = new THREE.Group();
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.92, r, 0.11, 10),
        new THREE.MeshToonMaterial({ color: STONE_COLORS[i % STONE_COLORS.length], gradientMap: TOON_GRAD })
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      addOutline(mesh, 0.022);
      g.add(mesh);
      this.scene.add(g);
      this.stoneMeshes.push(g);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r + 0.08, r + 0.2, 22),
        new THREE.MeshBasicMaterial({ color: '#ffd43b', transparent: true, opacity: 0.85, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      this.scene.add(ring);
      this.stoneRings.push(ring);
    }

    // Center chalk circle highlight ring
    this.chalkRing = new THREE.Mesh(
      new THREE.RingGeometry(ARENA.circleRadius - 0.09, ARENA.circleRadius + 0.06, 40),
      new THREE.MeshBasicMaterial({ color: '#fffdf7', transparent: true, opacity: 0.94, side: THREE.DoubleSide })
    );
    this.chalkRing.rotation.x = -Math.PI / 2;
    this.chalkRing.position.set(0, 0.025, 0);
    this.scene.add(this.chalkRing);

    // Player shadow/status aura ring (teal normal, gold Garam/Dodge!)
    this.playerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.58, 28),
      new THREE.MeshBasicMaterial({ color: '#06d6a0', transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    this.playerRing.rotation.x = -Math.PI / 2;
    this.playerRing.position.y = 0.035;
    this.scene.add(this.playerRing);

    // Click-to-Auto-Run 3D Destination Ring (gold on clicked stone/circle, cyan on ground)
    this.targetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.48, 26),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    this.targetRing.rotation.x = -Math.PI / 2;
    this.targetRing.position.y = 0.048;
    this.targetRing.visible = false;
    this.scene.add(this.targetRing);

    // Primary Tape-Ball + Comet Trail
    this.ballMesh = makeTapeBallMesh();
    this.scene.add(this.ballMesh);

    this.trailMeshes = Array.from({ length: 8 }, (_, idx) => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(0.16 * (1 - idx * 0.09), 10, 8),
        new THREE.MeshBasicMaterial({ color: '#ffcf3d', transparent: true, opacity: 0.55 - idx * 0.05 })
      );
      m.visible = false;
      this.scene.add(m);
      return m;
    });

    // Rival Red Aim Telegraph Line
    const aimGeo = new THREE.PlaneGeometry(0.24, 1);
    aimGeo.translate(0, 0.5, 0);
    aimGeo.rotateX(-Math.PI / 2);
    this.aimBeam = new THREE.Mesh(
      aimGeo,
      new THREE.MeshBasicMaterial({ color: '#ff3b30', transparent: true, opacity: 0.65, side: THREE.DoubleSide })
    );
    this.aimBeam.visible = false;
    this.scene.add(this.aimBeam);

    // Aunty Rig on left upstairs balcony
    this.auntyRig = buildAuntyRig();
    this.auntyRig.root.position.set(-2.35, 3.05, -4.05);
    this.auntyRig.root.rotation.y = 0.35;
    this.scene.add(this.auntyRig.root);

    // Flying Pink Chappal + Target Warning Ring + Water Puddle
    this.chappalMesh = buildChappalMesh();
    this.chappalMesh.visible = false;
    this.scene.add(this.chappalMesh);

    this.chappalWarn = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 0.95, 28),
      new THREE.MeshBasicMaterial({ color: '#ff3b30', transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    this.chappalWarn.rotation.x = -Math.PI / 2;
    this.chappalWarn.position.y = 0.04;
    this.chappalWarn.visible = false;
    this.scene.add(this.chappalWarn);

    this.puddleMesh = new THREE.Mesh(
      new THREE.CircleGeometry(1.1, 24),
      new THREE.MeshToonMaterial({ color: '#38bdf8', transparent: true, opacity: 0.72, gradientMap: TOON_GRAD })
    );
    this.puddleMesh.rotation.x = -Math.PI / 2;
    this.puddleMesh.position.y = 0.028;
    this.puddleMesh.visible = false;
    this.scene.add(this.puddleMesh);

    // Moving Green Tuk-Tuk Rickshaw
    this.rickshawMesh = buildRickshawMesh();
    this.rickshawMesh.visible = false;
    this.scene.add(this.rickshawMesh);

    // Sheru the Mohalla Street Dog
    this.sheruRig = buildSheruDogRig();
    this.sheruRig.root.visible = false;
    this.scene.add(this.sheruRig.root);

    // Instanced cartoon dust/spark particles
    this.maxParticles = 120;
    this.pMesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.14, 0),
      new THREE.MeshBasicMaterial({ color: '#ffffff' }),
      this.maxParticles
    );
    this.pMesh.frustumCulled = false;
    const zMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.maxParticles; i++) {
      this.pMesh.setMatrixAt(i, zMat);
      this.pMesh.setColorAt(i, _c.set('#ffffff'));
    }
    this.scene.add(this.pMesh);
  }

  ensurePlayer(outfitId) {
    if (this.playerOutfitId === outfitId && this.playerRig) return;
    if (this.playerRig) this.scene.remove(this.playerRig.root);
    const outfit = this.config.outfits.find((o) => o.id === outfitId) || this.config.outfits[0];
    this.playerRig = buildKidRig({
      kurta: outfit.kurta,
      trim: outfit.trim,
      pants: outfit.pants,
      shoes: outfit.shoes,
      headband: outfit.id === 'cricket' ? '#ffd43b' : null,
    });
    this.playerOutfitId = outfitId;
    this.scene.add(this.playerRig.root);
  }

  setTheme(idx) {
    const safeIdx = Math.max(0, Math.min(this.config.themes.length - 1, idx));
    if (safeIdx === this.themeIndex) return;
    this.themeIndex = safeIdx;
    const t = this.config.themes[safeIdx];
    const night = Boolean(t.night);

    if (this.skyDome) this.scene.remove(this.skyDome);
    this.skyDome = makeSkyDome(t.skyTop, t.skyMid, t.skyBot);
    this.scene.add(this.skyDome);

    this.scene.fog = new THREE.Fog(t.fog, 22, 54);
    this.sun.color.set(t.sun);
    this.sun.intensity = t.sunIntensity;
    this.hemi.color.set(t.hemiSky);
    this.hemi.groundColor.set(t.hemiGround);

    if (this.staticGroup) this.scene.remove(this.staticGroup);
    const group = new THREE.Group();
    const b = new Bake();
    const gl = new Bake();

    // Sunlit Brick Gali Floor
    const roadTex = makeBrickRoadTexture(t.brickA, t.brickB, night);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 16),
      new THREE.MeshToonMaterial({ map: roadTex, gradientMap: TOON_GRAD })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    group.add(floor);

    // Sidewalk curbs bordering the gali
    b.box(night ? '#64546b' : '#d6c3a5', -5.45, 0.12, 0, 1.3, 0.24, 13);
    b.box(night ? '#64546b' : '#d6c3a5', 5.45, 0.12, 0, 1.3, 0.24, 13);
    b.box(night ? '#64546b' : '#d6c3a5', 0, 0.12, -4.35, 13, 0.24, 1.4);

    // Back Mohalla Houses (including Aunty's decorative balcony!)
    const wallA = night ? '#594a78' : '#f2d9b1';
    const wallB = night ? '#4c577d' : '#e8a87c';
    const wallC = night ? '#694e7a' : '#f0c99a';
    const trimC = night ? '#d9ccf0' : '#fff6e4';

    // Left-back house (Aunty's House!)
    b.box(wallA, -3.1, 3.6, -6.2, 5.2, 7.2, 3.6);
    b.box(trimC, -3.1, 7.25, -6.2, 5.4, 0.22, 3.8);
    // Wooden carved door
    b.box('#7a4326', -4.2, 1.2, -4.35, 1.25, 2.2, 0.16);
    b.box('#5c2e19', -4.2, 1.2, -4.25, 0.95, 1.9, 0.1);
    // Aunty's Upstairs Balcony (jharokha style!)
    b.box('#9e5932', -2.35, 2.95, -4.05, 2.3, 0.22, 1.15);
    b.box('#7a4326', -2.35, 3.45, -3.52, 2.3, 0.85, 0.12);
    for (let x = -3.3; x <= -1.4; x += 0.38) {
      b.box('#ffcf3d', x, 3.45, -3.45, 0.08, 0.72, 0.08);
    }
    b.box(night ? '#ffc861' : '#4a2433', -2.35, 4.35, -4.38, 1.35, 1.5, 0.12);
    // Green balcony awning
    b.box('#e85d38', -2.35, 5.2, -3.85, 2.45, 0.12, 1.15, 0, 0.24, 0);

    // Center-back Terracotta Mohalla House
    b.box(wallB, 2.0, 3.3, -6.4, 5.4, 6.6, 3.6);
    b.box(trimC, 2.0, 6.65, -6.4, 5.6, 0.22, 3.8);
    // Shop shutter + striped awning
    b.box('#546e7a', 1.6, 1.15, -4.55, 2.3, 2.1, 0.14);
    for (let i = 0; i < 6; i++) {
      b.box(i % 2 === 0 ? '#2fa84f' : '#fff6df', 0.65 + i * 0.38, 2.35, -4.15, 0.38, 0.1, 0.95, 0, 0.26, 0);
    }
    for (const wx of [0.8, 3.1]) {
      b.box(trimC, wx, 4.45, -4.56, 1.1, 1.35, 0.15);
      (night ? gl : b).box(night ? '#ffd470' : '#4f2936', wx, 4.45, -4.48, 0.82, 1.05, 0.1);
    }

    // Side Mohalla Walls framing the gali cleanly
    b.box(wallC, -7.2, 2.8, 0.2, 2.4, 5.6, 11.5);
    b.box(wallA, 7.2, 2.8, 0.2, 2.4, 5.6, 11.5);

    // Parked side wooden Charpai & Potted Plants
    b.at(-5.2, 0, 2.4, 0.08);
    b.box('#8c5128', 0, 0.38, 0, 0.85, 0.1, 1.55);
    b.box('#d6b27c', 0, 0.44, 0, 0.72, 0.05, 1.4);
    for (const [lx, lz] of [[-0.36, -0.68], [0.36, -0.68], [-0.36, 0.68], [0.36, 0.68]]) {
      b.cyl('#6e3b1b', lx, 0.19, lz, 0.045, 0.38);
    }
    b.reset();

    for (const [px, pz] of [[-5.1, -2.5], [4.95, -2.6], [5.15, 1.8]]) {
      b.at(px, 0, pz);
      b.add('tap', '#c8643c', 0, 0.24, 0, 0.46, 0.48, 0.46, Math.PI);
      b.add('blob', '#4d9e3f', 0, 0.68, 0, 0.6, 0.56, 0.6);
      b.reset();
    }

    // Festive Triangular Street Bunting Flags & String Lights across the Gali!
    const flagCols = ['#e8352e', '#ffb81c', '#1c7fb8', '#2fa84f', '#ff5f9e'];
    for (let i = 0; i <= 14; i++) {
      const u = i / 14;
      const fx = -5.8 + u * 11.6;
      const fy = 4.65 - Math.sin(u * Math.PI) * 0.55;
      const fz = -3.1 + Math.sin(u * Math.PI) * 0.75;
      b.add('cone', flagCols[i % flagCols.length], fx, fy, fz, 0.32, 0.38, 0.06, Math.PI);
      if (i % 2 === 0) gl.sph(night ? '#ffe48a' : '#fff3b8', fx, fy + 0.17, fz + 0.04, night ? 0.11 : 0.075);
    }

    // Floodlight poles at Raat Cup!
    if (night) {
      for (const sx of [-5.2, 5.2]) {
        b.cyl('#4b5563', sx, 2.6, -3.5, 0.08, 5.2);
        gl.box('#fff3c4', sx, 5.15, -3.35, 0.65, 0.25, 0.2);
      }
    }

    group.add(b.mesh(TOON_VC, true, true));
    group.add(gl.mesh(GLOW_VC, false, false, false));
    this.staticGroup = group;
    this.scene.add(group);
  }

  resize() {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    this.width = Math.max(300, Math.round(rect?.width || window.innerWidth));
    this.height = Math.max(300, Math.round(rect?.height || window.innerHeight));
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  screenToGround(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const out = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, out)) {
      return { x: out.x, z: out.z };
    }
    return null;
  }

  projectToScreen(wx, wy, wz) {
    _v.set(wx, wy, wz).project(this.camera);
    return {
      x: (_v.x * 0.5 + 0.5) * this.width,
      y: (-_v.y * 0.5 + 0.5) * this.height,
      visible: _v.z < 1,
    };
  }

  spawnBurst(x, y, z, color = '#ffcf3d', count = 14) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.maxParticles) this.particles.shift();
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 3.4;
      this.particles.push({
        x, y, z,
        vx: Math.cos(ang) * spd,
        vy: 1.8 + Math.random() * 3.2,
        vz: Math.sin(ang) * spd,
        life: 0.42 + Math.random() * 0.28,
        maxLife: 0.65,
        color,
        scale: 0.7 + Math.random() * 0.9,
      });
    }
  }

  spawnFlyingCoins(wx, wy, wz, count = 5) {
    const geo = new THREE.CylinderGeometry(0.16, 0.16, 0.05, 12);
    const mat = new THREE.MeshToonMaterial({ color: '#ffd43b', gradientMap: TOON_GRAD });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = Math.PI / 2;
      m.position.set(wx + (Math.random() - 0.5) * 0.4, wy, wz + (Math.random() - 0.5) * 0.4);
      this.scene.add(m);
      this.flyingCoins.push({ mesh: m, sx: m.position.x, sy: m.position.y, sz: m.position.z, t: -i * 0.05, dur: 0.58 });
    }
  }

  addShake(amount = 0.25) {
    this.shake = Math.min(0.65, this.shake + amount);
  }

  _syncRigs(engine, dt) {
    // Sync rivals
    const activeRivalIds = new Set(engine.rivals.map((r) => r.id));
    for (const [id, rig] of this.rivalRigs.entries()) {
      if (!activeRivalIds.has(id)) {
        this.scene.remove(rig.root);
        this.rivalRigs.delete(id);
      }
    }
    for (const r of engine.rivals) {
      let rig = this.rivalRigs.get(r.id);
      if (!rig) {
        rig = buildKidRig({ kurta: r.shirt, trim: '#fff5dc', pants: '#2c2e47', shoes: '#ffd43b' });
        this.scene.add(rig.root);
        this.rivalRigs.set(r.id, rig);
      }
      rig.root.position.set(r.x, 0, r.z);
      rig.root.rotation.y = r.facing;
      if (r.knockdownTimer > 0 || r.out) {
        rig.body.rotation.x = -Math.PI * 0.48;
        rig.body.position.y = 0.24;
      } else {
        rig.body.rotation.x = 0;
        rig.body.position.y = 0;
        const swing = Math.hypot(r.vx, r.vz) > 0.2 ? Math.sin(r.animPhase) * 0.65 : 0;
        rig.legL.rotation.x = swing;
        rig.legR.rotation.x = -swing;
        rig.armL.rotation.x = -swing * 0.8;
        rig.armR.rotation.x = r.aimTimer > 0 ? -2.3 : swing * 0.8;
      }
    }

    // Sync AI buddies
    const activeBuddyIds = new Set(engine.buddies.map((b) => b.id));
    for (const [id, rig] of this.buddyRigs.entries()) {
      if (!activeBuddyIds.has(id)) {
        this.scene.remove(rig.root);
        this.buddyRigs.delete(id);
      }
    }
    for (const b of engine.buddies) {
      let rig = this.buddyRigs.get(b.id);
      if (!rig) {
        rig = buildKidRig({ kurta: b.shirt, trim: '#ffcf3d', pants: '#1e3a5f', shoes: '#ffffff', headband: '#06d6a0' });
        this.scene.add(rig.root);
        this.buddyRigs.set(b.id, rig);
      }
      rig.root.position.set(b.x, 0, b.z);
      rig.root.rotation.y = b.facing;
      const swing = Math.hypot(b.vx, b.vz) > 0.2 ? Math.sin(b.animPhase) * 0.65 : 0;
      rig.legL.rotation.x = swing;
      rig.legR.rotation.x = -swing;
      rig.armL.rotation.x = -swing;
      rig.armR.rotation.x = swing;
    }

    // Sync Fielding extra balls
    while (this.fieldingBallMeshes.length < engine.fieldingBalls.length) {
      const m = makeTapeBallMesh();
      this.scene.add(m);
      this.fieldingBallMeshes.push(m);
    }
    this.fieldingBallMeshes.forEach((m, idx) => {
      const fb = engine.fieldingBalls[idx];
      if (fb) {
        m.visible = true;
        m.position.set(fb.x, fb.y, fb.z);
        m.rotation.x += dt * 16;
      } else {
        m.visible = false;
      }
    });
  }

  render(engine, dt) {
    this.time += dt;
    this.setTheme(engine.match.theme || 0);
    this.ensurePlayer(engine.save.outfit);
    this._syncRigs(engine, dt);

    // Sync Player Hero Rig
    const p = engine.player;
    const pr = this.playerRig;
    pr.root.position.set(p.x, 0, p.z);
    pr.root.rotation.y = p.facing;
    if (p.dodgeTimer > 0) {
      // Iconic heroic sideways/forward dive pose!
      pr.body.rotation.x = 0.85;
      pr.body.position.y = 0.32;
      pr.armL.rotation.x = -2.4;
      pr.armR.rotation.x = -2.4;
    } else if (engine.phase === 'victory') {
      // Celebratory PITHOO GOL GARAM jump!
      pr.body.rotation.x = 0;
      pr.body.position.y = Math.abs(Math.sin(this.time * 9)) * 0.65;
      pr.armL.rotation.x = -2.8;
      pr.armR.rotation.x = -2.8;
    } else {
      pr.body.rotation.x = 0;
      pr.body.position.y = engine.auntyPanicTimer > 0 ? -0.18 : 0;
      const moving = Math.hypot(p.vx, p.vz) > 0.2;
      const swing = moving ? Math.sin(p.animPhase) * 0.72 : 0;
      pr.legL.rotation.x = swing;
      pr.legR.rotation.x = -swing;
      pr.armL.rotation.x = p.carrying.length > 0 ? -1.1 : -swing * 0.85;
      pr.armR.rotation.x = p.carrying.length > 0 ? -1.1 : swing * 0.85;
    }
    // Flash slightly during hit i-frames
    pr.root.visible = p.invulnTimer <= 0 || Math.floor(this.time * 16) % 2 === 0;

    // Player aura ring
    this.playerRing.position.set(p.x, 0.035, p.z);
    if (engine.garamTimer > 0 || p.dodgeTimer > 0 || p.dodgeGraceTimer > 0) {
      this.playerRing.material.color.set('#ffd43b');
      const sc = 1.18 + Math.sin(this.time * 14) * 0.1;
      this.playerRing.scale.set(sc, sc, 1);
    } else {
      this.playerRing.material.color.set('#06d6a0');
      this.playerRing.scale.set(1, 1, 1);
    }

    // Click-to-Auto-Run target indicator ring
    if (engine.phase === 'scramble' && p.targetX !== null && p.targetZ !== null) {
      this.targetRing.visible = true;
      this.targetRing.position.set(p.targetX, 0.048, p.targetZ);
      this.targetRing.material.color.set(p.targetKind === 'ground' ? '#38bdf8' : '#ffd43b');
      const tsc = 0.92 + Math.sin(this.time * 12) * 0.16;
      this.targetRing.scale.set(tsc, tsc, 1);
    } else {
      this.targetRing.visible = false;
    }

    // Sync 7 Pithoo Stones + golden pickup rings
    engine.stones.forEach((st, i) => {
      const m = this.stoneMeshes[i];
      const ring = this.stoneRings[i];
      m.position.set(st.x, st.y, st.z);
      if (st.state === 'ground') {
        ring.visible = true;
        ring.position.set(st.x, 0.03, st.z);
        const pulse = 1 + Math.sin(this.time * 6 + i) * 0.1;
        ring.scale.set(pulse, pulse, 1);
      } else {
        ring.visible = false;
      }
    });

    // Chalk circle pulse when player carries stone(s)
    const carryPulse = p.carrying.length > 0 ? 1 + Math.sin(this.time * 9) * 0.06 : 1;
    this.chalkRing.scale.set(carryPulse, carryPulse, 1);
    this.chalkRing.material.color.set(p.carrying.length > 0 ? '#ffd43b' : '#fffdf7');

    // Primary Tape-Ball & Comet Trail
    this.ballMesh.visible = engine.phase !== 'fielding' && engine.phase !== 'menu';
    this.ballMesh.position.set(engine.ball.x, engine.ball.y, engine.ball.z);
    if (engine.ball.state === 'flying' || engine.strikeFlight) {
      this.ballMesh.rotation.x += dt * 18;
      this.ballMesh.rotation.z += dt * 10;
    }
    this.trailMeshes.forEach((tm, idx) => {
      const pt = engine.ball.trail[engine.ball.trail.length - 1 - idx];
      if (engine.ball.state === 'flying' && pt) {
        tm.visible = true;
        tm.position.set(pt.x, pt.y, pt.z);
      } else {
        tm.visible = false;
      }
    });

    // Rival Red Aim Beam
    const aimingRival = engine.rivals.find((r) => r.aimTimer > 0 && !r.out);
    if (aimingRival && engine.phase === 'scramble') {
      const dx = aimingRival.aimX - aimingRival.x;
      const dz = aimingRival.aimZ - aimingRival.z;
      const dist = Math.max(0.5, Math.hypot(dx, dz));
      this.aimBeam.visible = true;
      this.aimBeam.position.set(aimingRival.x, 0.06, aimingRival.z);
      this.aimBeam.rotation.y = Math.atan2(dx, dz);
      this.aimBeam.scale.set(1, 1, dist);
      this.aimBeam.material.opacity = 0.45 + Math.sin(this.time * 24) * 0.25;
    } else {
      this.aimBeam.visible = false;
    }

    // Aunty Balcony Animation, Flying Chappal, & Water Puddle
    if (engine.aunty.mood !== 'idle') {
      this.auntyRig.armR.rotation.x = Math.sin(this.time * 18) * 0.65;
      this.auntyRig.root.position.y = 3.05 + Math.abs(Math.sin(this.time * 12)) * 0.1;
    } else {
      this.auntyRig.armR.rotation.x = Math.sin(this.time * 2) * 0.12;
      this.auntyRig.root.position.y = 3.05;
    }
    if (engine.aunty.chappal) {
      const ch = engine.aunty.chappal;
      this.chappalMesh.visible = true;
      this.chappalMesh.position.set(ch.x, ch.y, ch.z);
      this.chappalMesh.rotation.y += dt * 16;
      this.chappalMesh.rotation.x += dt * 10;
      this.chappalWarn.visible = true;
      this.chappalWarn.position.set(ch.tx, 0.04, ch.tz);
      const s = 0.75 + Math.sin(this.time * 18) * 0.15;
      this.chappalWarn.scale.set(s, s, 1);
    } else {
      this.chappalMesh.visible = false;
      this.chappalWarn.visible = false;
    }
    if (engine.aunty.puddle) {
      this.puddleMesh.visible = true;
      this.puddleMesh.position.set(engine.aunty.puddle.x, 0.028, engine.aunty.puddle.z);
    } else {
      this.puddleMesh.visible = false;
    }

    // Moving Green Tuk-Tuk Rickshaw
    if (engine.rickshaw.active) {
      this.rickshawMesh.visible = true;
      this.rickshawMesh.position.set(engine.rickshaw.x, Math.abs(Math.sin(this.time * 20)) * 0.03, engine.rickshaw.z);
      this.rickshawMesh.rotation.y = engine.rickshaw.dir > 0 ? 0 : Math.PI;
    } else {
      this.rickshawMesh.visible = false;
    }

    // Sheru the Mohalla Street Dog
    if (engine.sheru.active) {
      this.sheruRig.root.visible = true;
      this.sheruRig.root.position.set(engine.sheru.x, Math.abs(Math.sin(this.time * 18)) * 0.18, engine.sheru.z);
      this.sheruRig.root.rotation.y = Math.atan2(engine.sheru.vx, engine.sheru.vz);
      this.sheruRig.tail.rotation.z = Math.sin(this.time * 22) * 0.65;
    } else {
      this.sheruRig.root.visible = false;
    }

    // Update Particles
    const zMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.maxParticles; i++) {
      const pt = this.particles[i];
      if (!pt) {
        this.pMesh.setMatrixAt(i, zMat);
        continue;
      }
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        i--;
        continue;
      }
      pt.vy -= 9.5 * dt;
      pt.x += pt.vx * dt;
      pt.y = Math.max(0.05, pt.y + pt.vy * dt);
      pt.z += pt.vz * dt;
      const sc = pt.scale * Math.max(0, pt.life / pt.maxLife);
      _m.compose(_v.set(pt.x, pt.y, pt.z), _q.identity(), _s.set(sc, sc, sc));
      this.pMesh.setMatrixAt(i, _m);
      this.pMesh.setColorAt(i, _c.set(pt.color));
    }
    this.pMesh.instanceMatrix.needsUpdate = true;
    if (this.pMesh.instanceColor) this.pMesh.instanceColor.needsUpdate = true;

    // Update Flying Gold Coins
    for (let i = this.flyingCoins.length - 1; i >= 0; i--) {
      const fc = this.flyingCoins[i];
      fc.t += dt;
      if (fc.t < 0) continue;
      const u = Math.min(1, fc.t / fc.dur);
      fc.mesh.position.set(
        THREE.MathUtils.lerp(fc.sx, 3.8, u),
        THREE.MathUtils.lerp(fc.sy, 6.2, u) + Math.sin(u * Math.PI) * 1.1,
        THREE.MathUtils.lerp(fc.sz, -2.5, u)
      );
      fc.mesh.rotation.z += dt * 12;
      if (u >= 1) {
        this.scene.remove(fc.mesh);
        this.flyingCoins.splice(i, 1);
      }
    }

    // Smooth Responsive Camera (adapts beautifully to both 9:16 mobile & 16:10 desktop!)
    const portrait = this.width / this.height < 0.85;
    let tx = 0;
    let ty = portrait ? 10.6 : 8.1;
    let tz = portrait ? 11.4 : 8.8;
    let lx = 0;
    let ly = 0.65;
    let lz = portrait ? -0.35 : -0.45;

    if (engine.phase === 'strike') {
      ty = portrait ? 6.4 : 5.2;
      tz = portrait ? 9.8 : 8.2;
      ly = 1.05;
      lz = -1.2;
    } else if (engine.phase === 'scramble') {
      tx = p.x * (portrait ? 0.34 : 0.22);
      lx = p.x * 0.24;
      lz = p.z * 0.16 - 0.35;
      if (engine.slowMoTimer > 0) {
        ty -= 1.1;
        tz -= 1.2;
      }
    }

    const lerpAmt = 1 - Math.exp(-5.5 * dt);
    this.camPos.x = THREE.MathUtils.lerp(this.camPos.x, tx, lerpAmt);
    this.camPos.y = THREE.MathUtils.lerp(this.camPos.y, ty, lerpAmt);
    this.camPos.z = THREE.MathUtils.lerp(this.camPos.z, tz, lerpAmt);
    this.camLook.x = THREE.MathUtils.lerp(this.camLook.x, lx, lerpAmt);
    this.camLook.y = THREE.MathUtils.lerp(this.camLook.y, ly, lerpAmt);
    this.camLook.z = THREE.MathUtils.lerp(this.camLook.z, lz, lerpAmt);

    let sx = 0;
    let sy = 0;
    if (this.shake > 0) {
      sx = (Math.random() - 0.5) * this.shake;
      sy = (Math.random() - 0.5) * this.shake;
      this.shake = Math.max(0, this.shake - dt * 1.8);
    }
    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLook);

    this.renderer.render(this.scene, this.camera);
  }
}
