import * as THREE from "three";
import { BOARD_SIZE } from "../core/Shapes.mjs";
import {
  getBevelFaceTexture,
  getEnvReflectionTexture,
  getSymbolDecalTexture,
} from "./RoyalTextures.js";

const CELL_STEP = 1.0;
const HALF_BOARD = (BOARD_SIZE - 1) * 0.5; // 3.5
const TRAY_Z = 5.45;
const TRAY_XS = [-2.95, -0.95, 1.05];
const BOMB_X = 3.05;

function makeBeveledCubeGeometry(size = 0.76, depth = 0.36, bevel = 0.08, radius = 0.1) {
  const half = size * 0.5 - bevel;
  const s = new THREE.Shape();
  s.moveTo(-half + radius, -half);
  s.lineTo(half - radius, -half);
  s.quadraticCurveTo(half, -half, half, -half + radius);
  s.lineTo(half, half - radius);
  s.quadraticCurveTo(half, half, half - radius, half);
  s.lineTo(-half + radius, half);
  s.quadraticCurveTo(-half, half, -half, half - radius);
  s.lineTo(-half, -half + radius);
  s.quadraticCurveTo(-half, -half, -half + radius, -half);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
  });
  geo.rotateX(-Math.PI * 0.5);
  geo.center();
  return geo;
}

export class RoyalScene3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    this.scene = new THREE.Scene();
    this.scene.environment = getEnvReflectionTexture();

    this.camera = new THREE.PerspectiveCamera(40, 9 / 16, 0.1, 80);
    this.camera.position.set(0, 17.6, 4.2);
    this.camera.lookAt(0, 0, 1.45);

    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.75);

    this.cubeGeo = makeBeveledCubeGeometry(0.84, 0.34, 0.075, 0.11);
    this.decalGeo = new THREE.PlaneGeometry(0.68, 0.68);
    this.debrisGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);

    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy() || 4);
    this.cubeMats = {
      gold: new THREE.MeshStandardMaterial({
        map: getBevelFaceTexture("gold", aniso),
        roughness: 0.22,
        metalness: 0.45,
      }),
      emerald: new THREE.MeshStandardMaterial({
        map: getBevelFaceTexture("emerald", aniso),
        roughness: 0.2,
        metalness: 0.35,
      }),
      crimson: new THREE.MeshStandardMaterial({
        map: getBevelFaceTexture("crimson", aniso),
        roughness: 0.22,
        metalness: 0.35,
      }),
      obsidian: new THREE.MeshStandardMaterial({
        map: getBevelFaceTexture("obsidian", aniso),
        roughness: 0.28,
        metalness: 0.55,
      }),
    };

    this.decalMats = {
      A: new THREE.MeshBasicMaterial({ map: getSymbolDecalTexture("A", aniso), transparent: true }),
      K: new THREE.MeshBasicMaterial({ map: getSymbolDecalTexture("K", aniso), transparent: true }),
      Q: new THREE.MeshBasicMaterial({ map: getSymbolDecalTexture("Q", aniso), transparent: true }),
    };

    this._setupLights();
    this._setupBoardAndTrayDock();

    this.boardGroup = new THREE.Group();
    this.ghostGroup = new THREE.Group();
    this.trayGroup = new THREE.Group();
    this.dragGroup = new THREE.Group();
    this.vfxGroup = new THREE.Group();
    this.scene.add(this.boardGroup, this.ghostGroup, this.trayGroup, this.dragGroup, this.vfxGroup);

    this.beams = [];
    this.debris = [];
    this.bombSparks = [];
    this.lastBoardSig = "";
    this.lastTraySig = "";
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xfef9c3, 0x064e3b, 0.95);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfffbeb, 1.55);
    key.position.set(-5, 14, -4);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x38bdf8, 0.75);
    rim.position.set(6, 9, 8);
    this.scene.add(rim);
  }

  _setupBoardAndTrayDock() {
    // Obsidian Base Plate + Gold Outer Frame
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      roughness: 0.28,
      metalness: 0.78,
    });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(8.56, 0.28, 8.56), frameMat);
    frame.position.set(0, -0.22, 0);
    this.scene.add(frame);

    const boardMat = new THREE.MeshStandardMaterial({
      color: 0x07131b,
      roughness: 0.65,
      metalness: 0.2,
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(8.12, 0.28, 8.12), boardMat);
    base.position.set(0, -0.18, 0);
    this.scene.add(base);

    // 8x8 Subtle Checkered Cells
    const cellA = new THREE.MeshStandardMaterial({ color: 0x0d1f2b, roughness: 0.6, metalness: 0.2 });
    const cellB = new THREE.MeshStandardMaterial({ color: 0x091620, roughness: 0.6, metalness: 0.2 });
    const cellGeo = new THREE.PlaneGeometry(0.92, 0.92);
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const m = new THREE.Mesh(cellGeo, (r + c) % 2 === 0 ? cellA : cellB);
        m.rotation.x = -Math.PI * 0.5;
        m.position.set(c - HALF_BOARD, -0.03, r - HALF_BOARD);
        this.scene.add(m);
      }
    }

    // Bottom 3-Slot Tray Dock + Bomb Rescue Pedestal
    const dockMat = new THREE.MeshStandardMaterial({ color: 0x091620, roughness: 0.55, metalness: 0.3 });
    const dockTrimMat = new THREE.MeshStandardMaterial({ color: 0xb48a28, roughness: 0.3, metalness: 0.75 });
    for (const tx of TRAY_XS) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.14, 1.85), dockMat);
      pad.position.set(tx, -0.22, TRAY_Z);
      this.scene.add(pad);
      const rim = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.08, 1.93), dockTrimMat);
      rim.position.set(tx, -0.26, TRAY_Z);
      this.scene.add(rim);
    }

    const bombPad = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.16, 1.85), dockMat);
    bombPad.position.set(BOMB_X, -0.22, TRAY_Z);
    this.scene.add(bombPad);
    const bombRim = new THREE.Mesh(new THREE.BoxGeometry(1.63, 0.08, 1.93), new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0x78350f,
      emissiveIntensity: 0.5,
      metalness: 0.65,
      roughness: 0.3,
    }));
    bombRim.position.set(BOMB_X, -0.26, TRAY_Z);
    this.scene.add(bombRim);
  }

  _createBlockMesh(colorKey, symbol, scale = 1.0, opacity = 1.0) {
    const grp = new THREE.Group();
    const mat =
      opacity < 1
        ? new THREE.MeshStandardMaterial({
            map: this.cubeMats[colorKey]?.map,
            transparent: true,
            opacity,
            roughness: 0.25,
          })
        : this.cubeMats[colorKey] || this.cubeMats.gold;

    const cube = new THREE.Mesh(this.cubeGeo, mat);
    cube.position.y = 0.24;
    grp.add(cube);

    if (symbol === "BOMB") {
      const bomb = new THREE.Mesh(
        new THREE.SphereGeometry(0.27, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.75, roughness: 0.25 })
      );
      bomb.position.y = 0.62;
      grp.add(bomb);

      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.11, 0.1, 10),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.8, roughness: 0.2 })
      );
      collar.position.set(0.08, 0.86, -0.04);
      collar.rotation.z = -0.35;
      grp.add(collar);

      const spark = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.11, 0),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      spark.position.set(0.16, 0.98, -0.06);
      grp.add(spark);
      this.bombSparks.push(spark);
    } else if (symbol && this.decalMats[symbol]) {
      const decal = new THREE.Mesh(this.decalGeo, this.decalMats[symbol]);
      decal.rotation.x = -Math.PI * 0.5;
      decal.position.y = 0.505;
      grp.add(decal);
    }

    grp.scale.setScalar(scale);
    return grp;
  }

  resize(width, height) {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  _ndcFromEvent(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * 2 - 1,
      y: -((clientY - rect.top) / rect.height) * 2 + 1,
    };
  }

  pickTrayIndex(clientX, clientY) {
    const ndc = this._ndcFromEvent(clientX, clientY);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hit)) return null;
    if (hit.z < TRAY_Z - 1.25 || hit.z > TRAY_Z + 1.25) return null;

    for (let i = 0; i < 3; i++) {
      if (Math.abs(hit.x - TRAY_XS[i]) <= 0.96) return i;
    }
    if (Math.abs(hit.x - BOMB_X) <= 0.92) return -1;
    return null;
  }

  screenToBoard(clientX, clientY, piece, isTouch) {
    const ndc = this._ndcFromEvent(clientX, clientY);
    this.raycaster.setFromCamera(ndc, this.camera);
    const groundHit = new THREE.Vector3();
    const dragHit = new THREE.Vector3();
    this.raycaster.ray.intersectPlane(this.groundPlane, groundHit);
    this.raycaster.ray.intersectPlane(this.dragPlane, dragHit);

    const liftZ = isTouch ? -1.45 : 0;
    const worldX = groundHit.x;
    const worldZ = groundHit.z + liftZ;

    const originX = worldX - (piece.width - 1) * 0.5;
    const originZ = worldZ - (piece.height - 1) * 0.5;
    const c = Math.round(originX + HALF_BOARD);
    const r = Math.round(originZ + HALF_BOARD);
    return {
      r,
      c,
      dragWorldX: dragHit.x,
      dragWorldZ: dragHit.z + liftZ,
    };
  }

  syncBoard(grid) {
    let sig = "";
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const cell = grid[r][c];
        sig += cell ? `${cell.color[0]}${cell.isBombTile ? "B" : cell.symbol || "_"}` : ".";
      }
    }
    if (sig === this.lastBoardSig) return;
    this.lastBoardSig = sig;

    while (this.boardGroup.children.length) this.boardGroup.remove(this.boardGroup.children[0]);
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const cell = grid[r][c];
        if (!cell) continue;
        const m = this._createBlockMesh(
          cell.color,
          cell.isBombTile ? "BOMB" : cell.symbol,
          1.0
        );
        m.position.set(c - HALF_BOARD, 0, r - HALF_BOARD);
        this.boardGroup.add(m);
      }
    }
  }

  syncTray(tray, bombCharges, hiddenIndex = null) {
    const sig = tray
      .map((p, i) => (p && i !== hiddenIndex ? `${p.uid}` : "x"))
      .join("|") + `|B:${bombCharges}|H:${hiddenIndex}`;
    if (sig === this.lastTraySig) return;
    this.lastTraySig = sig;

    while (this.trayGroup.children.length) this.trayGroup.remove(this.trayGroup.children[0]);

    for (let i = 0; i < 3; i++) {
      const piece = tray[i];
      if (!piece || hiddenIndex === i) continue;
      const pGrp = new THREE.Group();
      const s = Math.min(0.48, 1.52 / Math.max(piece.width, piece.height));
      for (const t of piece.tiles) {
        const bm = this._createBlockMesh(t.color, t.symbol, s);
        bm.position.set(
          (t.c - (piece.width - 1) * 0.5) * s,
          0,
          (t.r - (piece.height - 1) * 0.5) * s
        );
        pGrp.add(bm);
      }
      pGrp.position.set(TRAY_XS[i], 0.08, TRAY_Z);
      this.trayGroup.add(pGrp);
    }

    if (hiddenIndex !== -1) {
      const bombMesh = this._createBlockMesh(
        "obsidian",
        "BOMB",
        0.82,
        bombCharges > 0 ? 1.0 : 0.35
      );
      bombMesh.position.set(BOMB_X, 0.08, TRAY_Z);
      this.trayGroup.add(bombMesh);
    }
  }

  syncDragAndGhost(dragState, engine) {
    while (this.ghostGroup.children.length) this.ghostGroup.remove(this.ghostGroup.children[0]);
    while (this.dragGroup.children.length) this.dragGroup.remove(this.dragGroup.children[0]);
    if (!dragState) return;

    const { piece, hoverR, hoverC, dragWorldX, dragWorldZ } = dragState;

    // Floating 3D piece under cursor/finger
    for (const t of piece.tiles) {
      const bm = this._createBlockMesh(t.color, t.symbol, 0.96);
      bm.position.set(
        dragWorldX + (t.c - (piece.width - 1) * 0.5),
        0.75,
        dragWorldZ + (t.r - (piece.height - 1) * 0.5)
      );
      this.dragGroup.add(bm);
    }

    // Ghost snap + row/col clear preview on board
    if (engine.canPlacePiece(piece, hoverR, hoverC)) {
      if (piece.isBomb) {
        const blastPad = new THREE.Mesh(
          new THREE.PlaneGeometry(3.0, 3.0),
          new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.34 })
        );
        blastPad.rotation.x = -Math.PI * 0.5;
        blastPad.position.set(hoverC - HALF_BOARD, 0.56, hoverR - HALF_BOARD);
        this.ghostGroup.add(blastPad);
      } else {
        const { rows, cols } = engine.previewClears(piece, hoverR, hoverC);
        const hlMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.25 });
        for (const rr of rows) {
          const strip = new THREE.Mesh(new THREE.PlaneGeometry(8.0, 0.96), hlMat);
          strip.rotation.x = -Math.PI * 0.5;
          strip.position.set(0, 0.55, rr - HALF_BOARD);
          this.ghostGroup.add(strip);
        }
        for (const cc of cols) {
          const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 8.0), hlMat);
          strip.rotation.x = -Math.PI * 0.5;
          strip.position.set(cc - HALF_BOARD, 0.55, 0);
          this.ghostGroup.add(strip);
        }
        for (const t of piece.tiles) {
          const gm = this._createBlockMesh(t.color, t.symbol, 1.0, 0.45);
          gm.position.set(hoverC + t.c - HALF_BOARD, 0.02, hoverR + t.r - HALF_BOARD);
          this.ghostGroup.add(gm);
        }
      }
    }
  }

  spawnClearVfx(res) {
    for (const r of res.clearedRows) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(8.2, 0.28, 0.72),
        new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.92 })
      );
      m.position.set(0, 0.35, r - HALF_BOARD);
      this.vfxGroup.add(m);
      this.beams.push({ mesh: m, life: 0.38, maxLife: 0.38 });
    }
    for (const c of res.clearedCols) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.72, 0.28, 8.2),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.92 })
      );
      m.position.set(c - HALF_BOARD, 0.35, 0);
      this.vfxGroup.add(m);
      this.beams.push({ mesh: m, life: 0.38, maxLife: 0.38 });
    }
    for (const cell of res.clearedCells) {
      const mat = this.cubeMats[cell.color] || this.cubeMats.gold;
      for (let i = 0; i < 3; i++) {
        const d = new THREE.Mesh(this.debrisGeo, mat);
        d.position.set(cell.c - HALF_BOARD, 0.35, cell.r - HALF_BOARD);
        const a = Math.random() * Math.PI * 2;
        const spd = 2.0 + Math.random() * 4.5;
        this.vfxGroup.add(d);
        this.debris.push({
          mesh: d,
          vx: Math.cos(a) * spd,
          vy: 3.5 + Math.random() * 4.5,
          vz: Math.sin(a) * spd,
          life: 0.55,
          maxLife: 0.55,
        });
      }
    }
    for (const b of res.blastOrigins) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.4, 0.75, 24),
        new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
      );
      ring.rotation.x = -Math.PI * 0.5;
      ring.position.set(b.c - HALF_BOARD, 0.45, b.r - HALF_BOARD);
      this.vfxGroup.add(ring);
      this.beams.push({ mesh: ring, life: 0.45, maxLife: 0.45, expand: true });
    }
  }

  updateAndRender(dt, elapsed) {
    for (const sp of this.bombSparks) {
      if (!sp.parent) continue;
      sp.rotation.y = elapsed * 8;
      const s = 0.8 + 0.35 * Math.sin(elapsed * 18);
      sp.scale.setScalar(s);
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.vfxGroup.remove(b.mesh);
        this.beams.splice(i, 1);
        continue;
      }
      const p = b.life / b.maxLife;
      b.mesh.material.opacity = p;
      if (b.expand) b.mesh.scale.setScalar(1 + (1 - p) * 3.5);
    }

    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.vfxGroup.remove(d.mesh);
        this.debris.splice(i, 1);
        continue;
      }
      d.vy -= 14 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      d.mesh.rotation.x += dt * 9;
      d.mesh.rotation.y += dt * 7;
      d.mesh.scale.setScalar(Math.max(0.05, d.life / d.maxLife));
    }

    this.renderer.render(this.scene, this.camera);
  }
}
