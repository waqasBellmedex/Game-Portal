import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import { LOT_COLS, LOT_ROWS } from "../core/Levels.mjs";

const CELL_STEP = 0.84;
const HALF_COLS = (LOT_COLS - 1) * 0.5; // 3.5

const COLOR_HEX = {
  red: 0xff3b4e,
  blue: 0x1ea7ff,
  green: 0x1ed760,
  yellow: 0xfacc15,
  purple: 0xb85cff,
};

const CAROUSEL_CENTER = new THREE.Vector3(0, 0, -5.25);
const CAROUSEL_RADIUS = 2.15;
const BAY_Z = -1.45;
const LOT_ORIGIN_Z = 0.95;

function makeArrowTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(64, 16);
  ctx.lineTo(108, 66);
  ctx.lineTo(80, 66);
  ctx.lineTo(80, 112);
  ctx.lineTo(48, 112);
  ctx.lineTo(48, 66);
  ctx.lineTo(20, 66);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePlazaTileTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#e2e8f0";
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = "#cbd5e1";
  for (let r = 0; r < 4; r++) {
    for (let col = 0; col < 4; col++) {
      if ((r + col) % 2 === 0) ctx.fillRect(col * 64 + 2, r * 64 + 2, 60, 60);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 5);
  return tex;
}

function makeWalkwayRingTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");

  // Warm stone roundabout ring
  ctx.fillStyle = "#94a3b8";
  ctx.beginPath();
  ctx.arc(256, 256, 250, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#cbd5e1";
  ctx.beginPath();
  ctx.arc(256, 256, 232, 0, Math.PI * 2);
  ctx.fill();

  // Inner tiled plaza island
  ctx.fillStyle = "#e2e8f0";
  ctx.beginPath();
  ctx.arc(256, 256, 134, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#64748b";
  ctx.lineWidth = 6;
  ctx.stroke();

  // Glowing cyan directional chevrons showing walkway direction
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 8;
  ctx.lineCap = "round";
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r = 183;
    const cx = 256 + Math.cos(a) * r;
    const cy = 256 + Math.sin(a) * r;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a + Math.PI * 0.5);
    ctx.beginPath();
    ctx.moveTo(-10, 6);
    ctx.lineTo(0, -8);
    ctx.lineTo(10, 6);
    ctx.stroke();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class CarouselScene3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xdbeafe);

    this.camera = new THREE.PerspectiveCamera(42, 9 / 16, 0.1, 80);
    this.camera.position.set(0, 17.5, 11.8);
    this.camera.lookAt(0, 0, 1.05);

    this.raycaster = new THREE.Raycaster();
    this.arrowMat = new THREE.MeshBasicMaterial({ map: makeArrowTexture(), transparent: true });
    this.wheelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });
    this.glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.65 });

    this.glbTemplates = {
      car: null,
      van: null,
      bus: null,
      male: null,
      female: null,
      treeLarge: null,
      treeSmall: null,
      fence: null,
    };
    this.animClips = { male: null, female: null };

    this._setupLights();
    this._setupEnvironment();

    this.sceneryGroup = new THREE.Group();
    this.lotGroup = new THREE.Group();
    this.bayGroup = new THREE.Group();
    this.driveGroup = new THREE.Group();
    this.passGroup = new THREE.Group();
    this.queueGroup = new THREE.Group();
    this.lotMeshes = new Map();
    this.passNodes = new Map(); // id -> { grp, mixer }
    this.drivingToBay = []; // { vehicleId, bayIdx, mesh, waypoints, t, dur }
    this.departingCars = []; // { mesh, t, dur, startX, startZ }
    this.hiddenBayIds = new Set();
    this.scene.add(
      this.sceneryGroup,
      this.lotGroup,
      this.bayGroup,
      this.driveGroup,
      this.passGroup,
      this.queueGroup
    );

    this.shakeVehicleId = null;
    this.shakeTimer = 0;
    this.lastLotSig = "";
    this.lastBaySig = "";
    this.lastQueueSig = "";

    this._loadGlbModels();
  }

  _normalizeGlb(root, key) {
    root.traverse((n) => {
      if (n.isMesh && n.geometry) {
        if (key === "bus") {
          n.geometry.deleteAttribute("color");
          n.geometry.computeVertexNormals();
        }
      }
    });
    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const wrapper = new THREE.Group();
    root.position.set(-center.x, -box.min.y, -center.z);
    wrapper.add(root);

    let scale = 1.0;
    if (key === "car") {
      scale = Math.min(0.68 / Math.max(0.01, size.x), 1.42 / Math.max(0.01, size.z));
    } else if (key === "van" || key === "bus") {
      scale = Math.min(0.72 / Math.max(0.01, size.x), 2.18 / Math.max(0.01, size.z));
    } else if (key === "male" || key === "female") {
      scale = 0.62 / Math.max(0.01, size.y);
    } else if (key === "treeLarge") {
      scale = 1.85 / Math.max(0.01, size.y);
    } else if (key === "treeSmall") {
      scale = 1.25 / Math.max(0.01, size.y);
    } else if (key === "fence") {
      scale = 1.15 / Math.max(0.01, size.x);
    }
    wrapper.scale.setScalar(scale);

    const normBox = new THREE.Box3().setFromObject(wrapper);
    wrapper.userData.topY = normBox.max.y;
    return wrapper;
  }

  _loadGlbModels() {
    const loader = new GLTFLoader();
    fetch("./assets/models/manifest.json")
      .then((res) => (res.ok ? res.json() : { models: [] }))
      .then((data) => {
        const mapSlot = {
          suv: "car",
          van: "van",
          Bus: "bus",
          "character-male-a": "male",
          "character-female-a": "female",
          "tree-large": "treeLarge",
          "tree-small": "treeSmall",
          fence: "fence",
        };
        for (const name of data.models || []) {
          const slotKey = mapSlot[name] || name;
          loader.load(`./assets/models/${name}.glb`, (gltf) => {
            if (slotKey === "male" || slotKey === "female") {
              this.glbTemplates[slotKey] = gltf.scene;
              this.animClips[slotKey] =
                THREE.AnimationClip.findByName(gltf.animations || [], "walk") ||
                (gltf.animations && gltf.animations[0]) ||
                null;
              this.passNodes.clear();
              while (this.passGroup.children.length) this.passGroup.remove(this.passGroup.children[0]);
            } else {
              this.glbTemplates[slotKey] = this._normalizeGlb(gltf.scene, slotKey);
              if (slotKey === "treeLarge" || slotKey === "treeSmall" || slotKey === "fence") {
                this._populateScenery();
              } else {
                this.lastLotSig = "";
                this.lastBaySig = "";
              }
            }
          });
        }
      })
      .catch(() => {});
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xffffff, 0x64748b, 1.15);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.55);
    sun.position.set(-7, 17, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -9;
    sun.shadow.camera.right = 9;
    sun.shadow.camera.top = 11;
    sun.shadow.camera.bottom = -11;
    this.scene.add(sun);
  }

  _setupEnvironment() {
    // Grass borders on left/right/top
    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 30),
      new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.9 })
    );
    grass.rotation.x = -Math.PI * 0.5;
    grass.position.y = -0.08;
    grass.receiveShadow = true;
    this.scene.add(grass);

    // Sunlit Tiled Stone Metro Plaza
    const plaza = new THREE.Mesh(
      new THREE.BoxGeometry(10.6, 0.1, 7.6),
      new THREE.MeshStandardMaterial({ map: makePlazaTileTexture(), roughness: 0.78 })
    );
    plaza.position.set(0, -0.03, -5.0);
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    // Stationary Circular Stone Walkway Ring
    const ringMat = new THREE.MeshStandardMaterial({
      map: makeWalkwayRingTexture(),
      roughness: 0.55,
      metalness: 0.12,
    });
    const walkway = new THREE.Mesh(
      new THREE.CylinderGeometry(CAROUSEL_RADIUS + 0.52, CAROUSEL_RADIUS + 0.58, 0.14, 36),
      ringMat
    );
    walkway.position.set(CAROUSEL_CENTER.x, 0.05, CAROUSEL_CENTER.z);
    walkway.receiveShadow = true;
    this.scene.add(walkway);

    // Twin Glass-and-Steel Metro Station Turnstile Gates (Left & Right)
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.28 });
    const glassArchMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.42,
      roughness: 0.1,
      metalness: 0.3,
    });
    for (const gx of [-3.65, 3.65]) {
      const gateGrp = new THREE.Group();
      gateGrp.position.set(gx, 0, CAROUSEL_CENTER.z);
      for (const sz of [-0.62, 0.62]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.65, 0.16), steelMat);
        post.position.set(0, 0.34, sz);
        post.castShadow = true;
        gateGrp.add(post);
      }
      const canopy = new THREE.Mesh(
        new THREE.CylinderGeometry(0.68, 0.68, 1.05, 14, 1, false, 0, Math.PI),
        glassArchMat
      );
      canopy.rotation.z = Math.PI * 0.5;
      canopy.position.set(0, 0.66, 0);
      gateGrp.add(canopy);
      this.scene.add(gateGrp);
    }

    // Front Glowing Glass Boarding Shelter
    const shelterZ = CAROUSEL_CENTER.z + CAROUSEL_RADIUS + 0.32;
    const boardPad = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.08, 0.85),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 })
    );
    boardPad.position.set(0, 0.09, shelterZ);
    this.scene.add(boardPad);

    const shelterRoof = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.08, 0.75), glassArchMat);
    shelterRoof.position.set(0, 0.92, shelterZ);
    this.scene.add(shelterRoof);
    for (const px of [-0.95, 0.95]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 8), steelMat);
      pole.position.set(px, 0.46, shelterZ);
      this.scene.add(pole);
    }

    // Middle Curb for Waiting Bays
    const curb = new THREE.Mesh(
      new THREE.BoxGeometry(8.8, 0.12, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.75 })
    );
    curb.position.set(0, 0.0, BAY_Z);
    curb.receiveShadow = true;
    this.scene.add(curb);

    // Lower Wide 8x6 Jammed Parking Lot Asphalt + Painted Grid
    const lotW = LOT_COLS * CELL_STEP;
    const lotH = LOT_ROWS * CELL_STEP;
    const lotCenterZ = LOT_ORIGIN_Z + (LOT_ROWS - 1) * 0.5 * CELL_STEP;
    const lotAsphalt = new THREE.Mesh(
      new THREE.BoxGeometry(lotW + 0.55, 0.1, lotH + 0.55),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.82 })
    );
    lotAsphalt.position.set(0, -0.01, lotCenterZ);
    lotAsphalt.receiveShadow = true;
    this.scene.add(lotAsphalt);

    const lineMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.42 });
    for (let r = 0; r <= LOT_ROWS; r++) {
      const h = new THREE.Mesh(new THREE.PlaneGeometry(lotW, 0.04), lineMat);
      h.rotation.x = -Math.PI * 0.5;
      h.position.set(0, 0.045, LOT_ORIGIN_Z - CELL_STEP * 0.5 + r * CELL_STEP);
      this.scene.add(h);
    }
    for (let c = 0; c <= LOT_COLS; c++) {
      const v = new THREE.Mesh(new THREE.PlaneGeometry(0.04, lotH), lineMat);
      v.rotation.x = -Math.PI * 0.5;
      v.position.set(-HALF_COLS * CELL_STEP - CELL_STEP * 0.5 + c * CELL_STEP, 0.045, lotCenterZ);
      this.scene.add(v);
    }
  }

  _populateScenery() {
    while (this.sceneryGroup.children.length) {
      this.sceneryGroup.remove(this.sceneryGroup.children[0]);
    }

    const addProp = (tpl, x, z, rotY = 0) => {
      if (!tpl) return;
      const m = tpl.clone(true);
      m.traverse((n) => {
        if (n.isMesh) {
          n.castShadow = true;
          n.material = new THREE.MeshStandardMaterial({
            color: /tree/i.test(n.name) ? 0x22c55e : 0x94a3b8,
            roughness: 0.75,
          });
        }
      });
      m.position.set(x, 0, z);
      m.rotation.y = rotY;
      this.sceneryGroup.add(m);
    };

    // Trees framing the Metro Plaza & Parking Lot
    for (const [tx, tz] of [
      [-4.2, -7.8],
      [4.2, -7.8],
      [-4.4, -2.5],
      [4.4, -2.5],
      [-4.1, 1.5],
      [4.1, 1.5],
      [-4.1, 4.8],
      [4.1, 4.8],
    ]) {
      addProp(this.glbTemplates.treeLarge || this.glbTemplates.treeSmall, tx, tz);
    }

    // Fences lining left & right edges of the 8x6 parking lot
    if (this.glbTemplates.fence) {
      for (let z = 0.6; z <= 5.4; z += 1.2) {
        addProp(this.glbTemplates.fence, -3.9, z, Math.PI * 0.5);
        addProp(this.glbTemplates.fence, 3.9, z, Math.PI * 0.5);
      }
    }
  }

  _buildVehicleMesh(v, showArrow = true) {
    const grp = new THREE.Group();
    const colorHex = COLOR_HEX[v.color] || 0xffffff;
    const template =
      this.glbTemplates[v.type] || this.glbTemplates.van || this.glbTemplates.car;

    if (template) {
      const clone = template.clone(true);
      clone.traverse((node) => {
        if (node.isMesh) {
          node.castShadow = true;
          const isWheel = /wheel/i.test(node.name);
          if (isWheel) {
            node.material = new THREE.MeshStandardMaterial({
              color: 0x0f172a,
              roughness: 0.75,
              metalness: 0.15,
            });
          } else {
            node.material = new THREE.MeshPhysicalMaterial({
              color: colorHex,
              roughness: 0.14,
              metalness: 0.2,
              clearcoat: 1.0,
              clearcoatRoughness: 0.08,
            });
          }
        }
      });
      grp.add(clone);

      if (showArrow) {
        const arrow = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.44), this.arrowMat);
        arrow.rotation.x = -Math.PI * 0.5;
        arrow.rotation.z = Math.PI;
        arrow.position.set(0, (template.userData.topY || 0.6) + 0.03, 0);
        grp.add(arrow);
      }
    }

    const dirAngles = { D: 0, R: Math.PI * 0.5, U: Math.PI, L: -Math.PI * 0.5 };
    grp.rotation.y = dirAngles[v.dir] ?? 0;
    return grp;
  }

  _createWalkingPassengerNode(p) {
    const useFemale = p.id % 2 === 0 && this.glbTemplates.female;
    const key = useFemale ? "female" : "male";
    const tpl = this.glbTemplates[key];
    const colorHex = COLOR_HEX[p.color] || 0xffffff;

    const grp = new THREE.Group();
    let mixer = null;

    if (tpl) {
      const model = SkeletonUtils.clone(tpl);
      // Normalize height to ~0.72
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      box.getSize(size);
      const s = 0.62 / Math.max(0.01, size.y);
      model.scale.setScalar(s);
      model.traverse((n) => {
        if (n.isMesh) {
          n.castShadow = true;
          n.material = new THREE.MeshStandardMaterial({
            color: colorHex,
            emissive: colorHex,
            emissiveIntensity: 0.22,
            roughness: 0.35,
            metalness: 0.1,
          });
        }
      });
      grp.add(model);

      const clip = this.animClips[key];
      if (clip) {
        mixer = new THREE.AnimationMixer(model);
        const action = mixer.clipAction(clip);
        action.timeScale = 0.82;
        action.play();
      }
    } else {
      const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.42, 10), mat);
      body.position.y = 0.25;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), mat);
      head.position.y = 0.56;
      grp.add(body, head);
    }

    return { grp, mixer };
  }

  resize(width, height) {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  pickLotVehicle(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = {
      x: ((clientX - rect.left) / rect.width) * 2 - 1,
      y: -((clientY - rect.top) / rect.height) * 2 + 1,
    };
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.lotGroup.children, true);
    if (!hits.length) return null;
    let obj = hits[0].object;
    while (obj && !obj.userData.vehicleId) {
      obj = obj.parent;
    }
    return obj?.userData?.vehicleId || null;
  }

  triggerBlockedShake(vehicleId) {
    this.shakeVehicleId = vehicleId;
    this.shakeTimer = 0.28;
  }

  animateCarToBay(vehicle, bayIdx, openBays) {
    const avgR = vehicle.cells.reduce((s, c) => s + c[0], 0) / vehicle.cells.length;
    const avgC = vehicle.cells.reduce((s, c) => s + c[1], 0) / vehicle.cells.length;
    const startX = (avgC - HALF_COLS) * CELL_STEP;
    const startZ = LOT_ORIGIN_Z + avgR * CELL_STEP;

    // Exit point along car's arrow direction outside the 8x6 lot
    let exitX = startX;
    let exitZ = startZ;
    if (vehicle.dir === "U") exitZ = LOT_ORIGIN_Z - 1.0;
    else if (vehicle.dir === "D") exitZ = LOT_ORIGIN_Z + LOT_ROWS * CELL_STEP + 0.35;
    else if (vehicle.dir === "L") exitX = -4.0;
    else if (vehicle.dir === "R") exitX = 4.0;

    const spacing = Math.min(1.55, 7.6 / Math.max(1, openBays));
    const bayX = (bayIdx - (openBays - 1) * 0.5) * spacing;

    const mesh = this._buildVehicleMesh(vehicle, false);
    mesh.position.set(startX, 0.05, startZ);
    this.driveGroup.add(mesh);
    this.hiddenBayIds.add(vehicle.id);
    this.lastBaySig = "";

    const waypoints = [
      new THREE.Vector3(startX, 0.05, startZ),
      new THREE.Vector3(exitX, 0.05, exitZ),
      new THREE.Vector3(bayX, 0.06, BAY_Z + 1.15),
      new THREE.Vector3(bayX, 0.06, BAY_Z),
    ];
    this.drivingToBay.push({
      vehicleId: vehicle.id,
      mesh,
      waypoints,
      t: 0,
      dur: 0.58,
    });
  }

  animateCarDepart(vehicle, bayIdx, openBays) {
    const spacing = Math.min(1.55, 7.6 / Math.max(1, openBays));
    const bayX = (bayIdx - (openBays - 1) * 0.5) * spacing;
    const clone = { ...vehicle, dir: "R" };
    const mesh = this._buildVehicleMesh(clone, false);
    mesh.scale.setScalar(0.68);
    mesh.position.set(bayX, 0.06, BAY_Z);
    this.driveGroup.add(mesh);
    this.departingCars.push({ mesh, startX: bayX, startZ: BAY_Z, t: 0, dur: 0.55 });
  }

  _updateDrivingAnimations(dt) {
    for (let i = this.drivingToBay.length - 1; i >= 0; i--) {
      const d = this.drivingToBay[i];
      d.t += dt;
      const p = Math.min(1, d.t / d.dur);
      const segs = d.waypoints.length - 1;
      const f = p * segs;
      const idx = Math.min(segs - 1, Math.floor(f));
      const localT = f - idx;
      const a = d.waypoints[idx];
      const b = d.waypoints[idx + 1];
      d.mesh.position.lerpVectors(a, b, localT);
      const scale = THREE.MathUtils.lerp(1.0, 0.68, Math.max(0, (p - 0.35) / 0.65));
      d.mesh.scale.setScalar(scale);

      const dx = b.x - a.x;
      const dz = b.z - a.z;
      if (Math.abs(dx) + Math.abs(dz) > 0.01) {
        d.mesh.rotation.y = Math.atan2(dx, dz);
      }

      if (p >= 1) {
        this.driveGroup.remove(d.mesh);
        this.hiddenBayIds.delete(d.vehicleId);
        this.lastBaySig = "";
        this.drivingToBay.splice(i, 1);
      }
    }

    for (let i = this.departingCars.length - 1; i >= 0; i--) {
      const c = this.departingCars[i];
      c.t += dt;
      const p = Math.min(1, c.t / c.dur);
      c.mesh.position.x = c.startX + p * 7.5;
      c.mesh.position.z = c.startZ;
      if (p >= 1) {
        this.driveGroup.remove(c.mesh);
        this.departingCars.splice(i, 1);
      }
    }
  }

  syncState(engine, dt) {
    this._updateDrivingAnimations(dt);
    // 1. Sync Lot Vehicles
    const lotSig = engine.lotVehicles.map((v) => `${v.id}_${v.dir}`).join("|");
    if (lotSig !== this.lastLotSig) {
      this.lastLotSig = lotSig;
      this.lotMeshes.clear();
      while (this.lotGroup.children.length) this.lotGroup.remove(this.lotGroup.children[0]);

      for (const v of engine.lotVehicles) {
        const mesh = this._buildVehicleMesh(v, true);
        const avgR = v.cells.reduce((s, c) => s + c[0], 0) / v.cells.length;
        const avgC = v.cells.reduce((s, c) => s + c[1], 0) / v.cells.length;
        const baseX = (avgC - HALF_COLS) * CELL_STEP;
        const baseZ = LOT_ORIGIN_Z + avgR * CELL_STEP;
        mesh.position.set(baseX, 0.04, baseZ);
        mesh.userData = { vehicleId: v.id, baseX, baseZ };
        this.lotGroup.add(mesh);
        this.lotMeshes.set(v.id, mesh);
      }
    }

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const m = this.lotMeshes.get(this.shakeVehicleId);
      if (m) {
        m.position.x = m.userData.baseX + Math.sin(this.shakeTimer * 55) * 0.14;
        if (this.shakeTimer === 0) m.position.x = m.userData.baseX;
      }
    }

    // 2. Sync Waiting Bays with Yellow Wheel-Stops
    const baySig = `${engine.openBays}|` + engine.bayVehicles
      .slice(0, engine.openBays)
      .map((v) => (v ? `${v.id}_${v.seatsFilled}` : "_"))
      .join("|");
    if (baySig !== this.lastBaySig) {
      this.lastBaySig = baySig;
      while (this.bayGroup.children.length) this.bayGroup.remove(this.bayGroup.children[0]);

      const spacing = Math.min(1.55, 7.6 / Math.max(1, engine.openBays));
      const slotMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.35 });
      const stopMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
      for (let b = 0; b < engine.openBays; b++) {
        const bx = (b - (engine.openBays - 1) * 0.5) * spacing;
        const pad = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.85), slotMat);
        pad.rotation.x = -Math.PI * 0.5;
        pad.position.set(bx, 0.07, BAY_Z);
        this.bayGroup.add(pad);

        const stop = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 0.12), stopMat);
        stop.position.set(bx, 0.09, BAY_Z - 0.72);
        this.bayGroup.add(stop);

        const v = engine.bayVehicles[b];
        if (v && !this.hiddenBayIds.has(v.id)) {
          const clone = { ...v, dir: "U" };
          const vm = this._buildVehicleMesh(clone, false);
          vm.scale.setScalar(0.68);
          vm.rotation.y = 0.22;
          vm.position.set(bx, 0.06, BAY_Z);
          this.bayGroup.add(vm);

          for (let s = 0; s < v.capacity; s++) {
            const pip = new THREE.Mesh(
              new THREE.SphereGeometry(0.08, 8, 6),
              new THREE.MeshBasicMaterial({
                color: s < v.seatsFilled ? COLOR_HEX[v.color] : 0x1e293b,
              })
            );
            pip.position.set(bx + (s - (v.capacity - 1) * 0.5) * 0.18, 0.88, BAY_Z);
            this.bayGroup.add(pip);
          }
        }
      }
    }

    // 3. Sync Animated Walking Passengers along the Stationary Circular Walkway
    const activeIds = new Set();
    for (const p of engine.carousel) {
      activeIds.add(p.id);
      let node = this.passNodes.get(p.id);
      if (!node) {
        node = this._createWalkingPassengerNode(p);
        this.passGroup.add(node.grp);
        this.passNodes.set(p.id, node);
      }
      if (node.mixer) node.mixer.update(dt);
      node.grp.position.set(
        CAROUSEL_CENTER.x + Math.sin(p.angle) * CAROUSEL_RADIUS,
        0.13,
        CAROUSEL_CENTER.z + Math.cos(p.angle) * CAROUSEL_RADIUS
      );
      // Face forward along tangent walking direction
      node.grp.rotation.y = p.angle + Math.PI * 0.5;
    }

    for (const [pid, node] of this.passNodes.entries()) {
      if (!activeIds.has(pid)) {
        this.passGroup.remove(node.grp);
        this.passNodes.delete(pid);
      }
    }

    // 4. Visible Left & Right Metro Waiting Queues entering the Turnstile Gates
    const qSig =
      engine.leftQueue.slice(0, 4).join(",") +
      "|" +
      engine.rightQueue.slice(0, 4).join(",");
    if (qSig !== this.lastQueueSig) {
      this.lastQueueSig = qSig;
      while (this.queueGroup.children.length) {
        this.queueGroup.remove(this.queueGroup.children[0]);
      }
      for (let i = 0; i < Math.min(4, engine.leftQueue.length); i++) {
        const qn = this._createWalkingPassengerNode({ id: 1000 + i, color: engine.leftQueue[i] });
        qn.grp.position.set(-4.35 - i * 0.55, 0.04, CAROUSEL_CENTER.z);
        qn.grp.rotation.y = Math.PI * 0.5; // Facing right into the Left Metro Gate
        this.queueGroup.add(qn.grp);
      }
      for (let i = 0; i < Math.min(4, engine.rightQueue.length); i++) {
        const qn = this._createWalkingPassengerNode({ id: 2000 + i, color: engine.rightQueue[i] });
        qn.grp.position.set(4.35 + i * 0.55, 0.04, CAROUSEL_CENTER.z);
        qn.grp.rotation.y = -Math.PI * 0.5; // Facing left into the Right Metro Gate
        this.queueGroup.add(qn.grp);
      }
    }

    this.renderer.render(this.scene, this.camera);
  }
}
