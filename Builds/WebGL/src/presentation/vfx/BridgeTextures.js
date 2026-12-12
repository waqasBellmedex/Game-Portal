import * as THREE from "three";

const texCache = new Map();

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export function getContactShadowTexture() {
  const key = "contact_shadow";
  if (texCache.has(key)) return texCache.get(key);
  const c = makeCanvas(128, 128);
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, "rgba(2, 6, 23, 0.72)");
  g.addColorStop(0.55, "rgba(2, 6, 23, 0.34)");
  g.addColorStop(1, "rgba(2, 6, 23, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  texCache.set(key, tex);
  return tex;
}

export function getSkyBackdropTexture(theme = "outpost") {
  const key = `sky_${theme}`;
  if (texCache.has(key)) return texCache.get(key);

  const schemes = {
    outpost: { top: "#0f2049", mid: "#1d4ed8", horizon: "#f59e0b", glow: "#fde68a", cloud: "rgba(254, 240, 215, 0.42)" },
    refinery: { top: "#1e1233", mid: "#581c87", horizon: "#fb923c", glow: "#fed7aa", cloud: "rgba(255, 210, 175, 0.38)" },
    orbital: { top: "#050b1f", mid: "#0f172a", horizon: "#06b6d4", glow: "#a5f3fc", cloud: "rgba(165, 243, 252, 0.34)" },
    citadel: { top: "#1a060f", mid: "#7f1d1d", horizon: "#f97316", glow: "#fecaca", cloud: "rgba(254, 202, 202, 0.34)" },
  };
  const s = schemes[theme] || schemes.outpost;

  const c = makeCanvas(512, 512);
  const ctx = c.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, s.top);
  grad.addColorStop(0.45, s.mid);
  grad.addColorStop(0.76, s.horizon);
  grad.addColorStop(1, s.top);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Horizon radial solar glow behind citadel
  const sun = ctx.createRadialGradient(256, 360, 18, 256, 360, 230);
  sun.addColorStop(0, s.glow);
  sun.addColorStop(0.35, "rgba(251, 191, 36, 0.35)");
  sun.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = sun;
  ctx.fillRect(0, 120, 512, 392);

  // Stylized painted cloud wisps
  ctx.fillStyle = s.cloud;
  for (let i = 0; i < 16; i++) {
    const cx = ((i * 89) % 520) - 20;
    const cy = 120 + ((i * 53) % 210);
    const rx = 65 + (i % 4) * 28;
    const ry = 14 + (i % 3) * 8;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stars in upper zenith
  ctx.fillStyle = "rgba(255,255,255,0.65)";
  for (let i = 0; i < 36; i++) {
    const sx = (i * 137 + 23) % 512;
    const sy = (i * 71 + 11) % 190;
    ctx.fillRect(sx, sy, (i % 2) + 1.5, (i % 2) + 1.5);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

export function getEnemyPowerTexture(hp) {
  const val = Math.max(1, Math.ceil(hp));
  const key = `epow_${val}`;
  if (texCache.has(key)) return texCache.get(key);

  const c = makeCanvas(96, 48);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
  ctx.beginPath();
  ctx.roundRect(8, 6, 80, 36, 18);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = val === 1 ? "#f87171" : "#fbbf24";
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 26px system-ui, sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(`${val}`, 48, 25);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

export function makeBossPowerCanvas() {
  const c = makeCanvas(256, 96);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { canvas: c, ctx: c.getContext("2d"), tex };
}

export function drawBossPowerBadge(bundle, hp) {
  const { ctx, tex } = bundle;
  const val = Math.max(0, Math.ceil(hp));
  ctx.clearRect(0, 0, 256, 96);

  const grad = ctx.createLinearGradient(0, 10, 0, 86);
  grad.addColorStop(0, "#dc2626");
  grad.addColorStop(1, "#7f1d1d");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(18, 12, 220, 72, 36);
  ctx.fill();

  ctx.lineWidth = 6;
  ctx.strokeStyle = "#fde047";
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 46px system-ui, sans-serif";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "rgba(15, 23, 42, 0.9)";
  ctx.strokeText(`${val}`, 128, 50);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(`${val}`, 128, 50);
  tex.needsUpdate = true;
}

export function getEnvReflectionTexture() {
  const key = "env_refl";
  if (texCache.has(key)) return texCache.get(key);
  const c = makeCanvas(256, 128);
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "#e0f2fe");
  g.addColorStop(0.45, "#38bdf8");
  g.addColorStop(0.65, "#f59e0b");
  g.addColorStop(1, "#0f172a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  texCache.set(key, tex);
  return tex;
}

export function getBridgeDeckTexture(theme = "outpost") {
  const key = `deck_${theme}`;
  if (texCache.has(key)) return texCache.get(key);

  const palettes = {
    outpost: { deck: "#1e293b", panel: "#334155", bevel: "#64748b", line: "#38bdf8", leftTint: "rgba(37, 99, 235, 0.14)", rightTint: "rgba(225, 29, 72, 0.12)" },
    refinery: { deck: "#1c1917", panel: "#292524", bevel: "#57534e", line: "#fb923c", leftTint: "rgba(56, 189, 248, 0.14)", rightTint: "rgba(249, 115, 22, 0.16)" },
    orbital: { deck: "#0f172a", panel: "#1e1b4b", bevel: "#6366f1", line: "#22d3ee", leftTint: "rgba(34, 211, 238, 0.16)", rightTint: "rgba(192, 38, 211, 0.14)" },
    citadel: { deck: "#1f1215", panel: "#3b151e", bevel: "#7f1d1d", line: "#fbbf24", leftTint: "rgba(56, 189, 248, 0.14)", rightTint: "rgba(239, 68, 68, 0.18)" },
  };
  const p = palettes[theme] || palettes.outpost;

  const c = makeCanvas(512, 512);
  const ctx = c.getContext("2d");
  ctx.fillStyle = p.deck;
  ctx.fillRect(0, 0, 512, 512);

  // Armored deck plates + metallic highlights + corner rivets
  const rows = 4;
  const cols = 4;
  const rh = 512 / rows;
  const cw = 512 / cols;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cw + 4;
      const y = r * rh + 4;
      const w = cw - 8;
      const h = rh - 8;
      ctx.fillStyle = p.panel;
      ctx.fillRect(x, y, w, h);

      // Subtle brushed metal highlight + shadow rim
      ctx.fillStyle = "rgba(255,255,255,0.1)";
      ctx.fillRect(x, y, w, 4);
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.fillRect(x, y + h - 4, w, 4);

      // Corner rivets
      ctx.fillStyle = p.bevel;
      for (const [rx, ry] of [
        [x + 6, y + 8],
        [x + w - 9, y + 8],
        [x + 6, y + h - 10],
        [x + w - 9, y + h - 10],
      ]) {
        ctx.fillRect(rx, ry, 3, 3);
      }
    }
  }

  // Subtle Split-Lane directional tinting (cool blue edge left, combat red/amber edge right)
  ctx.fillStyle = p.leftTint;
  ctx.fillRect(18, 0, 224, 512);
  ctx.fillStyle = p.rightTint;
  ctx.fillRect(270, 0, 224, 512);

  // Outer energy strips + glowing center lane divider
  ctx.fillStyle = p.line;
  ctx.fillRect(8, 0, 12, 512);
  ctx.fillRect(492, 0, 12, 512);
  ctx.fillStyle = "rgba(186, 230, 253, 0.85)";
  ctx.fillRect(253, 0, 6, 512);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.anisotropy = 4;
  texCache.set(key, tex);
  return tex;
}

export function getGateLabelTexture(text, isPositive) {
  const key = `gate_v2_${text}_${isPositive ? "B" : "R"}`;
  if (texCache.has(key)) return texCache.get(key);

  const c = makeCanvas(256, 256);
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 256, 256);

  // Translucent hologram field gradient
  const grad = ctx.createLinearGradient(0, 12, 0, 244);
  if (isPositive) {
    grad.addColorStop(0, "rgba(56, 189, 248, 0.72)");
    grad.addColorStop(0.5, "rgba(29, 78, 216, 0.56)");
    grad.addColorStop(1, "rgba(14, 165, 233, 0.76)");
  } else {
    grad.addColorStop(0, "rgba(251, 113, 133, 0.74)");
    grad.addColorStop(0.5, "rgba(190, 18, 60, 0.58)");
    grad.addColorStop(1, "rgba(225, 29, 72, 0.76)");
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(10, 12, 236, 232, 16);
  ctx.fill();

  // Holographic circuit traces
  ctx.strokeStyle = isPositive ? "rgba(186, 230, 253, 0.34)" : "rgba(254, 205, 211, 0.34)";
  ctx.lineWidth = 2;
  for (let y = 32; y <= 224; y += 24) {
    ctx.beginPath();
    ctx.moveTo(16, y);
    ctx.lineTo(240, y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(42, 18);
  ctx.lineTo(42, 62);
  ctx.lineTo(74, 88);
  ctx.moveTo(214, 238);
  ctx.lineTo(214, 192);
  ctx.lineTo(182, 164);
  ctx.stroke();

  // Inner bright neon perimeter
  ctx.lineWidth = 7;
  ctx.strokeStyle = isPositive ? "#7dd3fc" : "#fda4af";
  ctx.beginPath();
  ctx.roundRect(13, 15, 230, 226, 14);
  ctx.stroke();

  // Bold illuminated value text
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 102px system-ui, -apple-system, Segoe UI, sans-serif";
  ctx.shadowColor = isPositive ? "#38bdf8" : "#f43f5e";
  ctx.shadowBlur = 18;
  ctx.lineWidth = 14;
  ctx.strokeStyle = "rgba(8, 15, 32, 0.92)";
  ctx.strokeText(text, 128, 130);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(text, 128, 130);
  ctx.shadowBlur = 0;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

export function getEnemyPowerTexture(hp) {
  const val = Math.max(1, Math.ceil(hp));
  const key = `epow_${val}`;
  if (texCache.has(key)) return texCache.get(key);

  const c = makeCanvas(96, 48);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
  ctx.beginPath();
  ctx.roundRect(8, 6, 80, 36, 18);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = val === 1 ? "#f87171" : "#fbbf24";
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 26px system-ui, sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(`${val}`, 48, 25);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

export function makeBossPowerCanvas() {
  const c = makeCanvas(256, 96);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { canvas: c, ctx: c.getContext("2d"), tex };
}

export function drawBossPowerBadge(bundle, hp) {
  const { ctx, tex } = bundle;
  const val = Math.max(0, Math.ceil(hp));
  ctx.clearRect(0, 0, 256, 96);

  const grad = ctx.createLinearGradient(0, 10, 0, 86);
  grad.addColorStop(0, "#dc2626");
  grad.addColorStop(1, "#7f1d1d");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(18, 12, 220, 72, 36);
  ctx.fill();

  ctx.lineWidth = 6;
  ctx.strokeStyle = "#fde047";
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 46px system-ui, sans-serif";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "rgba(15, 23, 42, 0.9)";
  ctx.strokeText(`${val}`, 128, 50);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(`${val}`, 128, 50);
  tex.needsUpdate = true;
}

export function getEnvReflectionTexture() {
  const key = "env_refl";
  if (texCache.has(key)) return texCache.get(key);
  const c = makeCanvas(256, 128);
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "#e0f2fe");
  g.addColorStop(0.45, "#38bdf8");
  g.addColorStop(0.65, "#f59e0b");
  g.addColorStop(1, "#0f172a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  texCache.set(key, tex);
  return tex;
}

export function getBarrelLabelTexture(label, colorHex) {
  const key = `barrel_v2_${label}_${colorHex}`;
  if (texCache.has(key)) return texCache.get(key);

  const c = makeCanvas(256, 128);
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "#1e293b");
  g.addColorStop(1, "#0f172a");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(4, 4, 248, 120, 14);
  ctx.fill();

  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 8;
  ctx.stroke();

  ctx.fillStyle = colorHex;
  ctx.fillRect(18, 16, 220, 10);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 42px system-ui, sans-serif";
  ctx.shadowColor = colorHex;
  ctx.shadowBlur = 10;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(label, 128, 76);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

export function getEnemyPowerTexture(hp) {
  const val = Math.max(1, Math.ceil(hp));
  const key = `epow_${val}`;
  if (texCache.has(key)) return texCache.get(key);

  const c = makeCanvas(96, 48);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
  ctx.beginPath();
  ctx.roundRect(8, 6, 80, 36, 18);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = val === 1 ? "#f87171" : "#fbbf24";
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 26px system-ui, sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(`${val}`, 48, 25);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

export function makeBossPowerCanvas() {
  const c = makeCanvas(256, 96);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { canvas: c, ctx: c.getContext("2d"), tex };
}

export function drawBossPowerBadge(bundle, hp) {
  const { ctx, tex } = bundle;
  const val = Math.max(0, Math.ceil(hp));
  ctx.clearRect(0, 0, 256, 96);

  const grad = ctx.createLinearGradient(0, 10, 0, 86);
  grad.addColorStop(0, "#dc2626");
  grad.addColorStop(1, "#7f1d1d");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(18, 12, 220, 72, 36);
  ctx.fill();

  ctx.lineWidth = 6;
  ctx.strokeStyle = "#fde047";
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 46px system-ui, sans-serif";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "rgba(15, 23, 42, 0.9)";
  ctx.strokeText(`${val}`, 128, 50);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(`${val}`, 128, 50);
  tex.needsUpdate = true;
}

export function getEnvReflectionTexture() {
  const key = "env_refl";
  if (texCache.has(key)) return texCache.get(key);
  const c = makeCanvas(256, 128);
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "#e0f2fe");
  g.addColorStop(0.45, "#38bdf8");
  g.addColorStop(0.65, "#f59e0b");
  g.addColorStop(1, "#0f172a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  texCache.set(key, tex);
  return tex;
}

export function makeSquadCounterCanvas() {
  const c = makeCanvas(224, 104);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { canvas: c, ctx: c.getContext("2d"), tex };
}

export function drawSquadCounterBadge(bundle, count) {
  const { ctx, tex } = bundle;
  ctx.clearRect(0, 0, 224, 104);

  const isTier3 = count >= 50;
  const isTier2 = count >= 16;
  const bgTop = isTier3 ? "#06b6d4" : isTier2 ? "#f59e0b" : "#334155";
  const bgBot = isTier3 ? "#0e7490" : isTier2 ? "#b45309" : "#1e293b";
  const wing = isTier3 ? "#67e8f9" : isTier2 ? "#fde047" : "#94a3b8";

  // Winged rank chevrons
  ctx.fillStyle = wing;
  ctx.beginPath();
  ctx.moveTo(10, 42);
  ctx.lineTo(44, 30);
  ctx.lineTo(44, 74);
  ctx.lineTo(18, 64);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(214, 42);
  ctx.lineTo(180, 30);
  ctx.lineTo(180, 74);
  ctx.lineTo(206, 64);
  ctx.closePath();
  ctx.fill();

  const grad = ctx.createLinearGradient(0, 14, 0, 90);
  grad.addColorStop(0, bgTop);
  grad.addColorStop(1, bgBot);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(38, 14, 148, 76, 38);
  ctx.fill();

  ctx.lineWidth = 5;
  ctx.strokeStyle = wing;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 44px system-ui, sans-serif";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "rgba(2, 6, 23, 0.85)";
  ctx.strokeText(`${count}`, 112, 54);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(`${count}`, 112, 54);
  tex.needsUpdate = true;
}

export function getGlowSpriteTex(colorCss = "#2D8CFF") {
  const key = `glow_${colorCss}`;
  if (texCache.has(key)) return texCache.get(key);
  const c = makeCanvas(128, 128);
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.32, colorCss);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

export function getEnemyPowerTexture(hp) {
  const val = Math.max(1, Math.ceil(hp));
  const key = `epow_${val}`;
  if (texCache.has(key)) return texCache.get(key);

  const c = makeCanvas(96, 48);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
  ctx.beginPath();
  ctx.roundRect(8, 6, 80, 36, 18);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = val === 1 ? "#f87171" : "#fbbf24";
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 26px system-ui, sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(`${val}`, 48, 25);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

export function makeBossPowerCanvas() {
  const c = makeCanvas(256, 96);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { canvas: c, ctx: c.getContext("2d"), tex };
}

export function drawBossPowerBadge(bundle, hp) {
  const { ctx, tex } = bundle;
  const val = Math.max(0, Math.ceil(hp));
  ctx.clearRect(0, 0, 256, 96);

  const grad = ctx.createLinearGradient(0, 10, 0, 86);
  grad.addColorStop(0, "#dc2626");
  grad.addColorStop(1, "#7f1d1d");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(18, 12, 220, 72, 36);
  ctx.fill();

  ctx.lineWidth = 6;
  ctx.strokeStyle = "#fde047";
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 46px system-ui, sans-serif";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "rgba(15, 23, 42, 0.9)";
  ctx.strokeText(`${val}`, 128, 50);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(`${val}`, 128, 50);
  tex.needsUpdate = true;
}

export function getEnvReflectionTexture() {
  const key = "env_refl";
  if (texCache.has(key)) return texCache.get(key);
  const c = makeCanvas(256, 128);
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "#e0f2fe");
  g.addColorStop(0.45, "#38bdf8");
  g.addColorStop(0.65, "#f59e0b");
  g.addColorStop(1, "#0f172a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  texCache.set(key, tex);
  return tex;
}
