import { PX_PER_METER, SKINS } from '../core/RickshawEngine.js';

const THEMES = {
  morning: {
    skyTop: '#1E9FB0',
    skyMid: '#7FD8CE',
    skyBot: '#FFF0C2',
    sun: '#FFF9D6',
    sunGlow: 'rgba(255, 246, 198, 0.22)',
    cloud: 'rgba(255, 252, 242, 0.78)',
    farRidge: '#C99A78',
    midCity: '#B77858',
    nearHill: '#6BAA5E',
    windowGlow: '#FFE699',
    grassTop: '#76C043',
    grassShade: '#539936',
    roadTop: '#EBC68B',
    roadShade: '#D4A564',
    soilA: '#8E5233',
    soilB: '#6E3B26',
    soilC: '#4F281C',
    treeDark: '#3A6B35',
    treeLight: '#5A9A48',
    night: false,
  },
  mountain: {
    skyTop: '#246EB9',
    skyMid: '#7DC4E8',
    skyBot: '#E8F4FA',
    sun: '#FFFDF0',
    sunGlow: 'rgba(255, 253, 240, 0.2)',
    cloud: 'rgba(255, 255, 255, 0.82)',
    farRidge: '#89A8C7',
    midCity: '#5E829E',
    nearHill: '#3E7060',
    windowGlow: '#FEF08A',
    grassTop: '#5EA862',
    grassShade: '#3E7D4A',
    roadTop: '#D8C5B0',
    roadShade: '#B8A089',
    soilA: '#6E5E53',
    soilB: '#51443C',
    soilC: '#3B312B',
    treeDark: '#264E43',
    treeLight: '#3B7360',
    night: false,
  },
  sunset: {
    skyTop: '#4A205C',
    skyMid: '#D95D52',
    skyBot: '#FFC971',
    sun: '#FFE699',
    sunGlow: 'rgba(255, 214, 128, 0.24)',
    cloud: 'rgba(255, 224, 186, 0.55)',
    farRidge: '#A84B55',
    midCity: '#7A304A',
    nearHill: '#5C2440',
    windowGlow: '#FFD166',
    grassTop: '#E09F3E',
    grassShade: '#B87628',
    roadTop: '#F4C97A',
    roadShade: '#D6A154',
    soilA: '#8C432B',
    soilB: '#662C22',
    soilC: '#451C1B',
    treeDark: '#3D192B',
    treeLight: '#632B3E',
    night: false,
  },
  night: {
    skyTop: '#12102B',
    skyMid: '#2D1E5F',
    skyBot: '#8D3B72',
    sun: '#FFF3B0',
    sunGlow: 'rgba(255, 243, 176, 0.16)',
    cloud: 'rgba(130, 110, 185, 0.25)',
    farRidge: '#2A2050',
    midCity: '#211842',
    nearHill: '#191336',
    windowGlow: '#FDE047',
    grassTop: '#2EB872',
    grassShade: '#1D8A56',
    roadTop: '#6C7394',
    roadShade: '#4F5573',
    soilA: '#2C2A4A',
    soilB: '#1F1D38',
    soilC: '#141226',
    treeDark: '#14102E',
    treeLight: '#241D4A',
    night: true,
  },
};

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/**
 * Skysnip-inspired flat-illustrated 2D storybook vector renderer for Rickshaw Hill Climb.
 */
export class RickshawRenderer {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {import('../core/RickshawEngine.js').RickshawEngine} engine
   * @param {{audio: any, onHud: Function, onGameOver: Function}} hooks
   */
  constructor(canvas, engine, hooks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.engine = engine;
    this.hooks = hooks;
    this.paused = false;

    this.particles = [];
    this.popups = [];
    this.camX = 0;
    this.camY = 0;
    this.shake = 0;
    this.time = 0;
    this.smokeTick = 0;
    this.scale = 1;

    this.resize();
    window.addEventListener('resize', () => this.resize());
    this._lastTs = performance.now();
    this._loop(this._lastTs);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(240, this.canvas.parentElement.clientWidth);
    const h = Math.max(240, this.canvas.parentElement.clientHeight);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.cssW = w;
    this.cssH = h;
    this.dpr = dpr;

    const targetHeroScreenW = Math.min(248, Math.max(112, w * 0.255));
    this.scale = targetHeroScreenW / 140;
  }

  resetEffects() {
    this.particles = [];
    this.popups = [];
    this.shake = 0;
    this.camX = this.engine.car.x - (this.cssW / this.scale) * 0.3;
    this.camY = this.engine.car.y - (this.cssH / this.scale) * 0.56;
  }

  _spawnBurst(x, y, colors, count = 14, speed = 220) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.35 + Math.random() * 0.85);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 70,
        r: 3.5 + Math.random() * 5.5,
        color: colors[i % colors.length],
        life: 0.55 + Math.random() * 0.4,
        maxLife: 0.95,
      });
    }
  }

  _spawnPopup(x, y, text, color = '#FFF5C0') {
    this.popups.push({ x, y, text, color, life: 1.15 });
  }

  _handleEvents() {
    for (const ev of this.engine.drainEvents()) {
      if (ev.type === 'coin') {
        this.hooks.audio.playCoin();
        this._spawnBurst(ev.x, ev.y, ['#FFE066', '#FF9F1C', '#FFFFFF'], 8, 150);
        this._spawnPopup(ev.x, ev.y - 20, `+${ev.value}`, '#FFE066');
      } else if (ev.type === 'fuel') {
        this.hooks.audio.playFuel();
        this._spawnBurst(ev.x, ev.y, ['#FF4D6D', '#FFD166', '#06D6A0'], 14, 190);
        this._spawnPopup(ev.x, ev.y - 28, 'FULL FUEL!', '#4ADE80');
      } else if (ev.type === 'turbo') {
        this.hooks.audio.playTurbo();
        this._spawnBurst(ev.x, ev.y, ['#FF9F1C', '#FFE066', '#FF4D6D'], 18, 250);
        this._spawnPopup(ev.x, ev.y - 32, 'CHAI TURBO!', '#FFB703');
      } else if (ev.type === 'stunt') {
        this.hooks.audio.playStunt();
        this._spawnBurst(ev.x, ev.y, ['#FFE066', '#4CC9F0', '#06D6A0'], 16, 220);
        this._spawnPopup(ev.x, ev.y, ev.label, '#72EFDD');
      } else if (ev.type === 'checkpoint') {
        this.hooks.audio.playStunt();
        const cx = this.engine.car.x;
        const cy = this.engine.car.y - 80;
        this._spawnBurst(cx, cy, ['#FF4D6D', '#FFD166', '#06D6A0', '#4CC9F0'], 28, 280);
        this._spawnPopup(cx, cy, `${ev.meters}m! +${ev.bonus}`, '#FFE066');
      } else if (ev.type === 'quest') {
        this.hooks.audio.playStunt();
        this._spawnPopup(ev.x, ev.y, ev.label, '#4CC9F0');
      } else if (ev.type === 'track_unlock') {
        this._spawnPopup(this.engine.car.x, this.engine.car.y - 115, `UNLOCKED: ${ev.name}!`, '#FFE066');
      } else if (ev.type === 'gameover') {
        this.hooks.audio.playCrash();
        this.shake = 0.45;
        this._spawnBurst(this.engine.car.x, this.engine.car.y - 20, ['#FF4D6D', '#FFE066', '#FFFFFF'], 22, 260);
        this.hooks.onGameOver(ev.reason);
      }
    }
  }

  _update(dt) {
    this.time += dt;
    if (!this.paused) {
      this.engine.step(dt);
      this._handleEvents();
      this.hooks.audio.tickEngine(
        dt,
        this.engine.car.vx,
        this.engine.status === 'playing' && this.engine.input.gas && !this.engine.input.brake && this.engine.fuel > 0
      );
    }

    const c = this.engine.car;
    const viewW = this.cssW / this.scale;
    const viewH = this.cssH / this.scale;
    const targetCamX = c.x - viewW * 0.3 + Math.max(0, c.vx * 0.2);
    const targetCamY = c.y - viewH * 0.58;
    this.camX += (targetCamX - this.camX) * Math.min(1, dt * 7);
    this.camY += (targetCamY - this.camY) * Math.min(1, dt * 5);

    // Exhaust smoke, Chai Turbo flames & dirt spray
    if (!this.paused && this.engine.status === 'playing') {
      this.smokeTick -= dt;
      if (this.smokeTick <= 0 && (this.engine.input.gas || c.turboTimer > 0)) {
        this.smokeTick = c.turboTimer > 0 ? 0.028 : 0.085;
        const cos = Math.cos(c.angle);
        const sin = Math.sin(c.angle);
        const ex = c.x - cos * 66 - sin * 14;
        const ey = c.y - sin * 66 + cos * 14;
        this.particles.push({
          x: ex,
          y: ey,
          vx: -cos * (c.turboTimer > 0 ? 230 : 80) + (Math.random() - 0.5) * 28,
          vy: -sin * 50 - 22 + (Math.random() - 0.5) * 18,
          r: c.turboTimer > 0 ? 10 : 7.5,
          color: c.turboTimer > 0 ? (Math.random() < 0.5 ? '#FF6B35' : '#FFE066') : 'rgba(255,250,240,0.62)',
          life: c.turboTimer > 0 ? 0.28 : 0.52,
          maxLife: 0.52,
        });
      }
    }

    this.shake = Math.max(0, this.shake - dt);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.y -= 52 * dt;
      p.life -= dt;
      if (p.life <= 0) this.popups.splice(i, 1);
    }

    this.hooks.onHud();
  }

  _drawSkyAndParallax(ctx, th) {
    const W = this.cssW;
    const H = this.cssH;

    // 1. Rich sky gradient
    const sg = ctx.createLinearGradient(0, 0, 0, H * 0.85);
    sg.addColorStop(0, th.skyTop);
    sg.addColorStop(0.55, th.skyMid);
    sg.addColorStop(1, th.skyBot);
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, W, H);

    // 2. Soft rotating sunbeams or twinkling stars
    if (th.night) {
      for (let i = 0; i < 42; i++) {
        const sx = (i * 197) % W;
        const sy = (i * 83) % (H * 0.52);
        const tw = 1.2 + Math.sin(this.time * 3.2 + i) * 0.9;
        ctx.fillStyle = `rgba(255, 248, 200, ${0.45 + Math.sin(this.time * 2 + i) * 0.35})`;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(0.6, tw), 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.save();
      ctx.translate(W * 0.62, H * 0.42);
      ctx.rotate(this.time * 0.02);
      ctx.fillStyle = th.sunGlow;
      for (let i = 0; i < 16; i++) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, Math.max(W, H) * 1.1, (i * Math.PI * 2) / 16, ((i + 0.42) * Math.PI * 2) / 16);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Soft layered sun / moon glow
    const sunX = W * 0.62;
    const sunY = H * 0.38;
    const sunR = Math.min(W, H) * 0.095;
    ctx.fillStyle = th.sunGlow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR * 1.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = th.sun;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.fill();

    // 3. Soft storybook layered clouds
    const cloudSpan = W + 320;
    ctx.fillStyle = th.cloud;
    for (let i = 0; i < 5; i++) {
      const cx = ((((i * 290 - this.camX * 0.06) % cloudSpan) + cloudSpan) % cloudSpan) - 140;
      const cy = H * (0.14 + (i % 3) * 0.09);
      const s = 0.78 + (i % 2) * 0.28;
      ctx.beginPath();
      ctx.arc(cx, cy, 24 * s, 0, Math.PI * 2);
      ctx.arc(cx + 26 * s, cy - 11 * s, 32 * s, 0, Math.PI * 2);
      ctx.arc(cx + 60 * s, cy - 4 * s, 26 * s, 0, Math.PI * 2);
      ctx.arc(cx + 82 * s, cy + 5 * s, 18 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Far misty ridge / skyline domes & minarets with tiny glowing windows (Skysnip-style!)
    const citySpan = 480;
    const baseCityY = H * 0.66;
    ctx.fillStyle = th.farRidge;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W + 40; x += 40) {
      const wx = x + this.camX * 0.1;
      ctx.lineTo(x, baseCityY - 12 + Math.sin(wx * 0.004) * 26);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();

    // Detailed skyline silhouettes + glowing arched windows
    const offsetCity = ((this.camX * 0.16) % citySpan + citySpan) % citySpan;
    for (let i = -1; i < Math.ceil(W / citySpan) + 2; i++) {
      const bx = i * citySpan - offsetCity;
      const by = baseCityY + 8;

      ctx.fillStyle = th.midCity;
      // Palace block + battlements
      ctx.fillRect(bx + 40, by - 46, 130, 80);
      for (let k = 0; k < 7; k++) ctx.fillRect(bx + 44 + k * 18, by - 54, 10, 10);
      // Central onion dome
      ctx.beginPath();
      ctx.arc(bx + 105, by - 52, 34, Math.PI, 0);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(bx + 105, by - 96);
      ctx.lineTo(bx + 97, by - 78);
      ctx.lineTo(bx + 113, by - 78);
      ctx.closePath();
      ctx.fill();
      // Minaret tower
      ctx.fillRect(bx + 210, by - 92, 22, 120);
      ctx.beginPath();
      ctx.arc(bx + 221, by - 92, 14, Math.PI, 0);
      ctx.fill();
      // Neighboring town houses
      ctx.fillRect(bx + 290, by - 36, 95, 70);
      ctx.fillRect(bx + 395, by - 58, 65, 92);

      // Tiny warm lit windows
      ctx.fillStyle = th.windowGlow;
      ctx.globalAlpha = th.night ? 0.9 : 0.45;
      [
        [bx + 62, by - 28],
        [bx + 98, by - 28],
        [bx + 134, by - 28],
        [bx + 312, by - 18],
        [bx + 348, by - 18],
        [bx + 418, by - 38],
      ].forEach(([wx, wy]) => {
        roundRect(ctx, wx, wy, 10, 14, 5);
        ctx.fill();
      });
      ctx.globalAlpha = 1;
    }

    // 5. Near lush rolling hillside silhouette + stylized trees
    ctx.fillStyle = th.nearHill;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W + 28; x += 28) {
      const wx = x + this.camX * 0.28;
      ctx.lineTo(x, H * 0.72 + Math.sin(wx * 0.0055 + 1.1) * 24 + Math.cos(wx * 0.011) * 10);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();

    // Stylized background trees along the mid-ridge
    const treeSpan = 260;
    const treeOff = ((this.camX * 0.28) % treeSpan + treeSpan) % treeSpan;
    for (let i = -1; i < Math.ceil(W / treeSpan) + 2; i++) {
      const tx = i * treeSpan - treeOff + 80;
      const wx = tx + this.camX * 0.28;
      const ty = H * 0.72 + Math.sin(wx * 0.0055 + 1.1) * 24 + Math.cos(wx * 0.011) * 10;
      ctx.fillStyle = th.treeDark;
      ctx.fillRect(tx - 3, ty - 26, 6, 30);
      ctx.fillStyle = th.treeLight;
      ctx.beginPath();
      ctx.arc(tx, ty - 34, 18, 0, Math.PI * 2);
      ctx.arc(tx - 12, ty - 26, 13, 0, Math.PI * 2);
      ctx.arc(tx + 12, ty - 26, 13, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawTerrain(ctx, th, minX, maxX, bottomY) {
    const step = 14;
    const startX = Math.floor(minX / step) * step - step;
    const endX = Math.ceil(maxX / step) * step + step;

    // 1. Rich multi-band soil cross-section (flat storybook layers, no harsh black lines!)
    ctx.fillStyle = th.soilA;
    ctx.beginPath();
    ctx.moveTo(startX, bottomY);
    for (let x = startX; x <= endX; x += step) ctx.lineTo(x, this.engine.terrainY(x) + 12);
    ctx.lineTo(endX, bottomY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = th.soilB;
    ctx.beginPath();
    ctx.moveTo(startX, bottomY);
    for (let x = startX; x <= endX; x += step) {
      ctx.lineTo(x, this.engine.terrainY(x) + 46 + Math.sin(x * 0.015) * 10);
    }
    ctx.lineTo(endX, bottomY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = th.soilC;
    ctx.beginPath();
    ctx.moveTo(startX, bottomY);
    for (let x = startX; x <= endX; x += step) {
      ctx.lineTo(x, this.engine.terrainY(x) + 115 + Math.cos(x * 0.012) * 14);
    }
    ctx.lineTo(endX, bottomY);
    ctx.closePath();
    ctx.fill();

    // Subtle decorative pebbles in soil
    const firstPeb = Math.floor(startX / 110) * 110;
    ctx.fillStyle = 'rgba(255, 236, 200, 0.14)';
    for (let px = firstPeb; px < endX; px += 110) {
      const py = this.engine.terrainY(px) + 64 + ((Math.abs(px * 37) % 35));
      ctx.beginPath();
      ctx.ellipse(px, py, 14, 7, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Warm dirt road shoulder + shaded grass verge
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = th.roadShade;
    ctx.lineWidth = 26;
    ctx.beginPath();
    for (let x = startX; x <= endX; x += step) {
      const y = this.engine.terrainY(x) + 12;
      if (x === startX) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.strokeStyle = th.roadTop;
    ctx.lineWidth = 14;
    ctx.beginPath();
    for (let x = startX; x <= endX; x += step) {
      const y = this.engine.terrainY(x) + 6;
      if (x === startX) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.strokeStyle = th.grassShade;
    ctx.lineWidth = 8;
    ctx.beginPath();
    for (let x = startX; x <= endX; x += step) {
      const y = this.engine.terrainY(x) + 1;
      if (x === startX) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.strokeStyle = th.grassTop;
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let x = startX; x <= endX; x += step) {
      const y = this.engine.terrainY(x) - 1;
      if (x === startX) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 3. Festive bunting milestone arches every 250m
    const firstM = Math.max(250, Math.floor((startX - 160) / PX_PER_METER / 250) * 250);
    const lastM = Math.ceil((endX - 160) / PX_PER_METER / 250) * 250;
    const flagColors = ['#FF4D6D', '#FFD166', '#06D6A0', '#4CC9F0'];
    for (let m = firstM; m <= lastM; m += 250) {
      const mx = 160 + m * PX_PER_METER;
      const my = this.engine.terrainY(mx);
      const isFinish = m === this.engine.track.goalMeters;

      // Twin bamboo poles
      ctx.fillStyle = '#5E3A2A';
      roundRect(ctx, mx - 68, my - 150, 9, 154, 4);
      ctx.fill();
      roundRect(ctx, mx + 59, my - 150, 9, 154, 4);
      ctx.fill();

      // Draped bunting pennants
      ctx.strokeStyle = '#3B1E3D';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(mx - 64, my - 134);
      ctx.quadraticCurveTo(mx, my - 114, mx + 64, my - 134);
      ctx.stroke();
      for (let f = 0; f < 6; f++) {
        const t = (f + 0.5) / 6;
        const fx = mx - 64 + 128 * t;
        const fy = my - 134 + 4 * t * (1 - t) * 10;
        ctx.fillStyle = flagColors[f % flagColors.length];
        ctx.beginPath();
        ctx.moveTo(fx - 8, fy);
        ctx.lineTo(fx + 8, fy);
        ctx.lineTo(fx, fy + 16);
        ctx.closePath();
        ctx.fill();
      }

      // Clean plum/coral milestone pill banner
      ctx.fillStyle = isFinish ? '#E82D7B' : '#2A173B';
      roundRect(ctx, mx - 50, my - 170, 100, 32, 16);
      ctx.fill();
      ctx.fillStyle = '#FFF8EC';
      ctx.font = '800 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isFinish ? '1000m GOAL' : `${m}m`, mx, my - 154);
    }
  }

  _drawPickups(ctx, minX, maxX) {
    for (const p of this.engine.pickups) {
      if (p.collected || p.x < minX - 60 || p.x > maxX + 60) continue;
      const bob = Math.sin(this.time * 4.5 + p.x * 0.02) * 5;
      ctx.save();
      ctx.translate(p.x, p.y + bob);

      if (p.kind === 'coin') {
        const r = p.value >= 25 ? 20 : 16;
        // Soft halo
        ctx.fillStyle = 'rgba(255, 224, 102, 0.28)';
        ctx.beginPath();
        ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
        ctx.fill();
        // Coin rim & gold face
        ctx.fillStyle = '#D97706';
        ctx.beginPath();
        ctx.arc(0, 2, r, 0, Math.PI * 2);
        ctx.fill();
        const g = ctx.createRadialGradient(-4, -5, 2, 0, 0, r);
        g.addColorStop(0, '#FFF5B8');
        g.addColorStop(0.6, '#FFB703');
        g.addColorStop(1, '#E07A00');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, r - 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#5C2C06';
        ctx.font = '900 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${p.value}`, 0, 1);
      } else if (p.kind === 'fuel') {
        // Stylized glossy red Petrol Can
        ctx.fillStyle = 'rgba(255, 77, 109, 0.25)';
        ctx.beginPath();
        ctx.arc(0, 0, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#C9184A';
        roundRect(ctx, -18, -17, 36, 39, 8);
        ctx.fill();
        ctx.fillStyle = '#FF4D6D';
        roundRect(ctx, -18, -20, 36, 38, 8);
        ctx.fill();
        ctx.fillStyle = '#2A173B';
        roundRect(ctx, -14, -27, 12, 8, 3);
        ctx.fill();
        ctx.fillStyle = '#FFF8EC';
        ctx.font = '900 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('FUEL', 0, 1);
      } else if (p.kind === 'turbo') {
        // Glowing Chai Turbo Cup
        ctx.fillStyle = 'rgba(255, 183, 3, 0.3)';
        ctx.beginPath();
        ctx.arc(0, 0, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FB8500';
        roundRect(ctx, -16, -12, 32, 26, 9);
        ctx.fill();
        ctx.fillStyle = '#FFB703';
        roundRect(ctx, -16, -14, 32, 22, 9);
        ctx.fill();
        // Steam wisps
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-5, -18);
        ctx.quadraticCurveTo(-8, -26, -3, -31);
        ctx.moveTo(5, -18);
        ctx.quadraticCurveTo(2, -26, 7, -31);
        ctx.stroke();
        ctx.fillStyle = '#2A173B';
        ctx.font = '900 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('CHAI', 0, -2);
      }
      ctx.restore();
    }
  }

  _drawRickshaw(ctx, th) {
    const c = this.engine.car;
    const skin = SKINS.find((s) => s.id === this.engine.equippedSkin) || SKINS[0];

    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.angle);

    // Volumetric headlight beam on Night track
    if (th.night) {
      const hg = ctx.createLinearGradient(58, -4, 360, 20);
      hg.addColorStop(0, 'rgba(255, 243, 176, 0.5)');
      hg.addColorStop(1, 'rgba(255, 243, 176, 0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.moveTo(58, -6);
      ctx.lineTo(360, -74);
      ctx.lineTo(360, 88);
      ctx.closePath();
      ctx.fill();
    }

    // Metallic coiled shock struts
    const drawSpring = (wx, comp) => {
      const topY = 8;
      const botY = 34 - comp * 0.65;
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(wx, topY);
      for (let i = 1; i <= 4; i++) {
        const y = topY + ((botY - topY) * i) / 5;
        ctx.lineTo(wx + (i % 2 === 0 ? -6 : 6), y);
      }
      ctx.lineTo(wx, botY);
      ctx.stroke();
    };
    drawSpring(-42, c.rearComp);
    drawSpring(42, c.frontComp);

    // Exhaust muffler
    ctx.fillStyle = '#475569';
    roundRect(ctx, -68, 9, 18, 9, 4);
    ctx.fill();

    // Warm cab interior shadow backdrop
    ctx.fillStyle = '#2A173B';
    roundRect(ctx, -32, -40, 62, 34, 6);
    ctx.fill();

    // Expressive Mustachioed Driver inside cab
    ctx.save();
    ctx.translate(4, -20);
    // Kurta shirt + vest
    ctx.fillStyle = '#F59E0B';
    roundRect(ctx, -14, 1, 26, 22, 8);
    ctx.fill();
    ctx.fillStyle = '#E82D7B';
    roundRect(ctx, -12, 3, 12, 19, 4);
    ctx.fill();
    // Arm reaching handlebars
    ctx.strokeStyle = '#D99B66';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(6, 8);
    ctx.lineTo(24, 6);
    ctx.stroke();
    // Head
    ctx.fillStyle = '#E0A472';
    ctx.beginPath();
    ctx.arc(0, -10, 15, 0, Math.PI * 2);
    ctx.fill();
    // Traditional embroidered cap
    ctx.fillStyle = '#E82D7B';
    roundRect(ctx, -14, -25, 25, 10, 5);
    ctx.fill();
    ctx.fillStyle = '#FFD166';
    ctx.fillRect(-12, -19, 21, 3);
    // Sunglasses or wide-eyed panic mid-flip!
    if (c.panic > 0.35) {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(5, -11, 5.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1E1B4B';
      ctx.beginPath();
      ctx.arc(6, -11, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#1E1B4B';
      roundRect(ctx, -2, -15, 16, 7.5, 3.5);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(1, -14, 6, 2);
    }
    // Iconic curly mustache
    ctx.strokeStyle = '#2A173B';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-4, -3);
    ctx.quadraticCurveTo(5, -7, 13, -3);
    ctx.stroke();
    ctx.restore();

    // Lower Truck-Art Chassis Body (flat illustrated shading, zero harsh black outlines!)
    ctx.fillStyle = skin.body;
    ctx.beginPath();
    ctx.moveTo(-60, 17);
    ctx.lineTo(-60, -12);
    ctx.lineTo(54, -12);
    ctx.quadraticCurveTo(68, -8, 64, 17);
    ctx.closePath();
    ctx.fill();

    // Subtle bottom shadow band on body
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    ctx.fillRect(-60, 10, 122, 7);

    // Ornate Truck-Art decorative stripe + marigold flowers
    ctx.fillStyle = skin.roof;
    ctx.fillRect(-58, -3, 118, 9);
    [-44, -22, 2, 26, 46].forEach((fx, idx) => {
      ctx.fillStyle = idx % 2 === 0 ? skin.accent : '#FFF8EC';
      ctx.beginPath();
      ctx.arc(fx, 1.5, 3.8, 0, Math.PI * 2);
      ctx.fill();
    });

    // Sculpted Canopy Roof & Rear Panel
    ctx.fillStyle = skin.roof;
    ctx.beginPath();
    ctx.moveTo(-60, -12);
    ctx.lineTo(-55, -47);
    ctx.quadraticCurveTo(0, -58, 37, -47);
    ctx.lineTo(52, -12);
    ctx.lineTo(37, -12);
    ctx.lineTo(27, -38);
    ctx.lineTo(-24, -38);
    ctx.lineTo(-26, -12);
    ctx.closePath();
    ctx.fill();

    // Decorative roof crown crest
    ctx.fillStyle = skin.accent;
    ctx.beginPath();
    ctx.moveTo(22, -51);
    ctx.quadraticCurveTo(32, -62, 41, -48);
    ctx.closePath();
    ctx.fill();

    // Soft glass windshield reflection
    ctx.fillStyle = 'rgba(224, 242, 254, 0.65)';
    ctx.beginPath();
    ctx.moveTo(30, -40);
    ctx.lineTo(44, -14);
    ctx.lineTo(35, -14);
    ctx.lineTo(24, -37);
    ctx.closePath();
    ctx.fill();

    // Fluttering colorful truck-art tassels
    const sway = Math.sin(this.time * 12) * 5 - Math.min(12, c.vx * 0.03);
    ['#FF4D6D', '#4CC9F0', '#FFD166'].forEach((col, i) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-53 + i * 7, -42);
      ctx.lineTo(-58 + i * 7 + sway, -23);
      ctx.stroke();
    });

    // Headlight & glowing tail light
    ctx.fillStyle = '#2A173B';
    ctx.beginPath();
    ctx.arc(62, -2, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFF5B8';
    ctx.beginPath();
    ctx.arc(63, -2, 6.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = this.engine.input.brake ? '#FF1E42' : '#B91C1C';
    roundRect(ctx, -63, -6, 6, 12, 3);
    ctx.fill();

    // Chunky Tires with alloy rims
    const drawWheel = (wx, comp) => {
      const wy = 34 - comp * 0.65;
      ctx.save();
      ctx.translate(wx, wy);
      ctx.rotate(c.wheelSpin);
      ctx.fillStyle = '#23192D';
      ctx.beginPath();
      ctx.arc(0, 0, 21.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3B2C4A';
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFF8EC';
      ctx.beginPath();
      ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6B5B7B';
      ctx.lineWidth = 2.5;
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * -8.5, Math.sin(a) * -8.5);
        ctx.lineTo(Math.cos(a) * 8.5, Math.sin(a) * 8.5);
        ctx.stroke();
      }
      ctx.restore();
    };
    drawWheel(-42, c.rearComp);
    drawWheel(42, c.frontComp);

    ctx.restore();
  }

  _render() {
    const ctx = this.ctx;
    const th = THEMES[this.engine.track.theme] || THEMES.morning;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    this._drawSkyAndParallax(ctx, th);

    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * 14 * (this.shake / 0.45) : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * 14 * (this.shake / 0.45) : 0;

    ctx.save();
    ctx.translate(shakeX, shakeY);
    ctx.scale(this.scale, this.scale);
    ctx.translate(-this.camX, -this.camY);

    const minX = this.camX - 120;
    const maxX = this.camX + this.cssW / this.scale + 160;
    const bottomY = this.camY + this.cssH / this.scale + 450;

    this._drawTerrain(ctx, th, minX, maxX, bottomY);
    this._drawPickups(ctx, minX, maxX);
    this._drawRickshaw(ctx, th);

    // Soft particles
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Crisp popups (Skysnip plum shadow)
    for (const pop of this.popups) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, pop.life * 1.4);
      ctx.font = '900 23px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#2A173B';
      ctx.fillText(pop.text, pop.x + 2, pop.y + 2);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    ctx.restore();
    ctx.restore();
  }

  _loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - this._lastTs) / 1000));
    this._lastTs = ts;
    this._update(dt);
    this._render();
    requestAnimationFrame((t) => this._loop(t));
  }
}
