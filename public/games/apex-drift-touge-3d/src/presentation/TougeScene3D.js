import * as THREE from '/vendor/three-0.159/three.module.min.js';
import { GLTFLoader } from '/vendor/three-0.159/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '/vendor/three-0.159/libs/meshopt_decoder.module.js';

const MODEL_PATHS = {
  heroCoupe: './assets/models/hero_coupe.glb',
  guardrail: './assets/models/road_guardrail_section.glb',
  viaduct: './assets/models/viaduct_pillar_deck.glb',
  cliff: './assets/models/cliff_wall.glb',
  streetlamp: './assets/models/streetlamp_sign.glb',
  pine: './assets/models/pine_cluster.glb',
  gantry: './assets/models/finish_gantry.glb',
  tireBarrier: './assets/models/tire_barrier_cones.glb',
};

const CHAPTER_THEMES = {
  golden_hour: {
    skyTop: '#162544',
    skyMid: '#7c3f4d',
    skyHorizon: '#f59e56',
    skyBottom: '#1c1926',
    valleyColor: 0x161922,
    fogColor: 0x3b2c38,
    fogDensity: 0.0020,
    sunColor: 0xffb36b,
    sunIntensity: 3.1,
    hemiSky: 0xffcfa3,
    hemiGround: 0x262938,
    hemiIntensity: 1.45,
    ambientIntensity: 0.65,
    asphaltRoughness: 0.56,
    asphaltMetalness: 0.16,
    lampGlow: 0.7,
    cityGlow: '#ffba66',
    rain: false,
  },
  twilight: {
    skyTop: '#0b1630',
    skyMid: '#2f345c',
    skyHorizon: '#e0895a',
    skyBottom: '#0d1324',
    valleyColor: 0x0d1220,
    fogColor: 0x1e253d,
    fogDensity: 0.0026,
    sunColor: 0xff9e66,
    sunIntensity: 2.5,
    hemiSky: 0x8da4d6,
    hemiGround: 0x171c2b,
    hemiIntensity: 1.35,
    ambientIntensity: 0.58,
    asphaltRoughness: 0.30,
    asphaltMetalness: 0.30,
    lampGlow: 1.0,
    cityGlow: '#ffd08a',
    rain: false,
  },
  midnight_rain: {
    skyTop: '#050a18',
    skyMid: '#111e38',
    skyHorizon: '#2a3e63',
    skyBottom: '#070b14',
    valleyColor: 0x070c17,
    fogColor: 0x0f192d,
    fogDensity: 0.0034,
    sunColor: 0x8eb8ff,
    sunIntensity: 2.0,
    hemiSky: 0x5c7db8,
    hemiGround: 0x101522,
    hemiIntensity: 1.25,
    ambientIntensity: 0.55,
    asphaltRoughness: 0.15,
    asphaltMetalness: 0.44,
    lampGlow: 1.35,
    cityGlow: '#7dd3fc',
    rain: true,
  },
  touge_finals: {
    skyTop: '#090b1a',
    skyMid: '#241e42',
    skyHorizon: '#8a4b5c',
    skyBottom: '#0a0d1a',
    valleyColor: 0x0b0e1c,
    fogColor: 0x1b1a30,
    fogDensity: 0.0036,
    sunColor: 0xffaa88,
    sunIntensity: 2.3,
    hemiSky: 0x9aa4db,
    hemiGround: 0x151524,
    hemiIntensity: 1.3,
    ambientIntensity: 0.58,
    asphaltRoughness: 0.20,
    asphaltMetalness: 0.38,
    lampGlow: 1.25,
    cityGlow: '#fbbf24',
    rain: true,
  },
};

function createAsphaltTextures(isWet) {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d');

  // Deep realistic weathered mountain tarmac
  ctx.fillStyle = isWet ? '#171b22' : '#232830';
  ctx.fillRect(0, 0, size, size);

  // Fine mineral grain & micro-aggregate speckle
  for (let i = 0; i < 11000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = 18 + Math.floor(Math.random() * 42);
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.34)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle weathered longitudinal asphalt cracks
  ctx.strokeStyle = 'rgba(8, 10, 14, 0.45)';
  ctx.lineWidth = 1.2;
  for (let c = 0; c < 6; c++) {
    let cx = 60 + Math.random() * (size - 120);
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    for (let y = 0; y <= size; y += 32) {
      cx += (Math.random() - 0.5) * 10;
      ctx.lineTo(cx, y);
    }
    ctx.stroke();
  }

  // Worn rubber tire tracks along both lanes
  const drawTrackBand = (cx, width, alpha) => {
    const grad = ctx.createLinearGradient(cx - width, 0, cx + width, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, `rgba(6,8,12,${alpha})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - width, 0, width * 2, size);
  };
  drawTrackBand(size * 0.27, 42, 0.38);
  drawTrackBand(size * 0.73, 42, 0.38);

  // Outer crisp white highway edge lines
  ctx.fillStyle = 'rgba(240, 244, 250, 0.88)';
  ctx.fillRect(24, 0, 10, size);
  ctx.fillRect(size - 34, 0, 10, size);

  // Center dashed yellow/amber touge highway line
  ctx.fillStyle = 'rgba(245, 190, 72, 0.90)';
  ctx.fillRect(size * 0.5 - 5, 22, 10, 196);
  ctx.fillRect(size * 0.5 - 5, 278, 10, 196);

  // Roughness + bump detail map
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d');
  rctx.fillStyle = isWet ? '#424242' : '#9c9c9c';
  rctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const gVal = isWet ? 30 + Math.floor(Math.random() * 55) : 110 + Math.floor(Math.random() * 70);
    rctx.fillStyle = `rgb(${gVal},${gVal},${gVal})`;
    rctx.fillRect(x, y, 2, 2);
  }
  for (let i = 0; i < 38; i++) {
    const rx = Math.random() * size;
    const ry = Math.random() * size;
    const rad = 26 + Math.random() * 84;
    const g = rctx.createRadialGradient(rx, ry, 4, rx, ry, rad);
    if (isWet) {
      g.addColorStop(0, 'rgba(14,14,14,0.88)');
      g.addColorStop(1, 'rgba(66,66,66,0)');
    } else {
      g.addColorStop(0, 'rgba(72,72,72,0.45)');
      g.addColorStop(1, 'rgba(156,156,156,0)');
    }
    rctx.fillStyle = g;
    rctx.beginPath();
    rctx.arc(rx, ry, rad, 0, Math.PI * 2);
    rctx.fill();
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 4;

  return { map, roughnessMap };
}

/**
 * Generates a crisp Black-and-White racing curb variant from the original
 * Red-and-White guardrail texture (converts red curb stripes to deep charcoal black
 * while preserving bright white stripes and metallic galvanized steel W-beam).
 */
function createBlackWhiteGuardrailTexture(origTex) {
  if (!origTex || !origTex.image) return null;
  const img = origTex.image;
  const w = img.width || 512;
  const h = img.height || 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);

  try {
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      // Detect painted red curb regions cleanly without touching steel or white paint
      if (r > 95 && r > g * 1.32 && r > b * 1.32) {
        const lum = Math.round(r * 0.14 + g * 0.12 + b * 0.12);
        d[i] = Math.min(40, lum);
        d[i + 1] = Math.min(42, lum + 2);
        d[i + 2] = Math.min(48, lum + 5);
      }
    }
    ctx.putImageData(imgData, 0, 0);
  } catch {
    return null;
  }

  const bwTex = new THREE.CanvasTexture(c);
  bwTex.flipY = origTex.flipY;
  bwTex.wrapS = origTex.wrapS;
  bwTex.wrapT = origTex.wrapT;
  bwTex.colorSpace = THREE.SRGBColorSpace;
  bwTex.needsUpdate = true;
  return bwTex;
}

function createSkyTexture(theme) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, theme.skyTop);
  grad.addColorStop(0.38, theme.skyMid);
  grad.addColorStop(0.51, theme.skyHorizon);
  grad.addColorStop(0.57, theme.skyBottom);
  grad.addColorStop(1.0, '#070a12');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 18; i++) {
    const cx = Math.random() * 512;
    const cy = 120 + Math.random() * 140;
    const w = 80 + Math.random() * 180;
    const h = 10 + Math.random() * 24;
    const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, w * 0.5);
    cg.addColorStop(0, 'rgba(255, 200, 155, 0.14)');
    cg.addColorStop(1, 'rgba(255, 200, 155, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant valley city lights shimmer just below horizon
  for (let i = 0; i < 260; i++) {
    const lx = Math.random() * 512;
    const ly = 266 + Math.random() * 34;
    const r = 0.7 + Math.random() * 1.4;
    ctx.fillStyle = i % 5 === 0 ? '#ffffff' : theme.cityGlow;
    ctx.globalAlpha = 0.25 + Math.random() * 0.65;
    ctx.beginPath();
    ctx.arc(lx, ly, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftParticleTexture(innerColor, outerColor) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, innerColor);
  g.addColorStop(0.55, outerColor);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function normalizeTemplate(rawScene, opts) {
  const wrapper = new THREE.Group();
  const inner = rawScene.clone(true);
  wrapper.add(inner);

  inner.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(inner);
  const size = new THREE.Vector3();
  box.getSize(size);

  let scale = 1;
  if (opts.targetLength && size.z > 0.0001) scale = opts.targetLength / size.z;
  else if (opts.targetWidth && size.x > 0.0001) scale = opts.targetWidth / size.x;
  else if (opts.targetHeight && size.y > 0.0001) scale = opts.targetHeight / size.y;

  inner.scale.multiplyScalar(scale);
  inner.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(inner);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);

  inner.position.x -= scaledCenter.x;
  inner.position.z -= scaledCenter.z;
  inner.position.y -= scaledBox.min.y;

  if (opts.rotateY) {
    wrapper.rotation.y = opts.rotateY;
  }

  wrapper.traverse((child) => {
    if (child.isMesh) {
      // Strip broken/zeroed VEC3 TANGENT attributes exported by Tripo3D + gltf-transform
      if (child.geometry && child.geometry.attributes && child.geometry.attributes.tangent) {
        child.geometry.deleteAttribute('tangent');
      }
      if (child.geometry && (!child.geometry.attributes || !child.geometry.attributes.normal)) {
        child.geometry.computeVertexNormals();
      }
      child.castShadow = opts.castShadow !== false;
      child.receiveShadow = opts.receiveShadow !== false;
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          m.envMapIntensity = opts.envMapIntensity ?? 1.35;
          if (typeof m.metalness === 'number' && m.metalness > 0.85) {
            m.metalness = 0.65;
          }
          if (typeof m.roughness === 'number' && m.roughness < 0.15) {
            m.roughness = 0.25;
          }
          m.needsUpdate = true;
        }
      }
    }
  });

  const finalGroup = new THREE.Group();
  finalGroup.add(wrapper);
  finalGroup.updateMatrixWorld(true);
  const finalBox = new THREE.Box3().setFromObject(finalGroup);
  const finalSize = new THREE.Vector3();
  finalBox.getSize(finalSize);

  return { group: finalGroup, size: finalSize };
}

function extractMeshParts(templateGroup, materialMapper = null) {
  templateGroup.updateMatrixWorld(true);
  const parts = [];
  templateGroup.traverse((obj) => {
    if (obj.isMesh && obj.geometry && obj.material) {
      const mat = materialMapper ? materialMapper(obj.material) : obj.material;
      parts.push({
        geometry: obj.geometry,
        material: mat,
        localMatrix: obj.matrixWorld.clone(),
        castShadow: obj.castShadow,
        receiveShadow: obj.receiveShadow,
      });
    }
  });
  return parts;
}

function buildInstancedGroup(parts, matrices) {
  const container = new THREE.Group();
  if (matrices.length === 0) return container;
  const combined = new THREE.Matrix4();

  for (const part of parts) {
    const inst = new THREE.InstancedMesh(part.geometry, part.material, matrices.length);
    inst.castShadow = part.castShadow;
    inst.receiveShadow = part.receiveShadow;
    inst.frustumCulled = false;
    for (let i = 0; i < matrices.length; i++) {
      combined.multiplyMatrices(matrices[i], part.localMatrix);
      inst.setMatrixAt(i, combined);
    }
    inst.instanceMatrix.needsUpdate = true;
    container.add(inst);
  }
  return container;
}

export class TougeScene3D {
  constructor(container) {
    this.container = container;
    this.scene = new THREE.Scene();

    const width = container.clientWidth || 360;
    const height = container.clientHeight || 640;

    this.camera = new THREE.PerspectiveCamera(56, width / height, 0.25, 700);
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = null;

    this.templates = {};
    this.instParts = {};

    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.heroRoot = new THREE.Group();
    this.heroBodyTilt = new THREE.Group();
    this.heroRoot.add(this.heroBodyTilt);
    this.scene.add(this.heroRoot);

    this.rivalRoot = new THREE.Group();
    this.rivalRoot.visible = false;
    this.scene.add(this.rivalRoot);

    this.wheelSpinNodes = [];
    this.frontWheelSteerNodes = [];
    this.wheelRimMat = null;
    this.wheelCaliperMat = null;
    this.underglowLight = null;
    this.underglowSprite = null;
    this.nitroFlames = [];

    this.apexMeshes = new Map();
    this.gantryLights = [];
    this.currentThemeName = null;

    this.cameraShake = 0;
    this.camLatSmooth = 0;
    this.camSwingSmooth = 0;
    this.camLookLatSmooth = 0;
    this.camHeadingSmooth = 0;
    this.activeTrack = null;

    this._initLights();
    this._initSkyDome();
    this._initParticles();

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
  }

  _initLights() {
    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.68);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(0xb8ccf0, 0x262c3f, 1.45);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffb37a, 3.1);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 140;
    const d = 34;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
  }

  _initSkyDome() {
    const geo = new THREE.SphereGeometry(460, 24, 16);
    const mat = new THREE.MeshBasicMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyDome = new THREE.Mesh(geo, mat);
    this.scene.add(this.skyDome);

    // Misty mountain valley ground floor far below the elevated highway so there is never an empty void
    const valleyGeo = new THREE.PlaneGeometry(900, 900);
    valleyGeo.rotateX(-Math.PI * 0.5);
    this.valleyMat = new THREE.MeshStandardMaterial({
      color: 0x161922,
      roughness: 0.95,
      metalness: 0.05,
    });
    this.valleyFloor = new THREE.Mesh(valleyGeo, this.valleyMat);
    this.valleyFloor.receiveShadow = false;
    this.scene.add(this.valleyFloor);
  }

  _initParticles() {
    const smokeTex = createSoftParticleTexture('rgba(235,240,248,0.68)', 'rgba(180,192,210,0.22)');
    this.smokePool = [];
    this.smokeGroup = new THREE.Group();
    this.scene.add(this.smokeGroup);

    for (let i = 0; i < 84; i++) {
      const mat = new THREE.SpriteMaterial({
        map: smokeTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.smokeGroup.add(sprite);
      this.smokePool.push({
        sprite,
        life: 0,
        maxLife: 0.75,
        vx: 0,
        vy: 0,
        vz: 0,
        startScale: 0.7,
      });
    }
    this.smokeCursor = 0;
    this.smokeEmitAcc = 0;

    const sparkTex = createSoftParticleTexture('rgba(255,248,200,1)', 'rgba(255,140,24,0.8)');
    this.sparkPool = [];
    this.sparkGroup = new THREE.Group();
    this.scene.add(this.sparkGroup);

    for (let i = 0; i < 64; i++) {
      const mat = new THREE.SpriteMaterial({
        map: sparkTex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.sparkGroup.add(sprite);
      this.sparkPool.push({
        sprite,
        life: 0,
        maxLife: 0.45,
        vx: 0,
        vy: 0,
        vz: 0,
      });
    }
    this.sparkCursor = 0;

    // Rain streaks (Chapters 3-4)
    const rainCount = 260;
    const rainPositions = new Float32Array(rainCount * 6);
    this.rainSeeds = [];
    for (let i = 0; i < rainCount; i++) {
      this.rainSeeds.push({
        x: (Math.random() - 0.5) * 34,
        y: Math.random() * 18,
        z: (Math.random() - 0.5) * 34,
        speed: 24 + Math.random() * 12,
      });
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.visible = false;
    this.rainLines.frustumCulled = false;
    this.scene.add(this.rainLines);
  }

  async loadAssets(onProgress) {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    const entries = Object.entries(MODEL_PATHS);
    let loaded = 0;

    const results = await Promise.all(
      entries.map(async ([key, url]) => {
        const gltf = await loader.loadAsync(url);
        loaded += 1;
        if (onProgress) onProgress(loaded / entries.length, key);
        return [key, gltf];
      })
    );

    const raw = Object.fromEntries(results);

    this.templates.heroCoupe = normalizeTemplate(raw.heroCoupe.scene, {
      targetLength: 4.5,
      rotateY: Math.PI,
      envMapIntensity: 1.45,
    });
    this.templates.guardrail = normalizeTemplate(raw.guardrail.scene, {
      targetWidth: 8.2,
      envMapIntensity: 1.25,
    });
    this.templates.viaduct = normalizeTemplate(raw.viaduct.scene, {
      targetWidth: 14.2,
      envMapIntensity: 0.95,
    });
    this.templates.cliff = normalizeTemplate(raw.cliff.scene, {
      targetHeight: 16.5,
      envMapIntensity: 0.80,
    });
    this.templates.streetlamp = normalizeTemplate(raw.streetlamp.scene, {
      targetHeight: 8.4,
      envMapIntensity: 1.15,
    });
    this.templates.pine = normalizeTemplate(raw.pine.scene, {
      targetHeight: 12.0,
      envMapIntensity: 0.90,
    });
    this.templates.gantry = normalizeTemplate(raw.gantry.scene, {
      targetWidth: 15.2,
      rotateY: Math.PI,
      envMapIntensity: 1.25,
    });
    this.templates.tireBarrier = normalizeTemplate(raw.tireBarrier.scene, {
      targetWidth: 2.9,
      envMapIntensity: 1.0,
    });

    // Left guardrail = authentic Red & White racing curb + steel W-beam
    this.instParts.guardrailLeft = extractMeshParts(this.templates.guardrail.group);
    // Right guardrail = crisp Black & White racing curb + steel W-beam
    this.instParts.guardrailRight = extractMeshParts(this.templates.guardrail.group, (origMat) => {
      const m = origMat.clone();
      const bwTex = createBlackWhiteGuardrailTexture(origMat.map);
      if (bwTex) {
        m.map = bwTex;
        m.needsUpdate = true;
      }
      return m;
    });

    for (const key of ['viaduct', 'cliff', 'streetlamp', 'pine', 'tireBarrier']) {
      this.instParts[key] = extractMeshParts(this.templates[key].group);
    }

    this._setupHeroCar();
    this._setupRivalCar();
  }

  _setupHeroCar() {
    this.heroBodyTilt.clear();
    this.wheelSpinNodes = [];
    this.frontWheelSteerNodes = [];
    this.nitroFlames = [];

    const car = this.templates.heroCoupe.group.clone(true);
    this.heroOriginalMaps = [];

    car.traverse((child) => {
      if (child.isMesh && child.material) {
        child.material = child.material.clone();
        this.heroOriginalMaps.push({
          mesh: child,
          map: child.material.map || null,
          color: child.material.color ? child.material.color.clone() : new THREE.Color(0xffffff),
        });
      }
    });
    this.heroBodyTilt.add(car);

    // 4 Live Spinning 3D Racing Rim Faces + Brake Calipers (swappable in Garage!)
    this.wheelRimMat = new THREE.MeshStandardMaterial({
      color: 0x8c6849,
      metalness: 0.78,
      roughness: 0.26,
      envMapIntensity: 1.6,
    });
    this.wheelCaliperMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      metalness: 0.5,
      roughness: 0.3,
    });

    const wheelCoords = [
      { x: -0.96, y: 0.34, z: -1.32, isFront: true, side: -1 },
      { x: 0.96, y: 0.34, z: -1.32, isFront: true, side: 1 },
      { x: -0.98, y: 0.35, z: 1.24, isFront: false, side: -1 },
      { x: 0.98, y: 0.35, z: 1.24, isFront: false, side: 1 },
    ];
    const outerRingGeo = new THREE.TorusGeometry(0.24, 0.032, 8, 20);
    outerRingGeo.rotateY(Math.PI * 0.5);
    const spokeGeo = new THREE.BoxGeometry(0.035, 0.44, 0.048);
    const hubGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.05, 10);
    hubGeo.rotateZ(Math.PI * 0.5);
    const caliperGeo = new THREE.BoxGeometry(0.05, 0.16, 0.10);

    for (const wc of wheelCoords) {
      const steerNode = new THREE.Group();
      steerNode.position.set(wc.x, wc.y, wc.z);

      const spinNode = new THREE.Group();
      const ring = new THREE.Mesh(outerRingGeo, this.wheelRimMat);
      spinNode.add(ring);

      for (let s = 0; s < 3; s++) {
        const spoke = new THREE.Mesh(spokeGeo, this.wheelRimMat);
        spoke.rotation.x = (s * Math.PI) / 3;
        spinNode.add(spoke);
      }
      const hub = new THREE.Mesh(hubGeo, this.wheelRimMat);
      spinNode.add(hub);
      steerNode.add(spinNode);

      // Static brake caliper behind spokes
      const caliper = new THREE.Mesh(caliperGeo, this.wheelCaliperMat);
      caliper.position.set(-wc.side * 0.035, 0.06, -0.09);
      steerNode.add(caliper);

      this.heroBodyTilt.add(steerNode);
      this.wheelSpinNodes.push(spinNode);
      if (wc.isFront) this.frontWheelSteerNodes.push(steerNode);
    }

    // Soft radial LED taillight glow sprites tucked onto rear lenses
    const tailGlowTex = createSoftParticleTexture('rgba(255,40,60,0.95)', 'rgba(255,20,30,0.28)');
    this.tailMat = new THREE.SpriteMaterial({
      map: tailGlowTex,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const tailL = new THREE.Sprite(this.tailMat);
    tailL.position.set(-0.58, 0.76, 2.16);
    tailL.scale.set(0.68, 0.38, 1);
    const tailR = new THREE.Sprite(this.tailMat);
    tailR.position.set(0.58, 0.76, 2.16);
    tailR.scale.set(0.68, 0.38, 1);
    this.heroBodyTilt.add(tailL, tailR);

    // Twin Blue Nitro Exhaust Flame Cones (ignite during BOOST!)
    const flameGeo = new THREE.ConeGeometry(0.11, 0.85, 8);
    flameGeo.rotateX(Math.PI * 0.5);
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (const exX of [-0.52, 0.52]) {
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(exX, 0.34, 2.58);
      flame.visible = false;
      this.heroBodyTilt.add(flame);
      this.nitroFlames.push(flame);
    }

    // Underglow Neon Kit (swappable in Garage!)
    const glowTex = createSoftParticleTexture('rgba(255,255,255,0.85)', 'rgba(255,255,255,0.18)');
    const glowPlaneGeo = new THREE.PlaneGeometry(2.6, 5.2);
    glowPlaneGeo.rotateX(-Math.PI * 0.5);
    this.underglowMat = new THREE.MeshBasicMaterial({
      map: glowTex,
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.underglowMesh = new THREE.Mesh(glowPlaneGeo, this.underglowMat);
    this.underglowMesh.position.set(0, 0.06, 0);
    this.underglowMesh.visible = false;
    this.heroRoot.add(this.underglowMesh);

    this.underglowLight = new THREE.PointLight(0x38bdf8, 0, 8);
    this.underglowLight.position.set(0, 0.35, 0);
    this.heroRoot.add(this.underglowLight);

    // Rear red glow, front headlight pool & overhead metallic clearcoat rim light
    this.tailLight = new THREE.PointLight(0xff2a3c, 1.4, 7.5);
    this.tailLight.position.set(0, 0.85, 2.6);
    this.heroBodyTilt.add(this.tailLight);

    this.headLight = new THREE.PointLight(0xeef6ff, 2.3, 24);
    this.headLight.position.set(0, 1.15, -3.2);
    this.heroBodyTilt.add(this.headLight);

    this.carRimLight = new THREE.PointLight(0xffe6cc, 1.35, 9.5);
    this.carRimLight.position.set(0, 3.2, 1.4);
    this.heroBodyTilt.add(this.carRimLight);
  }

  _setupRivalCar() {
    this.rivalRoot.clear();
    const rival = this.templates.heroCoupe.group.clone(true);
    rival.traverse((child) => {
      if (child.isMesh && child.material) {
        const m = child.material.clone();
        m.color.set(0x2d3748);
        m.metalness = 0.72;
        m.roughness = 0.28;
        child.material = m;
      }
    });
    this.rivalRoot.add(rival);

    const amberLight = new THREE.PointLight(0xf59e0b, 1.8, 12);
    amberLight.position.set(0, 1.0, 2.6);
    this.rivalRoot.add(amberLight);
  }

  applyPaint(paintCfg) {
    if (!paintCfg || !this.heroOriginalMaps) return;
    for (const entry of this.heroOriginalMaps) {
      const m = entry.mesh.material;
      if (paintCfg.useOriginalMap) {
        m.color.copy(entry.color);
      } else {
        m.color.set(paintCfg.tint);
      }
      if (typeof paintCfg.metalness === 'number') m.metalness = paintCfg.metalness;
      if (typeof paintCfg.roughness === 'number') m.roughness = paintCfg.roughness;
      m.needsUpdate = true;
    }
  }

  applyWheel(wheelCfg) {
    if (!wheelCfg || !this.wheelRimMat || !this.wheelCaliperMat) return;
    this.wheelRimMat.color.set(wheelCfg.rimColor);
    this.wheelRimMat.metalness = wheelCfg.metalness ?? 0.8;
    this.wheelRimMat.roughness = wheelCfg.roughness ?? 0.22;
    this.wheelRimMat.needsUpdate = true;

    this.wheelCaliperMat.color.set(wheelCfg.caliperColor || '#DC2626');
    this.wheelCaliperMat.needsUpdate = true;
  }

  applyUnderglow(glowCfg) {
    if (!this.underglowMesh || !this.underglowLight) return;
    if (!glowCfg || !glowCfg.color) {
      this.underglowMesh.visible = false;
      this.underglowLight.intensity = 0;
      return;
    }
    this.underglowMat.color.set(glowCfg.color);
    this.underglowMesh.visible = true;
    this.underglowLight.color.set(glowCfg.color);
    this.underglowLight.intensity = 2.1;
  }

  _applyTheme(themeName) {
    const theme = CHAPTER_THEMES[themeName] || CHAPTER_THEMES.twilight;
    if (this.currentThemeName === themeName) return theme;
    this.currentThemeName = themeName;

    const skyTex = createSkyTexture(theme);
    if (this.skyDome.material.map) this.skyDome.material.map.dispose();
    this.skyDome.material.map = skyTex;
    this.skyDome.material.needsUpdate = true;

    this.valleyMat.color.setHex(theme.valleyColor);

    const envScene = new THREE.Scene();
    const envSphere = new THREE.Mesh(
      new THREE.SphereGeometry(20, 16, 12),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide })
    );
    envScene.add(envSphere);
    if (this.envRenderTarget) this.envRenderTarget.dispose();
    this.envRenderTarget = this.pmrem.fromScene(envScene, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    envSphere.geometry.dispose();
    envSphere.material.dispose();

    this.scene.fog = new THREE.FogExp2(theme.fogColor, theme.fogDensity);
    this.sunLight.color.setHex(theme.sunColor);
    this.sunLight.intensity = theme.sunIntensity;
    this.hemiLight.color.setHex(theme.hemiSky);
    this.hemiLight.groundColor.setHex(theme.hemiGround);
    this.hemiLight.intensity = theme.hemiIntensity;
    this.ambientLight.intensity = theme.ambientIntensity;
    this.rainLines.visible = Boolean(theme.rain);

    return theme;
  }

  _clearWorld() {
    while (this.worldGroup.children.length > 0) {
      const child = this.worldGroup.children[0];
      this.worldGroup.remove(child);
      if (child.userData?.disposeGeo && child.geometry) {
        child.geometry.dispose();
      }
      if (child.userData?.disposeMat && child.material) {
        if (child.material.map) child.material.map.dispose();
        if (child.material.roughnessMap) child.material.roughnessMap.dispose();
        child.material.dispose();
      }
    }
    this.apexMeshes.clear();
    this.gantryLights = [];
  }

  buildLevel(track, level, chapter) {
    this._clearWorld();
    this.activeTrack = track;
    const theme = this._applyTheme(chapter.theme);
    const roadWidth = level.roadWidth;
    const halfW = roadWidth * 0.5;
    const isWet =
      chapter.theme === 'midnight_rain' ||
      chapter.theme === 'twilight' ||
      chapter.theme === 'touge_finals';

    // 1. Continuous PBR Asphalt Road Ribbon + Solid Concrete Deck Slab
    // Built across track.samples which includes +180m realistic runoff past Finish Gantry!
    const samples = track.samples;
    const vertCount = samples.length * 2;
    const positions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices = [];

    const deckPositions = new Float32Array(vertCount * 3);
    const deckNormals = new Float32Array(vertCount * 3);

    // Asphalt extends slightly under both curbs so no empty gap ever appears
    const asphaltHalfW = halfW + 0.85;
    const deckHalfW = halfW + 1.15;

    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const lx = s.x - s.rightX * asphaltHalfW;
      const lz = s.z - s.rightZ * asphaltHalfW;
      const rx = s.x + s.rightX * asphaltHalfW;
      const rz = s.z + s.rightZ * asphaltHalfW;

      const vi = i * 2;
      positions[vi * 3] = lx;
      positions[vi * 3 + 1] = s.y;
      positions[vi * 3 + 2] = lz;
      positions[(vi + 1) * 3] = rx;
      positions[(vi + 1) * 3 + 1] = s.y;
      positions[(vi + 1) * 3 + 2] = rz;

      normals[vi * 3 + 1] = 1;
      normals[(vi + 1) * 3 + 1] = 1;

      const vCoord = s.s / 7.5;
      uvs[vi * 2] = 0;
      uvs[vi * 2 + 1] = vCoord;
      uvs[(vi + 1) * 2] = 1;
      uvs[(vi + 1) * 2 + 1] = vCoord;

      deckPositions[vi * 3] = s.x - s.rightX * deckHalfW;
      deckPositions[vi * 3 + 1] = s.y - 0.24;
      deckPositions[vi * 3 + 2] = s.z - s.rightZ * deckHalfW;
      deckPositions[(vi + 1) * 3] = s.x + s.rightX * deckHalfW;
      deckPositions[(vi + 1) * 3 + 1] = s.y - 0.24;
      deckPositions[(vi + 1) * 3 + 2] = s.z + s.rightZ * deckHalfW;
      deckNormals[vi * 3 + 1] = 1;
      deckNormals[(vi + 1) * 3 + 1] = 1;

      if (i < samples.length - 1) {
        const a = vi;
        const b = vi + 1;
        const c = vi + 2;
        const d = vi + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    roadGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    roadGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    roadGeo.setIndex(indices);

    const { map: asphaltMap, roughnessMap } = createAsphaltTextures(isWet);
    const roadMat = new THREE.MeshStandardMaterial({
      map: asphaltMap,
      roughnessMap,
      bumpMap: roughnessMap,
      bumpScale: 0.04,
      roughness: theme.asphaltRoughness,
      metalness: theme.asphaltMetalness,
      envMapIntensity: isWet ? 1.6 : 0.95,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    roadMesh.userData = { disposeGeo: true, disposeMat: true };
    this.worldGroup.add(roadMesh);

    const deckGeo = new THREE.BufferGeometry();
    deckGeo.setAttribute('position', new THREE.BufferAttribute(deckPositions, 3));
    deckGeo.setAttribute('normal', new THREE.BufferAttribute(deckNormals, 3));
    deckGeo.setIndex(indices);
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x3b4250,
      roughness: 0.85,
      metalness: 0.1,
    });
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.receiveShadow = true;
    deckMesh.userData = { disposeGeo: true, disposeMat: true };
    this.worldGroup.add(deckMesh);

    // 2. Collect world transform matrices across FULL renderLength (including +180m runoff!)
    const guardrailLeftMats = [];
    const guardrailRightMats = [];
    const viaductMats = [];
    const cliffMats = [];
    const pineMats = [];
    const lampMats = [];
    const tireMats = [];
    const lampGlowPositions = [];

    const dummy = new THREE.Object3D();
    const renderLen = track.renderLength;
    const finishLen = track.totalLength;

    // Left = Red & White racing curb + steel guardrail; Right = Black & White curb + steel guardrail
    const railStep = 7.9;
    const railEdgeOffset = halfW + 0.68;
    for (let s = 4; s < renderLen - 4; s += railStep) {
      const pt = track.sampleAt(s);

      // Left guardrail (Red & White curb inward)
      dummy.position.set(
        pt.x - pt.rightX * railEdgeOffset,
        pt.y - 0.04,
        pt.z - pt.rightZ * railEdgeOffset
      );
      dummy.rotation.set(0, -pt.heading + Math.PI * 0.5, 0);
      dummy.scale.set(1.03, 1.0, 1.0);
      dummy.updateMatrix();
      guardrailLeftMats.push(dummy.matrix.clone());

      // Right guardrail (Black & White curb inward)
      dummy.position.set(
        pt.x + pt.rightX * railEdgeOffset,
        pt.y - 0.04,
        pt.z + pt.rightZ * railEdgeOffset
      );
      dummy.rotation.set(0, -pt.heading - Math.PI * 0.5, 0);
      dummy.scale.set(1.03, 1.0, 1.0);
      dummy.updateMatrix();
      guardrailRightMats.push(dummy.matrix.clone());
    }

    // Viaduct concrete T-piers placed STRICTLY UNDERNEATH the deck (accounting for full Y scale!)
    const pillarBaseH = this.templates.viaduct.size.y || 14.5;
    const pillarYScale = 1.25;
    const scaledPillarH = pillarBaseH * pillarYScale;
    const pillarWScale = (roadWidth + 1.8) / (this.templates.viaduct.size.x || 14.2);

    for (let s = 18; s < renderLen - 14; s += 26) {
      const pt = track.sampleAt(s);
      if (pt.type === 'viaduct') {
        // Top of pillar sits cleanly 0.35m BELOW road surface so bearing blocks NEVER poke through asphalt
        dummy.position.set(pt.x, pt.y - scaledPillarH - 0.35, pt.z);
        dummy.rotation.set(0, -pt.heading, 0);
        dummy.scale.set(pillarWScale, pillarYScale, 1.05);
        dummy.updateMatrix();
        viaductMats.push(dummy.matrix.clone());
      }
    }

    // Mountain basalt cliff walls + evergreen pines — STRICT road-clearance check against ENTIRE spline!
    // Guarantees ZERO trees and ZERO rock faces can ever land on the road in any level 1-20!
    const cliffHalfRadius = Math.max(this.templates.cliff.size.x, this.templates.cliff.size.z) * 0.52;
    for (let s = 12; s < renderLen - 10; s += 16) {
      const pt = track.sampleAt(s);
      const hash = Math.sin(s * 12.9898) * 43758.5453;
      const rnd = hash - Math.floor(hash);

      if (pt.type === 'mountain') {
        // Right side: basalt cliff wall
        const cScale = 0.86 + rnd * 0.34;
        const cliffMinClear = halfW + cliffHalfRadius * cScale + 2.6;
        const cliffOffset = cliffMinClear + 0.8 + rnd * 2.2;
        const cx = pt.x + pt.rightX * cliffOffset;
        const cz = pt.z + pt.rightZ * cliffOffset;

        if (track.isClearOfRoad(cx, cz, cliffMinClear - 0.4)) {
          dummy.position.set(cx, pt.y - 3.5, cz);
          dummy.rotation.set(0, -pt.heading + (rnd - 0.5) * 0.65, 0);
          dummy.scale.set(cScale, cScale * 1.25, cScale);
          dummy.updateMatrix();
          cliffMats.push(dummy.matrix.clone());

          // Pine perched high atop cliff ridge
          if (rnd > 0.45) {
            const topPx = pt.x + pt.rightX * (cliffOffset - 1.2);
            const topPz = pt.z + pt.rightZ * (cliffOffset - 1.2);
            if (track.isClearOfRoad(topPx, topPz, halfW + 5.2)) {
              dummy.position.set(topPx, pt.y + 11.8 + rnd * 2.6, topPz);
              dummy.rotation.set(0, rnd * 6.28, 0);
              dummy.scale.set(0.85, 1.0, 0.85);
              dummy.updateMatrix();
              pineMats.push(dummy.matrix.clone());
            }
          }
        }

        // Left side: evergreen mountain pine forest (strict road-clearance check)
        const pineOffset = halfW + 6.0 + rnd * 5.8;
        const px = pt.x - pt.rightX * pineOffset;
        const pz = pt.z - pt.rightZ * pineOffset;
        if (track.isClearOfRoad(px, pz, halfW + 4.8)) {
          dummy.position.set(px, pt.y - 4.0 - rnd * 2.8, pz);
          dummy.rotation.set(0, rnd * Math.PI * 2, 0);
          const pScale = 0.85 + rnd * 0.52;
          dummy.scale.set(pScale, pScale * 1.1, pScale);
          dummy.updateMatrix();
          pineMats.push(dummy.matrix.clone());
        }
      } else {
        // Pines rising from distant valley floor alongside viaduct bridges
        const side = rnd > 0.5 ? 1 : -1;
        const dist = halfW + 10.5 + rnd * 8.0;
        const px = pt.x + side * pt.rightX * dist;
        const pz = pt.z + side * pt.rightZ * dist;
        if (track.isClearOfRoad(px, pz, halfW + 7.5)) {
          dummy.position.set(px, pt.y - 12.5 - rnd * 3.5, pz);
          dummy.rotation.set(0, rnd * Math.PI * 2, 0);
          const pScale = 1.05 + rnd * 0.45;
          dummy.scale.set(pScale, pScale * 1.2, pScale);
          dummy.updateMatrix();
          pineMats.push(dummy.matrix.clone());
        }
      }
    }

    // Roadside highway streetlamps + curve chevron signs along full highway including runoff
    let lampSide = -1;
    for (let s = 22; s < renderLen - 16; s += 34) {
      const pt = track.sampleAt(s);
      lampSide = pt.curvature > 0.008 ? -1 : pt.curvature < -0.008 ? 1 : -lampSide;
      const offset = halfW + 1.25;
      const lx = pt.x + lampSide * pt.rightX * offset;
      const lz = pt.z + lampSide * pt.rightZ * offset;

      if (!track.isClearOfRoad(lx, lz, halfW + 0.6)) continue;

      dummy.position.set(lx, pt.y - 0.05, lz);
      dummy.rotation.set(0, -pt.heading + (lampSide > 0 ? Math.PI : 0), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lampMats.push(dummy.matrix.clone());

      lampGlowPositions.push(
        new THREE.Vector3(
          lx - lampSide * pt.rightX * 1.65,
          pt.y + 7.9,
          lz - lampSide * pt.rightZ * 1.65
        )
      );
    }

    // Tire-barrier chicanes
    if (Array.isArray(level.chicanes)) {
      for (const ch of level.chicanes) {
        const pt = track.sampleAtProgress(ch.progress);
        dummy.position.set(
          pt.x + pt.rightX * ch.lateralOffset,
          pt.y + 0.02,
          pt.z + pt.rightZ * ch.lateralOffset
        );
        dummy.rotation.set(0, -pt.heading + (ch.side === 'right' ? -0.25 : 0.25), 0);
        dummy.scale.set(1.0, 1.0, 1.0);
        dummy.updateMatrix();
        tireMats.push(dummy.matrix.clone());
      }
    }

    this.worldGroup.add(buildInstancedGroup(this.instParts.guardrailLeft, guardrailLeftMats));
    this.worldGroup.add(buildInstancedGroup(this.instParts.guardrailRight, guardrailRightMats));
    this.worldGroup.add(buildInstancedGroup(this.instParts.viaduct, viaductMats));
    this.worldGroup.add(buildInstancedGroup(this.instParts.cliff, cliffMats));
    this.worldGroup.add(buildInstancedGroup(this.instParts.pine, pineMats));
    this.worldGroup.add(buildInstancedGroup(this.instParts.streetlamp, lampMats));
    this.worldGroup.add(buildInstancedGroup(this.instParts.tireBarrier, tireMats));

    // Warm streetlamp glow halos
    const lampHaloTex = createSoftParticleTexture('rgba(255,236,178,0.95)', 'rgba(255,155,58,0.32)');
    for (const pos of lampGlowPositions) {
      const sm = new THREE.SpriteMaterial({
        map: lampHaloTex,
        transparent: true,
        opacity: Math.min(1, 0.72 * theme.lampGlow),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(sm);
      sp.position.copy(pos);
      sp.scale.set(3.2, 3.2, 1);
      sp.userData = { disposeMat: true };
      this.worldGroup.add(sp);
    }

    // 3. Start Gantry (s = 24m) & Checkered Finish Gantry (s = finishLen)
    // Plus checkered paint finish line strip painted directly across tarmac at finishLen!
    this._placeGantry(track.sampleAt(24), roadWidth, false);
    this._placeGantry(track.sampleAt(finishLen), roadWidth, true);
    this._placeFinishLineStrip(track.sampleAt(finishLen), roadWidth);

    // 4. Glowing Cyan Holographic Apex Clip Arcs along inner curbs
    if (Array.isArray(level.apexZones)) {
      for (const az of level.apexZones) {
        this._buildApexArc(track, az, roadWidth);
      }
    }

    this.camLatSmooth = 0;
    this.camSwingSmooth = 0;
    this.camLookLatSmooth = 0;
    this.camHeadingSmooth = 0;
  }

  _placeFinishLineStrip(pt, roadWidth) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d');
    const sq = 16;
    for (let y = 0; y < 64; y += sq) {
      for (let x = 0; x < 256; x += sq) {
        ctx.fillStyle = ((x / sq + y / sq) % 2 === 0) ? '#F8FAFC' : '#111827';
        ctx.fillRect(x, y, sq, sq);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.PlaneGeometry(roadWidth, 2.8);
    geo.rotateX(-Math.PI * 0.5);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.4,
      metalness: 0.1,
    });
    const strip = new THREE.Mesh(geo, mat);
    strip.position.set(pt.x, pt.y + 0.04, pt.z);
    strip.rotation.y = -pt.heading;
    strip.receiveShadow = true;
    strip.userData = { disposeGeo: true, disposeMat: true };
    this.worldGroup.add(strip);
  }

  _placeGantry(pt, roadWidth, isFinish) {
    const gantry = this.templates.gantry.group.clone(true);
    const scaleX = (roadWidth + 2.8) / (this.templates.gantry.size.x || 15.2);
    gantry.scale.set(scaleX, 1.06, 1.15);
    gantry.position.set(pt.x, pt.y - 0.08, pt.z);
    gantry.rotation.y = -pt.heading;
    this.worldGroup.add(gantry);

    const gantryH = (this.templates.gantry.size.y || 7.6) * 1.06;
    const ledColor = isFinish ? 0x22c55e : 0xef4444;
    const ledGeo = new THREE.SphereGeometry(0.16, 10, 10);
    const ledMat = new THREE.MeshBasicMaterial({ color: ledColor });
    for (let i = -2; i <= 2; i++) {
      const bulb = new THREE.Mesh(ledGeo, ledMat);
      bulb.position.set(
        pt.x + pt.rightX * (i * 0.55),
        pt.y + gantryH * 0.87,
        pt.z + pt.rightZ * (i * 0.55)
      );
      bulb.userData = { disposeGeo: true, disposeMat: true };
      this.worldGroup.add(bulb);
      this.gantryLights.push(bulb);
    }
  }

  _buildApexArc(track, az, roadWidth) {
    const startS = az.progressStart * track.totalLength;
    const endS = az.progressEnd * track.totalLength;
    const steps = Math.max(8, Math.ceil((endS - startS) / 3.5));
    const sideSign = az.side === 'right' ? 1 : -1;
    const innerLat = sideSign * (roadWidth * 0.5 - 1.15);

    const verts = [];
    const indices = [];
    const stripW = 0.42;

    for (let i = 0; i <= steps; i++) {
      const s = startS + ((endS - startS) * i) / steps;
      const pt = track.sampleAt(s);
      const cx = pt.x + pt.rightX * innerLat;
      const cz = pt.z + pt.rightZ * innerLat;

      verts.push(
        cx - pt.rightX * stripW,
        pt.y + 0.07,
        cz - pt.rightZ * stripW,
        cx + pt.rightX * stripW,
        pt.y + 0.07,
        cz + pt.rightZ * stripW
      );
      if (i < steps) {
        const vi = i * 2;
        indices.push(vi, vi + 1, vi + 2, vi + 1, vi + 3, vi + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(indices);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData = { disposeGeo: true, disposeMat: true };
    this.worldGroup.add(mesh);
    this.apexMeshes.set(az.id, mesh);
  }

  emitSparks(worldPos, side, count = 18) {
    const dir = side === 'right' ? -1 : 1;
    for (let i = 0; i < count; i++) {
      const p = this.sparkPool[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % this.sparkPool.length;
      p.life = p.maxLife * (0.65 + Math.random() * 0.5);
      p.sprite.position.set(
        worldPos.x + (Math.random() - 0.5) * 0.8,
        worldPos.y + 0.45 + Math.random() * 0.4,
        worldPos.z + (Math.random() - 0.5) * 0.8
      );
      p.vx = dir * (2.5 + Math.random() * 5.5) + (Math.random() - 0.5) * 4;
      p.vy = 2.0 + Math.random() * 5.2;
      p.vz = (Math.random() - 0.5) * 6;
      const sc = 0.28 + Math.random() * 0.25;
      p.sprite.scale.set(sc, sc, 1);
      p.sprite.material.opacity = 1;
      p.sprite.visible = true;
    }
  }

  triggerImpactShake(intensity = 0.50) {
    this.cameraShake = Math.max(this.cameraShake, intensity);
  }

  _emitTireSmoke(carPos, yaw, slipRatio) {
    const rearOffsets = [
      { lx: -0.78, lz: 1.48 },
      { lx: 0.78, lz: 1.48 },
    ];
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    for (const off of rearOffsets) {
      const p = this.smokePool[this.smokeCursor];
      this.smokeCursor = (this.smokeCursor + 1) % this.smokePool.length;
      const wx = carPos.x + off.lx * cosY + off.lz * sinY;
      const wz = carPos.z - off.lx * sinY + off.lz * cosY;

      p.life = p.maxLife * (0.75 + Math.random() * 0.45);
      p.sprite.position.set(wx, carPos.y + 0.25, wz);
      p.vx = (Math.random() - 0.5) * 1.4;
      p.vy = 0.85 + Math.random() * 0.9;
      p.vz = (Math.random() - 0.5) * 1.4;
      p.startScale = 0.72 + slipRatio * 0.82;
      p.sprite.scale.set(p.startScale, p.startScale, 1);
      p.sprite.material.opacity = 0.55;
      p.sprite.visible = true;
    }
  }

  _updateParticles(dt, carPos) {
    for (const p of this.smokePool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.sprite.visible = false;
        continue;
      }
      const progress = 1 - p.life / p.maxLife;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      const sc = p.startScale * (1 + progress * 2.5);
      p.sprite.scale.set(sc, sc, 1);
      p.sprite.material.opacity = (1 - progress) * 0.45;
    }

    for (const p of this.sparkPool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.sprite.visible = false;
        continue;
      }
      p.vy -= 14.5 * dt;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      p.sprite.material.opacity = Math.max(0, p.life / p.maxLife);
    }

    if (this.rainLines.visible) {
      const attr = this.rainLines.geometry.getAttribute('position');
      const arr = attr.array;
      for (let i = 0; i < this.rainSeeds.length; i++) {
        const s = this.rainSeeds[i];
        s.y -= s.speed * dt;
        if (s.y < -1) s.y = 17;
        const rx = carPos.x + s.x;
        const ry = carPos.y + s.y;
        const rz = carPos.z + s.z;
        const idx = i * 6;
        arr[idx] = rx;
        arr[idx + 1] = ry;
        arr[idx + 2] = rz;
        arr[idx + 3] = rx - 0.14;
        arr[idx + 4] = ry - 1.1;
        arr[idx + 5] = rz + 0.25;
      }
      attr.needsUpdate = true;
    }
  }

  render(snapshot, dt, elapsedSec) {
    const wp = snapshot.worldPos;
    const pt = wp.sample;

    // 1. Hero Car transform + chassis roll + pitch under boost
    const carYaw = -pt.heading - snapshot.slipAngle;
    this.heroRoot.position.set(wp.x, wp.y + 0.02, wp.z);
    this.heroRoot.rotation.set(0, carYaw, 0);

    const targetRoll = THREE.MathUtils.clamp(snapshot.slipAngle * 0.10, -0.10, 0.10);
    this.heroBodyTilt.rotation.z += (targetRoll - this.heroBodyTilt.rotation.z) * Math.min(1, 9 * dt);
    const targetPitch = snapshot.isBoosting ? 0.032 : 0;
    this.heroBodyTilt.rotation.x += (targetPitch - this.heroBodyTilt.rotation.x) * Math.min(1, 8 * dt);

    // Live spinning 3D wheels & realistic front wheel counter-steer!
    const frontSteerAngle = THREE.MathUtils.clamp(
      -snapshot.steerSmoothed * 0.34 + snapshot.slipAngle * 0.42,
      -0.44,
      0.44
    );
    for (const w of this.wheelSpinNodes) {
      w.rotation.x = -snapshot.wheelSpin;
    }
    for (const fw of this.frontWheelSteerNodes) {
      fw.rotation.y = frontSteerAngle;
    }

    // Nitro exhaust flames pulse cleanly while boosting
    for (const flame of this.nitroFlames) {
      flame.visible = Boolean(snapshot.isBoosting);
      if (flame.visible) {
        const flicker = 0.85 + Math.sin(elapsedSec * 52) * 0.28;
        flame.scale.set(1, 1, flicker);
      }
    }

    if (this.tailMat) {
      this.tailMat.opacity = snapshot.isDrifting ? 0.96 : 0.70;
    }
    if (this.tailLight) {
      this.tailLight.intensity = snapshot.isDrifting ? 2.4 : 1.1;
    }

    // 2. Rival Pace Car (Chapter 4)
    if (snapshot.rival) {
      this.rivalRoot.visible = true;
      const rwp = snapshot.rival.worldPos;
      this.rivalRoot.position.set(rwp.x, rwp.y + 0.02, rwp.z);
      this.rivalRoot.rotation.set(0, -rwp.sample.heading - snapshot.rival.slipAngle, 0);
    } else {
      this.rivalRoot.visible = false;
    }

    // 3. Emit tire smoke while drifting
    if (snapshot.status === 'running' && snapshot.isDrifting) {
      this.smokeEmitAcc += dt;
      if (this.smokeEmitAcc >= 0.028) {
        this.smokeEmitAcc = 0;
        this._emitTireSmoke(this.heroRoot.position, carYaw, Math.min(1, snapshot.slipDeg / 55));
      }
    }

    // 4. Pulse cyan apex arcs
    for (const [id, mesh] of this.apexMeshes.entries()) {
      const clipped = snapshot.triggeredApexIds.has(id);
      if (clipped) {
        mesh.material.color.setHex(0x4ade80);
        mesh.material.opacity = 0.35;
      } else {
        mesh.material.color.setHex(0x38bdf8);
        mesh.material.opacity = 0.65 + Math.sin(elapsedSec * 6.5) * 0.25;
      }
    }

    // 5. Spline-locked zero-jitter chase camera (eliminates longitudinal rubber-band stutter!)
    const chaseDist = 6.9 + Math.max(0, (snapshot.speed - 28) * 0.045) + (snapshot.isBoosting ? 0.55 : 0);
    const chaseHeight = 2.85;

    // Frame-rate-independent smooth damping ONLY for lateral & drift sway
    const latFollow = 1 - Math.exp(-7.5 * dt);
    const swingFollow = 1 - Math.exp(-5.8 * dt);
    const lookFollow = 1 - Math.exp(-9.0 * dt);

    this.camLatSmooth += (snapshot.lateral * 0.72 - this.camLatSmooth) * latFollow;
    this.camSwingSmooth += (snapshot.driftSlip * 1.35 - this.camSwingSmooth) * swingFollow;
    this.camLookLatSmooth += (snapshot.lateral * 0.85 + snapshot.carHeading * 4.5 - this.camLookLatSmooth) * lookFollow;

    const track = this.activeTrack;
    const camS = Math.max(0, snapshot.distance - chaseDist);
    const camPt = track ? track.sampleAt(camS) : pt;
    const lookS = track ? Math.min(track.renderLength - 2, snapshot.distance + 18.0) : snapshot.distance;
    const lookPt = track ? track.sampleAt(lookS) : pt;

    const camLatTotal = this.camLatSmooth + this.camSwingSmooth;
    const camX = camPt.x + camPt.rightX * camLatTotal;
    const camY = camPt.y + chaseHeight;
    const camZ = camPt.z + camPt.rightZ * camLatTotal;

    const lookX = lookPt.x + lookPt.rightX * this.camLookLatSmooth;
    const lookY = lookPt.y + 1.15;
    const lookZ = lookPt.z + lookPt.rightZ * this.camLookLatSmooth;

    let shakeX = 0;
    let shakeY = 0;
    if (this.cameraShake > 0.005) {
      shakeX = (Math.random() - 0.5) * this.cameraShake * 0.45;
      shakeY = (Math.random() - 0.5) * this.cameraShake * 0.34;
      this.cameraShake *= Math.exp(-9.5 * dt);
    } else {
      this.cameraShake = 0;
    }

    this.camera.position.set(camX + shakeX, camY + shakeY, camZ);
    this.camera.lookAt(lookX, lookY, lookZ);

    // Dynamic speed + Nitro FOV sense of velocity (58° -> 72°!)
    const targetFov =
      58 +
      Math.min(10, Math.max(0, (snapshot.speed - 24) * 0.38)) +
      (snapshot.isBoosting ? 7.0 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.04) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-6.5 * dt));
      this.camera.updateProjectionMatrix();
    }

    // Track sky dome, valley floor & sun shadow frustum smoothly with car
    this.skyDome.position.copy(this.camera.position);
    this.valleyFloor.position.set(wp.x, wp.y - 24, wp.z);
    this.sunLight.position.set(wp.x + 26, wp.y + 38, wp.z + 18);
    this.sunLight.target.position.set(wp.x, wp.y, wp.z);

    this._updateParticles(dt, this.heroRoot.position);
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const w = this.container.clientWidth || 360;
    const h = this.container.clientHeight || 640;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }
}
