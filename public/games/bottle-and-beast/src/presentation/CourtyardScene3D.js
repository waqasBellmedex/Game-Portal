import * as THREE from '/vendor/three-0.159/three.module.min.js';
import { GLTFLoader } from '/vendor/three-0.159/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '/vendor/three-0.159/libs/meshopt_decoder.module.js';

function createCobblestoneTexture(repeatX = 6, repeatY = 8) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Deep mossy mortar base
  ctx.fillStyle = '#171f28';
  ctx.fillRect(0, 0, 512, 512);

  const rows = 8;
  const cols = 6;
  const cellH = 512 / rows;
  const cellW = 512 / cols;

  for (let r = 0; r < rows; r++) {
    const offsetX = r % 2 === 0 ? 0 : cellW * 0.5;
    for (let col = -1; col <= cols; col++) {
      const shade = 48 + Math.floor(Math.random() * 24);
      const blueTint = 10 + Math.floor(Math.random() * 12);
      ctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + blueTint})`;
      const x = col * cellW + offsetX + 4;
      const y = r * cellH + 4;
      ctx.beginPath();
      ctx.roundRect(x, y, cellW - 8, cellH - 8, 9);
      ctx.fill();

      // Subtle moonlit edge highlight
      ctx.strokeStyle = 'rgba(186, 210, 240, 0.14)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 2, y + 2, cellW - 12, cellH - 14);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

function createStoneTexture(baseHex = '#3c4654') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 6; r++) {
    ctx.fillStyle = r % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, r * 42, 256, 40);
    ctx.fillStyle = 'rgba(10,14,20,0.55)';
    ctx.fillRect(0, r * 42 + 40, 256, 3);
    const shift = r % 2 === 0 ? 0 : 42;
    for (let x = shift; x < 256; x += 84) {
      ctx.fillRect(x, r * 42, 3, 42);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createMoonEnv(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0c1626);
  const pGeo = new THREE.PlaneGeometry(12, 12);
  const moonPanel = new THREE.Mesh(pGeo, new THREE.MeshBasicMaterial({ color: 0xcfe2ff, side: THREE.DoubleSide }));
  moonPanel.position.set(4, 7, -4);
  moonPanel.lookAt(0, 0, 0);
  const warmPanel = new THREE.Mesh(pGeo, new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide }));
  warmPanel.position.set(-6, 3, 2);
  warmPanel.lookAt(0, 0, 0);
  const emeraldPanel = new THREE.Mesh(pGeo, new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide }));
  emeraldPanel.position.set(0, 1, 5);
  emeraldPanel.lookAt(0, 0, 0);
  envScene.add(moonPanel, warmPanel, emeraldPanel);
  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

function createGlowSpriteTexture(innerRgba, outerRgba) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  g.addColorStop(0, innerRgba);
  g.addColorStop(0.45, outerRgba);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFlamePlumeTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);

  // Soft outer red-orange roaring flame wisps
  const outer = ctx.createRadialGradient(64, 70, 6, 64, 64, 58);
  outer.addColorStop(0, 'rgba(255, 250, 200, 0.95)');
  outer.addColorStop(0.28, 'rgba(255, 165, 38, 0.88)');
  outer.addColorStop(0.58, 'rgba(234, 60, 18, 0.56)');
  outer.addColorStop(0.84, 'rgba(130, 18, 10, 0.16)');
  outer.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = outer;
  ctx.fillRect(0, 0, 128, 128);

  // Irregular organic flame tongues around rim
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const fx = 64 + Math.cos(a) * 20;
    const fy = 62 + Math.sin(a) * 20;
    const fg = ctx.createRadialGradient(fx, fy, 2, fx, fy, 28);
    fg.addColorStop(0, 'rgba(255, 210, 90, 0.6)');
    fg.addColorStop(0.55, 'rgba(249, 100, 22, 0.32)');
    fg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = fg;
    ctx.fillRect(0, 0, 128, 128);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function normalizeModel(root, targetHeight) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
  const scale = targetHeight / maxDim;
  root.scale.multiplyScalar(scale);
  root.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(root);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);
  root.position.x -= scaledCenter.x;
  root.position.z -= scaledCenter.z;
  root.position.y -= scaledBox.min.y;
  root.updateMatrixWorld(true);
  return root;
}

function createWoodPlankTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#3e2d21';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#4d3728' : '#35261c';
    ctx.fillRect(i * 32, 0, 30, 256);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(i * 32 + 30, 0, 2, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function enableShadows(root) {
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (obj.material) {
        obj.material.side = THREE.DoubleSide;
      }
    }
  });
}

/**
 * Moonlit Eastern temple courtyard 3D scene powered by all 12 real optimized .glb models.
 */
export class CourtyardScene3D {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.24;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x162640);
    this.scene.fog = new THREE.FogExp2(0x162640, 0.024);
    this.scene.environment = createMoonEnv(this.renderer);

    this.camera = new THREE.PerspectiveCamera(72, 9 / 16, 0.1, 80);
    this.baseCamPos = new THREE.Vector3(0, 2.25, 2.85);
    this.baseLookAt = new THREE.Vector3(0, 1.75, -9.2);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.baseLookAt);
    this.scene.add(this.camera);

    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2(0, 0);

    this.templates = {};
    this.bottleMeshes = new Map();
    this.thrownMeshes = new Map();
    this.particlePool = [];
    this.ringPool = [];
    this.shellPool = [];
    this.tracers = [];

    // Shared thin jagged glass shard geometry (flat triangular sliver for realistic shatter!)
    const shardGeo = new THREE.BufferGeometry();
    shardGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array([
          // Front face
          0, 0.13, 0.01,   -0.065, -0.055, 0.01,   0.07, -0.02, 0.01,
          // Back face
          0, 0.13, -0.01,   0.07, -0.02, -0.01,  -0.065, -0.055, -0.01,
        ]),
        3
      )
    );
    shardGeo.computeVertexNormals();
    this.glassShardGeo = shardGeo;
    this.dropletGeo = new THREE.SphereGeometry(0.028, 6, 6);
    this.shockRingGeo = new THREE.RingGeometry(0.08, 0.16, 20);

    this.camShake = 0;
    this.gunRecoil = 0;
    this.gunReloadBlend = 0;
    this.gunRaiseTimer = 0;
    this.gunRaiseBlend = 0;
    this.gunAimTarget = new THREE.Vector3(0, 1.6, -7);
    this.muzzleFlashTimer = 0;

    this._setupLightingAndSky();
    this._setupCourtyardGround();
    this._setupGunRig();
    this._setupActors();
    this.resize();
  }

  _setupLightingAndSky() {
    const hemi = new THREE.HemisphereLight(0xa3c8ff, 0x334155, 1.25);
    this.scene.add(hemi);

    const moonKey = new THREE.DirectionalLight(0xe0ecff, 1.85);
    moonKey.position.set(5, 12, 6);
    moonKey.castShadow = true;
    moonKey.shadow.mapSize.set(1024, 1024);
    moonKey.shadow.camera.near = 2;
    moonKey.shadow.camera.far = 34;
    moonKey.shadow.camera.left = -8;
    moonKey.shadow.camera.right = 8;
    moonKey.shadow.camera.top = 10;
    moonKey.shadow.camera.bottom = -4;
    moonKey.shadow.bias = -0.0005;
    this.scene.add(moonKey);

    // Subtle cool front fill so foreground tires, cones, and pistol slide read crisply
    const frontFill = new THREE.DirectionalLight(0x93c5fd, 0.65);
    frontFill.position.set(-2, 3, 7);
    this.scene.add(frontFill);

    // Warm amber pools matching streetlamps
    this.lampLightL = new THREE.PointLight(0xf59e0b, 20, 16, 1.4);
    this.lampLightL.position.set(-2.65, 3.6, -7.2);
    this.lampLightR = new THREE.PointLight(0xf59e0b, 20, 16, 1.4);
    this.lampLightR.position.set(2.65, 3.6, -7.2);
    this.scene.add(this.lampLightL, this.lampLightR);

    // Fiery Demon Arch glow
    this.demonLight = new THREE.PointLight(0xff6b1a, 24, 15, 1.5);
    this.demonLight.position.set(0, 2.3, -9.8);
    this.scene.add(this.demonLight);

    // Oni blue-purple aura light
    this.oniLight = new THREE.PointLight(0x818cf8, 0, 10, 1.5);
    this.scene.add(this.oniLight);

    // Glowing moon disc in upper-right night sky
    const moonDisc = new THREE.Mesh(
      new THREE.CircleGeometry(2.6, 32),
      new THREE.MeshBasicMaterial({ color: 0xe2eeff, fog: false })
    );
    moonDisc.position.set(4.5, 9.5, -24);
    this.scene.add(moonDisc);

    const moonHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowSpriteTexture('rgba(200,224,255,0.6)', 'rgba(110,150,235,0.18)'),
        transparent: true,
        depthWrite: false,
        fog: false,
      })
    );
    moonHalo.position.set(4.5, 9.5, -24.2);
    moonHalo.scale.set(14, 14, 1);
    this.scene.add(moonHalo);

    this.emeraldGlowTex = createGlowSpriteTexture('rgba(74,222,128,0.85)', 'rgba(16,185,129,0.22)');
    this.cursedGlowTex = createGlowSpriteTexture('rgba(251,113,133,0.95)', 'rgba(190,18,60,0.34)');
    this.oniGlowTex = createGlowSpriteTexture('rgba(167,139,250,0.9)', 'rgba(99,102,241,0.22)');
    this.orangeGlowTex = createGlowSpriteTexture('rgba(255,215,120,0.95)', 'rgba(249,115,22,0.28)');
    this.redLaserGlowTex = createGlowSpriteTexture('rgba(255,220,220,1.0)', 'rgba(239,68,68,0.6)');
    this.flamePlumeTex = createFlamePlumeTexture();
  }

  _setupCourtyardGround() {
    const cobbleTex = createCobblestoneTexture(7, 9);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 30),
      new THREE.MeshStandardMaterial({ map: cobbleTex, roughness: 0.78, metalness: 0.08 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -9);
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Subtle stone steps leading to the Demon Arch
    const stoneTex = createStoneTexture('#364150');
    const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.85, metalness: 0.05 });
    for (let i = 0; i < 3; i++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(5.6 - i * 0.35, 0.16, 0.7), stoneMat);
      step.position.set(0, 0.08 + i * 0.16, -9.2 - i * 0.55);
      step.receiveShadow = true;
      step.castShadow = true;
      this.scene.add(step);
    }

    // Wide-open courtyard pillars pushed outward & lower so Dragon, Saw & bottles are NEVER hidden!
    const pillarPositions = [
      { x: -2.55, z: -6.3, h: 1.62 },
      { x: 2.55, z: -6.3, h: 1.62 },
      { x: -2.35, z: -5.0, h: 1.28 },
      { x: 2.35, z: -5.0, h: 1.28 },
    ];
    for (const p of pillarPositions) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.58, p.h - 0.12, 0.58), stoneMat);
      col.position.set(p.x, (p.h - 0.12) * 0.5, p.z);
      col.castShadow = true;
      col.receiveShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.12, 0.72), stoneMat);
      cap.position.set(p.x, p.h - 0.06, p.z);
      cap.castShadow = true;
      cap.receiveShadow = true;
      this.scene.add(col, cap);
    }

    // Side low stone walls widened outward so arena feels open and clear
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.8, 13), stoneMat);
      wall.position.set(side * 5.2, 0.9, -7.2);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.scene.add(wall);
    }
  }

  _setupGunRig() {
    this.gunRig = new THREE.Group();
    this.gunRig.position.set(0.095, -0.25, -0.62);
    this.camera.add(this.gunRig);

    this.muzzleFlash = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.orangeGlowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    this.muzzleFlash.visible = false;
    this.muzzleFlash.scale.set(0.32, 0.32, 1);
    this.gunRig.add(this.muzzleFlash);

    this.muzzleLight = new THREE.PointLight(0xfbbf24, 0, 5);
    this.gunRig.add(this.muzzleLight);
    this.muzzleLocalPos = new THREE.Vector3(-0.02, 0.14, -0.34);
  }

  _setupActors() {
    this.envGroup = new THREE.Group();
    this.bottlesGroup = new THREE.Group();
    this.thrownGroup = new THREE.Group();
    this.scene.add(this.envGroup, this.bottlesGroup, this.thrownGroup);

    // Incoming destructible Saw actor group (flies straight toward player; no rolling rail!)
    this.sawGroup = new THREE.Group();
    this.sawGroup.visible = false;
    this.sawSpinNode = new THREE.Group();
    this.sawGroup.add(this.sawSpinNode);
    this.sawRing = new THREE.Mesh(
      new THREE.RingGeometry(0.76, 0.82, 28),
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    this.sawGroup.add(this.sawRing);
    this.sawHitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.92, 14, 14),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.sawGroup.add(this.sawHitMesh);
    this.scene.add(this.sawGroup);

    // Oni Head actor group
    this.oniGroup = new THREE.Group();
    this.oniGroup.visible = false;
    this.oniAura = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.oniGlowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    this.oniAura.scale.set(3.2, 3.2, 1);
    this.oniGroup.add(this.oniAura);
    this.oniTelegraphRing = new THREE.Mesh(
      new THREE.RingGeometry(0.88, 1.0, 32),
      new THREE.MeshBasicMaterial({ color: 0xff6b1a, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    this.oniTelegraphRing.position.z = 0.55;
    this.oniGroup.add(this.oniTelegraphRing);
    this.oniHitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 14, 14),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.oniGroup.add(this.oniHitMesh);

    // Dual crimson eye flare sprites + surging red eye laser beams (world-space so they stretch straight to camera!)
    this.oniEyeGlowL = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.redLaserGlowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    this.oniEyeGlowR = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.redLaserGlowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    this.oniEyeGlowL.position.set(-0.22, -0.02, 0.56);
    this.oniEyeGlowR.position.set(0.22, -0.02, 0.56);
    this.oniEyeGlowL.scale.set(0.32, 0.32, 1);
    this.oniEyeGlowR.scale.set(0.32, 0.32, 1);
    this.oniEyeGlowL.visible = false;
    this.oniEyeGlowR.visible = false;
    this.oniGroup.add(this.oniEyeGlowL, this.oniEyeGlowR);

    this.oniLasers = [0, 1].map(() => {
      const grp = new THREE.Group();
      const outerGeo = new THREE.CylinderGeometry(0.068, 0.068, 1, 8, 1, true);
      outerGeo.rotateX(Math.PI / 2);
      const innerGeo = new THREE.CylinderGeometry(0.026, 0.026, 1, 6, 1, true);
      innerGeo.rotateX(Math.PI / 2);
      const outer = new THREE.Mesh(
        outerGeo,
        new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      const inner = new THREE.Mesh(
        innerGeo,
        new THREE.MeshBasicMaterial({ color: 0xfff1f2, transparent: true, opacity: 0.96, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      grp.add(outer, inner);
      grp.visible = false;
      this.scene.add(grp);
      return grp;
    });

    this.scene.add(this.oniGroup);

    // Dragon Turtle actor group (center lane + NATURAL multi-layered surging fire plume!)
    this.turtleGroup = new THREE.Group();
    this.turtleGroup.visible = false;
    this.turtleFaceHit = new THREE.Mesh(
      new THREE.SphereGeometry(0.54, 12, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.turtleFaceHit.position.set(0, 0.78, 0.76);
    this.turtleShellHit = new THREE.Mesh(
      new THREE.SphereGeometry(0.96, 12, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.turtleShellHit.position.set(0, 0.66, -0.05);

    this.turtleMouthGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.flamePlumeTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    this.turtleMouthGlow.position.set(0, 0.94, 0.92);
    this.turtleMouthGlow.scale.set(0.85, 0.85, 1);
    this.turtleMouthGlow.visible = false;

    this.turtleFireLight = new THREE.PointLight(0xff6b1a, 0, 12);
    this.turtleFireLight.position.set(0, 1.0, 1.6);

    // Natural layered roaring flame sprites streaming along +Z toward camera (no polygon cone edges!)
    this.flamePlumes = [];
    for (let i = 0; i < 14; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.flamePlumeTex,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      sp.visible = false;
      this.scene.add(sp);
      this.flamePlumes.push(sp);
    }

    this.turtleGroup.add(this.turtleFaceHit, this.turtleShellHit, this.turtleMouthGlow, this.turtleFireLight);
    this.scene.add(this.turtleGroup);
  }

  /**
   * Loads all 12 real optimized .glb models with MeshoptDecoder and reports progress (0..1).
   */
  async loadAssets(onProgress = () => {}) {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    const manifest = [
      ['demon_arch', './assets/models/demon_arch.glb'],
      ['temple_gate', './assets/models/temple_gate.glb'],
      ['oni_head', './assets/models/oni_head.glb'],
      ['dragon_turtle', './assets/models/dragon_turtle.glb'],
      ['circular_saw', './assets/models/circular_saw.glb'],
      ['pistol', './assets/models/pistol.glb'],
      ['bottle', './assets/models/bottle.glb'],
      ['streetlamp', './assets/models/streetlamp_sign.glb'],
      ['tire_cones', './assets/models/tire_barrier_cones.glb'],
      ['pine', './assets/models/pine_cluster.glb'],
      ['cliff', './assets/models/cliff_wall.glb'],
    ];

    let loaded = 0;
    await Promise.all(
      manifest.map(([key, url]) =>
        new Promise((resolve, reject) => {
          loader.load(
            url,
            (gltf) => {
              this.templates[key] = gltf.scene;
              loaded += 1;
              onProgress(loaded / manifest.length, key);
              resolve();
            },
            undefined,
            (err) => reject(new Error(`Failed to load ${url}: ${err?.message || err}`))
          );
        })
      )
    );

    this._assembleEnvironment();
  }

  _assembleEnvironment() {
    // 1. Spiked Demon Archway (center focal portal)
    const arch = normalizeModel(this.templates.demon_arch.clone(true), 5.6);
    enableShadows(arch);
    arch.position.set(0, 0.34, -10.4);
    this.envGroup.add(arch);

    // 2. Ornate Eastern Temple Gate behind the Demon Arch
    const gate = normalizeModel(this.templates.temple_gate.clone(true), 8.2);
    enableShadows(gate);
    gate.position.set(0, 0.3, -14.8);
    this.envGroup.add(gate);

    // 3. Pine clusters framing horizon
    for (const cfg of [
      { x: -4.2, z: -12.6, h: 7.4, ry: 0.4 },
      { x: 4.3, z: -12.8, h: 7.6, ry: -0.7 },
      { x: -5.4, z: -8.6, h: 6.4, ry: 1.1 },
      { x: 5.4, z: -8.8, h: 6.2, ry: -1.4 },
    ]) {
      const pine = normalizeModel(this.templates.pine.clone(true), cfg.h);
      enableShadows(pine);
      pine.position.set(cfg.x, 0, cfg.z);
      pine.rotation.y = cfg.ry;
      this.envGroup.add(pine);
    }

    // 4. Cliff rock backdrops far left/right (lowered slightly to seal desktop horizon gap)
    for (const cfg of [
      { x: -8.2, z: -16.8, h: 9.2, ry: 0.8 },
      { x: 8.2, z: -16.8, h: 9.2, ry: -0.8 },
    ]) {
      const cliff = normalizeModel(this.templates.cliff.clone(true), cfg.h);
      enableShadows(cliff);
      cliff.position.set(cfg.x, -0.75, cfg.z);
      cliff.rotation.y = cfg.ry;
      this.envGroup.add(cliff);
    }

    // 5. Sleek streetlamps visibly framing courtyard left & right with amber bulb halos
    for (const side of [-1, 1]) {
      const lamp = normalizeModel(this.templates.streetlamp.clone(true), 4.65);
      enableShadows(lamp);
      lamp.position.set(side * 2.9, 0, -7.8);
      lamp.rotation.y = side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      this.envGroup.add(lamp);

      const bulb = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: this.orangeGlowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      bulb.position.set(side * 2.58, 3.85, -7.7);
      bulb.scale.set(1.7, 1.7, 1);
      this.envGroup.add(bulb);
    }

    this.mountTopY = new Map([
      ['pillar_far_l', 1.62],
      ['pillar_far_r', 1.62],
      ['pillar_near_l', 1.28],
      ['pillar_near_r', 1.28],
      ['fence_l', 1.56],
      ['fence_r', 1.56],
      ['ground_l', 0.0],
      ['ground_r', 0.0],
    ]);

    // 6. Tire stacks + orange traffic cones matching widened bottleSlots tire_l & tire_r
    for (const cfg of [
      { x: -1.85, z: -7.25, ry: 0.3, mount: 'tire_l' },
      { x: 1.85, z: -7.25, ry: -0.4, mount: 'tire_r' },
    ]) {
      const tires = normalizeModel(this.templates.tire_cones.clone(true), 1.35);
      enableShadows(tires);
      tires.position.set(cfg.x, 0, cfg.z);
      tires.rotation.y = cfg.ry;
      tires.updateMatrixWorld(true);
      const tBox = new THREE.Box3().setFromObject(tires);
      this.mountTopY.set(cfg.mount, Math.max(0.45, tBox.max.y - 0.02));
      this.envGroup.add(tires);
    }

    // 7. Procedural weathered wooden picket fences flanking courtyard (zero external 404 texture!)
    const woodMat = new THREE.MeshStandardMaterial({ map: createWoodPlankTexture(), roughness: 0.86, metalness: 0.05 });
    for (const side of [-1, 1]) {
      const fenceGroup = new THREE.Group();
      const railTop = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.1, 0.12), woodMat);
      railTop.position.set(0, 1.51, 0);
      const railMid = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.1, 0.1), woodMat);
      railMid.position.set(0, 0.78, 0);
      fenceGroup.add(railTop, railMid);
      for (let i = -3; i <= 3; i++) {
        const picket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.5, 0.06), woodMat);
        picket.position.set(i * 0.24, 0.75, 0);
        picket.castShadow = true;
        picket.receiveShadow = true;
        fenceGroup.add(picket);
      }
      railTop.castShadow = true;
      railTop.receiveShadow = true;
      fenceGroup.position.set(side * 2.15, 0, -8.1);
      this.envGroup.add(fenceGroup);
    }

    // 8. Pistol rig (compact low-ready stance; snaps up toward target when firing!)
    const pistol = normalizeModel(this.templates.pistol.clone(true), 0.28);
    enableShadows(pistol);
    pistol.rotation.y = Math.PI / 2 + 0.06;
    pistol.rotation.z = 0.04;
    this.gunRig.add(pistol);
    this.muzzleLocalPos.set(-0.02, 0.09, -0.26);
    this.muzzleFlash.position.copy(this.muzzleLocalPos);
    this.muzzleLight.position.copy(this.muzzleLocalPos);

    // 9. Incoming Circular Saw visual inside sawSpinNode (bigger & clearer when flying toward player)
    const saw = normalizeModel(this.templates.circular_saw.clone(true), 1.65);
    enableShadows(saw);
    saw.position.y -= 0.78;
    saw.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        obj.material = obj.material.clone();
        obj.material.emissive = new THREE.Color(0x000000);
        obj.material.emissiveIntensity = 0;
      }
    });
    this.sawModel = saw;
    this.sawSpinNode.add(saw);

    // 10. Oni Head visual
    const oni = normalizeModel(this.templates.oni_head.clone(true), 2.15);
    enableShadows(oni);
    oni.position.y -= 1.05;
    oni.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        obj.material = obj.material.clone();
        obj.material.emissive = new THREE.Color(0x1d1b4b);
        obj.material.emissiveIntensity = 0.35;
      }
    });
    this.oniModel = oni;
    this.oniGroup.add(oni);

    // 11. Dragon Turtle visual (scaled bolder for open center lane)
    const turtle = normalizeModel(this.templates.dragon_turtle.clone(true), 1.65);
    enableShadows(turtle);
    turtle.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        obj.material = obj.material.clone();
        obj.material.emissive = new THREE.Color(0x000000);
        obj.material.emissiveIntensity = 0;
      }
    });
    this.turtleModel = turtle;
    this.turtleGroup.add(turtle);
  }

  _createBottleActor(bottleData) {
    const group = new THREE.Group();
    // Bigger chunky emerald courtyard bottles (~29% larger for crisp readability & satisfying shatter)
    const model = normalizeModel(this.templates.bottle.clone(true), 0.98);
    model.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        const mat = new THREE.MeshStandardMaterial({
          color: 0x22c55e,
          emissive: 0x15803d,
          emissiveIntensity: 0.78,
          roughness: 0.1,
          metalness: 0.18,
          transparent: true,
          opacity: 0.9,
        });
        obj.material = mat;
      }
    });
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.emeraldGlowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    glow.position.y = 0.49;
    glow.scale.set(1.28, 1.56, 1);

    // Generous invisible tap hitbox for crisp mobile 1-thumb play
    const hit = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.42, 1.18, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hit.position.y = 0.56;
    hit.userData = { kind: 'bottle', id: bottleData.id };

    group.add(model, glow, hit);
    group.position.set(bottleData.x, bottleData.y, bottleData.z);
    group.userData = { id: bottleData.id, hitMesh: hit };
    return group;
  }

  _createThrownBottleActor(tb) {
    const group = new THREE.Group();
    const spinNode = new THREE.Group();
    const model = normalizeModel(this.templates.bottle.clone(true), 0.96);
    model.position.y -= 0.48; // Center pivot for mid-air tumbling spin!
    model.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = false;
        obj.material = new THREE.MeshStandardMaterial({
          color: 0xfb7185,
          emissive: 0xe11d48,
          emissiveIntensity: 1.05,
          roughness: 0.08,
          metalness: 0.22,
          transparent: true,
          opacity: 0.94,
        });
      }
    });
    spinNode.add(model);

    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.cursedGlowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    glow.scale.set(1.55, 1.55, 1);

    // Slim crisp danger ring around incoming bottle so player reacts cleanly without filling the HUD
    const warnRing = new THREE.Mesh(
      new THREE.RingGeometry(0.48, 0.525, 28),
      new THREE.MeshBasicMaterial({ color: 0xfb7185, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );

    const hit = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 12, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hit.userData = { kind: 'thrown_bottle', id: tb.id };

    group.add(spinNode, glow, warnRing, hit);
    group.position.set(tb.x, tb.y, tb.z);
    group.userData = { id: tb.id, spinNode, warnRing, hitMesh: hit };
    return group;
  }

  /**
   * Computes all raycast hit candidates at viewport (clientX, clientY).
   * Uses active canvas getBoundingClientRect() for DPR & resize accuracy (EC-8).
   */
  collectHitCandidates(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { hits: [], aimPoint: new THREE.Vector3(0, 1.6, -7) };
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.pointerNdc.set(nx, ny);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    const hits = [];

    if (this.sawGroup.visible) {
      const sh = this.raycaster.intersectObject(this.sawHitMesh, false);
      if (sh.length > 0) hits.push({ kind: 'saw', distance: sh[0].distance, point: sh[0].point });
    }
    for (const group of this.thrownMeshes.values()) {
      const th = this.raycaster.intersectObject(group.userData.hitMesh, false);
      if (th.length > 0) {
        hits.push({ kind: 'thrown_bottle', id: group.userData.id, distance: th[0].distance, point: th[0].point });
      }
    }
    for (const group of this.bottleMeshes.values()) {
      if (!group.visible || group.userData.showRatio <= 0.25) continue;
      const bh = this.raycaster.intersectObject(group.userData.hitMesh, false);
      if (bh.length > 0) {
        hits.push({ kind: 'bottle', id: group.userData.id, distance: bh[0].distance, point: bh[0].point });
      }
    }
    if (this.oniGroup.visible) {
      const oh = this.raycaster.intersectObject(this.oniHitMesh, false);
      if (oh.length > 0) hits.push({ kind: 'oni', distance: oh[0].distance, point: oh[0].point });
    }
    if (this.turtleGroup.visible) {
      const fh = this.raycaster.intersectObject(this.turtleFaceHit, false);
      if (fh.length > 0) hits.push({ kind: 'turtle_face', distance: fh[0].distance, point: fh[0].point });
      const sh = this.raycaster.intersectObject(this.turtleShellHit, false);
      if (sh.length > 0) hits.push({ kind: 'turtle_shell', distance: sh[0].distance, point: sh[0].point });
    }

    hits.sort((a, b) => a.distance - b.distance);
    const aimPoint = hits.length > 0
      ? hits[0].point.clone()
      : this.raycaster.ray.origin.clone().add(this.raycaster.ray.direction.clone().multiplyScalar(10));
    this.gunAimTarget.copy(aimPoint);
    return { hits, aimPoint };
  }

  triggerShotVfx(aimPoint, outcome) {
    this.gunRecoil = 1.0;
    this.gunRaiseTimer = 0.52;
    this.muzzleFlashTimer = 0.09;
    this.camShake = Math.max(this.camShake, outcome === 'oni_banish' || outcome === 'turtle_banish' ? 0.16 : 0.045);

    // Muzzle tracer streak
    const start = new THREE.Vector3();
    this.muzzleFlash.getWorldPosition(start);
    const dist = start.distanceTo(aimPoint);
    const tracerGeo = new THREE.CylinderGeometry(0.012, 0.02, dist, 6);
    tracerGeo.rotateX(Math.PI / 2);
    const tracerColor =
      outcome === 'ricochet'
        ? 0xfb923c
        : outcome === 'bottle'
          ? 0x4ade80
          : outcome === 'thrown_bottle'
            ? 0xfb7185
            : 0xfef08a;
    const tracer = new THREE.Mesh(
      tracerGeo,
      new THREE.MeshBasicMaterial({ color: tracerColor, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending })
    );
    tracer.position.copy(start).lerp(aimPoint, 0.5);
    tracer.lookAt(aimPoint);
    this.scene.add(tracer);
    this.tracers.push({ mesh: tracer, age: 0, life: 0.08 });

    // Eject spinning brass shell
    const shell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.048, 6),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.9, roughness: 0.25 })
    );
    shell.position.copy(start).add(new THREE.Vector3(0.08, -0.02, 0.2));
    this.scene.add(shell);
    this.shellPool.push({
      mesh: shell,
      vel: new THREE.Vector3(1.6 + Math.random() * 0.8, 1.8 + Math.random() * 0.8, 0.6),
      age: 0,
      life: 0.65,
    });

    // Impact particle bursts — real glass shatter for bottles, metal explosion for saw crash!
    if (outcome === 'bottle') this.spawnGlassShatter(aimPoint, 'emerald');
    else if (outcome === 'thrown_bottle') this.spawnGlassShatter(aimPoint, 'cursed');
    else if (outcome === 'saw_crash') {
      this.spawnBurst(aimPoint, 0xfb923c, 34, 7.2);
      this.spawnBurst(aimPoint, 0x94a3b8, 18, 5.5);
    } else if (outcome === 'saw_hit') this.spawnBurst(aimPoint, 0xfb923c, 18, 5.8);
    else if (outcome === 'oni_banish') this.spawnBurst(aimPoint, 0x818cf8, 34, 6.5);
    else if (outcome === 'oni_hit') this.spawnBurst(aimPoint, 0xa78bfa, 12, 3.8);
    else if (outcome === 'turtle_banish') this.spawnBurst(aimPoint, 0xfacc15, 28, 5.5);
    else if (outcome === 'turtle_face' || outcome === 'turtle_shell') this.spawnBurst(aimPoint, outcome === 'turtle_face' ? 0xf87171 : 0x94a3b8, 12, 3.8);
  }

  /**
   * Realistic 3D glass bottle shatter: jagged translucent shards bouncing off cobblestones,
   * glossy liquid splash droplets, and crisp expanding impact ring flash.
   */
  spawnGlassShatter(pos, variant = 'emerald') {
    const isCursed = variant === 'cursed';
    const glassColor = isCursed ? 0xfda4af : 0x86efac;
    const emissiveColor = isCursed ? 0xbe123c : 0x16a34a;
    const dropletColor = isCursed ? 0xf43f5e : 0x22c55e;
    const ringColor = isCursed ? 0xffe4e6 : 0xdcfce7;

    // 1. Jagged flat triangular glass shards (with cobblestone floor bounce!)
    for (let i = 0; i < 24; i++) {
      const shardScale = 0.65 + Math.random() * 1.15;
      const mat = new THREE.MeshStandardMaterial({
        color: i % 4 === 0 ? 0xffffff : glassColor,
        emissive: emissiveColor,
        emissiveIntensity: i % 4 === 0 ? 0.55 : 0.42,
        roughness: 0.08,
        metalness: 0.25,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(this.glassShardGeo, mat);
      m.scale.set(shardScale, shardScale * (0.8 + Math.random() * 0.7), 1);
      m.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 0.16, (Math.random() - 0.5) * 0.32, (Math.random() - 0.5) * 0.12));
      const dir = new THREE.Vector3(
        (Math.random() - 0.5) * 2.2,
        Math.random() * 1.5 + 0.25,
        (Math.random() - 0.5) * 1.8
      ).normalize();
      this.scene.add(m);
      this.particlePool.push({
        mesh: m,
        sharedGeo: true,
        bounce: true,
        vel: dir.multiplyScalar(2.4 + Math.random() * 3.8),
        rot: new THREE.Vector3((Math.random() - 0.5) * 24, (Math.random() - 0.5) * 24, (Math.random() - 0.5) * 24),
        age: 0,
        life: 0.68 + Math.random() * 0.38,
      });
    }

    // 2. Glossy liquid splash droplets
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(
        this.dropletGeo,
        new THREE.MeshBasicMaterial({ color: dropletColor, transparent: true, opacity: 0.95 })
      );
      m.scale.setScalar(0.6 + Math.random() * 0.85);
      m.position.copy(pos);
      const dir = new THREE.Vector3(
        (Math.random() - 0.5) * 1.8,
        Math.random() * 1.7 + 0.3,
        (Math.random() - 0.5) * 1.6
      ).normalize();
      this.scene.add(m);
      this.particlePool.push({
        mesh: m,
        sharedGeo: true,
        bounce: false,
        vel: dir.multiplyScalar(2.0 + Math.random() * 3.0),
        rot: new THREE.Vector3(0, 0, 0),
        age: 0,
        life: 0.38 + Math.random() * 0.22,
      });
    }

    // 3. Expanding impact ring + white flash
    const ring = new THREE.Mesh(
      this.shockRingGeo,
      new THREE.MeshBasicMaterial({ color: ringColor, transparent: true, opacity: 0.95, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
    );
    ring.position.copy(pos);
    ring.lookAt(this.camera.position);
    this.scene.add(ring);
    this.ringPool.push({ mesh: ring, age: 0, life: 0.22, maxScale: isCursed ? 5.2 : 4.2 });
  }

  triggerDamageShake() {
    this.camShake = 0.28;
  }

  spawnBurst(pos, colorHex, count = 14, speed = 4) {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.04 + Math.random() * 0.055, 0),
        new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 })
      );
      m.position.copy(pos);
      const dir = new THREE.Vector3(
        (Math.random() - 0.5) * 2,
        Math.random() * 1.4 + 0.1,
        (Math.random() - 0.5) * 2
      ).normalize();
      this.scene.add(m);
      this.particlePool.push({
        mesh: m,
        vel: dir.multiplyScalar(speed * (0.4 + Math.random() * 0.8)),
        rot: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
        age: 0,
        life: 0.42 + Math.random() * 0.25,
      });
    }
  }

  syncSnapshot(snap, dt, timeSec) {
    // 1. Sync Demon Arch fiery pulse
    this.demonLight.intensity = 22 + Math.sin(timeSec * 4.2) * 5;

    // 2. Sync bottles
    const activeIds = new Set(snap.bottles.map((b) => b.id));
    for (const [id, group] of this.bottleMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.bottlesGroup.remove(group);
        this.bottleMeshes.delete(id);
      }
    }
    for (const b of snap.bottles) {
      let group = this.bottleMeshes.get(b.id);
      if (!group) {
        group = this._createBottleActor(b);
        this.bottlesGroup.add(group);
        this.bottleMeshes.set(b.id, group);
      }
      const ratio = typeof b.showRatio === 'number' ? b.showRatio : 1;
      const popScale = Math.min(1, b.spawnAge / 0.18) * ratio;
      const flushY = this.mountTopY?.has(b.mount) ? this.mountTopY.get(b.mount) : b.y;
      group.visible = ratio > 0.04;
      group.userData.showRatio = ratio;
      group.scale.setScalar(Math.max(0.05, popScale));
      group.position.set(b.x, flushY - (1 - ratio) * 0.45 + Math.sin(b.bobPhase) * 0.02, b.z);
      group.rotation.y = b.bobPhase * 0.35;
    }

    // 2b. Sync thrown cursed bottles in flight
    const activeThrownIds = new Set((snap.thrownBottles || []).map((tb) => tb.id));
    for (const [id, group] of this.thrownMeshes.entries()) {
      if (!activeThrownIds.has(id)) {
        this.thrownGroup.remove(group);
        this.thrownMeshes.delete(id);
      }
    }
    for (const tb of snap.thrownBottles || []) {
      let group = this.thrownMeshes.get(tb.id);
      if (!group) {
        group = this._createThrownBottleActor(tb);
        this.thrownGroup.add(group);
        this.thrownMeshes.set(tb.id, group);
      }
      group.position.set(tb.x, tb.y, tb.z);
      const scale = 0.82 + tb.progress * 0.24;
      group.scale.setScalar(scale);
      group.userData.spinNode.rotation.x += tb.spinX * dt;
      group.userData.spinNode.rotation.y += tb.spinY * dt;
      group.userData.spinNode.rotation.z += tb.spinZ * dt;
      group.userData.warnRing.lookAt(this.camera.position);
      const ringPulse = 1 + Math.sin(timeSec * 18) * 0.08;
      group.userData.warnRing.scale.setScalar((1.0 - tb.progress * 0.18) * ringPulse);
      group.userData.warnRing.material.opacity = 0.58 + tb.progress * 0.32;
      if (Math.random() < 0.45) {
        this.spawnBurst(new THREE.Vector3(tb.x, tb.y, tb.z), 0xfb7185, 1, 1.4);
      }
    }

    // 3. Sync incoming destructible Circular Saw (no rolling rail!)
    this.sawGroup.visible = Boolean(snap.sawActive);
    if (snap.sawActive) {
      const s = snap.sawActive;
      this.sawGroup.position.set(s.x, s.y, s.z);
      this.sawSpinNode.rotation.z = s.spinAngle;
      this.sawRing.lookAt(this.camera.position);
      const hpRatio = Math.max(0.1, s.hp / Math.max(1, s.maxHp));
      this.sawRing.material.color.setHex(hpRatio < 0.4 ? 0xef4444 : 0xf97316);
      this.sawRing.scale.setScalar(0.95 + Math.sin(timeSec * 16) * 0.06);
      if (this.sawModel) {
        this.sawModel.traverse((obj) => {
          if (obj.isMesh && obj.material?.emissive) {
            obj.material.emissive.setHex(s.hitFlash > 0 ? 0xfef08a : 0x000000);
            obj.material.emissiveIntensity = s.hitFlash > 0 ? 1.3 : 0;
          }
        });
      }
      if (Math.random() < 0.35) {
        this.spawnBurst(new THREE.Vector3(s.x, s.y - 0.15, s.z + 0.1), 0xfb923c, 1, 2.5);
      }
    }

    // 4. Sync Oni Head (flying lunge + DUAL RED EYE LASERS!)
    this.oniGroup.visible = Boolean(snap.oniActive);
    if (snap.oniActive) {
      const o = snap.oniActive;
      const baseScale = o.isBoss ? 1.32 : 1.02;
      const windup = o.windupRatio || 0;
      const firingLaser = Boolean(o.firingLaser);
      const pulse = firingLaser ? 1 + Math.sin(timeSec * 30) * 0.04 : windup > 0 ? 1 + Math.sin(timeSec * 28) * 0.08 * windup : 1;
      this.oniGroup.position.set(o.x, o.y, o.z);
      this.oniGroup.scale.setScalar(baseScale * pulse);
      this.oniGroup.lookAt(this.camera.position.x * 0.35, o.y - 0.1, this.camera.position.z);
      this.oniGroup.updateMatrixWorld(true);

      this.oniLight.position.set(o.x, o.y, o.z + 1.1);
      this.oniLight.color.setHex(firingLaser ? 0xef4444 : windup > 0.15 ? 0xf43f5e : 0x818cf8);
      this.oniLight.intensity = o.hitFlash > 0 ? 34 : firingLaser ? 30 : windup > 0.15 ? 28 : 18 + Math.sin(timeSec * 6) * 4;

      const closeness = Math.max(0, Math.min(1, (o.z - o.startZ) / Math.max(0.5, o.attackZ - o.startZ)));
      this.oniTelegraphRing.scale.setScalar(0.68 + (1 - closeness) * 0.65);
      this.oniTelegraphRing.material.color.setHex(firingLaser || windup > 0.15 ? 0xef4444 : closeness > 0.65 ? 0xef4444 : 0xff8a1a);
      this.oniTelegraphRing.material.opacity = firingLaser ? 0.96 : windup > 0.15 ? 0.92 : 0.45 + closeness * 0.48;

      // Update dual red eye flares & surging laser beams
      this.oniEyeGlowL.visible = firingLaser;
      this.oniEyeGlowR.visible = firingLaser;
      if (firingLaser) {
        const lp = Math.max(0.05, o.laserProgress || 0);
        const eyeFlare = 0.38 + lp * 0.45 + Math.sin(timeSec * 42) * 0.08;
        this.oniEyeGlowL.scale.set(eyeFlare, eyeFlare, 1);
        this.oniEyeGlowR.scale.set(eyeFlare, eyeFlare, 1);
        const eyeNodes = [this.oniEyeGlowL, this.oniEyeGlowR];
        const targetPos = new THREE.Vector3(0, this.camera.position.y - 0.15, this.camera.position.z - 0.35);
        for (let i = 0; i < 2; i++) {
          const origin = new THREE.Vector3();
          eyeNodes[i].getWorldPosition(origin);
          const end = origin.clone().lerp(targetPos, lp);
          const dist = Math.max(0.08, origin.distanceTo(end));
          const beam = this.oniLasers[i];
          beam.visible = true;
          beam.position.copy(origin).lerp(end, 0.5);
          beam.lookAt(end);
          beam.scale.set(0.85 + lp * 0.75, 0.85 + lp * 0.75, dist);
        }
      } else {
        this.oniLasers[0].visible = false;
        this.oniLasers[1].visible = false;
      }

      if (this.oniModel) {
        this.oniModel.traverse((obj) => {
          if (obj.isMesh && obj.material?.emissive) {
            obj.material.emissive.setHex(o.hitFlash > 0 ? 0xffffff : firingLaser ? 0x991b1b : windup > 0.15 ? 0xe11d48 : 0x312e81);
            obj.material.emissiveIntensity = o.hitFlash > 0 ? 1.45 : firingLaser ? 0.85 : windup > 0.15 ? 0.9 : 0.35;
          }
        });
      }
    } else {
      this.oniLight.intensity = 0;
      this.oniLasers[0].visible = false;
      this.oniLasers[1].visible = false;
    }

    // 5. Sync Dragon Turtle (center lane + NATURAL roaring flame plume stream!)
    this.turtleGroup.visible = Boolean(snap.turtleActive);
    if (snap.turtleActive) {
      const t = snap.turtleActive;
      this.turtleGroup.position.set(t.x, t.y + Math.abs(Math.sin(t.waddlePhase)) * 0.08, t.z);
      this.turtleGroup.rotation.z = Math.sin(t.waddlePhase) * 0.06;
      this.turtleGroup.lookAt(0, t.y, this.camera.position.z);

      const firing = Boolean(t.breathingFire);
      this.turtleMouthGlow.visible = firing;
      if (firing) {
        const f = Math.max(0.06, t.fireBeamProgress || t.fireRatio || 0);
        const mouthOrigin = new THREE.Vector3(t.x, t.y + 1.05, t.z + 0.88);
        const camTarget = new THREE.Vector3(0, this.camera.position.y - 0.5, this.camera.position.z - 0.3);

        this.turtleMouthGlow.scale.setScalar(0.85 + Math.sin(timeSec * 36) * 0.14 + f * 0.45);
        this.turtleFireLight.intensity = 10 + f * 18;

        for (let i = 0; i < this.flamePlumes.length; i++) {
          const sp = this.flamePlumes[i];
          const phase = ((timeSec * 3.1 + i / this.flamePlumes.length) % 1);
          const u = phase * f;
          if (u <= 0.01) {
            sp.visible = false;
            continue;
          }
          sp.visible = true;
          sp.position.copy(mouthOrigin).lerp(camTarget, u);
          // Natural turbulent flame curl & gentle lift
          sp.position.x += Math.sin(timeSec * 14 + i * 2.1) * (0.14 + u * 0.32);
          sp.position.y += Math.cos(timeSec * 11 + i * 1.7) * 0.1 + u * 0.22;
          const sz = (0.52 + u * 1.55) * (0.88 + Math.sin(timeSec * 28 + i) * 0.16);
          sp.scale.set(sz, sz * 1.08, 1);
          sp.material.rotation = Math.sin(timeSec * 6 + i * 1.9) * 1.4;
          sp.material.opacity = Math.max(0.18, (1 - phase * 0.55) * 0.85);
        }
      } else {
        this.turtleFireLight.intensity = 0;
        for (const sp of this.flamePlumes) sp.visible = false;
      }

      if (this.turtleModel) {
        this.turtleModel.traverse((obj) => {
          if (obj.isMesh && obj.material?.emissive) {
            obj.material.emissive.setHex(t.hitFlash > 0 ? 0xfef08a : firing ? 0x7c2d12 : 0x000000);
            obj.material.emissiveIntensity = t.hitFlash > 0 ? 1.1 : firing ? 0.35 : 0;
          }
        });
      }
    } else {
      this.turtleFireLight.intensity = 0;
      for (const sp of this.flamePlumes) sp.visible = false;
    }

    // 6. Animate Pistol Rig: stays low-ready so courtyard is wide open; snaps up to point when firing!
    this.gunRecoil = Math.max(0, this.gunRecoil - dt * 7.5);
    if (this.gunRaiseTimer > 0) this.gunRaiseTimer = Math.max(0, this.gunRaiseTimer - dt);
    const raiseTarget = this.gunRaiseTimer > 0 && !snap.reloading ? 1 : 0;
    const raiseSpeed = raiseTarget > this.gunRaiseBlend ? 24 : 5.5;
    this.gunRaiseBlend += (raiseTarget - this.gunRaiseBlend) * Math.min(1, dt * raiseSpeed);

    const targetReload = snap.reloading ? 1 : 0;
    this.gunReloadBlend += (targetReload - this.gunReloadBlend) * Math.min(1, dt * 12);

    const aimNormX = THREE.MathUtils.clamp(this.gunAimTarget.x * 0.12, -0.45, 0.45) * this.gunRaiseBlend;
    const aimNormY = THREE.MathUtils.clamp((this.gunAimTarget.y - 1.55) * 0.08, -0.14, 0.24) * this.gunRaiseBlend;

    // Low-ready idle pitches nose down (-0.42 rad) and drops out of the sightline; raised snaps straight onto target
    const idlePitch = -0.42;
    const targetPitch = idlePitch * (1 - this.gunRaiseBlend) + aimNormY + this.gunRecoil * 0.22 - this.gunReloadBlend * 0.65;
    this.gunRig.rotation.y += (-aimNormX - this.gunRig.rotation.y) * Math.min(1, dt * 18);
    this.gunRig.rotation.x += (targetPitch - this.gunRig.rotation.x) * Math.min(1, dt * 18);

    const gunBaseX = this.camera.aspect > 1.0 ? 0.29 : 0.14;
    const idleY = -0.41;
    const raisedY = -0.25;
    const curY = idleY + (raisedY - idleY) * this.gunRaiseBlend;
    this.gunRig.position.set(
      gunBaseX + aimNormX * 0.08,
      curY - this.gunReloadBlend * 0.18 + Math.sin(timeSec * 2.1) * 0.006,
      -0.56 + this.gunRecoil * 0.07
    );

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
      this.muzzleFlash.visible = true;
      this.muzzleFlash.material.rotation += dt * 18;
      this.muzzleLight.intensity = 10;
    } else {
      this.muzzleFlash.visible = false;
      this.muzzleLight.intensity = 0;
    }

    // 7. Camera shake
    if (this.camShake > 0) {
      this.camShake = Math.max(0, this.camShake - dt * 1.4);
      this.camera.position.set(
        this.baseCamPos.x + (Math.random() - 0.5) * this.camShake,
        this.baseCamPos.y + (Math.random() - 0.5) * this.camShake * 0.7,
        this.baseCamPos.z
      );
    } else {
      this.camera.position.copy(this.baseCamPos);
    }
    this.camera.lookAt(this.baseLookAt);

    // 8. Step VFX pools (with cobblestone bounce for real glass shards!)
    for (let i = this.particlePool.length - 1; i >= 0; i--) {
      const p = this.particlePool[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.scene.remove(p.mesh);
        if (!p.sharedGeo) p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        this.particlePool.splice(i, 1);
        continue;
      }
      p.vel.y -= 9.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.bounce && p.mesh.position.y < 0.03) {
        p.mesh.position.y = 0.03;
        p.vel.y = Math.abs(p.vel.y) * 0.42;
        p.vel.x *= 0.72;
        p.vel.z *= 0.72;
        p.rot.multiplyScalar(0.68);
      }
      p.mesh.rotation.x += p.rot.x * dt;
      p.mesh.rotation.y += p.rot.y * dt;
      p.mesh.rotation.z += p.rot.z * dt;
      p.mesh.material.opacity = 1 - Math.pow(p.age / p.life, 1.4);
    }

    for (let i = this.ringPool.length - 1; i >= 0; i--) {
      const r = this.ringPool[i];
      r.age += dt;
      if (r.age >= r.life) {
        this.scene.remove(r.mesh);
        r.mesh.material.dispose();
        this.ringPool.splice(i, 1);
        continue;
      }
      const k = r.age / r.life;
      r.mesh.scale.setScalar(0.6 + k * r.maxScale);
      r.mesh.material.opacity = (1 - k) * 0.9;
    }

    for (let i = this.shellPool.length - 1; i >= 0; i--) {
      const s = this.shellPool[i];
      s.age += dt;
      if (s.age >= s.life) {
        this.scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        s.mesh.material.dispose();
        this.shellPool.splice(i, 1);
        continue;
      }
      s.vel.y -= 9.8 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.z += dt * 22;
      s.mesh.rotation.x += dt * 14;
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.age += dt;
      if (tr.age >= tr.life) {
        this.scene.remove(tr.mesh);
        tr.mesh.geometry.dispose();
        tr.mesh.material.dispose();
        this.tracers.splice(i, 1);
        continue;
      }
      tr.mesh.material.opacity = 1 - tr.age / tr.life;
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const w = this.container.clientWidth || 360;
    const h = this.container.clientHeight || 640;
    const aspect = w / h;
    this.camera.aspect = aspect;
    // Widen FOV on narrow portrait screens so all 10 bottle slots & wide open center lane fit cleanly!
    this.camera.fov = aspect < 0.72 ? 72 : aspect < 1.05 ? 62 : 56;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  dispose() {
    this.renderer.dispose();
  }
}
