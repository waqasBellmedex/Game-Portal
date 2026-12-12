import * as THREE from "three";

const cache = new Map();

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function finalizeTex(canvas, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Hand-painted oak plank texture with subtle grain, knots, and radial bevel wear.
 */
export function getOakShieldTexture(crackStage = 0, woodHex = "#6e472b") {
  const key = `oak_${crackStage}_${woodHex}`;
  if (cache.has(key)) return cache.get(key);

  const c = makeCanvas(512, 512);
  const ctx = c.getContext("2d");

  ctx.fillStyle = woodHex;
  ctx.fillRect(0, 0, 512, 512);

  // Vertical painted planks
  const plankCount = 7;
  const pw = 512 / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const shade = (i % 2 === 0 ? 12 : -10) + Math.sin(i * 2.1) * 6;
    ctx.fillStyle = shade > 0 ? `rgba(255,220,180,0.06)` : `rgba(10,5,0,0.12)`;
    ctx.fillRect(i * pw, 0, pw, 512);

    // Wood grain streaks
    ctx.strokeStyle = "rgba(20, 10, 4, 0.22)";
    ctx.lineWidth = 2;
    for (let g = 0; g < 9; g++) {
      const x = i * pw + 6 + (g * (pw - 12)) / 8;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(
        x + Math.sin(g + i) * 7,
        170,
        x - Math.cos(g + i) * 7,
        340,
        x,
        512
      );
      ctx.stroke();
    }

    // Plank seam
    ctx.fillStyle = "rgba(15, 8, 4, 0.65)";
    ctx.fillRect(i * pw - 1.5, 0, 3, 512);
  }

  // Painted radial vignette around shield face
  const grad = ctx.createRadialGradient(256, 256, 70, 256, 256, 256);
  grad.addColorStop(0, "rgba(255, 225, 175, 0.14)");
  grad.addColorStop(0.75, "rgba(0, 0, 0, 0.0)");
  grad.addColorStop(1, "rgba(12, 6, 2, 0.45)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Progressive battle scars/cracks when TargetHP gets low
  if (crackStage > 0) {
    ctx.strokeStyle = "rgba(15, 8, 5, 0.82)";
    ctx.lineWidth = 4;
    const cracks = [
      [[256, 256], [190, 170], [160, 110]],
      [[256, 256], [340, 210], [410, 165]],
      [[256, 256], [220, 360], [175, 430]],
      [[256, 256], [325, 340], [385, 420]],
    ];
    const limit = Math.min(cracks.length, crackStage * 2);
    for (let k = 0; k < limit; k++) {
      const pts = cracks[k];
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let p = 1; p < pts.length; p++) ctx.lineTo(pts[p][0], pts[p][1]);
      ctx.stroke();
    }
  }

  const tex = finalizeTex(c, 1, 1);
  cache.set(key, tex);
  return tex;
}

/**
 * Brushed steel plate texture with dark edge outline and painted rivets.
 */
export function getRivetedIronTexture() {
  const key = "iron_rivets";
  if (cache.has(key)) return cache.get(key);

  const c = makeCanvas(256, 256);
  const ctx = c.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, "#cfd9e6");
  grad.addColorStop(0.5, "#8b9bb0");
  grad.addColorStop(1, "#5c6b7e");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Brushed metallic scratches
  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 40; i++) {
    const y = (i * 256) / 40;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y + Math.sin(i) * 8);
    ctx.stroke();
  }

  // Painted rivets grid
  for (let y = 32; y < 256; y += 64) {
    for (let x = 32; x < 256; x += 64) {
      ctx.fillStyle = "rgba(15, 20, 30, 0.7)";
      ctx.beginPath();
      ctx.arc(x + 2, y + 2, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#e2e8f0";
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = finalizeTex(c, 3, 2);
  cache.set(key, tex);
  return tex;
}

/**
 * Painted stone/brick wall texture for ancient Chapter arenas.
 */
export function getStoneWallTexture(baseHex = "#c29b61", mortarHex = "#6b4c28") {
  const key = `stone_${baseHex}_${mortarHex}`;
  if (cache.has(key)) return cache.get(key);

  const c = makeCanvas(512, 512);
  const ctx = c.getContext("2d");
  ctx.fillStyle = mortarHex;
  ctx.fillRect(0, 0, 512, 512);

  const rows = 8;
  const cols = 4;
  const rh = 512 / rows;
  const cw = 512 / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const x = col * cw + offset + 3;
      const y = r * rh + 3;
      ctx.fillStyle = baseHex;
      ctx.fillRect(x, y, cw - 6, rh - 6);

      ctx.fillStyle =
        (r + col) % 2 === 0 ? "rgba(255,240,210,0.08)" : "rgba(0,0,0,0.09)";
      ctx.fillRect(x, y, cw - 6, rh - 6);

      ctx.fillStyle = "rgba(255,255,255,0.14)";
      ctx.fillRect(x, y, cw - 6, 4);
    }
  }

  const tex = finalizeTex(c, 2, 2);
  cache.set(key, tex);
  return tex;
}

/**
 * Painted arena floor texture (sandstone grit / slate / oak deck).
 */
export function getArenaFloorTexture(baseHex = "#b88f58", darkHex = "#8a6638") {
  const key = `floor_${baseHex}_${darkHex}`;
  if (cache.has(key)) return cache.get(key);

  const c = makeCanvas(512, 512);
  const ctx = c.getContext("2d");
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 240; i++) {
    const x = (Math.sin(i * 12.9898) * 0.5 + 0.5) * 512;
    const y = (Math.cos(i * 78.233) * 0.5 + 0.5) * 512;
    const r = 4 + (i % 14);
    ctx.fillStyle = i % 3 === 0 ? "rgba(255,235,200,0.07)" : "rgba(30,15,5,0.07)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const grad = ctx.createRadialGradient(256, 256, 40, 256, 256, 265);
  grad.addColorStop(0, "rgba(255,230,180,0.14)");
  grad.addColorStop(0.7, "rgba(0,0,0,0)");
  grad.addColorStop(1, darkHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  const tex = finalizeTex(c, 1, 1);
  cache.set(key, tex);
  return tex;
}

/**
 * Soft additive glow halo texture for braziers, gems, and Ember Strike.
 */
export function getGlowHaloTexture(colorCss = "#ff7b24") {
  const key = `halo_${colorCss}`;
  if (cache.has(key)) return cache.get(key);

  const c = makeCanvas(128, 128);
  const ctx = c.getContext("2d");
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.28, colorCss);
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, tex);
  return tex;
}

/**
 * Molten glowing bracer leather texture for foreground HandRig (`CHAR-001`).
 */
export function getMoltenLeatherTexture() {
  const key = "molten_leather";
  if (cache.has(key)) return cache.get(key);

  const c = makeCanvas(256, 256);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#523220";
  ctx.fillRect(0, 0, 256, 256);

  // Stitched straps
  ctx.strokeStyle = "#2b1910";
  ctx.lineWidth = 6;
  for (let y = 36; y < 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  // Ember glowing cracks
  ctx.strokeStyle = "#ff6b1a";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(30, 220);
  ctx.lineTo(80, 145);
  ctx.lineTo(130, 110);
  ctx.lineTo(175, 45);
  ctx.moveTo(80, 145);
  ctx.lineTo(160, 190);
  ctx.stroke();

  const tex = finalizeTex(c, 1, 1);
  cache.set(key, tex);
  return tex;
}

/**
 * Soft elliptical ground contact shadow disc texture.
 */
export function getContactShadowTexture() {
  const key = "contact_shadow";
  if (cache.has(key)) return cache.get(key);

  const c = makeCanvas(128, 128);
  const ctx = c.getContext("2d");
  const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
  grad.addColorStop(0, "rgba(10, 6, 4, 0.58)");
  grad.addColorStop(0.65, "rgba(10, 6, 4, 0.25)");
  grad.addColorStop(1, "rgba(10, 6, 4, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(c);
  cache.set(key, tex);
  return tex;
}
