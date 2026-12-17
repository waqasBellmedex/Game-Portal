import { PX_PER_METER, SKINS } from '../core/RickshawEngine.js';

const INK = '#3E2723';

const THEMES = {
  morning: {
    skyTop: '#29B6D1',
    skyMid: '#8CE0D6',
    skyBot: '#FFF3C4',
    sun: '#FFF8D6',
    hillFar: '#A3C985',
    hillMid: '#7BB661',
    dome: '#D9A77A',
    grass: '#6CC24A',
    road: '#E2B97F',
    soil: '#A46434',
    soilDark: '#7C4520',
    night: false,
  },
  mountain: {
    skyTop: '#2B7CD3',
    skyMid: '#88C8F2',
    skyBot: '#E8F6FF',
    sun: '#FFFBEA',
    hillFar: '#7C98B6',
    hillMid: '#4E7A66',
    dome: '#B8C9D9',
    grass: '#5BA85D',
    road: '#C9B199',
    soil: '#7D6857',
    soilDark: '#5B4B3E',
    night: false,
  },
  sunset: {
    skyTop: '#6B2D6C',
    skyMid: '#E86F51',
    skyBot: '#FFD166',
    sun: '#FFE599',
    hillFar: '#C86D51',
    hillMid: '#A64D4A',
    dome: '#8A3B48',
    grass: '#E09F3E',
    road: '#F4C97A',
    soil: '#B56537',
    soilDark: '#874321',
    night: false,
  },
  night: {
    skyTop: '#0F172A',
    skyMid: '#2E236C',
    skyBot: '#7B3E7A',
    sun: '#FEF08A',
    hillFar: '#272454',
    hillMid: '#1E1B4B',
    dome: '#3B2F63',
    grass: '#22C55E',
    road: '#64748B',
    soil: '#334155',
    soilDark: '#1E293B',
    night: true,
  },
};

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/**
 * Chunky, vibrant 2D cartoon renderer for Rickshaw Hill Climb.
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

    // Big chunky hero scale (~25% screen width on both portrait mobile and desktop!)
    const targetHeroScreenW = Math.min(240, Math.max(105, w * 0.25));
    this.scale = targetHeroScreenW / 138;
  }

  resetEffects() {
    this.particles = [];
    this.popups = [];
    this.shake = 0;
    this.camX = this.engine.car.x - (this.cssW / this.scale) * 0.3;
    this.camY = this.engine.car.y - (this.cssH / this.scale) * 0.54;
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
        r: 4 + Math.random() * 6,
        color: colors[i % colors.length],
        life: 0.55 + Math.random() * 0.4,
        maxLife: 0.95,
      });
    }
  }

  _spawnPopup(x, y, text, color = '#FEF08A') {
    this.popups.push({ x, y, text, color, life: 1.15 });
  }

  _handleEvents() {
    for (const ev of this.engine.drainEvents()) {
      if (ev.type === 'coin') {
        this.hooks.audio.playCoin();
        this._spawnBurst(ev.x, ev.y, ['#FDE047', '#F59E0B', '#FFFFFF'], 8, 150);
        this._spawnPopup(ev.x, ev.y - 20, `+${ev.value}`, '#FDE047');
      } else if (ev.type === 'fuel') {
        this.hooks.audio.playFuel();
        this._spawnBurst(ev.x, ev.y, ['#EF4444', '#FCA5A5', '#FEF08A'], 14, 190);
        this._spawnPopup(ev.x, ev.y - 28, 'FULL FUEL!', '#4ADE80');
      } else if (ev.type === 'turbo') {
        this.hooks.audio.playTurbo();
        this._spawnBurst(ev.x, ev.y, ['#F97316', '#FDE047', '#EF4444'], 18, 250);
        this._spawnPopup(ev.x, ev.y - 32, 'CHAI TURBO!!', '#FB923C');
      } else if (ev.type === 'stunt') {
        this.hooks.audio.playStunt();
        this._spawnBurst(ev.x, ev.y, ['#FDE047', '#38BDF8', '#4ADE80'], 16, 220);
        this._spawnPopup(ev.x, ev.y, ev.label, '#4ADE80');
      } else if (ev.type === 'checkpoint') {
        this.hooks.audio.playStunt();
        const cx = this.engine.car.x;
        const cy = this.engine.car.y - 80;
        this._spawnBurst(cx, cy, ['#EF476F', '#FFD166', '#06D6A0', '#118AB2'], 26, 280);
        this._spawnPopup(cx, cy, `${ev.meters}m! +${ev.bonus}`, '#FDE047');
      } else if (ev.type === 'quest') {
        this.hooks.audio.playStunt();
        this._spawnPopup(ev.x, ev.y, ev.label, '#38BDF8');
      } else if (ev.type === 'track_unlock') {
        this._spawnPopup(this.engine.car.x, this.engine.car.y - 115, `UNLOCKED: ${ev.name}!`, '#FDE047');
      } else if (ev.type === 'gameover') {
        this.hooks.audio.playCrash();
        this.shake = 0.45;
        this._spawnBurst(this.engine.car.x, this.engine.car.y - 20, ['#EF4444', '#FDE047', '#FFFFFF'], 22, 260);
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
    const targetCamX = c.x - viewW * 0.3 + Math.max(0, c.vx * 0.22);
    const targetCamY = c.y - viewH * 0.54;
    this.camX += (targetCamX - this.camX) * Math.min(1, dt * 7);
    this.camY += (targetCamY - this.camY) * Math.min(1, dt * 5);

    // Exhaust smoke & Chai Turbo flames
    if (!this.paused && this.engine.status === 'playing') {
      this.smokeTick -= dt;
      if (this.smokeTick <= 0 && (this.engine.input.gas || c.turboTimer > 0)) {
        this.smokeTick = c.turboTimer > 0 ? 0.03 : 0.09;
        const cos = Math.cos(c.angle);
        const sin = Math.sin(c.angle);
        const ex = c.x - cos * 62 - sin * 14;
        const ey = c.y - sin * 62 + cos * 14;
        this.particles.push({
          x: ex,
          y: ey,
          vx: -cos * (c.turboTimer > 0 ? 220 : 85) + (Math.random() - 0.5) * 30,
          vy: -sin * 60 - 25 + (Math.random() - 0.5) * 20,
          r: c.turboTimer > 0 ? 11 : 8,
          color: c.turboTimer > 0 ? (Math.random() < 0.5 ? '#F97316' : '#FDE047') : 'rgba(255,255,255,0.75)',
          life: c.turboTimer > 0 ? 0.28 : 0.5,
          maxLife: 0.5,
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

    // Sky gradient
    const sg = ctx.createLinearGradient(0, 0, 0, H);
    sg.addColorStop(0, th.skyTop);
    sg.addColorStop(0.6, th.skyMid);
    sg.addColorStop(1, th.skyBot);
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, W, H);

    // Sunbeams or stars
    if (th.night) {
      ctx.fillStyle = '#FEF9C3';
      for (let i = 0; i < 36; i++) {
        const sx = ((i * 197) % W);
        const sy = ((i * 89) % (H * 0.55));
        const tw = 1.5 + Math.sin(this.time * 3 + i) * 1;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(0.5, tw), 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.save();
      ctx.translate(W * 0.58, H * 0.42);
      ctx.rotate(this.time * 0.025);
      ctx.fillStyle = 'rgba(255, 252, 220, 0.14)';
      for (let i = 0; i < 14; i++) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, Math.max(W, H), (i * Math.PI * 2) / 14, ((i + 0.45) * Math.PI * 2) / 14);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Sun / Moon
    ctx.fillStyle = th.sun;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(W * 0.58, H * 0.38, Math.min(W, H) * 0.09, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Parallax fluffy clouds
    const cloudSpan = W + 260;
    ctx.fillStyle = th.night ? 'rgba(148, 163, 184, 0.18)' : 'rgba(255, 252, 240, 0.86)';
    for (let i = 0; i < 4; i++) {
      const cx = ((((i * 310 - this.camX * 0.08) % cloudSpan) + cloudSpan) % cloudSpan) - 120;
      const cy = H * (0.16 + (i % 2) * 0.1);
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      ctx.arc(cx + 26, cy - 10, 30, 0, Math.PI * 2);
      ctx.arc(cx + 56, cy, 22, 0, Math.PI * 2);
      ctx.fill();
    }

    // Far parallax hills & domes
    ctx.fillStyle = th.hillFar;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W + 40; x += 40) {
      const wx = x + this.camX * 0.14;
      const hy = H * 0.64 + Math.sin(wx * 0.004) * 34 + Math.cos(wx * 0.009) * 16;
      ctx.lineTo(x, hy);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();

    // Distant domes silhouette
    ctx.fillStyle = th.dome;
    const domeSpan = 560;
    for (let i = -1; i < Math.ceil(W / domeSpan) + 2; i++) {
      const dx = i * domeSpan - ((this.camX * 0.18) % domeSpan);
      const dy = H * 0.65;
      ctx.fillRect(dx - 50, dy - 18, 100, 42);
      ctx.beginPath();
      ctx.arc(dx, dy - 18, 32, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(dx - 68, dy - 52, 12, 70);
      ctx.fillRect(dx + 56, dy - 52, 12, 70);
    }

    // Mid parallax hills
    ctx.fillStyle = th.hillMid;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W + 32; x += 32) {
      const wx = x + this.camX * 0.32;
      const hy = H * 0.72 + Math.sin(wx * 0.006 + 1.2) * 28;
      ctx.lineTo(x, hy);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  }

  _drawTerrain(ctx, th, minX, maxX, bottomY) {
    const step = 16;
    const startX = Math.floor(minX / step) * step - step;
    const endX = Math.ceil(maxX / step) * step + step;

    // Deep soil body
    ctx.fillStyle = th.soil;
    ctx.beginPath();
    ctx.moveTo(startX, bottomY);
    for (let x = startX; x <= endX; x += step) {
      ctx.lineTo(x, this.engine.terrainY(x));
    }
    ctx.lineTo(endX, bottomY);
    ctx.closePath();
    ctx.fill();

    // Darker lower strata
    ctx.fillStyle = th.soilDark;
    ctx.beginPath();
    ctx.moveTo(startX, bottomY);
    for (let x = startX; x <= endX; x += step) {
      ctx.lineTo(x, this.engine.terrainY(x) + 56);
    }
    ctx.lineTo(endX, bottomY);
    ctx.closePath();
    ctx.fill();

    // Grass / Top road ribbon
    ctx.strokeStyle = th.road;
    ctx.lineWidth = 22;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let x = startX; x <= endX; x += step) {
      const y = this.engine.terrainY(x) + 8;
      if (x === startX) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.strokeStyle = th.grass;
    ctx.lineWidth = 10;
    ctx.beginPath();
    for (let x = startX; x <= endX; x += step) {
      const y = this.engine.terrainY(x) + 2;
      if (x === startX) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Crisp cartoon ink top edge
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let x = startX; x <= endX; x += step) {
      const y = this.engine.terrainY(x);
      if (x === startX) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Milestone bunting arches every 250m
    const firstM = Math.max(250, Math.floor((startX - 160) / PX_PER_METER / 250) * 250);
    const lastM = Math.ceil((endX - 160) / PX_PER_METER / 250) * 250;
    for (let m = firstM; m <= lastM; m += 250) {
      const mx = 160 + m * PX_PER_METER;
      const my = this.engine.terrainY(mx);
      const isFinish = m === this.engine.track.goalMeters;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.fillStyle = isFinish ? '#FACC15' : '#8B5A2B';
      ctx.fillRect(mx - 6, my - 135, 12, 135);
      ctx.strokeRect(mx - 6, my - 135, 12, 135);
      ctx.fillStyle = isFinish ? '#EF4444' : '#0EA5E9';
      roundRect(ctx, mx - 46, my - 166, 92, 34, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isFinish ? '🏁 1000m' : `${m}m`, mx, my - 149);
    }
  }

  _drawPickups(ctx, minX, maxX) {
    for (const p of this.engine.pickups) {
      if (p.collected || p.x < minX - 60 || p.x > maxX + 60) continue;
      const bob = Math.sin(this.time * 4.5 + p.x * 0.02) * 5;
      ctx.save();
      ctx.translate(p.x, p.y + bob);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;

      if (p.kind === 'coin') {
        const g = ctx.createRadialGradient(-4, -4, 2, 0, 0, 17);
        g.addColorStop(0, '#FEF08A');
        g.addColorStop(0.65, '#F59E0B');
        g.addColorStop(1, '#B45309');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, p.value >= 25 ? 20 : 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFFBEB';
        ctx.font = '900 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${p.value}`, 0, 1);
      } else if (p.kind === 'fuel') {
        // Bright Red Petrol Can
        ctx.fillStyle = '#EF4444';
        roundRect(ctx, -18, -20, 36, 40, 7);
        ctx.fill();
        ctx.stroke();
        // Nozzle & handle
        ctx.fillStyle = '#374151';
        ctx.fillRect(-14, -27, 12, 8);
        ctx.strokeRect(-14, -27, 12, 8);
        ctx.fillStyle = '#FEF08A';
        ctx.font = '900 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('FUEL', 0, 2);
      } else if (p.kind === 'turbo') {
        // Glowing Chai Turbo Cup
        ctx.fillStyle = 'rgba(251, 146, 60, 0.32)';
        ctx.beginPath();
        ctx.arc(0, 0, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#F59E0B';
        roundRect(ctx, -16, -12, 32, 26, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FEF3C7';
        ctx.font = '900 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('CHAI', 0, 1);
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

    // Night headlight beam
    if (th.night) {
      const hg = ctx.createLinearGradient(55, 0, 340, 20);
      hg.addColorStop(0, 'rgba(254, 240, 138, 0.48)');
      hg.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.moveTo(54, -4);
      ctx.lineTo(340, -68);
      ctx.lineTo(340, 82);
      ctx.closePath();
      ctx.fill();
    }

    // Coiled spring struts (compress visibly!)
    const drawSpring = (wx, comp) => {
      const topY = 8;
      const botY = 34 - comp * 0.65;
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(wx, topY);
      const coils = 4;
      for (let i = 1; i <= coils; i++) {
        const y = topY + ((botY - topY) * i) / (coils + 1);
        ctx.lineTo(wx + (i % 2 === 0 ? -7 : 7), y);
      }
      ctx.lineTo(wx, botY);
      ctx.stroke();
    };
    drawSpring(-42, c.rearComp);
    drawSpring(42, c.frontComp);

    // Exhaust pipe
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.fillRect(-66, 8, 16, 9);
    ctx.strokeRect(-66, 8, 16, 9);

    // Driver inside open cab (big expressive mustachioed cartoon driver!)
    ctx.save();
    ctx.translate(4, -20);
    // Shirt
    ctx.fillStyle = '#F59E0B';
    roundRect(ctx, -14, 2, 26, 22, 7);
    ctx.fill();
    ctx.stroke();
    // Head
    ctx.fillStyle = '#D99B66';
    ctx.beginPath();
    ctx.arc(0, -10, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Hair / Cap
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(-2, -16, 14, Math.PI, 0);
    ctx.fill();
    // Sunglasses or wide-eyed panic!
    if (c.panic > 0.35) {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(4, -12, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(5, -12, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#111827';
      roundRect(ctx, -4, -16, 16, 8, 3);
      ctx.fill();
    }
    // Iconic curly mustache & grin
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-4, -4);
    ctx.quadraticCurveTo(4, -8, 12, -4);
    ctx.stroke();
    ctx.restore();

    // Chunky Truck-Art Rickshaw Body (rear cab + front nose)
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.8;

    // Lower body chassis
    ctx.fillStyle = skin.body;
    ctx.beginPath();
    ctx.moveTo(-58, 16);
    ctx.lineTo(-58, -12);
    ctx.lineTo(54, -12);
    ctx.quadraticCurveTo(64, -10, 62, 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bright Truck-Art stripe + floral dot decals
    ctx.fillStyle = skin.roof;
    ctx.fillRect(-55, -2, 112, 8);
    ctx.fillStyle = skin.accent;
    [-40, -18, 8, 34].forEach((fx) => {
      ctx.beginPath();
      ctx.arc(fx, 2, 3.6, 0, Math.PI * 2);
      ctx.fill();
    });

    // Canopy roof (curved yellow/skin roof)
    ctx.fillStyle = skin.roof;
    ctx.beginPath();
    ctx.moveTo(-58, -12);
    ctx.lineTo(-54, -46);
    ctx.quadraticCurveTo(0, -56, 36, -46);
    ctx.lineTo(50, -12);
    ctx.lineTo(36, -12);
    ctx.lineTo(26, -38);
    ctx.lineTo(-22, -38);
    ctx.lineTo(-24, -12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Windshield glass highlight
    ctx.fillStyle = 'rgba(224, 242, 254, 0.72)';
    ctx.beginPath();
    ctx.moveTo(29, -40);
    ctx.lineTo(42, -14);
    ctx.lineTo(32, -14);
    ctx.lineTo(22, -36);
    ctx.closePath();
    ctx.fill();

    // Fluttering colorful truck-art tassels at rear roof
    const sway = Math.sin(this.time * 12) * 5 - Math.min(10, c.vx * 0.03);
    ['#EF4444', '#38BDF8', '#FACC15'].forEach((col, i) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-52 + i * 7, -42);
      ctx.lineTo(-56 + i * 7 + sway, -24);
      ctx.stroke();
    });

    // Headlight
    ctx.fillStyle = '#FEF08A';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(60, -2, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Chunky spinning tires (rear & front)
    const drawWheel = (wx, comp) => {
      const wy = 34 - comp * 0.65;
      ctx.save();
      ctx.translate(wx, wy);
      ctx.rotate(c.wheelSpin);
      ctx.fillStyle = '#1F2937';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Rim + spokes
      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2.5;
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * -9, Math.sin(a) * -9);
        ctx.lineTo(Math.cos(a) * 9, Math.sin(a) * 9);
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
    const bottomY = this.camY + this.cssH / this.scale + 400;

    this._drawTerrain(ctx, th, minX, maxX, bottomY);
    this._drawPickups(ctx, minX, maxX);
    this._drawRickshaw(ctx, th);

    // Particles
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Popups
    for (const pop of this.popups) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, pop.life * 1.4);
      ctx.font = '900 24px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.strokeText(pop.text, pop.x, pop.y);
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
