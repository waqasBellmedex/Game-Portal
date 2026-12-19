import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { STATIONS, TABLE_POSITIONS, normalizeHandItem } from '../core/CafeEngine.js';

const TAU = Math.PI * 2;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _v = new THREE.Vector3();

function prep(g) {
  const out = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(out.attributes)) {
    if (k !== 'position' && k !== 'normal') out.deleteAttribute(k);
  }
  return out;
}

const PRIMS = {
  box: prep(new THREE.BoxGeometry(1, 1, 1)),
  cyl: prep(new THREE.CylinderGeometry(0.5, 0.5, 1, 14)),
  tap: prep(new THREE.CylinderGeometry(0.35, 0.5, 1, 14)),
  cone: prep(new THREE.ConeGeometry(0.5, 1, 12)),
  sph: prep(new THREE.SphereGeometry(0.5, 14, 10)),
  hemi: prep(new THREE.SphereGeometry(0.5, 14, 7, 0, TAU, 0, Math.PI / 2)),
  tor: prep(new THREE.TorusGeometry(0.5, 0.14, 8, 18)),
  blob: prep(new THREE.IcosahedronGeometry(0.5, 1)),
};

function lathe(pts, segs = 14) {
  return prep(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), segs));
}

function capGeo(r, len) {
  return prep(new THREE.CapsuleGeometry(r, len, 3, 8));
}

class Bake {
  constructor() {
    this.list = [];
    this.origin = new THREE.Matrix4();
    this.hasOrigin = false;
  }

  at(x = 0, y = 0, z = 0, ry = 0, s = 1) {
    this.origin.compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)),
      new THREE.Vector3(s, s, s)
    );
    this.hasOrigin = true;
    return this;
  }

  reset() {
    this.hasOrigin = false;
    return this;
  }

  add(kind, color, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
    const g = (typeof kind === 'string' ? PRIMS[kind] : kind).clone();
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
    g.applyMatrix4(_m);
    if (this.hasOrigin) g.applyMatrix4(this.origin);
    _c.set(color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = _c.r;
      arr[i * 3 + 1] = _c.g;
      arr[i * 3 + 2] = _c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    this.list.push(g);
    return this;
  }

  box(c, x, y, z, w, h, d, ry = 0, rx = 0, rz = 0) {
    return this.add('box', c, x, y, z, w, h, d, rx, ry, rz);
  }

  cyl(c, x, y, z, r, h, rx = 0, rz = 0, ry = 0) {
    return this.add('cyl', c, x, y, z, r * 2, h, r * 2, rx, ry, rz);
  }

  sph(c, x, y, z, r, sy = 1, sz = 1) {
    return this.add('sph', c, x, y, z, r * 2, r * 2 * sy, r * 2 * sz);
  }

  mesh(mat, cast = true, recv = true) {
    if (!this.list.length) return new THREE.Group();
    const merged = mergeGeometries(this.list, false);
    this.list.forEach((g) => g.dispose());
    this.list = [];
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = cast;
    m.receiveShadow = recv;
    return m;
  }
}

function makeToonGrad() {
  const data = new Uint8Array([122, 122, 122, 255, 206, 206, 206, 255, 255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 3, 1);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

const TOON_GRAD = makeToonGrad();
const TOON_VC = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: TOON_GRAD });
const GLOW_VC = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });

function outlineMat(width = 0.028) {
  const m = new THREE.MeshBasicMaterial({ color: '#2a1526', side: THREE.BackSide });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `vec3 transformed = position + normalize(normal) * ${width.toFixed(4)};`
    );
  };
  return m;
}

function addOutline(group, width = 0.025) {
  const mat = outlineMat(width);
  const pairs = [];
  group.traverse((obj) => {
    if (obj.isMesh && !obj.userData.noOutline) pairs.push(obj);
  });
  for (const mesh of pairs) {
    const out = new THREE.Mesh(mesh.geometry, mat);
    out.position.copy(mesh.position);
    out.rotation.copy(mesh.rotation);
    out.scale.copy(mesh.scale);
    out.userData.noOutline = true;
    mesh.parent.add(out);
  }
}

function makeSignTexture(titleTop, titleBottom, bg, border, textColor, accentColor) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = border;
  x.fillRect(0, 0, 512, 256);
  x.fillStyle = bg;
  x.fillRect(14, 14, 484, 228);
  x.strokeStyle = accentColor;
  x.lineWidth = 6;
  x.strokeRect(24, 24, 464, 208);

  x.fillStyle = accentColor;
  for (const px of [44, 468]) {
    for (const py of [44, 212]) {
      x.beginPath();
      x.arc(px, py, 9, 0, TAU);
      x.fill();
    }
  }

  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = '400 72px Lalezar, sans-serif';
  x.lineWidth = 10;
  x.strokeStyle = '#2a1526';
  x.strokeText(titleTop, 256, 94, 430);
  x.fillStyle = textColor;
  x.fillText(titleTop, 256, 94, 430);

  x.font = '800 44px Lexend, sans-serif';
  x.lineWidth = 8;
  x.strokeText(titleBottom, 256, 178, 430);
  x.fillStyle = '#fff6df';
  x.fillText(titleBottom, 256, 178, 430);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeBrickTexture(palette) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = palette[2];
  x.fillRect(0, 0, 256, 256);
  let s = 19;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let row = 0; row < 8; row++) {
    for (let col = -1; col < 5; col++) {
      const bx = col * 64 + (row % 2) * 32 + 2;
      const by = row * 32 + 2;
      x.fillStyle = palette[Math.floor(rnd() * palette.length)];
      x.fillRect(bx, by, 60, 28);
      x.fillStyle = 'rgba(255,248,236,0.12)';
      x.fillRect(bx, by, 60, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeSkyDome(topHex, horHex) {
  const g = new THREE.SphereGeometry(70, 24, 12);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const top = new THREE.Color(topHex);
  const hor = new THREE.Color(horHex);
  for (let i = 0; i < pos.count; i++) {
    const t = Math.min(1, Math.max(0, (pos.getY(i) / 70) * 2.1));
    _c.copy(hor).lerp(top, Math.pow(t, 0.72));
    col[i * 3] = _c.r;
    col[i * 3 + 1] = _c.g;
    col[i * 3 + 2] = _c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.Mesh(
    g,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })
  );
}

function buildPerson(opts) {
  const root = new THREE.Group();
  const skin = opts.skin || '#c98a5c';
  const kurta = opts.kurta || '#7ecae6';
  const vest = opts.vest || '#c2186b';
  const trim = opts.trim || '#ffb81c';
  const pants = opts.pants || '#fff3dc';
  const hair = opts.hair || '#24121f';

  const bodyB = new Bake();
  bodyB.add(
    lathe([[0, 0], [0.27, 0], [0.29, 0.05], [0.24, 0.3], [0.21, 0.52], [0.11, 0.62], [0, 0.64]]),
    kurta, 0, 0.38, 0, 1, 1, 1
  );
  if (opts.hasVest !== false) {
    bodyB.box(vest, -0.13, 0.72, 0.12, 0.14, 0.42, 0.2);
    bodyB.box(vest, 0.13, 0.72, 0.12, 0.14, 0.42, 0.2);
    bodyB.box(vest, 0, 0.72, -0.1, 0.38, 0.42, 0.16);
    bodyB.box(trim, -0.07, 0.72, 0.22, 0.03, 0.42, 0.02);
    bodyB.box(trim, 0.07, 0.72, 0.22, 0.03, 0.42, 0.02);
  }
  if (opts.hasTie) bodyB.box('#d93829', 0, 0.75, 0.22, 0.07, 0.34, 0.03);
  root.add(bodyB.mesh(TOON_VC));

  const makeLeg = (side) => {
    const g = new THREE.Group();
    g.position.set(side * 0.11, 0.38, 0);
    const b = new Bake();
    b.add(capGeo(0.08, 0.18), pants, 0, -0.16, 0, 1, 1, 1);
    b.add('sph', '#4a2433', 0, -0.32, 0.05, 0.19, 0.12, 0.28);
    g.add(b.mesh(TOON_VC));
    root.add(g);
    return g;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  const makeArm = (side) => {
    const g = new THREE.Group();
    g.position.set(side * 0.25, 0.88, 0);
    const b = new Bake();
    b.add(capGeo(0.07, 0.22), kurta, 0, -0.16, 0, 1, 1, 1);
    b.sph(skin, 0, -0.33, 0, 0.078);
    g.add(b.mesh(TOON_VC));
    root.add(g);
    return g;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  const head = new THREE.Group();
  head.position.set(0, 1.24, 0);
  const hb = new Bake();
  hb.sph(skin, 0, 0, 0, 0.29, 0.98, 0.96);
  hb.sph(skin, -0.28, -0.02, 0, 0.055);
  hb.sph(skin, 0.28, -0.02, 0, 0.055);
  hb.add('hemi', hair, 0, 0.03, -0.03, 0.62, 0.62, 0.62, -0.35);

  for (const s of [-1, 1]) {
    hb.sph('#ffffff', s * 0.1, 0.03, 0.25, 0.065, 1.1, 0.55);
    hb.sph('#24121f', s * 0.1, 0.03, 0.28, 0.038);
    hb.sph('#ffffff', s * 0.09, 0.048, 0.305, 0.013);
  }
  hb.sph('#8c2f3a', 0, -0.12, 0.26, 0.048, 0.5, 0.5);

  if (opts.hasGlasses) {
    for (const s of [-1, 1]) hb.add('tor', '#24121f', s * 0.11, 0.03, 0.29, 0.17, 0.17, 0.2);
    hb.box('#24121f', 0, 0.04, 0.3, 0.05, 0.02, 0.02);
  }
  if (opts.hasMustache) {
    hb.box(hair, -0.06, -0.06, 0.28, 0.11, 0.038, 0.04, 0, 0, 0.18);
    hb.box(hair, 0.06, -0.06, 0.28, 0.11, 0.038, 0.04, 0, 0, -0.18);
  }
  if (opts.hasPakol) {
    const capC = opts.capColor || '#d9c2a3';
    hb.cyl(capC, 0, 0.24, 0, 0.3, 0.12);
    hb.add('tor', capC, 0, 0.17, 0, 0.61, 0.61, 0.65, Math.PI / 2);
  } else if (opts.hasCap) {
    const capC = opts.capColor || '#24356e';
    hb.add('hemi', capC, 0, 0.12, 0, 0.64, 0.52, 0.64);
    hb.box(capC, 0, 0.14, 0.24, 0.34, 0.04, 0.22);
  }
  head.add(hb.mesh(TOON_VC));

  const browGeo = new THREE.BoxGeometry(0.11, 0.032, 0.03);
  const browMat = new THREE.MeshBasicMaterial({ color: '#24121f' });
  const browL = new THREE.Mesh(browGeo, browMat);
  browL.position.set(-0.1, 0.13, 0.28);
  browL.userData.noOutline = true;
  const browR = new THREE.Mesh(browGeo, browMat);
  browR.position.set(0.1, 0.13, 0.28);
  browR.userData.noOutline = true;
  head.add(browL, browR);
  root.add(head);

  addOutline(root, 0.022);
  return { root, head, armL, armR, legL, legR, browL, browR };
}

function buildItemMesh(kind, special = null) {
  const b = new Bake();
  if (kind === 'chai') {
    const isKarak = special === 'karak';
    b.add('tap', isKarak ? '#ffe89e' : '#f2e8d5', 0, 0.11, 0, 0.17, 0.22, 0.17, Math.PI);
    b.cyl(isKarak ? '#ff9f1c' : '#d9822b', 0, 0.19, 0, 0.082, 0.06);
    b.cyl('#fff6df', 0, 0.23, 0, isKarak ? 0.078 : 0.06, isKarak ? 0.04 : 0.02);
  } else if (kind === 'paratha') {
    const isCrispy = special === 'crispy';
    b.cyl(isCrispy ? '#ffd147' : '#f3b63f', 0, 0.04, 0, isCrispy ? 0.24 : 0.22, 0.055);
    b.cyl(isCrispy ? '#c96a12' : '#d98429', 0, 0.072, 0, 0.17, 0.016);
    b.cyl('#fff3b0', 0, 0.08, 0, 0.1, 0.014);
  } else if (kind === 'burnt') {
    b.cyl('#2a1d24', 0, 0.04, 0, 0.21, 0.05);
    b.cyl('#4a353c', 0, 0.068, 0, 0.12, 0.015);
  } else {
    b.add('cone', '#2fa84f', -0.07, 0.09, 0, 0.16, 0.16, 0.16, 0.4, 0, 0.4);
    b.sph('#e8352e', -0.07, 0.14, 0.02, 0.032);
    b.cyl('#5c2418', 0.08, 0.13, 0, 0.045, 0.24);
    b.cyl('#e8352e', 0.08, 0.14, 0, 0.049, 0.07);
    b.cyl('#ffcf3d', 0.08, 0.26, 0, 0.024, 0.03);
  }
  const m = b.mesh(TOON_VC, true, false);
  const g = new THREE.Group();
  g.add(m);
  if (special) {
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.14, 0.2, 16),
      new THREE.MeshBasicMaterial({ color: '#ffe066', side: THREE.DoubleSide })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.02;
    halo.userData.noOutline = true;
    g.add(halo);
  }
  addOutline(g, 0.014);
  return g;
}

function buildDynamicChair(color) {
  const g = new THREE.Group();
  const b = new Bake();
  b.box(color, 0, 0.44, 0, 0.44, 0.07, 0.44);
  b.box(color, 0.18, 0.74, 0, 0.07, 0.56, 0.42);
  for (const lx of [-0.16, 0.16]) {
    for (const lz of [-0.16, 0.16]) b.box(color, lx, 0.22, lz, 0.05, 0.44, 0.05);
  }
  g.add(b.mesh(TOON_VC, true, true));
  addOutline(g, 0.015);
  return g;
}

function buildTipStackMesh() {
  const g = new THREE.Group();
  const b = new Bake();
  // Glittering stack of 3 golden coins + dirty glass
  for (let i = 0; i < 3; i++) {
    b.cyl('#ffb81c', -0.12, 0.03 + i * 0.045, 0.04, 0.095, 0.035);
    b.cyl('#ffe680', -0.12, 0.05 + i * 0.045, 0.04, 0.07, 0.01);
  }
  b.add('tap', '#dce8ef', 0.14, 0.09, -0.05, 0.13, 0.18, 0.13, Math.PI);
  g.add(b.mesh(TOON_VC, false, false));
  addOutline(g, 0.012);
  return g;
}

function buildCatRig() {
  const g = new THREE.Group();
  const b = new Bake();
  // Cute chunky orange-cream mohalla cat with pointy ears & pink nose
  b.add('sph', '#f59e0b', 0, 0.24, 0, 0.42, 0.3, 0.62);
  b.sph('#fff6df', 0, 0.2, 0.16, 0.14);
  b.sph('#f59e0b', 0, 0.44, 0.3, 0.19);
  b.add('cone', '#f59e0b', -0.1, 0.62, 0.28, 0.12, 0.16, 0.12, 0, 0, 0.22);
  b.add('cone', '#f59e0b', 0.1, 0.62, 0.28, 0.12, 0.16, 0.12, 0, 0, -0.22);
  b.sph('#ff7a9e', 0, 0.42, 0.48, 0.032);
  for (const s of [-1, 1]) {
    b.sph('#24121f', s * 0.075, 0.47, 0.45, 0.03);
    b.cyl('#f59e0b', s * 0.1, 0.1, 0.18, 0.05, 0.2);
    b.cyl('#f59e0b', s * 0.1, 0.1, -0.18, 0.05, 0.2);
  }
  g.add(b.mesh(TOON_VC, true, true));

  const tail = new THREE.Group();
  tail.position.set(0, 0.28, -0.3);
  const tb = new Bake();
  tb.cyl('#f59e0b', 0, 0.16, -0.05, 0.045, 0.36, -0.45);
  tb.sph('#fff6df', 0, 0.32, -0.14, 0.05);
  tail.add(tb.mesh(TOON_VC));
  g.add(tail);

  addOutline(g, 0.018);

  // Generous invisible hitbox for direct 3D tapping
  const hit = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 1.1, 1.2),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hit.position.set(0, 0.45, 0);
  hit.userData = { kind: 'cat' };
  g.add(hit);
  return { root: g, tail, hit };
}

function makeTvTexture(sixer) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const x = c.getContext('2d');
  x.fillStyle = sixer ? '#15803d' : '#166534';
  x.fillRect(0, 0, 256, 160);
  // Cricket pitch oval
  x.fillStyle = '#22c55e';
  x.beginPath();
  x.ellipse(128, 92, 108, 52, 0, 0, TAU);
  x.fill();
  x.fillStyle = '#fde68a';
  x.fillRect(116, 62, 24, 60);
  // Score bug
  x.fillStyle = '#1e1b4b';
  x.fillRect(10, 10, 130, 30);
  x.fillStyle = '#fff';
  x.font = '800 18px Lexend, sans-serif';
  x.fillText(sixer ? 'PAK 198/4' : 'PAK 192/4', 18, 31);
  if (sixer) {
    x.fillStyle = '#ffd43b';
    x.strokeStyle = '#2a1526';
    x.lineWidth = 8;
    x.font = '400 54px Lalezar, sans-serif';
    x.textAlign = 'center';
    x.strokeText('SIXER!!', 128, 118);
    x.fillText('SIXER!!', 128, 118);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class CafeWorld {
  constructor(canvas, config) {
    this.canvas = canvas;
    this.config = config;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(44, 1, 0.1, 140);
    this.hemi = new THREE.HemisphereLight('#dff4ff', '#c98f66', 1.55);
    this.sun = new THREE.DirectionalLight('#fff3cf', 2.45);
    this.sun.position.set(-7, 15, 9);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 38 });
    this.sun.shadow.bias = -0.0012;
    this.sun.shadow.normalBias = 0.03;
    this.warmLight = new THREE.PointLight('#ffcf78', 0, 18, 1.3);
    this.warmLight.position.set(0, 4.2, -1.5);
    this.tuckLight = new THREE.PointLight('#ffe08a', 0, 12, 1.3);
    this.tuckLight.position.set(3.4, 3.0, -2.5);
    this.tawaFireLight = new THREE.PointLight('#ff7b24', 0, 14, 1.2);
    this.tawaFireLight.position.set(STATIONS.tawa.x, 1.8, STATIONS.tawa.z);
    this.scene.add(this.hemi, this.sun, this.warmLight, this.tuckLight, this.tawaFireLight);

    this.raycaster = new THREE.Raycaster();
    this.pickables = [];
    this.staticGroup = null;
    this.skyMesh = null;
    this.currentThemeId = null;
    this.activeTheme = config.themes[0];

    this.chotuRig = null;
    this.chotuOutfitId = null;
    this.chotuTray = null;
    this.chotuTrayMesh = null;
    this.chotuHandMeshes = [];
    this.chotuRing = null;

    this.ustadRig = null;
    this.chachaRig = null;
    this.customerRigs = new Map();
    this.tawaVisuals = [];
    this.chaiCupMeshes = [];
    this.paanStockMeshes = [];
    this.tableExtras = [];
    this.stationRings = {};
    this.slidingPlates = [];
    this.flyingCoins = [];
    this.catRig = null;
    this.khataHit = null;
    this.tvScreen = null;
    this.tvTexNormal = null;
    this.tvTexSixer = null;
    this.rainMesh = null;
    this.rainDrops = [];

    // Instanced particle system
    this.maxParticles = 180;
    this.particles = [];
    this.pMesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.18, 0),
      new THREE.MeshBasicMaterial(),
      this.maxParticles
    );
    this.pMesh.frustumCulled = false;
    const zMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.maxParticles; i++) {
      this.pMesh.setMatrixAt(i, zMat);
      this.pMesh.setColorAt(i, _c.set('#ffffff'));
    }
    this.scene.add(this.pMesh);

    this.time = 0;
    this.shake = 0;
    this.zoomPunch = 0;
    this.width = 800;
    this.height = 600;
    this._buildHitboxes();
    this._buildDynamicProps();
    this.setTheme(0);
    this.ensureChotu('classic');
    this.resize();
  }

  _buildHitboxes() {
    const mat = new THREE.MeshBasicMaterial({ visible: false });
    const addBox = (kind, id, x, y, z, w, h, d) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.userData = { kind, id };
      this.scene.add(m);
      this.pickables.push(m);
    };
    addBox('station', 'chai', STATIONS.chai.x, 1.0, STATIONS.chai.z - 0.35, 1.75, 2.2, 1.75);
    addBox('station', 'tawa', STATIONS.tawa.x, 1.0, STATIONS.tawa.z - 0.35, 2.0, 2.2, 1.75);
    addBox('station', 'tuck', STATIONS.tuck.x + 0.3, 1.3, STATIONS.tuck.z - 0.5, 2.1, 2.6, 2.1);
    addBox('station', 'bin', STATIONS.bin.x, 0.7, STATIONS.bin.z - 0.25, 1.15, 1.5, 1.15);
    for (const tbl of TABLE_POSITIONS) {
      addBox('table', tbl.id, tbl.x, 0.9, tbl.z, 2.2, 2.1, 2.2);
    }
  }

  _buildDynamicProps() {
    // 4-slot sizzling commercial Quetta Paratha Tawa (1 -> 2 -> 3 -> 4 parathas!)
    const tawaOffsets = [
      [-0.25, -0.18],
      [0.25, -0.18],
      [-0.25, 0.2],
      [0.25, 0.2],
    ];
    this.tawaVisuals = tawaOffsets.map(([ox, oz]) => {
      const g = new THREE.Group();
      const raw = buildItemMesh('paratha', null);
      const ready = buildItemMesh('paratha', null);
      const crispy = buildItemMesh('paratha', 'crispy');
      const burnt = buildItemMesh('burnt', null);
      raw.scale.set(0.76, 0.88, 0.76);
      ready.scale.set(0.95, 1.0, 0.95);
      crispy.scale.set(1.04, 1.08, 1.04);
      burnt.scale.set(0.9, 0.9, 0.9);
      g.add(raw, ready, crispy, burnt);
      g.position.set(STATIONS.tawa.x + ox, 1.14, STATIONS.tawa.z - 0.38 + oz);
      this.scene.add(g);
      return { group: g, raw, ready, crispy, burnt, baseX: g.position.x, baseZ: g.position.z };
    });

    this.chaiCupMeshes = [0, 1, 2, 3].map((i) => {
      const cup = buildItemMesh('chai');
      cup.position.set(STATIONS.chai.x + 0.35 + (i % 2) * 0.22, 1.06, STATIONS.chai.z - 0.16 - Math.floor(i / 2) * 0.2);
      this.scene.add(cup);
      return cup;
    });

    // Ready Meetha Paans perched on Chacha's Paan Counter (1..3 stock!)
    this.paanStockMeshes = [0, 1, 2].map((i) => {
      const paan = buildItemMesh('tuck');
      paan.position.set(STATIONS.tuck.x + 0.05 + (i - 1) * 0.36, 1.06, STATIONS.tuck.z - 0.45);
      this.scene.add(paan);
      return paan;
    });

    // Dynamic table extras: tip coin stacks + knockable outer plastic chair!
    this.tableExtras = TABLE_POSITIONS.map((tbl, idx) => {
      const tipStack = buildTipStackMesh();
      tipStack.position.set(tbl.x, 0.81, tbl.z + 0.12);
      tipStack.visible = false;
      this.scene.add(tipStack);

      const chairCol = idx % 2 === 0 ? '#2fa84f' : '#1c7fb8';
      const chair = buildDynamicChair(chairCol);
      const side = tbl.x < 0 ? -1 : 1;
      chair.position.set(tbl.x + side * 0.82, 0, tbl.z);
      chair.rotation.y = side < 0 ? Math.PI : 0;
      this.scene.add(chair);
      return { tipStack, chair, side, baseX: chair.position.x };
    });

    // Glowing golden timing rings for Chai Gold, Tawa Crispy Flip, and Chacha Lucky Paan!
    const makeGlowRing = (x, y, z, r, color) => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r, r + 0.18, 28),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, y, z);
      ring.visible = false;
      this.scene.add(ring);
      return ring;
    };
    this.stationRings = {
      chai: makeGlowRing(STATIONS.chai.x, 1.18, STATIONS.chai.z - 0.35, 0.48, '#ffd43b'),
      tawa: makeGlowRing(STATIONS.tawa.x, 1.2, STATIONS.tawa.z - 0.38, 0.56, '#ffcf3d'),
      tuck: makeGlowRing(STATIONS.tuck.x + 0.3, 1.1, STATIONS.tuck.z - 0.35, 0.85, '#06d6a0'),
    };

    this.ustadRig = buildPerson({
      skin: '#b87a4e', kurta: '#fff6df', vest: '#7a4a24', trim: '#ffb81c', hasMustache: true, hasPakol: false, hasCap: false,
    });
    this.ustadRig.root.position.set(-0.35, 0, -4.15);
    this.scene.add(this.ustadRig.root);

    this.chachaRig = buildPerson({
      skin: '#c98a5c', kurta: '#2fa84f', vest: '#ffb81c', trim: '#fff6df', hasGlasses: true, hasMustache: true, hasCap: true, capColor: '#fff6df',
    });
    this.chachaRig.root.position.set(3.55, 0.08, -3.55);
    this.chachaRig.root.rotation.y = -0.35;
    this.scene.add(this.chachaRig.root);

    this.chotuRing = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.62, 28),
      new THREE.MeshBasicMaterial({ color: '#06d6a0', transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    this.chotuRing.rotation.x = -Math.PI / 2;
    this.chotuRing.position.y = 0.04;
    this.scene.add(this.chotuRing);

    // Cute 3D Mohalla Street Cat rig + raycast target
    this.catRig = buildCatRig();
    this.catRig.root.visible = false;
    this.scene.add(this.catRig.root);
    this.pickables.push(this.catRig.hit);

    // 3D Raycast hitbox for sneaky Khata runner
    this.khataHit = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 1.8, 1.3),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.khataHit.userData = { kind: 'khata' };
    this.khataHit.visible = false;
    this.scene.add(this.khataHit);
    this.pickables.push(this.khataHit);

    // 3D Cricket TV mounted on a classic Pakistani dhaba pole stand between Quetta Cafe & Paan Shop
    this.tvTexNormal = makeTvTexture(false);
    this.tvTexSixer = makeTvTexture(true);
    const tvGroup = new THREE.Group();
    const tvPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.07, 1.85, 10),
      new THREE.MeshToonMaterial({ color: '#3b2b3d', gradientMap: TOON_GRAD })
    );
    tvPole.position.set(0, -0.92, -0.06);
    const tvBox = new THREE.Mesh(
      new THREE.BoxGeometry(1.16, 0.76, 0.16),
      new THREE.MeshToonMaterial({ color: '#241526', gradientMap: TOON_GRAD })
    );
    const tvAntL = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 0.36, 6),
      new THREE.MeshToonMaterial({ color: '#94a3b8', gradientMap: TOON_GRAD })
    );
    tvAntL.position.set(-0.18, 0.5, 0);
    tvAntL.rotation.z = 0.42;
    const tvAntR = tvAntL.clone();
    tvAntR.position.x = 0.18;
    tvAntR.rotation.z = -0.42;
    this.tvScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.02, 0.62),
      new THREE.MeshBasicMaterial({ map: this.tvTexNormal })
    );
    this.tvScreen.position.z = 0.085;
    tvGroup.add(tvPole, tvBox, tvAntL, tvAntR, this.tvScreen);
    tvGroup.position.set(1.62, 1.88, -2.72);
    tvGroup.rotation.set(0.06, -0.14, 0);
    this.scene.add(tvGroup);

    // 3D Falling Monsoon Rain Streaks (InstancedMesh, hidden unless barish active!)
    const rainCount = 65;
    this.rainMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.028, 0.55, 0.028),
      new THREE.MeshBasicMaterial({ color: '#bae6fd', transparent: true, opacity: 0.7 }),
      rainCount
    );
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.rainDrops = Array.from({ length: rainCount }, () => ({
      x: (Math.random() - 0.5) * 12,
      y: Math.random() * 8,
      z: (Math.random() - 0.5) * 10,
      v: 9 + Math.random() * 4,
    }));
    this.scene.add(this.rainMesh);
  }

  ensureChotu(outfitId) {
    if (this.chotuOutfitId === outfitId && this.chotuRig) return;
    if (this.chotuRig) this.scene.remove(this.chotuRig.root);
    const def = this.config.outfits.find((o) => o.id === outfitId) || this.config.outfits[0];
    this.chotuOutfitId = def.id;
    this.chotuRig = buildPerson({
      skin: '#c98a5c', kurta: def.kurta, vest: def.vest, trim: def.trim, hasPakol: true, capColor: def.cap,
    });

    const trayGroup = new THREE.Group();
    const trayMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.35, 0.045, 18),
      new THREE.MeshToonMaterial({ color: '#e6e8ec', gradientMap: TOON_GRAD })
    );
    trayGroup.add(trayMesh);
    addOutline(trayGroup, 0.015);
    trayGroup.position.set(0, 0.8, 0.46);
    this.chotuRig.root.add(trayGroup);
    this.chotuTray = trayGroup;
    this.chotuTrayMesh = trayMesh;
    this.chotuHandMeshes = [];
    this.scene.add(this.chotuRig.root);
  }

  setTheme(themeIdx) {
    const theme = this.config.themes[themeIdx % this.config.themes.length];
    this.activeTheme = theme;
    if (this.currentThemeId === theme.id && this.staticGroup) return;
    this.currentThemeId = theme.id;

    if (this.skyMesh) {
      this.scene.remove(this.skyMesh);
      this.skyMesh.geometry.dispose();
    }
    this.skyMesh = makeSkyDome(theme.skyTop, theme.skyHor);
    this.scene.add(this.skyMesh);

    this.scene.fog = new THREE.Fog(theme.fog, 16, 48);
    this.scene.background = new THREE.Color(theme.skyHor);
    this._buildStreetScene(theme);
  }

  _buildStreetScene(theme) {
    if (this.staticGroup) {
      this.scene.remove(this.staticGroup);
      this.staticGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    }
    const group = new THREE.Group();
    const b = new Bake();
    const gl = new Bake();
    const night = theme.night > 0.2;

    const brickTex = makeBrickTexture(theme.brick);
    const veranda = new THREE.Mesh(
      new THREE.PlaneGeometry(13.5, 11),
      new THREE.MeshLambertMaterial({ map: brickTex })
    );
    veranda.rotation.x = -Math.PI / 2;
    veranda.position.set(0, 0, -0.3);
    veranda.receiveShadow = true;
    group.add(veranda);

    b.box('#c7b9a5', 0, 0.08, 4.95, 16, 0.18, 0.36);
    b.box('#625b66', 0, -0.02, 7.6, 20, 0.08, 5.2);
    for (let x = -6; x <= 6; x += 2.6) b.box('#f2e6cf', x, 0.03, 6.7, 1.3, 0.02, 0.16);

    const wallColor = night ? '#5f4b78' : '#e8d7b8';
    const trimColor = night ? '#d6c3e6' : '#fff6e4';
    const deepInt = '#3d222e';
    b.box(wallColor, -1.6, 3.6, -5.6, 7.6, 7.2, 3.6);
    b.box(trimColor, -1.6, 7.28, -5.6, 7.9, 0.24, 3.85);
    b.box(deepInt, -1.3, 1.7, -4.1, 4.2, 3.3, 1.2);
    if (night) gl.box('#ffd68a', -1.3, 2.8, -4.5, 3.6, 0.28, 0.2);

    for (const wx of [-3.6, -1.3, 0.9]) {
      b.box(trimColor, wx, 5.4, -3.76, 1.15, 1.5, 0.16);
      (night ? gl : b).box(night ? '#ffc861' : '#5c2e36', wx, 5.4, -3.69, 0.88, 1.25, 0.1);
      b.box('#8f4632', wx - 0.62, 5.4, -3.62, 0.28, 1.25, 0.08, 0.35);
      b.box('#8f4632', wx + 0.62, 5.4, -3.62, 0.28, 1.25, 0.08, -0.35);
    }

    for (let i = 0; i < 11; i++) {
      b.box(i % 2 === 0 ? '#e8352e' : '#ffcf3d', -4.3 + i * 0.58, 3.22, -3.35, 0.58, 0.1, 1.55, 0, 0.28, 0);
    }

    b.box(night ? '#4f5e88' : '#e5c7a2', 4.4, 3.5, -5.7, 4.6, 7.0, 3.6);
    b.box('#e6e2d8', 4.6, 5.0, -3.68, 0.9, 0.62, 0.45);
    b.cyl('#6e737a', 4.45, 5.0, -3.44, 0.2, 0.04, Math.PI / 2);

    b.box('#56a8a3', -1.3, 0.54, -3.15, 4.4, 1.08, 1.05);
    b.box('#fff6e4', -1.3, 1.09, -3.15, 4.55, 0.09, 1.16);
    b.box('#c94e32', -0.15, 0.54, -3.12, 1.65, 1.02, 1.1);

    b.at(STATIONS.chai.x, 1.12, STATIONS.chai.z - 0.35);
    b.cyl('#9e6c1c', 0, 0.06, 0, 0.32, 0.12);
    b.add(lathe([[0, 0], [0.24, 0], [0.36, 0.25], [0.34, 0.58], [0.22, 0.72], [0.28, 0.84], [0, 0.86]]), '#ffb81c', 0, 0.1, 0, 1, 1, 1);
    b.cyl('#ffe082', 0, 0.98, 0, 0.16, 0.09);
    b.sph('#ffb81c', 0, 1.06, 0, 0.08);
    b.cyl('#b37718', 0.34, 0.45, 0.12, 0.05, 0.28, 0, -0.8);
    b.reset();

    b.at(STATIONS.tawa.x, 1.12, STATIONS.tawa.z - 0.38);
    b.cyl('#2a222b', 0, 0.07, 0, 0.74, 0.12);
    b.cyl('#3d3240', 0, 0.14, 0, 0.68, 0.05);
    gl.cyl('#ff7a1c', STATIONS.tawa.x, 1.14, STATIONS.tawa.z - 0.38, 0.56, 0.03);
    b.reset();

    b.at(STATIONS.bin.x, 0, STATIONS.bin.z - 0.25);
    b.add('tap', '#5b6c7a', 0, 0.36, 0, 0.64, 0.72, 0.64, Math.PI);
    b.add('tor', '#e8352e', 0, 0.72, 0, 0.64, 0.64, 0.35, Math.PI / 2);
    b.reset();

    // Chacha Paan & Tuck Shop
    b.at(3.55, 0, -3.15, -0.18);
    b.box('#b8743c', 0, 1.35, -0.5, 2.55, 2.7, 1.75);
    b.box('#3d222e', 0, 1.55, 0.1, 2.25, 1.2, 0.65);
    b.box('#7a4522', 0, 0.5, 0.25, 2.55, 1.0, 0.5);
    b.box('#fff6df', 0, 1.02, 0.28, 2.65, 0.08, 0.62);
    for (let i = 0; i < 6; i++) {
      b.box(i % 2 === 0 ? '#2fa84f' : '#fff6df', -1.05 + i * 0.42, 2.65, 0.45, 0.42, 0.09, 0.95, 0, 0.25, 0);
    }
    const pktCols = ['#e8352e', '#ffb81c', '#1c7fb8', '#ff5f9e', '#2fa84f'];
    for (let i = 0; i < 5; i++) {
      b.box(pktCols[i], -0.88 + i * 0.44, 2.1, 0.42, 0.24, 0.32, 0.07);
      b.box(pktCols[(i + 2) % 5], -0.88 + i * 0.44, 1.72, 0.42, 0.24, 0.3, 0.07);
    }
    b.box('#2fa84f', -1.1, 0.28, 0.8, 0.58, 0.48, 0.46);
    b.box('#e8352e', 1.15, 0.28, 0.72, 0.58, 0.48, 0.46);
    for (let i = 0; i < 3; i++) {
      b.cyl('#6e2c1c', -1.24 + i * 0.14, 0.58, 0.8, 0.04, 0.22);
      b.cyl('#19c3a6', 1.01 + i * 0.14, 0.58, 0.72, 0.04, 0.22);
    }
    b.reset();

    // Outdoor Tables + Inner Static Chair (outer chair is dynamic so angry customers can knock it!)
    TABLE_POSITIONS.forEach((tbl, idx) => {
      b.at(tbl.x, 0, tbl.z);
      b.cyl('#7a6a58', 0, 0.38, 0, 0.1, 0.74);
      b.cyl('#fff3dc', 0, 0.76, 0, 0.66, 0.08);
      b.cyl('#d9c7a7', 0, 0.73, 0, 0.69, 0.04);
      b.cyl('#cfd6de', 0.12, 0.86, -0.05, 0.08, 0.14);
      const chairCol = idx % 2 === 0 ? '#2fa84f' : '#1c7fb8';
      const innerSide = tbl.x < 0 ? 1 : -1;
      const cx = innerSide * 0.82;
      b.box(chairCol, cx, 0.44, 0, 0.44, 0.07, 0.44);
      b.box(chairCol, cx + innerSide * 0.18, 0.74, 0, 0.07, 0.56, 0.42);
      for (const lx of [-0.16, 0.16]) {
        for (const lz of [-0.16, 0.16]) b.box(chairCol, cx + lx, 0.22, lz, 0.05, 0.44, 0.05);
      }
      b.reset();
    });

    // Woven Charpai
    b.at(-4.35, 0, 3.15, 0.28);
    b.box('#7a4a24', 0, 0.42, 0, 1.55, 0.1, 0.95);
    b.box('#e6c57a', 0, 0.46, 0, 1.38, 0.05, 0.78);
    for (const lx of [-0.7, 0.7]) for (const lz of [-0.4, 0.4]) b.cyl('#5e3618', lx, 0.22, lz, 0.06, 0.44);
    b.cyl('#1fa06a', -0.52, 0.58, 0, 0.12, 0.62, Math.PI / 2);
    b.reset();

    // Parked Green-Yellow Auto-Rickshaw
    b.at(4.05, 0, 3.65, -0.62, 0.95);
    b.box('#1fa06a', 0, 0.74, 0.1, 1.55, 0.78, 2.25);
    b.box('#ffc21f', 0, 1.66, 0.12, 1.6, 0.14, 2.05);
    b.box('#ffc21f', 0, 1.22, 1.08, 1.55, 0.95, 0.1);
    b.box('#1fa06a', 0, 0.82, -1.16, 1.08, 0.88, 0.48, 0, -0.22);
    b.box('#bfe9ef', 0, 1.38, -0.92, 1.28, 0.46, 0.05, 0, -0.18);
    for (const s of [-1, 1]) {
      b.box('#ffc21f', s * 0.75, 1.24, -0.82, 0.06, 0.82, 0.06);
      b.box('#ffc21f', s * 0.75, 1.24, 0.0, 0.06, 0.82, 0.06);
      b.cyl('#2a2028', s * 0.74, 0.32, 0.72, 0.32, 0.18, 0, Math.PI / 2);
    }
    b.cyl('#2a2028', 0, 0.32, -1.26, 0.32, 0.16, 0, Math.PI / 2);
    b.sph('#fff6c9', 0, 0.92, -1.42, 0.14);
    b.box('#e8352e', 0, 1.02, 1.15, 1.18, 0.18, 0.04);
    b.reset();

    const flagCols = ['#e8352e', '#ffb81c', '#1c7fb8', '#2fa84f', '#ff5f9e'];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const fx = -5.4 + t * 10.8;
      const fy = 4.25 - Math.sin(t * Math.PI) * 0.55;
      const fz = -2.2 + Math.sin(t * Math.PI) * 0.65;
      b.add('cone', flagCols[i % flagCols.length], fx, fy, fz, 0.3, 0.36, 0.06, Math.PI);
      if (i % 2 === 0) gl.sph(night ? '#ffe48a' : '#fff3b8', fx, fy + 0.16, fz + 0.04, night ? 0.1 : 0.075);
    }

    for (const [px, pz] of [[-4.8, -2.1], [1.65, -2.5], [4.95, 0.4]]) {
      b.at(px, 0, pz);
      b.add('tap', '#c8643c', 0, 0.24, 0, 0.48, 0.48, 0.48, Math.PI);
      b.add('blob', '#4d9e3f', 0, 0.68, 0, 0.62, 0.58, 0.62);
      b.add('blob', '#63b54f', 0.1, 0.92, 0.05, 0.4, 0.4, 0.4);
      b.reset();
    }

    group.add(b.mesh(TOON_VC, true, true));
    group.add(gl.mesh(GLOW_VC, false, false));

    const cafeSign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 1.55),
      new THREE.MeshBasicMaterial({
        map: makeSignTexture('کوئٹہ چائے کیفے', 'QUETTA CHAI CAFE', '#e85d38', '#1f8a84', '#ffdf6b', '#ffb81c'),
      })
    );
    cafeSign.position.set(-1.3, 4.35, -3.72);
    group.add(cafeSign);

    const tuckSign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.35, 1.0),
      new THREE.MeshBasicMaterial({
        map: makeSignTexture('چچا پان & ٹک شاپ', 'PAAN & TUCK SHOP', '#fff6df', '#2fa84f', '#c2186b', '#2fa84f'),
      })
    );
    tuckSign.position.set(3.55, 3.25, -2.85);
    tuckSign.rotation.y = -0.18;
    group.add(tuckSign);

    this.staticGroup = group;
    this.scene.add(group);
  }

  /** Spawns glowing 3D gold coins arcing physically up toward the top-right coin counter! */
  spawnFlyingCoins(wx, wy, wz, count = 5) {
    const coinGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.05, 14);
    const coinMat = new THREE.MeshToonMaterial({ color: '#ffd43b', gradientMap: TOON_GRAD });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(coinGeo, coinMat);
      mesh.rotation.x = Math.PI / 2;
      mesh.position.set(wx + (Math.random() - 0.5) * 0.4, wy, wz + (Math.random() - 0.5) * 0.4);
      this.scene.add(mesh);
      this.flyingCoins.push({
        mesh,
        sx: mesh.position.x,
        sy: mesh.position.y,
        sz: mesh.position.z,
        t: -i * 0.055,
        dur: 0.62,
      });
    }
  }

  /** Spawns a 3D plate sliding dramatically from Chotu onto a table in Garam Mode! */
  spawnPlateSlide(fromX, fromZ, toX, toZ, itemKind) {
    const plate = new THREE.Group();
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.24, 0.04, 14),
      new THREE.MeshToonMaterial({ color: '#e6e8ec', gradientMap: TOON_GRAD })
    );
    plate.add(disc);
    plate.add(buildItemMesh(itemKind || 'chai'));
    plate.position.set(fromX, 0.85, fromZ);
    this.scene.add(plate);
    this.slidingPlates.push({
      mesh: plate,
      fromX, fromZ, toX, toZ,
      t: 0,
      dur: 0.28,
    });
  }

  puff(x, y, z, count, colors, speed = 2.4, size = 0.22, up = 2.2, life = 0.7) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.maxParticles) this.particles.shift();
      const a = Math.random() * TAU;
      this.particles.push({
        x, y, z,
        vx: Math.cos(a) * speed * Math.random(),
        vy: up * (0.45 + Math.random() * 0.65),
        vz: Math.sin(a) * speed * Math.random(),
        life, maxLife: life,
        size: size * (0.6 + Math.random() * 0.7),
        color: colors[Math.floor(Math.random() * colors.length)],
      });
    }
  }

  resize() {
    this.width = window.innerWidth || 800;
    this.height = window.innerHeight || 600;
    this.renderer.setSize(this.width, this.height, false);
    const aspect = this.width / this.height;
    this.camera.aspect = aspect;
    if (aspect < 0.85) {
      this.camera.fov = 52;
      this.camera.position.set(0.05, 10.6, 10.8);
      this.camera.lookAt(0, 0.7, -0.5);
    } else {
      this.camera.fov = 40;
      this.camera.position.set(0.1, 8.6, 9.6);
      this.camera.lookAt(0, 0.85, -0.75);
    }
    this.camera.updateProjectionMatrix();
  }

  pickTarget(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera({ x: ndcX, y: ndcY }, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    return hits.length ? hits[0].object.userData : null;
  }

  projectToScreen(x, y, z) {
    _v.set(x, y, z).project(this.camera);
    return {
      x: ((_v.x + 1) * 0.5) * this.width,
      y: ((1 - _v.y) * 0.5) * this.height,
      visible: _v.z < 1,
    };
  }

  _syncCustomerRig(cust) {
    let rig = this.customerRigs.get(cust.id);
    if (!rig) {
      const arch = this.config.archetypes[cust.archetype] || this.config.archetypes.driver;
      const skins = ['#c98a5c', '#b87a4e', '#d69f73', '#a66d46'];
      rig = buildPerson({
        skin: skins[cust.skinTone % skins.length],
        kurta: arch.shirt,
        vest: arch.vest,
        hasVest: cust.archetype !== 'friends',
        hasTie: arch.hasTie,
        hasGlasses: arch.hasGlasses,
        hasCap: arch.hasCap,
        hasMustache: cust.archetype === 'office' || cust.archetype === 'vip',
      });
      this.scene.add(rig.root);
      this.customerRigs.set(cust.id, rig);
    }
    return rig;
  }

  render(engine, dt) {
    this.time += dt;
    this.shake *= Math.exp(-dt * 10);
    this.zoomPunch *= Math.exp(-dt * 8);
    this.setTheme(engine.shift.theme);
    this.ensureChotu(engine.save.outfit);

    // Load-Shedding dramatic blackout lighting vs normal shift lighting!
    const theme = this.activeTheme;
    const blackout = engine.loadShedding > 0;
    const raining = engine.rainTimer > 0;
    const flicker = blackout ? 0.72 + Math.sin(this.time * 34) * 0.14 + Math.cos(this.time * 19) * 0.1 : 1;
    const targetSun = blackout ? 0.22 : raining ? theme.sunIntensity * 0.65 : theme.sunIntensity;
    const targetHemi = blackout ? 0.42 : raining ? theme.hemiIntensity * 0.85 : theme.hemiIntensity;
    this.sun.intensity += (targetSun - this.sun.intensity) * Math.min(1, dt * 8);
    this.hemi.intensity += (targetHemi - this.hemi.intensity) * Math.min(1, dt * 8);
    this.sun.color.set(blackout ? '#5b6ba8' : raining ? '#b8d8f0' : theme.sun);
    this.hemi.color.set(blackout ? '#444b85' : raining ? '#9ec5e8' : theme.hemiSky);
    this.warmLight.intensity = blackout ? 22 * flicker : theme.night > 0 ? 18 * theme.night + 6 : raining ? 6 : 0;
    this.tuckLight.intensity = blackout ? 14 * flicker : theme.night > 0 ? 12 * theme.night + 4 : raining ? 4 : 0;
    this.tawaFireLight.intensity = blackout ? 18 * flicker : 4;

    // Wall TV Cricket Match Fever glow!
    const sixer = engine.cricketFever > 0;
    this.tvScreen.material.map = sixer ? this.tvTexSixer : this.tvTexNormal;
    this.tvScreen.scale.setScalar(sixer ? 1 + Math.sin(this.time * 14) * 0.05 : 1);

    // 3D Monsoon Rain Animation!
    this.rainMesh.visible = raining;
    if (raining) {
      for (let i = 0; i < this.rainDrops.length; i++) {
        const d = this.rainDrops[i];
        d.y -= d.v * dt;
        d.x -= 1.2 * dt;
        if (d.y < 0.1) {
          d.y = 7.5 + Math.random() * 2;
          d.x = (Math.random() - 0.5) * 12;
          d.z = (Math.random() - 0.5) * 10;
        }
        this.rainMesh.setMatrixAt(i, _m.makeRotationZ(0.14).setPosition(d.x, d.y, d.z));
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }

    // Cheeky 3D Mohalla Street Cat animation!
    if (engine.streetCat) {
      const cat = engine.streetCat;
      this.catRig.root.visible = true;
      const jumpY = cat.shooed ? Math.sin(Math.min(1, cat.jumpTimer / 0.85) * Math.PI) * 1.45 : Math.abs(Math.sin(cat.phase)) * 0.08;
      this.catRig.root.position.set(cat.x, jumpY, cat.z);
      this.catRig.root.rotation.y = cat.facing;
      this.catRig.tail.rotation.z = Math.sin(this.time * 12) * 0.35;
    } else {
      this.catRig.root.visible = false;
    }

    // 1. Animate Chotu + Dynamic Growing 1..4 Slot Tray
    const c = engine.chotu;
    const cr = this.chotuRig;
    const bob = Math.abs(Math.cos(c.phase)) * 0.08 * c.run;
    cr.root.position.set(c.x, bob, c.z);
    cr.root.rotation.y = c.facing;
    const swing = Math.sin(c.phase) * 0.95 * c.run;
    cr.legL.rotation.x = -swing;
    cr.legR.rotation.x = swing;
    if (c.hands.length > 0) {
      cr.armL.rotation.x = -1.05;
      cr.armR.rotation.x = -1.05;
    } else if (c.anim === 'argue' || c.anim === 'slide') {
      cr.armL.rotation.x = -1.8 + Math.sin(this.time * 24) * 0.5;
      cr.armR.rotation.x = -1.8 - Math.sin(this.time * 24) * 0.5;
    } else {
      cr.armL.rotation.x = swing * 0.9;
      cr.armR.rotation.x = -swing * 0.9;
    }
    const browTilt = c.moodState === 'garam' ? 0.44 : c.moodState === 'khush' ? -0.18 : 0;
    cr.browL.rotation.z = -browTilt;
    cr.browR.rotation.z = browTilt;

    // Scale tray cleanly with tray upgrade capacity (1 -> 4 items stacked!)
    const cap = engine.getTrayCapacity();
    const trayScale = 0.85 + (cap - 1) * 0.22;
    this.chotuTrayMesh.scale.set(trayScale, 1, trayScale);
    this.chotuTray.visible = c.hands.length > 0;
    const sig = c.hands.map((h) => { const n = normalizeHandItem(h); return `${n.id}:${n.special || ''}`; }).join('|');
    if (this.chotuTray.userData.sig !== sig) {
      this.chotuTray.userData.sig = sig;
      this.chotuHandMeshes.forEach((m) => this.chotuTray.remove(m));
      const offsets = {
        1: [[0, 0]],
        2: [[-0.16, 0], [0.16, 0]],
        3: [[-0.18, 0.1], [0.18, 0.1], [0, -0.16]],
        4: [[-0.18, -0.15], [0.18, -0.15], [-0.18, 0.15], [0.18, 0.15]],
      }[Math.min(4, Math.max(1, c.hands.length))];
      this.chotuHandMeshes = c.hands.map((h, i) => {
        const entry = normalizeHandItem(h);
        const mesh = buildItemMesh(entry.id, entry.special);
        const pos = offsets[i] || [0, 0];
        mesh.position.set(pos[0], 0.03, pos[1]);
        this.chotuTray.add(mesh);
        return mesh;
      });
    }
    // Slight playful tilt while sprinting with a loaded tray
    this.chotuTray.rotation.z = c.run > 0.2 ? Math.sin(c.phase) * 0.08 : 0;

    // Footstep dust puffs when sprinting
    if (c.run > 0.5 && Math.random() < dt * 12) {
      this.puff(c.x, 0.08, c.z, 1, c.moodState === 'garam' ? ['#ff7a59', '#ffe08a'] : ['#f2e2cc', '#ffffff'], 0.8, 0.15, 0.9, 0.35);
    }

    this.chotuRing.position.set(c.x, 0.04, c.z);
    this.chotuRing.scale.setScalar(1 + Math.sin(this.time * 6) * 0.06);
    this.chotuRing.material.color.set(
      c.moodState === 'garam' ? '#ff3b20' : c.moodState === 'khush' ? '#ffb81c' : '#06d6a0'
    );

    if (Math.random() < dt * 7) {
      const steamCols = engine.chaiStation.goldTimer > 0 ? ['#ffe066', '#ffffff'] : ['#ffffff', '#fff6df'];
      this.puff(STATIONS.chai.x, 2.25, STATIONS.chai.z - 0.35, 1, steamCols, 0.35, 0.18, 1.2, 0.85);
    }
    if (c.moodState === 'garam' && Math.random() < dt * 14) {
      this.puff(c.x, 1.42, c.z, 1, ['#ff4d3d', '#ffffff'], 1.1, 0.16, 1.6, 0.5);
    } else if (c.moodState === 'khush' && Math.random() < dt * 6) {
      this.puff(c.x, 1.0, c.z, 1, ['#ffe066', '#ffffff'], 0.9, 0.12, 1.1, 0.55);
    }

    // Station golden glow rings for active timing windows!
    const hasFlip = engine.tawaSlots.some((s) => s.flipWindow);
    this.stationRings.chai.visible = engine.chaiStation.goldTimer > 0;
    if (this.stationRings.chai.visible) this.stationRings.chai.scale.setScalar(1 + Math.sin(this.time * 12) * 0.12);
    this.stationRings.tawa.visible = hasFlip;
    if (hasFlip) this.stationRings.tawa.scale.setScalar(1 + Math.sin(this.time * 14) * 0.14);
    this.stationRings.tuck.visible = engine.chachaLuckyTimer > 0;
    if (this.stationRings.tuck.visible) this.stationRings.tuck.scale.setScalar(1 + Math.sin(this.time * 10) * 0.12);

    // 2. Hireable Ustad Parathawala & Hireable Chacha Paanwala
    const hasUstad = engine.hasParathaMaker();
    this.ustadRig.root.visible = hasUstad;
    if (hasUstad) {
      this.ustadRig.armR.rotation.x = -0.8 + Math.sin(this.time * 6.0) * 0.38;
      this.ustadRig.head.rotation.y = Math.sin(this.time * 1.6) * 0.2;
    }
    const hasChacha = engine.hasShopkeeper();
    this.chachaRig.root.visible = hasChacha;
    if (hasChacha) {
      this.chachaRig.armL.rotation.x = engine.chachaLuckyTimer > 0 ? -2.3 + Math.sin(this.time * 16) * 0.3 : -0.5 + Math.sin(this.time * 3.1) * 0.25;
      this.chachaRig.head.rotation.y = Math.sin(this.time * 1.8) * 0.22;
    }

    // 3. Chai Cups, Paan Counter Stock, 4-Slot Tawa Parathas & Dynamic Table Extras
    this.chaiCupMeshes.forEach((cup, i) => { cup.visible = i < engine.chaiStation.cups; });
    this.paanStockMeshes.forEach((paan, i) => { paan.visible = i < engine.paanStation.stock; });
    this.tawaVisuals.forEach((vis, i) => {
      const slot = engine.tawaSlots[i];
      if (!slot || slot.state === 'empty') { vis.group.visible = false; return; }
      vis.group.visible = true;
      vis.raw.visible = slot.state === 'cooking';
      vis.ready.visible = slot.state === 'ready' && !slot.crispy;
      vis.crispy.visible = slot.state === 'ready' && slot.crispy;
      vis.burnt.visible = slot.state === 'burnt';
      const arc = slot.flipAnim > 0 ? Math.sin(Math.min(1, slot.flipAnim) * Math.PI) * (slot.crispy ? 1.45 : 0.95) : 0;
      vis.group.position.set(vis.baseX, 1.22 + arc, vis.baseZ);
      vis.group.rotation.x = slot.flipAnim * Math.PI * 2;
      if (slot.state === 'cooking' && Math.random() < dt * 5) {
        this.puff(vis.baseX, 1.28, vis.baseZ, 1, slot.flipWindow ? ['#ffcf3d', '#ffffff'] : ['#ffe08a', '#fff6df'], 0.4, 0.13, 1.1, 0.45);
      } else if (slot.state === 'burnt' && Math.random() < dt * 10) {
        this.puff(vis.baseX, 1.32, vis.baseZ, 1, ['#44353d', '#241b21'], 0.5, 0.2, 1.4, 0.75);
      }
    });

    engine.tables.forEach((tbl, idx) => {
      const ex = this.tableExtras[idx];
      if (!ex) return;
      ex.tipStack.visible = tbl.tipCoins > 0;
      if (ex.tipStack.visible) {
        ex.tipStack.position.y = 0.81 + Math.sin(this.time * 5 + idx) * 0.04;
        ex.tipStack.rotation.y = this.time * 1.5;
      }
      // Dramatic knocked plastic chair tilt when customer storms out!
      const targetTilt = tbl.chairKnocked > 0 ? 0.95 : 0;
      ex.chair.rotation.z += (targetTilt - ex.chair.rotation.z) * Math.min(1, dt * 10);
      ex.chair.position.x = ex.baseX + (tbl.chairKnocked > 0 ? ex.side * 0.25 : 0);
    });

    // 4. Sync Active Customers (seated + walking + queue + stormingOut + Paan walk-ups + Khata Runner!)
    const activeIds = new Set();
    const allCusts = [...engine.queue, ...engine.stormingOut, ...engine.paanWalkups];
    if (engine.khataRunner) {
      allCusts.push(engine.khataRunner);
      this.khataHit.visible = !engine.khataRunner.caught;
      this.khataHit.position.set(engine.khataRunner.x, 0.9, engine.khataRunner.z);
    } else {
      this.khataHit.visible = false;
    }
    for (const tbl of engine.tables) if (tbl.customer) allCusts.push(tbl.customer);

    for (const cust of allCusts) {
      activeIds.add(cust.id);
      const rig = this._syncCustomerRig(cust);
      const isKhata = engine.khataRunner && cust.id === engine.khataRunner.id;
      const seated = cust.state === 'seated' || cust.state === 'leaving_happy' || cust.state === 'fussy_wait';
      const storming = cust.state === 'storming_out';
      const selfWalk = cust.state === 'walking_to_paan' || cust.state === 'walking_back';
      const atPaan = cust.state === 'at_paan' || cust.state === 'buying';
      const cheer = seated && engine.cricketFever > 0;
      const yOff = seated
        ? (cheer ? 0.12 + Math.abs(Math.sin(this.time * 12 + cust.id)) * 0.2 : cust.arguing ? 0.16 + Math.abs(Math.sin(this.time * 12)) * 0.14 : cust.frustrationStage === 1 ? 0.06 + Math.abs(Math.sin(this.time * 7)) * 0.05 : 0.04)
        : atPaan ? 0.04 : Math.abs(Math.cos(cust.walkPhase)) * 0.08;
      const sx = seated ? (cust.x < 0 ? cust.x - 0.78 : cust.x + 0.78) : cust.x;
      rig.root.position.set(sx, yOff, cust.z);
      rig.root.rotation.y = cust.facing;

      if (isKhata) {
        const w = Math.sin(cust.walkPhase) * 1.1;
        rig.legL.rotation.x = -w;
        rig.legR.rotation.x = w;
        rig.armL.rotation.x = cust.caught ? -2.4 : -1.0;
        rig.armR.rotation.x = cust.caught ? -2.4 : -1.0;
        rig.head.rotation.y = cust.caught ? 0 : 0.65;
      } else if (seated) {
        rig.legL.rotation.x = cust.arguing || cheer ? 0 : -1.1;
        rig.legR.rotation.x = cust.arguing || cheer ? 0 : -1.1;
        if (cheer) {
          rig.armL.rotation.x = -2.5 + Math.sin(this.time * 16 + cust.id) * 0.35;
          rig.armR.rotation.x = -2.5 - Math.sin(this.time * 16 + cust.id) * 0.35;
          rig.browL.rotation.z = 0.18;
          rig.browR.rotation.z = -0.18;
        } else if (cust.fussySip) {
          rig.armL.rotation.x = -1.4;
          rig.armR.rotation.x = -1.6 + Math.sin(this.time * 12) * 0.3;
          rig.browL.rotation.z = -0.35;
          rig.browR.rotation.z = 0.35;
        } else if (cust.arguing) {
          rig.armL.rotation.x = -1.8 + Math.sin(this.time * 18) * 0.55;
          rig.armR.rotation.x = -1.5 - Math.sin(this.time * 18) * 0.55;
          rig.browL.rotation.z = -0.48;
          rig.browR.rotation.z = 0.48;
          if (Math.random() < dt * 8) this.puff(sx, 1.5, cust.z, 1, ['#ff4d3d', '#ffffff'], 0.7, 0.14, 1.4, 0.45);
        } else if (cust.frustrationStage === 1) {
          rig.armL.rotation.x = -1.15;
          rig.armR.rotation.x = -0.8 + Math.sin(this.time * 9) * 0.25;
          rig.browL.rotation.z = -0.22;
          rig.browR.rotation.z = 0.22;
        } else if (cust.state === 'leaving_happy') {
          rig.armL.rotation.x = -2.4;
          rig.armR.rotation.x = -2.4;
          rig.browL.rotation.z = 0.16;
          rig.browR.rotation.z = -0.16;
        } else {
          rig.armL.rotation.x = -0.55;
          rig.armR.rotation.x = -0.55 + Math.sin(this.time * 3 + cust.id) * 0.12;
          rig.browL.rotation.z = 0;
          rig.browR.rotation.z = 0;
        }
      } else if (atPaan) {
        rig.legL.rotation.x = 0;
        rig.legR.rotation.x = 0;
        rig.armL.rotation.x = -0.8;
        rig.armR.rotation.x = -1.2 + Math.sin(this.time * 8) * 0.25;
        rig.browL.rotation.z = 0;
        rig.browR.rotation.z = 0;
      } else {
        const w = Math.sin(cust.walkPhase) * (storming || selfWalk ? 1.1 : 0.85);
        rig.legL.rotation.x = -w;
        rig.legR.rotation.x = w;
        rig.armL.rotation.x = storming ? -1.8 + w * 0.5 : selfWalk ? -1.1 + w * 0.4 : w * 0.8;
        rig.armR.rotation.x = storming ? -1.8 - w * 0.5 : selfWalk ? -1.1 - w * 0.4 : -w * 0.8;
        rig.browL.rotation.z = storming || selfWalk ? -0.35 : 0;
        rig.browR.rotation.z = storming || selfWalk ? 0.35 : 0;
      }
    }

    for (const [id, rig] of this.customerRigs.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(rig.root);
        this.customerRigs.delete(id);
      }
    }

    // 5. Animate Sliding Plates (Garam Mode!) & Flying 3D Gold Coins
    for (let i = this.slidingPlates.length - 1; i >= 0; i--) {
      const sp = this.slidingPlates[i];
      sp.t += dt / sp.dur;
      const k = Math.min(1, sp.t);
      sp.mesh.position.set(
        sp.fromX + (sp.toX - sp.fromX) * k,
        0.84 + Math.sin(k * Math.PI) * 0.28,
        sp.fromZ + (sp.toZ - sp.fromZ) * k
      );
      sp.mesh.rotation.y += dt * 18;
      if (Math.random() < dt * 35) this.puff(sp.mesh.position.x, 0.85, sp.mesh.position.z, 1, ['#ffcf3d', '#ff5a3c'], 0.8, 0.12, 0.8, 0.3);
      if (k >= 1) {
        this.scene.remove(sp.mesh);
        this.slidingPlates.splice(i, 1);
      }
    }

    for (let i = this.flyingCoins.length - 1; i >= 0; i--) {
      const fc = this.flyingCoins[i];
      fc.t += dt;
      if (fc.t < 0) continue;
      const k = Math.min(1, fc.t / fc.dur);
      const ease = k * k * (3 - 2 * k);
      // Arc dramatically toward top-right corner of camera view
      fc.mesh.position.set(
        fc.sx + (4.2 - fc.sx) * ease,
        fc.sy + (4.8 - fc.sy) * ease + Math.sin(k * Math.PI) * 1.4,
        fc.sz + (-3.2 - fc.sz) * ease
      );
      fc.mesh.rotation.z += dt * 14;
      fc.mesh.scale.setScalar(1 - k * 0.45);
      if (k >= 1) {
        this.scene.remove(fc.mesh);
        this.flyingCoins.splice(i, 1);
      }
    }

    // 6. Instanced Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 2.2 * dt;
    }
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (p) {
        const sc = p.size * Math.min(1, (p.life / p.maxLife) * 1.6);
        this.pMesh.setMatrixAt(i, _m.makeScale(sc, sc, sc).setPosition(p.x, p.y, p.z));
        this.pMesh.setColorAt(i, _c.set(p.color));
      } else {
        this.pMesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
      }
    }
    this.pMesh.instanceMatrix.needsUpdate = true;
    if (this.pMesh.instanceColor) this.pMesh.instanceColor.needsUpdate = true;

    // Apply comic shake + micro-zoom punch
    const aspect = this.width / this.height;
    const baseFov = aspect < 0.85 ? 52 : 40;
    this.camera.fov = baseFov - this.zoomPunch * 3.2;
    this.camera.updateProjectionMatrix();
    const baseX = aspect < 0.85 ? 0.05 : 0.1;
    const baseY = aspect < 0.85 ? 10.6 : 8.6;
    const baseZ = aspect < 0.85 ? 10.8 : 9.6;
    const sh = this.shake * 0.28;
    this.camera.position.set(baseX + (Math.random() - 0.5) * sh, baseY + (Math.random() - 0.5) * sh, baseZ);
    this.camera.lookAt(0, aspect < 0.85 ? 0.7 : 0.85, aspect < 0.85 ? -0.5 : -0.75);
    this.renderer.render(this.scene, this.camera);
  }
}
