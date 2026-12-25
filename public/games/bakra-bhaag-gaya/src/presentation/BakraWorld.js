// Bakra Bhaag Gaya! — Revamped 3D Presentation (Pitthu Garam Pro visual standard)
// Clean smooth daylight MeshLambert / MeshStandard shading, 2048px soft PCF shadows,
// zero harsh ink shells, rich procedural CanvasTextures, and spacious Pakistani mohalla chowk!
import * as THREE from 'three';
import { ARENA } from '../core/BakraEngine.js';

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();

const MAT_CACHE = new Map();
function lam(color, extra = null) {
  const key = extra ? `${color}_${JSON.stringify(extra)}` : color;
  if (!MAT_CACHE.has(key)) {
    MAT_CACHE.set(key, new THREE.MeshLambertMaterial({ color, ...(extra || {}) }));
  }
  return MAT_CACHE.get(key);
}

function std(color, roughness = 0.72, metalness = 0.05) {
  const key = `s_${color}_${roughness}_${metalness}`;
  if (!MAT_CACHE.has(key)) {
    MAT_CACHE.set(key, new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  }
  return MAT_CACHE.get(key);
}

function mesh(geo, mat, cast = true, recv = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = recv;
  return m;
}

/* -------------------- Procedural High-Detail CanvasTextures -------------------- */

function makeSkyDome(top, mid, bot) {
  const g = new THREE.SphereGeometry(120, 28, 18);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const cTop = new THREE.Color(top);
  const cMid = new THREE.Color(mid);
  const cBot = new THREE.Color(bot);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = THREE.MathUtils.clamp((pos.getY(i) / 120 + 0.08) / 1.08, 0, 1);
    if (y < 0.36) tmp.copy(cBot).lerp(cMid, y / 0.36);
    else tmp.copy(cMid).lerp(cTop, (y - 0.36) / 0.64);
    col[i * 3] = tmp.r;
    col[i * 3 + 1] = tmp.g;
    col[i * 3 + 2] = tmp.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.Mesh(
    g,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })
  );
}

/** Sunlit dusty mohalla chowk ground texture with organic grain, chalk court markings, & manhole! */
function makeChowkGroundTexture(baseCol, darkCol, night) {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 1024;
  const ctx = cv.getContext('2d');

  ctx.fillStyle = baseCol;
  ctx.fillRect(0, 0, 1024, 1024);

  // Organic dusty patches & soft warm sunlight variation
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 420; i++) {
    const x = rand() * 1024;
    const y = rand() * 1024;
    const rx = 18 + rand() * 58;
    const ry = 10 + rand() * 34;
    ctx.fillStyle = i % 2 === 0
      ? (night ? 'rgba(255,220,180,0.035)' : 'rgba(255,246,226,0.16)')
      : (night ? 'rgba(18,12,26,0.09)' : 'rgba(128,88,52,0.09)');
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle pebbles & soil grain
  for (let i = 0; i < 1600; i++) {
    const x = rand() * 1024;
    const y = rand() * 1024;
    const r = 1 + rand() * 2.5;
    ctx.fillStyle = i % 3 === 0 ? darkCol : 'rgba(255,248,232,0.22)';
    ctx.globalAlpha = 0.28 + rand() * 0.22;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Faint brick/stone pavers border frame around the chowk
  ctx.strokeStyle = night ? 'rgba(240,235,255,0.22)' : 'rgba(255,253,245,0.68)';
  ctx.lineWidth = 7;
  ctx.strokeRect(58, 72, 908, 880);

  // Subtle street play-circle chalk mark in center
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(512, 560, 128, 0, Math.PI * 2);
  ctx.stroke();

  // Classic mohalla round manhole cover off to the right
  ctx.fillStyle = night ? '#3c3442' : '#786655';
  ctx.beginPath();
  ctx.arc(765, 620, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = night ? '#261e2e' : '#57473a';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(765, 620, 22, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Colorful woven Pakistani charpai texture */
function makeCharpaiTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#f5e4c2';
  ctx.fillRect(0, 0, 256, 256);
  const cols = ['#e8352e', '#1ca8b8', '#ffb81c', '#2fa84f', '#ec4899'];
  for (let y = 0; y < 256; y += 16) {
    for (let x = 0; x < 256; x += 16) {
      ctx.fillStyle = cols[((x / 16) + (y / 16)) % cols.length];
      ctx.fillRect(x + 2, y + 2, 12, 12);
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.fillRect(x + 4, y + 4, 8, 8);
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Painted wooden Khunta Pen signboard */
function makePenSignTexture() {
  const cv = document.createElement('canvas');
  cv.width = 384;
  cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#f4d9a6';
  ctx.fillRect(0, 0, 384, 128);
  ctx.strokeStyle = '#6b3a1c';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 370, 114);
  ctx.fillStyle = '#2d5a27';
  ctx.font = 'bold 46px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('KHUNTA PEN', 192, 66);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Subtle embroidered Pakistani kurta/shirt pattern texture */
function makeKurtaTexture(baseCol, accentCol) {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = baseCol;
  ctx.fillRect(0, 0, 128, 128);
  // Subtle embroidered neckline placket
  ctx.fillStyle = accentCol;
  ctx.fillRect(58, 0, 12, 46);
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(62, 6, 4, 6);
  ctx.fillRect(62, 18, 4, 6);
  ctx.fillRect(62, 30, 4, 6);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Striped Pakistani Mandi awning texture */
function makeAwningTexture(cA, cB) {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 128;
  const ctx = cv.getContext('2d');
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? cA : cB;
    ctx.fillRect(i * 32, 0, 32, 128);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft contact shadow blob texture */
function makeShadowBlob() {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 128;
  const ctx = cv.getContext('2d');
  const gr = ctx.createRadialGradient(64, 64, 12, 64, 64, 60);
  gr.addColorStop(0, 'rgba(30,18,12,0.4)');
  gr.addColorStop(1, 'rgba(30,18,12,0)');
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  return tex;
}
const SHADOW_BLOB_MAT = new THREE.MeshBasicMaterial({ map: makeShadowBlob(), transparent: true, depthWrite: false });

/* -------------------- Smooth Stylized Architectural Builders -------------------- */

function buildHouse(w, h, d, wallCol, trimCol, doorCol, night) {
  const g = new THREE.Group();
  // Main plaster wall
  const body = mesh(new THREE.BoxGeometry(w, h, d), lam(wallCol));
  body.position.y = h / 2;
  g.add(body);

  // Raised roof parapet & trim cornice
  const cornice = mesh(new THREE.BoxGeometry(w + 0.25, 0.22, d + 0.25), lam(trimCol));
  cornice.position.y = h + 0.1;
  g.add(cornice);

  // Decorative front plinth base strip
  const base = mesh(new THREE.BoxGeometry(w + 0.1, 0.65, d + 0.1), lam(trimCol));
  base.position.y = 0.32;
  g.add(base);

  // Double wooden carved Pakistani door
  const doorFrame = mesh(new THREE.BoxGeometry(1.45, 2.25, 0.16), lam(trimCol));
  doorFrame.position.set(0, 1.15, d / 2 + 0.04);
  g.add(doorFrame);
  const door = mesh(new THREE.BoxGeometry(1.18, 2.02, 0.12), std(doorCol, 0.68));
  door.position.set(0, 1.05, d / 2 + 0.08);
  g.add(door);
  // Center seam & brass knockers
  const seam = mesh(new THREE.BoxGeometry(0.05, 1.98, 0.14), lam('#2a1a12'));
  seam.position.set(0, 1.05, d / 2 + 0.09);
  g.add(seam);
  for (const s of [-0.18, 0.18]) {
    const k = mesh(new THREE.SphereGeometry(0.06, 8, 8), std('#f5c542', 0.35, 0.65));
    k.position.set(s, 1.1, d / 2 + 0.15);
    g.add(k);
  }

  // Multi-pane upper windows (white frame + recessed glass + mullions)
  const winCount = Math.max(1, Math.floor(w / 2.2));
  for (let i = 0; i < winCount; i++) {
    const wx = (i - (winCount - 1) / 2) * 2.0;
    const wy = h > 5.0 ? 4.2 : 3.4;
    if (wy > h - 0.8) continue;
    const frame = mesh(new THREE.BoxGeometry(1.25, 1.4, 0.14), lam(trimCol));
    frame.position.set(wx, wy, d / 2 + 0.04);
    g.add(frame);
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.98, 1.12),
      night ? new THREE.MeshBasicMaterial({ color: '#ffd984' }) : std('#5c7c96', 0.25, 0.15)
    );
    glass.position.set(wx, wy, d / 2 + 0.12);
    g.add(glass);
    const barV = mesh(new THREE.BoxGeometry(0.07, 1.16, 0.05), lam(trimCol));
    barV.position.set(wx, wy, d / 2 + 0.13);
    g.add(barV);
    const barH = mesh(new THREE.BoxGeometry(1.02, 0.07, 0.05), lam(trimCol));
    barH.position.set(wx, wy, d / 2 + 0.13);
    g.add(barH);
  }

  return g;
}

/** Layered warm-and-cool stylized neem tree (matches Pitthu Garam Pro!) */
function buildNeemTree(scale = 1) {
  const g = new THREE.Group();
  const trunk = mesh(new THREE.CylinderGeometry(0.22, 0.36, 2.7, 10), lam('#6b4226'));
  trunk.position.y = 1.35;
  trunk.rotation.z = 0.04;
  g.add(trunk);

  const puffs = [
    [0, 3.3, 0, 1.55, '#3b8c3b'],
    [-0.85, 2.95, 0.35, 1.12, '#4ba843'],
    [0.9, 3.0, -0.25, 1.18, '#2d7a36'],
    [0.15, 3.9, 0.4, 1.05, '#66bf4a'],
    [-0.45, 3.65, -0.55, 0.95, '#e87834'], // Warm autumn-gold sunlit tuft!
  ];
  for (const [x, y, z, r, col] of puffs) {
    const p = mesh(new THREE.IcosahedronGeometry(r, 1), lam(col));
    p.position.set(x, y, z);
    p.scale.set(1.1, 0.85, 1.05);
    g.add(p);
  }
  g.scale.setScalar(scale);
  return g;
}

/** Raised flowerbed planter with colorful bougainvillea puffs */
function buildFlowerPlanter(colorA = '#e84a90', colorB = '#f5c542') {
  const g = new THREE.Group();
  const box = mesh(new THREE.BoxGeometry(1.7, 0.52, 0.68), lam('#f4ebd8'));
  box.position.y = 0.26;
  g.add(box);
  const soil = mesh(new THREE.BoxGeometry(1.52, 0.1, 0.52), lam('#63432b'));
  soil.position.y = 0.5;
  g.add(soil);
  for (let i = 0; i < 4; i++) {
    const b = mesh(new THREE.DodecahedronGeometry(0.28, 0), lam(i % 2 === 0 ? '#3a9e42' : i === 1 ? colorA : colorB));
    b.position.set(-0.5 + i * 0.34, 0.68 + (i % 2) * 0.08, 0);
    g.add(b);
  }
  return g;
}

/** Parked Green & Yellow Pakistani Auto-Rickshaw (Tuk-Tuk) */
function buildRickshawProp() {
  const g = new THREE.Group();
  // Lower body
  const base = mesh(new THREE.BoxGeometry(2.3, 0.78, 1.32), std('#148c46', 0.45, 0.1));
  base.position.y = 0.66;
  g.add(base);
  const stripe = mesh(new THREE.BoxGeometry(2.34, 0.18, 1.35), std('#ffcf3d', 0.45));
  stripe.position.y = 0.96;
  g.add(stripe);
  // Roof canopy
  const roof = mesh(new THREE.BoxGeometry(2.08, 0.68, 1.24), lam('#28202c'));
  roof.position.set(-0.1, 1.48, 0);
  g.add(roof);
  // Front cab & windshield
  const cab = mesh(new THREE.BoxGeometry(0.42, 0.66, 1.04), std('#e8352e', 0.45));
  cab.position.set(1.06, 0.72, 0);
  g.add(cab);
  const shield = mesh(new THREE.BoxGeometry(0.08, 0.48, 0.94), std('#93d8ff', 0.15, 0.2));
  shield.position.set(1.04, 1.22, 0);
  g.add(shield);
  // Headlight
  const hl = mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 12), std('#fff3b0', 0.2));
  hl.rotation.z = Math.PI / 2;
  hl.position.set(1.28, 0.7, 0);
  g.add(hl);
  // 3 Rubber wheels
  const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.2, 16);
  const wheelMat = lam('#262028');
  for (const [wx, wz] of [[0.92, 0], [-0.75, 0.64], [-0.75, -0.64]]) {
    const w = mesh(wheelGeo, wheelMat);
    w.rotation.x = Math.PI / 2;
    w.position.set(wx, 0.28, wz);
    g.add(w);
  }
  return g;
}

/* -------------------- Pitthu-Pro Smooth Stylized Characters & Sculpted Bakras -------------------- */

function buildHeroRig(opts) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const skin = '#c98b5e';
  const kurtaMat = new THREE.MeshLambertMaterial({ map: makeKurtaTexture(opts.kurta || '#fff6e4', opts.vest || '#1ca8b8') });
  const vestMat = opts.vest ? lam(opts.vest) : null;
  const pantsMat = lam(opts.pants || '#235789');
  const shoeMat = lam(opts.shoes || '#e85d38');
  const soleMat = lam('#ffffff');
  const hairMat = lam('#26171d');

  // Ground contact shadow blob
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), SHADOW_BLOB_MAT);
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.02;
  root.add(sh);

  // Smooth tapered kurta torso
  const torso = mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.66, 16), kurtaMat);
  torso.position.y = 0.86;
  body.add(torso);
  if (vestMat) {
    const vBack = mesh(new THREE.BoxGeometry(0.46, 0.42, 0.16), vestMat);
    vBack.position.set(0, 0.94, -0.14);
    body.add(vBack);
    for (const s of [-0.14, 0.14]) {
      const vf = mesh(new THREE.BoxGeometry(0.16, 0.42, 0.18), vestMat);
      vf.position.set(s, 0.94, 0.13);
      body.add(vf);
    }
  }

  // Smooth proportional legs with sneakers + white soles
  const makeLeg = (s) => {
    const g = new THREE.Group();
    g.position.set(s * 0.12, 0.56, 0);
    const leg = mesh(new THREE.CapsuleGeometry(0.082, 0.34, 6, 12), pantsMat);
    leg.position.y = -0.22;
    g.add(leg);
    const shoe = mesh(new THREE.BoxGeometry(0.18, 0.12, 0.3), shoeMat);
    shoe.position.set(0, -0.49, 0.06);
    g.add(shoe);
    const sole = mesh(new THREE.BoxGeometry(0.19, 0.04, 0.31), soleMat);
    sole.position.set(0, -0.54, 0.06);
    g.add(sole);
    body.add(g);
    return g;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  // Smooth arms with cuffed sleeves & rounded hands
  const makeArm = (s) => {
    const g = new THREE.Group();
    g.position.set(s * 0.28, 1.08, 0);
    const arm = mesh(new THREE.CapsuleGeometry(0.068, 0.32, 6, 10), kurtaMat);
    arm.position.y = -0.2;
    g.add(arm);
    const hand = mesh(new THREE.SphereGeometry(0.075, 10, 10), lam(skin));
    hand.position.y = -0.42;
    g.add(hand);
    body.add(g);
    return g;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // Expressive sculpted head
  const head = new THREE.Group();
  head.position.set(0, 1.46, 0);
  const cranium = mesh(new THREE.SphereGeometry(0.28, 20, 16), lam(skin));
  head.add(cranium);
  for (const s of [-1, 1]) {
    const ear = mesh(new THREE.SphereGeometry(0.06, 10, 8), lam(skin));
    ear.position.set(s * 0.27, -0.02, 0);
    head.add(ear);
    // Bright expressive eyes with specular catchlight
    const eyeW = mesh(new THREE.SphereGeometry(0.058, 10, 10), lam('#ffffff'), false);
    eyeW.position.set(s * 0.098, 0.03, 0.235);
    eyeW.scale.set(1, 1.15, 0.55);
    head.add(eyeW);
    const pupil = mesh(new THREE.SphereGeometry(0.034, 8, 8), lam('#24121f'), false);
    pupil.position.set(s * 0.098, 0.03, 0.262);
    head.add(pupil);
    const shine = mesh(new THREE.SphereGeometry(0.013, 6, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' }), false);
    shine.position.set(s * 0.088, 0.048, 0.285);
    head.add(shine);
    // Soft eyebrows
    const brow = mesh(new THREE.BoxGeometry(0.095, 0.022, 0.025), hairMat, false);
    brow.position.set(s * 0.098, 0.115, 0.245);
    head.add(brow);
  }
  const nose = mesh(new THREE.SphereGeometry(0.04, 8, 8), lam('#b8784c'), false);
  nose.position.set(0, -0.02, 0.265);
  head.add(nose);
  const smile = mesh(new THREE.TorusGeometry(0.055, 0.014, 6, 12, Math.PI), lam('#8f2d3b'), false);
  smile.rotation.z = Math.PI;
  smile.position.set(0, -0.095, 0.245);
  head.add(smile);

  // Soft sculpted hair cap + playful tuft
  const hair = mesh(new THREE.SphereGeometry(0.295, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
  hair.rotation.x = -0.35;
  hair.position.set(0, 0.03, -0.02);
  head.add(hair);
  const tuft = mesh(new THREE.SphereGeometry(0.11, 10, 8), hairMat);
  tuft.position.set(0.05, 0.27, 0.12);
  tuft.scale.set(1.2, 0.7, 1.0);
  head.add(tuft);

  // Wearable 3D Blue Protective Face Mask (when player equips Mask Pickup!)
  const faceMask = new THREE.Group();
  const maskCloth = mesh(new THREE.BoxGeometry(0.32, 0.16, 0.12), std('#38bdf8', 0.55));
  maskCloth.position.set(0, -0.085, 0.245);
  faceMask.add(maskCloth);
  const strap = mesh(new THREE.TorusGeometry(0.265, 0.015, 6, 20), lam('#f0f9ff'), false);
  strap.rotation.x = Math.PI / 2;
  strap.position.set(0, -0.06, 0.01);
  faceMask.add(strap);
  faceMask.visible = false;
  head.add(faceMask);

  body.add(head);
  root.scale.setScalar(1.1);
  return { root, body, legL, legR, armL, armR, head, faceMask };
}

/** Sculpted smooth chunky 3D Pakistani Bakra / VIP Dumba / Turbo / Sabzi / BOO BAKRA! */
function buildBakraRig(type, def) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const coat = def.coat || '#a8683a';
  const belly = def.belly || '#f5e3c6';
  const isVip = type === 'vip';
  const isSabzi = type === 'sabzi';
  const isTurbo = type === 'turbo';
  const isBoo = type === 'boo';

  // Soft contact shadow underneath goat
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.5), SHADOW_BLOB_MAT);
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.02;
  root.add(sh);

  const coatMat = lam(coat);
  const bellyMat = lam(belly);
  const hoofMat = lam('#2b1e24');
  const hornMat = std(isTurbo ? '#f5d08a' : '#8c6844', 0.5);

  // Smooth chunky torso
  const torso = mesh(new THREE.CapsuleGeometry(0.3, 0.52, 8, 16), coatMat);
  torso.rotation.x = Math.PI / 2;
  torso.position.set(0, 0.58, 0);
  body.add(torso);

  const chest = mesh(new THREE.SphereGeometry(0.28, 14, 12), bellyMat);
  chest.position.set(0, 0.5, 0.05);
  chest.scale.set(0.92, 0.85, 1.38);
  body.add(chest);

  // Tapered smooth neck connecting torso -> head
  const neck = mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.42, 12), coatMat);
  neck.rotation.x = 0.5;
  neck.position.set(0, 0.72, 0.34);
  body.add(neck);

  // Fluffy layered wool clouds + festive Eid marigold garland & brass bell for VIP Dumba!
  if (isVip) {
    const woolMat = lam('#ffffff');
    for (const [wx, wy, wz, wr] of [[-0.2, 0.68, 0.1, 0.22], [0.2, 0.68, 0.1, 0.22], [0, 0.76, -0.14, 0.25], [-0.15, 0.64, -0.22, 0.2], [0.15, 0.64, -0.22, 0.2]]) {
      const puff = mesh(new THREE.SphereGeometry(wr, 12, 10), woolMat);
      puff.position.set(wx, wy, wz);
      body.add(puff);
    }
    const garlandCols = ['#e8352e', '#ffcf3d', '#ff6b2b', '#ffcf3d', '#e8352e'];
    for (let i = 0; i < 9; i++) {
      const a = -1.25 + (i / 8) * 2.5;
      const fl = mesh(new THREE.SphereGeometry(0.068, 8, 8), lam(garlandCols[i % garlandCols.length]));
      fl.position.set(Math.sin(a) * 0.24, 0.67 - Math.cos(a) * 0.15, 0.38 + Math.cos(a) * 0.09);
      body.add(fl);
    }
    // Shiny golden collar bell (ghungroo!)
    const bell = mesh(new THREE.SphereGeometry(0.08, 10, 10), std('#ffd43b', 0.25, 0.7));
    bell.position.set(0, 0.44, 0.48);
    body.add(bell);
  }

  // Painted brown spots for mischievous Sabzi Chor
  if (isSabzi) {
    const spotMat = lam('#5c3419');
    for (const [sx, sy, sz, sr] of [[-0.2, 0.66, 0.04, 0.15], [0.18, 0.6, -0.14, 0.14], [0, 0.78, -0.12, 0.12]]) {
      const sp = mesh(new THREE.SphereGeometry(sr, 10, 8), spotMat);
      sp.position.set(sx, sy, sz);
      body.add(sp);
    }
  }

  // Expressive sculpted goat head
  const head = mesh(new THREE.SphereGeometry(0.22, 16, 14), coatMat);
  head.position.set(0, 0.88, 0.46);
  head.scale.set(0.95, 0.96, 1.18);
  body.add(head);
  const snout = mesh(new THREE.SphereGeometry(0.14, 12, 10), bellyMat);
  snout.position.set(0, 0.8, 0.66);
  snout.scale.set(0.92, 0.78, 1.1);
  body.add(snout);
  const nose = mesh(new THREE.SphereGeometry(0.05, 8, 8), lam('#ff85a1'), false);
  nose.position.set(0, 0.82, 0.78);
  body.add(nose);
  // Goatee beard
  const beard = mesh(new THREE.ConeGeometry(0.055, 0.17, 8), coatMat);
  beard.rotation.x = Math.PI;
  beard.position.set(0, 0.64, 0.63);
  body.add(beard);

  // Floppy ears + curved ridged horns + wide cartoon eyes!
  for (const s of [-1, 1]) {
    const ear = mesh(new THREE.BoxGeometry(0.22, 0.07, 0.1), coatMat);
    ear.position.set(s * 0.25, 0.88, 0.39);
    ear.rotation.z = s * -0.45;
    body.add(ear);

    const horn = mesh(new THREE.ConeGeometry(0.055, isTurbo ? 0.42 : 0.32, 10), hornMat);
    horn.position.set(s * 0.11, 1.14, 0.36);
    horn.rotation.x = -0.58;
    horn.rotation.z = s * -0.32;
    body.add(horn);

    const eyeW = mesh(new THREE.SphereGeometry(0.068, 10, 10), lam('#ffffff'), false);
    eyeW.position.set(s * 0.125, 0.94, 0.59);
    body.add(eyeW);
    const pupil = mesh(new THREE.SphereGeometry(0.036, 8, 8), lam(isTurbo ? '#e8352e' : isBoo ? '#84cc16' : '#24121f'), false);
    pupil.position.set(s * 0.125, 0.94, 0.64);
    body.add(pupil);
  }

  // Goofy sticking-out pink tongue on BOO BAKRA!
  if (isBoo) {
    const tongue = mesh(new THREE.BoxGeometry(0.085, 0.15, 0.05), lam('#ff5c9e'), false);
    tongue.position.set(0.04, 0.68, 0.78);
    tongue.rotation.x = 0.4;
    tongue.rotation.z = -0.2;
    body.add(tongue);
  }

  // 4 Animated Trotting Legs with hooves
  const legs = [];
  for (const [lx, lz] of [[-0.15, 0.28], [0.15, 0.28], [-0.15, -0.28], [0.15, -0.28]]) {
    const lg = new THREE.Group();
    lg.position.set(lx, 0.42, lz);
    const shin = mesh(new THREE.CylinderGeometry(0.062, 0.054, 0.32, 10), coatMat);
    shin.position.y = -0.16;
    lg.add(shin);
    const hoof = mesh(new THREE.CylinderGeometry(0.06, 0.068, 0.1, 10), hoofMat);
    hoof.position.y = -0.36;
    lg.add(hoof);
    body.add(lg);
    legs.push(lg);
  }

  // Wagging tail
  const tail = new THREE.Group();
  tail.position.set(0, 0.68, -0.4);
  const tCone = mesh(new THREE.ConeGeometry(0.065, 0.22, 8), coatMat);
  tCone.rotation.x = -0.65;
  tCone.position.set(0, 0.08, -0.06);
  tail.add(tCone);
  body.add(tail);

  // Stolen Pink Dupatta
  const dupatta = mesh(new THREE.BoxGeometry(0.18, 0.05, 0.56), lam('#ff5c9e'));
  dupatta.position.set(0.1, 0.72, 0.85);
  dupatta.rotation.y = 0.35;
  dupatta.visible = false;
  body.add(dupatta);

  // Dizzy spinning stars
  const dizzyGroup = new THREE.Group();
  dizzyGroup.position.set(0, 1.42, 0.38);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), new THREE.MeshBasicMaterial({ color: '#ffd43b' }));
    star.position.set(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3);
    dizzyGroup.add(star);
  }
  dizzyGroup.visible = false;
  body.add(dizzyGroup);

  // Toxic green floating stink cloud puffs (Smelly Susu Bakra & BOO BAKRA!)
  const stinkGroup = new THREE.Group();
  stinkGroup.position.set(0, 1.05, 0);
  const stinkMat = new THREE.MeshBasicMaterial({ color: '#84cc16', transparent: true, opacity: 0.72 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.14 + (i % 2) * 0.05, 10, 8), stinkMat);
    puff.position.set(Math.cos(a) * 0.42, (i % 2) * 0.24, Math.sin(a) * 0.42);
    stinkGroup.add(puff);
  }
  stinkGroup.visible = isBoo;
  body.add(stinkGroup);

  // Clean translucent ground marker ring
  const ringCol = isBoo ? '#84cc16' : isVip ? '#ffd43b' : isTurbo ? '#ff4433' : '#ffffff';
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.46, 0.58, 28),
    new THREE.MeshBasicMaterial({ color: ringCol, transparent: true, opacity: isBoo || isVip || isTurbo ? 0.85 : 0.42, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  root.add(ring);

  root.scale.setScalar(def.scale || 1);
  return { root, body, legs, tail, dupatta, dizzyGroup, stinkGroup, ring };
}

function buildCharaMesh() {
  const g = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const a = -0.55 + i * 0.22;
    const blade = mesh(new THREE.BoxGeometry(0.13, 0.45, 0.65), lam(i % 2 === 0 ? '#2fa84f' : '#4ade80'));
    blade.position.set(Math.sin(a) * 0.14, 0.2, 0);
    blade.rotation.set(0, a * 0.6, a * 0.35);
    g.add(blade);
  }
  const tie = mesh(new THREE.TorusGeometry(0.22, 0.04, 8, 16), lam('#d97706'));
  tie.rotation.x = Math.PI / 2;
  tie.position.y = 0.18;
  g.add(tie);
  return g;
}

function buildPooMesh() {
  const g = new THREE.Group();
  const m1 = mesh(new THREE.SphereGeometry(0.24, 12, 10), lam('#6b3e1d'));
  m1.position.y = 0.09; m1.scale.y = 0.62; g.add(m1);
  const m2 = mesh(new THREE.SphereGeometry(0.17, 12, 10), lam('#7d4923'));
  m2.position.y = 0.21; m2.scale.y = 0.7; g.add(m2);
  const m3 = mesh(new THREE.ConeGeometry(0.1, 0.18, 10), lam('#6b3e1d'));
  m3.position.y = 0.34; g.add(m3);
  const flies = new THREE.Group();
  flies.position.y = 0.48;
  for (let i = 0; i < 2; i++) {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), new THREE.MeshBasicMaterial({ color: '#1f1224' }));
    f.position.set(i === 0 ? 0.24 : -0.24, i * 0.08, 0);
    flies.add(f);
  }
  g.add(flies);
  g.userData.flies = flies;
  return g;
}

function buildMaskPickupMesh() {
  const g = new THREE.Group();
  const cloth = mesh(new THREE.BoxGeometry(0.62, 0.38, 0.14), std('#38bdf8', 0.45));
  cloth.position.y = 0.52;
  g.add(cloth);
  const pad = mesh(new THREE.BoxGeometry(0.48, 0.24, 0.06), lam('#e0f2fe'), false);
  pad.position.set(0, 0.52, 0.075);
  g.add(pad);
  for (const s of [-1, 1]) {
    const loop = mesh(new THREE.TorusGeometry(0.11, 0.022, 8, 16), lam('#ffffff'));
    loop.position.set(s * 0.34, 0.52, 0);
    g.add(loop);
  }
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.54, 0.72, 28),
    new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.82, side: THREE.DoubleSide })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.04;
  g.add(halo);
  return g;
}

function buildRopePickupMesh() {
  const g = new THREE.Group();
  const r1 = mesh(new THREE.TorusGeometry(0.32, 0.08, 10, 22), std('#f5b942', 0.55));
  r1.rotation.x = Math.PI / 2; r1.position.y = 0.42; g.add(r1);
  const r2 = mesh(new THREE.TorusGeometry(0.24, 0.07, 10, 22), std('#ffd43b', 0.5));
  r2.rotation.x = Math.PI / 2; r2.position.y = 0.54; g.add(r2);
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.54, 0.72, 28),
    new THREE.MeshBasicMaterial({ color: '#ffd43b', transparent: true, opacity: 0.86, side: THREE.DoubleSide })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.04;
  g.add(halo);
  return g;
}

/* -------------------- Main World Class -------------------- */

export class BakraWorld {
  constructor(canvas, config) {
    this.canvas = canvas;
    this.config = config;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.5, 260);
    this.camPos = new THREE.Vector3(0, 11.2, 13.8);
    this.camLook = new THREE.Vector3(0, 0.6, -0.5);

    this.hemi = new THREE.HemisphereLight('#ffffff', '#b4906e', 1.55);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight('#fff7e6', 2.45);
    this.sun.position.set(10, 18, 12);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -16;
    this.sun.shadow.camera.right = 16;
    this.sun.shadow.camera.top = 16;
    this.sun.shadow.camera.bottom = -16;
    this.sun.shadow.near = 1;
    this.sun.shadow.far = 64;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.02;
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
    this.playerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.62, 32),
      new THREE.MeshBasicMaterial({ color: '#2f8fe0', transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    this.playerRing.rotation.x = -Math.PI / 2;
    this.playerRing.position.y = 0.035;
    this.scene.add(this.playerRing);

    this.targetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.36, 0.54, 28),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    this.targetRing.rotation.x = -Math.PI / 2;
    this.targetRing.position.y = 0.048;
    this.targetRing.visible = false;
    this.scene.add(this.targetRing);

    // Spacious glowing emerald Khunta Pen floor marker
    this.penGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(ARENA.pen.halfW * 2.1, ARENA.pen.halfD * 2.1),
      new THREE.MeshBasicMaterial({ color: '#22c55e', transparent: true, opacity: 0.24, side: THREE.DoubleSide })
    );
    this.penGlow.rotation.x = -Math.PI / 2;
    this.penGlow.position.set(ARENA.pen.x, 0.025, ARENA.pen.z);
    this.scene.add(this.penGlow);

    // Live 3D Taut Rassi Rope
    const ropeGeo = new THREE.CylinderGeometry(0.06, 0.06, 1, 10);
    ropeGeo.rotateX(Math.PI / 2);
    this.ropeMat = std('#f5b942', 0.65);
    this.ropeMesh = new THREE.Mesh(ropeGeo, this.ropeMat);
    this.ropeMesh.visible = false;
    this.scene.add(this.ropeMesh);

    this.lassoHoop = new THREE.Mesh(
      new THREE.TorusGeometry(0.5, 0.07, 10, 24),
      new THREE.MeshBasicMaterial({ color: '#ffd43b' })
    );
    this.lassoHoop.rotation.x = Math.PI / 2;
    this.lassoHoop.visible = false;
    this.scene.add(this.lassoHoop);

    // Red charge warning arrow for Turbo / Pack Bodyguard
    const arrGeo = new THREE.PlaneGeometry(0.52, 1);
    arrGeo.translate(0, 0.5, 0);
    arrGeo.rotateX(-Math.PI / 2);
    this.chargeBeam = new THREE.Mesh(
      arrGeo,
      new THREE.MeshBasicMaterial({ color: '#ff3b30', transparent: true, opacity: 0.6, side: THREE.DoubleSide })
    );
    this.chargeBeam.visible = false;
    this.scene.add(this.chargeBeam);

    this.charaMesh = buildCharaMesh();
    this.charaMesh.visible = false;
    this.scene.add(this.charaMesh);

    this.charaRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.12, 36),
      new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0.52, side: THREE.DoubleSide })
    );
    this.charaRing.rotation.x = -Math.PI / 2;
    this.charaRing.position.y = 0.03;
    this.charaRing.visible = false;
    this.scene.add(this.charaRing);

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
        new THREE.CircleGeometry(0.75, 22),
        std('#facc15', 0.25, 0.1)
      );
      m.material.transparent = true;
      m.material.opacity = 0.78;
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.026;
      m.visible = false;
      this.scene.add(m);
      return m;
    });

    // Instanced smooth particles
    this.maxParticles = 140;
    this.pMesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.14, 0),
      new THREE.MeshLambertMaterial({ color: '#ffffff' }),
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

    this.scene.fog = new THREE.Fog(t.fog, 32, 82);
    this.sun.color.set(t.sun);
    this.sun.intensity = t.sunIntensity;
    this.hemi.color.set(t.hemiSky);
    this.hemi.groundColor.set(t.hemiGround);

    if (this.staticGroup) this.scene.remove(this.staticGroup);
    const group = new THREE.Group();

    // Huge warm dusty Pakistani mohalla chowk ground (matches Pitthu Garam Pro!)
    const groundTex = makeChowkGroundTexture(t.groundBase || '#cbb08c', t.groundDark || '#b59670', night);
    const floor = mesh(new THREE.PlaneGeometry(24, 22), lam('#ffffff', { map: groundTex }), false, true);
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);

    // Outer distant earth apron so horizon never shows void
    const apron = mesh(new THREE.PlaneGeometry(140, 140), lam(t.groundDark || '#b59670'), false, true);
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = -0.05;
    group.add(apron);

    // Raised perimeter courtyard curb walls
    const curbMat = lam(night ? '#685970' : '#eadbc2');
    for (const [cx, cz, cw, cd] of [[-9.2, 0, 1.4, 15], [9.2, 0, 1.4, 15], [0, -6.5, 19.6, 1.4]]) {
      const curb = mesh(new THREE.BoxGeometry(cw, 0.28, cd), curbMat);
      curb.position.set(cx, 0.14, cz);
      group.add(curb);
    }

    // ---- Background Pakistani Mohalla Houses (Pitthu Garam Pro architectural warmth!) ----
    const wallPalette = night
      ? ['#5a4d78', '#4f5d80', '#695175']
      : ['#f4dfba', '#d9e8dd', '#f5c79e'];
    const trimCol = night ? '#d9cff0' : '#fff7e8';

    const hLeft = buildHouse(6.2, 6.4, 4.2, wallPalette[0], trimCol, '#1f6a5e', night);
    hLeft.position.set(-6.4, 0, -9.2);
    group.add(hLeft);

    const hCenter = buildHouse(6.8, 7.2, 4.4, wallPalette[1], trimCol, '#8c3b28', night);
    hCenter.position.set(0.0, 0, -9.4);
    group.add(hCenter);

    const hRight = buildHouse(6.2, 6.2, 4.2, wallPalette[2], trimCol, '#2e5c7a', night);
    hRight.position.set(6.4, 0, -9.2);
    group.add(hRight);

    // Side mohalla garden walls + colorful houses cleanly behind the ±8.9 courtyard curbs!
    const sideL = buildHouse(13.0, 5.2, 4.2, wallPalette[2], trimCol, '#6b3a1c', night);
    sideL.position.set(-11.6, 0, -0.5);
    sideL.rotation.y = Math.PI / 2;
    group.add(sideL);

    const sideR = buildHouse(13.0, 5.2, 4.2, wallPalette[0], trimCol, '#1f6a5e', night);
    sideR.position.set(11.6, 0, -0.5);
    sideR.rotation.y = -Math.PI / 2;
    group.add(sideR);

    // Flower planters along back boundary wall
    for (const fx of [-4.6, -2.9, 2.9, 4.6]) {
      const fp = buildFlowerPlanter();
      fp.position.set(fx, 0, -6.15);
      group.add(fp);
    }

    // Classic wooden cricket stumps leaning against the back wall!
    const stumpMat = lam('#f5ead2');
    for (let i = 0; i < 3; i++) {
      const st = mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.92, 8), stumpMat);
      st.position.set(5.6 + i * 0.14, 0.44, -6.0);
      st.rotation.x = -0.14;
      group.add(st);
    }

    // Layered Neem Trees framing the left & right corners of the chowk!
    const treeL = buildNeemTree(1.22);
    treeL.position.set(-8.6, 0, -5.8);
    group.add(treeL);
    const treeR = buildNeemTree(1.18);
    treeR.position.set(8.6, 0, -5.6);
    group.add(treeR);

    // Bakra Mandi striped shade canopies on back-left & back-right!
    const awnGreen = lam('#ffffff', { map: makeAwningTexture('#2fa84f', '#fff7e8') });
    const awnRed = lam('#ffffff', { map: makeAwningTexture('#e85d38', '#ffcf3d') });
    const awL = mesh(new THREE.BoxGeometry(3.8, 0.12, 1.85), awnGreen);
    awL.position.set(-5.6, 3.15, -6.35);
    awL.rotation.x = 0.24;
    group.add(awL);
    const awR = mesh(new THREE.BoxGeometry(3.8, 0.12, 1.85), awnRed);
    awR.position.set(5.6, 3.15, -6.35);
    awR.rotation.x = 0.24;
    group.add(awR);

    // Festive Chand Raat overhead bunting flags + glowing string bulbs!
    const flagCols = ['#e8352e', '#ffb81c', '#1c7fb8', '#2fa84f', '#ff5f9e'];
    for (let i = 0; i <= 18; i++) {
      const u = i / 18;
      const fx = -9.0 + u * 18.0;
      const fy = 5.4 - Math.sin(u * Math.PI) * 0.65;
      const fz = -4.9 + Math.sin(u * Math.PI) * 0.9;
      const fl = mesh(new THREE.ConeGeometry(0.24, 0.42, 4), lam(flagCols[i % flagCols.length]), false, false);
      fl.rotation.x = Math.PI;
      fl.position.set(fx, fy, fz);
      group.add(fl);
      if (i % 2 === 0) {
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(night ? 0.14 : 0.085, 8, 8),
          new THREE.MeshBasicMaterial({ color: night ? '#ffe48a' : '#fff7cf' })
        );
        bulb.position.set(fx, fy + 0.22, fz);
        group.add(bulb);
      }
    }

    // ---- Spacious Wooden KHUNTA PEN at (0, -4.05) ----
    const px = ARENA.pen.x, pz = ARENA.pen.z, hw = ARENA.pen.halfW, hd = ARENA.pen.halfD;
    const postMat = lam('#6e3d1d');
    const railMat = lam('#9c5d30');
    for (const [fx, fz] of [[-hw, -hd], [-hw * 0.5, -hd], [0, -hd], [hw * 0.5, -hd], [hw, -hd], [-hw, 0], [hw, 0], [-hw, hd], [hw, hd]]) {
      const post = mesh(new THREE.BoxGeometry(0.2, 1.12, 0.2), postMat);
      post.position.set(px + fx, 0.56, pz + fz);
      group.add(post);
    }
    for (const ry of [0.38, 0.78]) {
      const backRail = mesh(new THREE.BoxGeometry(hw * 2, 0.14, 0.1), railMat);
      backRail.position.set(px, ry, pz - hd);
      group.add(backRail);
      for (const s of [-1, 1]) {
        const sideRail = mesh(new THREE.BoxGeometry(0.1, 0.14, hd * 2), railMat);
        sideRail.position.set(px + s * hw, ry, pz);
        group.add(sideRail);
      }
    }
    // Hay floor bedding + wooden Khunta stakes
    const hay = mesh(new THREE.BoxGeometry(hw * 1.9, 0.05, hd * 1.8), lam('#e8c97a'), false, true);
    hay.position.set(px, 0.02, pz);
    group.add(hay);
    for (const kx of [-1.1, 0, 1.1]) {
      const stake = mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.48, 8), postMat);
      stake.position.set(px + kx, 0.24, pz - 0.5);
      group.add(stake);
    }
    const penSign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.15, 0.72),
      new THREE.MeshBasicMaterial({ map: makePenSignTexture() })
    );
    penSign.position.set(px, 1.38, pz - hd + 0.1);
    group.add(penSign);

    // ---- Interactive Arena Props (positioned exactly on ARENA colliders!) ----
    // 1. Uncle's Sabzi Thela (Veggie Cart) at (6.1, 1.05)
    const cart = new THREE.Group();
    const cBed = mesh(new THREE.BoxGeometry(1.55, 0.42, 1.85), lam('#9c5a2b'));
    cBed.position.y = 0.72;
    cart.add(cBed);
    for (const [tx, tz, col] of [
      [-0.36, -0.45, '#e8352e'], [0.05, -0.5, '#e8352e'], [0.42, -0.35, '#e8352e'],
      [-0.35, 0.05, '#2fa84f'], [0.1, 0.05, '#f5c542'], [0.42, 0.15, '#e8352e'],
      [-0.28, 0.48, '#f0f0e0'], [0.18, 0.52, '#2fa84f'],
    ]) {
      const v = mesh(new THREE.SphereGeometry(0.2, 10, 8), lam(col));
      v.position.set(tx, 1.0, tz);
      cart.add(v);
    }
    for (const s of [-0.82, 0.82]) {
      const cw = mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.1, 16), lam('#4a2c18'));
      cw.rotation.z = Math.PI / 2;
      cw.position.set(s, 0.38, 0);
      cart.add(cw);
    }
    cart.position.set(ARENA.sabziCart.x, 0, ARENA.sabziCart.z);
    cart.rotation.y = -0.18;
    group.add(cart);

    // 2. Woven Charpai at (-5.85, 2.35)
    const ch = new THREE.Group();
    const chFrame = mesh(new THREE.BoxGeometry(1.3, 0.14, 1.95), lam('#7a4522'));
    chFrame.position.y = 0.5; ch.add(chFrame);
    const chMat = mesh(new THREE.BoxGeometry(1.12, 0.08, 1.76), lam('#ffffff', { map: makeCharpaiTexture() }));
    chMat.position.y = 0.57; ch.add(chMat);
    for (const [lx, lz] of [[-0.55, -0.82], [0.55, -0.82], [-0.55, 0.82], [0.55, 0.82]]) {
      const cl = mesh(new THREE.CylinderGeometry(0.065, 0.05, 0.5, 8), lam('#633419'));
      cl.position.set(lx, 0.25, lz); ch.add(cl);
    }
    ch.position.set(ARENA.charpai.x, 0, ARENA.charpai.z);
    ch.rotation.y = 0.16;
    group.add(ch);

    // 3. Aunty's Clothesline at (-5.95, -1.65)
    const line = new THREE.Group();
    for (const sx of [-0.95, 0.95]) {
      const p = mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.55, 8), lam('#633a1e'));
      p.position.set(sx, 1.28, 0); line.add(p);
    }
    const rope = mesh(new THREE.BoxGeometry(2.0, 0.035, 0.035), lam('#fff6e4'));
    rope.position.y = 2.35; line.add(rope);
    const cols = ['#ff5c9e', '#38bdf8', '#ffcf3d'];
    cols.forEach((c, i) => {
      const cloth = mesh(new THREE.BoxGeometry(0.45, 0.92, 0.06), lam(c));
      cloth.position.set(-0.56 + i * 0.56, 1.82, 0);
      line.add(cloth);
    });
    line.position.set(ARENA.clothesline.x, 0, ARENA.clothesline.z);
    line.rotation.y = 0.12;
    group.add(line);

    // 4. Parked Green & Yellow Auto-Rickshaw at (6.15, -2.4)
    const rick = buildRickshawProp();
    rick.position.set(ARENA.rickshaw.x, 0, ARENA.rickshaw.z);
    rick.rotation.y = -2.45;
    group.add(rick);

    this.staticGroup = group;
    this.scene.add(group);
  }

  resize() {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    this.width = Math.max(300, Math.round(rect?.width || window.innerWidth));
    this.height = Math.max(300, Math.round(rect?.height || window.innerHeight));
    this.renderer.setSize(this.width, this.height, false);
    const aspect = this.width / this.height;
    this.camera.aspect = aspect;
    if (aspect < 0.85) {
      // Widen FOV gracefully on portrait mobile so both sides of the chowk stay legible
      const targetTanH = Math.tan(THREE.MathUtils.degToRad(26));
      const vfov = THREE.MathUtils.radToDeg(2 * Math.atan(targetTanH / aspect));
      const maxVfov = aspect < 0.52 ? 62 : 56;
      this.camera.fov = Math.max(40, Math.min(maxVfov, vfov));
    } else {
      this.camera.fov = 40;
    }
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
      const spd = 1.8 + Math.random() * 3.8;
      this.particles.push({
        x, y, z,
        vx: Math.cos(ang) * spd,
        vy: 1.9 + Math.random() * 3.4,
        vz: Math.sin(ang) * spd,
        life: 0.42 + Math.random() * 0.3,
        maxLife: 0.72,
        color,
        scale: 0.75 + Math.random() * 0.9,
      });
    }
  }

  spawnFlyingCoins(wx, wy, wz, count = 5) {
    const geo = new THREE.CylinderGeometry(0.18, 0.18, 0.055, 14);
    const mat = std('#ffd43b', 0.3, 0.65);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = Math.PI / 2;
      m.position.set(wx + (Math.random() - 0.5) * 0.5, wy, wz + (Math.random() - 0.5) * 0.5);
      this.scene.add(m);
      this.flyingCoins.push({ mesh: m, sx: m.position.x, sy: m.position.y, sz: m.position.z, t: -i * 0.05, dur: 0.58 });
    }
  }

  addShake(amount = 0.25) { this.shake = Math.min(0.6, this.shake + amount); }

  _syncActors(engine, dt) {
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
      const bounce = bk.state === 'tied' ? 0 : (moving || bk.state === 'tethered' ? Math.abs(Math.sin(bk.animPhase)) * 0.18 : 0);
      rig.root.position.set(bk.x, bounce, bk.z);
      rig.root.rotation.y = bk.facing;
      const swing = moving || bk.state === 'tethered' ? Math.sin(bk.animPhase) * 0.65 : 0;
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
        rig.stinkGroup.position.y = 1.05 + Math.sin(this.time * 6 + bk.penSlot) * 0.12;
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

    const helperIds = new Set(engine.helpers.map((h) => h.id));
    for (const [id, rig] of this.helperRigs.entries()) {
      if (!helperIds.has(id)) { this.scene.remove(rig.root); this.helperRigs.delete(id); }
    }
    for (const h of engine.helpers) {
      let rig = this.helperRigs.get(h.id);
      if (!rig) {
        rig = buildHeroRig({ kurta: h.shirt, vest: '#ffcf3d', pants: '#1e3a5f', shoes: '#ffffff' });
        rig.root.scale.setScalar(0.95);
        this.scene.add(rig.root);
        this.helperRigs.set(h.id, rig);
      }
      rig.root.position.set(h.x, 0, h.z);
      rig.root.rotation.y = h.facing;
      const swing = Math.hypot(h.vx, h.vz) > 0.2 ? Math.sin(h.animPhase) * 0.65 : 0;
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

    const p = engine.player;
    const pr = this.playerRig;
    pr.root.position.set(p.x, 0, p.z);
    pr.root.rotation.y = p.facing;
    if (engine.phase === 'victory') {
      pr.body.rotation.x = 0;
      pr.body.position.y = Math.abs(Math.sin(this.time * 9)) * 0.65;
      pr.armL.rotation.x = -2.7;
      pr.armR.rotation.x = -2.7;
    } else if (p.stunTimer > 0) {
      pr.body.rotation.x = -0.45;
      pr.body.position.y = 0.1;
    } else {
      pr.body.rotation.x = engine.tetheredId ? -0.18 : 0;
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

    this.playerRing.position.set(p.x, 0.035, p.z);
    if (engine.feverTimer > 0) {
      this.playerRing.material.color.set('#ffd43b');
      const sc = 1.18 + Math.sin(this.time * 14) * 0.1;
      this.playerRing.scale.set(sc, sc, 1);
    } else {
      this.playerRing.material.color.set('#2f8fe0');
      this.playerRing.scale.set(1, 1, 1);
    }

    if (engine.phase === 'playing' && p.targetX !== null && p.targetZ !== null) {
      this.targetRing.visible = true;
      this.targetRing.position.set(p.targetX, 0.048, p.targetZ);
      this.targetRing.material.color.set(p.targetKind === 'pen' ? '#22c55e' : p.targetKind === 'bakra' ? '#ffd43b' : '#38bdf8');
      const s = 0.92 + Math.sin(this.time * 12) * 0.16;
      this.targetRing.scale.set(s, s, 1);
    } else {
      this.targetRing.visible = false;
    }

    this.penGlow.material.opacity = engine.tetheredId ? (0.34 + Math.sin(this.time * 10) * 0.12) : 0.2;

    const tethered = engine.tetheredId ? engine.bakras.find((b) => b.id === engine.tetheredId) : null;
    if (tethered && tethered.state === 'tethered') {
      const start = new THREE.Vector3(p.x, 0.96, p.z);
      const end = new THREE.Vector3(tethered.x, 0.78 * (tethered.def.scale || 1), tethered.z);
      const mid = start.clone().add(end).multiplyScalar(0.5);
      this.ropeMesh.visible = true;
      this.ropeMesh.position.copy(mid);
      this.ropeMesh.scale.set(1, 1, Math.max(0.1, start.distanceTo(end)));
      this.ropeMesh.lookAt(end);
      if (engine.feverTimer > 0) this.ropeMat.color.set('#ffe45e');
      else if (engine.ropeTension > 0.7) this.ropeMat.color.set('#ff3b30');
      else if (engine.ropeTension > 0.4) this.ropeMat.color.set('#ff922b');
      else this.ropeMat.color.set('#f5b942');
    } else if (engine.lassoFlight) {
      const lf = engine.lassoFlight;
      const start = new THREE.Vector3(p.x, 0.98, p.z);
      const end = new THREE.Vector3(lf.x, 0.85, lf.z);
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
      this.lassoHoop.position.set(engine.lassoFlight.x, 0.85, engine.lassoFlight.z);
      this.lassoHoop.rotation.z += dt * 18;
    } else {
      this.lassoHoop.visible = false;
    }

    const winding = engine.bakras.find((b) => b.state === 'windup');
    if (winding) {
      this.chargeBeam.visible = true;
      this.chargeBeam.position.set(winding.x, 0.05, winding.z);
      this.chargeBeam.rotation.y = Math.atan2(winding.chargeDirX, winding.chargeDirZ);
      this.chargeBeam.scale.set(1, 1, 4.6);
      this.chargeBeam.material.opacity = 0.42 + Math.sin(this.time * 24) * 0.25;
    } else {
      this.chargeBeam.visible = false;
    }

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

    if (engine.maskPickup) {
      this.maskPickupMesh.visible = true;
      this.maskPickupMesh.position.set(engine.maskPickup.x, Math.sin(this.time * 5) * 0.09, engine.maskPickup.z);
      this.maskPickupMesh.rotation.y += dt * 2.2;
    } else {
      this.maskPickupMesh.visible = false;
    }

    if (engine.ropePickup) {
      this.ropePickupMesh.visible = true;
      this.ropePickupMesh.position.set(engine.ropePickup.x, Math.sin(this.time * 5 + 1) * 0.09, engine.ropePickup.z);
      this.ropePickupMesh.rotation.y += dt * 2.0;
    } else {
      this.ropePickupMesh.visible = false;
    }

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

    for (let i = this.flyingCoins.length - 1; i >= 0; i--) {
      const fc = this.flyingCoins[i];
      fc.t += dt;
      if (fc.t < 0) continue;
      const u = Math.min(1, fc.t / fc.dur);
      fc.mesh.position.set(
        THREE.MathUtils.lerp(fc.sx, 5.2, u),
        THREE.MathUtils.lerp(fc.sy, 7.6, u) + Math.sin(u * Math.PI) * 1.3,
        THREE.MathUtils.lerp(fc.sz, -3.5, u)
      );
      fc.mesh.rotation.z += dt * 12;
      if (u >= 1) { this.scene.remove(fc.mesh); this.flyingCoins.splice(i, 1); }
    }

    // Wide cinematic follow camera: desktop keeps classic vista; portrait mobile widens & pans edge-to-edge!
    const portrait = this.width / this.height < 0.85;
    const tx = portrait ? THREE.MathUtils.clamp(p.x * 0.8, -4.1, 4.1) : p.x * 0.36;
    const ty = portrait ? 13.8 : 10.6;
    const tz = portrait ? 16.0 + p.z * 0.38 : 12.6 + p.z * 0.28;
    const lx = portrait ? THREE.MathUtils.clamp(p.x * 0.78, -4.0, 4.0) : p.x * 0.38;
    const lz = portrait ? p.z * 0.30 - 0.65 : p.z * 0.22 - 0.85;

    const lerpAmt = 1 - Math.exp((portrait ? -6.2 : -5.0) * dt);
    this.camPos.x = THREE.MathUtils.lerp(this.camPos.x, tx, lerpAmt);
    this.camPos.y = THREE.MathUtils.lerp(this.camPos.y, ty, lerpAmt);
    this.camPos.z = THREE.MathUtils.lerp(this.camPos.z, tz, lerpAmt);
    this.camLook.x = THREE.MathUtils.lerp(this.camLook.x, lx, lerpAmt);
    this.camLook.y = THREE.MathUtils.lerp(this.camLook.y, 0.7, lerpAmt);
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
