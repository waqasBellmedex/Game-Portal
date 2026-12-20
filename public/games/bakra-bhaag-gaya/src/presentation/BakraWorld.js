import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA } from '../core/BakraEngine.js';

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
  uniforms: { uColor: { value: INK_COLOR }, uThickness: { value: 0.028 } },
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

function addOutline(mesh, thickness = 0.026) {
  const mat = thickness === 0.028 ? OUTLINE_MAT : OUTLINE_MAT.clone();
  if (thickness !== 0.028) mat.uniforms.uThickness.value = thickness;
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

function capGeo(r, h) { return new THREE.CapsuleGeometry(r, h, 5, 10); }
function lathe(pts, seg = 14) { return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg); }

class Bake {
  constructor() {
    this.gs = [];
    this.tx = 0; this.ty = 0; this.tz = 0; this.ry = 0;
  }
  at(x, y, z, ry = 0) { this.tx = x; this.ty = y; this.tz = z; this.ry = ry; return this; }
  reset() { this.tx = this.ty = this.tz = this.ry = 0; return this; }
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
    for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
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
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
}

function makeBrickTexture(cA, cB, night) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 512;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = night ? '#48343d' : '#a86942';
  ctx.fillRect(0, 0, 512, 512);
  const rows = 12, cols = 6, bw = 512 / cols, bh = 512 / rows;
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

function makePenSignTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 96;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#e8c48c';
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#5c3317';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 86);
  ctx.fillStyle = '#2a1526';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('KHUNTA PEN', 128, 50);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildHeroRig(opts) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const skin = '#c98a5c';
  const kurta = opts.kurta || '#fff6e4';
  const vest = opts.vest || '#2c2e47';
  const pants = opts.pants || '#1ca8b8';
  const shoes = opts.shoes || '#3a2538';
  const hair = '#24121f';

  const tb = new Bake();
  tb.add(lathe([[0, 0], [0.24, 0], [0.26, 0.05], [0.22, 0.28], [0.2, 0.5], [0.1, 0.58], [0, 0.6]]), kurta, 0, 0.36, 0, 1, 1, 1);
  if (vest) {
    tb.box(vest, -0.12, 0.68, 0.11, 0.13, 0.38, 0.18);
    tb.box(vest, 0.12, 0.68, 0.11, 0.13, 0.38, 0.18);
    tb.box(vest, 0, 0.68, -0.09, 0.36, 0.38, 0.16);
  }
  body.add(tb.mesh(TOON_VC));

  const makeLeg = (s) => {
    const g = new THREE.Group();
    g.position.set(s * 0.11, 0.36, 0);
    const b = new Bake();
    b.add(capGeo(0.075, 0.17), pants, 0, -0.15, 0, 1, 1, 1);
    b.add('sph', shoes, 0, -0.31, 0.05, 0.19, 0.12, 0.27);
    g.add(b.mesh(TOON_VC));
    body.add(g);
    return g;
  };
  const legL = makeLeg(-1), legR = makeLeg(1);

  const makeArm = (s) => {
    const g = new THREE.Group();
    g.position.set(s * 0.24, 0.84, 0);
    const b = new Bake();
    b.add(capGeo(0.065, 0.2), kurta, 0, -0.14, 0, 1, 1, 1);
    b.sph(skin, 0, -0.3, 0, 0.074);
    g.add(b.mesh(TOON_VC));
    body.add(g);
    return g;
  };
  const armL = makeArm(-1), armR = makeArm(1);

  const head = new THREE.Group();
  head.position.set(0, 1.18, 0);
  const hb = new Bake();
  hb.sph(skin, 0, 0, 0, 0.275, 0.98, 0.96);
  hb.sph(skin, -0.26, -0.02, 0, 0.05);
  hb.sph(skin, 0.26, -0.02, 0, 0.05);
  hb.add('hemi', hair, 0, 0.03, -0.03, 0.59, 0.59, 0.59, -0.35);
  hb.sph(hair, 0.06, 0.26, 0.1, 0.09, 0.75, 1.0);
  for (const s of [-1, 1]) {
    hb.sph('#ffffff', s * 0.095, 0.025, 0.235, 0.062, 1.1, 0.55);
    hb.sph('#24121f', s * 0.095, 0.025, 0.265, 0.035);
    hb.sph('#ffffff', s * 0.085, 0.042, 0.29, 0.012);
  }
  hb.sph('#9e2a3b', 0, -0.11, 0.245, 0.046, 0.45, 0.5);
  head.add(hb.mesh(TOON_VC));

  // Wearable 3D Blue Protective Face Mask (shown when player grabs Mask Pickup!)
  const faceMask = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.16, 0.14),
    new THREE.MeshToonMaterial({ color: '#38bdf8', gradientMap: TOON_GRAD })
  );
  faceMask.position.set(0, -0.08, 0.23);
  addOutline(faceMask, 0.018);
  faceMask.visible = false;
  head.add(faceMask);

  body.add(head);

  return { root, body, legL, legR, armL, armR, head, faceMask };
}

/** Builds a hilarious, expressive chunky 3D toon Pakistani Bakra / Dumba rig! */
function buildBakraRig(type, def) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const coat = def.coat || '#a8683a';
  const belly = def.belly || '#f5e3c6';
  const hornCol = type === 'turbo' ? '#f5d08a' : '#8c6844';
  const isVip = type === 'vip';
  const isSabzi = type === 'sabzi';
  const isBoo = type === 'boo';

  const b = new Bake();
  // Chunky torso (+ extra wool clouds for fluffy VIP Dumba!)
  b.add(capGeo(0.28, 0.44), coat, 0, 0.54, 0, 1, 1, 1, Math.PI / 2);
  b.sph(belly, 0, 0.46, 0, 0.24, 0.85, 1.35);
  if (isVip) {
    b.sph('#ffffff', -0.18, 0.62, 0.06, 0.21);
    b.sph('#ffffff', 0.18, 0.62, 0.06, 0.21);
    b.sph('#ffffff', 0, 0.68, -0.12, 0.22);
    // Iconic Red & Gold Eid Marigold Garland (Haar) around neck!
    const garlandCols = ['#e8352e', '#ffcf3d', '#ff6b2b', '#ffcf3d', '#e8352e'];
    for (let i = 0; i < 7; i++) {
      const a = -1.1 + (i / 6) * 2.2;
      b.sph(garlandCols[i % garlandCols.length], Math.sin(a) * 0.23, 0.62 - Math.cos(a) * 0.14, 0.34 + Math.cos(a) * 0.08, 0.065);
    }
  }
  if (isSabzi) {
    // Cute brown patches on spotted Sabzi Chor goat
    b.sph('#5c3419', -0.18, 0.62, 0.05, 0.13);
    b.sph('#5c3419', 0.17, 0.56, -0.12, 0.12);
  }

  // Head + Snout + Goatee Beard + Floppy Ears + Goofy Eyes + Curved Horns!
  b.sph(coat, 0, 0.78, 0.42, 0.22, 0.96, 1.15);
  b.sph(belly, 0, 0.71, 0.6, 0.13, 0.82, 1.05);
  b.sph('#ff85a1', 0, 0.72, 0.71, 0.045, 0.7, 0.6); // Pink nose
  b.add('cone', coat, 0, 0.56, 0.58, 0.09, 0.16, 0.09, Math.PI); // Cute goatee!
  // Floppy ears
  b.box(coat, -0.24, 0.8, 0.36, 0.16, 0.07, 0.08, 0, 0.1, 0.35);
  b.box(coat, 0.24, 0.8, 0.36, 0.16, 0.07, 0.08, 0, 0.1, -0.35);
  // Wide expressive cartoon eyes
  for (const s of [-1, 1]) {
    b.sph('#ffffff', s * 0.12, 0.85, 0.53, 0.068);
    b.sph(type === 'turbo' ? '#e8352e' : isBoo ? '#84cc16' : '#24121f', s * 0.12, 0.85, 0.58, 0.036);
    // Curved Horns!
    b.add('cone', hornCol, s * 0.11, 1.04, 0.34, 0.09, 0.32, 0.09, -0.55, 0, s * -0.28);
  }
  if (isBoo) {
    // Goofy sticking-out pink tongue on BOO BAKRA!
    b.box('#ff5c9e', 0.04, 0.61, 0.72, 0.08, 0.14, 0.05, 0, 0.35, -0.2);
  }
  body.add(b.mesh(TOON_VC));

  // 4 Animated Trotting Legs with dark hooves
  const legs = [];
  for (const [lx, lz] of [[-0.14, 0.24], [0.14, 0.24], [-0.14, -0.24], [0.14, -0.24]]) {
    const lg = new THREE.Group();
    lg.position.set(lx, 0.38, lz);
    const lb = new Bake();
    lb.cyl(coat, 0, -0.14, 0, 0.058, 0.26);
    lb.cyl('#2a1526', 0, -0.3, 0, 0.062, 0.09);
    lg.add(lb.mesh(TOON_VC));
    body.add(lg);
    legs.push(lg);
  }

  // Wagging Tail
  const tail = new THREE.Group();
  tail.position.set(0, 0.62, -0.36);
  const tlb = new Bake();
  tlb.add('cone', coat, 0, 0.08, -0.06, 0.1, 0.2, 0.1, -0.6);
  tail.add(tlb.mesh(TOON_VC));
  body.add(tail);

  // Stolen Pink Dupatta cloth in mouth (hidden unless Sabzi Chor raided clothesline!)
  const dupatta = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.05, 0.52),
    new THREE.MeshToonMaterial({ color: '#ff5c9e', gradientMap: TOON_GRAD })
  );
  dupatta.position.set(0.1, 0.64, 0.78);
  dupatta.rotation.y = 0.35;
  dupatta.visible = false;
  body.add(dupatta);

  // Dizzy spinning stars ring (hidden unless Turbo Bakra bonked wall!)
  const dizzyGroup = new THREE.Group();
  dizzyGroup.position.set(0, 1.28, 0.35);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const star = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.08, 0),
      new THREE.MeshBasicMaterial({ color: '#ffd43b' })
    );
    star.position.set(Math.cos(a) * 0.28, 0, Math.sin(a) * 0.28);
    dizzyGroup.add(star);
  }
  dizzyGroup.visible = false;
  body.add(dizzyGroup);

  // Toxic green floating stink cloud puffs (shown on Smelly Susu Bakras & BOO BAKRA!)
  const stinkGroup = new THREE.Group();
  stinkGroup.position.set(0, 0.95, 0);
  const stinkMat = new THREE.MeshBasicMaterial({ color: '#84cc16', transparent: true, opacity: 0.72 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.13 + (i % 2) * 0.04, 10, 8), stinkMat);
    puff.position.set(Math.cos(a) * 0.38, (i % 2) * 0.22, Math.sin(a) * 0.38);
    stinkGroup.add(puff);
  }
  stinkGroup.visible = isBoo;
  body.add(stinkGroup);

  // Status ring underneath (Gold for VIP, Red for Turbo, Neon-Green for BOO BAKRA!)
  const ringCol = isBoo ? '#84cc16' : isVip ? '#ffd43b' : type === 'turbo' ? '#ff3b30' : '#fff6e4';
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.55, 24),
    new THREE.MeshBasicMaterial({ color: ringCol, transparent: true, opacity: isBoo || isVip || type === 'turbo' ? 0.88 : 0.45, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  root.add(ring);

  root.scale.setScalar(def.scale || 1);
  return { root, body, legs, tail, dupatta, dizzyGroup, stinkGroup, ring };
}

function buildPooMesh() {
  const g = new THREE.Group();
  const b = new Bake();
  b.sph('#6b3e1d', 0, 0.09, 0, 0.24, 0.65, 1);
  b.sph('#7d4923', 0, 0.21, 0, 0.17, 0.72, 1);
  b.add('cone', '#6b3e1d', 0, 0.34, 0, 0.16, 0.18, 0.16);
  g.add(b.mesh(TOON_VC));
  // Orbiting tiny cartoon flies!
  const flies = new THREE.Group();
  flies.position.y = 0.46;
  const fm = new THREE.MeshBasicMaterial({ color: '#1f1224' });
  for (let i = 0; i < 2; i++) {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.038, 6, 6), fm);
    f.position.set(i === 0 ? 0.22 : -0.22, i * 0.08, 0);
    flies.add(f);
  }
  g.add(flies);
  g.userData.flies = flies;
  return g;
}

function buildMaskPickupMesh() {
  const g = new THREE.Group();
  const b = new Bake();
  b.box('#38bdf8', 0, 0.45, 0, 0.56, 0.34, 0.12);
  b.box('#e0f2fe', 0, 0.45, 0.065, 0.44, 0.22, 0.04);
  b.add('tor', '#ffffff', -0.32, 0.45, 0, 0.18, 0.22, 0.18);
  b.add('tor', '#ffffff', 0.32, 0.45, 0, 0.18, 0.22, 0.18);
  g.add(b.mesh(TOON_VC));
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.48, 0.64, 24),
    new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.85, side: THREE.DoubleSide })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.04;
  g.add(halo);
  return g;
}

function buildRopePickupMesh() {
  const g = new THREE.Group();
  const b = new Bake();
  b.add('tor', '#f5b942', 0, 0.36, 0, 0.58, 0.58, 0.32, Math.PI / 2);
  b.add('tor', '#ffd43b', 0, 0.46, 0, 0.44, 0.44, 0.28, Math.PI / 2);
  g.add(b.mesh(TOON_VC));
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.48, 0.64, 24),
    new THREE.MeshBasicMaterial({ color: '#ffd43b', transparent: true, opacity: 0.88, side: THREE.DoubleSide })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.04;
  g.add(halo);
  return g;
}

function buildCharaMesh() {
  const g = new THREE.Group();
  const b = new Bake();
  for (let i = 0; i < 5; i++) {
    const a = -0.5 + i * 0.25;
    b.box(i % 2 === 0 ? '#2fa84f' : '#4ade80', Math.sin(a) * 0.14, 0.18, 0, 0.11, 0.42, 0.62, a * 0.6, 0, a * 0.4);
  }
  b.add('tor', '#d97706', 0, 0.16, 0, 0.36, 0.36, 0.25, Math.PI / 2);
  g.add(b.mesh(TOON_VC));
  return g;
}

export class BakraWorld {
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
    this.camPos = new THREE.Vector3(0, 9.2, 9.6);
    this.camLook = new THREE.Vector3(0, 0.5, -0.3);

    this.hemi = new THREE.HemisphereLight('#fff5dc', '#c98b5b', 0.96);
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

    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();

    this.playerRig = null;
    this.playerOutfitId = null;
    this.bakraRigs = new Map();
    this.helperRigs = new Map();
    this.flyingCoins = [];
    this.particles = [];

    this._buildDynamicActors();
    this.setTheme(0);
    this.ensurePlayer('teal');
    this.resize();
  }

  _buildDynamicActors() {
    // Player shadow/status ring
    this.playerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.58, 28),
      new THREE.MeshBasicMaterial({ color: '#06d6a0', transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    this.playerRing.rotation.x = -Math.PI / 2;
    this.playerRing.position.y = 0.035;
    this.scene.add(this.playerRing);

    // Click-target destination ring
    this.targetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.48, 24),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    this.targetRing.rotation.x = -Math.PI / 2;
    this.targetRing.position.y = 0.045;
    this.targetRing.visible = false;
    this.scene.add(this.targetRing);

    // Khunta Pen Glowing Emerald Floor Zone
    this.penGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(ARENA.pen.halfW * 2.15, ARENA.pen.halfD * 2.15),
      new THREE.MeshBasicMaterial({ color: '#22c55e', transparent: true, opacity: 0.28, side: THREE.DoubleSide })
    );
    this.penGlow.rotation.x = -Math.PI / 2;
    this.penGlow.position.set(ARENA.pen.x, 0.025, ARENA.pen.z);
    this.scene.add(this.penGlow);

    // Live 3D Taut Rassi Rope connecting Player hand -> Tethered Bakra neck!
    const ropeGeo = new THREE.CylinderGeometry(0.055, 0.055, 1, 8);
    ropeGeo.rotateX(Math.PI / 2);
    this.ropeMat = new THREE.MeshToonMaterial({ color: '#f5b942', gradientMap: TOON_GRAD });
    this.ropeMesh = new THREE.Mesh(ropeGeo, this.ropeMat);
    this.ropeMesh.visible = false;
    this.scene.add(this.ropeMesh);

    // Spinning Golden Lasso Hoop (when throwing Rassi!)
    this.lassoHoop = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.065, 10, 22),
      new THREE.MeshBasicMaterial({ color: '#ffd43b' })
    );
    this.lassoHoop.rotation.x = Math.PI / 2;
    this.lassoHoop.visible = false;
    this.scene.add(this.lassoHoop);

    // Red Charge Arrow Telegraph for Turbo Bakra
    const arrGeo = new THREE.PlaneGeometry(0.42, 1);
    arrGeo.translate(0, 0.5, 0);
    arrGeo.rotateX(-Math.PI / 2);
    this.chargeBeam = new THREE.Mesh(
      arrGeo,
      new THREE.MeshBasicMaterial({ color: '#ff3b30', transparent: true, opacity: 0.65, side: THREE.DoubleSide })
    );
    this.chargeBeam.visible = false;
    this.scene.add(this.chargeBeam);

    // Chara Grass Bait Bundle + Lure Ring
    this.charaMesh = buildCharaMesh();
    this.charaMesh.visible = false;
    this.scene.add(this.charaMesh);

    this.charaRing = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.05, 32),
      new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0.55, side: THREE.DoubleSide })
    );
    this.charaRing.rotation.x = -Math.PI / 2;
    this.charaRing.position.y = 0.03;
    this.charaRing.visible = false;
    this.scene.add(this.charaRing);

    // Mask Pickup, Rope Bundle Pickup, Poo Pile Pool (max 5), & Susu Puddle Pool (max 5)
    this.maskPickupMesh = buildMaskPickupMesh();
    this.maskPickupMesh.visible = false;
    this.scene.add(this.maskPickupMesh);

    this.ropePickupMesh = buildRopePickupMesh();
    this.ropePickupMesh.visible = false;
    this.scene.add(this.ropePickupMesh);

    this.pooPool = Array.from({ length: 6 }, () => {
      const m = buildPooMesh();
      m.visible = false;
      this.scene.add(m);
      return m;
    });

    this.susuPool = Array.from({ length: 6 }, () => {
      const m = new THREE.Mesh(
        new THREE.CircleGeometry(0.7, 20),
        new THREE.MeshToonMaterial({ color: '#facc15', transparent: true, opacity: 0.78, gradientMap: TOON_GRAD })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.026;
      m.visible = false;
      this.scene.add(m);
      return m;
    });

    // Instanced Dust / Tomato / Confetti Particles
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
    const o = this.config.outfits.find((x) => x.id === outfitId) || this.config.outfits[0];
    this.playerRig = buildHeroRig(o);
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
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 16),
      new THREE.MeshToonMaterial({ map: makeBrickTexture(t.brickA, t.brickB, night), gradientMap: TOON_GRAD })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    group.add(floor);

    // Sidewalks
    b.box(night ? '#64546b' : '#d6c3a5', -5.45, 0.12, 0, 1.3, 0.24, 13);
    b.box(night ? '#64546b' : '#d6c3a5', 5.45, 0.12, 0, 1.3, 0.24, 13);
    b.box(night ? '#64546b' : '#d6c3a5', 0, 0.12, -4.4, 13, 0.24, 1.4);

    // Wooden KHUNTA PEN Fence at (0, -2.35) (open front gate so players pull goats right in!)
    const px = ARENA.pen.x, pz = ARENA.pen.z, hw = ARENA.pen.halfW, hd = ARENA.pen.halfD;
    for (const [fx, fz] of [[-hw, -hd], [0, -hd], [hw, -hd], [-hw, 0], [hw, 0], [-hw, hd], [hw, hd]]) {
      b.box('#7a4522', px + fx, 0.48, pz + fz, 0.16, 0.96, 0.16);
    }
    b.box('#a36132', px, 0.68, pz - hd, hw * 2, 0.12, 0.08);
    b.box('#a36132', px, 0.34, pz - hd, hw * 2, 0.12, 0.08);
    b.box('#a36132', px - hw, 0.68, pz, 0.08, 0.12, hd * 2);
    b.box('#a36132', px - hw, 0.34, pz, 0.08, 0.12, hd * 2);
    b.box('#a36132', px + hw, 0.68, pz, 0.08, 0.12, hd * 2);
    b.box('#a36132', px + hw, 0.34, pz, 0.08, 0.12, hd * 2);
    // Wooden Khunta stakes inside pen
    for (const kx of [-0.7, 0, 0.7]) b.cyl('#5c3317', px + kx, 0.2, pz - 0.35, 0.06, 0.4);

    // Uncle's Sabzi Thela (Veggie Cart with colorful tomatoes & greens!) at (3.85, 0.85)
    b.at(ARENA.sabziCart.x, 0, ARENA.sabziCart.z, -0.15);
    b.box('#a65c2c', 0, 0.64, 0, 1.25, 0.34, 1.45);
    b.box('#7a4320', 0, 0.72, 0, 1.15, 0.22, 1.35);
    for (const [tx, tz] of [[-0.25, -0.3], [0.15, -0.35], [-0.2, 0.1], [0.22, 0.05], [0, 0.38]]) {
      b.sph('#e8352e', tx, 0.9, tz, 0.14); // Bright tomatoes!
    }
    b.sph('#2fa84f', 0.25, 0.9, 0.35, 0.16);
    b.sph('#ffcf3d', -0.25, 0.9, 0.35, 0.15);
    b.cyl('#4a2433', -0.64, 0.32, 0, 0.32, 0.08, 0, Math.PI / 2);
    b.cyl('#4a2433', 0.64, 0.32, 0, 0.32, 0.08, 0, Math.PI / 2);
    b.reset();

    // Woven Charpai at (-3.75, 1.55)
    b.at(ARENA.charpai.x, 0, ARENA.charpai.z, 0.1);
    b.box('#8c5128', 0, 0.42, 0, 0.95, 0.1, 1.45);
    b.box('#e3bc7c', 0, 0.48, 0, 0.82, 0.05, 1.32);
    for (const [lx, lz] of [[-0.4, -0.62], [0.4, -0.62], [-0.4, 0.62], [0.4, 0.62]]) {
      b.cyl('#6e3b1b', lx, 0.21, lz, 0.045, 0.42);
    }
    b.reset();

    // Aunty's Clothesline at (-3.65, -1.15) with colorful hanging kurtas & pink dupatta!
    b.at(ARENA.clothesline.x, 0, ARENA.clothesline.z);
    b.cyl('#5c3317', -0.7, 1.15, 0, 0.05, 2.3);
    b.cyl('#5c3317', 0.7, 1.15, 0, 0.05, 2.3);
    b.box('#fff6e4', 0, 2.15, 0, 1.45, 0.03, 0.03);
    const clothCols = ['#ff5c9e', '#38bdf8', '#ffcf3d'];
    clothCols.forEach((cc, i) => {
      b.box(cc, -0.42 + i * 0.42, 1.72, 0, 0.32, 0.72, 0.06);
    });
    b.reset();

    // Background Mohalla Houses + Green/White Bakra Mandi Striped Tents!
    const wallA = night ? '#594a78' : '#f2d9b1';
    const wallB = night ? '#4c577d' : '#e8a87c';
    const trimC = night ? '#d9ccf0' : '#fff6e4';
    b.box(wallA, -3.2, 3.5, -6.3, 5.2, 7.0, 3.6);
    b.box(trimC, -3.2, 7.05, -6.3, 5.4, 0.22, 3.8);
    b.box(wallB, 2.5, 3.3, -6.4, 5.8, 6.6, 3.6);
    b.box(trimC, 2.5, 6.65, -6.4, 6.0, 0.22, 3.8);
    b.box(wallA, -7.2, 2.8, 0.2, 2.4, 5.6, 11.5);
    b.box(wallB, 7.2, 2.8, 0.2, 2.4, 5.6, 11.5);

    // Green & White Bakra Mandi Awnings!
    for (let i = 0; i < 8; i++) {
      b.box(i % 2 === 0 ? '#2fa84f' : '#fff6df', -4.2 + i * 0.42, 2.85, -4.15, 0.42, 0.1, 1.1, 0, 0.26, 0);
      b.box(i % 2 === 0 ? '#e85d38' : '#ffcf3d', 0.9 + i * 0.42, 2.85, -4.15, 0.42, 0.1, 1.1, 0, 0.26, 0);
    }

    // Festive Triangular Street Bunting & Chand Raat Glow Lights!
    const flagCols = ['#e8352e', '#ffb81c', '#1c7fb8', '#2fa84f', '#ff5f9e'];
    for (let i = 0; i <= 14; i++) {
      const u = i / 14;
      const fx = -5.8 + u * 11.6;
      const fy = 4.6 - Math.sin(u * Math.PI) * 0.52;
      const fz = -3.1 + Math.sin(u * Math.PI) * 0.7;
      b.add('cone', flagCols[i % flagCols.length], fx, fy, fz, 0.32, 0.38, 0.06, Math.PI);
      if (i % 2 === 0) gl.sph(night ? '#ffe48a' : '#fff3b8', fx, fy + 0.17, fz + 0.04, night ? 0.12 : 0.08);
    }

    group.add(b.mesh(TOON_VC, true, true));
    group.add(gl.mesh(GLOW_VC, false, false, false));

    // KHUNTA PEN wooden signboard mounted on front-left fence corner
    const penSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.45, 0.54),
      new THREE.MeshBasicMaterial({ map: makePenSignTexture() })
    );
    penSign.position.set(ARENA.pen.x, 1.12, ARENA.pen.z - ARENA.pen.halfD + 0.08);
    group.add(penSign);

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
    return this.raycaster.ray.intersectPlane(this.groundPlane, out) ? { x: out.x, z: out.z } : null;
  }

  projectToScreen(wx, wy, wz) {
    _v.set(wx, wy, wz).project(this.camera);
    return { x: (_v.x * 0.5 + 0.5) * this.width, y: (-_v.y * 0.5 + 0.5) * this.height, visible: _v.z < 1 };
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
        life: 0.42 + Math.random() * 0.3,
        maxLife: 0.7,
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

  addShake(amount = 0.25) { this.shake = Math.min(0.65, this.shake + amount); }

  _syncActors(engine, dt) {
    // Sync Bakras
    const activeIds = new Set(engine.bakras.map((b) => b.id));
    for (const [id, rig] of this.bakraRigs.entries()) {
      if (!activeIds.has(id)) { this.scene.remove(rig.root); this.bakraRigs.delete(id); }
    }
    for (const bk of engine.bakras) {
      let rig = this.bakraRigs.get(bk.id);
      if (!rig) {
        rig = buildBakraRig(bk.type, bk.def);
        this.scene.add(rig.root);
        this.bakraRigs.set(bk.id, rig);
      }
      const moving = Math.hypot(bk.vx, bk.vz) > 0.2;
      const bounce = bk.state === 'tied' ? 0 : (moving || bk.state === 'tethered' ? Math.abs(Math.sin(bk.animPhase)) * 0.16 : 0);
      rig.root.position.set(bk.x, bounce, bk.z);
      rig.root.rotation.y = bk.facing;
      const swing = moving || bk.state === 'tethered' ? Math.sin(bk.animPhase) * 0.62 : 0;
      rig.legs[0].rotation.x = swing;
      rig.legs[1].rotation.x = -swing;
      rig.legs[2].rotation.x = -swing;
      rig.legs[3].rotation.x = swing;
      rig.tail.rotation.z = Math.sin(this.time * 16 + bk.penSlot) * 0.5;
      rig.dupatta.visible = Boolean(bk.hasDupatta);
      rig.dizzyGroup.visible = bk.state === 'dizzy';
      if (bk.state === 'dizzy') rig.dizzyGroup.rotation.y += dt * 7;

      const isStinky = bk.state !== 'tied' && (bk.smelly || bk.type === 'boo');
      rig.stinkGroup.visible = isStinky;
      if (isStinky) {
        rig.stinkGroup.rotation.y += dt * 2.4;
        rig.stinkGroup.position.y = 0.95 + Math.sin(this.time * 6 + bk.penSlot) * 0.12;
      }

      if (bk.state === 'tied') {
        rig.ring.material.color.set('#22c55e');
        rig.ring.material.opacity = 0.65;
      } else if (bk.state === 'tethered') {
        rig.ring.material.color.set('#ffd43b');
        rig.ring.material.opacity = 0.95;
      } else if (bk.smelly || bk.type === 'boo') {
        rig.ring.material.color.set('#84cc16');
        rig.ring.material.opacity = 0.9;
      }
    }

    // Sync Chotu Helpers
    const helperIds = new Set(engine.helpers.map((h) => h.id));
    for (const [id, rig] of this.helperRigs.entries()) {
      if (!helperIds.has(id)) { this.scene.remove(rig.root); this.helperRigs.delete(id); }
    }
    for (const h of engine.helpers) {
      let rig = this.helperRigs.get(h.id);
      if (!rig) {
        rig = buildHeroRig({ kurta: h.shirt, vest: '#ffcf3d', pants: '#1e3a5f', shoes: '#ffffff' });
        rig.root.scale.setScalar(0.86);
        this.scene.add(rig.root);
        this.helperRigs.set(h.id, rig);
      }
      rig.root.position.set(h.x, 0, h.z);
      rig.root.rotation.y = h.facing;
      const swing = Math.hypot(h.vx, h.vz) > 0.2 ? Math.sin(h.animPhase) * 0.6 : 0;
      rig.legL.rotation.x = swing;
      rig.legR.rotation.x = -swing;
      rig.armL.rotation.x = -swing;
      rig.armR.rotation.x = swing;
    }
  }

  render(engine, dt) {
    this.time += dt;
    this.setTheme(engine.level.theme || 0);
    this.ensurePlayer(engine.save.outfit);
    this._syncActors(engine, dt);

    // Sync Player Hero
    const p = engine.player;
    const pr = this.playerRig;
    pr.root.position.set(p.x, 0, p.z);
    pr.root.rotation.y = p.facing;
    if (engine.phase === 'victory') {
      pr.body.rotation.x = 0;
      pr.body.position.y = Math.abs(Math.sin(this.time * 9)) * 0.62;
      pr.armL.rotation.x = -2.7;
      pr.armR.rotation.x = -2.7;
    } else if (p.stunTimer > 0) {
      pr.body.rotation.x = -0.5;
      pr.body.position.y = 0.12;
    } else {
      pr.body.rotation.x = engine.tetheredId ? -0.18 : 0; // Dramatic lean back when tugging a stubborn Bakra!
      pr.body.position.y = 0;
      const moving = Math.hypot(p.vx, p.vz) > 0.2;
      const swing = moving ? Math.sin(p.animPhase) * 0.72 : 0;
      pr.legL.rotation.x = swing;
      pr.legR.rotation.x = -swing;
      pr.armL.rotation.x = engine.tetheredId ? -1.2 : -swing * 0.85;
      pr.armR.rotation.x = engine.tetheredId ? -1.2 : swing * 0.85;
    }
    pr.root.visible = p.invulnTimer <= 0 || Math.floor(this.time * 16) % 2 === 0;
    if (pr.faceMask) pr.faceMask.visible = p.maskTimer > 0;

    // Player ring + Click-target ring
    this.playerRing.position.set(p.x, 0.035, p.z);
    if (engine.feverTimer > 0) {
      this.playerRing.material.color.set('#ffd43b');
      const sc = 1.2 + Math.sin(this.time * 14) * 0.1;
      this.playerRing.scale.set(sc, sc, 1);
    } else {
      this.playerRing.material.color.set('#06d6a0');
      this.playerRing.scale.set(1, 1, 1);
    }

    if (engine.phase === 'playing' && p.targetX !== null && p.targetZ !== null) {
      this.targetRing.visible = true;
      this.targetRing.position.set(p.targetX, 0.045, p.targetZ);
      this.targetRing.material.color.set(p.targetKind === 'pen' ? '#22c55e' : p.targetKind === 'bakra' ? '#ffd43b' : '#38bdf8');
      const s = 0.92 + Math.sin(this.time * 12) * 0.16;
      this.targetRing.scale.set(s, s, 1);
    } else {
      this.targetRing.visible = false;
    }

    // Khunta Pen glow pulses brightly whenever you have a Bakra on your rope!
    this.penGlow.material.opacity = engine.tetheredId ? (0.36 + Math.sin(this.time * 10) * 0.14) : 0.22;

    // Live 3D Taut Rope + Thrown Spinning Lasso Hoop
    const tethered = engine.tetheredId ? engine.bakras.find((b) => b.id === engine.tetheredId) : null;
    if (tethered && tethered.state === 'tethered') {
      const start = new THREE.Vector3(p.x, 0.78, p.z);
      const end = new THREE.Vector3(tethered.x, 0.68 * (tethered.def.scale || 1), tethered.z);
      const mid = start.clone().add(end).multiplyScalar(0.5);
      const len = Math.max(0.1, start.distanceTo(end));
      this.ropeMesh.visible = true;
      this.ropeMesh.position.copy(mid);
      this.ropeMesh.scale.set(1, 1, len);
      this.ropeMesh.lookAt(end);
      if (engine.feverTimer > 0) this.ropeMat.color.set('#ffe45e');
      else if (engine.ropeTension > 0.7) this.ropeMat.color.set('#ff3b30');
      else if (engine.ropeTension > 0.4) this.ropeMat.color.set('#ff922b');
      else this.ropeMat.color.set('#f5b942');
    } else if (engine.lassoFlight) {
      const lf = engine.lassoFlight;
      const start = new THREE.Vector3(p.x, 0.82, p.z);
      const end = new THREE.Vector3(lf.x, 0.72, lf.z);
      const mid = start.clone().add(end).multiplyScalar(0.5);
      this.ropeMesh.visible = true;
      this.ropeMesh.position.copy(mid);
      this.ropeMesh.scale.set(1, 1, Math.max(0.1, start.distanceTo(end)));
      this.ropeMesh.lookAt(end);
      this.ropeMat.color.set('#ffd43b');
    } else {
      this.ropeMesh.visible = false;
    }

    if (engine.lassoFlight) {
      this.lassoHoop.visible = true;
      this.lassoHoop.position.set(engine.lassoFlight.x, 0.72, engine.lassoFlight.z);
      this.lassoHoop.rotation.z += dt * 18;
    } else {
      this.lassoHoop.visible = false;
    }

    // Turbo Bakra Red Charge Arrow Telegraph
    const winding = engine.bakras.find((b) => b.state === 'windup');
    if (winding) {
      this.chargeBeam.visible = true;
      this.chargeBeam.position.set(winding.x, 0.05, winding.z);
      this.chargeBeam.rotation.y = Math.atan2(winding.chargeDirX, winding.chargeDirZ);
      this.chargeBeam.scale.set(1, 1, 3.6);
      this.chargeBeam.material.opacity = 0.45 + Math.sin(this.time * 24) * 0.25;
    } else {
      this.chargeBeam.visible = false;
    }

    // Chara Grass Bait Bundle + Lure Ring
    if (engine.chara) {
      this.charaMesh.visible = true;
      this.charaMesh.position.set(engine.chara.x, 0.04, engine.chara.z);
      this.charaMesh.rotation.y += dt * 0.8;
      this.charaRing.visible = true;
      this.charaRing.position.set(engine.chara.x, 0.03, engine.chara.z);
      const cs = (engine.chara.radius * 0.45) * (0.95 + Math.sin(this.time * 7) * 0.06);
      this.charaRing.scale.set(cs, cs, 1);
    } else {
      this.charaMesh.visible = false;
      this.charaRing.visible = false;
    }

    // Mask Pickup & Rope Bundle Pickup
    if (engine.maskPickup) {
      this.maskPickupMesh.visible = true;
      this.maskPickupMesh.position.set(engine.maskPickup.x, Math.sin(this.time * 5) * 0.08, engine.maskPickup.z);
      this.maskPickupMesh.rotation.y += dt * 2.2;
    } else {
      this.maskPickupMesh.visible = false;
    }
    if (engine.ropePickup) {
      this.ropePickupMesh.visible = true;
      this.ropePickupMesh.position.set(engine.ropePickup.x, Math.sin(this.time * 5 + 1) * 0.08, engine.ropePickup.z);
      this.ropePickupMesh.rotation.y += dt * 2.0;
    } else {
      this.ropePickupMesh.visible = false;
    }

    // Poo Piles & Susu Puddles
    this.pooPool.forEach((m, i) => {
      const po = engine.poos[i];
      if (po) {
        m.visible = true;
        m.position.set(po.x, 0, po.z);
        if (m.userData.flies) m.userData.flies.rotation.y += dt * 7;
      } else {
        m.visible = false;
      }
    });
    this.susuPool.forEach((m, i) => {
      const su = engine.susus[i];
      if (su) {
        m.visible = true;
        m.position.set(su.x, 0.026, su.z);
      } else {
        m.visible = false;
      }
    });

    // Particles
    const zMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.maxParticles; i++) {
      const pt = this.particles[i];
      if (!pt) { this.pMesh.setMatrixAt(i, zMat); continue; }
      pt.life -= dt;
      if (pt.life <= 0) { this.particles.splice(i, 1); i--; continue; }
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

    // Flying 3D Gold Coins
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
      if (u >= 1) { this.scene.remove(fc.mesh); this.flyingCoins.splice(i, 1); }
    }

    // Responsive Framing for both 9:16 mobile portrait & 16:10 desktop
    const portrait = this.width / this.height < 0.85;
    const tx = p.x * (portrait ? 0.34 : 0.22);
    const ty = portrait ? 10.6 : 8.2;
    const tz = portrait ? 11.4 : 8.9;
    const lx = p.x * 0.24;
    const lz = p.z * 0.14 - 0.55;

    const lerpAmt = 1 - Math.exp(-5.5 * dt);
    this.camPos.x = THREE.MathUtils.lerp(this.camPos.x, tx, lerpAmt);
    this.camPos.y = THREE.MathUtils.lerp(this.camPos.y, ty, lerpAmt);
    this.camPos.z = THREE.MathUtils.lerp(this.camPos.z, tz, lerpAmt);
    this.camLook.x = THREE.MathUtils.lerp(this.camLook.x, lx, lerpAmt);
    this.camLook.y = THREE.MathUtils.lerp(this.camLook.y, 0.55, lerpAmt);
    this.camLook.z = THREE.MathUtils.lerp(this.camLook.z, lz, lerpAmt);

    let sx = 0, sy = 0;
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
