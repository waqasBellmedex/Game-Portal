/**
 * High-craft Glossy 3D-Beveled Tile, Royal Emblem (A/K/Q), Lit Bomb,
 * Row/Col Laser Sweep & Particle Explosion Renderer (`RoyalBlockBlitz.Presentation`).
 */

const PALETTES = {
  gold: {
    base: "#d4af37",
    top: "#fef08a",
    side: "#a16207",
    bottom: "#713f12",
    faceA: "#f5df96",
    faceB: "#c99b2c",
  },
  emerald: {
    base: "#10b981",
    top: "#6ee7b7",
    side: "#047857",
    bottom: "#064e3b",
    faceA: "#34d399",
    faceB: "#059669",
  },
  crimson: {
    base: "#e11d48",
    top: "#fda4af",
    side: "#9f1239",
    bottom: "#4c0519",
    faceA: "#f43f5e",
    faceB: "#be123c",
  },
  obsidian: {
    base: "#334155",
    top: "#94a3b8",
    side: "#1e293b",
    bottom: "#020617",
    faceA: "#334155",
    faceB: "#0f172a",
  },
};

export function drawBeveledTile(ctx, x, y, size, colorKey, symbol, timeSec = 0, alpha = 1) {
  const pal = PALETTES[colorKey] || PALETTES.gold;
  const pad = Math.max(1.5, size * 0.045);
  const bx = x + pad;
  const by = y + pad;
  const s = size - pad * 2;
  const bev = Math.max(4, s * 0.15);
  const r = Math.max(3, s * 0.14);

  ctx.save();
  ctx.globalAlpha = alpha;

  // Drop shadow
  ctx.fillStyle = "rgba(2, 6, 23, 0.45)";
  ctx.beginPath();
  ctx.roundRect(bx + 1, by + 3, s, s, r);
  ctx.fill();

  // Outer 3D beveled frame
  ctx.fillStyle = pal.bottom;
  ctx.beginPath();
  ctx.roundRect(bx, by, s, s, r);
  ctx.fill();

  // Top highlight bevel
  ctx.fillStyle = pal.top;
  ctx.beginPath();
  ctx.moveTo(bx + r, by);
  ctx.lineTo(bx + s - r, by);
  ctx.lineTo(bx + s - bev, by + bev);
  ctx.lineTo(bx + bev, by + bev);
  ctx.closePath();
  ctx.fill();

  // Left highlight bevel
  ctx.fillStyle = pal.base;
  ctx.beginPath();
  ctx.moveTo(bx, by + r);
  ctx.lineTo(bx + bev, by + bev);
  ctx.lineTo(bx + bev, by + s - bev);
  ctx.lineTo(bx, by + s - r);
  ctx.closePath();
  ctx.fill();

  // Right shade bevel
  ctx.fillStyle = pal.side;
  ctx.beginPath();
  ctx.moveTo(bx + s, by + r);
  ctx.lineTo(bx + s, by + s - r);
  ctx.lineTo(bx + s - bev, by + s - bev);
  ctx.lineTo(bx + s - bev, by + bev);
  ctx.closePath();
  ctx.fill();

  // Glossy inner face gradient
  const ix = bx + bev;
  const iy = by + bev;
  const is = s - bev * 2;
  const grad = ctx.createLinearGradient(ix, iy, ix + is, iy + is);
  grad.addColorStop(0, pal.faceA);
  grad.addColorStop(1, pal.faceB);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(ix, iy, is, is, Math.max(2, r * 0.5));
  ctx.fill();

  // Subtle specular sheen
  ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
  ctx.fillRect(ix + 2, iy + 1.5, is - 4, Math.max(2, is * 0.16));

  // Royal Emblem or Lit 3D Bomb
  if (symbol === "BOMB") {
    drawBombEmblem(ctx, bx + s * 0.5, by + s * 0.54, s * 0.33, timeSec);
  } else if (symbol === "A" || symbol === "K" || symbol === "Q") {
    drawRoyalSymbol(ctx, bx + s * 0.5, by + s * 0.5, s * 0.34, symbol);
  }

  ctx.restore();
}

function drawRoyalSymbol(ctx, cx, cy, rad, symbol) {
  ctx.save();
  if (symbol === "A") {
    // Mini Crimson Ace Card Badge
    const w = rad * 1.45;
    const h = rad * 1.85;
    ctx.fillStyle = "#881337";
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = Math.max(1.5, rad * 0.13);
    ctx.beginPath();
    ctx.roundRect(cx - w * 0.5, cy - h * 0.5, w, h, rad * 0.24);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${Math.round(rad * 1.18)}px Georgia, serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("A", cx, cy + 1);
  } else if (symbol === "K") {
    // Royal Gold Crown + K
    ctx.fillStyle = "#fef08a";
    ctx.strokeStyle = "#713f12";
    ctx.lineWidth = Math.max(1.5, rad * 0.14);
    ctx.beginPath();
    ctx.moveTo(cx - rad * 0.85, cy + rad * 0.55);
    ctx.lineTo(cx - rad * 0.95, cy - rad * 0.35);
    ctx.lineTo(cx - rad * 0.4, cy + rad * 0.05);
    ctx.lineTo(cx, cy - rad * 0.72);
    ctx.lineTo(cx + rad * 0.4, cy + rad * 0.05);
    ctx.lineTo(cx + rad * 0.95, cy - rad * 0.35);
    ctx.lineTo(cx + rad * 0.85, cy + rad * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#451a03";
    ctx.font = `900 ${Math.round(rad * 0.82)}px Georgia, serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("K", cx, cy + rad * 0.22);
  } else {
    // Sapphire Queen Tiara + Q
    ctx.fillStyle = "#38bdf8";
    ctx.strokeStyle = "#e0f2fe";
    ctx.lineWidth = Math.max(1.5, rad * 0.13);
    ctx.beginPath();
    ctx.moveTo(cx, cy - rad * 0.88);
    ctx.lineTo(cx + rad * 0.82, cy);
    ctx.lineTo(cx, cy + rad * 0.88);
    ctx.lineTo(cx - rad * 0.82, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${Math.round(rad * 0.92)}px Georgia, serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Q", cx, cy + 1);
  }
  ctx.restore();
}

function drawBombEmblem(ctx, cx, cy, rad, timeSec) {
  ctx.save();
  // Bomb sphere with metallic rim
  const g = ctx.createRadialGradient(cx - rad * 0.3, cy - rad * 0.3, rad * 0.1, cx, cy, rad);
  g.addColorStop(0, "#64748b");
  g.addColorStop(0.45, "#1e293b");
  g.addColorStop(1, "#020617");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#f59e0b";
  ctx.lineWidth = Math.max(1.5, rad * 0.14);
  ctx.stroke();

  // Fuse & glowing spark
  ctx.strokeStyle = "#fde68a";
  ctx.lineWidth = Math.max(1.8, rad * 0.16);
  ctx.beginPath();
  ctx.moveTo(cx + rad * 0.35, cy - rad * 0.72);
  ctx.quadraticCurveTo(cx + rad * 0.8, cy - rad * 1.15, cx + rad * 0.95, cy - rad * 0.9);
  ctx.stroke();

  const pulse = 0.75 + 0.35 * Math.sin(timeSec * 16);
  ctx.fillStyle = "#fbbf24";
  ctx.beginPath();
  ctx.arc(cx + rad * 0.95, cy - rad * 0.9, rad * 0.32 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(cx + rad * 0.95, cy - rad * 0.9, rad * 0.16 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
