import * as THREE from "three";

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * High-DPI 512x512 translucent ground pad with crisp outlined typography and clear price text.
 */
export function createGroundPad({
  x,
  z,
  title,
  subtitle = "",
  accent = "#22c55e",
  radius = 1.32,
}) {
  const group = new THREE.Group();
  group.position.set(x, 0.06, z);

  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  const drawLabel = (mainText, subText, borderColor) => {
    ctx.clearRect(0, 0, 512, 512);

    ctx.fillStyle = "rgba(15, 23, 42, 0.56)";
    roundRect(ctx, 28, 28, 456, 456, 86);
    ctx.fill();

    ctx.lineWidth = 22;
    ctx.strokeStyle = borderColor;
    roundRect(ctx, 34, 34, 444, 444, 80);
    ctx.stroke();

    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
    roundRect(ctx, 52, 52, 408, 408, 64);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.font = "900 58px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.lineWidth = 12;
    ctx.strokeStyle = "rgba(2, 6, 23, 0.9)";
    const titleY = subText ? 186 : 256;
    ctx.strokeText(mainText, 256, titleY);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(mainText, 256, titleY);

    if (subText) {
      ctx.fillStyle = "rgba(2, 6, 23, 0.76)";
      roundRect(ctx, 108, 270, 296, 98, 46);
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#facc15";
      roundRect(ctx, 108, 270, 296, 98, 46);
      ctx.stroke();

      ctx.font = "900 60px system-ui, -apple-system, Segoe UI, sans-serif";
      ctx.fillStyle = "#fde047";
      ctx.fillText(subText, 256, 321);
    }
  };

  drawLabel(title, subtitle, accent);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  const baseMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    })
  );
  baseMesh.renderOrder = 2;
  baseMesh.rotation.x = -Math.PI / 2;
  group.add(baseMesh);

  const ringGeo = new THREE.RingGeometry(radius * 0.95, radius * 1.1, 44);
  const ringMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(accent),
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.01;
  group.add(ringMesh);

  return {
    group,
    radius,
    setProgress(p) {
      const clamped = Math.max(0, Math.min(1, p));
      ringMat.opacity = 0.3 + clamped * 0.7;
      ringMesh.scale.setScalar(1 + clamped * 0.16);
    },
    updateText(nextTitle, nextSub, nextAccent = accent) {
      drawLabel(nextTitle, nextSub, nextAccent);
      texture.needsUpdate = true;
      ringMat.color.set(nextAccent);
    },
  };
}

export function createStatusBadge(initialTitle, initialSub, accent = "#facc15") {
  const canvas = document.createElement("canvas");
  canvas.width = 400;
  canvas.height = 148;
  const ctx = canvas.getContext("2d");

  const draw = (line1, line2, border) => {
    ctx.clearRect(0, 0, 400, 148);
    ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
    roundRect(ctx, 8, 8, 384, 132, 32);
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = border;
    roundRect(ctx, 10, 10, 380, 128, 30);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "900 34px system-ui, sans-serif";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(line1, 200, 52);

    ctx.font = "800 28px system-ui, sans-serif";
    ctx.fillStyle = border;
    ctx.fillText(line2, 200, 100);
  };

  draw(initialTitle, initialSub, accent);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true })
  );
  sprite.scale.set(2.9, 1.08, 1);

  let lastKey = `${initialTitle}|${initialSub}|${accent}`;
  return {
    sprite,
    update(line1, line2, border = accent) {
      const nextKey = `${line1}|${line2}|${border}`;
      if (nextKey === lastKey) return;
      lastKey = nextKey;
      draw(line1, line2, border);
      tex.needsUpdate = true;
    },
  };
}

export function createEggMesh(golden = false) {
  const group = new THREE.Group();
  const carton = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.14, 0.44),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 })
  );
  carton.castShadow = true;
  group.add(carton);

  const eggMat = new THREE.MeshStandardMaterial({
    color: golden ? 0xfacc15 : 0xfffbeb,
    emissive: golden ? 0xd97706 : 0x000000,
    emissiveIntensity: golden ? 0.25 : 0,
    roughness: 0.3,
  });
  const eggGeo = new THREE.SphereGeometry(0.11, 12, 10);
  eggGeo.scale(1, 1.35, 1);

  for (const [ex, ez] of [
    [-0.14, -0.1],
    [0.14, -0.1],
    [-0.14, 0.1],
    [0.14, 0.1],
  ]) {
    const egg = new THREE.Mesh(eggGeo, eggMat);
    egg.position.set(ex, 0.14, ez);
    egg.castShadow = true;
    group.add(egg);
  }
  return group;
}

export function createCornMesh() {
  const group = new THREE.Group();
  const cob = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.14, 0.56, 10),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 })
  );
  cob.rotation.z = Math.PI / 2;
  cob.position.y = 0.12;
  cob.castShadow = true;
  group.add(cob);

  const husk = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.16, 0.34),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.7 })
  );
  husk.position.set(-0.14, 0.12, 0);
  husk.castShadow = true;
  group.add(husk);
  return group;
}

export function createBreakfastMesh(golden = false) {
  const group = new THREE.Group();
  const plate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.28, 0.06, 16),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 })
  );
  plate.castShadow = true;
  group.add(plate);

  const white = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.2, 0.04, 14),
    new THREE.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.4 })
  );
  white.position.set(-0.04, 0.05, 0);
  group.add(white);

  const yolk = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 12, 10),
    new THREE.MeshStandardMaterial({
      color: golden ? 0xf59e0b : 0xfacc15,
      emissive: golden ? 0xb45309 : 0x000000,
      emissiveIntensity: 0.25,
    })
  );
  yolk.scale.set(1, 0.55, 1);
  yolk.position.set(-0.04, 0.08, 0);
  group.add(yolk);

  const toast = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.05, 0.16),
    new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 })
  );
  toast.position.set(0.13, 0.06, 0.06);
  toast.rotation.y = 0.4;
  group.add(toast);
  return group;
}

function createMottledGrassTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#76b947";
  ctx.fillRect(0, 0, 512, 512);

  const patches = ["#6aad3d", "#84c752", "#65a33a", "#8fd15e"];
  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = patches[i % patches.length];
    ctx.globalAlpha = 0.28;
    const x = (Math.sin(i * 73.1) * 0.5 + 0.5) * 512;
    const y = (Math.cos(i * 41.7) * 0.5 + 0.5) * 512;
    const r = 10 + (i % 24);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDirtPathTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  ctx.clearRect(0, 0, 512, 512);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const drawPaths = (stroke, width) => {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.beginPath();
    // Top-Left Coop -> Top-Right Egg Market
    ctx.moveTo(135, 165);
    ctx.quadraticCurveTo(256, 175, 385, 170);
    // Top-Left Coop -> Bottom-Left Corn Land
    ctx.moveTo(125, 185);
    ctx.quadraticCurveTo(108, 290, 115, 395);
    // Bottom-Left Corn Land -> Center -> Bottom-Right Cafe
    ctx.moveTo(125, 395);
    ctx.quadraticCurveTo(256, 350, 395, 390);
    // Center cross link from Top-Right Market -> Bottom-Right Cafe
    ctx.moveTo(380, 185);
    ctx.quadraticCurveTo(360, 290, 385, 385);
    ctx.stroke();
  };

  drawPaths("#b88e56", 58);
  drawPaths("#d7b079", 46);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildCourtyardEnvironment(scene, assets) {
  scene.background = new THREE.Color(0x9be2f8);
  scene.fog = new THREE.Fog(0x9be2f8, 34, 76);

  const hemi = new THREE.HemisphereLight(0xfffbeb, 0x3f6212, 0.98);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff7ed, 1.32);
  sun.position.set(16, 26, 15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 62;
  sun.shadow.camera.left = -20;
  sun.shadow.camera.right = 20;
  sun.shadow.camera.top = 20;
  sun.shadow.camera.bottom = -20;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(86, 86),
    new THREE.MeshStandardMaterial({
      map: createMottledGrassTexture(),
      roughness: 0.96,
    })
  );
  grass.rotation.x = -Math.PI / 2;
  grass.receiveShadow = true;
  scene.add(grass);

  const pathPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 28),
    new THREE.MeshStandardMaterial({
      map: createDirtPathTexture(),
      transparent: true,
      roughness: 0.92,
      depthWrite: false,
    })
  );
  pathPlane.rotation.x = -Math.PI / 2;
  pathPlane.position.y = 0.012;
  pathPlane.receiveShadow = true;
  scene.add(pathPlane);

  // Decorative rocks & grass tufts
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    flatShading: true,
    roughness: 0.9,
  });
  for (const [rx, rz, rs] of [
    [-13.5, -10.5, 0.7],
    [13.5, -10.2, 0.8],
    [-13.8, 1.5, 0.6],
    [13.8, 2.2, 0.75],
  ]) {
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(rs, 0),
      rockMat
    );
    rock.position.set(rx, rs * 0.45, rz);
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);
  }

  // Wooden perimeter fences
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x925427,
    roughness: 0.85,
  });
  const fenceSegment = (x1, z1, x2, z2) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const posts = Math.max(2, Math.round(len / 2.2));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 1.05, 0.22),
        woodMat
      );
      post.position.set(x1 + dx * t, 0.52, z1 + dz * t);
      post.castShadow = true;
      post.receiveShadow = true;
      scene.add(post);
    }
    for (const h of [0.38, 0.78]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(len, 0.1, 0.09),
        woodMat
      );
      rail.position.set((x1 + x2) / 2, h, (z1 + z2) / 2);
      rail.rotation.y = -Math.atan2(dz, dx);
      rail.castShadow = true;
      scene.add(rail);
    }
  };

  fenceSegment(-16, -13.5, 16, -13.5);
  fenceSegment(-16, -13.5, -16, 13.5);
  fenceSegment(16, -13.5, 16, 13.5);
  fenceSegment(-16, 13.5, 16, 13.5);

  const treeSpots = [
    { key: "apple_tree", x: -18.2, z: -10.5 },
    { key: "pine", x: -18.4, z: -1 },
    { key: "apple_tree", x: -18.0, z: 9.5 },
    { key: "pine", x: 18.4, z: -10.5 },
    { key: "apple_tree", x: 18.2, z: -0.5 },
    { key: "pine", x: 18.4, z: 9.5 },
    { key: "pine", x: -9.5, z: -16.0 },
    { key: "apple_tree", x: -1.5, z: -16.2 },
    { key: "apple_tree", x: 8.5, z: -16.0 },
  ];
  for (const spot of treeSpots) {
    const { scene: tree } = assets.spawn(spot.key);
    tree.position.set(spot.x, 0, spot.z);
    tree.rotation.y = (spot.x + spot.z) * 0.35;
    scene.add(tree);
  }
}

function createChevronBeltTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#1e293b";
  ctx.fillRect(0, 0, 128, 256);

  ctx.strokeStyle = "#f59e0b";
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  for (let y = 16; y < 256; y += 44) {
    ctx.beginPath();
    ctx.moveTo(22, y + 18);
    ctx.lineTo(64, y);
    ctx.lineTo(106, y + 18);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Industrial Factory Roller Conveyor:
 * steel C-channel rails, legs, spinning metal rollers, animated chevron tread,
 * and Egg Cartons riding smoothly across.
 */
export function createEggConveyor(fromPos, toPos) {
  const group = new THREE.Group();
  const dx = toPos.x - fromPos.x;
  const dz = toPos.z - fromPos.z;
  const dist = Math.hypot(dx, dz);
  const angle = Math.atan2(dx, dz);

  const trackGroup = new THREE.Group();
  trackGroup.position.set(
    (fromPos.x + toPos.x) / 2,
    0.48,
    (fromPos.z + toPos.z) / 2
  );
  trackGroup.rotation.y = angle;

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    metalness: 0.65,
    roughness: 0.35,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.55,
    roughness: 0.45,
  });

  // Left & right metallic side rails
  const railGeo = new THREE.BoxGeometry(0.11, 0.24, dist);
  for (const xOff of [-0.52, 0.52]) {
    const rail = new THREE.Mesh(railGeo, steelMat);
    rail.position.set(xOff, 0.04, 0);
    rail.castShadow = true;
    trackGroup.add(rail);
  }

  // Animated scrolling chevron belt surface
  const beltTex = createChevronBeltTexture();
  beltTex.repeat.set(1, Math.max(2, Math.round(dist * 0.9)));
  const beltSurface = new THREE.Mesh(
    new THREE.BoxGeometry(0.88, 0.05, dist - 0.1),
    new THREE.MeshStandardMaterial({ map: beltTex, roughness: 0.65 })
  );
  beltSurface.position.y = 0.06;
  beltSurface.receiveShadow = true;
  trackGroup.add(beltSurface);

  // Spinning cylindrical rollers underneath & along edges
  const rollerGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.96, 10);
  rollerGeo.rotateZ(Math.PI / 2);
  const rollerMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.75,
    roughness: 0.25,
  });
  const rollers = [];
  const rollerCount = Math.max(4, Math.floor(dist / 0.75));
  for (let i = 0; i <= rollerCount; i++) {
    const rz = -dist / 2 + 0.3 + (i / rollerCount) * (dist - 0.6);
    const roller = new THREE.Mesh(rollerGeo, rollerMat);
    roller.position.set(0, -0.02, rz);
    trackGroup.add(roller);
    rollers.push(roller);
  }

  // Support legs
  const legGeo = new THREE.CylinderGeometry(0.07, 0.08, 0.48, 8);
  const legCount = 4;
  for (let i = 0; i < legCount; i++) {
    const lz = -dist * 0.42 + (i / (legCount - 1)) * (dist * 0.84);
    for (const lx of [-0.46, 0.46]) {
      const leg = new THREE.Mesh(legGeo, darkSteelMat);
      leg.position.set(lx, -0.24, lz);
      leg.castShadow = true;
      trackGroup.add(leg);
    }
  }

  group.add(trackGroup);

  const movingEggs = [];
  return {
    group,
    spawnEgg(golden) {
      const mesh = createEggMesh(golden);
      mesh.position.set(fromPos.x, 0.62, fromPos.z);
      group.add(mesh);
      movingEggs.push({ mesh, t: 0, golden });
    },
    update(dt, onArrive) {
      beltTex.offset.y -= dt * 1.65;
      for (const r of rollers) {
        r.rotation.x += dt * 7.5;
      }

      for (let i = movingEggs.length - 1; i >= 0; i--) {
        const item = movingEggs[i];
        item.t += dt / 1.05;
        if (item.t >= 1) {
          group.remove(item.mesh);
          movingEggs.splice(i, 1);
          onArrive(item.golden);
        } else {
          item.mesh.position.set(
            fromPos.x + dx * item.t,
            0.62,
            fromPos.z + dz * item.t
          );
        }
      }
    },
  };
}

export function createGroundTrail() {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.5,
  });

  const arrows = [];
  for (let i = 0; i < 4; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.5, 4), mat);
    cone.rotation.x = Math.PI / 2;
    group.add(cone);
    arrows.push(cone);
  }

  const beacon = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.85, 6), mat);
  beacon.rotation.x = Math.PI;
  group.add(beacon);

  return {
    group,
    update(time, fromPos, targetPos, visible) {
      group.visible = visible;
      if (!visible || !targetPos) return;

      const dx = targetPos.x - fromPos.x;
      const dz = targetPos.z - fromPos.z;
      const dist = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);

      arrows.forEach((arrow, idx) => {
        if (dist < 2.2) {
          arrow.visible = false;
          return;
        }
        arrow.visible = true;
        const frac = (idx / arrows.length + time * 0.45) % 1;
        const stepDist = 1.2 + frac * Math.max(0, dist - 2.0);
        arrow.position.set(
          fromPos.x + (dx / dist) * stepDist,
          0.22,
          fromPos.z + (dz / dist) * stepDist
        );
        arrow.rotation.y = yaw;
      });

      beacon.position.set(
        targetPos.x,
        2.35 + Math.sin(time * 5.2) * 0.25,
        targetPos.z
      );
      beacon.rotation.y = time * 2.2;
    },
  };
}
