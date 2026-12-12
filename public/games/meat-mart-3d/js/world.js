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
  radius = 1.35,
}) {
  const group = new THREE.Group();
  group.position.set(x, 0.06, z);

  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  const drawLabel = (mainText, subText, borderColor) => {
    ctx.clearRect(0, 0, 512, 512);

    // Translucent tinted glass pad
    ctx.fillStyle = "rgba(15, 23, 42, 0.54)";
    roundRect(ctx, 28, 28, 456, 456, 86);
    ctx.fill();

    // Crisp colored outer border
    ctx.lineWidth = 22;
    ctx.strokeStyle = borderColor;
    roundRect(ctx, 34, 34, 444, 444, 80);
    ctx.stroke();

    // Inner subtle highlight
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
    roundRect(ctx, 52, 52, 408, 408, 64);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Title with strong outline for maximum legibility
    ctx.font = "900 62px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.lineWidth = 12;
    ctx.strokeStyle = "rgba(2, 6, 23, 0.9)";
    const titleY = subText ? 190 : 256;
    ctx.strokeText(mainText, 256, titleY);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(mainText, 256, titleY);

    if (subText) {
      // Price / Action badge pill
      ctx.fillStyle = "rgba(2, 6, 23, 0.72)";
      roundRect(ctx, 112, 272, 288, 98, 46);
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#facc15";
      roundRect(ctx, 112, 272, 288, 98, 46);
      ctx.stroke();

      ctx.font = "900 64px system-ui, -apple-system, Segoe UI, sans-serif";
      ctx.fillStyle = "#fde047";
      ctx.fillText(subText, 256, 323);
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

/**
 * Floating 3D status sign above Coop & Sell Counter.
 */
export function createStatusBadge(initialTitle, initialSub, accent = "#facc15") {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 144;
  const ctx = canvas.getContext("2d");

  const draw = (line1, line2, border) => {
    ctx.clearRect(0, 0, 384, 144);
    ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
    roundRect(ctx, 8, 8, 368, 128, 32);
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = border;
    roundRect(ctx, 10, 10, 364, 124, 30);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "900 36px system-ui, sans-serif";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(line1, 192, 52);

    ctx.font = "800 30px system-ui, sans-serif";
    ctx.fillStyle = border;
    ctx.fillText(line2, 192, 98);
  };

  draw(initialTitle, initialSub, accent);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true })
  );
  sprite.scale.set(2.8, 1.05, 1);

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

/**
 * 3D Egg Carton with 4 stylized eggs inside.
 */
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

/**
 * 3D Harvested Corn Bundle for feeding Hens.
 */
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

  const huskMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    roughness: 0.7,
  });
  const husk = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.16, 0.34),
    huskMat
  );
  husk.position.set(-0.14, 0.12, 0);
  husk.castShadow = true;
  group.add(husk);

  return group;
}

function createMottledGrassTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#76b947";
  ctx.fillRect(0, 0, 512, 512);

  // Subtle organic patches for stylized low-poly farm feel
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
    // Coop -> Center -> Counter
    ctx.moveTo(125, 165);
    ctx.quadraticCurveTo(235, 175, 380, 210);
    // Corn Field (bottom-left corner) -> Coop Feed
    ctx.moveTo(95, 380);
    ctx.quadraticCurveTo(100, 290, 125, 225);
    // Corn Field -> Center upgrades
    ctx.moveTo(115, 385);
    ctx.quadraticCurveTo(230, 360, 325, 285);
    // Customer queue path
    ctx.moveTo(410, 210);
    ctx.lineTo(410, 485);
    ctx.stroke();
  };

  drawPaths("#b88e56", 64);
  drawPaths("#d7b079", 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildCourtyardEnvironment(scene, assets) {
  scene.background = new THREE.Color(0x9be2f8);
  scene.fog = new THREE.Fog(0x9be2f8, 30, 68);

  const hemi = new THREE.HemisphereLight(0xfffbeb, 0x3f6212, 0.98);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff7ed, 1.32);
  sun.position.set(14, 24, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 55;
  sun.shadow.camera.left = -18;
  sun.shadow.camera.right = 18;
  sun.shadow.camera.top = 18;
  sun.shadow.camera.bottom = -18;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  // Textured stylized grass
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(76, 76),
    new THREE.MeshStandardMaterial({
      map: createMottledGrassTexture(),
      roughness: 0.96,
    })
  );
  grass.rotation.x = -Math.PI / 2;
  grass.receiveShadow = true;
  scene.add(grass);

  // Soft curved dirt paths overlay
  const pathPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(32, 28),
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

  // 3D grass tufts around courtyard edges
  const tuftMat = new THREE.MeshStandardMaterial({
    color: 0x4d8c2a,
    roughness: 0.9,
  });
  const tuftPositions = [
    [-12, -9],
    [-11.5, 1.5],
    [-2.5, -8.5],
    [10.5, -8.5],
    [11, 4],
    [-11.5, 9.5],
    [2.5, 9.5],
    [11, -3],
  ];
  for (const [tx, tz] of tuftPositions) {
    const tuft = new THREE.Group();
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(
        new THREE.ConeGeometry(0.14, 0.55, 5),
        tuftMat
      );
      blade.position.set((b - 1) * 0.16, 0.25, (b % 2) * 0.12);
      blade.rotation.z = (b - 1) * 0.25;
      tuft.add(blade);
    }
    tuft.position.set(tx, 0, tz);
    scene.add(tuft);
  }

  // Wooden perimeter fences with gate opening for customers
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

  fenceSegment(-14.5, -12, 14.5, -12);
  fenceSegment(-14.5, -12, -14.5, 12);
  fenceSegment(14.5, -12, 14.5, 12);
  fenceSegment(-14.5, 12, 4.2, 12);
  fenceSegment(8.8, 12, 14.5, 12);

  // Decorative CC0 trees
  const treeSpots = [
    { key: "apple_tree", x: -16.8, z: -9.5 },
    { key: "pine", x: -17.0, z: 0 },
    { key: "apple_tree", x: -16.6, z: 9.2 },
    { key: "pine", x: 16.9, z: -10 },
    { key: "apple_tree", x: 16.8, z: -1 },
    { key: "pine", x: 16.9, z: 8.5 },
    { key: "pine", x: -8.5, z: -14.5 },
    { key: "apple_tree", x: 8.5, z: -14.5 },
  ];
  for (const spot of treeSpots) {
    const { scene: tree } = assets.spawn(spot.key);
    tree.position.set(spot.x, 0, spot.z);
    tree.rotation.y = (spot.x + spot.z) * 0.35;
    scene.add(tree);
  }
}

/**
 * Automated 3D Egg Conveyor Belt linking Coop Egg Pad to Sell Counter.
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
    0.26,
    (fromPos.z + toPos.z) / 2
  );
  trackGroup.rotation.y = angle;

  const railMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.4,
    roughness: 0.5,
  });
  const beltMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.6,
  });

  const bed = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.14, dist),
    railMat
  );
  bed.castShadow = true;
  trackGroup.add(bed);

  const belt = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.04, dist - 0.1),
    beltMat
  );
  belt.position.y = 0.08;
  trackGroup.add(belt);

  // Support legs
  const legGeo = new THREE.CylinderGeometry(0.07, 0.09, 0.26, 8);
  for (const zOff of [-dist * 0.35, 0, dist * 0.35]) {
    const leg = new THREE.Mesh(legGeo, railMat);
    leg.position.set(0, -0.14, zOff);
    trackGroup.add(leg);
  }

  group.add(trackGroup);

  const movingEggs = [];
  return {
    group,
    spawnEgg(golden) {
      const mesh = createEggMesh(golden);
      mesh.position.set(fromPos.x, 0.38, fromPos.z);
      group.add(mesh);
      movingEggs.push({ mesh, t: 0, golden });
    },
    update(dt, onArrive) {
      for (let i = movingEggs.length - 1; i >= 0; i--) {
        const item = movingEggs[i];
        item.t += dt / 1.1;
        if (item.t >= 1) {
          group.remove(item.mesh);
          movingEggs.splice(i, 1);
          onArrive(item.golden);
        } else {
          item.mesh.position.set(
            fromPos.x + dx * item.t,
            0.38 + Math.sin(item.t * Math.PI) * 0.08,
            fromPos.z + dz * item.t
          );
        }
      }
    },
  };
}

/**
 * Animated breadcrumb arrow trail on the ground + hovering target arrow.
 */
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
        const frac = ((idx / arrows.length) + time * 0.45) % 1;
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
