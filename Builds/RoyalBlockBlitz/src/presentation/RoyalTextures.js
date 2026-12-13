import * as THREE from "three";

const cache = new Map();

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export function getEnvReflectionTexture() {
  if (cache.has("env")) return cache.get("env");
  const c = makeCanvas(256, 128);
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.32, "#fde68a");
  g.addColorStop(0.55, "#10b981");
  g.addColorStop(1, "#041b16");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  cache.set("env", tex);
  return tex;
}

export function getSymbolDecalTexture(symbol, maxAniso = 4) {
  const key = `sym_${symbol}`;
  if (cache.has(key)) return cache.get(key);

  const c = makeCanvas(512, 512);
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 512, 512);

  if (symbol === "A") {
    // Crisp Crimson Ace Card Emblem
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath();
    ctx.roundRect(108, 72, 296, 384, 34);
    ctx.fill();

    const g = ctx.createLinearGradient(100, 60, 412, 440);
    g.addColorStop(0, "#fb7185");
    g.addColorStop(0.3, "#e11d48");
    g.addColorStop(1, "#881337");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(100, 60, 312, 392, 34);
    ctx.fill();

    ctx.lineWidth = 16;
    ctx.strokeStyle = "#fde047";
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "900 220px Georgia, serif";
    ctx.lineWidth = 22;
    ctx.strokeStyle = "rgba(40, 5, 15, 0.85)";
    ctx.strokeText("A", 256, 245);
    ctx.fillStyle = "#ffffff";
    ctx.fillText("A", 256, 245);

    ctx.font = "900 72px serif";
    ctx.fillStyle = "#fef08a";
    ctx.fillText("♠", 256, 375);
  } else if (symbol === "K") {
    // Crisp Royal Gold Crown + K
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.beginPath();
    ctx.arc(256, 266, 190, 0, Math.PI * 2);
    ctx.fill();

    const g = ctx.createRadialGradient(210, 190, 20, 256, 256, 200);
    g.addColorStop(0, "#fef08a");
    g.addColorStop(0.55, "#eab308");
    g.addColorStop(1, "#854d0e");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(256, 256, 192, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 16;
    ctx.strokeStyle = "#fffbeb";
    ctx.stroke();

    // Crown silhouette
    ctx.fillStyle = "#451a03";
    ctx.beginPath();
    ctx.moveTo(116, 330);
    ctx.lineTo(96, 165);
    ctx.lineTo(186, 225);
    ctx.lineTo(256, 120);
    ctx.lineTo(326, 225);
    ctx.lineTo(416, 165);
    ctx.lineTo(396, 330);
    ctx.closePath();
    ctx.fill();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "900 155px Georgia, serif";
    ctx.fillStyle = "#fef08a";
    ctx.fillText("K", 256, 268);
  } else if (symbol === "Q") {
    // Crisp Sapphire Queen Gem + Q
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.beginPath();
    ctx.arc(256, 266, 190, 0, Math.PI * 2);
    ctx.fill();

    const g = ctx.createRadialGradient(210, 190, 20, 256, 256, 200);
    g.addColorStop(0, "#7dd3fc");
    g.addColorStop(0.55, "#0284c7");
    g.addColorStop(1, "#1e3a8a");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(256, 256, 192, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 16;
    ctx.strokeStyle = "#e0f2fe";
    ctx.stroke();

    // Diamond facet
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.beginPath();
    ctx.moveTo(256, 94);
    ctx.lineTo(396, 256);
    ctx.lineTo(256, 418);
    ctx.lineTo(116, 256);
    ctx.closePath();
    ctx.fill();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "900 195px Georgia, serif";
    ctx.lineWidth = 20;
    ctx.strokeStyle = "rgba(15, 23, 42, 0.88)";
    ctx.strokeText("Q", 256, 262);
    ctx.fillStyle = "#ffffff";
    ctx.fillText("Q", 256, 262);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  cache.set(key, tex);
  return tex;
}

export function getBevelFaceTexture(colorKey, maxAniso = 4) {
  const key = `face_${colorKey}`;
  if (cache.has(key)) return cache.get(key);

  const palettes = {
    gold: { a: "#fef08a", b: "#d4af37", c: "#854d0e" },
    emerald: { a: "#6ee7b7", b: "#10b981", c: "#064e3b" },
    crimson: { a: "#fda4af", b: "#e11d48", c: "#881337" },
    obsidian: { a: "#64748b", b: "#1e293b", c: "#020617" },
  };
  const p = palettes[colorKey] || palettes.gold;

  const c = makeCanvas(256, 256);
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(96, 96, 18, 128, 128, 170);
  g.addColorStop(0, p.a);
  g.addColorStop(0.55, p.b);
  g.addColorStop(1, p.c);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  cache.set(key, tex);
  return tex;
}
