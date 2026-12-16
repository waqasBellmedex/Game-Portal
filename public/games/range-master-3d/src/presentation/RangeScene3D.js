import * as THREE from '/vendor/three-0.159/three.module.min.js';
import { GLTFLoader } from '/vendor/three-0.159/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '/vendor/three-0.159/libs/meshopt_decoder.module.js';

const BOTTLE_TINTS = {
  green: { color: 0x22c55e, hex: '#16A34A', emissive: 0x052e16, opacity: 0.9 },
  amber: { color: 0xf59e0b, hex: '#D97706', emissive: 0x451a03, opacity: 0.9 },
  gold: { color: 0xfacc15, hex: '#EAB308', emissive: 0x713f12, opacity: 0.96 },
  danger: { color: 0xef4444, hex: '#DC2626', emissive: 0x991b1b, opacity: 0.96 },
  armored: { color: 0x94a3b8, hex: '#64748B', emissive: 0x1e293b, opacity: 1.0 },
};

function createSkullBadgeTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');

  // High-contrast red warning circle with white border
  ctx.fillStyle = '#B91C1C';
  ctx.beginPath();
  ctx.arc(64, 64, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();

  // Crisp white skull
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(64, 52, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(51, 66, 26, 14);

  // Eye sockets & nose
  ctx.fillStyle = '#B91C1C';
  ctx.beginPath();
  ctx.arc(55, 51, 6, 0, Math.PI * 2);
  ctx.arc(73, 51, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(64, 58);
  ctx.lineTo(59, 65);
  ctx.lineTo(69, 65);
  ctx.closePath();
  ctx.fill();

  // Crossbones
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(38, 86);
  ctx.lineTo(90, 102);
  ctx.moveTo(90, 86);
  ctx.lineTo(38, 102);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWoodPlankTexture(baseColors, vertical = false, repeatX = 4, repeatY = 4) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const planks = 8;
  const step = 512 / planks;

  for (let i = 0; i < planks; i++) {
    ctx.fillStyle = baseColors[i % baseColors.length];
    if (vertical) ctx.fillRect(i * step, 0, step, 512);
    else ctx.fillRect(0, i * step, 512, step);

    // Subtle organic wood grain streaks
    for (let g = 0; g < 26; g++) {
      ctx.fillStyle = g % 2 === 0 ? 'rgba(0,0,0,0.09)' : 'rgba(255,220,180,0.05)';
      if (vertical) {
        ctx.fillRect(i * step + Math.random() * step, Math.random() * 512, 2 + Math.random() * 3, 40 + Math.random() * 140);
      } else {
        ctx.fillRect(Math.random() * 512, i * step + Math.random() * step, 40 + Math.random() * 140, 2 + Math.random() * 3);
      }
    }

    // Dark plank seam
    ctx.fillStyle = 'rgba(15, 10, 6, 0.72)';
    if (vertical) ctx.fillRect(i * step, 0, 3, 512);
    else ctx.fillRect(0, i * step, 512, 3);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

function createStudioEnv(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x1f242d);
  const panelGeo = new THREE.PlaneGeometry(10, 10);
  const top = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0xfff7ed, side: THREE.DoubleSide }));
  top.position.set(0, 6, 0);
  top.rotation.x = Math.PI / 2;
  const side = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0xbae6fd, side: THREE.DoubleSide }));
  side.position.set(-7, 2, 3);
  side.lookAt(0, 0, 0);
  envScene.add(top, side);
  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

function normalizeModel(root, targetHeight) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const scale = targetHeight / maxDim;
  root.scale.setScalar(scale);

  root.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(root);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);

  root.position.x -= scaledCenter.x;
  root.position.z -= scaledCenter.z;
  root.position.y -= scaledBox.min.y; // base pivot at y = 0

  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
}

/**
 * Three.js FPS Shooting Gallery renderer loading Tripo3D .glb assets (pistol, wheel, bottle).
 */
export class RangeScene3D {
  /**
   * @param {HTMLElement} container
   * @param {import('../core/RangeEngine.js').RangeEngine} engine
   * @param {{ audio: import('./AudioEngine.js').AudioEngine, onHudUpdate: () => void, onWin: () => void, onLose: () => void }} hooks
   */
  constructor(container, engine, hooks) {
    this.container = container;
    this.engine = engine;
    this.hooks = hooks;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x161920);
    this.scene.fog = new THREE.Fog(0x161920, 12, 28);

    this.camera = new THREE.PerspectiveCamera(48, 1, 0.05, 60);
    this.camera.position.set(0, 1.65, 3.2);
    this.yaw = 0;
    this.pitch = 0.02;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    container.appendChild(this.renderer.domElement);

    this.scene.environment = createStudioEnv(this.renderer);
    this._setupLights();
    this._buildGalleryEnvironment();

    this.gunRig = new THREE.Group();
    this.camera.add(this.gunRig);
    this.scene.add(this.camera);

    this.muzzleLight = new THREE.PointLight(0xfbbf24, 0, 4);
    this.muzzleLight.position.set(0.18, -0.1, -0.85);
    this.camera.add(this.muzzleLight);

    this.roundGroup = new THREE.Group();
    this.scene.add(this.roundGroup);

    this.targetMeshes = new Map();
    this.wheelGroup = null;
    this.shards = [];
    this.recoil = 0;

    this.templates = { pistol: null, bottle: null, wheel: null };
    this.raycaster = new THREE.Raycaster();

    // Tactical laser beam & target dot (unlocked on 3-hit hat trick)
    const beamGeo = new THREE.CylinderGeometry(0.0018, 0.0018, 1, 6);
    beamGeo.rotateX(Math.PI / 2);
    beamGeo.translate(0, 0, 0.5);
    this.laserBeamMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.laserBeam = new THREE.Mesh(beamGeo, this.laserBeamMat);
    this.laserBeam.visible = false;

    this.laserDotMat = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.laserDot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), this.laserDotMat);
    this.laserDot.visible = false;
    this.scene.add(this.laserBeam, this.laserDot);
    this._hudTick = 0;

    this.activePointerId = null;
    this.pointerDownPos = null;
    this.lastPos = null;
    this.isDragging = false;

    this._bindEvents();
    this.resize();
    this._lastTs = performance.now();
    this._loop(this._lastTs);
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xfef3c7, 0x1e293b, 0.95);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfffbeb, 1.75);
    key.position.set(4, 8, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -6;
    key.shadow.camera.right = 6;
    key.shadow.camera.top = 6;
    key.shadow.camera.bottom = -2;
    this.scene.add(key);

    const spot = new THREE.SpotLight(0xfde68a, 2.2, 22, Math.PI / 4, 0.45);
    spot.position.set(0, 5.5, -5.5);
    spot.target.position.set(0, 1.5, -9.2);
    this.scene.add(spot, spot.target);
  }

  _buildGalleryEnvironment() {
    const floorTex = createWoodPlankTexture(['#684932', '#5b3f2a', '#705038', '#523825'], true, 5, 6);
    const wallTex = createWoodPlankTexture(['#453021', '#3b281b', '#4d3625', '#342217'], true, 5, 2);
    const beamTex = createWoodPlankTexture(['#382518', '#2d1d12'], false, 2, 1);

    // Perspective wood plank floor
    const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.68, metalness: 0.08 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 30), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Timber backstop & side walls + wainscoting rail
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.82, metalness: 0.04 });
    const beamMat = new THREE.MeshStandardMaterial({ map: beamTex, roughness: 0.78, metalness: 0.06 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(16, 9, 0.4), wallMat);
    backWall.position.set(0, 4.5, -14.5);
    backWall.receiveShadow = true;
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 9, 28), wallMat);
    leftWall.position.set(-5.6, 4.5, -2);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 9, 28), wallMat);
    rightWall.position.set(5.6, 4.5, -2);
    this.scene.add(backWall, leftWall, rightWall);

    // Overhead wooden ceiling rafters + hanging warm industrial lights
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.35 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    [-4.5, -9.0, -12.5].forEach((rz) => {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.32, 0.32), beamMat);
      beam.position.set(0, 4.9, rz);
      this.scene.add(beam);

      // Left & right angled knee braces
      const braceL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.8, 0.22), beamMat);
      braceL.position.set(-4.8, 4.2, rz);
      braceL.rotation.z = -0.7;
      const braceR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.8, 0.22), beamMat);
      braceR.position.set(4.8, 4.2, rz);
      braceR.rotation.z = 0.7;
      this.scene.add(braceL, braceR);
    });

    [
      [-1.5, 4.55, -8.2],
      [1.5, 4.55, -8.2],
    ].forEach(([lx, ly, lz]) => {
      const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.35, 0.2, 12), lampMat);
      hood.position.set(lx, ly, lz);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), bulbMat);
      bulb.position.set(lx, ly - 0.1, lz);
      this.scene.add(hood, bulb);
    });

    // Background silhouette range paper targets & side stack props
    const paperMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.9 });
    const bullMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    [-2.4, 0, 2.4].forEach((tx) => {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.15, 0.05), paperMat);
      board.position.set(tx, 1.5, -13.9);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.22, 16), bullMat);
      ring.position.set(tx, 1.62, -13.86);
      this.scene.add(board, ring);
    });

    // Front fill light on targets & gun
    const targetFill = new THREE.PointLight(0xfffbeb, 2.2, 16);
    targetFill.position.set(0, 3.2, -5.5);
    this.scene.add(targetFill);

    this.woodShelfTex = createWoodPlankTexture(['#7c502e', '#694225', '#875835'], false, 2, 1);
  }

  async loadModels() {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    const loadOne = (url) =>
      new Promise((resolve, reject) => {
        loader.load(url, resolve, undefined, reject);
      });

    const [pistolGltf, wheelGltf, bottleGltf] = await Promise.all([
      loadOne('./assets/models/pistol.glb'),
      loadOne('./assets/models/target_wheel.glb'),
      loadOne('./assets/models/bottle.glb'),
    ]);

    const pistolRoot = pistolGltf.scene;
    normalizeModel(pistolRoot, 0.36);
    // Align pistol in lower-right foreground below the shelf line
    pistolRoot.rotation.y = Math.PI / 2;
    pistolRoot.rotation.z = 0.05;
    this.gunRig.add(pistolRoot);
    this.gunRig.position.set(0.11, -0.27, -0.56);
    this.gunRig.updateMatrixWorld(true);
    const pistolBox = new THREE.Box3().setFromObject(pistolRoot);
    const invRig = new THREE.Matrix4().copy(this.gunRig.matrixWorld).invert();
    pistolBox.applyMatrix4(invRig);
    this.muzzleLocalPos = new THREE.Vector3(
      (pistolBox.min.x + pistolBox.max.x) * 0.5,
      pistolBox.min.y + (pistolBox.max.y - pistolBox.min.y) * 0.72,
      pistolBox.min.z + 0.015
    );
    this.templates.pistol = pistolRoot;

    const wheelRoot = wheelGltf.scene;
    normalizeModel(wheelRoot, 4.1);
    wheelRoot.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        const oldMat = obj.material;
        obj.material = new THREE.MeshStandardMaterial({
          map: oldMat.map || this.woodShelfTex,
          normalMap: null,
          color: 0xffffff,
          emissiveMap: oldMat.map || null,
          emissive: new THREE.Color(0xffffff),
          emissiveIntensity: 0.42,
          roughness: 0.55,
          metalness: 0.14,
          envMapIntensity: 2.2,
          side: THREE.DoubleSide,
        });
        obj.castShadow = true;
        obj.receiveShadow = false;
      }
    });
    this.templates.wheel = wheelRoot;

    this.skullBadgeTex = createSkullBadgeTexture();
    this.bottleMaterials = {};
    for (const [kind, tint] of Object.entries(BOTTLE_TINTS)) {
      const mat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        emissive: new THREE.Color(tint.emissive),
        emissiveIntensity: kind === 'danger' ? 0.55 : 0.22,
        roughness: 0.08,
        metalness: kind === 'gold' || kind === 'armored' ? 0.45 : 0.05,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        envMapIntensity: 2.0,
        transparent: tint.opacity < 1,
        opacity: tint.opacity,
      });
      const liqColor = new THREE.Color(tint.color);
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uLiqColor = { value: liqColor };
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float aBottleY;\nvarying float vBottleY;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBottleY = aBottleY;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec3 uLiqColor;\nvarying float vBottleY;')
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            if (vBottleY > 0.62) {
              diffuseColor.rgb = vec3(0.92, 0.96, 1.0);
              diffuseColor.a = 0.65;
            } else if (vBottleY > 0.59) {
              diffuseColor.rgb = vec3(1.0, 1.0, 1.0);
              diffuseColor.a = 0.95;
            } else {
              float depthShade = mix(0.65, 1.05, vBottleY / 0.59);
              diffuseColor.rgb = uLiqColor * depthShade;
            }`
          )
          .replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
            if (vBottleY > 0.62) {
              totalEmissiveRadiance *= 0.12;
            }`
          );
      };
      this.bottleMaterials[kind] = mat;
    }

    const bottleRoot = bottleGltf.scene;
    normalizeModel(bottleRoot, 0.78);
    bottleRoot.updateMatrixWorld(true);
    const rootInv = new THREE.Matrix4().copy(bottleRoot.matrixWorld).invert();
    const tmpV = new THREE.Vector3();
    bottleRoot.traverse((obj) => {
      if (obj.isMesh && obj.geometry && obj.geometry.attributes.position) {
        const pos = obj.geometry.attributes.position;
        const toRoot = new THREE.Matrix4().multiplyMatrices(rootInv, obj.matrixWorld);
        const yArr = new Float32Array(pos.count);
        for (let i = 0; i < pos.count; i++) {
          tmpV.fromBufferAttribute(pos, i).applyMatrix4(toRoot);
          yArr[i] = THREE.MathUtils.clamp(tmpV.y / 0.78, 0, 1);
        }
        obj.geometry.setAttribute('aBottleY', new THREE.BufferAttribute(yArr, 1));
      }
    });
    this.templates.bottle = bottleRoot;

    this.rebuildRound();
  }

  rebuildRound() {
    while (this.roundGroup.children.length > 0) {
      this.roundGroup.remove(this.roundGroup.children.pop());
    }
    this.targetMeshes.clear();
    this.wheelGroup = null;
    this.railGroup = null;
    this.shards = [];

    const lvl = this.engine.currentLevel;

    // Shelf / Rail props
    if (lvl.mode === 'shelves') {
      const shelfMat = new THREE.MeshStandardMaterial({
        map: this.woodShelfTex,
        roughness: 0.68,
        metalness: 0.06,
      });
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.16, 0.75), shelfMat);
      shelf.position.set(0, 1.37, -8.5);
      shelf.castShadow = true;
      shelf.receiveShadow = true;
      const crateL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.3, 0.8), shelfMat);
      crateL.position.set(-2.0, 0.65, -8.5);
      crateL.castShadow = true;
      crateL.receiveShadow = true;
      const crateR = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.3, 0.8), shelfMat);
      crateR.position.set(2.0, 0.65, -8.5);
      crateR.castShadow = true;
      crateR.receiveShadow = true;
      this.roundGroup.add(shelf, crateL, crateR);
    } else if (lvl.mode === 'rails' || lvl.mode === 'master') {
      this.railGroup = new THREE.Group();
      const railMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.72, roughness: 0.32 });
      const bracketMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.4 });
      const addOverheadTrack = (ty, tz) => {
        const track = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.11, 0.16), railMat);
        track.position.set(0, ty, tz);
        this.railGroup.add(track);
        // Vertical hanger struts up to ceiling rafters
        [-2.8, 2.8].forEach((sx) => {
          const h = Math.max(0.4, 4.9 - ty);
          const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, h, 0.08), bracketMat);
          strut.position.set(sx, ty + h / 2, tz);
          this.railGroup.add(strut);
        });
      };
      if (lvl.mode === 'master') {
        addOverheadTrack(2.25, -7.2);
      } else {
        addOverheadTrack(2.65, -8.2);
        addOverheadTrack(3.55, -10.5);
      }
      this.roundGroup.add(this.railGroup);
    }

    if (lvl.wheel && this.templates.wheel) {
      const wg = this.templates.wheel.clone(true);
      wg.position.set(lvl.wheel.x, 0, lvl.wheel.z);
      this.roundGroup.add(wg);
      this.wheelGroup = wg;
    }

    // Spawn target bottles from bottle.glb with 2-tone liquid + danger skull badge
    for (const t of this.engine.targets) {
      if (!this.templates.bottle) continue;
      const bWrap = new THREE.Group();
      const bMesh = this.templates.bottle.clone(true);
      if (t.motion === 'wheel') {
        bMesh.scale.setScalar(0.78);
        // Steel collar bracket clamping bottle base onto the outer rim
        const clamp = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.11, 0.12, 12),
          new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.75, roughness: 0.35 })
        );
        clamp.position.set(0, 0.06, 0);
        bWrap.add(clamp);
      } else if (t.motion === 'rail') {
        const trackY = t.trackY || (t.y + 1.25);
        const bottleTopY = 0.74;
        const ropeLen = Math.max(0.25, trackY - t.y - bottleTopY);
        const metalMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.78, roughness: 0.35 });
        const ropeMat = new THREE.MeshStandardMaterial({ color: 0xc29b61, roughness: 0.9, metalness: 0.05 });

        // Neck clamp ring
        const neckClamp = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.09, 10), metalMat);
        neckClamp.position.set(0, bottleTopY, 0);
        // Taut hanging rope up to overhead trolley
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, ropeLen, 8), ropeMat);
        rope.position.set(0, bottleTopY + ropeLen / 2, 0);
        // Overhead sliding trolley carriage
        const trolley = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.2), metalMat);
        trolley.position.set(0, trackY - t.y, 0);
        bWrap.add(neckClamp, rope, trolley);
      }
      const bMat = this.bottleMaterials[t.kind] || this.bottleMaterials.green;
      bMesh.traverse((obj) => {
        if (obj.isMesh) {
          obj.material = bMat;
          obj.userData.targetId = t.id;
        }
      });

      if (t.kind === 'danger' && this.skullBadgeTex) {
        const badgeMat = new THREE.SpriteMaterial({
          map: this.skullBadgeTex,
          transparent: true,
          depthTest: true,
        });
        const badge = new THREE.Sprite(badgeMat);
        const s = t.motion === 'wheel' ? 0.22 : 0.28;
        badge.scale.set(s, s, 1);
        badge.position.set(0, t.motion === 'wheel' ? 0.22 : 0.28, 0.14);
        badge.userData.targetId = t.id;
        bWrap.add(badge);
      }

      // Invisible capsule hit cylinder for responsive aiming on mobile
      const hitGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.82, 8);
      hitGeo.translate(0, 0.41, 0);
      const hitMesh = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
      hitMesh.userData.targetId = t.id;

      bWrap.add(bMesh, hitMesh);
      bWrap.position.set(t.x, t.y, t.z);
      this.roundGroup.add(bWrap);
      this.targetMeshes.set(t.id, bWrap);
    }
  }

  fireFromCrosshair() {
    if (this.engine.status !== 'playing' || this.engine.reloadTimer > 0 || this.engine.magAmmo <= 0) {
      return;
    }

    // Raycast directly from center crosshair (0, 0)
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const activeMeshes = [...this.targetMeshes.values()];
    const hits = this.raycaster.intersectObjects(activeMeshes, true);
    let hitId = null;
    if (hits.length > 0 && typeof hits[0].object.userData.targetId === 'number') {
      hitId = hits[0].object.userData.targetId;
    }

    const res = this.engine.fireShot(hitId);
    if (!res.fired) return;

    this.recoil = 1;
    this.muzzleLight.intensity = 6;
    this.hooks.audio.playShot();

    if (res.result === 'shatter' && res.target) {
      const mesh = this.targetMeshes.get(res.target.id);
      if (mesh) {
        this.roundGroup.remove(mesh);
        this.targetMeshes.delete(res.target.id);
      }
      this._spawnGlassShards(res.target.x, res.target.y + 0.4, res.target.z, res.target.kind);
      this.hooks.audio.playGlassShatter();
    } else if (res.result === 'armor_hit') {
      this.hooks.audio.playArmorClink();
    } else if (res.result === 'danger' && res.target) {
      const mesh = this.targetMeshes.get(res.target.id);
      if (mesh) {
        this.roundGroup.remove(mesh);
        this.targetMeshes.delete(res.target.id);
      }
      this._spawnGlassShards(res.target.x, res.target.y + 0.4, res.target.z, 'danger');
      this.hooks.audio.playGlassShatter();
    }

    if (this.engine.reloadTimer > 0) {
      this.hooks.audio.playReload();
    }

    this.hooks.onHudUpdate();
    this.hooks.onShotFeedback?.(res);

    if (res.won) {
      this.hooks.audio.playWin();
      this.hooks.onWin();
    } else if (res.lost) {
      this.hooks.audio.playLose();
      this.hooks.onLose();
    }
  }

  _spawnGlassShards(x, y, z, kind) {
    const tint = BOTTLE_TINTS[kind] || BOTTLE_TINTS.green;
    const shardGeo = new THREE.TetrahedronGeometry(0.085);
    const shardMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      emissive: tint.emissive,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.9,
      roughness: 0.08,
    });
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(shardGeo, shardMat);
      m.position.set(x, y, z);
      this.scene.add(m);
      this.shards.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 4.5,
        vy: 1.6 + Math.random() * 3.6,
        vz: (Math.random() - 0.5) * 4.5,
        vrot: (Math.random() - 0.5) * 16,
        life: 0.8,
      });
    }

    // Liquid splash droplets
    const dropGeo = new THREE.SphereGeometry(0.055, 8, 8);
    const dropMat = new THREE.MeshPhysicalMaterial({
      color: tint.color,
      emissive: tint.emissive,
      emissiveIntensity: 0.5,
      transparent: true,
      opacity: 0.92,
      roughness: 0.1,
    });
    for (let j = 0; j < 20; j++) {
      const d = new THREE.Mesh(dropGeo, dropMat);
      d.position.set(x, y, z);
      this.scene.add(d);
      this.shards.push({
        mesh: d,
        vx: (Math.random() - 0.5) * 5.2,
        vy: 1.8 + Math.random() * 4.2,
        vz: (Math.random() - 0.5) * 5.2,
        vrot: 0,
        life: 0.65,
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

      if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 8) {
        this.isDragging = true;
      }
      const sens = 0.0028;
      this.yaw = Math.max(-0.42, Math.min(0.42, this.yaw - dx * sens));
      this.pitch = Math.max(-0.18, Math.min(0.28, this.pitch - dy * sens));
    });

    const onUp = (e) => {
      if (e.pointerId !== this.activePointerId) return;
      const wasDrag = this.isDragging;
      this.activePointerId = null;
      this.lastPos = null;
      this.isDragging = false;
      if (!wasDrag) {
        this.fireFromCrosshair();
      }
    };

    dom.addEventListener('pointerup', onUp);
    dom.addEventListener('pointercancel', onUp);
    window.addEventListener('blur', () => {
      this.activePointerId = null;
      this.isDragging = false;
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === ' ') this.fireFromCrosshair();
      if (e.key === 'r' || e.key === 'R') {
        if (this.engine.manualReload()) {
          this.hooks.audio.playReload();
          this.hooks.onHudUpdate();
        }
      }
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
    const prevLaser = this.engine.laserTimer > 0;
    const prevSlow = this.engine.slowMoTimer > 0;
    const { reloaded } = this.engine.step(dt);
    if (reloaded || prevLaser !== (this.engine.laserTimer > 0) || prevSlow !== (this.engine.slowMoTimer > 0)) {
      this.hooks.onHudUpdate();
    } else if (this.engine.laserTimer > 0 || this.engine.slowMoTimer > 0) {
      this._hudTick += dt;
      if (this._hudTick >= 0.25) {
        this._hudTick = 0;
        this.hooks.onHudUpdate();
      }
    }

    // Update camera aim
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;

    // Gun recoil & reload dip
    this.recoil = Math.max(0, this.recoil - dt * 6);
    this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - dt * 45);
    const reloadDip = this.engine.reloadTimer > 0 ? Math.sin((this.engine.reloadTimer / 0.8) * Math.PI) * 0.14 : 0;
    this.gunRig.position.set(0.11, -0.27 - reloadDip, -0.56 + this.recoil * 0.07);
    this.gunRig.rotation.x = this.recoil * 0.16 - reloadDip * 1.4;

    // Update target bottle positions
    for (const t of this.engine.targets) {
      if (t.destroyed) continue;
      const mesh = this.targetMeshes.get(t.id);
      if (mesh) {
        mesh.position.set(t.x, t.y, t.z);
        if (t.motion === 'wheel') {
          mesh.rotation.z = t.baseAngle + this.engine.wheelSpinAngle - Math.PI / 2;
        } else if (t.motion === 'rail') {
          mesh.rotation.z = Math.sin(performance.now() * 0.004 + t.id) * 0.04 * Math.sign(t.speed || 1);
        }
      }
    }

    // Auto-hide empty front rail once all hanging rail bottles are broken
    if (this.railGroup) {
      this.railGroup.visible = this.engine.targets.some((t) => t.motion === 'rail' && !t.destroyed);
    }

    // Tactical Laser Sight projection
    if (this.engine.laserTimer > 0 && this.engine.status === 'playing') {
      this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
      const hits = this.raycaster.intersectObjects([...this.targetMeshes.values()], true);
      let endPt;
      let colorHex = 0x22c55e;
      if (hits.length > 0 && typeof hits[0].object.userData.targetId === 'number') {
        endPt = hits[0].point.clone();
        const t = this.engine.targets.find((item) => item.id === hits[0].object.userData.targetId);
        colorHex = t && t.kind === 'danger' ? 0xef4444 : 0x22c55e;
      } else {
        endPt = this.raycaster.ray.origin
          .clone()
          .add(this.raycaster.ray.direction.clone().multiplyScalar(11.5));
        colorHex = 0x22c55e;
      }
      const startPt = this.gunRig.localToWorld(
        (this.muzzleLocalPos || new THREE.Vector3(0, 0.12, -0.18)).clone()
      );
      this.laserBeamMat.color.setHex(colorHex);
      this.laserDotMat.color.setHex(colorHex);
      this.laserBeam.position.copy(startPt);
      this.laserBeam.lookAt(endPt);
      this.laserBeam.scale.set(1, 1, Math.max(0.1, startPt.distanceTo(endPt)));
      this.laserBeam.visible = true;

      this.laserDot.position.copy(endPt);
      const pulse = 0.9 + Math.sin(performance.now() * 0.02) * 0.25;
      this.laserDot.scale.setScalar(pulse);
      this.laserDot.visible = true;
    } else {
      this.laserBeam.visible = false;
      this.laserDot.visible = false;
    }

    // Update flying glass shards
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.vy -= 12 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      s.mesh.rotation.x += s.vrot * dt;
      s.mesh.rotation.y += s.vrot * dt;
      s.life -= dt;
      s.mesh.scale.setScalar(Math.max(0.01, s.life * 1.3));
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        this.shards.splice(i, 1);
      }
    }
  }
}
