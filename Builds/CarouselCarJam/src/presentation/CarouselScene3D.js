import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { LOT_SIZE } from "../core/Levels.mjs";

const COLOR_HEX = {
  red: 0xef4444,
  blue: 0x0ea5e9,
  green: 0x10b981,
  yellow: 0xfacc15,
  purple: 0xa855f7,
};

const CAROUSEL_CENTER = new THREE.Vector3(0, 0, -5.0);
const CAROUSEL_RADIUS = 2.25;
const BAY_Z = -1.75;
const LOT_ORIGIN_Z = 0.65; // Row 0..5 -> Z = 0.65 .. 5.65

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

function makeCarouselRingTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#334155";
  ctx.beginPath();
  ctx.arc(256, 256, 250, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#64748b";
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(256, 256, 240, 0, Math.PI * 2);
  ctx.stroke();

  // Inner roundabout island
  ctx.fillStyle = "#475569";
  ctx.beginPath();
  ctx.arc(256, 256, 126, 0, Math.PI * 2);
  ctx.fill();

  // Glowing cyan rotation arrows along the ring
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 10;
  for (let i = 0; i < 4; i++) {
    const a0 = i * (Math.PI * 0.5) + 0.25;
    const a1 = a0 + 0.95;
    ctx.beginPath();
    ctx.arc(256, 256, 184, a0, a1);
    ctx.stroke();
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
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcbd5e1);

    this.camera = new THREE.PerspectiveCamera(42, 9 / 16, 0.1, 80);
    this.camera.position.set(0, 14.8, 9.6);
    this.camera.lookAt(0, 0, 0.25);

    this.raycaster = new THREE.Raycaster();
    this.arrowMat = new THREE.MeshBasicMaterial({ map: makeArrowTexture(), transparent: true });
    this.wheelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });
    this.glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.65 });

    // Optional .glb templates loaded automatically if dropped into ./assets/models/
    this.glbTemplates = { car: null, van: null, passenger: null };
    this._loadOptionalGlbModels();

    this._setupLights();
    this._setupEnvironment();

    this.lotGroup = new THREE.Group();
    this.bayGroup = new THREE.Group();
    this.passGroup = new THREE.Group();
    this.lotMeshes = new Map();
    this.scene.add(this.lotGroup, this.bayGroup, this.passGroup);

    this.shakeVehicleId = null;
    this.shakeTimer = 0;
    this.lastLotSig = "";
    this.lastBaySig = "";
  }

  _loadOptionalGlbModels() {
    const loader = new GLTFLoader();
    fetch("./assets/models/manifest.json")
      .then((res) => (res.ok ? res.json() : { models: [] }))
      .then((data) => {
        for (const key of data.models || []) {
          loader.load(`./assets/models/${key}.glb`, (gltf) => {
            this.glbTemplates[key] = gltf.scene;
            this.lastLotSig = "";
            this.lastBaySig = "";
          });
        }
      })
      .catch(() => {});
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xffffff, 0x475569, 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.35);
    sun.position.set(-7, 16, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -8;
    sun.shadow.camera.right = 8;
    sun.shadow.camera.top = 10;
    sun.shadow.camera.bottom = -10;
    this.scene.add(sun);
  }

  _setupEnvironment() {
    // Plaza ground
    const plaza = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 28),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.85 })
    );
    plaza.rotation.x = -Math.PI * 0.5;
    plaza.position.y = -0.05;
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    // Upper Rotating Carousel Ring
    const ringMat = new THREE.MeshStandardMaterial({
      map: makeCarouselRingTexture(),
      roughness: 0.5,
      metalness: 0.25,
    });
    this.carouselDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(CAROUSEL_RADIUS + 0.55, CAROUSEL_RADIUS + 0.6, 0.2, 32),
      ringMat
    );
    this.carouselDisc.position.copy(CAROUSEL_CENTER);
    this.carouselDisc.position.y = 0.06;
    this.carouselDisc.receiveShadow = true;
    this.scene.add(this.carouselDisc);

    // Left & Right Passenger Entry Gate Arches
    const gateMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 });
    for (const gx of [-3.6, 3.6]) {
      const arch = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.9, 1.1), gateMat);
      arch.position.set(gx, 0.45, CAROUSEL_CENTER.z);
      arch.castShadow = true;
      this.scene.add(arch);
    }

    // Glowing Front Boarding Gate Zone (Z = CAROUSEL_CENTER.z + CAROUSEL_RADIUS)
    const zoneMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.52,
    });
    const zonePad = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.08, 0.85), zoneMat);
    zonePad.position.set(0, 0.12, CAROUSEL_CENTER.z + CAROUSEL_RADIUS + 0.25);
    this.scene.add(zonePad);

    // Middle Asphalt Curb for Waiting Bays
    const curb = new THREE.Mesh(
      new THREE.BoxGeometry(8.8, 0.12, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.75 })
    );
    curb.position.set(0, 0.0, BAY_Z);
    curb.receiveShadow = true;
    this.scene.add(curb);

    // Lower Jammed Parking Lot Asphalt + Grid Lines
    const lotAsphalt = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 0.1, 6.8),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.82 })
    );
    lotAsphalt.position.set(0, -0.01, LOT_ORIGIN_Z + 2.5);
    lotAsphalt.receiveShadow = true;
    this.scene.add(lotAsphalt);

    const lineMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.45 });
    for (let i = 0; i <= LOT_SIZE; i++) {
      const h = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 0.04), lineMat);
      h.rotation.x = -Math.PI * 0.5;
      h.position.set(0, 0.045, LOT_ORIGIN_Z - 0.5 + i);
      this.scene.add(h);

      const v = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 6.2), lineMat);
      v.rotation.x = -Math.PI * 0.5;
      v.position.set(-3.0 + i, 0.045, LOT_ORIGIN_Z + 2.5);
      this.scene.add(v);
    }
  }

  _buildVehicleMesh(v, showArrow = true) {
    const grp = new THREE.Group();
    const colorHex = COLOR_HEX[v.color] || 0xffffff;
    const template = this.glbTemplates[v.type];

    if (template) {
      const clone = template.clone(true);
      clone.traverse((node) => {
        if (node.isMesh) {
          node.castShadow = true;
          node.material = node.material.clone();
          if (node.material.color) node.material.color.setHex(colorHex);
        }
      });
      grp.add(clone);
    } else {
      const isVan = v.type === "van";
      const length = v.len * 0.92;
      const width = 0.76;
      const bodyMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: 0.28,
        metalness: 0.25,
      });

      const chassis = new THREE.Mesh(new THREE.BoxGeometry(width, 0.36, length), bodyMat);
      chassis.position.y = 0.24;
      chassis.castShadow = true;
      grp.add(chassis);

      const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(width * 0.84, isVan ? 0.32 : 0.24, length * (isVan ? 0.78 : 0.56)),
        this.glassMat
      );
      cabin.position.set(0, 0.52, isVan ? 0 : -0.05);
      cabin.castShadow = true;
      grp.add(cabin);

      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(width * 0.78, 0.06, length * (isVan ? 0.74 : 0.48)),
        bodyMat
      );
      roof.position.set(0, isVan ? 0.69 : 0.65, isVan ? 0 : -0.05);
      grp.add(roof);

      for (const wx of [-0.36, 0.36]) {
        for (const wz of [-length * 0.32, length * 0.32]) {
          const w = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 10), this.wheelMat);
          w.rotation.z = Math.PI * 0.5;
          w.position.set(wx, 0.14, wz);
          grp.add(w);
        }
      }

      if (showArrow) {
        const arrow = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.55), this.arrowMat);
        arrow.rotation.x = -Math.PI * 0.5;
        arrow.position.set(0, isVan ? 0.73 : 0.69, isVan ? 0 : -0.05);
        grp.add(arrow);
      }
    }

    // Orient forward (+Z local arrow) to dir (U=-Z, D=+Z, L=-X, R=+X)
    const dirAngles = { D: 0, R: Math.PI * 0.5, U: Math.PI, L: -Math.PI * 0.5 };
    grp.rotation.y = dirAngles[v.dir] ?? 0;
    return grp;
  }

  _buildPassengerMesh(color) {
    const grp = new THREE.Group();
    const colorHex = COLOR_HEX[color] || 0xffffff;
    if (this.glbTemplates.passenger) {
      const clone = this.glbTemplates.passenger.clone(true);
      clone.traverse((n) => {
        if (n.isMesh) {
          n.castShadow = true;
          n.material = n.material.clone();
          n.material.color.setHex(colorHex);
        }
      });
      grp.add(clone);
      return grp;
    }

    const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35, metalness: 0.15 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.42, 10), mat);
    body.position.y = 0.25;
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), mat);
    head.position.y = 0.56;
    head.castShadow = true;
    grp.add(body, head);
    return grp;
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

  syncState(engine, dt, elapsed) {
    this.carouselDisc.rotation.y = elapsed * engine.rotationSpeed;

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
        const baseX = avgC - 2.5;
        const baseZ = LOT_ORIGIN_Z + avgR;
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

    // 2. Sync Waiting Bays
    const baySig = `${engine.openBays}|` + engine.bayVehicles
      .slice(0, engine.openBays)
      .map((v) => (v ? `${v.id}_${v.seatsFilled}` : "_"))
      .join("|");
    if (baySig !== this.lastBaySig) {
      this.lastBaySig = baySig;
      while (this.bayGroup.children.length) this.bayGroup.remove(this.bayGroup.children[0]);

      const spacing = Math.min(1.55, 7.6 / Math.max(1, engine.openBays));
      const slotMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.35 });
      for (let b = 0; b < engine.openBays; b++) {
        const bx = (b - (engine.openBays - 1) * 0.5) * spacing;
        const pad = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.85), slotMat);
        pad.rotation.x = -Math.PI * 0.5;
        pad.position.set(bx, 0.07, BAY_Z);
        this.bayGroup.add(pad);

        const v = engine.bayVehicles[b];
        if (v) {
          const clone = { ...v, dir: "U" };
          const vm = this._buildVehicleMesh(clone, false);
          vm.scale.setScalar(0.68);
          vm.rotation.y = 0.22; // Angled parking bay pose
          vm.position.set(bx, 0.06, BAY_Z);
          this.bayGroup.add(vm);

          // Seat progress pips floating above parked car
          for (let s = 0; s < v.capacity; s++) {
            const pip = new THREE.Mesh(
              new THREE.SphereGeometry(0.08, 8, 6),
              new THREE.MeshBasicMaterial({
                color: s < v.seatsFilled ? COLOR_HEX[v.color] : 0x1e293b,
              })
            );
            pip.position.set(bx + (s - (v.capacity - 1) * 0.5) * 0.18, 0.85, BAY_Z);
            this.bayGroup.add(pip);
          }
        }
      }
    }

    // 3. Sync Rotating Carousel + Incoming Gate Passengers
    while (this.passGroup.children.length) this.passGroup.remove(this.passGroup.children[0]);
    for (const p of engine.carousel) {
      const pm = this._buildPassengerMesh(p.color);
      pm.position.set(
        CAROUSEL_CENTER.x + Math.sin(p.angle) * CAROUSEL_RADIUS,
        0.16,
        CAROUSEL_CENTER.z + Math.cos(p.angle) * CAROUSEL_RADIUS
      );
      this.passGroup.add(pm);
    }

    // Preview up to 4 waiting passengers outside Left & Right Gates
    for (let i = 0; i < Math.min(4, engine.leftQueue.length); i++) {
      const pm = this._buildPassengerMesh(engine.leftQueue[i]);
      pm.position.set(-4.15 - i * 0.45, 0.05, CAROUSEL_CENTER.z);
      this.passGroup.add(pm);
    }
    for (let i = 0; i < Math.min(4, engine.rightQueue.length); i++) {
      const pm = this._buildPassengerMesh(engine.rightQueue[i]);
      pm.position.set(4.15 + i * 0.45, 0.05, CAROUSEL_CENTER.z);
      this.passGroup.add(pm);
    }

    this.renderer.render(this.scene, this.camera);
  }
}
